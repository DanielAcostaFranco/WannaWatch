-- Signed-in users could read but never write the shared movie cache, so every watchlist and
-- interaction insert failed its foreign key. Allow authenticated upserts of movie metadata.
drop policy if exists "Signed-in users can add movies" on public.movies;
create policy "Signed-in users can add movies" on public.movies for insert to authenticated with check (true);
drop policy if exists "Signed-in users can refresh movies" on public.movies;
create policy "Signed-in users can refresh movies" on public.movies for update to authenticated using (true) with check (true);

-- Star ratings and explicit passes / seen-without-opinion.
alter table public.user_interactions add column if not exists rating smallint check (rating between 1 and 5);
alter table public.user_interactions drop constraint if exists user_interactions_action_check;
alter table public.user_interactions add constraint user_interactions_action_check
  check (action in ('loved', 'hated', 'unknown', 'watchlist', 'passed', 'seen'));
