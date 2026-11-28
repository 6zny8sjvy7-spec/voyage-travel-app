
create table voyage_internal.trip_passwords(trip_id uuid primary key references public.voyage_trips(id) on delete cascade,password_hash text not null);
create table voyage_internal.trip_password_devices(trip_id uuid references public.voyage_trips(id) on delete cascade,device_id uuid references auth.users(id) on delete cascade,nickname text not null,primary key(trip_id,device_id));
create table voyage_internal.trip_password_attempts(trip_id uuid primary key references public.voyage_trips(id) on delete cascade,failures integer not null default 0,window_start timestamptz not null default now());
create table voyage_internal.trip_password_challenges(trip_id uuid references public.voyage_trips(id) on delete cascade,device_id uuid references auth.users(id) on delete cascade,expires_at timestamptz not null,primary key(trip_id,device_id));
alter table voyage_internal.trip_passwords enable row level security;
alter table voyage_internal.trip_password_devices enable row level security;
alter table voyage_internal.trip_password_attempts enable row level security;
alter table voyage_internal.trip_password_challenges enable row level security;
revoke all on voyage_internal.trip_passwords,voyage_internal.trip_password_devices,voyage_internal.trip_password_attempts,voyage_internal.trip_password_challenges from public,anon,authenticated;
create function voyage_internal.trip_password_access(p_trip_id uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from voyage_internal.trip_password_devices where trip_id=p_trip_id and device_id=auth.uid())
$$;
revoke all on function voyage_internal.trip_password_access(uuid) from public,anon,authenticated;
grant execute on function voyage_internal.trip_password_access(uuid) to authenticated;
alter policy voyage_trips_read on public.voyage_trips using (owner=(select voyage_internal.effective_user()) or exists(select 1 from public.voyage_members m where m.trip_id=voyage_trips.id and m.user_id=(select voyage_internal.effective_user())) or voyage_internal.trip_password_access(id));
create function public.voyage_trip_password_status(p_trip_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=voyage_internal.effective_user(); own boolean;
begin
 if auth.uid() is null then raise exception 'LOGIN_REQUIRED';end if;
 select owner=u into own from public.voyage_trips where id=p_trip_id;
 if not coalesce(own,false) and not exists(select 1 from public.voyage_members where trip_id=p_trip_id and user_id=u) and not voyage_internal.trip_password_access(p_trip_id) then raise exception 'ACCESS_DENIED';end if;
 return jsonb_build_object('owner',coalesce(own,false),'configured',exists(select 1 from voyage_internal.trip_passwords where trip_id=p_trip_id));
end $$;
create function public.voyage_trip_password_set(p_trip_id uuid,p_password text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.voyage_trips where id=p_trip_id and owner=voyage_internal.effective_user()) then raise exception 'OWNER_REQUIRED';end if;
 if p_password is null or char_length(p_password)<8 or octet_length(p_password)>72 then raise exception 'PASSWORD_LENGTH';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_trip_id::text,917));
 insert into voyage_internal.trip_passwords values(p_trip_id,extensions.crypt(p_password,extensions.gen_salt('bf',10))) on conflict(trip_id) do update set password_hash=excluded.password_hash;
 delete from voyage_internal.trip_password_devices where trip_id=p_trip_id;
 delete from voyage_internal.trip_password_challenges where trip_id=p_trip_id;
 delete from voyage_internal.trip_password_attempts where trip_id=p_trip_id;
 return true;
end $$;
create function voyage_internal.check_trip_password(p_trip_id uuid,p_password text) returns text language plpgsql security definer set search_path='' as $$
declare h text; a voyage_internal.trip_password_attempts%rowtype;
begin
 if auth.uid() is null then return 'LOGIN_REQUIRED';end if;
 if p_password is null or octet_length(p_password)>72 then return 'INVALID_PASSWORD';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_trip_id::text,917));
 select password_hash into h from voyage_internal.trip_passwords where trip_id=p_trip_id;
 if not found then return 'INVALID_TRIP_OR_PASSWORD';end if;
 insert into voyage_internal.trip_password_attempts(trip_id) values(p_trip_id) on conflict do nothing;
 select * into a from voyage_internal.trip_password_attempts where trip_id=p_trip_id for update;
 if a.window_start<=now()-interval '15 minutes' then update voyage_internal.trip_password_attempts set failures=0,window_start=now() where trip_id=p_trip_id; a.failures:=0;end if;
 if a.failures>=8 then return 'RATE_LIMIT';end if;
 if extensions.crypt(p_password,h)<>h then update voyage_internal.trip_password_attempts set failures=failures+1 where trip_id=p_trip_id;return 'INVALID_TRIP_OR_PASSWORD';end if;
 return null;
