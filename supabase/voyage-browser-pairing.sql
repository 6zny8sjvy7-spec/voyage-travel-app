-- Independent browser sessions, one canonical trip member.
create table voyage_internal.paired_devices (
 device_id uuid primary key references auth.users(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 constraint voyage_pair_not_self check(device_id<>member_id)
);
create table voyage_internal.pair_codes (
 code_hash bytea primary key,
 member_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null,
 used_at timestamptz
);
alter table voyage_internal.paired_devices enable row level security;
alter table voyage_internal.pair_codes enable row level security;
revoke all on voyage_internal.paired_devices,voyage_internal.pair_codes from public,anon,authenticated;
create or replace function voyage_internal.effective_user() returns uuid
language sql stable security definer set search_path='' as $$
 select coalesce((select member_id from voyage_internal.paired_devices where device_id=auth.uid()),auth.uid())
$$;
revoke all on function voyage_internal.effective_user() from public,anon,authenticated;
grant usage on schema voyage_internal to authenticated;
grant execute on function voyage_internal.effective_user() to authenticated;
alter policy voyage_members_read_self on public.voyage_members using (user_id=(select voyage_internal.effective_user()));
alter policy voyage_trips_insert_owner on public.voyage_trips with check (owner=(select voyage_internal.effective_user()));
alter policy voyage_trips_read on public.voyage_trips using (owner=(select voyage_internal.effective_user()) or exists(select 1 from public.voyage_members m where m.trip_id=voyage_trips.id and m.user_id=(select voyage_internal.effective_user())));
create or replace function public.voyage_identity() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=voyage_internal.effective_user(); nick text;
begin
 if auth.uid() is null then raise exception 'LOGIN_REQUIRED';end if;
 select left(coalesce(nullif(raw_user_meta_data->>'nickname',''),'旅伴'),30) into nick from auth.users where id=u;
 return jsonb_build_object('id',u,'nickname',nick);
end $$;
create or replace function public.voyage_pair_issue() returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=voyage_internal.effective_user(); secret text;
begin
 if auth.uid() is null then raise exception 'LOGIN_REQUIRED';end if;
 if not exists(select 1 from public.voyage_trips where owner=u) and not exists(select 1 from public.voyage_members where user_id=u) then raise exception 'NO_SHARED_TRIPS';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,911));
 delete from voyage_internal.pair_codes where member_id=u or expires_at<now();
 secret:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into voyage_internal.pair_codes(code_hash,member_id,expires_at) values(pg_catalog.sha256(pg_catalog.convert_to(secret,'UTF8')),u,now()+interval '10 minutes');
 return secret;
end $$;
create or replace function public.voyage_pair_redeem(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c voyage_internal.pair_codes%rowtype;
begin
 if u is null then raise exception 'LOGIN_REQUIRED';end if;
 if p_code is null or p_code !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_PAIR_CODE';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,911));
 if exists(select 1 from voyage_internal.paired_devices where device_id=u or member_id=u) or exists(select 1 from public.voyage_trips where owner=u) or exists(select 1 from public.voyage_members where user_id=u) then raise exception 'DEVICE_ALREADY_HAS_IDENTITY';end if;
 select * into c from voyage_internal.pair_codes where code_hash=pg_catalog.sha256(pg_catalog.convert_to(p_code,'UTF8')) for update;
 if not found or c.used_at is not null or c.expires_at<=now() or c.member_id=u then raise exception 'INVALID_OR_EXPIRED_PAIR_CODE';end if;
 if not exists(select 1 from public.voyage_trips where owner=c.member_id) and not exists(select 1 from public.voyage_members where user_id=c.member_id) then raise exception 'NO_SHARED_TRIPS';end if;
 insert into voyage_internal.paired_devices(device_id,member_id) values(u,c.member_id);
 update voyage_internal.pair_codes set used_at=now() where code_hash=c.code_hash;
 return jsonb_build_object('id',c.member_id,'nickname',(select left(coalesce(nullif(raw_user_meta_data->>'nickname',''),'旅伴'),30) from auth.users where id=c.member_id));
end $$;
create or replace function public.voyage_pair_revoke_all() returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'LOGIN_REQUIRED';end if;
 if exists(select 1 from voyage_internal.paired_devices where device_id=u) then raise exception 'ORIGINAL_DEVICE_REQUIRED';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,911));
 delete from voyage_internal.pair_codes where member_id=u;
 delete from voyage_internal.paired_devices where member_id=u;
 return true;
