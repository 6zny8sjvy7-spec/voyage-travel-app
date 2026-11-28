-- Offline recovery audit; run only against a separate recovery database.
-- Input: temporary table voyage_recovery_input(kind text, row_json jsonb)
-- populated from authenticated decrypted D1 revision rows. Never use a live app table.
-- Output: counts only. A caller must reject any duplicate, missing, invalid or broken row.
-- An independently retained inventory is required to detect entirely missing trips/versions.
with recursive src as (
 select (row_json->>'trip_id')::uuid trip_id,
        (row_json->>'version')::bigint version,kind,
        row_json->'payload' payload,
        (row_json->>'previous_version')::bigint previous_version,
        row_json->'delta' delta,row_json->>'payload_hash' payload_hash
 from pg_temp.voyage_recovery_input
), checked as (
 select *,count(*) over(partition by trip_id,version) copies
 from src
), valid_src as (
 select * from checked where copies=1 and trip_id is not null and version>0
 and (
  (kind='full' and jsonb_typeof(payload)='object')
  or (kind='delta' and previous_version=version-1
      and jsonb_typeof(delta->'removed')='array'
      and jsonb_typeof(delta->'changes')='object'
      and payload_hash ~ '^[0-9a-f]{32}$'
      and not exists(select 1 from jsonb_array_elements(
       case when jsonb_typeof(delta->'removed')='array' then delta->'removed' else '[]'::jsonb end
      ) e where jsonb_typeof(e)<>'string'))
 )
), walk as (
 select trip_id,version,payload,true valid from valid_src where kind='full'
 union all
 select w.trip_id,d.version,
 (w.payload-array(select jsonb_array_elements_text(d.delta->'removed'))) || (d.delta->'changes'),
 w.valid and coalesce(md5(((w.payload-array(select jsonb_array_elements_text(d.delta->'removed'))) || (d.delta->'changes'))::text)=d.payload_hash,false)
 from walk w join valid_src d on d.trip_id=w.trip_id and d.kind='delta'
 and d.version=w.version+1 and d.previous_version=w.version
)
select (select count(*) from src) input_rows,
       (select count(*) from checked where copies>1) duplicate_rows,
       (select count(*) from checked)-(select count(*) from valid_src) invalid_rows,
       (select count(*) from walk where valid) verified_rows,
       (select count(*) from walk where not valid) broken_hashes,
       (select count(*) from src s where not exists(select 1 from walk w where w.trip_id=s.trip_id and w.version=s.version and w.valid)) missing_chain_rows;
