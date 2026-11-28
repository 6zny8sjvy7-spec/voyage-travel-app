
-- Only meaningful list data participates in notifications; completion state still syncs.
create or replace function voyage_internal.activity_meaningful(p_kind text,p_data jsonb)
returns jsonb language sql immutable set search_path='' as $$
 select case when p_kind='countryReminderBy' then '{}'::jsonb
 when p_kind in ('packing','wishlist','foodWishlist') and jsonb_typeof(p_data)='array' then
 coalesce((select jsonb_agg(case when jsonb_typeof(v)='object' then v - case p_kind when 'packing' then array['checkedBy','checked','completed','done'] when 'wishlist' then array['bought','boughtBy','checked','completed','done'] else array['visited','visitedBy','checked','completed','done'] end else v end order by ord) from jsonb_array_elements(p_data) with ordinality x(v,ord)),'[]'::jsonb)
 else p_data end
$$;
revoke all on function voyage_internal.activity_meaningful(text,jsonb) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION voyage_internal.activity_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=voyage_internal.effective_user(); nick text; title text; k text; label text; before_items jsonb; after_items jsonb; msg text; item_detail text; a int; b int;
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
  before_items:=voyage_internal.activity_meaningful(k,old.payload->k);after_items:=voyage_internal.activity_meaningful(k,new.payload->k);
  if before_items is not distinct from after_items then continue; end if;
  if k='days' then
   select coalesce(sum(case when jsonb_typeof(x)='array' then jsonb_array_length(x) else 0 end),0) into a from jsonb_array_elements(case when jsonb_typeof(before_items)='array' then before_items else '[]'::jsonb end) x;
   select coalesce(sum(case when jsonb_typeof(x)='array' then jsonb_array_length(x) else 0 end),0) into b from jsonb_array_elements(case when jsonb_typeof(after_items)='array' then after_items else '[]'::jsonb end) x;
  else
   a:=case when jsonb_typeof(before_items)='array' then jsonb_array_length(before_items) else 0 end;
   b:=case when jsonb_typeof(after_items)='array' then jsonb_array_length(after_items) else 0 end;
  end if;
  msg:=case when b>a then '新增了'||label||'（'||(b-a)||' 項）' when a>b then '刪除了'||label||'（'||(a-b)||' 項）' else '更新了'||label end;
  item_detail:=voyage_internal.activity_item_summary(k,before_items,after_items,nick);
  if item_detail<>'' then msg:=msg||'：'||item_detail;end if;
  insert into public.voyage_activity(trip_id,actor_id,actor_name,trip_name,kind,detail) values(new.id,actor,nick,title,k,left(msg,500));
 end loop;
 if (new.payload->'name',new.payload->'startDate',new.payload->'city',new.payload->'budget') is distinct from (old.payload->'name',old.payload->'startDate',old.payload->'city',old.payload->'budget') then
 insert into public.voyage_activity(trip_id,actor_id,actor_name,trip_name,kind,detail) values(new.id,actor,nick,title,'settings','更新了旅行設定');
 end if;
 return new;
end $function$
;
