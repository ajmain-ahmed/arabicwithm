CREATE OR REPLACE FUNCTION transcript_private.wake_worker()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg transcript_private.settings;
begin
  if not exists(select 1 from public.youtube_transcripts where status in ('queued','processing','indexing') and next_attempt_at<=now())
    and not exists(select 1 from transcript_private.translations where status in ('queued','processing') and next_attempt_at<=now()) then return; end if;
  select * into cfg from transcript_private.settings where singleton;
  perform net.http_post(url:=cfg.endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-transcript-worker',cfg.worker_token),
    body:='{"action":"work"}'::jsonb,timeout_milliseconds:=150000);
end $function$;