end $$;
revoke all on function voyage_internal.check_trip_password(uuid,text) from public,anon,authenticated;
create function public.voyage_trip_password_check(p_trip_id uuid,p_password text) returns jsonb language plpgsql security definer set search_path='' as $$
declare err text; names jsonb;
begin
 err:=voyage_internal.check_trip_password(p_trip_id,p_password);if err is not null then return jsonb_build_object('error',err);end if;
 insert into voyage_internal.trip_password_challenges values(p_trip_id,auth.uid(),now()+interval '5 minutes') on conflict(trip_id,device_id) do update set expires_at=excluded.expires_at;
 select coalesce(jsonb_agg(distinct v),'[]'::jsonb) into names from public.voyage_trips t cross join lateral jsonb_array_elements_text(case when jsonb_typeof(t.payload->'people')='array' then t.payload->'people' else '[]'::jsonb end) v where t.id=p_trip_id and length(v) between 1 and 30 and v<>'我';
 return jsonb_build_object('names',names);
end $$;
create function public.voyage_trip_password_restore(p_trip_id uuid,p_nickname text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'LOGIN_REQUIRED';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_trip_id::text,917));
 if not exists(select 1 from voyage_internal.trip_password_challenges where trip_id=p_trip_id and device_id=auth.uid() and expires_at>now()) then raise exception 'VERIFY_PASSWORD_FIRST';end if;
 if p_nickname is null or length(p_nickname) not between 1 and 30 or p_nickname='我' or not exists(select 1 from public.voyage_trips where id=p_trip_id and payload->'people' ? p_nickname) then raise exception 'NICKNAME_NOT_FOUND';end if;
 insert into voyage_internal.trip_password_devices values(p_trip_id,auth.uid(),p_nickname) on conflict(trip_id,device_id) do update set nickname=excluded.nickname;
 delete from voyage_internal.trip_password_challenges where trip_id=p_trip_id and device_id=auth.uid();
 return jsonb_build_object('tripId',p_trip_id,'nickname',p_nickname);
end $$;
create function public.voyage_trip_password_profiles() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(trip_id::text,nickname),'{}'::jsonb) from voyage_internal.trip_password_devices where device_id=auth.uid()
$$;
create function public.voyage_accept_password_invite(p_token text,p_password text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=voyage_internal.effective_user(); inv public.voyage_invites%rowtype; err text; nick text;
begin
 if auth.uid() is null then return jsonb_build_object('error','LOGIN_REQUIRED');end if;
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','INVALID_INVITE');end if;
 select * into inv from public.voyage_invites where token_hash=md5(p_token);
 if not found or inv.expires_at<=now() then return jsonb_build_object('error','INVALID_INVITE');end if;
 err:=voyage_internal.check_trip_password(inv.trip_id,p_password);if err is not null then return jsonb_build_object('error',err);end if;
 select left(nullif(raw_user_meta_data->>'nickname',''),30) into nick from auth.users where id=u;
 if nick is null or nick in ('我','裝置恢復') then return jsonb_build_object('error','NICKNAME_REQUIRED');end if;
 if not exists(select 1 from public.voyage_trips where id=inv.trip_id and owner=u) and not exists(select 1 from public.voyage_members where trip_id=inv.trip_id and user_id=u) then
 if exists(select 1 from public.voyage_trips where id=inv.trip_id and payload->'people' ? nick) or exists(select 1 from public.voyage_members m join auth.users au on au.id=m.user_id where m.trip_id=inv.trip_id and au.raw_user_meta_data->>'nickname'=nick) then return jsonb_build_object('error','NICKNAME_EXISTS_USE_RESTORE');end if;
 insert into public.voyage_members(trip_id,user_id,role) values(inv.trip_id,u,'editor') on conflict do nothing;
 end if;
 update public.voyage_invites set used_at=now(),used_by=u where token_hash=inv.token_hash;
 return jsonb_build_object('tripId',inv.trip_id);
end $$;
revoke all on function public.voyage_trip_password_status(uuid),public.voyage_trip_password_set(uuid,text),public.voyage_trip_password_check(uuid,text),public.voyage_trip_password_restore(uuid,text),public.voyage_trip_password_profiles(),public.voyage_accept_password_invite(text,text) from public,anon,authenticated;
grant execute on function public.voyage_trip_password_status(uuid),public.voyage_trip_password_set(uuid,text),public.voyage_trip_password_check(uuid,text),public.voyage_trip_password_restore(uuid,text),public.voyage_trip_password_profiles(),public.voyage_accept_password_invite(text,text) to authenticated;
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
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_inv.trip_id::text,917));
 if exists(select 1 from voyage_internal.trip_passwords where trip_id=v_inv.trip_id) then raise exception 'TRIP_PASSWORD_REQUIRED';end if;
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
 if v_owner<>v_auth and not voyage_internal.trip_password_access(p_trip_id) and not exists(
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
 select coalesce((select nickname from voyage_internal.trip_password_devices where trip_id=new.id and device_id=auth.uid()),nick) into nick;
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
