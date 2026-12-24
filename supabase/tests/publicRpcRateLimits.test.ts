// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'

let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.user_id', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('role', current_setting('test.role', true))
    $$;
  `)
  await db.exec(readFileSync('supabase/migrations/20261110154753_durable_website_rate_limits.sql', 'utf8'))
  await db.exec(`
    create function public.search_transcript_word(text, bigint, integer, integer)
    returns table(segment_id bigint, transcript_id uuid, youtube_id text, title text, channel text, thumbnail text,
      duration_seconds double precision, original_text text, start_seconds double precision, end_seconds double precision,
      matched_surfaces text[], previous_text text, next_text text, previous_start double precision, next_end double precision,
      match_type text, match_rank integer, english_text text)
    language sql security definer set search_path = '' as $$
      select null::bigint, null::uuid, null::text, null::text, null::text, null::text,
        null::double precision, null::text, null::double precision, null::double precision,
        null::text[], null::text, null::text, null::double precision, null::double precision,
        null::text, null::integer, null::text
    $$;
    create function public.transcript_for_you_groups(text, bigint[], uuid[], integer, uuid[])
      returns jsonb language sql security definer set search_path = '' as $$select '[]'::jsonb$$;
    create function public.transcript_for_you_groups_list()
      returns jsonb language sql security definer set search_path = '' as $$select '[]'::jsonb$$;
  `)
  await db.exec(readFileSync('supabase/migrations/20261223234732_public_rpc_rate_limits.sql', 'utf8'))
}, 30000)

afterAll(async () => { await db?.close() })

it('enforces an anonymous ceiling and independent signed-in limits', async () => {
  await db.exec(`set test.role = 'authenticated'; set test.user_id = '11111111-1111-4111-8111-111111111111'`)
  const call = () => db.query(`select private.website_public_rpc_rate_limit('test', 2, 2)`)
  await call()
  await call()
  await expect(call()).rejects.toThrow('rate_limit')

  await db.exec(`set test.user_id = '22222222-2222-4222-8222-222222222222'`)
  await call()
  await call()

  await db.exec(`set test.role = 'anon'; set test.user_id = ''`)
  await call()
  await call()
  await expect(call()).rejects.toThrow('rate_limit')
})

it('keeps the public signatures while hiding implementations and bypassing only service role calls', async () => {
  for (const fn of [
    'public.search_transcript_word_public_impl(text,bigint,integer,integer)',
    'public.transcript_for_you_groups_public_impl(text,bigint[],uuid[],integer,uuid[])',
    'public.transcript_for_you_groups_list_public_impl()',
  ]) {
    for (const role of ['anon', 'authenticated']) {
      expect((await db.query<{ allowed: boolean }>('select has_function_privilege($1, $2, $3) allowed', [role, fn, 'execute'])).rows[0].allowed).toBe(false)
    }
  }
  for (const fn of [
    'public.search_transcript_word(text,bigint,integer,integer)',
    'public.transcript_for_you_groups(text,bigint[],uuid[],integer,uuid[])',
    'public.transcript_for_you_groups_list()',
  ]) {
    for (const role of ['anon', 'authenticated', 'service_role']) {
      expect((await db.query<{ allowed: boolean }>('select has_function_privilege($1, $2, $3) allowed', [role, fn, 'execute'])).rows[0].allowed).toBe(true)
    }
  }

  const key = await db.query<{ key: string }>(`select encode(sha256(convert_to('for_you_groups:anonymous', 'UTF8')), 'hex') key`)
  await db.query('insert into private.website_rate_limits values ($1, 600, now() + interval \'1 minute\')', [key.rows[0].key])
  await db.exec(`set test.role = 'anon'; set test.user_id = ''`)
  await expect(db.query(`select public.transcript_for_you_groups('seed')`)).rejects.toThrow('rate_limit')

  await db.exec(`set test.role = 'service_role'`)
  expect((await db.query<{ result: unknown[] }>(`select public.transcript_for_you_groups('seed') result`)).rows[0].result).toEqual([])
})
