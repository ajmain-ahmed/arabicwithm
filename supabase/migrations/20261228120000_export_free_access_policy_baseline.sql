-- Read-only definitions captured from production on 2026-12-28.

-- Additional legacy learning helpers and owned-group trigger (ACLs unchanged).
CREATE OR REPLACE FUNCTION private.register_premium_youtube_transcript(p_user uuid, p_youtube_id text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if p_user is null or not coalesce(private.has_premium(p_user),false) then
  raise exception 'premium_required';
 end if;
 return public.register_youtube_transcript(p_user,p_youtube_id);
end; $function$;

CREATE OR REPLACE FUNCTION private.begin_memory_session(p_session jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_active jsonb; v_count int;
begin
 if v_user is null then raise exception 'Not authenticated'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_user::text,918));
 select state into v_active from private.memory_entitlement_sessions where user_id=v_user and completed_at is null;
 if found then return v_active; end if;
 if p_session is null then return null; end if;
 if not private.has_premium(v_user) and exists(
  select 1 from private.memory_entitlement_sessions where user_id=v_user and (completed_at at time zone 'UTC')::date=(now() at time zone 'UTC')::date
 ) then raise exception 'AWM_PLUS_MEMORY_LIMIT'; end if;
 v_count:=jsonb_array_length(p_session->'cards');
 if coalesce(v_count,0) not between 1 and 20 or coalesce(char_length(p_session->>'sessionId'),0) not between 1 and 100 then raise exception 'Invalid Memory session'; end if;
 insert into private.memory_entitlement_sessions(user_id,session_id,state) values(v_user,p_session->>'sessionId',p_session);
 return p_session;
end; $function$;

CREATE OR REPLACE FUNCTION private.enforce_owned_group_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null and current_setting('role',true) in ('none','postgres','service_role') then return new; end if;
 if auth.uid() is null or new.owner_id<>auth.uid() then raise exception 'Not authorised'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text,917));
 if not private.has_premium(new.owner_id) and exists(select 1 from public.leaderboard_groups where owner_id=new.owner_id) then
   raise exception 'AWM_PLUS_GROUP_LIMIT';
 end if;
 return new;
end; $function$;

