-- Owner-controlled first replication trial. No changes to live trip data.
create table voyage_internal.cloud_revision_control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 max_verified_total integer not null default 0 check(max_verified_total>=0)
);
alter table voyage_internal.cloud_revision_control enable row level security;
revoke all on voyage_internal.cloud_revision_control from public,anon,authenticated,service_role;
insert into voyage_internal.cloud_revision_control(singleton,enabled,max_verified_total) values(true,false,0);