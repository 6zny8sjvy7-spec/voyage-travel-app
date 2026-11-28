
-- Resolve a trip from a user-supplied nickname and its existing trip password.
-- Never expose a directory of private nicknames or trip names before verification.
create table voyage_internal.nickname_lookup_attempts(
 device_id uuid primary key references auth.users(id) on delete cascade,
 attempts integer not null default 0,
 window_start timestamptz not null default now()
);
alter table voyage_internal.nickname_lookup_attempts enable row level security;
revoke all on voyage_internal.nickname_lookup_attempts from public,anon,authenticated;
create function public.voyage_trip_nickname_check(p_nickname text,p_password text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); n text:=btrim(p_nickname); a voyage_internal.nickname_lookup_attempts%rowtype; r record; matches jsonb:='[]'::jsonb; cnt integer; limited boolean:=false; err text;
begin
 if u is null then return jsonb_build_object('error','LOGIN_REQUIRED');end if;
 if n is null or char_length(n) not between 1 and 30 or n='我' or p_password is null or char_length(p_password)<8 or octet_length(p_password)>72 then return jsonb_build_object('error','INVALID_NICKNAME_OR_PASSWORD');end if;
 insert into voyage_internal.nickname_lookup_attempts(device_id) values(u) on conflict do nothing;
 select * into a from voyage_internal.nickname_lookup_attempts where device_id=u for update;
 if a.window_start<=now()-interval '15 minutes' then update voyage_internal.nickname_lookup_attempts set attempts=0,window_start=now() where device_id=u; a.attempts:=0;end if;
 if a.attempts>=8 then return jsonb_build_object('error','RATE_LIMIT');end if;
 update voyage_internal.nickname_lookup_attempts set attempts=attempts+1 where device_id=u;
 select count(*) into cnt from public.voyage_trips t join voyage_internal.trip_passwords pw on pw.trip_id=t.id where t.payload->'people' ? n;
 if cnt>12 then return jsonb_build_object('error','USE_TRIP_LINK');end if;
 for r in select t.id,left(coalesce(t.payload->>'name','旅行'),100) as name from public.voyage_trips t join voyage_internal.trip_passwords pw on pw.trip_id=t.id where t.payload->'people' ? n order by t.id loop
  err:=voyage_internal.check_trip_password(r.id,p_password);
  if err='RATE_LIMIT' then limited:=true;end if;
  if err is null then
   insert into voyage_internal.trip_password_challenges(trip_id,device_id,expires_at) values(r.id,u,now()+interval '5 minutes') on conflict(trip_id,device_id) do update set expires_at=excluded.expires_at;
   matches:=matches||jsonb_build_array(jsonb_build_object('tripId',r.id,'name',r.name,'nickname',n));
  end if;
 end loop;
 if jsonb_array_length(matches)=0 then return jsonb_build_object('error',case when limited then 'RATE_LIMIT' else 'INVALID_NICKNAME_OR_PASSWORD' end);end if;
 return jsonb_build_object('matches',matches);
end $$;
revoke all on function public.voyage_trip_nickname_check(text,text) from public,anon,authenticated;
grant execute on function public.voyage_trip_nickname_check(text,text) to authenticated;
