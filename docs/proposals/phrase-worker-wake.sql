-- Proposal only. Requires user approval before a production migration.
-- Same function, identity, owner, privileges, credentials and schedule.
create or replace function transcript_private.wake_worker()
returns void language plpgsql security definer set search_path='' as $$
declare cfg transcript_private.settings;
begin
  if not exists(select 1 from public.youtube_transcripts where status in ('queued','processing','indexing') and next_attempt_at<=now())
    and not exists(select 1 from transcript_private.translations where status in ('queued','processing') and next_attempt_at<=now())
    and not exists(select 1 from public.content_enrichment_jobs where next_attempt_at<=now()
      and (status='queued' or (status='processing' and lease_until<now())))
    then return; end if;
  select * into cfg from transcript_private.settings where singleton;
  perform net.http_post(url:=cfg.endpoint,
    headers:=jsonb_build_object('Content-Type','application/json','x-transcript-worker',cfg.worker_token),
    body:=jsonb_build_object('action','work'),timeout_milliseconds:=150000);
end $$;
