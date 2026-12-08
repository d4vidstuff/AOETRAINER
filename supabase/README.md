# Servidor de AoE2 Trainer (Supabase)

Proyecto `aoetrainer` (`bgmmhhggpdnaormdvbpx`, São Paulo, plan gratis). La app lo usa con la clave publicable (`app/src/lib/supabase.ts`); lo que cada uno puede leer o escribir lo deciden las reglas de la base (RLS).

## Qué tiene

- **Meta** (`meta_matches`, `meta_players`): partidas ranked de 1v1 y por equipos, con civilización, resultado, ELO y mapa.
  - La función `functions/meta-collect` las toma de aoe2companion cada 30 minutos: una página al azar del ranking, con las últimas partidas de 40 jugadores de cada ranking.
  - Se guardan 28 días.
  - Lectura pública con `meta_civ_stats`, `meta_matchups`, `meta_maps` y `meta_summary`.
  - La programa `pg_cron` (`meta-collect`) a través de `meta_collect_now()`. La clave que valida la función está en `meta_state` (`collect_secret`), que nadie puede leer desde afuera.
- **Amigos, chat y salas** (`profiles`, `friendships`, `blocks`, `messages`, `rooms`, `room_members`, `room_messages`):
  - Cada PC es una cuenta anónima (Authentication → Sign In / Providers → *Allow anonymous sign-ins* tiene que estar activo).
  - Solo se agrega gente con su código de amigo, y la amistad necesita que el otro acepte.
  - Solo se chatea y se invita a salas a amigos.
  - Bloquear corta todo.
  - Tope de 20 mensajes por minuto.
  - Las funciones (`send_friend_request`, `friend_list`, `room_start`, etc.) solo las usan usuarios con sesión.

## Cambios

Las migraciones aplicadas están en `migrations/`, en orden. Para un cambio nuevo:

1. Agregá un archivo con la fecha y hora delante.
2. Aplicalo en el proyecto (desde el panel de Supabase o con la CLI).
3. Revisá los avisos de seguridad.

Los cambios que borran o quitan permisos piden confirmación.
