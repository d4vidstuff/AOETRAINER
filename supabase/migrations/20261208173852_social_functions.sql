-- Código de amigo: 8 caracteres sin los que se confunden (0/O, 1/I), como "K7MQ-2XPA".
create or replace function public.new_friend_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      if i = 4 then code := code || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.profiles where friend_code = code);
  end loop;
  return code;
end
$$;

-- Crea tu perfil la primera vez (con tu código) o actualiza nombre y cuenta del juego.
create or replace function public.ensure_profile(
  p_display_name text,
  p_aoe_profile_id bigint default null,
  p_aoe_name text default null,
  p_country text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result public.profiles;
  name text := left(coalesce(nullif(btrim(p_display_name), ''), 'Jugador'), 32);
begin
  if me is null then raise exception 'Sin sesión'; end if;
  insert into public.profiles (id, friend_code, display_name, aoe_profile_id, aoe_name, country)
  values (me, public.new_friend_code(), name, p_aoe_profile_id, left(p_aoe_name, 64), lower(p_country))
  on conflict (id) do update
    set display_name = excluded.display_name,
        aoe_profile_id = excluded.aoe_profile_id,
        aoe_name = excluded.aoe_name,
        country = excluded.country,
        last_seen = now()
  returning * into result;
  return result;
end
$$;

-- Mandar una solicitud con el código del otro. Si él ya te había mandado una, quedan amigos.
create or replace function public.send_friend_request(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  other uuid;
  existing public.friendships;
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then
    raise exception 'Primero creá tu perfil.';
  end if;
  if length(code) = 8 then code := substr(code, 1, 4) || '-' || substr(code, 5, 4); end if;
  select id into other from public.profiles where friend_code = code;
  if other is null then raise exception 'No hay ningún jugador con ese código.'; end if;
  if other = me then raise exception 'Ese es tu propio código.'; end if;
  -- Si alguno bloqueó al otro, no se dice cuál: solo que no se pudo.
  if exists (select 1 from public.blocks where (blocker = me and blocked = other) or (blocker = other and blocked = me)) then
    raise exception 'No se pudo mandar la solicitud.';
  end if;
  select * into existing from public.friendships where user_a = least(me, other) and user_b = greatest(me, other);
  if found then
    if existing.status = 'accepted' then return 'already'; end if;
    if existing.requested_by = other then
      update public.friendships set status = 'accepted', accepted_at = now()
      where user_a = existing.user_a and user_b = existing.user_b;
      return 'accepted';
    end if;
    return 'pending';
  end if;
  if (select count(*) from public.friendships where requested_by = me and status = 'pending') >= 30 then
    raise exception 'Tenés demasiadas solicitudes sin responder.';
  end if;
  insert into public.friendships (user_a, user_b, requested_by) values (least(me, other), greatest(me, other), me);
  return 'sent';
end
$$;

-- Aceptar o rechazar una solicitud recibida.
create or replace function public.respond_friend_request(p_other uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if p_accept then
    update public.friendships set status = 'accepted', accepted_at = now()
    where user_a = least(me, p_other) and user_b = greatest(me, p_other)
      and status = 'pending' and requested_by = p_other;
    if not found then raise exception 'La solicitud ya no existe.'; end if;
  else
    delete from public.friendships
    where user_a = least(me, p_other) and user_b = greatest(me, p_other) and status = 'pending';
  end if;
end
$$;

-- Bloquear: corta la amistad (o la solicitud) y no deja que te vuelva a escribir ni a pedir.
create or replace function public.block_user(p_other uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_other is null or p_other = me then raise exception 'No se puede bloquear.'; end if;
  if not public.knows(me, p_other) then raise exception 'Solo podés bloquear a alguien con quien tenés una solicitud o amistad.'; end if;
  delete from public.friendships where user_a = least(me, p_other) and user_b = greatest(me, p_other);
  delete from public.room_members m using public.rooms r
    where m.room_id = r.id and ((r.owner = me and m.user_id = p_other) or (r.owner = p_other and m.user_id = me));
  insert into public.blocks (blocker, blocked) values (me, p_other) on conflict do nothing;
end
$$;

-- Tus amigos y solicitudes, con lo necesario para la lista.
create or replace function public.friend_list()
returns table (
  id uuid,
  display_name text,
  friend_code text,
  aoe_profile_id bigint,
  aoe_name text,
  country text,
  last_seen timestamptz,
  status text,
  incoming boolean,
  since timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.friend_code, p.aoe_profile_id, p.aoe_name, p.country, p.last_seen,
         f.status, f.requested_by <> auth.uid(), coalesce(f.accepted_at, f.created_at)
  from public.friendships f
  join public.profiles p on p.id = case when f.user_a = auth.uid() then f.user_b else f.user_a end
  where auth.uid() in (f.user_a, f.user_b)
  order by f.status desc, p.display_name
$$;

create or replace function public.touch()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set last_seen = now() where id = auth.uid()
$$;

create or replace function public.mark_read(p_other uuid)
returns integer
language sql
security definer
set search_path = ''
as $$
  with updated as (
    update public.messages set read_at = now()
    where recipient = auth.uid() and sender = p_other and read_at is null
    returning 1
  )
  select count(*)::int from updated
$$;

create or replace function public.unread_counts()
returns table (sender uuid, unread bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select m.sender, count(*) from public.messages m
  where m.recipient = auth.uid() and m.read_at is null
  group by m.sender
$$;

-- ---------- Salas ----------

create or replace function public.invite_to_room(p_room uuid, p_friend uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not public.is_room_owner(p_room, me) then raise exception 'Solo el dueño de la sala puede invitar.'; end if;
  if not public.are_friends(me, p_friend) then raise exception 'Solo podés invitar a tus amigos.'; end if;
  if (select count(*) from public.room_members where room_id = p_room) >= 8 then raise exception 'La sala está llena (8).'; end if;
  insert into public.room_members (room_id, user_id) values (p_room, p_friend) on conflict do nothing;
end
$$;

-- El dueño avisa que arrancó la partida: desde ahí se busca la partida para bajar la replay.
create or replace function public.room_start(p_room uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rooms set status = 'playing', started_at = now(), match_id = null
  where id = p_room and owner = auth.uid();
  if not found then raise exception 'Solo el dueño puede arrancar la partida.'; end if;
end
$$;

-- Cualquiera de la sala que encuentre la partida terminada la anota (la primera vez).
create or replace function public.room_set_match(p_room uuid, p_match bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_room_member(p_room, auth.uid()) then raise exception 'No estás en esa sala.'; end if;
  update public.rooms set status = 'finished', match_id = p_match
  where id = p_room and status = 'playing' and match_id is null;
end
$$;

create or replace function public.my_rooms()
returns table (
  id uuid,
  owner uuid,
  owner_name text,
  name text,
  map text,
  status text,
  started_at timestamptz,
  match_id bigint,
  members bigint,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.owner, p.display_name, r.name, r.map, r.status, r.started_at, r.match_id,
         (select count(*) from public.room_members x where x.room_id = r.id), r.updated_at
  from public.rooms r
  join public.profiles p on p.id = r.owner
  where public.is_room_member(r.id, auth.uid())
  order by r.updated_at desc
$$;

-- Integrantes de una sala con su nombre y cuenta del juego (para buscar la partida).
create or replace function public.room_roster(p_room uuid)
returns table (
  user_id uuid,
  display_name text,
  aoe_profile_id bigint,
  aoe_name text,
  team integer,
  civ text,
  ready boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, p.display_name, p.aoe_profile_id, p.aoe_name, m.team, m.civ, m.ready
  from public.room_members m
  join public.profiles p on p.id = m.user_id
  where m.room_id = p_room and public.is_room_member(p_room, auth.uid())
  order by m.team nulls last, m.joined_at
$$;
