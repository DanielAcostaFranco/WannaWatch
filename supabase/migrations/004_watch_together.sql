-- Watch Together: groups of friends (a couple is a group of two), invites by email, and
-- watchlists shared only inside a group so the app can find movies everyone wants to see.

-- ---------------------------------------------------------------- tables

create table if not exists public.watch_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.watch_group_members (
  group_id uuid not null references public.watch_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists watch_group_members_user_idx on public.watch_group_members(user_id);

create table if not exists public.watch_group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.watch_groups(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  invited_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, email)
);
create index if not exists watch_group_invites_email_idx on public.watch_group_invites(email);

alter table public.watch_groups enable row level security;
alter table public.watch_group_members enable row level security;
alter table public.watch_group_invites enable row level security;

-- ---------------------------------------------------------------- helpers
-- Security definer so policies can check membership without recursing into their own table.

create or replace function public.is_group_member(target_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.watch_group_members m
    where m.group_id = target_group and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.shares_group_with(other_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.watch_group_members mine
    join public.watch_group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other_user
  );
$$;

-- The signed-in user's verified email, lowercased (from the auth token).
create or replace function public.current_email()
returns text language sql stable set search_path = ''
as $$ select lower(coalesce((select auth.jwt()) ->> 'email', '')); $$;

revoke execute on function public.is_group_member(uuid) from public, anon;
revoke execute on function public.shares_group_with(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.shares_group_with(uuid) to authenticated;

-- ---------------------------------------------------------------- policies

drop policy if exists "Members and invitees can see a group" on public.watch_groups;
create policy "Members and invitees can see a group" on public.watch_groups for select to authenticated
  using (
    public.is_group_member(watch_groups.id)
    -- qualified: an unqualified "id" would resolve to the invite's own id
    or exists (select 1 from public.watch_group_invites i where i.group_id = watch_groups.id and i.email = public.current_email())
  );
drop policy if exists "Creators can rename a group" on public.watch_groups;
create policy "Creators can rename a group" on public.watch_groups for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
drop policy if exists "Creators can delete a group" on public.watch_groups;
create policy "Creators can delete a group" on public.watch_groups for delete to authenticated
  using (created_by = (select auth.uid()));

drop policy if exists "Members can see each other" on public.watch_group_members;
create policy "Members can see each other" on public.watch_group_members for select to authenticated
  using (public.is_group_member(group_id));
drop policy if exists "Members can leave" on public.watch_group_members;
create policy "Members can leave" on public.watch_group_members for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members and the invitee can see invites" on public.watch_group_invites;
create policy "Members and the invitee can see invites" on public.watch_group_invites for select to authenticated
  using (public.is_group_member(group_id) or email = public.current_email());
drop policy if exists "Members can invite" on public.watch_group_invites;
create policy "Members can invite" on public.watch_group_invites for insert to authenticated
  with check (public.is_group_member(group_id) and invited_by = (select auth.uid()));
drop policy if exists "Members and the invitee can remove invites" on public.watch_group_invites;
create policy "Members and the invitee can remove invites" on public.watch_group_invites for delete to authenticated
  using (public.is_group_member(group_id) or email = public.current_email());

-- Friends in a shared group can see each other's watchlist (that's how matches are found).
drop policy if exists "Group members can see each other's watchlist" on public.watchlist;
create policy "Group members can see each other's watchlist" on public.watchlist for select to authenticated
  using (public.shares_group_with(user_id));

-- ---------------------------------------------------------------- actions (atomic, checked server-side)

-- Creates a group with the caller as its first member.
create or replace function public.create_watch_group(group_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare new_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  insert into public.watch_groups (name, created_by) values (btrim(group_name), (select auth.uid())) returning id into new_id;
  insert into public.watch_group_members (group_id, user_id) values (new_id, (select auth.uid()));
  return new_id;
end; $$;

-- Joins a group the caller was invited to (by their verified email) and removes the invite.
create or replace function public.accept_watch_group_invite(invite_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare target uuid;
begin
  select group_id into target from public.watch_group_invites
  where id = invite_id and email = public.current_email();
  if target is null then raise exception 'invite not found'; end if;
  insert into public.watch_group_members (group_id, user_id) values (target, (select auth.uid())) on conflict do nothing;
  delete from public.watch_group_invites where id = invite_id;
  return target;
end; $$;

-- Names and emails of the people in a group the caller belongs to (nothing else from their profile).
create or replace function public.watch_group_people(target_group uuid)
returns table (user_id uuid, display_name text, email text, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, p.display_name, lower(u.email), m.joined_at
  from public.watch_group_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  where m.group_id = target_group and public.is_group_member(target_group)
  order by m.joined_at;
$$;

revoke execute on function public.create_watch_group(text) from public, anon;
revoke execute on function public.accept_watch_group_invite(uuid) from public, anon;
revoke execute on function public.watch_group_people(uuid) from public, anon;
grant execute on function public.create_watch_group(text) to authenticated;
grant execute on function public.accept_watch_group_invite(uuid) to authenticated;
grant execute on function public.watch_group_people(uuid) to authenticated;
