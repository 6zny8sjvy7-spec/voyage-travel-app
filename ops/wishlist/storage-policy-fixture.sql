-- Synthetic local PostgreSQL only. No production connection or data.
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA voyage_internal;
CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('qa.uid',true),'')::uuid$$;
CREATE TABLE voyage_internal.paired_devices(device_id uuid PRIMARY KEY,member_id uuid NOT NULL);
CREATE TABLE voyage_internal.trip_password_devices(trip_id uuid,device_id uuid);
CREATE FUNCTION voyage_internal.effective_user() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT coalesce((SELECT member_id FROM voyage_internal.paired_devices WHERE device_id=auth.uid()),auth.uid())$$;
CREATE FUNCTION voyage_internal.trip_password_access(p_trip_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT 1 FROM voyage_internal.trip_password_devices WHERE trip_id=p_trip_id AND device_id=auth.uid())$$;
GRANT USAGE ON SCHEMA auth,voyage_internal,storage TO authenticated,anon;
CREATE TABLE public.voyage_trips(id uuid PRIMARY KEY,owner uuid);
CREATE TABLE public.voyage_members(trip_id uuid,user_id uuid,role text);
ALTER TABLE public.voyage_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voyage_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY voyage_members_read_self ON public.voyage_members FOR SELECT TO authenticated USING(user_id=(SELECT voyage_internal.effective_user()));
CREATE POLICY voyage_trips_read ON public.voyage_trips FOR SELECT TO authenticated USING(owner=(SELECT voyage_internal.effective_user()) OR EXISTS(SELECT 1 FROM public.voyage_members m WHERE m.trip_id=voyage_trips.id AND m.user_id=(SELECT voyage_internal.effective_user())) OR voyage_internal.trip_password_access(id));
GRANT SELECT ON public.voyage_trips,public.voyage_members TO authenticated;
CREATE TABLE storage.objects(bucket_id text,name text,PRIMARY KEY(bucket_id,name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
INSERT INTO public.voyage_trips VALUES('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001'),('aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000009');
INSERT INTO public.voyage_members VALUES('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','editor'),('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000003','viewer');
INSERT INTO voyage_internal.paired_devices VALUES('bbbbbbbb-0000-4000-8000-000000000004','bbbbbbbb-0000-4000-8000-000000000002');
INSERT INTO voyage_internal.trip_password_devices VALUES('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000005');
INSERT INTO storage.objects VALUES('voyage-wishlist-private','aaaaaaaa-0000-4000-8000-000000000001/original.jpg'),('voyage-wishlist-private','aaaaaaaa-0000-4000-8000-000000000002/other.jpg'),('unrelated','aaaaaaaa-0000-4000-8000-000000000001/original.jpg');
CREATE FUNCTION public.qa_access(expected_read int, expected_write bool, suffix text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE n int; written bool:=false;
BEGIN
 IF current_user<>'anon' THEN SELECT count(*) INTO n FROM public.voyage_trips WHERE id='aaaaaaaa-0000-4000-8000-000000000001'; IF n<>expected_read THEN RAISE EXCEPTION 'trip authorization mismatch % %',n,expected_read; END IF; END IF;
 SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='voyage-wishlist-private'; IF n<>0 THEN RAISE EXCEPTION 'direct photo read allowed'; END IF;
 SELECT count(*) INTO n FROM storage.objects WHERE name LIKE '%/other.jpg' OR bucket_id='unrelated';
 IF n<>0 THEN RAISE EXCEPTION 'cross-trip or cross-bucket exposure'; END IF;
 BEGIN
 INSERT INTO storage.objects VALUES('voyage-wishlist-private','aaaaaaaa-0000-4000-8000-000000000001/'||suffix||'.jpg');written:=true;
 EXCEPTION WHEN insufficient_privilege THEN written:=false; END;
 IF written<>expected_write THEN RAISE EXCEPTION 'write mismatch %',suffix; END IF;
 UPDATE storage.objects SET name='bad' WHERE name LIKE '%/original.jpg';GET DIAGNOSTICS n=ROW_COUNT;IF n<>0 THEN RAISE EXCEPTION 'overwrite permitted';END IF;
 DELETE FROM storage.objects WHERE name LIKE '%/original.jpg';GET DIAGNOSTICS n=ROW_COUNT;IF n<>0 THEN RAISE EXCEPTION 'delete permitted';END IF;
END $$;
