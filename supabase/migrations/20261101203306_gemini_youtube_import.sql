-- Extend the existing canonical row and durable worker; no second job/content store.
alter table public.youtube_transcripts
  add column created_by uuid references auth.users(id) on delete set null,
  add column source_url text,
  add column generation_model text,
  add column prompt_version text,
  add column generation_completed_at timestamptz,
  add column quality_notes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(quality_notes)='array');
create index transcript_creator_active_idx on public.youtube_transcripts(created_by,status)
  where created_by is not null;
-- Keep ownership, source receipt and provider configuration private. Existing
-- column grants and RLS still control the creator's safe viewer fields.
grant select(quality_notes) on public.youtube_transcripts to anon,authenticated;
alter table public.youtube_transcripts drop constraint youtube_transcripts_source_origin_check;
alter table public.youtube_transcripts add constraint youtube_transcripts_source_origin_check
  check(source_origin in ('legacy_unknown','awm','website_admin_transcript','user_import'));

alter table public.transcript_groups add column system_key text unique;
do $$
declare imported uuid;
begin
  select id into imported from public.transcript_groups where lower(name)='imported'
    order by created_at,id limit 1;
  if imported is null then
    insert into public.transcript_groups(name,system_key) values('Imported','imported');
  else
    update public.transcript_groups set system_key='imported' where id=imported;
  end if;
end $$;
create function transcript_private.protect_system_transcript_group() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.system_key is not null and (tg_op='DELETE' or new.system_key is distinct from old.system_key) then
    raise exception 'System groups can be renamed but cannot be removed';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function transcript_private.protect_system_transcript_group() from public,anon,authenticated;
create trigger protect_system_transcript_group before delete or update on public.transcript_groups
  for each row execute function transcript_private.protect_system_transcript_group();

create function transcript_private.register_gemini_youtube_transcript(p_user uuid,p_youtube_id text,p_source_url text)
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
  end if;
  if exists(select 1 from public.youtube_transcripts where created_by=p_user
    and id is distinct from previous.id and status in ('queued','processing','indexing')) then raise exception 'concurrent_import'; end if;
  -- Existing configured cooldown and daily limits, retry safeguards and unique
  -- YouTube identity remain authoritative. The whole operation is atomic.
  result:=public.register_youtube_transcript(p_user,p_youtube_id);
  if previous.id is null then
    update public.youtube_transcripts set provider='gemini',created_by=p_user,source_url=p_source_url,
      source_origin='user_import',searchable=false,explore_published=false,feed_eligible=true where id=result;
    select id into strict imported from public.transcript_groups where system_key='imported';
    insert into public.admin_manual_transcripts(transcript_id,group_id) values(result,imported);
  end if;
  return result;
end $$;
revoke all on function transcript_private.register_gemini_youtube_transcript(uuid,text,text) from public,anon,authenticated;
grant execute on function transcript_private.register_gemini_youtube_transcript(uuid,text,text) to service_role;
create function public.register_gemini_youtube_transcript(p_user uuid,p_youtube_id text,p_source_url text)
returns uuid language sql security invoker set search_path='' as $$
  select transcript_private.register_gemini_youtube_transcript(p_user,p_youtube_id,p_source_url);
$$;
revoke all on function public.register_gemini_youtube_transcript(uuid,text,text) from public,anon,authenticated;
grant execute on function public.register_gemini_youtube_transcript(uuid,text,text) to service_role;

-- Protect private drafts through ALL existing registration paths, including
-- legacy endpoints. Merely knowing a video ID must never grant draft access.
create function transcript_private.protect_import_library_link() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.youtube_transcripts t where t.id=new.transcript_id
    and t.source_origin='user_import' and t.created_by is distinct from new.user_id
    and not(t.status='ready' and (t.searchable or t.explore_published)))
    and public.account_role(new.user_id) is distinct from 'admin' then raise exception 'transcript_private'; end if;
  return new;
end $$;
revoke all on function transcript_private.protect_import_library_link() from public,anon,authenticated;
create trigger protect_import_library_link before insert or update on public.user_video_library
  for each row execute function transcript_private.protect_import_library_link();

-- Completion is processing state, not a public publishing action. No destination
-- flag is changed here. The creator retains the existing private Library link.
create function transcript_private.complete_generated_transcript() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.source_origin='user_import' and new.status='ready' and old.status<>'ready' then
    new.generation_completed_at:=coalesce(old.generation_completed_at,now());
  end if;
  return new;
