-- TalkSpace schema. Paste into Supabase > SQL Editor > Run.

create table rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  topic text not null default '' check (char_length(topic) <= 120),
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table members (
  room_id uuid not null references rooms on delete cascade,
  user_id uuid not null,
  nickname text not null check (char_length(nickname) between 1 and 24),
  role text not null default 'member' check (role in ('owner','mod','member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table bans (
  room_id uuid not null references rooms on delete cascade,
  user_id uuid not null,
  primary key (room_id, user_id)
);

create table messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references rooms on delete cascade,
  user_id uuid not null default auth.uid(),
  nickname text not null default '',
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on messages (room_id, created_at);

-- helpers ---------------------------------------------------------------
create function is_member(rid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from members where room_id = rid and user_id = auth.uid());
$$;

create function on_room_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into members (room_id, user_id, nickname, role)
  values (new.id, new.owner_id, 'Host', 'owner');
  return new;
end $$;
create trigger rooms_add_owner after insert on rooms
  for each row execute function on_room_created();

create function on_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select nickname into new.nickname from members
   where room_id = new.room_id and user_id = new.user_id;
  return new;
end $$;
create trigger messages_set_nick before insert on messages
  for each row execute function on_message_insert();

-- RPCs ------------------------------------------------------------------
create function join_room(rid uuid, nick text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from bans where room_id = rid and user_id = auth.uid()) then
    raise exception 'You were removed from this room';
  end if;
  insert into members (room_id, user_id, nickname)
  values (rid, auth.uid(), left(trim(nick), 24))
  on conflict (room_id, user_id) do update set nickname = excluded.nickname;
end $$;

create function kick_member(rid uuid, uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare mine text; theirs text;
begin
  select role into mine from members where room_id = rid and user_id = auth.uid();
  select role into theirs from members where room_id = rid and user_id = uid;
  if mine is null or mine = 'member' then raise exception 'Not allowed'; end if;
  if theirs is null then raise exception 'User is not in this room'; end if;
  if uid = auth.uid() or theirs = 'owner' or (theirs = 'mod' and mine <> 'owner') then
    raise exception 'Not allowed';
  end if;
  insert into bans (room_id, user_id) values (rid, uid) on conflict do nothing;
  delete from members where room_id = rid and user_id = uid;
end $$;

create function set_mod(rid uuid, uid uuid, make boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from members where room_id = rid and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the host can do this';
  end if;
  update members set role = case when make then 'mod' else 'member' end
   where room_id = rid and user_id = uid and role <> 'owner';
end $$;

-- Row Level Security -----------------------------------------------------
alter table rooms    enable row level security;
alter table members  enable row level security;
alter table bans     enable row level security;   -- no policies = nobody can read directly
alter table messages enable row level security;

create policy "rooms readable"   on rooms for select to authenticated using (true);
create policy "rooms create"     on rooms for insert to authenticated with check (owner_id = auth.uid());
create policy "rooms host delete" on rooms for delete to authenticated using (owner_id = auth.uid());

create policy "members readable" on members for select to authenticated using (true);
create policy "members leave"    on members for delete to authenticated
  using (user_id = auth.uid() and role <> 'owner');

create policy "messages read"  on messages for select to authenticated using (is_member(room_id));
create policy "messages write" on messages for insert to authenticated
  with check (user_id = auth.uid() and is_member(room_id));

-- Voice signaling channels ("voice:<room id>") are private: members only.
create policy "voice read" on realtime.messages for select to authenticated using (
  case when realtime.topic() like 'voice:%'
       then public.is_member(substr(realtime.topic(), 7)::uuid) else false end);
create policy "voice write" on realtime.messages for insert to authenticated with check (
  case when realtime.topic() like 'voice:%'
       then public.is_member(substr(realtime.topic(), 7)::uuid) else false end);

-- Realtime ---------------------------------------------------------------
alter table members replica identity full;
alter publication supabase_realtime add table messages, members;
