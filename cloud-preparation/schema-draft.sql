-- DESIGN DRAFT: do not apply to a hosted project without explicit approval.
-- No data, users, credentials or external endpoints are included.
begin;
create table public.logbook_sync_records (
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('docking','shift','archive','setting','aircraft_meta')),
  record_id text not null check (length(record_id) between 1 and 200),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  revision bigint not null check (revision between 1 and 9007199254740991),
  mutation_id uuid not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, kind, record_id)
);
alter table public.logbook_sync_records enable row level security;
alter table public.logbook_sync_records force row level security;
revoke all on public.logbook_sync_records from public, anon, authenticated;
grant select on public.logbook_sync_records to authenticated;
create policy read_own_records on public.logbook_sync_records for select to authenticated
  using (owner_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false');

-- Writes go through this atomic compare-and-swap function ONLY.
-- SECURITY DEFINER is necessary because direct client writes are revoked.
-- Every query is explicitly owner-scoped; no caller-supplied owner ID.
-- Deployment requires verifying the migration owner and adversarial RLS/RPC tests.
create function public.logbook_apply_mutation(
  p_kind text, p_record_id text, p_expected_revision bigint,
  p_mutation_id uuid, p_action text, p_payload jsonb default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  item public.logbook_sync_records%rowtype;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('docking','shift','archive','setting','aircraft_meta')
     or p_record_id is null or length(p_record_id) not between 1 and 200
     or p_expected_revision is null or p_expected_revision < 0
     or p_mutation_id is null or p_action is null
     or p_action not in ('put','delete','restore')
     or (p_action = 'put' and (p_payload is null or jsonb_typeof(p_payload) <> 'object'
         or octet_length(p_payload::text) > 65536))
     or (p_action <> 'put' and p_payload is not null) then
    raise exception 'Invalid mutation' using errcode = '22023';
  end if;
  if p_expected_revision = 0 and p_action = 'put' then
    insert into public.logbook_sync_records(owner_id,kind,record_id,payload,revision,mutation_id)
      values(actor,p_kind,p_record_id,p_payload,1,p_mutation_id)
      on conflict (owner_id,kind,record_id) do nothing returning * into item;
    if found then
      return jsonb_build_object('status','applied','record',to_jsonb(item));
    end if;
  end if;
  select * into item from public.logbook_sync_records
    where owner_id=actor and kind=p_kind and record_id=p_record_id for update;
  if not found then
    return jsonb_build_object('status','missing');
  end if;
  if item.mutation_id=p_mutation_id then
    return jsonb_build_object('status','replayed','record',to_jsonb(item));
  end if;
  if item.revision<>p_expected_revision
     or (p_action='put' and item.deleted_at is not null)
     or (p_action='delete' and item.deleted_at is not null)
     or (p_action='restore' and (item.deleted_at is null or item.deleted_at < now()-interval '30 days')) then
    return jsonb_build_object('status','conflict','record',to_jsonb(item));
  end if;
  update public.logbook_sync_records
    set payload=case when p_action='put' then p_payload else payload end,
        revision=revision+1, mutation_id=p_mutation_id, updated_at=clock_timestamp(),
        deleted_at=case when p_action='delete' then clock_timestamp() when p_action='restore' then null else deleted_at end
    where owner_id=actor and kind=p_kind and record_id=p_record_id returning * into item;
  return jsonb_build_object('status','applied','record',to_jsonb(item));
end;
$$;
revoke all on function public.logbook_apply_mutation(text,text,bigint,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.logbook_apply_mutation(text,text,bigint,uuid,text,jsonb) to authenticated;
commit;
-- Before production: add field-level schemas/allowlists and an approved retention job
-- which wipes expired deleted payloads without removing tombstone identities.
-- Test account deletion, expired restore, unauthorized RPC, and concurrent requests.
