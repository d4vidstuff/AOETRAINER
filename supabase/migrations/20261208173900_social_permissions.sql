-- Solo usuarios con sesión pueden usar las funciones de amigos, chat y salas.
revoke execute on function
  public.are_friends(uuid, uuid), public.knows(uuid, uuid), public.is_room_member(uuid, uuid),
  public.is_room_owner(uuid, uuid), public.new_friend_code(), public.ensure_profile(text, bigint, text, text),
  public.send_friend_request(text), public.respond_friend_request(uuid, boolean), public.block_user(uuid),
  public.friend_list(), public.touch(), public.mark_read(uuid), public.unread_counts(),
  public.invite_to_room(uuid, uuid), public.room_start(uuid), public.room_set_match(uuid, bigint),
  public.my_rooms(), public.room_roster(uuid), public.room_add_owner(), public.limit_messages()
from public, anon;

grant execute on function
  public.are_friends(uuid, uuid), public.knows(uuid, uuid), public.is_room_member(uuid, uuid),
  public.is_room_owner(uuid, uuid), public.ensure_profile(text, bigint, text, text),
  public.send_friend_request(text), public.respond_friend_request(uuid, boolean), public.block_user(uuid),
  public.friend_list(), public.touch(), public.mark_read(uuid), public.unread_counts(),
  public.invite_to_room(uuid, uuid), public.room_start(uuid), public.room_set_match(uuid, bigint),
  public.my_rooms(), public.room_roster(uuid)
to authenticated;