end $$;
revoke all on function transcript_private.complete_generated_transcript() from public,anon,authenticated;
create trigger complete_generated_transcript before update of status on public.youtube_transcripts
  for each row execute function transcript_private.complete_generated_transcript();

-- Reuse Admin editing, downloads, group moves and classification. Generation
-- provenance survives later editing; manual transcripts keep their old rules.
create or replace function transcript_private.manual_transcript_allowed(p_id uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.youtube_transcripts t where t.id=p_id
    and ((t.provider='manual' and t.source_origin='website_admin_transcript') or t.source_origin='user_import')
    and t.episode_id is null and not exists(select 1 from public.episodes e where e.youtube_id=t.youtube_id));
$$;

-- Preserve the current Admin response shape and all existing feed exclusions.
-- Fail closed if the upstream SQL contracts have changed.
do $$
declare f record; definition text;
begin
  definition:=pg_get_functiondef('public.admin_list_manual_transcripts(uuid,integer,text,uuid,boolean)'::regprocedure);
  if position('t.provider=''manual'' and t.source_origin=''website_admin_transcript''' in definition)=0
    or position('normalise_admin_title(t.title),needle)>0' in definition)=0 then
    raise exception 'Admin list contract changed; review Gemini migration';
  end if;
  definition:=replace(definition,'t.provider=''manual'' and t.source_origin=''website_admin_transcript''',
    '((t.provider=''manual'' and t.source_origin=''website_admin_transcript'') or t.source_origin=''user_import'')');
  definition:=replace(definition,'normalise_admin_title(t.title),needle)>0',
    'normalise_admin_title(t.title),needle)>0 or strpos(lower(t.youtube_id),lower(btrim(p_search)))>0
      or exists(select 1 from public.transcript_segments s where s.transcript_id=t.id
        and strpos(transcript_private.normalise_admin_title(s.original_text),needle)>0)');
  execute definition;
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='public' and p.proname in
      ('transcript_for_you','transcript_for_you_groups','transcript_for_you_groups_impl','transcript_for_you_groups_list'))
      or (n.nspname='transcript_private' and p.proname in
      ('for_you_source_allowed','enforce_website_for_you_segment_exclusion','enforce_website_for_you_video_exclusion'))
  loop
    definition:=pg_get_functiondef(f.oid);
    definition:=replace(definition,'t.source_origin=''website_admin_transcript''',
      't.source_origin in (''website_admin_transcript'',''user_import'')');
    execute replace(definition,'new.source_origin=''website_admin_transcript''',
      'new.source_origin in (''website_admin_transcript'',''user_import'')');
  end loop;
end $$;

-- Shared server-side Admin receipt for canonical download, JSON editor and
-- diagnostics. Verified server actor only; no new user edit permission.
create function transcript_private.admin_imported_transcript(p_actor uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if p_actor is null or public.account_role(p_actor) is distinct from 'admin' then raise exception 'Forbidden'; end if;
  select jsonb_build_object('transcript',t.canonical_transcript,'raw_transcript',t.raw_transcript,
    'id',t.id,'youtube_id',t.youtube_id,'title',t.title,'source_url',t.source_url,
    'duration_seconds',t.duration_seconds,'created_by',t.created_by,'created_at',t.created_at,
    'generation_model',t.generation_model,'prompt_version',t.prompt_version,'status',t.status,
    'quality_notes',t.quality_notes,'error_code',t.error_code,'searchable',t.searchable,
    'explore_published',t.explore_published,'group_id',m.group_id,'updated_at',t.updated_at)
    into result from public.youtube_transcripts t left join public.admin_manual_transcripts m on m.transcript_id=t.id
    where t.id=p_id;
  return result;
end $$;
revoke all on function transcript_private.admin_imported_transcript(uuid,uuid) from public,anon,authenticated;
grant execute on function transcript_private.admin_imported_transcript(uuid,uuid) to service_role;
create function public.admin_imported_transcript(p_actor uuid,p_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select transcript_private.admin_imported_transcript(p_actor,p_id);
$$;
revoke all on function public.admin_imported_transcript(uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_imported_transcript(uuid,uuid) to service_role;
notify pgrst,'reload schema';
