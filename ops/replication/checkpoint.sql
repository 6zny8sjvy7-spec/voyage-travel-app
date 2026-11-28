-- STAGED ONLY. Apply only after reviewing source and access controls.
-- No trigger, cron, live replication or data deletion.
begin;
create table if not exists voyage_internal.cloud_revision_ack (
  trip_id uuid not null,
  version bigint not null check (version > 0),
  source_kind text not null check (source_kind in ('full','delta')),
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  remote_digest text not null check (remote_digest ~ '^[0-9a-f]{64}$'),
  key_id text not null,
  verified_at timestamptz not null default now(),
  primary key(trip_id,version)
);
alter table voyage_internal.cloud_revision_ack enable row level security;
revoke all on voyage_internal.cloud_revision_ack from public,anon,authenticated,service_role;
commit;
-- Only an owner-controlled server may execute the export and acknowledge a
-- version after remote readback, SHA-256 and authenticated decryption pass.
-- The checkpoint table is not a source of truth and is never a delete permit.
