-- handle_new_user only runs from the on_auth_user_created trigger; it should not be callable
-- through the public API (/rest/v1/rpc/handle_new_user). Triggers don't need EXECUTE to fire.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
