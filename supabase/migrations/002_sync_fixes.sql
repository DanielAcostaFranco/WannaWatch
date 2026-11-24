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

-- One interaction row per user and movie so ratings/reactions upsert in place.
-- (001 declares this, but projects created before it can be missing it.)
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_interactions'::regclass and contype = 'u'
      and pg_get_constraintdef(oid) = 'UNIQUE (user_id, movie_id)'
  ) then
    alter table public.user_interactions add constraint user_interactions_user_id_movie_id_key unique (user_id, movie_id);
  end if;
end $$;
