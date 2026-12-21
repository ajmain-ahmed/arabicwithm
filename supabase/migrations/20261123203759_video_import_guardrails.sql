alter table transcript_private.submissions
  add column video_seconds integer not null default 0 check (video_seconds >= 0);
alter table public.youtube_transcripts
  add column usage_recorded_at timestamptz;

create or replace function transcript_private.register_gemini_youtube_transcript(
  p_user uuid,
  p_youtube_id text,
  p_source_url text,
  p_duration_seconds integer default null,
  p_metadata jsonb default null
)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  previous public.youtube_transcripts;
  result uuid;
  imported uuid;
  premium boolean;
  quota transcript_private.submissions;
  duration_estimate integer;
begin
  if p_user is null then raise exception 'Sign in to import a video.'; end if;
  if p_youtube_id is null or p_youtube_id !~ '^[A-Za-z0-9_-]{11}$'
    or p_source_url is null or length(p_source_url) not between 1 and 2048 then
    raise exception 'invalid_request';
  end if;
  if p_duration_seconds is not null and (p_duration_seconds <= 0 or p_duration_seconds > 43200) then
    raise exception 'video_duration_invalid';
  end if;
  if p_metadata is not null and jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'invalid_request';
  end if;
  premium:=coalesce(private.has_premium(p_user),false);
  if p_duration_seconds is not null and (
    (not premium and p_duration_seconds > 300) or
    (premium and p_duration_seconds > 720)
  ) then
    if premium then
      raise exception 'AWM+ accounts are limited to 12 minutes per video.';
    else
      raise exception 'Free accounts are limited to 5 minutes per video.';
    end if;
  end if;
  duration_estimate:=coalesce(p_duration_seconds,case when premium then 720 else 300 end);

  perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
  perform pg_advisory_xact_lock(hashtextextended(p_youtube_id,1));
  select * into previous from public.youtube_transcripts where youtube_id=p_youtube_id for update;
  if found then
    if previous.source_origin='user_import' and previous.created_by is distinct from p_user
      and not (previous.status='ready' and (previous.searchable or previous.explore_published))
      and public.account_role(p_user) is distinct from 'admin' then
      raise exception 'transcript_private';
    end if;
    -- Reuse completed or active canonical work without charging quota again.
    if previous.status in ('queued','processing','indexing','ready') then
      insert into public.user_video_library(user_id,transcript_id)
        values(p_user,previous.id) on conflict do nothing;
      return previous.id;
    end if;
    if previous.provider='gemini' and previous.status='failed' then
      if previous.error_code in ('request_uncertain','arabic_unavailable','video_unavailable',
        'video_private','video_unlisted','video_age_restricted','video_live','video_duration_invalid',
        'free_duration_limit','premium_duration_limit','duplicate_gemini_segments',
        'transcript_too_large','provider_content_blocked','provider_schema_error',
        'provider_request_invalid','invalid_gemini_transcript','invalid_enrichment',
        'enrichment_source_changed','enrichment_translation_changed','malformed_response','provider_job_expired')
        or (previous.raw_transcript is null and not (
          (previous.provider_job_id is not null and previous.error_code in ('provider_timeout','provider_rate_limit','provider_unavailable'))
          or (previous.provider_job_id is null and previous.request_started_at is null and previous.error_code='provider_rate_limit')
          or (coalesce(previous.provider_metadata #>> '{failure,retryable}','false')='true'
            and coalesce(previous.provider_metadata #>> '{failure,provider_status}','')='failed')
        )) then
        raise exception 'retry_not_supported';
      end if;
    end if;
  end if;

  if exists(select 1 from public.youtube_transcripts where created_by=p_user
    and id is distinct from previous.id and status in ('queued','processing','indexing')) then
    raise exception 'concurrent_import';
  end if;

  -- Legacy non-Gemini rows keep their original retry path and quota rules.
  if previous.id is not null and previous.provider is distinct from 'gemini' then
    return public.register_youtube_transcript(p_user,p_youtube_id);
  end if;

  insert into transcript_private.submissions(user_id) values(p_user) on conflict do nothing;
  select * into quota from transcript_private.submissions where user_id=p_user for update;
  if quota.day=current_date and (
    (not premium and (quota.count>=1 or quota.video_seconds+duration_estimate>300)) or
    (premium and (quota.count>=3 or quota.video_seconds+duration_estimate>1800))
  ) then
    if premium then
      raise exception 'AWM+ accounts are limited to 3 videos or 30 video-minutes per day.';
    else
      raise exception 'Free accounts are limited to 1 video per day (up to 5 minutes).';
    end if;
  end if;

  if previous.id is null then
    insert into public.youtube_transcripts(
      youtube_id,canonical_url,title,channel,thumbnail,episode_id,provider,created_by,source_url,
      source_origin,searchable,explore_published,feed_eligible,duration_seconds,provider_metadata
    ) values(
      p_youtube_id,'https://www.youtube.com/watch?v='||p_youtube_id,
      coalesce(nullif(btrim(p_metadata->>'title'),''),'YouTube · '||p_youtube_id),
      coalesce(nullif(btrim(p_metadata#>>'{author,displayName}'),''),''),
      coalesce(nullif(btrim(p_metadata#>>'{media,thumbnailUrl}'),''),'https://i.ytimg.com/vi/'||p_youtube_id||'/hqdefault.jpg'),
      (select id from public.episodes where youtube_id=p_youtube_id order by created_at limit 1),
      'gemini',p_user,p_source_url,'user_import',false,false,true,p_duration_seconds,p_metadata
    ) returning id into result;
    select id into strict imported from public.transcript_groups where system_key='app_imports';
    insert into public.admin_manual_transcripts(transcript_id,group_id) values(result,imported);
  else
    result:=previous.id;
    insert into public.user_video_library(user_id,transcript_id) values(p_user,result) on conflict do nothing;
    update public.youtube_transcripts set
      status=case when raw_transcript is null then 'queued' else 'indexing' end,
      error_code=null,attempts=0,next_attempt_at=now(),updated_at=now(),
      duration_seconds=coalesce(p_duration_seconds,duration_seconds),
      provider_metadata=case when p_metadata is null then provider_metadata else p_metadata end
      where id=result;
  end if;

  if previous.provider='gemini' and previous.status='failed' and previous.raw_transcript is null
    and coalesce(previous.provider_metadata #>> '{failure,provider_status}','')='failed' then
    update public.youtube_transcripts set provider_job_id=null,request_started_at=null,
      lease_id=null,lease_until=null,
      provider_metadata=(coalesce(previous.provider_metadata,'{}'::jsonb)-'failure') ||
        jsonb_build_object('past_interactions',coalesce(previous.provider_metadata->'past_interactions','[]'::jsonb) ||
          jsonb_build_array(jsonb_build_object('job_id',previous.provider_job_id,'failure',previous.provider_metadata->'failure')))
      where id=result;
  end if;
  return result;
end $$;

-- Backwards compatibility for existing app clients. New jobs use conservative
-- duration estimates until the worker obtains authoritative metadata.
create or replace function transcript_private.register_gemini_youtube_transcript(p_user uuid,p_youtube_id text,p_source_url text)
returns uuid language sql security invoker set search_path='' as $$
  select transcript_private.register_gemini_youtube_transcript(p_user,p_youtube_id,p_source_url,null,null);
$$;
revoke all on function transcript_private.register_gemini_youtube_transcript(uuid,text,text,integer,jsonb) from public,anon,authenticated;
revoke all on function transcript_private.register_gemini_youtube_transcript(uuid,text,text) from public,anon,authenticated;
grant execute on function transcript_private.register_gemini_youtube_transcript(uuid,text,text,integer,jsonb) to service_role;
grant execute on function transcript_private.register_gemini_youtube_transcript(uuid,text,text) to service_role;

create or replace function public.register_gemini_youtube_transcript(
  p_user uuid,p_youtube_id text,p_source_url text,p_duration_seconds integer,p_metadata jsonb
) returns uuid language sql security invoker set search_path='' as $$
  select transcript_private.register_gemini_youtube_transcript(p_user,p_youtube_id,p_source_url,p_duration_seconds,p_metadata);
$$;
create or replace function public.register_gemini_youtube_transcript(p_user uuid,p_youtube_id text,p_source_url text)
returns uuid language sql security invoker set search_path='' as $$
  select transcript_private.register_gemini_youtube_transcript(p_user,p_youtube_id,p_source_url,null,null);
$$;
revoke all on function public.register_gemini_youtube_transcript(uuid,text,text,integer,jsonb) from public,anon,authenticated;
revoke all on function public.register_gemini_youtube_transcript(uuid,text,text) from public,anon,authenticated;
grant execute on function public.register_gemini_youtube_transcript(uuid,text,text,integer,jsonb) to service_role;
grant execute on function public.register_gemini_youtube_transcript(uuid,text,text) to service_role;

create or replace function transcript_private.record_video_import_usage() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.source_origin='user_import' and new.status='ready' and old.status<>'ready'
    and new.usage_recorded_at is null and new.created_by is not null and new.duration_seconds is not null then
    new.usage_recorded_at:=now();
    insert into transcript_private.submissions(user_id,day,count,video_seconds,last_at)
      values(new.created_by,current_date,1,round(new.duration_seconds)::integer,now())
    on conflict(user_id) do update set
      day=current_date,
      count=case when transcript_private.submissions.day=current_date then transcript_private.submissions.count+1 else 1 end,
      video_seconds=case when transcript_private.submissions.day=current_date
        then transcript_private.submissions.video_seconds+round(new.duration_seconds)::integer
        else round(new.duration_seconds)::integer end,
      last_at=now();
  end if;
  return new;
end $$;
revoke all on function transcript_private.record_video_import_usage() from public,anon,authenticated;
drop trigger if exists record_video_import_usage on public.youtube_transcripts;
create trigger record_video_import_usage before update of status on public.youtube_transcripts
  for each row execute function transcript_private.record_video_import_usage();

notify pgrst,'reload schema';
