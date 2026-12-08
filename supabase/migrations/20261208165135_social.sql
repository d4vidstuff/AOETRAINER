-- Amigos, chat y salas. Solo entre amigos: para ser amigos hace falta el código del otro y que
-- acepte la solicitud. Cada usuario es una cuenta anónima de Supabase (una por PC).

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  friend_code text not null unique,
  display_name text not null check (char_length(display_name) between 1 and 32),
  aoe_profile_id bigint,
  aoe_name text check (aoe_name is null or char_length(aoe_name) <= 64),
  country text check (country is null or country ~ '^[a-z]{2}$'),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.friendships (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
create index friendships_user_b on public.friendships (user_b);

create table public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles (id) on delete cascade,
  recipient uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender <> recipient)
);
create index messages_pair on public.messages (sender, recipient, created_at desc);
create index messages_unread on public.messages (recipient, read_at);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 48),
  map text check (map is null or char_length(map) <= 48),
  lobby_password text check (lobby_password is null or char_length(lobby_password) <= 32),
  notes text check (notes is null or char_length(notes) <= 280),
  status text not null default 'open' check (status in ('open', 'playing', 'finished')),
  started_at timestamptz,
  match_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  team integer check (team is null or team between 1 and 8),
  civ text check (civ is null or char_length(civ) <= 32),
  ready boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user on public.room_members (user_id);

create table public.room_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  sender uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index room_messages_room on public.room_messages (room_id, created_at desc);

-- ---------- Ayudas (security definer: las usan las reglas sin abrir las tablas) ----------

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.user_a = least(a, b) and f.user_b = greatest(a, b) and f.status = 'accepted'
  )
$$;

create or replace function public.knows(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.user_a = least(a, b) and f.user_b = greatest(a, b)
  )
$$;

create or replace function public.is_room_member(room uuid, member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members m where m.room_id = room and m.user_id = member)
$$;

create or replace function public.is_room_owner(room uuid, member uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.rooms r where r.id = room and r.owner = member)
$$;

-- ---------- Reglas (RLS) ----------

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.messages enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_messages enable row level security;

-- Perfiles: el tuyo y los de quienes tienen una solicitud o amistad con vos.
create policy "perfiles visibles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.knows((select auth.uid()), id));
create policy "editar mi perfil" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- El código de amigo no se cambia: solo estas columnas se pueden editar.
revoke update on public.profiles from authenticated, anon;
grant update (display_name, aoe_profile_id, aoe_name, country, last_seen) on public.profiles to authenticated;

create policy "mis amistades" on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
-- Rechazar, cancelar o quitar un amigo.
create policy "borrar mis amistades" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create policy "mis bloqueos" on public.blocks for select to authenticated using (blocker = (select auth.uid()));
create policy "desbloquear" on public.blocks for delete to authenticated using (blocker = (select auth.uid()));

create policy "mis mensajes" on public.messages for select to authenticated
  using ((select auth.uid()) in (sender, recipient));
create policy "escribir a un amigo" on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and public.are_friends(sender, recipient) and read_at is null);

create policy "ver mis salas" on public.rooms for select to authenticated
  using (owner = (select auth.uid()) or public.is_room_member(id, (select auth.uid())));
create policy "crear sala" on public.rooms for insert to authenticated
  with check (owner = (select auth.uid()) and status = 'open' and match_id is null);
create policy "editar mi sala" on public.rooms for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "borrar mi sala" on public.rooms for delete to authenticated using (owner = (select auth.uid()));

create policy "ver integrantes" on public.room_members for select to authenticated
  using (public.is_room_member(room_id, (select auth.uid())));
-- Cada uno elige su equipo, civ y "listo"; el dueño puede acomodar a todos.
create policy "editar integrante" on public.room_members for update to authenticated
  using (user_id = (select auth.uid()) or public.is_room_owner(room_id, (select auth.uid())))
  with check (user_id = (select auth.uid()) or public.is_room_owner(room_id, (select auth.uid())));
-- Salir de una sala, o que el dueño saque a alguien.
create policy "salir o sacar" on public.room_members for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_room_owner(room_id, (select auth.uid())));

create policy "ver chat de sala" on public.room_messages for select to authenticated
  using (public.is_room_member(room_id, (select auth.uid())));
create policy "escribir en sala" on public.room_messages for insert to authenticated
  with check (sender = (select auth.uid()) and public.is_room_member(room_id, sender));

-- ---------- Disparadores ----------

-- El dueño entra a su sala al crearla.
create or replace function public.room_add_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.room_members (room_id, user_id, team) values (new.id, new.owner, 1);
  return new;
end
$$;
create trigger room_add_owner after insert on public.rooms for each row execute function public.room_add_owner();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;
create trigger rooms_updated before update on public.rooms for each row execute function public.touch_updated_at();

-- Freno contra el spam: 20 mensajes por minuto por persona (chat y salas juntos).
create or replace function public.limit_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    (select count(*) from public.messages where sender = new.sender and created_at > now() - interval '1 minute') +
    (select count(*) from public.room_messages where sender = new.sender and created_at > now() - interval '1 minute')
  ) >= 20 then
    raise exception 'Estás mandando demasiados mensajes. Esperá un minuto.' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger messages_limit before insert on public.messages for each row execute function public.limit_messages();
create trigger room_messages_limit before insert on public.room_messages for each row execute function public.limit_messages();
