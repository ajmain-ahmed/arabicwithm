-- REVIEW ONLY: do not apply to production without the owner's explicit approval.
-- Original content, publication rules, ownership, roles and rate limits are untouched.
create schema if not exists private;
create table private.word_alignment_jobs (
 id uuid primary key default gen_random_uuid(),
 source_kind text not null check(source_kind in ('episode','transcript')),
 source_id uuid not null,
 source_revision text not null,
 youtube_id text not null check(youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
 source_text text not null check(length(source_text)>0),
 status text not null default 'pending' check(status in ('pending','processing','succeeded','review','failed','stale')),
 words jsonb,
 provider text,
 alignment_loss double precision,
 error_code text,
 attempts integer not null default 0,
 lease_id uuid,
 lease_until timestamptz,
 request_started_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(source_kind,source_id,source_revision)
);
alter table private.word_alignment_jobs enable row level security;
revoke all on private.word_alignment_jobs from public,anon,authenticated;
grant usage on schema private to service_role;
grant all on private.word_alignment_jobs to service_role;
create index word_alignment_pending on private.word_alignment_jobs(status,created_at);
create index word_alignment_reuse on private.word_alignment_jobs(youtube_id,source_revision) where status='succeeded';

create function private.word_alignment_source(p_kind text,p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare v_video text; v_text text; v_json jsonb;
begin
 if p_kind='episode' then
  select youtube_id,transcript into v_video,v_json from public.episodes where id=p_id;
  if jsonb_typeof(v_json)='array' then
   select string_agg(t.value->>'arabic',' ' order by b.ordinality,t.ordinality) into v_text
   from jsonb_array_elements(v_json) with ordinality b
   cross join lateral jsonb_array_elements(case when jsonb_typeof(b.value->'tokens')='array' then b.value->'tokens' else '[]'::jsonb end) with ordinality t;
  elsif jsonb_typeof(v_json->'scriptBlocks')='array' then
   select string_agg(b.value->>'arabicDiacritic',' ' order by b.ordinality) into v_text
   from jsonb_array_elements(v_json->'scriptBlocks') with ordinality b;
  end if;
 elsif p_kind='transcript' then
  select youtube_id,raw_transcript into v_video,v_json from public.youtube_transcripts where id=p_id and status='ready';
  if jsonb_typeof(v_json->'content')='array' then
   select string_agg(coalesce(b.value->>'text',b.value->>'arabic'),' ' order by b.ordinality) into v_text
   from jsonb_array_elements(v_json->'content') with ordinality b;
  end if;
 else raise exception 'Invalid alignment source'; end if;
 v_text=trim(regexp_replace(v_text,'[[:space:]]+',' ','g'));
 if v_video is null or v_video !~ '^[A-Za-z0-9_-]{11}$' or coalesce(v_text,'')='' then return null; end if;
 return jsonb_build_object('youtube_id',v_video,'text',v_text,'revision',md5(v_video||E'\n'||v_text));
end $$;

create function public.word_alignment_enqueue(p_kind text,p_id uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_source jsonb; v_id uuid; v_words jsonb;
begin
 v_source=private.word_alignment_source(p_kind,p_id);
 update private.word_alignment_jobs set status='stale',lease_id=null,lease_until=null,updated_at=now()
 where source_kind=p_kind and source_id=p_id and status<>'stale'
 and (v_source is null or source_revision<>v_source->>'revision');
 if v_source is null then return null; end if;
 select words into v_words from private.word_alignment_jobs where youtube_id=v_source->>'youtube_id'
 and source_revision=v_source->>'revision' and status='succeeded' limit 1;
 insert into private.word_alignment_jobs(source_kind,source_id,source_revision,youtube_id,source_text,status,words)
 values(p_kind,p_id,v_source->>'revision',v_source->>'youtube_id',v_source->>'text',case when v_words is null then 'pending' else 'succeeded' end,v_words)
 on conflict(source_kind,source_id,source_revision) do update set status=case when private.word_alignment_jobs.status='stale' then 'pending' else private.word_alignment_jobs.status end
 returning id into v_id;
 return v_id;
end $$;

create function public.word_alignment_read(p_kind text,p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select j.words from private.word_alignment_jobs j
 where j.source_kind=p_kind and j.source_id=p_id and j.status='succeeded'
 and j.source_revision=private.word_alignment_source(p_kind,p_id)->>'revision' limit 1
$$;

create function public.word_alignment_claim(p_limit integer default 1) returns setof private.word_alignment_jobs
language plpgsql security invoker set search_path='' as $$
begin
 -- An interrupted synchronous provider request may have been billed. Never
 -- automatically resubmit it; retain it for operator reconciliation.
 update private.word_alignment_jobs set status='failed',error_code='request_uncertain',updated_at=now()
 where status='processing' and lease_until<now() and request_started_at is not null;
 return query with candidates as (
  select id from private.word_alignment_jobs where status='pending'
   or (status='processing' and lease_until<now() and request_started_at is null)
  order by created_at for update skip locked limit greatest(1,least(p_limit,5))
 ) update private.word_alignment_jobs j set status='processing',attempts=j.attempts+1,
 lease_id=gen_random_uuid(),lease_until=now()+interval '30 minutes',updated_at=now()
 from candidates c where j.id=c.id returning j.*;
end $$;

create function public.word_alignment_begin_request(p_id uuid,p_lease uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 update private.word_alignment_jobs set request_started_at=now(),updated_at=now()
 where id=p_id and lease_id=p_lease and status='processing' and lease_until>now() and request_started_at is null
 and source_revision=private.word_alignment_source(source_kind,source_id)->>'revision';
 return found;
end $$;

create function public.word_alignment_finish(p_id uuid,p_lease uuid,p_status text,p_words jsonb default null,p_error text default null,p_provider text default null,p_loss double precision default null) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if p_status not in ('succeeded','review','failed','pending') then raise exception 'Invalid alignment result'; end if;
 if p_status in ('succeeded','review') and (p_words is null or jsonb_typeof(p_words)<>'array' or jsonb_array_length(p_words)=0) then raise exception 'Missing aligned words'; end if;
 update private.word_alignment_jobs set status=case when source_revision=private.word_alignment_source(source_kind,source_id)->>'revision' then p_status else 'stale' end,
 words=p_words,error_code=p_error,provider=p_provider,alignment_loss=p_loss,lease_id=null,lease_until=null,
 request_started_at=case when p_status='pending' then null else request_started_at end,updated_at=now()
 where id=p_id and lease_id=p_lease and status='processing' and lease_until>now();
 return found;
end $$;

create function private.enqueue_word_alignment_source() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.word_alignment_enqueue(case when tg_table_name='episodes' then 'episode' else 'transcript' end,new.id);
 return new;
end $$;
create trigger word_alignment_episode after insert or update of transcript,youtube_id on public.episodes
 for each row execute function private.enqueue_word_alignment_source();
create trigger word_alignment_transcript after insert or update of raw_transcript,canonical_transcript,status,youtube_id on public.youtube_transcripts
 for each row execute function private.enqueue_word_alignment_source();

-- A later, explicitly authorised source deletion must also remove its derived
-- private text/cache. This migration itself deletes no existing source rows.
create function private.delete_word_alignment_source() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from private.word_alignment_jobs where source_id=old.id
 and source_kind=case when tg_table_name='episodes' then 'episode' else 'transcript' end;
 return old;
end $$;
create trigger word_alignment_episode_delete after delete on public.episodes for each row execute function private.delete_word_alignment_source();
create trigger word_alignment_transcript_delete after delete on public.youtube_transcripts for each row execute function private.delete_word_alignment_source();
revoke all on function private.delete_word_alignment_source() from public,anon,authenticated;
grant execute on function private.delete_word_alignment_source() to service_role;

revoke all on function private.word_alignment_source(text,uuid),private.enqueue_word_alignment_source(),
 public.word_alignment_enqueue(text,uuid),public.word_alignment_read(text,uuid),public.word_alignment_claim(integer),
 public.word_alignment_begin_request(uuid,uuid),public.word_alignment_finish(uuid,uuid,text,jsonb,text,text,double precision) from public,anon,authenticated;
grant execute on function private.word_alignment_source(text,uuid),private.enqueue_word_alignment_source(),
 public.word_alignment_enqueue(text,uuid),public.word_alignment_read(text,uuid),public.word_alignment_claim(integer),
 public.word_alignment_begin_request(uuid,uuid),public.word_alignment_finish(uuid,uuid,text,jsonb,text,text,double precision) to service_role;

create function public.word_alignment_stats() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('total',count(*),'pending',count(*) filter(where status='pending'),
 'processing',count(*) filter(where status='processing'),'succeeded',count(*) filter(where status='succeeded'),
 'review',count(*) filter(where status='review'),'failed',count(*) filter(where status='failed'),'stale',count(*) filter(where status='stale'))
 from private.word_alignment_jobs
$$;
revoke all on function public.word_alignment_stats() from public,anon,authenticated;
grant execute on function public.word_alignment_stats() to service_role;

-- Seed resumable jobs only; no alignment provider is called by this migration.
select public.word_alignment_enqueue('episode',id) from public.episodes where youtube_id is not null;
select public.word_alignment_enqueue('transcript',id) from public.youtube_transcripts where status='ready';
