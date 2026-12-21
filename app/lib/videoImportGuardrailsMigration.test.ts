// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

let db: PGlite
const free = '11111111-1111-4111-8111-111111111111'
const premium = '22222222-2222-4222-8222-222222222222'
const legacy = '33333333-3333-4333-8333-333333333333'
const metadata = JSON.stringify({ title: 'Arabic video', author: { displayName: 'Channel' }, media: { duration: 300, thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg' } })

async function register(user: string, id: string, seconds: number | null, data = metadata) {
  const result = await db.query<{ id: string }>('select public.register_gemini_youtube_transcript($1,$2,$3,$4,$5) id', [user, id, `https://www.youtube.com/watch?v=${id}`, seconds, data])
  return result.rows[0].id
}
async function ready(id: string) {
  await db.query('update public.youtube_transcripts set status=$2 where id=$1', [id, 'ready'])
}
async function usage(user: string) {
  const result = await db.query<{ count: number; video_seconds: number }>('select count,video_seconds from transcript_private.submissions where user_id=$1', [user])
  return result.rows[0]
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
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
    insert into auth.users values('${free}'),('${premium}'),('${legacy}');
    insert into private.manual_premium_grants values('${premium}',true,'Test');
  `)
  await db.exec(readFileSync('supabase/migrations/20261123203759_video_import_guardrails.sql', 'utf8'))
}, 20000)
afterAll(async () => { await db?.close() })

describe('video import quota migration', () => {
  it('enforces free duration and daily limits without charging active or failed jobs', async () => {
    await expect(register(free, 'aaaaaaaaaaa', 301)).rejects.toThrow('Free accounts are limited to 5 minutes per video.')
    const id = await register(free, 'aaaaaaaaaaa', 300)
    expect((await usage(free)).count).toBe(0)
    expect(await register(free, 'aaaaaaaaaaa', 300)).toBe(id)
    await expect(register(free, 'bbbbbbbbbbb', 10)).rejects.toThrow('concurrent_import')
    await db.query('update public.youtube_transcripts set status=$2,error_code=$3 where id=$1', [id, 'failed', 'provider_generation_transient'])
    expect((await usage(free)).count).toBe(0)
  })

  it('counts a ready free import once and rejects the next daily submission', async () => {
    const id = (await db.query<{ id: string }>('select id from public.youtube_transcripts where youtube_id=$1', ['aaaaaaaaaaa'])).rows[0].id
    await db.query('update public.youtube_transcripts set status=$2 where id=$1', [id, 'queued'])
    await ready(id)
    expect(await usage(free)).toEqual({ count: 1, video_seconds: 300 })
    expect(await register(free, 'aaaaaaaaaaa', 300)).toBe(id)
    expect((await usage(free)).count).toBe(1)
    await expect(register(free, 'bbbbbbbbbbb', 10)).rejects.toThrow('Free accounts are limited to 1 video per day')
  })

  it('enforces premium duration, video-count and minute limits', async () => {
    await expect(register(premium, 'ccccccccccc', 721)).rejects.toThrow('AWM+ accounts are limited to 12 minutes per video.')
    for (const [id, seconds] of [['ccccccccccc', 720], ['ddddddddddd', 720], ['eeeeeeeeeee', 360]] as const) {
      await register(premium, id, seconds)
      const row = (await db.query<{ id: string }>('select id from public.youtube_transcripts where youtube_id=$1', [id])).rows[0].id
      await ready(row)
    }
    expect(await usage(premium)).toEqual({ count: 3, video_seconds: 1800 })
    await expect(register(premium, 'fffffffffff', 1)).rejects.toThrow('AWM+ accounts are limited to 3 videos or 30 video-minutes per day.')
  })

  it('keeps the three-argument client compatible and service-only registration', async () => {
    const id = (await db.query<{ id: string }>('select public.register_gemini_youtube_transcript($1,$2,$3) id', [legacy, 'ggggggggggg', 'https://www.youtube.com/watch?v=ggggggggggg'])).rows[0].id
    expect(id).toBeTruthy()
    expect((await usage(legacy)).count).toBe(0)
    const privileges = (await db.query<{ allowed: boolean }>("select has_function_privilege('authenticated','public.register_gemini_youtube_transcript(uuid,text,text,integer,jsonb)','execute') allowed")).rows[0].allowed
    expect(privileges).toBe(false)
  })
})
