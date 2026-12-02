-- Additive private bookmark recovery; no trip payload writes, no client writes.
-- Actual recovery records are intentionally not stored in the public repository.
create table public.voyage_verified_bookmarks (
  trip_id uuid not null references public.voyage_trips(id) on delete cascade,
  country text not null check (country in ('TH','KR','JP','TW')),
  url_hash text not null check (url_hash ~ '^[0-9a-f]{64}$'),
  result jsonb not null check (result->>'status'='located' and result->'place'->>'bookmarkOrigin' in ('prior-verified-redirect','prior-verified-same-identity')),
  verified_at timestamptz not null,
  primary key(trip_id,country,url_hash)
);
alter table public.voyage_verified_bookmarks enable row level security;
revoke all on table public.voyage_verified_bookmarks from public, anon, authenticated;
grant select on public.voyage_verified_bookmarks to authenticated;
create policy voyage_verified_bookmarks_read_member on public.voyage_verified_bookmarks
for select to authenticated using ((select auth.uid()) is not null and exists (
  select 1 from public.voyage_trips t where t.id=voyage_verified_bookmarks.trip_id
));
comment on table public.voyage_verified_bookmarks is 'Private exact-URL-keyed restoration of prior verified bookmark positions; existing trip RLS limits read access. No client writes. Not an independent open-data source. No trip payload modifications.';
