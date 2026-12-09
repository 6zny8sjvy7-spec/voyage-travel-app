-- Drop ONLY the photo-specific SELECT policy. No trip/auth policies or data touched.
DROP POLICY IF EXISTS voyage_wishlist_photo_read ON storage.objects;
