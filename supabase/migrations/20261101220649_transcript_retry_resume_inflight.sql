-- Preserve existing quota, ownership, unique identity and publication safeguards.
create or replace function transcript_private.register_gemini_youtube_transcript(p_user uuid,p_youtube_id text,p_source_url text)
returns uuid language plpgsql security definer set search_path='' as $$
declare previous public.youtube_transcripts; result uuid; imported uuid;
begin
  if p_user is null or not coalesce(private.has_premium(p_user),false) then raise exception 'premium_required'; end if;
  if p_youtube_id is null or p_youtube_id !~ '^[A-Za-z0-9_-]{11}$'
    or p_source_url is null or length(p_source_url) not between 1 and 2048 then raise exception 'invalid_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
  perform pg_advisory_xact_lock(hashtextextended(p_youtube_id,1));
  select * into previous from public.youtube_transcripts where youtube_id=p_youtube_id for update;
  if found then
    if previous.source_origin='user_import' and previous.created_by is distinct from p_user
      and not (previous.status='ready' and (previous.searchable or previous.explore_published))
      and public.account_role(p_user) is distinct from 'admin' then raise exception 'transcript_private'; end if;
    -- Repeated equivalent links reuse the same saved job without consuming quota.
    if previous.status in ('queued','processing','indexing','ready') then
      insert into public.user_video_library(user_id,transcript_id) values(p_user,previous.id) on conflict do nothing;
      return previous.id;
    end if;
    if previous.provider='gemini' and previous.status='failed' then
      if previous.error_code in ('request_uncertain','arabic_unavailable','video_unavailable',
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
    and id is distinct from previous.id and status in ('queued','processing','indexing')) then raise exception 'concurrent_import'; end if;
  -- Existing configured cooldown and daily limits, retry safeguards and unique
  -- YouTube identity remain authoritative. The whole operation is atomic.
  result:=public.register_youtube_transcript(p_user,p_youtube_id);
  if previous.provider='gemini' and previous.status='failed' and previous.raw_transcript is null
    and coalesce(previous.provider_metadata #>> '{failure,provider_status}','')='failed' then
    -- Only an explicit user retry of a confirmed terminal/transient interaction
    -- may acquire again. Keep its ID and sanitised failure in private history.
    update public.youtube_transcripts set provider_job_id=null,request_started_at=null,
      lease_id=null,lease_until=null,
      provider_metadata=(coalesce(previous.provider_metadata,'{}'::jsonb)-'failure') ||
        jsonb_build_object('past_interactions',coalesce(previous.provider_metadata->'past_interactions','[]'::jsonb) ||
          jsonb_build_array(jsonb_build_object('job_id',previous.provider_job_id,'failure',previous.provider_metadata->'failure')))
      where id=result;
  end if;
  if previous.id is null then
    update public.youtube_transcripts set provider='gemini',created_by=p_user,source_url=p_source_url,
      source_origin='user_import',searchable=false,explore_published=false,feed_eligible=true where id=result;
    select id into strict imported from public.transcript_groups where system_key='imported';
    insert into public.admin_manual_transcripts(transcript_id,group_id) values(result,imported);
  end if;
  return result;
end $$;
