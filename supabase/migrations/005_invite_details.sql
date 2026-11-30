-- Invites show who they're from. An invitee isn't a member yet, so the member-only people lookup can't tell
-- them who invited them; this returns the caller's own invites (matched by their verified email) with the
-- inviter's name and email and how many people are already in the group. Nothing about other invites.

create or replace function public.my_watch_group_invites()
returns table (
  invite_id uuid, group_id uuid, group_name text,
  invited_by_name text, invited_by_email text, member_count integer, created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select i.id, g.id, g.name,
    p.display_name, lower(u.email),
    (select count(*)::integer from public.watch_group_members m where m.group_id = g.id),
    i.created_at
  from public.watch_group_invites i
  join public.watch_groups g on g.id = i.group_id
  left join auth.users u on u.id = i.invited_by
  left join public.profiles p on p.user_id = i.invited_by
  where i.email = public.current_email() and public.current_email() <> ''
  order by i.created_at desc;
$$;

revoke execute on function public.my_watch_group_invites() from public, anon;
grant execute on function public.my_watch_group_invites() to authenticated;
