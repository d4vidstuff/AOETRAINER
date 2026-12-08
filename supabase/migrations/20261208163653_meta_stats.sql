-- Estadísticas del meta: partidas ranked que junta la función meta-collect desde aoe2companion.
create table public.meta_matches (
  match_id bigint primary key,
  leaderboard text not null check (leaderboard in ('rm_1v1', 'rm_team')),
  started_at timestamptz not null,
  map text,
  avg_rating integer
);

create table public.meta_players (
  match_id bigint not null references public.meta_matches (match_id) on delete cascade,
  profile_id bigint not null,
  civ text not null,
  team integer,
  won boolean not null,
  rating integer,
  primary key (match_id, profile_id)
);

create index meta_matches_board_time on public.meta_matches (leaderboard, started_at desc);
create index meta_players_civ on public.meta_players (civ);

-- Estado del recolector (total de jugadores por ranking, para elegir páginas al azar).
create table public.meta_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.meta_matches enable row level security;
alter table public.meta_players enable row level security;
alter table public.meta_state enable row level security;

-- Son datos públicos de partidas ranked: cualquiera los puede leer; solo el servidor escribe.
create policy "meta_matches lectura" on public.meta_matches for select to anon, authenticated using (true);
create policy "meta_players lectura" on public.meta_players for select to anon, authenticated using (true);

-- Win rate y popularidad de cada civilización.
-- El ELO es el del jugador que la usó. En 1v1 no cuentan los espejos (misma civ de los dos lados).
create or replace function public.meta_civ_stats(
  p_leaderboard text default 'rm_1v1',
  p_min_elo integer default null,
  p_max_elo integer default null,
  p_map text default null,
  p_days integer default 28
)
returns table (civ text, games bigint, wins bigint, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with picks as (
    select p.civ, p.won, p.match_id
    from public.meta_players p
    join public.meta_matches m on m.match_id = p.match_id
    where m.leaderboard = p_leaderboard
      and m.started_at >= now() - make_interval(days => greatest(1, least(p_days, 60)))
      and (p_map is null or m.map = p_map)
      and (p_min_elo is null or p.rating >= p_min_elo)
      and (p_max_elo is null or p.rating < p_max_elo)
      and not (
        m.leaderboard = 'rm_1v1'
        and exists (
          select 1 from public.meta_players o
          where o.match_id = p.match_id and o.profile_id <> p.profile_id and o.civ = p.civ
        )
      )
  )
  select picks.civ, count(*) as games, count(*) filter (where picks.won) as wins, sum(count(*)) over () as total
  from picks
  group by picks.civ
  order by games desc
$$;

-- Cómo le va a una civilización contra cada una de las otras (solo 1v1, sin espejos).
create or replace function public.meta_matchups(
  p_civ text,
  p_min_elo integer default null,
  p_max_elo integer default null,
  p_days integer default 28
)
returns table (opponent text, games bigint, wins bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.civ as opponent, count(*) as games, count(*) filter (where p.won) as wins
  from public.meta_players p
  join public.meta_matches m on m.match_id = p.match_id
  join public.meta_players o on o.match_id = p.match_id and o.profile_id <> p.profile_id
  where m.leaderboard = 'rm_1v1'
    and p.civ = p_civ
    and o.civ <> p_civ
    and m.started_at >= now() - make_interval(days => greatest(1, least(p_days, 60)))
    and (p_min_elo is null or p.rating >= p_min_elo)
    and (p_max_elo is null or p.rating < p_max_elo)
  group by o.civ
  order by games desc
$$;

-- Mapas más jugados en el período (para el filtro).
create or replace function public.meta_maps(p_leaderboard text default 'rm_1v1', p_days integer default 28)
returns table (map text, games bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.map, count(*) as games
  from public.meta_matches m
  where m.leaderboard = p_leaderboard
    and m.map is not null
    and m.started_at >= now() - make_interval(days => greatest(1, least(p_days, 60)))
  group by m.map
  order by games desc
  limit 30
$$;

-- Cuántas partidas hay y desde cuándo (para mostrar de dónde salen los números).
create or replace function public.meta_summary(p_leaderboard text default 'rm_1v1', p_days integer default 28)
returns table (matches bigint, first_match timestamptz, last_match timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*), min(started_at), max(started_at)
  from public.meta_matches
  where leaderboard = p_leaderboard
    and started_at >= now() - make_interval(days => greatest(1, least(p_days, 60)))
$$;

grant execute on function public.meta_civ_stats(text, integer, integer, text, integer) to anon, authenticated;
grant execute on function public.meta_matchups(text, integer, integer, integer) to anon, authenticated;
grant execute on function public.meta_maps(text, integer) to anon, authenticated;
grant execute on function public.meta_summary(text, integer) to anon, authenticated;
