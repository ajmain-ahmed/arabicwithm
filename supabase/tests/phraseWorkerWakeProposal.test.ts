// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
let db: PGlite
beforeAll(async () => {
  db=new PGlite()
  await db.exec(`create role service_role; create role anon; create schema transcript_private; create schema net;
    create table transcript_private.settings(singleton boolean,endpoint text,worker_token text);
    insert into transcript_private.settings values(true,'https://worker.fixture','fixture-only-token');
    create table youtube_transcripts(status text,next_attempt_at timestamptz);
    create table transcript_private.translations(status text,next_attempt_at timestamptz);
    create table content_enrichment_jobs(status text,next_attempt_at timestamptz,lease_until timestamptz);
    create table net.outbox(url text,headers jsonb,body jsonb);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $f$
    begin insert into net.outbox values(url,headers,body);return 1;end $f$;`)
  await db.exec(readFileSync('docs/proposals/phrase-worker-wake-before.sql','utf8'))
  await db.exec(`revoke all on function transcript_private.wake_worker() from public; grant execute on function transcript_private.wake_worker() to service_role;`)
},30000)
afterAll(()=>db?.close())
beforeEach(async()=>{await db.exec(`truncate youtube_transcripts,transcript_private.translations,content_enrichment_jobs,net.outbox;`);await db.exec(readFileSync('docs/proposals/phrase-worker-wake.sql','utf8'))})
it('reproduces the existing phrase-only scheduling gap and fixes its dispatch',async()=>{
  await db.exec(readFileSync('docs/proposals/phrase-worker-wake-before.sql','utf8'))
  await db.exec(`insert into content_enrichment_jobs values('queued',now(),null);select transcript_private.wake_worker();`)
  expect((await db.query('select * from net.outbox')).rows).toHaveLength(0)
  await db.exec(readFileSync('docs/proposals/phrase-worker-wake.sql','utf8'))
  await db.exec('select transcript_private.wake_worker()')
  expect((await db.query('select body,headers from net.outbox')).rows).toEqual([{body:{action:'work'},headers:{'Content-Type':'application/json','x-transcript-worker':'fixture-only-token'}}])
})
it('does not wake on empty queues, future retries, review warnings or unexpired leases',async()=>{
  await db.exec(`select transcript_private.wake_worker();insert into content_enrichment_jobs values('warnings',now(),null),('queued',now()+interval '1 day',null),('processing',now(),now()+interval '1 day');select transcript_private.wake_worker();`)
  expect((await db.query('select * from net.outbox')).rows).toHaveLength(0)
})
it('preserves the existing work payload when building typed JSON',async()=>{
  await db.exec(readFileSync('docs/proposals/phrase-worker-wake-before.sql','utf8'))
  await db.exec(`insert into youtube_transcripts values('queued',now())`)
  await db.exec('select transcript_private.wake_worker()')
  await db.exec(readFileSync('docs/proposals/phrase-worker-wake.sql','utf8'))
  await db.exec('select transcript_private.wake_worker()')
  expect((await db.query('select body from net.outbox')).rows).toEqual([{body:{action:'work'}},{body:{action:'work'}}])
})
it('recovers an expired processing lease',async()=>{
  await db.exec(`insert into content_enrichment_jobs values('processing',now(),now()-interval '1 minute');select transcript_private.wake_worker();`)
  expect((await db.query('select * from net.outbox')).rows).toHaveLength(1)
})
it('preserves transcript/translation dispatch with valid JSON and existing permissions',async()=>{
  await db.exec(`insert into youtube_transcripts values('queued',now());select transcript_private.wake_worker();truncate youtube_transcripts;insert into transcript_private.translations values('queued',now());select transcript_private.wake_worker();`)
  expect((await db.query('select body from net.outbox')).rows).toEqual([{body:{action:'work'}},{body:{action:'work'}}])
  expect((await db.query(`select has_function_privilege('anon','transcript_private.wake_worker()','execute') anon,has_function_privilege('service_role','transcript_private.wake_worker()','execute') service`)).rows).toEqual([{anon:false,service:true}])
})