end $$;
revoke all on function public.voyage_identity(),public.voyage_pair_issue(),public.voyage_pair_redeem(text),public.voyage_pair_revoke_all() from public,anon,authenticated;
grant execute on function public.voyage_identity(),public.voyage_pair_issue(),public.voyage_pair_redeem(text),public.voyage_pair_revoke_all() to authenticated;
CREATE OR REPLACE FUNCTION public.voyage_accept_invite(p_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_auth uuid:=voyage_internal.effective_user();v_inv public.voyage_invites%rowtype;
begin
 if v_auth is null then raise exception 'LOGIN_REQUIRED';end if;
 if p_token is null or length(p_token)<30 or length(p_token)>100
   then raise exception 'INVALID_INVITE';end if;
 select * into v_inv from public.voyage_invites
  where token_hash=md5(p_token)
  for update;
 if not found  or v_inv.expires_at<=now()
   then raise exception 'INVITE_EXPIRED_OR_USED';end if;
 if not exists(select 1 from public.voyage_trips where id=v_inv.trip_id)
   then raise exception 'TRIP_NOT_FOUND';end if;
 insert into public.voyage_members(trip_id,user_id,role)
 values(v_inv.trip_id,v_auth,'editor')
 on conflict(trip_id,user_id) do update set
  role=case when public.voyage_members.role='editor' then 'editor'
            else excluded.role end;
 update public.voyage_invites set used_at=now(),used_by=v_auth
  where token_hash=v_inv.token_hash;
 return v_inv.trip_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.voyage_create_invite(p_trip_id uuid, p_role text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_auth uuid:=voyage_internal.effective_user();v_token text;
begin
 if v_auth is null then raise exception 'LOGIN_REQUIRED';end if;
 if p_role not in ('viewer','editor') then raise exception 'INVALID_ROLE';end if;
 if not exists(
  select 1 from public.voyage_trips t where t.id=p_trip_id
  and (t.owner=v_auth or exists(
    select 1 from public.voyage_members m where m.trip_id=t.id
    and m.user_id=v_auth and m.role='editor'))
 ) then raise exception 'ACCESS_DENIED';end if;
 v_token:=replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
 insert into public.voyage_invites(token_hash,trip_id,role,created_by)
 values(md5(v_token),p_trip_id,'editor',v_auth);
 return v_token;
end $function$
;

CREATE OR REPLACE FUNCTION public.voyage_save(p_trip_id uuid, p_expected_version bigint, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_owner uuid;v_old bigint;v_auth uuid:=voyage_internal.effective_user();
begin
 if v_auth is null then raise exception 'LOGIN_REQUIRED';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object'
   then raise exception 'INVALID_PAYLOAD';end if;
 if pg_column_size(p_payload)>1048576 then raise exception 'PAYLOAD_TOO_LARGE';end if;
 select t.owner,t.version into v_owner,v_old
 from public.voyage_trips t where t.id=p_trip_id for update;
 if not found then raise exception 'TRIP_NOT_FOUND';end if;
 if v_owner<>v_auth and not exists(
  select 1 from public.voyage_members m
  where m.trip_id=p_trip_id and m.user_id=v_auth and m.role='editor'
 ) then raise exception 'ACCESS_DENIED';end if;
 if v_old<>p_expected_version then raise exception 'VERSION_CONFLICT';end if;
 update public.voyage_trips set payload=p_payload,
  version=version+1,updated_at=now() where id=p_trip_id
  returning version into v_old;
 return v_old;
end $function$
;

CREATE OR REPLACE FUNCTION voyage_internal.activity_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=voyage_internal.effective_user(); nick text; title text; k text; label text; before_items jsonb; after_items jsonb; msg text; a int; b int;
begin
 if actor is null then return new; end if;
 select left(coalesce(nullif(raw_user_meta_data->>'nickname',''),'旅伴'),30) into nick from auth.users where id=actor;
 if nick is null then return new; end if;
 if TG_TABLE_NAME='voyage_members' then
   if new.user_id<>actor then return new; end if;
   select left(coalesce(payload->>'name','旅行'),100) into title from public.voyage_trips where id=new.trip_id;
   insert into public.voyage_activity(trip_id,actor_id,actor_name,trip_name,kind,detail) values(new.trip_id,actor,nick,title,'join','加入了旅行');
   return new;
 end if;
 if new.payload=old.payload then return new; end if;
 title:=left(coalesce(new.payload->>'name','旅行'),100);
 for k,label in select * from (values ('days','每日行程'),('wishlist','購物願望'),('packing','行李清單'),('foodWishlist','美食清單'),('countryReminderBy','旅行小提醒'),('expenses','費用'),('documents','機票住宿'),('ideas','行程名單'),('journal','旅行回憶'),('notes','旅行備註')) as fields(k,label) loop
  if new.payload->k is not distinct from old.payload->k then continue; end if;
  before_items:=old.payload->k;after_items:=new.payload->k;
  if k='days' then
   select coalesce(sum(case when jsonb_typeof(x)='array' then jsonb_array_length(x) else 0 end),0) into a from jsonb_array_elements(case when jsonb_typeof(before_items)='array' then before_items else '[]'::jsonb end) x;
   select coalesce(sum(case when jsonb_typeof(x)='array' then jsonb_array_length(x) else 0 end),0) into b from jsonb_array_elements(case when jsonb_typeof(after_items)='array' then after_items else '[]'::jsonb end) x;
  else
   a:=case when jsonb_typeof(before_items)='array' then jsonb_array_length(before_items) else 0 end;
   b:=case when jsonb_typeof(after_items)='array' then jsonb_array_length(after_items) else 0 end;
  end if;
  msg:=case when b>a then '新增了'||label||'（'||(b-a)||' 項）' when a>b then '刪除了'||label||'（'||(a-b)||' 項）' else '更新了'||label end;
  insert into public.voyage_activity(trip_id,actor_id,actor_name,trip_name,kind,detail) values(new.id,actor,nick,title,k,msg);
 end loop;
 if (new.payload->'name',new.payload->'startDate',new.payload->'city',new.payload->'budget') is distinct from (old.payload->'name',old.payload->'startDate',old.payload->'city',old.payload->'budget') then
 insert into public.voyage_activity(trip_id,actor_id,actor_name,trip_name,kind,detail) values(new.id,actor,nick,title,'settings','更新了旅行設定');
 end if;
 return new;
end $function$
;
