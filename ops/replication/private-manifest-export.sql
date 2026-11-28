-- PRIVATE inventory export; execute only via an authorized private PostgreSQL session.
-- Never run the final SELECT through chat tools, CI logs, or public GitHub.
-- Read-only, one statement snapshot; UTC matches production exporter.
-- All source revisions, including unacknowledged rows, are required by the independent audit.
-- A missing remote_digest is not evidence of remote backup.
-- The exported JSON contains private IDs and hashes; protect it outside Git and Supabase.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL timezone='UTC';
SET LOCAL statement_timeout='30s';
WITH src AS MATERIALIZED (
  SELECT trip_id,version,'full'::text AS kind,to_jsonb(s)::text AS row_json
  FROM voyage_internal.trip_revision_safety s
  UNION ALL
  SELECT trip_id,version,'delta',to_jsonb(d)::text
  FROM voyage_internal.trip_revision_delta d
), inventory AS MATERIALIZED (
  SELECT s.trip_id,s.version,s.kind,
    encode(sha256(convert_to(s.row_json,'UTF8')),'hex') AS source_hash,
    a.source_hash AS ack_source_hash,a.source_kind,a.remote_digest,a.key_id,
    (t.version=s.version) IS TRUE AS is_current
  FROM src s
  LEFT JOIN voyage_internal.cloud_revision_ack a USING(trip_id,version)
  LEFT JOIN public.voyage_trips t ON t.id=s.trip_id
), checks AS (
  SELECT
    (SELECT count(*) FROM src) AS revisions,
    (SELECT count(*) FROM public.voyage_trips) AS trips,
    (SELECT count(*) FROM inventory WHERE is_current) AS current_in_inventory,
    (SELECT count(*) FROM public.voyage_trips t WHERE voyage_internal.restore_trip_revision(t.id,t.version)=t.payload) AS current_restored,
    (SELECT count(*) FROM src GROUP BY trip_id,version HAVING count(*)>1 LIMIT 1) AS duplicate_key,
    (SELECT count(*) FROM voyage_internal.trip_revision_delta d WHERE NOT EXISTS (SELECT 1 FROM src s WHERE s.trip_id=d.trip_id AND s.version=d.previous_version)) AS missing_parent,
    (SELECT count(*) FROM voyage_internal.cloud_revision_ack a WHERE NOT EXISTS(SELECT 1 FROM src s WHERE s.trip_id=a.trip_id AND s.version=a.version)) AS orphan_ack,
    (SELECT count(*) FROM inventory WHERE ack_source_hash IS NOT NULL AND
      (ack_source_hash IS DISTINCT FROM source_hash OR source_kind IS DISTINCT FROM kind OR
       remote_digest IS NULL OR remote_digest !~ '^[0-9a-f]{64}$' OR key_id IS DISTINCT FROM 'recovery-v1')) AS invalid_ack,
    (SELECT count(*) FROM inventory WHERE ack_source_hash IS NULL) AS pending
)
SELECT CASE WHEN revisions>0 AND trips>0 AND current_in_inventory=trips
 AND current_restored=trips AND duplicate_key IS NULL AND missing_parent=0
 AND orphan_ack=0 AND invalid_ack=0 THEN
 (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'trip_id',trip_id,'version',version,'source_hash',source_hash,
    'remote_digest',remote_digest,'is_current',is_current,'kind',kind
 )) ORDER BY trip_id,version) FROM inventory)
 ELSE NULL END AS private_manifest FROM checks;
COMMIT;