CREATE OR REPLACE FUNCTION private.record_memory_card(p_user_id uuid, p_completion_id uuid, p_card_id text, p_rating text, p_xp integer, p_daily_limit integer, p_has_premium boolean, p_session jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 v_day date := (now() at time zone 'Europe/London')::date;
 v_used integer;
 v_total integer;
 v_awarded integer := 0;
 v_premium boolean;
 v_existing public.memory_reviews;
 v_safe_xp integer;
 v_safe_limit integer := greatest(1, least(coalesce(p_daily_limit, 20), 100));
begin
 if auth.uid() is null or auth.uid() <> p_user_id then
   raise exception 'Not authorised';
 end if;
 if p_rating not in ('again', 'known') then
   raise exception 'Invalid Memory rating';
 end if;
 if p_card_id is null or btrim(p_card_id) = '' then
   raise exception 'Card identity is required';
 end if;
 v_safe_xp := case when p_rating = 'known' then 5 else 1 end;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
 select count(*) into v_used from memory_reviews where user_id=p_user_id and activity_date=v_day;
 select coalesce(sum(xp),0) into v_total from memory_reviews where user_id=p_user_id;
 select * into v_existing from memory_reviews where user_id=p_user_id and completion_id=p_completion_id;
 if found then
   return jsonb_build_object('accepted',true,'awarded',v_existing.xp,'used',v_used,'totalXp',v_total);
 end if;
 v_premium := private.has_premium(p_user_id);
 if not v_premium and v_used >= v_safe_limit then
  return jsonb_build_object('accepted',false,'awarded',0,'used',v_used,'totalXp',v_total);
 end if;
 if not exists(select 1 from memory_reviews where user_id=p_user_id and activity_date=v_day and card_id=p_card_id) then
   v_awarded := v_safe_xp;
 end if;
 insert into memory_reviews(user_id,completion_id,card_id,rating,activity_date,xp)
 values(p_user_id,p_completion_id,p_card_id,p_rating,v_day,v_awarded);
 insert into memory_sessions(user_id,state)
 values(p_user_id,p_session || jsonb_build_object(
   'sessionXp', (select coalesce(sum(xp),0) from memory_reviews where user_id=p_user_id and completion_id::text in (select jsonb_array_elements_text(p_session->'completionIds'))),
   'completed', (select count(*) from memory_reviews where user_id=p_user_id and completion_id::text in (select jsonb_array_elements_text(p_session->'completionIds')))
 ))
 on conflict(user_id) do update set state=excluded.state, updated_at=now();
 return jsonb_build_object('accepted',true,'awarded',v_awarded,'used',v_used+1,'totalXp',v_total+v_awarded);
end
$function$;

-- Baseline only: preserves existing publication, ownership, quotas and function ACLs.
CREATE OR REPLACE FUNCTION transcript_private.register_gemini_youtube_transcript(p_user uuid, p_youtube_id text, p_source_url text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select transcript_private.register_gemini_youtube_transcript(p_user,p_youtube_id,p_source_url,null,null);
$function$;

CREATE OR REPLACE FUNCTION public.register_youtube_transcript(p_user uuid, p_youtube_id text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_status text; v_code text; v_quota transcript_private.submissions; v_settings transcript_private.settings;
begin
  if p_user is null or p_youtube_id !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'invalid_request'; end if;
  -- Serialise per-user quota and per-video canonical creation independently.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into v_settings from transcript_private.settings where singleton;
  insert into transcript_private.submissions(user_id) values(p_user) on conflict do nothing;
  select * into v_quota from transcript_private.submissions where user_id = p_user for update;
  if v_quota.last_at > now() - make_interval(secs => v_settings.cooldown_seconds) then raise exception 'rate_limit'; end if;
  if v_quota.day = current_date and v_quota.count >= v_settings.daily_limit then raise exception 'daily_limit'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_youtube_id, 1));
  insert into public.youtube_transcripts(youtube_id,canonical_url,title,thumbnail,episode_id)
    values(p_youtube_id, 'https://www.youtube.com/watch?v=' || p_youtube_id, 'YouTube · ' || p_youtube_id,
      'https://i.ytimg.com/vi/' || p_youtube_id || '/hqdefault.jpg',
      (select id from public.episodes where youtube_id = p_youtube_id order by created_at limit 1))
    on conflict(youtube_id) do nothing;
  select id,status,error_code into v_id,v_status,v_code from public.youtube_transcripts where youtube_id = p_youtube_id for update;
  insert into public.user_video_library(user_id,transcript_id) values(p_user,v_id) on conflict do nothing;
  -- Unknown provider outcomes require operator reconciliation, never blind repayment.
  if v_status = 'failed' and v_code not in ('request_uncertain','arabic_unavailable') then
    update public.youtube_transcripts set status = case when raw_transcript is null then 'queued' else 'indexing' end,
      error_code = null, attempts = 0, next_attempt_at = now(), updated_at = now() where id = v_id;
  end if;
  update transcript_private.submissions set day = current_date,
    count = case when day = current_date then count + 1 else 1 end, last_at = now() where user_id = p_user;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION transcript_private.register_gemini_youtube_transcript(p_user uuid, p_youtube_id text, p_source_url text, p_duration_seconds integer DEFAULT NULL::integer, p_metadata jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.read_book_chapter(p_chapter_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare result jsonb; caller uuid := (select auth.uid());
begin
  if caller is null then raise exception 'Sign in to read this book.' using errcode = '42501'; end if;
  select jsonb_build_object('id', c.id, 'book_id', c.book_id, 'slug', c.slug, 'title', c.title,
    'chapter_number', c.chapter_number, 'content', c.content) into result
  from public.chapters c join public.books b on b.id = c.book_id
  where c.id = p_chapter_id and b.is_completed and c.is_published and (
    b.premium_exempt is true or c.chapter_number <= coalesce(b.free_chapter_count, 0)
    or public.account_has_premium(caller)
  );
  if result is null then raise exception 'This chapter is unavailable or requires AWM Plus.' using errcode = '42501'; end if;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.website_for_you_usage(p_user_id uuid, p_lease uuid DEFAULT NULL::uuid, p_total_ms bigint DEFAULT 0, p_active boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_day date := (clock_timestamp() at time zone 'Europe/London')::date;
 v_now timestamptz := clock_timestamp();
 v_row private.website_for_you_daily;
 v_delta integer := 0;
 v_busy boolean := false;
begin
 if p_user_id is null or p_total_ms < 0 or p_total_ms > 2147483647 then raise exception 'Invalid usage request'; end if;
 -- Canonical premium function already includes effective administrator access.
 if private.has_premium(p_user_id) then return jsonb_build_object('unlimited',true,'remainingMs',null,'busy',false,'day',v_day); end if;
 insert into private.website_for_you_daily(user_id,activity_date) values(p_user_id,v_day) on conflict do nothing;
 select * into v_row from private.website_for_you_daily where user_id=p_user_id and activity_date=v_day for update;
 if p_lease is not null then
  if v_row.lease_id=p_lease then
   -- Monotonic cumulative samples make retries idempotent. Never accept more
   -- than real server elapsed time, or a large deferred report after a lost lease.
   v_delta := least(greatest(p_total_ms-v_row.reported_ms,0),5000,
     greatest(0,floor(extract(epoch from(v_now-v_row.touched_at))*1000)::integer));
   v_row.used_ms := least(900000,v_row.used_ms+v_delta);
   v_row.reported_ms := greatest(v_row.reported_ms,p_total_ms);
  elsif v_row.lease_id is not null and v_row.lease_until > v_now then
   v_busy := true;
  else
   v_row.lease_id := p_lease;
   v_row.reported_ms := p_total_ms;
  end if;
  if not v_busy then
   update private.website_for_you_daily set used_ms=v_row.used_ms,
    lease_id=p_lease,lease_until=case when p_active then v_now+interval '6 seconds' else null end,
    reported_ms=v_row.reported_ms,touched_at=v_now where user_id=p_user_id and activity_date=v_day;
  end if;
 end if;
 return jsonb_build_object('unlimited',false,'remainingMs',900000-v_row.used_ms,'busy',v_busy,'day',v_day);
end $function$;

CREATE OR REPLACE FUNCTION public.website_begin_memory_session(p_user_id uuid, p_state jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_id uuid := (p_state->>'sessionId')::uuid; v_existing private.website_memory_starts; v_used integer; v_count integer;
begin
 if v_id is null or p_user_id is null then raise exception 'Session identity required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 select * into v_existing from private.website_memory_starts where session_id=v_id;
 if found then
  if v_existing.user_id<>p_user_id then raise exception 'Forbidden'; end if;
  return jsonb_build_object('accepted',true,'state',v_existing.state,'used',public.website_memory_session_usage(p_user_id));
 end if;
 v_used:=public.website_memory_session_usage(p_user_id);
 if not private.has_premium(p_user_id) and v_used>=1 then return jsonb_build_object('accepted',false,'used',v_used); end if;
 v_count:=jsonb_array_length(p_state->'cards');
 if v_count is null or v_count not between 1 and 50 or jsonb_array_length(p_state->'completionIds')<>v_count
 or (p_state->>'index')::integer<>0 or (p_state->>'completed')::integer<>0 or (p_state->>'sessionXp')::integer<>0
 or (select count(distinct value) from jsonb_array_elements_text(p_state->'completionIds'))<>v_count
 or (select count(distinct value->>'id') from jsonb_array_elements(p_state->'cards'))<>v_count
 then raise exception 'Invalid session queue'; end if;
 insert into private.website_memory_starts(session_id,user_id,state) values(v_id,p_user_id,p_state);
 insert into public.memory_sessions(user_id,state) values(p_user_id,p_state) on conflict(user_id) do update set state=excluded.state,updated_at=now();
 return jsonb_build_object('accepted',true,'state',p_state,'used',v_used+1);
end $function$;

