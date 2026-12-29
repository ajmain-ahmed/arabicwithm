begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create or replace function private.website_public_rpc_rate_limit(
  p_bucket text,
  p_authenticated_limit integer,
  p_anonymous_limit integer
)
returns void
language plpgsql
security definer
set search_path = ''
set statement_timeout = '2s'
as $$
declare
  v_user uuid := (select auth.uid());
  v_role text := coalesce((select auth.jwt() ->> 'role'), '');
  v_limit integer;
  v_key text;
  v_result jsonb;
begin
  if v_role = 'service_role' then return; end if;
  if p_bucket !~ '^[a-z_]+$'
    or p_authenticated_limit not between 1 and 10000
    or p_anonymous_limit not between 1 and 10000 then
    raise exception 'Invalid public RPC rate limit' using errcode = '22023';
  end if;

  v_limit := case when v_user is null then p_anonymous_limit else p_authenticated_limit end;
  v_key := encode(sha256(convert_to(p_bucket || ':' || coalesce(v_user::text, 'anonymous'), 'UTF8')), 'hex');
  select public.website_rate_limit(v_key, v_limit, 60000) into v_result;
  if not coalesce((v_result ->> 'ok')::boolean, false) then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function private.website_public_rpc_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function private.website_public_rpc_rate_limit(text, integer, integer) to service_role;

alter function public.search_transcript_word(text, bigint, integer, integer)
  rename to search_transcript_word_public_impl;
alter function public.transcript_for_you_groups(text, bigint[], uuid[], integer, uuid[])
  rename to transcript_for_you_groups_public_impl;
alter function public.transcript_for_you_groups_list()
  rename to transcript_for_you_groups_list_public_impl;

create function public.search_transcript_word(p_word text, p_after bigint default 0, p_limit integer default 20, p_after_rank integer default 0)
returns table(segment_id bigint, transcript_id uuid, youtube_id text, title text, channel text, thumbnail text,
  duration_seconds double precision, original_text text, start_seconds double precision, end_seconds double precision,
  matched_surfaces text[], previous_text text, next_text text, previous_start double precision, next_end double precision,
  match_type text, match_rank integer, english_text text)
language plpgsql
volatile security definer
set search_path = ''
set statement_timeout = '6s'
as $$
begin
  perform private.website_public_rpc_rate_limit('transcript_search', 60, 300);
  return query select * from public.search_transcript_word_public_impl(p_word, p_after, p_limit, p_after_rank);
end;
$$;

create function public.transcript_for_you_groups(p_seed text, p_excluded bigint[] default '{}', p_recent uuid[] default '{}', p_limit integer default 5, p_group_ids uuid[] default '{}')
returns jsonb
language plpgsql
volatile security definer
set search_path = ''
set statement_timeout = '8s'
as $$
begin
  perform private.website_public_rpc_rate_limit('for_you_groups', 120, 600);
  return public.transcript_for_you_groups_public_impl(p_seed, p_excluded, p_recent, p_limit, p_group_ids);
end;
$$;

create function public.transcript_for_you_groups_list()
returns jsonb
language plpgsql
volatile security definer
set search_path = ''
set statement_timeout = '5s'
as $$
begin
  perform private.website_public_rpc_rate_limit('for_you_group_list', 60, 120);
  return public.transcript_for_you_groups_list_public_impl();
end;
$$;

revoke all on function public.search_transcript_word_public_impl(text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.transcript_for_you_groups_public_impl(text, bigint[], uuid[], integer, uuid[]) from public, anon, authenticated;
revoke all on function public.transcript_for_you_groups_list_public_impl() from public, anon, authenticated;
grant execute on function public.search_transcript_word_public_impl(text, bigint, integer, integer) to service_role;
grant execute on function public.transcript_for_you_groups_public_impl(text, bigint[], uuid[], integer, uuid[]) to service_role;
grant execute on function public.transcript_for_you_groups_list_public_impl() to service_role;

revoke all on function public.search_transcript_word(text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.transcript_for_you_groups(text, bigint[], uuid[], integer, uuid[]) from public, anon, authenticated;
revoke all on function public.transcript_for_you_groups_list() from public, anon, authenticated;
grant execute on function public.search_transcript_word(text, bigint, integer, integer) to anon, authenticated, service_role;
grant execute on function public.transcript_for_you_groups(text, bigint[], uuid[], integer, uuid[]) to anon, authenticated, service_role;
grant execute on function public.transcript_for_you_groups_list() to anon, authenticated, service_role;

commit;
notify pgrst, 'reload schema';
