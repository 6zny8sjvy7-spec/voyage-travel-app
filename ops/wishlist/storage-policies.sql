-- CANDIDATE ONLY. Create private bucket using Storage API separately:
-- name voyage-wishlist-private, public=false, file_size_limit=204800, allowed_mime_types=['image/jpeg'].
-- Existing voyage_trips / voyage_members RLS and current effective_user / trip_password_access are reused.
-- No UPDATE/DELETE policy: all image objects immutable. Never remove historic references.
BEGIN;
CREATE POLICY voyage_wishlist_photo_read ON storage.objects FOR SELECT TO authenticated
USING (
 bucket_id='voyage-wishlist-private'
 AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,100}[.]jpg$'
 AND (SELECT voyage_internal.effective_user()) IS NOT NULL
 AND EXISTS (SELECT 1 FROM public.voyage_trips t WHERE t.id::text=split_part(storage.objects.name,'/',1))
);
CREATE POLICY voyage_wishlist_photo_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
 bucket_id='voyage-wishlist-private'
 AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,100}[.]jpg$'
 AND (SELECT voyage_internal.effective_user()) IS NOT NULL
 AND EXISTS (
 SELECT 1 FROM public.voyage_trips t
 WHERE t.id::text=split_part(storage.objects.name,'/',1)
 AND (t.owner=(SELECT voyage_internal.effective_user())
 OR voyage_internal.trip_password_access(t.id)
 OR EXISTS (SELECT 1 FROM public.voyage_members m WHERE m.trip_id=t.id
 AND m.user_id=(SELECT voyage_internal.effective_user()) AND m.role='editor'))
 )
);
COMMIT;
