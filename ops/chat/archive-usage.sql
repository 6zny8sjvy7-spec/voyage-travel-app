-- Execute only on the isolated archive project.
create extension if not exists pg_cron;
create schema if not exists voyage_chat_archive;
revoke all on schema voyage_chat_archive from public, anon, authenticated;
create table if not exists voyage_chat_archive.usage_state (
 singleton boolean primary key default true check (singleton),
 measured_at timestamptz not null,
 object_count bigint not null,
 object_bytes bigint not null,
 known_sizes boolean not null,
 storage_level integer not null
);
create table if not exists voyage_chat_archive.usage_events (
 id bigint generated always as identity primary key,
 detected_at timestamptz not null default pg_catalog.clock_timestamp(),
 object_bytes bigint not null,
 threshold integer not null check (threshold in (50,70,85,95))
);

create or replace function voyage_chat_archive.measure_archive_usage()
returns void
language plpgsql
set search_path = ''
as $$
declare
 bytes bigint;
 objects bigint;
 unknown bigint;
 new_level integer;
 old_level integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(12405486);
 select count(*),
  coalesce(sum(case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::bigint else 0 end),0),
  count(*) filter (where not coalesce(o.metadata->>'size' ~ '^[0-9]+$',false))
 into objects,bytes,unknown from storage.objects o;
 select storage_level into old_level from voyage_chat_archive.usage_state where singleton;
 -- This scoped reading measures this project only. The provider's free storage quota is shared.
 select coalesce(max(level),0) into new_level
 from unnest(array[50,70,85,95]) as levels(level)
 where bytes::numeric * 100 >= 1000000000::numeric * level;
 if unknown>0 then
  new_level:=coalesce(old_level,0);
 elsif new_level>coalesce(old_level,0) then
  insert into voyage_chat_archive.usage_events(object_bytes,threshold)
   select bytes,l from unnest(array[50,70,85,95]) as levels(l)
   where l>coalesce(old_level,0) and l<=new_level;
 end if;
 insert into voyage_chat_archive.usage_state values (true,pg_catalog.clock_timestamp(),objects,bytes,unknown=0,new_level)
 on conflict(singleton) do update set measured_at=excluded.measured_at,object_count=excluded.object_count,
 object_bytes=excluded.object_bytes,known_sizes=excluded.known_sizes,storage_level=excluded.storage_level;
end
$$;
revoke all on function voyage_chat_archive.measure_archive_usage() from public,anon,authenticated;
select voyage_chat_archive.measure_archive_usage();
select cron.schedule('voyage-chat-archive-usage','7,37 * * * *','select voyage_chat_archive.measure_archive_usage()');
