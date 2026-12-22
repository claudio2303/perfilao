create table if not exists public.perfilao_rooms (
  code text primary key,
  room jsonb not null,
  expires_at timestamptz not null,
  lock_token text,
  lock_until timestamptz
);

create index if not exists perfilao_rooms_expires_at_idx
  on public.perfilao_rooms (expires_at);

alter table public.perfilao_rooms enable row level security;

revoke all on public.perfilao_rooms from anon, authenticated;
grant all on public.perfilao_rooms to service_role;

create or replace function public.perfilao_claim_room_lock(
  p_code text,
  p_token text,
  p_lease_seconds integer default 30
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.perfilao_rooms
  set lock_token = p_token,
      lock_until = now() + make_interval(secs => greatest(1, least(p_lease_seconds, 30)))
  where code = p_code
    and (lock_until is null or lock_until < now());

  return found;
end;
$$;

revoke all on function public.perfilao_claim_room_lock(text, text, integer) from public, anon, authenticated;
grant execute on function public.perfilao_claim_room_lock(text, text, integer) to service_role;

-- Clients may subscribe to public room topics, but cannot read or modify room rows.
grant usage on schema realtime to anon, authenticated;
grant select on realtime.messages to anon, authenticated;
drop policy if exists "Read Perfilao room broadcasts" on realtime.messages;
create policy "Read Perfilao room broadcasts"
  on realtime.messages
  for select
  to anon, authenticated
  using (realtime.topic() like 'perfilao:room:%');
