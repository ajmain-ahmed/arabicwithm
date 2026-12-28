
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private; create schema transcript_private;
    create table auth.users(id uuid primary key);
    create table private.manual_premium_grants(user_id uuid primary key,enabled boolean,reason text);
    create function private.has_premium(p uuid) returns boolean language sql as $$select coalesce((select enabled from private.manual_premium_grants where user_id=p),false)$$;
    create function public.account_role(p uuid) returns text language sql as $$select 'user'$$;
    create table public.episodes(id uuid primary key default gen_random_uuid(),youtube_id text,created_at timestamptz not null default now());
    create table public.youtube_transcripts(
      id uuid primary key default gen_random_uuid(),youtube_id text unique,canonical_url text not null,title text not null,channel text not null default '',thumbnail text not null default '',
      episode_id uuid,provider text not null default 'supadata',created_by uuid,source_url text,source_origin text not null default 'legacy_unknown',
      searchable boolean not null default true,explore_published boolean not null default false,feed_eligible boolean not null default true,
      duration_seconds double precision,provider_metadata jsonb,status text not null default 'queued',error_code text,raw_transcript jsonb,
      provider_job_id text,request_started_at timestamptz,lease_id uuid,lease_until timestamptz,next_attempt_at timestamptz not null default now(),
      attempts integer not null default 0,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
    );
    create table transcript_private.submissions(user_id uuid primary key,day date not null default current_date,count integer not null default 0,last_at timestamptz not null default '-infinity');
    create table public.user_video_library(user_id uuid not null,transcript_id uuid not null,added_at timestamptz not null default now(),primary key(user_id,transcript_id));
    create table public.transcript_groups(id uuid primary key default gen_random_uuid(),name text not null,system_key text unique,created_at timestamptz not null default now());
    insert into public.transcript_groups(name,system_key) values('Imports','app_imports');
    create table public.admin_manual_transcripts(transcript_id uuid not null,group_id uuid);
    create function public.register_youtube_transcript(p_user uuid,p_youtube_id text) returns uuid language plpgsql as $$begin raise exception 'Unexpected legacy registration'; end$$;
    insert into auth.users values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
    insert into private.manual_premium_grants values('22222222-2222-4222-8222-222222222222',true,'Test');
  