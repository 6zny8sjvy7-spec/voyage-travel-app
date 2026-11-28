
-- Provide concise item-level summaries without copying booking numbers, notes or credentials.
create or replace function voyage_internal.activity_item_summary(p_kind text,p_before jsonb,p_after jsonb,p_actor text)
returns text language sql stable set search_path='' as $$
with inputs as (
 select 'b' as side,p_before as data union all select 'a',p_after
), flat as (
 select side, item, d.day_no, i.item_no
 from inputs cross join lateral jsonb_array_elements(case when p_kind='days' and jsonb_typeof(data)='array' then data else jsonb_build_array(case when jsonb_typeof(data)='array' then data else '[]'::jsonb end) end) with ordinality d(day_data,day_no)
 cross join lateral jsonb_array_elements(case when jsonb_typeof(d.day_data)='array' then d.day_data else '[]'::jsonb end) with ordinality i(item,item_no)
 where jsonb_typeof(item)='object'
), indexed as (
 select *,coalesce(nullif(item->>'id',''),'pos:'||day_no||':'||item_no) as key,
 left(coalesce(nullif(item->>'name',''),nullif(item->>'title',''),nullif(item->>'place',''),'項目'),45) as label
 from flat
), changes as (
 select b.item as old_item,a.item as new_item,b.day_no as old_day,a.day_no as new_day,coalesce(a.label,b.label) as label,b.label as old_label,a.label as new_label,
 case when b.item is null then 1 when a.item is null then 2 else 3 end as priority
 from (select distinct on(key) * from indexed where side='b' order by key,day_no,item_no) b
 full join (select distinct on(key) * from indexed where side='a' order by key,day_no,item_no) a using(key)
 where a.item is distinct from b.item or a.day_no is distinct from b.day_no
), phrases as (
 select priority,label,
 case
  when old_item is null then '新增「'||label||'」'
  when new_item is null then '刪除「'||label||'」'
  when p_kind='wishlist' and old_item->'bought' is distinct from new_item->'bought' then case when new_item->>'bought'='true' then '已購買「'||label||'」' else '取消購買「'||label||'」' end
  when p_kind='packing' and old_item->'checkedBy'->p_actor is distinct from new_item->'checkedBy'->p_actor then case when new_item->'checkedBy'->>p_actor='true' then '已打包「'||label||'」' else '取消打包「'||label||'」' end
  when p_kind='foodWishlist' and old_item->'visitedBy'->p_actor is distinct from new_item->'visitedBy'->p_actor then case when new_item->'visitedBy'->>p_actor='true' then '已吃過「'||label||'」' else '取消已吃過「'||label||'」' end
  when p_kind='days' and old_day is distinct from new_day then '「'||label||'」移到第'||new_day||'天'
  when p_kind='days' and old_item->'time' is distinct from new_item->'time' then '「'||label||'」時間改為'||left(coalesce(new_item->>'time','未設定'),12)
  when old_label is distinct from new_label then '「'||old_label||'」改為「'||new_label||'」'
  else '修改「'||label||'」' end as phrase
 from changes
), top3 as (select phrase from phrases order by priority,label limit 3)
select case when p_kind in ('days','wishlist','packing','foodWishlist','ideas') then
 coalesce((select string_agg(phrase,'；') from top3),'')||case when (select count(*) from phrases)>3 then '；另有 '||((select count(*) from phrases)-3)||' 項' else '' end
 else '' end
$$;
revoke all on function voyage_internal.activity_item_summary(text,jsonb,jsonb,text) from public,anon,authenticated;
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
