// @vitest-environment node
import {PGlite} from '@electric-sql/pglite'
import {beforeAll,afterAll,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
const id='11111111-1111-4111-8111-111111111111';let db:PGlite
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table episodes(id uuid primary key,youtube_id text,transcript jsonb);
 create table youtube_transcripts(id uuid primary key,youtube_id text,raw_transcript jsonb,canonical_transcript jsonb,status text);`)
 await db.query('insert into episodes values($1,$2,$3)',[id,'abcdefghij0',[{tokens:[{arabic:'أهلاً',english:'hello'},{arabic:'بك',english:'you'}],timestamp:'00:01',translation:'Hello'}]])
 await db.exec(readFileSync('supabase/migrations/20261231164634_word_alignment_jobs.sql','utf8'))
},30000)
afterAll(async()=>{await db?.close()})
it('seeds jobs without rewriting source content, deduplicates and locks work',async()=>{
 const source=(await db.query<{transcript:unknown}>('select transcript from episodes')).rows[0].transcript
 await db.query("select word_alignment_enqueue('episode',$1)",[id])
 expect((await db.query<{n:number}>('select count(*)::integer n from private.word_alignment_jobs')).rows[0].n).toBe(1)
 const claimed=(await db.query<{id:string;lease_id:string}>('select * from word_alignment_claim(1)')).rows[0]
 expect(claimed.lease_id).toBeTruthy();expect((await db.query('select * from word_alignment_claim(1)')).rows).toHaveLength(0)
 expect((await db.query<{transcript:unknown}>('select transcript from episodes')).rows[0].transcript).toEqual(source)
})
it('prevents anonymous/authenticated access to private text and service RPCs',async()=>{
 for(const role of ['anon','authenticated']){
  expect((await db.query<{allowed:boolean}>("select has_function_privilege($1,'public.word_alignment_read(text,uuid)','execute') allowed",[role])).rows[0].allowed).toBe(false)
  expect((await db.query<{allowed:boolean}>("select has_table_privilege($1,'private.word_alignment_jobs','select') allowed",[role])).rows[0].allowed).toBe(false)
 }
})
it('invalidates stale jobs on edit and refuses a stale lease result',async()=>{
 const old=(await db.query<{id:string;lease_id:string}>('select id,lease_id from private.word_alignment_jobs')).rows[0]
 await db.query("update episodes set transcript='[{\"tokens\":[{\"arabic\":\"نص جديد\"}]}]' where id=$1",[id])
 expect((await db.query<{ok:boolean}>("select word_alignment_finish($1,$2,'succeeded','[{\"text\":\"أهلاً\",\"start\":1,\"end\":2}]') ok",[old.id,old.lease_id])).rows[0].ok).toBe(false)
 expect((await db.query('select * from word_alignment_claim(1)')).rows).toHaveLength(1)
})
it('does not automatically re-bill interrupted provider requests',async()=>{
 const job=(await db.query<{id:string;lease_id:string}>("select id,lease_id from private.word_alignment_jobs where status='processing'")).rows[0]
 await db.query('select word_alignment_begin_request($1,$2)',[job.id,job.lease_id])
 await db.query("update private.word_alignment_jobs set lease_until=now()-interval '1 second' where id=$1",[job.id])
 expect((await db.query('select * from word_alignment_claim(1)')).rows).toHaveLength(0)
 expect((await db.query<{error_code:string}>('select error_code from private.word_alignment_jobs where id=$1',[job.id])).rows[0].error_code).toBe('request_uncertain')
})
it('rolls back automatic queueing without changing source rows or old results',async()=>{
 const before=(await db.query<{transcript:unknown}>('select transcript from episodes')).rows[0].transcript
 const count=(await db.query<{n:number}>('select count(*)::integer n from private.word_alignment_jobs')).rows[0].n
 await db.exec('begin; drop trigger word_alignment_episode on public.episodes; drop trigger word_alignment_transcript on public.youtube_transcripts; commit;')
 expect((await db.query<{transcript:unknown}>('select transcript from episodes')).rows[0].transcript).toEqual(before)
 await db.query("update episodes set transcript='[{\"tokens\":[{\"arabic\":\"بعد التراجع\"}]}]' where id=$1",[id])
 expect((await db.query<{n:number}>('select count(*)::integer n from private.word_alignment_jobs')).rows[0].n).toBe(count)
})
