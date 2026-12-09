-- Copia en la nube del historial de partidas analizadas. Cada usuario ve y cambia solo lo suyo.
-- Para llevarlo a otra PC (otra cuenta anónima) se usa un código de recuperación: el servidor
-- guarda solo su hash y la función restore_history copia las partidas a la cuenta nueva.

create table public.match_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_id text not null check (char_length(entry_id) between 1 and 512),
  label text not null check (char_length(label) <= 200),
  source text not null check (source in ('file', 'community')),
  own boolean not null default true,
  analyzed_at timestamptz not null,
  played_at timestamptz,
  report jsonb not null check (octet_length(report::text) <= 300000),
  created_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);
create index match_history_recent on public.match_history (user_id, analyzed_at desc);

alter table public.match_history enable row level security;

create policy "Ver tu historial" on public.match_history
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Guardar en tu historial" on public.match_history
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Actualizar tu historial" on public.match_history
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Borrar de tu historial" on public.match_history
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.match_history from anon, public;
grant select, insert, update, delete on public.match_history to authenticated;

-- Como mucho 300 partidas por usuario: al guardar una nueva se borran las más viejas.
create or replace function public.limit_match_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.match_history
  where user_id = new.user_id
    and entry_id in (
      select entry_id from public.match_history
      where user_id = new.user_id
      order by analyzed_at desc
      offset 300
    );
  return null;
end;
$$;

create trigger match_history_limit
  after insert on public.match_history
  for each row execute function public.limit_match_history();

-- Hash del código de recuperación de cada usuario. Nadie lo lee directo: solo las funciones.
create table public.history_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.history_keys enable row level security;
revoke all on public.history_keys from anon, authenticated, public;

-- Normaliza un código como lo escribe una persona: sin guiones ni espacios, en mayúsculas, y
-- con O→0 e I/L→1 (el alfabeto no usa esas letras para que no se confundan).
create or replace function public.normalize_history_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');
$$;

-- Crea (o cambia) tu código de recuperación y lo devuelve una sola vez: XXXX-XXXX-XXXX-XXXX.
create or replace function public.history_backup_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes bytea := extensions.gen_random_bytes(16);
  code text := '';
begin
  if me is null then
    raise exception 'Hace falta iniciar sesión';
  end if;
  for i in 0..15 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  insert into public.history_keys (user_id, code_hash)
  values (me, encode(extensions.digest(code, 'sha256'), 'hex'))
  on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now();
  return substr(code, 1, 4) || '-' || substr(code, 5, 4) || '-' || substr(code, 9, 4) || '-' || substr(code, 13, 4);
end;
$$;

-- Copia a tu cuenta las partidas de la cuenta dueña del código. Devuelve cuántas copió.
create or replace function public.restore_history(p_code text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  owner uuid;
  copied integer;
begin
  if me is null then
    raise exception 'Hace falta iniciar sesión';
  end if;
  select user_id into owner
  from public.history_keys
  where code_hash = encode(extensions.digest(public.normalize_history_code(p_code), 'sha256'), 'hex');
  if owner is null then
    raise exception 'El código no es válido. Revisalo: son 16 letras y números.';
  end if;
  if owner = me then
    return 0;
  end if;
  insert into public.match_history (user_id, entry_id, label, source, own, analyzed_at, played_at, report)
  select me, entry_id, label, source, own, analyzed_at, played_at, report
  from public.match_history
  where user_id = owner
  on conflict (user_id, entry_id) do nothing;
  get diagnostics copied = row_count;
  return copied;
end;
$$;

revoke execute on function
  public.limit_match_history(), public.normalize_history_code(text), public.history_backup_code(),
  public.restore_history(text)
from public, anon;
grant execute on function public.history_backup_code(), public.restore_history(text) to authenticated;
