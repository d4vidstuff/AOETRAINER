create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Clave que manda pg_cron a la función (la tabla no tiene políticas: desde la app no se lee).
insert into public.meta_state (key, value)
values ('collect_secret', to_jsonb(encode(extensions.gen_random_bytes(32), 'hex')))
on conflict (key) do nothing;

create or replace function public.meta_collect_now()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := 'https://bgmmhhggpdnaormdvbpx.supabase.co/functions/v1/meta-collect',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-collect-secret', (select value #>> '{}' from public.meta_state where key = 'collect_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
$$;

-- Solo la base la puede llamar (pg_cron); nadie desde la app.
revoke all on function public.meta_collect_now() from public, anon, authenticated;

select cron.schedule('meta-collect', '*/30 * * * *', $$select public.meta_collect_now()$$);
