// @vitest-environment node
import {beforeAll,afterAll,it,expect} from 'vitest'
import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
let db:PGlite
const user='11111111-1111-4111-8111-111111111111'
beforeAll(async()=>{
 db=new PGlite()
 await db.exec(readFileSync('test-fixtures/free-access.sql','utf8'))
 await db.exec(readFileSync('supabase/migrations/20261123203759_video_import_guardrails.sql','utf8'))
 await db.exec(`
 create table private.website_memory_starts(session_id uuid primary key,user_id uuid,state jsonb,updated_at timestamptz default now());
 create table public.memory_sessions(user_id uuid primary key,state jsonb,updated_at timestamptz default now());
 create table public.memory_reviews(user_id uuid,completion_id uuid,card_id text,rating text,activity_date date,xp integer);
 create table private.memory_entitlement_sessions(user_id uuid,session_id text,state jsonb,completed_at timestamptz);
 create table public.leaderboard_groups(id uuid default gen_random_uuid(),owner_id uuid);
 create table transcript_private.settings(singleton boolean,cooldown_seconds integer,daily_limit integer);
 create function public.website_memory_session_usage(uuid) returns integer language sql as $$select count(*)::integer from private.website_memory_starts where user_id=$1$$;
 create table private.website_for_you_daily(user_id uuid,activity_date date,lease_id uuid,lease_until timestamptz,used_ms integer default 0,reported_ms bigint default 0,touched_at timestamptz,primary key(user_id,activity_date));
 create table books(id uuid primary key,is_completed boolean,premium_exempt boolean,free_chapter_count integer);
 create table chapters(id uuid primary key,book_id uuid,slug text,title text,chapter_number integer,content jsonb,is_published boolean);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function public.account_has_premium(uuid) returns boolean language sql as $$select private.has_premium($1)$$;
 `)
 await db.exec(readFileSync('supabase/migrations/20261228120100_free_learning_access.sql','utf8'))
 await db.exec('create trigger owned_group_limit before insert on public.leaderboard_groups for each row execute function private.enforce_owned_group_limit()')
},30000)
afterAll(async()=>{await db?.close()})
it('allows repeated valid Memory sessions but preserves queue and owner validation',async()=>{
 const make=()=>({sessionId:randomUUID(),cards:[{id:'source'}],completionIds:[randomUUID()],index:0,completed:0,sessionXp:0})
 for(let i=0;i<2;i++)expect((await db.query<{result:{accepted:boolean}}>('select website_begin_memory_session($1,$2) result',[user,make()])).rows[0].result.accepted).toBe(true)
 const state=make();await db.query('select website_begin_memory_session($1,$2)',[user,state])
 await expect(db.query('select website_begin_memory_session($1,$2)',[randomUUID(),state])).rejects.toThrow('Forbidden')
 await expect(db.query('select website_begin_memory_session($1,$2)',[user,{...make(),cards:[]}])).rejects.toThrow('Invalid session queue')
})
it('unlocks For You without altering actual subscription membership',async()=>{
 expect((await db.query<{result:{unlimited:boolean}}>('select website_for_you_usage($1) result',[user])).rows[0].result.unlimited).toBe(true)
 expect((await db.query<{premium:boolean}>('select private.has_premium($1) premium',[user])).rows[0].premium).toBe(false)
})
it('grants imports the former paid duration while retaining privacy and resource limits',async()=>{
 const args=[user,'abcdefghij0','https://www.youtube.com/watch?v=abcdefghij0',720,'{}']
 const id=(await db.query<{id:string}>('select transcript_private.register_gemini_youtube_transcript($1,$2,$3,$4,$5) id',args)).rows[0].id
 expect(id).toBeTruthy()
 await expect(db.query('select transcript_private.register_gemini_youtube_transcript($1,$2,$3,$4,$5)',[randomUUID(),...args.slice(1)])).rejects.toThrow('transcript_private')
 await expect(db.query('select transcript_private.register_gemini_youtube_transcript($1,$2,$3,$4,$5)',[user,'abcdefghij1',args[2],721,'{}'])).rejects.toThrow('12 minutes')
})
it('keeps drafts and unreleased books inaccessible through the database reader',async()=>{
 const book=randomUUID(),chapter=randomUUID()
 await db.query('insert into books values($1,true,false,0)',[book])
 await db.query("insert into chapters values($1,$2,'chapter','Chapter',5,'[]',true)",[chapter,book])
 await expect(db.query('select read_book_chapter($1)',[chapter])).rejects.toThrow('Sign in')
 await db.query("select set_config('test.uid',$1,false)",[user])
 expect((await db.query<{result:{id:string}}>('select read_book_chapter($1) result',[chapter])).rows[0].result.id).toBe(chapter)
 await db.query('update chapters set is_published=false where id=$1',[chapter])
 await expect(db.query('select read_book_chapter($1)',[chapter])).rejects.toThrow('unavailable')
 await db.query('update chapters set is_published=true where id=$1',[chapter]);await db.query('update books set is_completed=false where id=$1',[book])
 await expect(db.query('select read_book_chapter($1)',[chapter])).rejects.toThrow('unavailable')
})
it('removes legacy learning and owned-group caps without removing owner checks',async()=>{
 await db.query("select set_config('test.uid',$1,false)",[user])
 await db.query("insert into private.memory_entitlement_sessions values($1,'finished','{}',now())",[user])
 const state={sessionId:randomUUID(),cards:[{id:'card'}]}
 expect((await db.query<{state:unknown}>('select private.begin_memory_session($1) state',[state])).rows[0].state).toEqual(state)
 await db.query('insert into public.leaderboard_groups(owner_id) values($1),($1)',[user])
 await expect(db.query('insert into public.leaderboard_groups(owner_id) values($1)',[randomUUID()])).rejects.toThrow('Not authorised')
})
it('keeps new policy functions service-only and supports restoring membership limits',async()=>{
 await db.exec('set role authenticated')
 await expect(db.query('select private.learning_has_access($1)',[user])).rejects.toThrow(/permission denied/)
 await db.exec('reset role;create or replace function private.membership_enabled() returns boolean language sql immutable as $$select true$$')
 expect((await db.query<{allowed:boolean}>('select private.learning_has_access($1) allowed',[user])).rows[0].allowed).toBe(false)
})
it('restores the exact captured baseline without deleting learning records',async()=>{
 const before=(await db.query<{count:number}>('select count(*)::integer count from private.website_memory_starts')).rows[0].count
 await db.exec(readFileSync('supabase/migrations/20261228120000_export_free_access_policy_baseline.sql','utf8'))
 const state={sessionId:randomUUID(),cards:[{id:'source'}],completionIds:[randomUUID()],index:0,completed:0,sessionXp:0}
 expect((await db.query<{result:{accepted:boolean}}>('select website_begin_memory_session($1,$2) result',[user,state])).rows[0].result.accepted).toBe(false)
 expect((await db.query<{count:number}>('select count(*)::integer count from private.website_memory_starts')).rows[0].count).toBe(before)
})
