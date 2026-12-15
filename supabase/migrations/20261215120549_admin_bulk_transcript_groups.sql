-- Association-only moves; all validations and updates share one transaction.
create or replace function public.admin_bulk_move_transcripts(p_actor uuid,p_source uuid,p_destination uuid,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item record; version timestamptz; membership uuid; moved integer; english_destination boolean;
begin
 if p_actor is null or public.account_role(p_actor) is distinct from 'admin' then raise exception 'Forbidden'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 10000 then raise exception 'Invalid selection'; end if;
 if p_source is not distinct from p_destination then raise exception 'Choose a different group'; end if;
 perform pg_advisory_xact_lock(82741602);
 if p_destination is not null and not exists(select 1 from public.transcript_groups where id=p_destination and coalesce(system_key,'') not in ('app_imports','imported')) then raise exception 'Invalid destination group'; end if;
 if (select count(distinct x.id) from jsonb_to_recordset(p_items) x(id uuid,updated_at timestamptz))<>jsonb_array_length(p_items) then raise exception 'Duplicate selection'; end if;
 with recursive ancestry as (
 select id,parent_id from public.transcript_groups where id=p_destination
 union select g.id,g.parent_id from public.transcript_groups g join ancestry a on g.id=a.parent_id
 ) select exists(select 1 from ancestry where id='5b98c563-5c35-4696-98e1-06aa000eb622') into english_destination;
 for item in select * from jsonb_to_recordset(p_items) x(id uuid,updated_at timestamptz) order by id loop
  perform pg_advisory_xact_lock(hashtextextended(item.id::text,82741603));
  select updated_at into version from public.youtube_transcripts where id=item.id for update;
  if not found or item.updated_at is null or version is distinct from item.updated_at then raise exception 'Selection changed; reload the group'; end if;
  select group_id into membership from public.admin_manual_transcripts where transcript_id=item.id for update;
  if not found or membership is distinct from p_source then raise exception 'Selection changed; reload the group'; end if;
  if english_destination and not exists(select 1 from public.youtube_transcripts where id=item.id and raw_transcript->>'source_language'='en') then raise exception 'English groups require English sources. No audio language or content was changed.'; end if;
 end loop;
 update public.admin_manual_transcripts set group_id=p_destination where transcript_id in (select x.id from jsonb_to_recordset(p_items) x(id uuid));
 get diagnostics moved=row_count;
 return moved;
end $$;
revoke all on function public.admin_bulk_move_transcripts(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_bulk_move_transcripts(uuid,uuid,uuid,jsonb) to service_role;
