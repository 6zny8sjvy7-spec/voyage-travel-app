/* VOYAGE: nickname-based shared trips, no email, no paid API. */
(function(){
"use strict";
const U=window.VoyageUI;if(!U)return;
const {E,button,pages,current,toast,D}=U;
const URL_BASE="https://jebxjyxpuxgnmowndhqb.supabase.co",KEY="sb_publishable_u9TGFHu8-OG1UUL9TYAwFA_j9LgB8vZ";
const AUTH="voyage-friends-auth-1",STATE="voyage-friends-state-1";
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))||fallback}catch{return fallback}};
let auth=read(AUTH,null),state=read(STATE,{}),running=false,status="尚未連線",lastLink="",lastLinkTrip="",lastDiscovery=0;
 const CONFLICTS="voyage-friends-active-conflicts-1";
 let activeConflicts=read(CONFLICTS,{});if(!activeConflicts||typeof activeConflicts!=="object"||Array.isArray(activeConflicts))activeConflicts={};
 function conflictFor(t){return !!(t?.cloudId&&activeConflicts[t.cloudId]===true)}
 function anyConflict(){return trips.some(conflictFor)}
 function markConflict(t,on){const next={...activeConflicts};if(on){next[t.cloudId]=true;activeConflicts=next}else delete next[t.cloudId];localStorage.setItem(CONFLICTS,JSON.stringify(next));activeConflicts=next}
 function conflictArchiveKeys(t){const prefix="voyage-friends-conflict-archive-"+t.cloudId+"-";return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k&&k.startsWith(prefix)).sort()}
 function exportConflictArchives(t){try{const keys=conflictArchiveKeys(t);if(!keys.length){toast("此旅行尚無衝突備份");return}const records=keys.map(k=>JSON.parse(localStorage.getItem(k)));const blob=new Blob([JSON.stringify({schema:1,kind:"voyage-conflict-archives",records},null,2)],{type:"application/json"}),href=URL.createObjectURL(blob),a=E("a",{href,download:"voyage-conflict-backup-"+new Date().toISOString().slice(0,10)+".json"});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),3000)}catch(e){toast("未能匯出備份："+e.message)}}
 function archiveBeforeCloud(t,row){const record={schema:1,savedAt:new Date().toISOString(),tripId:t.cloudId,local:payload(t),baseline:state[t.cloudId],remoteVersion:Number(row.version),deletions:getDeleteIntents(t)};const key="voyage-friends-conflict-archive-"+t.cloudId+"-"+Date.now()+"-"+Math.random().toString(36).slice(2);const serialized=JSON.stringify(record);localStorage.setItem(key,serialized);if(localStorage.getItem(key)!==serialized)throw Error("本機衝突備份驗證失敗，未載入雲端");return key}

const keep=()=>localStorage.setItem(STATE,JSON.stringify(state));
const copy=o=>JSON.parse(JSON.stringify(o));
const ordered=o=>Array.isArray(o)?o.map(ordered):o&&typeof o==="object"?Object.fromEntries(Object.keys(o).sort().map(k=>[k,ordered(o[k])])):o;
const eq=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
let tripProfiles={};
const baseMember=()=>auth?.voyageIdentity?.nickname||auth?.user?.user_metadata?.nickname||auth?.nickname||"";
const member=()=>tripProfiles[current()?.cloudId]||baseMember();
const identityId=()=>auth?.voyageIdentity?.id||auth?.user?.id||"";
const validName=s=>typeof s==="string"&&s.trim().length>0&&s.trim().length<=30;
function normalizeOwner(t,name){if(!name||name==="我"||!Array.isArray(t.people))return t;const rename=v=>v==="我"?name:v;t.people=[...new Set(t.people.map(rename))];for(const x of t.expenses||[]){if(x.paidBy==="我")x.paidBy=name;if(Array.isArray(x.sharedWith))x.sharedWith=[...new Set(x.sharedWith.map(rename))]}for(const x of t.packing||[]){if(x.owner==="我")x.owner=name;if(x.checkedBy&&Object.prototype.hasOwnProperty.call(x.checkedBy,"我")){x.checkedBy[name]=!!(x.checkedBy[name]||x.checkedBy["我"]);delete x.checkedBy["我"]}}for(const x of t.wishlist||[])if(x.boughtBy==="我")x.boughtBy=name;return t}
function payload(t){const x=normalizeOwner(copy(t),t.friendsOwnerNickname);if(t.friendsOriginalId)x.id=t.friendsOriginalId;delete x.friendsOriginalId;delete x.cloudId;delete x.cloudVersion;delete x.cloudSnapshot;delete x.packingCollapsed;return x}
// Explicit deletion intents are kept independently of the sync baseline and survive a reload.
const deleteKey=t=>"voyage-friends-deletions-1-"+t.cloudId;
const deleteItems=(p,k)=>k==="days"?(Array.isArray(p?.days)?p.days.flat().filter(Boolean):[]):(Array.isArray(p?.[k])?p[k]:[]);
const deleteFind=(p,k,id)=>deleteItems(p,k).find(x=>x?.id===id);
const getDeleteIntents=t=>{const x=read(deleteKey(t),[]);return Array.isArray(x)?x:[]};
function setDeleteIntents(t,entries){if(entries.length)localStorage.setItem(deleteKey(t),JSON.stringify(entries));else localStorage.removeItem(deleteKey(t))}
function recordDeleteIntents(t,entries){
 if(!t?.cloudId)return true;
 try{
  if(!state[t.cloudId]||!Array.isArray(entries)||!entries.length)throw Error("尚未取得共編版本");
  const p=payload(t),base=state[t.cloudId].base,allowed=["ideaPlaces","expenses","packing","foodWishlist","wishlist","documents","settlementPayments","journal","days"];
  const result=getDeleteIntents(t).filter(x=>!deleteFind(p,x.collection,x.id));
  for(const entry of entries){
   const k=entry.collection,id=entry.item?.id;
   if(!allowed.includes(k)||typeof id!=="string"||!id||!deleteFind(p,k,id))throw Error("項目缺少可安全刪除的識別碼");
   const item=deleteFind(base,k,id)||deleteFind(p,k,id);
   if(!item)throw Error("找不到原始項目");
   if(!result.some(x=>x.collection===k&&x.id===id))result.push({collection:k,id,item:copy(item)});
  }
  if(result.length>500)throw Error("請分批刪除，單次最多500筆");
  setDeleteIntents(t,result);return true;
 }catch(e){toast("暫不刪除："+e.message+"；原資料保留。");return false}
}
function pruneDeleteIntents(t){const entries=getDeleteIntents(t);if(!entries.length)return;const p=payload(t),next=entries.filter(x=>!deleteFind(p,x.collection,x.id));if(next.length!==entries.length)setDeleteIntents(t,next)}
function pendingConfirmedDeletes(t,remote,local,result){return getDeleteIntents(t).filter(x=>deleteFind(remote,x.collection,x.id)&&!deleteFind(local,x.collection,x.id)&&!deleteFind(result,x.collection,x.id))}
function clearCompletedDeletes(t,remote){const entries=getDeleteIntents(t);if(!entries.length)return;const p=payload(t),next=entries.filter(x=>deleteFind(remote,x.collection,x.id)||deleteFind(p,x.collection,x.id));if(next.length!==entries.length)setDeleteIntents(t,next)}
window.VoyageDeleteIntent={record:recordDeleteIntents};
function persistAuth(data){if(!data?.access_token||!data?.refresh_token||!data?.user?.id)throw Error("無法建立暱稱登入");auth={...data,voyageIdentity:auth?.user?.id===data.user.id?auth.voyageIdentity:undefined,nickname:data.user.user_metadata?.nickname||auth?.nickname,expires_at:data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600)};localStorage.setItem(AUTH,JSON.stringify(auth));return auth}
async function request(path,body,token,method="POST"){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(URL_BASE+path,{method,headers:{apikey:KEY,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(path.includes("/rest/v1/")&&method==="POST"&&!path.includes("/rpc/")?{Prefer:"return=representation"}:{})},...(method==="GET"?{}:{body:JSON.stringify(body)}),signal:controller.signal,cache:"no-store"});const txt=await r.text();let data;try{data=txt?JSON.parse(txt):null}catch{data=txt}if(!r.ok)throw Error(data?.message||data?.msg||data?.error_description||data?.error||"HTTP "+r.status);return data}finally{clearTimeout(timeout)}}
async function token(){if(!auth)throw Error("請先輸入暱稱");if(auth.expires_at>Date.now()/1000+90)return auth.access_token;return persistAuth(await request("/auth/v1/token?grant_type=refresh_token",{refresh_token:auth.refresh_token})).access_token}
async function login(nickname){if(auth)return token();if(!validName(nickname))throw Error("請輸入 1～30 字的暱稱");return persistAuth(await request("/auth/v1/signup",{data:{nickname:nickname.trim()}})).access_token}
async function rpc(name,args){return request("/rest/v1/rpc/"+name,args,await token())}
// Candidate only: do not expose the adapter unless storage and backup release gates pass.
// Reuses the current token refresh and never exposes a service-role key.
const wishBucket="voyage-wishlist-private";
function wishPhotoPath(t,id){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t?.cloudId||"")||!/^[a-zA-Z0-9_-]{1,100}$/.test(id||""))throw Error("照片識別碼無效");return encodeURIComponent(t.cloudId)+"/"+encodeURIComponent(id)+".jpg"}
async function wishPhotoRequest(t,id,blob){const path=wishPhotoPath(t,id),session=await token();const headers={apikey:KEY,Authorization:"Bearer "+session};if(blob){if(!(blob instanceof Blob)||blob.type!=="image/jpeg"||!blob.size||blob.size>512000)throw Error("照片格式或大小不符");headers["Content-Type"]="image/jpeg";headers["x-upsert"]="false"}const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const response=await fetch(blob?URL_BASE+"/storage/v1/object/"+wishBucket+"/"+path:URL_BASE+"/functions/v1/voyage-wishlist-photo",{method:"POST",headers:{...headers,...(!blob?{"Content-Type":"application/json"}:{"Cache-Control":"no-store"})},body:blob||JSON.stringify({action:"read",tripId:t.cloudId,photoId:id}),cache:"no-store",signal:controller.signal});if(!response.ok)throw Error("照片雲端操作失敗（"+response.status+"）");if(blob)return;const result=await response.blob();if(result.type!=="image/jpeg"||!result.size||result.size>512000)throw Error("雲端照片驗證失敗");return result}finally{clearTimeout(timer)}}
async function wishPhotoDigest(blob){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("")}
async function wishConfirmBackup(t,id,sha256){const session=await token(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
try{const response=await fetch(URL_BASE+"/functions/v1/voyage-wishlist-photo",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+session,"Content-Type":"application/json"},body:JSON.stringify({tripId:t.cloudId,photoId:id,sha256}),cache:"no-store",signal:controller.signal});if(!response.ok)throw Error("照片獨立備份未確認，原資料保留，可重試");const ack=await response.json();if(ack.state!=="verified"||ack.sha256!==sha256)throw Error("照片備份驗證不符，未儲存圖片參照")}finally{clearTimeout(timer)}}
async function wishVerifiedPut(t,id,blob){const sha256=await wishPhotoDigest(blob);try{await wishPhotoRequest(t,id,blob)}catch(original){let existing;try{existing=await wishPhotoRequest(t,id)}catch{throw original}if(await wishPhotoDigest(existing)!==sha256)throw Error("照片識別碼衝突，原檔案保留")}
await wishConfirmBackup(t,id,sha256);verifiedPhotoRefs.add(wishRefKey(t,id))}
const wishlistPhotoCandidate={get:(t,id)=>wishPhotoRequest(t,id),put:wishVerifiedPut};
const verifiedPhotoRefs=new Set();
const wishRefs=p=>[...new Set((p?.wishlist||[]).flatMap(x=>Array.isArray(x.photoIds)?x.photoIds:[]))];
const wishRefKey=(t,id)=>wishPhotoPath(t,id);
const wishWithoutPhotos=p=>({...p,wishlist:(p.wishlist||[]).map(x=>{const row={...x};delete row.photoIds;return row})});
async function wishPrepareRefs(t,result,remote,{localMigration=false}={}){
 const old=new Set(wishRefs(remote)),added=wishRefs(result).filter(id=>!old.has(id));
 if(!added.length)return;
 if(window.VOYAGE_WISHLIST_PHOTOS_READY!==true)throw Error("圖片同步尚未啟用；本機照片保留");
 for(const id of added){
  const ref=wishRefKey(t,id);if(verifiedPhotoRefs.has(ref))continue;
  // Only explicit share creation/retry is allowed to upload local-only files.
  // Ordinary sync may verify an existing primary image, never blindly re-upload.
  if(localMigration){const local=await window.VoyageWishlistLocalPhotos?.read(t,id);if(!local)throw Error("尚有本機照片無法讀取，原旅行保留");await wishVerifiedPut(t,id,local);try{await window.VoyageWishlistLocalPhotos?.cache(t,id,local)}catch{}}
  else{let blob;try{blob=await wishPhotoRequest(t,id)}catch{throw Error("尚有照片未完成共編，請在朋友共編重試建立邀請；本機資料保留")}await wishConfirmBackup(t,id,await wishPhotoDigest(blob))}
  verifiedPhotoRefs.add(ref);
 }
}

// Explicit release-only switch, kept OFF until live backend and cross-device tests are complete.
if(window.VOYAGE_WISHLIST_PHOTOS_READY===true)window.VoyageWishlistPhotoStore=Object.freeze(wishlistPhotoCandidate);
async function resolveIdentity(){const v=await rpc("voyage_identity",{});if(!v?.id||!validName(v.nickname))throw Error("無法確認原旅行身分");if(auth.voyageIdentity?.id&&auth.voyageIdentity.id!==v.id)throw Error("此裝置的配對已取消，雲端同步停止；本機紀錄仍保留");auth.voyageIdentity=v;localStorage.setItem(AUTH,JSON.stringify(auth));return v}
async function getVersion(id){const rows=await request("/rest/v1/voyage_trips?id=eq."+encodeURIComponent(id)+"&select=id,version",null,await token(),"GET");if(!rows?.length)throw Error("無法讀取這趟旅行，請確認邀請有效");return Number(rows[0].version)}
async function getRow(id){const rows=await request("/rest/v1/voyage_trips?id=eq."+encodeURIComponent(id)+"&select=id,owner,version,payload",null,await token(),"GET");if(!rows?.length)throw Error("無法讀取這趟旅行，請確認邀請有效");return rows[0]}
function commitBaseline(id,next){const prior=state[id];state[id]=next;try{keep()}catch(e){if(prior)state[id]=prior;else delete state[id];throw e}}
function bind(t,row){t.cloudId=row.id;t.cloudVersion=Number(row.version);t.friendsOriginalId=row.payload.id;save();commitBaseline(row.id,{...state[row.id],base:copy(row.payload),version:Number(row.version)})}
function redraw(){try{render();U.renderMore();document.dispatchEvent(new Event("voyage-trip-changed"))}catch(e){console.warn("VOYAGE refresh",e)}}
function replace(t,row,p= row.payload){const localId=t.id,collapsed=t.packingCollapsed;Object.keys(t).forEach(k=>delete t[k]);Object.assign(t,copy(p),{id:localId,packingCollapsed:collapsed,cloudId:row.id,cloudVersion:Number(row.version),friendsOriginalId:row.payload.id});if(t===current())day=Math.max(0,Math.min(day,t.days.length-1));bind(t,row);if(t===current())redraw()}
function merge(base,local,remote,path=""){if(eq(local,remote))return local;if(eq(base,local))return remote;if(eq(base,remote))return local;
 if((Array.isArray(base)||base===undefined)&&Array.isArray(local)&&Array.isArray(remote)){base=base||[];
  const identified=a=>a.every(x=>x&&typeof x==="object"&&typeof x.id==="string")&&new Set(a.map(x=>x.id)).size===a.length;
  if(identified(base)&&identified(local)&&identified(remote)){const ids=[...new Set([...local,...remote,...base].map(x=>x.id))];return ids.map(id=>merge(base.find(x=>x.id===id),local.find(x=>x.id===id),remote.find(x=>x.id===id),path+"/"+id)).filter(x=>x!==undefined)}
  if(base.length===local.length&&base.length===remote.length&&base.every(Array.isArray)&&local.every(Array.isArray)&&remote.every(Array.isArray))return base.map((x,i)=>merge(x,local[i],remote[i],path+"/"+i));
  if(path==="/people")return [...new Set([...local,...remote])].filter(x=>!base.includes(x)||(local.includes(x)&&remote.includes(x)));
 }
 const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 if((obj(base)||base===undefined)&&obj(local)&&obj(remote)){base=base||{};const result=Object.create(null);for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){const v=merge(base[k],local[k],remote[k],path+"/"+k);if(v!==undefined)result[k]=v}return result}
 throw Error("同一欄位被同時修改："+(path||"旅行"));
}
function personName(t){return tripProfiles[t.cloudId]||state[t.cloudId]?.name||baseMember()}
function withName(t){const name=personName(t);if(name&&!t.people.includes(name))t.people.push(name)}
function uiStatus(s){status=s;const el=document.getElementById("voyageFriendsStatus");if(el)el.textContent=s}
function editingNow(){return !!document.querySelector("dialog[open]:not(.voyage-country-tasks)")||(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||"")&&!["checkbox","radio"].includes(document.activeElement?.type))}
async function syncOne(t){if(!t?.cloudId||!state[t.cloudId]||conflictFor(t))return;try{
 pruneDeleteIntents(t);const st=state[t.cloudId];
 // Idle clients read only a version number; dirty clients still use the original full merge + CAS path.
 if(t.friendsOwnerNickname&&!t.people?.includes("我")&&Number.isSafeInteger(st.version)&&eq(st.base,payload(t))){
  const remoteVersion=await getVersion(t.cloudId);
  if(editingNow()||document.hidden)return;
  if(state[t.cloudId]===st&&remoteVersion===st.version&&eq(st.base,payload(t))){clearCompletedDeletes(t,st.base);uiStatus("已同步");return}
 }
 const row=await getRow(t.cloudId);if(editingNow())return;const canonical=row.payload.friendsOwnerNickname||(row.owner===identityId()?member():null);if(canonical&&(!t.friendsOwnerNickname||t.people?.includes("我"))){t.friendsOwnerNickname=canonical;normalizeOwner(t,canonical);save()}const local=payload(t);const changed=!eq(st.base,local);
 if(!changed){if(Number(row.version)!==st.version)replace(t,row);clearCompletedDeletes(t,row.payload);uiStatus("已同步");return}
 let result=local;
 if(Number(row.version)!==st.version){try{result=merge(st.base,local,row.payload)}catch(e){markConflict(t,true);uiStatus(e.message+"。本機修改已保留，請到朋友共編處理。");toast(status);return}}
 await wishPrepareRefs(t,result,row.payload);
 const confirmed=pendingConfirmedDeletes(t,row.payload,local,result);
 const args={p_trip_id:row.id,p_expected_version:Number(row.version),p_payload:result};
 const version=confirmed.length?await rpc("voyage_save_confirmed_deletions",{...args,p_deletions:confirmed}):await rpc("voyage_save",args);
 clearCompletedDeletes(t,result);
 const updated={...row,version,payload:result};
 if(eq(payload(t),local)&&!editingNow()){if(!eq(local,result))replace(t,updated,result);else bind(t,updated)}else{
  // Do not mark the merged cloud snapshot as the local base until the local object has received it.
  // Keep the last uploaded local snapshot and previous server version so the next pass rebases both sides.
  t.cloudVersion=Number(version);save();commitBaseline(t.cloudId,{...st,base:copy(local),version:Number(row.version)});uiStatus("已保存雲端，本機後續修改待合併");return
 }
 uiStatus("已同步");
 }catch(e){if(/DELETE_GUARD_ACTIVE|DELETE_INTENT|UNCONFIRMED_DELETE/.test(String(e.message))){uiStatus("刪除未獲安全確認；本機修改保留，請勿清除網站資料。")}else uiStatus("同步暫停："+e.message+"；本機資料保留，將自動重試。")}}
// Only replace the built-in demo selection after an authenticated discovery.
// Never auto-select a different real trip or guess among multiple real trips.
function recoveredTripIndex(list,selected,profiles,baselines,rememberedId,isDemo){
 const shown=list[selected];
 if(!isDemo(shown))return -1;
 const matches=list.map((t,i)=>({t,i})).filter(({t})=>t.cloudId&&t.archived!==true&&t.archived!=="true"&&Object.prototype.hasOwnProperty.call(profiles||{},t.cloudId)&&baselines[t.cloudId]);
 const remembered=matches.filter(({t})=>rememberedId&&rememberedId!=="seoul-2026"&&[t.id,t.friendsOriginalId,t.cloudId].some(x=>x!=null&&String(x)===rememberedId));
 if(remembered.length===1)return remembered[0].i;
 return (!rememberedId||rememberedId==="seoul-2026")&&matches.length===1?matches[0].i:-1;
}
function recoverDemoSelection(){
 if(localStorage.getItem("voyage-first-run-choice")==="demo")return false;
 const isDemo=window.VoyageIsDemoTrip;if(typeof isDemo!=="function")return false;
 const next=recoveredTripIndex(trips,active,tripProfiles,state,localStorage.getItem("voyage-v02-active-id"),isDemo);
 if(next<0)return false;
 active=next;day=0;localStorage.setItem("voyage-v02-active-id",String(trips[next].id));
 save();redraw();return true;
}
async function discover(){tripProfiles=await rpc("voyage_trip_password_profiles",{});const rows=await request("/rest/v1/voyage_trips?select=id,version&order=updated_at.desc",null,await token(),"GET");let added=0;for(const summary of rows){if(trips.some(t=>t.cloudId===summary.id))continue;const row=await getRow(summary.id);if(trips.some(t=>t.cloudId===row.id))continue;const p=row.payload;if(!p||!Array.isArray(p.days)||!p.days.length)continue;const t=copy(p);if(trips.some(x=>x.id===t.id))t.id=D.uid();trips.push(t);bind(t,row);added++}if(localStorage.getItem("voyage-restore-pending")==="1"){const preferred=localStorage.getItem("voyage-restore-trip");const restored=trips.find(t=>t.cloudId&&state[t.cloudId]&&(!preferred||t.cloudId===preferred));if(restored){localStorage.removeItem("voyage-restore-trip");active=trips.indexOf(restored);day=0;localStorage.setItem("voyage-v02-active-id",String(restored.id));localStorage.removeItem("voyage-restore-pending");localStorage.setItem("voyage-first-run-choice","restored");save();redraw();try{setTab("trips")}catch{}}}const recovered=recoverDemoSelection();if(added&&!recovered){save();redraw()}lastDiscovery=Date.now();return added}
function syncHealth(){let pending=0,missing=0;for(const t of trips){if(!t.cloudId)continue;if(!state[t.cloudId]){missing++;continue}if(!eq(state[t.cloudId].base,payload(t)))pending++}return {pending,missing,conflict:anyConflict(),running,connected:navigator.onLine!==false,status}}
window.VoyageSyncHealth={snapshot:syncHealth,retry:()=>sync(true)};
async function sync(force=false){if(!auth||running||uiBusy||document.hidden)return;if(navigator.onLine===false){uiStatus("目前離線；已儲存的本機修改待恢復連線後同步。");return}if(!force&&editingNow())return;running=true;try{if(force||Date.now()-lastDiscovery>30000){await resolveIdentity();await discover();}for(const t of [...trips])if(t.cloudId&&state[t.cloudId])await syncOne(t);await pollActivity()}catch(e){uiStatus("雲端讀取暫停："+e.message+"；本機資料保留。")}finally{running=false}}

async function createShare(name,password=""){const t=current();if(!t.cloudId&&!confirm("分享「"+t.name+"」整趟旅行內容（包含行程、清單、費用、訂房與備註）給收到邀請連結的朋友？"))return;
 if(!t.cloudId&&(!validPassword(password)))throw Error("新共編旅行請先設定至少 8 字元的旅行密碼");await login(name);await resolveIdentity();
 if(t.cloudId&&!state[t.cloudId])throw Error("此旅行使用舊共編設定，請先備份，不會覆蓋舊資料");
 if(!t.cloudId){t.friendsOwnerNickname=member();normalizeOwner(t,member());withName(t);const initial=payload(t);if(wishRefs(initial).length&&window.VOYAGE_WISHLIST_PHOTOS_READY!==true)throw Error("本機照片尚不能同步，未建立雲端旅行");const rows=await request("/rest/v1/voyage_trips",{owner:identityId(),payload:wishRefs(initial).length?wishWithoutPhotos(initial):initial},await token());const row=rows[0];bind(t,row);state[row.id].name=member();keep()}
 await wishPrepareRefs(t,payload(t),state[t.cloudId].base,{localMigration:true});
 let config=await rpc("voyage_trip_password_status",{p_trip_id:t.cloudId});if(!config.configured){if(!config.owner)throw Error("請旅行建立者先設定旅行密碼");if(!validPassword(password))throw Error("請先設定旅行密碼");await rpc("voyage_trip_password_set",{p_trip_id:t.cloudId,p_password:password});passwordStatus[t.cloudId]={owner:true,configured:true};}const invitation=await rpc("voyage_create_invite",{p_trip_id:t.cloudId,p_role:"editor"});
 if(!/^[0-9a-f]{64}$/.test(invitation))throw Error("邀請連結未建立，請重試");
 const link=new URL(location.origin+"/voyage-travel-app/");link.hash="invite="+encodeURIComponent(invitation);lastLink=link.toString();lastLinkTrip=t.cloudId;
 uiStatus("邀請連結已建立，7 天內可供多位朋友加入");toast("邀請連結已產生，請複製或分享");
}
let invite=new URLSearchParams(location.hash.slice(1)).get("invite")||sessionStorage.getItem("voyage-friends-invite")||"";
if(invite&&/^[a-f0-9]{64}$/.test(invite))sessionStorage.setItem("voyage-friends-invite",invite);else invite="";
let joinPending=null,joinPendingName="";
async function join(name,password=""){
 const n=String(name||"").trim();
 if(!auth&&(!validName(n)||n==="我"||n==="裝置恢復"))throw Error("請自行設定 1～30 字的暱稱");
 if(password&&!validPassword(password))throw Error("請輸入至少 8 字元的旅行密碼");
 let tok;if(auth){tok=await token();await resolveIdentity()}else{
 if(!joinPending||joinPendingName!==n||!joinPending.access_token||(joinPending.expires_at&&joinPending.expires_at<Date.now()/1000+90)){joinPending=await request("/auth/v1/signup",{data:{nickname:n}});joinPendingName=n}
 tok=joinPending.access_token;
 }
 let id;if(password){const v=await request("/rest/v1/rpc/voyage_accept_password_invite",{p_token:invite,p_password:password},tok);if(v.error)throw Error(passwordError(v.error));id=v.tripId;}else{id=await request("/rest/v1/rpc/voyage_accept_invite",{p_token:invite},tok)}
 if(!auth){persistAuth(joinPending);joinPending=null;joinPendingName="";await resolveIdentity()}
 const row=await getRow(id);
 let t=trips.find(x=>x.cloudId===id);
 if(!t){t=copy(row.payload);if(trips.some(x=>x.id===t.id))t.id=D.uid();t.friendsOriginalId=row.payload.id;trips.push(t);bind(t,row)}else if(!state[id]){localStorage.setItem("voyage-friends-rejoin-backup-"+id,JSON.stringify(t));replace(t,row)}
 tripProfiles=await rpc("voyage_trip_password_profiles",{});const actual=tripProfiles[id]||baseMember();state[id].name=actual;keep();active=trips.indexOf(t);day=0;localStorage.setItem("voyage-v02-active-id",String(t.id));withName(t);save();invite="";sessionStorage.removeItem("voyage-friends-invite");history.replaceState(null,"",location.pathname+location.search);redraw();uiStatus("已加入旅行，正在同步");toast("已加入旅行："+actual);try{setTab("trips")}catch{}}

let activityHistory=[],activityHistoryMore=true,activityHistoryBusy=false,activityHistoryError="";
let activityLastFull=0,activityUnreadCount=null,activityUnreadBasis=0;
let releaseInfo=null,activityRows=[],activityReady=false,activitySeen=0,activityUser="",activityPanel=null,activityBell=null,activityToast=null,activityTimer=null;
// Only notification metadata is written. Keep the old read key for backwards compatibility.
const activityWatermarks=new Map();
function activityReadKey(uid=identityId()){return "voyage-activity-read-"+uid}
function activitySeenKey(uid=identityId()){return "voyage-activity-seen-"+uid}
function activityCursor(v){const n=Number(v);return Number.isSafeInteger(n)&&n>=0?n:0}
function activityStored(key){let disk=0;try{disk=activityCursor(localStorage.getItem(key))}catch{}return Math.max(disk,activityWatermarks.get(key)||0)}
function activityAdvance(key,id){const n=Math.max(activityStored(key),activityCursor(id));activityWatermarks.set(key,n);try{localStorage.setItem(key,String(n))}catch{console.warn("VOYAGE notification cursor storage unavailable")}return n}
function activityRead(){const uid=auth?.voyageIdentity?.id;if(!uid)return 0;return activityStored(activityReadKey(uid))}
function activityRestore(uid){
 // Migrate the legacy auth-user key only for the current verified identity.
 const legacy=auth?.user?.id;
 if(legacy&&legacy!==uid){activityAdvance(activityReadKey(uid),activityStored(activityReadKey(legacy)));activityAdvance(activitySeenKey(uid),activityStored(activitySeenKey(legacy)))}
 return activityAdvance(activitySeenKey(uid),activityRead());
}
const activityEndpoint=window.VoyageLocation?.activity;
async function activityCloud(uid,claim=0){
 if(!activityEndpoint)return null;
 try{
  const access=await token();
  const r=await fetch(activityEndpoint,{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},
   body:JSON.stringify({read:activityStored(activityReadKey(uid)),seen:activityStored(activitySeenKey(uid)),claim}),
   signal:AbortSignal.timeout(4500)});
  if(!r.ok)return null;
  const result=await r.json();
  if(uid!==activityUser||uid!==auth?.voyageIdentity?.id)return null;
  activityAdvance(activityReadKey(uid),result.read);
  activitySeen=activityAdvance(activitySeenKey(uid),result.seen);
  if(activityToast&&activityRows.every(x=>activityCursor(x.id)<=activityRead()))activityToast.hidden=true;
  renderActivity();
  return result;
 }catch{return null}
}
async function refreshActivityUnread(uid,access){
 const after=activityRead();
 activityUnreadCount=null;
 activityUnreadBasis=after;
 if(activityRows.length!==60||activityRows.some(x=>activityCursor(x.id)<=after)||typeof fetch!=="function")return;
 try{
  const r=await fetch(URL_BASE+"/rest/v1/voyage_activity?select=id&actor_id=neq."+encodeURIComponent(uid)+"&id=gt."+after,
   {method:"HEAD",headers:{apikey:KEY,Authorization:"Bearer "+access,Prefer:"count=exact"},signal:AbortSignal.timeout(4500)});
  const total=Number(r.headers.get("content-range")?.split("/").at(-1));
  if(r.ok&&Number.isSafeInteger(total)&&total>=60&&uid===activityUser&&after===activityRead()){
   activityUnreadBasis=after;
   activityUnreadCount=total;
  }
 }catch{}
}
function activityNode(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n}
function activityUI(){
 if(activityBell)return;
 const css=activityNode("style");css.textContent=`
 #voyageActivityBell{position:fixed;top:calc(env(safe-area-inset-top,0px) + 9px);right:12px;z-index:1100;display:flex;align-items:center;gap:5px;min-height:40px;border:1px solid #dedbe8;border-radius:99px;background:#fff;color:#303851;padding:7px 11px;box-shadow:0 3px 12px #26334c22;font-size:14px;font-weight:800}
 #voyageActivityBell .va-count{background:#d84949;color:white;border-radius:99px;padding:0 6px;font-size:11px;line-height:20px}
 #voyageActivityPanel{position:fixed;top:calc(env(safe-area-inset-top,0px) + 58px);right:12px;z-index:1101;width:min(360px,calc(100vw - 24px));max-height:65vh;max-height:65dvh;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--card,#fff);color:var(--ink,#27334f);border:1px solid var(--line,#ddd);border-radius:18px;box-shadow:0 14px 45px #26334c38;padding:14px}
 #voyageActivityPanel[hidden],#voyageActivityToast[hidden]{display:none!important}
 #voyageActivityPanel .va-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:10px;position:sticky;top:-14px;z-index:2;padding:8px 0;background:var(--card,#fff);border-bottom:1px solid var(--line,#ddd)}
 #voyageActivityPanel .va-row{padding:11px 0;border-top:1px solid var(--line,#ddd);overflow-wrap:anywhere}
 #voyageActivityPanel .va-meta{color:var(--muted,#718096);font-size:12px;margin-top:3px}
 #voyageActivityToast{position:fixed;top:calc(env(safe-area-inset-top,0px) + 58px);left:50%;transform:translateX(-50%);z-index:1102;width:min(410px,calc(100vw - 28px));background:#263759;color:white;border:0;border-radius:15px;padding:13px 16px;text-align:left;box-shadow:0 7px 25px #26334c44;overflow-wrap:anywhere}
 `;document.head.append(css);
 activityBell=activityNode("button");activityBell.id="voyageActivityBell";activityBell.type="button";activityBell.setAttribute("aria-label","旅行通知");activityBell.setAttribute("aria-expanded","false");
 activityPanel=activityNode("section");activityPanel.id="voyageActivityPanel";activityPanel.hidden=true;
 activityToast=activityNode("button");activityToast.id="voyageActivityToast";activityToast.type="button";activityToast.hidden=true;activityToast.setAttribute("aria-live","polite");
 const toggle=()=>{activityPanel.hidden=!activityPanel.hidden;activityBell.setAttribute("aria-expanded",String(!activityPanel.hidden));if(!activityPanel.hidden){activityToast.hidden=true;markActivityRead()}renderActivity()};
 activityBell.addEventListener("click",toggle);activityToast.addEventListener("click",()=>{activityPanel.hidden=false;activityBell.setAttribute("aria-expanded","true");activityToast.hidden=true;markActivityRead();renderActivity()});document.body.append(activityBell,activityPanel,activityToast);
}
function markActivityRead(){
 const uid=auth?.voyageIdentity?.id;if(!uid||uid!==activityUser||!activityRows.length)return;
 const high=Math.max(...activityRows.map(x=>activityCursor(x.id)));
 activityAdvance(activityReadKey(uid),high);activitySeen=activityAdvance(activitySeenKey(uid),Math.max(activitySeen,high));
 void activityCloud(uid);
}
function activityCombined(latest,history){return [...new Map([...history,...latest].map(x=>[String(x.id),x])).values()].sort((a,b)=>Number(b.id)-Number(a.id))}
async function loadOlderActivity(){if(!auth||activityHistoryBusy||!activityHistoryMore)return;const uid=identityId(),rows=activityCombined(activityRows,activityHistory),oldest=rows[rows.length-1]?.id;if(!oldest)return;activityHistoryBusy=true;activityHistoryError="";renderActivity();try{const older=await request("/rest/v1/voyage_activity?select=id,actor_name,trip_name,kind,detail,created_at&actor_id=neq."+encodeURIComponent(uid)+"&id=lt."+encodeURIComponent(oldest)+"&order=id.desc&limit=60",null,await token(),"GET");if(uid!==identityId()||uid!==activityUser)return;activityHistory=activityCombined(activityHistory,older);activityHistoryMore=older.length===60;}catch(e){activityHistoryError="暫時無法載入更早通知，請再試一次。"}finally{activityHistoryBusy=false;renderActivity()}}
function renderActivity(){
 if(!activityBell)return;const after=activityRead(),visibleUnread=activityRows.filter(x=>Number(x.id)>after).length;
 const unread=activityUnreadBasis===after&&activityUnreadCount!==null?activityUnreadCount:visibleUnread;
 activityBell.replaceChildren(activityNode("span","","🔔 通知"));
 if(unread)activityBell.append(activityNode("span","va-count",visibleUnread===60&&activityUnreadCount===null?"60+":String(unread)));
 if(releaseInfo)activityBell.append(activityNode("span",""," · 更新"));
 if(activityPanel.hidden)return;
 const previousScroll=activityPanel.scrollTop;
 const head=activityNode("div","va-head"),close=activityNode("button","secondary","關閉");close.type="button";close.onclick=()=>{activityPanel.hidden=true;activityBell.setAttribute("aria-expanded","false")};head.append(activityNode("strong","","旅行更新通知"),close);activityPanel.replaceChildren(head);if(activityRows.length&&!unread)activityPanel.append(activityNode("p","va-meta","目前沒有未讀通知 · 以下為歷史紀錄"));
 if(releaseInfo){const release=activityNode("div","va-row");release.append(activityNode("strong","","VOYAGE 網站功能更新"),activityNode("div","va-meta",releaseInfo.summary||"有新的網站功能版本。"),activityNode("div","va-meta","旅行資料會保留。請完成目前編輯後再更新。"));const update=activityNode("button","secondary","更新網站");update.onclick=applyRelease;release.append(update);activityPanel.append(release)}if(!activityRows.length&&!releaseInfo)activityPanel.append(activityNode("p","va-meta","目前沒有新通知"));
 for(const x of activityCombined(activityRows,activityHistory)){const item=activityNode("div","va-row");item.append(activityNode("strong","",x.actor_name+" "+x.detail),activityNode("div","va-meta",x.trip_name+" · "+new Date(x.created_at).toLocaleString("zh-TW")));activityPanel.append(item)}
 if(activityHistoryError)activityPanel.append(activityNode("p","va-meta",activityHistoryError));
 if(activityHistoryMore&&(activityRows.length===60||activityHistory.length)){const more=activityNode("button","secondary",activityHistoryBusy?"載入中…":"載入更早通知");more.type="button";more.disabled=activityHistoryBusy;more.onclick=loadOlderActivity;activityPanel.append(more)}else if(activityHistory.length)activityPanel.append(activityNode("p","va-meta","已載入所有可查看的通知"));
 activityPanel.scrollTop=previousScroll;
}
async function pollActivity(){
 if(!auth||document.hidden)return;
 try{
 const uid=auth?.voyageIdentity?.id;if(!uid)return;if(uid!==activityUser){activityUser=uid;activityReady=false;activitySeen=activityRestore(uid);activityRows=[];activityHistory=[];activityHistoryMore=true;activityHistoryBusy=false;activityHistoryError="";activityLastFull=0;activityUnreadCount=null;activityUnreadBasis=0}
 const full=!activityReady||Date.now()-activityLastFull>=60000;
 const cursor=activityRows.length?Math.max(...activityRows.map(x=>Number(x.id))):0;
 const filter=full?"&order=id.desc&limit=60":"&id=gt."+encodeURIComponent(cursor)+"&order=id.asc&limit=60";
 const access=await token();
 await activityCloud(uid);
 const incoming=await request("/rest/v1/voyage_activity?select=id,actor_name,trip_name,kind,detail,created_at&actor_id=neq."+encodeURIComponent(uid)+filter,null,access,"GET");
 if(uid!==auth?.voyageIdentity?.id||uid!==activityUser)return;
 if(full)activityLastFull=Date.now();
 if(!full&&!incoming.length)return;
 const rows=full?incoming:activityCombined(incoming,activityRows).slice(0,60);
 activityUI();activitySeen=Math.max(activitySeen,activityStored(activitySeenKey(uid)),activityRead());const fresh=rows.filter(x=>activityCursor(x.id)>activitySeen);if(activityHistory.length||!activityHistoryMore)activityHistory=activityCombined(activityRows,activityHistory);activityRows=rows;
 if(fresh.length){
  const high=Math.max(...fresh.map(x=>activityCursor(x.id)));
  const publication=await activityCloud(uid,high);
  if(uid!==activityUser||uid!==auth?.voyageIdentity?.id)return;
  const show=publication?publication.claimed&&high>activityRead():high>activitySeen;
  activitySeen=activityAdvance(activitySeenKey(uid),high);
  if(show&&activityPanel.hidden){
   activityToast.textContent=fresh[0].actor_name+" "+fresh[0].detail+(fresh.length>1?" · 另有 "+(fresh.length-1)+" 則更新":"");
   activityToast.hidden=false;clearTimeout(activityTimer);activityTimer=setTimeout(()=>{activityToast.hidden=true},6500);
  }
 }
 activityReady=true;if(!activityPanel.hidden)markActivityRead();
 await refreshActivityUnread(uid,access);
 renderActivity();
 }catch(e){console.warn("VOYAGE activity",e.message)}
}

window.addEventListener("storage",event=>{
 const uid=auth?.voyageIdentity?.id;if(!uid||uid!==activityUser)return;
 if(event.key!==activityReadKey(uid)&&event.key!==activitySeenKey(uid))return;
 activitySeen=Math.max(activitySeen,activityStored(activitySeenKey(uid)),activityRead());
 if(activityToast&&activityRows.length&&activityRows.every(x=>activityCursor(x.id)<=activityRead()))activityToast.hidden=true;
 renderActivity();
});

let pairCode="",pairUntil=0,pairPending=null;
const passwordStatus={};let recoveryPending=null;
const validPassword=p=>typeof p==="string"&&p.length>=8&&new TextEncoder().encode(p).length<=72;
const passwordError=e=>({INVALID_TRIP_OR_PASSWORD:"旅行連結或密碼錯誤",RATE_LIMIT:"錯誤次數過多，請 15 分鐘後再試",INVALID_INVITE:"邀請連結已失效",NICKNAME_EXISTS_USE_RESTORE:"此暱稱已存在（不分英文大小寫），若是本人請使用上方原暱稱及旅行密碼恢復原旅行；若不是本人，請選另一個暱稱",NICKNAME_REQUIRED:"請使用自己的暱稱",INVALID_NICKNAME_OR_PASSWORD:"暱稱或旅行密碼錯誤",USE_TRIP_LINK:"同名旅行較多，請使用原旅行登入連結",TRIP_PASSWORD_REQUIRED:"請輸入旅行密碼",VERIFY_PASSWORD_FIRST:"請重新驗證旅行密碼",OWNER_REQUIRED:"只有原建立者可以設定旅行密碼"}[e]||e);
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tripCode=v=>{const raw=String(v||"").trim();try{const url=new URL(raw);if(url.origin!==location.origin||!url.pathname.startsWith("/voyage-travel-app/"))return "";return String(new URLSearchParams(url.hash.slice(1)).get("restore")||"").toLowerCase()}catch{return raw.replace(/^VOYAGE-/i,"").toLowerCase()}};
const recoveryLink=id=>{const u=new URL(location.origin+"/voyage-travel-app/");u.hash="restore="+encodeURIComponent(id);return u.toString()};
let restoreLinkId=tripCode(location.href);if(!UUID_RE.test(restoreLinkId))restoreLinkId="";
function copyLink(value,label,box){return button(label,async()=>{try{await navigator.clipboard.writeText(value);toast("連結已複製")}catch{let field=box.querySelector("[data-copy-fallback]");if(!field){field=E("input",{readonly:"readonly","data-copy-fallback":"1",type:"text"});box.append(field)}field.value=value;field.select();toast("請長按複製連結")}},"secondary")}
function recoveryForm(box,{first=false,linkedId=""}={}){
 const nick=E("input",{id:first?"voyageRestoreNickname":"voyageRestoreNicknameSettings",type:"text",maxlength:"30",placeholder:"輸入原有暱稱",autocomplete:"username",value:auth&&baseMember()!=="裝置恢復"?member():""});
 const password=E("input",{id:first?"voyageRestorePassword":"voyageRestorePasswordSettings",type:"password",placeholder:"旅行密碼",autocomplete:"current-password"});
 const names=E("select",{"aria-label":"選擇原有暱稱",id:first?"voyageRestoreName":"voyageRestoreNameSettings"});
 const travel=E("select",{"aria-label":"選擇旅行",id:first?"voyageRestoreTravel":"voyageRestoreTravelSettings"});
 const msg=E("p",{class:"v1-sub",text:linkedId?"輸入旅行密碼後選擇原有暱稱。":"輸入你原本的暱稱與旅行密碼，不需要另外貼網址。"});
 let choices=[],pendingToken="";
 names.hidden=travel.hidden=true;if(linkedId)nick.hidden=true;
 function clear(){choices=[];names.hidden=travel.hidden=enter.hidden=true;verify.hidden=false}
 const verify=button("驗證旅行密碼",async()=>{if(uiBusy)return;uiBusy=true;verify.disabled=true;clear();try{
  const n=nick.value.trim();if(!linkedId&&!validName(n))throw Error("請輸入原本的暱稱");
  if(!validPassword(password.value))throw Error("旅行密碼至少 8 字元");
  if(auth)pendingToken=await token();else{if(!recoveryPending||!recoveryPending.access_token||recoveryPending.expires_at&&recoveryPending.expires_at<Date.now()/1000+90)recoveryPending=await request("/auth/v1/signup",{data:{nickname:"裝置恢復"}});pendingToken=recoveryPending.access_token}
  const v=linkedId?await request("/rest/v1/rpc/voyage_trip_password_check",{p_trip_id:linkedId,p_password:password.value},pendingToken):await request("/rest/v1/rpc/voyage_trip_nickname_check",{p_nickname:n,p_password:password.value},pendingToken);
  if(v.error)throw Error(passwordError(v.error));
  if(linkedId){if(!v.names?.length)throw Error("沒有可恢復的暱稱，請聯絡旅行建立者");choices=[{tripId:linkedId,name:"旅行",names:v.names}];}
  else{if(!v.matches?.length)throw Error("暱稱或旅行密碼錯誤");choices=v.matches.map(x=>({tripId:x.tripId,name:x.name,names:[x.nickname]}))}
  travel.replaceChildren(...choices.map(x=>E("option",{value:x.tripId,text:x.name})));travel.hidden=choices.length===1;
  setNames();password.value="";password.hidden=true;nick.hidden=true;verify.hidden=true;enter.hidden=false;
  msg.textContent=choices.length>1?"密碼正確，請選擇要恢復的旅行。":"密碼正確，請確認暱稱並進入旅行。";
 }catch(e){msg.textContent=passwordError(e.message)}finally{uiBusy=false;verify.disabled=false}},"primary");
 function setNames(){const x=choices.find(x=>x.tripId===travel.value)||choices[0];names.replaceChildren(...(x?.names||[]).map(n=>E("option",{value:n,text:n})));names.hidden=false}
 travel.addEventListener("change",setNames);
 const enter=button("進入旅行",async()=>{if(uiBusy||!choices.length)return;uiBusy=true;enter.disabled=true;try{
  const x=choices.find(x=>x.tripId===travel.value)||choices[0];if(!x.names.includes(names.value))throw Error("請選擇原有暱稱");
  const v=await request("/rest/v1/rpc/voyage_trip_password_restore",{p_trip_id:x.tripId,p_nickname:names.value},pendingToken);
  if(!auth){persistAuth(recoveryPending);recoveryPending=null;await resolveIdentity()}
  tripProfiles[v.tripId]=v.nickname;localStorage.setItem("voyage-restore-pending","1");localStorage.setItem("voyage-restore-trip",v.tripId);
  await discover();const t=trips.find(x=>x.cloudId===v.tripId);if(!t)throw Error("旅行尚未載入，請重新同步");
  state[t.cloudId].name=v.nickname;keep();active=trips.indexOf(t);day=0;localStorage.setItem("voyage-v02-active-id",String(t.id));save();redraw();
  localStorage.setItem("voyage-first-run-choice","restored");if(invite||restoreLinkId){invite="";restoreLinkId="";sessionStorage.removeItem("voyage-friends-invite");history.replaceState(null,"",location.pathname+location.search)}document.getElementById("voyageFirstRun")?.close();uiStatus("已恢復旅行："+v.nickname);try{setTab("trips")}catch{}
 }catch(e){msg.textContent=passwordError(e.message);clear();nick.hidden=!!linkedId;password.hidden=false}finally{uiBusy=false;enter.disabled=false;sync(true)}},"primary");enter.hidden=true;
 box.append(nick,password,verify,travel,names,enter,msg);
}
function passwordFields(box,t){
 if(!auth||!t.cloudId)return;
 const host=E("div",{id:"voyageTripPasswordSettings",class:"voyage-collab-stack"});box.append(host);
 const draw=c=>{
  host.replaceChildren(E("h4",{text:"旅行密碼"}),E("p",{class:"v1-sub",text:c.configured?"已設定 · 換裝置使用同一組密碼":"尚未設定 · 先設定再分享"}));
  const addSet=target=>{
   const pwd=E("input",{id:"voyageTripPassword",type:"password",autocomplete:"new-password",placeholder:"至少 8 字元"}),again=E("input",{id:"voyageTripPasswordConfirm",type:"password",autocomplete:"new-password",placeholder:"再次輸入密碼"});
   target.append(pwd,again,button(c.configured?"儲存新密碼":"儲存旅行密碼",()=>action(async()=>{if(!validPassword(pwd.value)||pwd.value!==again.value)throw Error("密碼至少 8 字元、最多 72 位元組，且兩次須相同");if(c.configured&&!confirm("修改後，使用旅行密碼恢復的裝置需重新驗證；原成員不受影響。"))return;await rpc("voyage_trip_password_set",{p_trip_id:t.cloudId,p_password:pwd.value});passwordStatus[t.cloudId]={owner:true,configured:true};pwd.value=again.value="";uiStatus("旅行密碼已儲存")}),"primary"));
  };
  if(c.owner&&!c.configured)addSet(host);
  if(c.configured){
   host.append(E("p",{class:"v1-sub",text:"換裝置時直接開啟 VOYAGE，輸入原有暱稱及旅行密碼即可。"}));const linkBackup=E("details",{class:"voyage-collab-stack"});linkBackup.append(E("summary",{text:"備用旅行登入連結"}),copyLink(recoveryLink(t.cloudId),"複製旅行登入連結",linkBackup));host.append(linkBackup);
   if(!tripProfiles[t.cloudId])host.append(button(lastLink&&lastLinkTrip===t.cloudId?"重新產生朋友邀請連結":"產生朋友邀請連結",()=>action(()=>createShare(baseMember())),"primary"));
   if(lastLink&&lastLinkTrip===t.cloudId){const linkBox=E("section",{class:"voyage-collab-stack voyage-invite-ready",role:"status"}),link=E("input",{id:"voyageFriendsLink",type:"text",readonly:"readonly",value:lastLink,"aria-label":"朋友邀請連結"});linkBox.append(E("strong",{text:"✓ 邀請連結已產生"}),E("p",{class:"v1-sub",text:"7 天內可供多位朋友加入；另外告知朋友旅行密碼，他們會自行取暱稱。"}),link,copyLink(lastLink,"複製朋友邀請連結",linkBox));
    if(typeof navigator.share==="function")linkBox.append(button("分享給朋友",async()=>{try{await navigator.share({title:"VOYAGE 旅行邀請",text:"加入我們的旅行，請向建立者取得旅行密碼。",url:link.value})}catch(e){if(e.name!=="AbortError"){link.select();toast("請複製連結後分享")}}},"primary"));
    host.append(linkBox);}

   if(c.owner){const change=E("details",{class:"voyage-collab-stack"});change.append(E("summary",{text:"修改旅行密碼"}));addSet(change);host.append(change)}
  }else if(!c.owner)host.append(E("p",{class:"v1-sub",text:"請原建立者先設定旅行密碼。"}));
 };
 if(passwordStatus[t.cloudId])draw(passwordStatus[t.cloudId]);
 else{host.textContent="正在確認旅行密碼設定…";rpc("voyage_trip_password_status",{p_trip_id:t.cloudId}).then(c=>{passwordStatus[t.cloudId]=c;if(host.isConnected)draw(c)}).catch(e=>{host.textContent="無法確認旅行密碼設定："+e.message})}
}
async function issuePair(){
 if(!auth)throw Error("請先在已加入旅行的瀏覽器操作");
 await resolveIdentity();
 pairCode=await rpc("voyage_pair_issue",{});pairUntil=Date.now()+600000;
 if(!/^[0-9a-f]{64}$/.test(pairCode))throw Error("配對碼未建立");
 uiStatus("配對碼已產生，10 分鐘內使用一次；只提供給自己的其他瀏覽器。");
}
async function restorePair(raw){
 if(auth)throw Error("此瀏覽器已有登入身分；為保護既有資料，不能直接覆蓋");
 const code=String(raw||"").trim().toLowerCase().replace(/\s/g,"");
 if(!/^[0-9a-f]{64}$/.test(code))throw Error("請貼上完整的 64 字元配對碼");
 if(!pairPending||pairPending.expires_at<Date.now()/1000+90)pairPending=await request("/auth/v1/signup",{data:{nickname:"裝置配對"}});
 if(!pairPending?.access_token||!pairPending?.refresh_token)throw Error("無法建立安全裝置連線");
 let v;try{v=await request("/rest/v1/rpc/voyage_pair_redeem",{p_code:code},pairPending.access_token)}catch(e){if(/INVALID|EXPIRED|USED/.test(e.message))throw Error("配對碼已失效或已使用，請從原瀏覽器重新產生");throw e}
 if(!v?.id||!validName(v.nickname))throw Error("配對身分確認失敗");
 persistAuth(pairPending);auth.voyageIdentity=v;localStorage.setItem(AUTH,JSON.stringify(auth));pairPending=null;localStorage.setItem("voyage-restore-pending","1");
 await discover();
 const restored=trips.find(t=>t.cloudId&&state[t.cloudId]);
 if(!restored)throw Error("身分已連結，但尚未取得雲端旅行；請按同步所有共編旅行");
 active=trips.indexOf(restored);day=0;localStorage.setItem("voyage-v02-active-id",String(restored.id));save();redraw();
 localStorage.setItem("voyage-first-run-choice","restored");if(invite||restoreLinkId){invite="";restoreLinkId="";sessionStorage.removeItem("voyage-friends-invite");history.replaceState(null,"",location.pathname+location.search)}document.getElementById("voyageFirstRun")?.close();
 uiStatus("已恢復原旅行身分："+member()+"，共編資料已載入");toast("已恢復 "+member()+" 的旅行");try{setTab("trips")}catch{}
}
function pairFields(box){
 if(auth){
  box.append(E("h3",{text:"跨瀏覽器同步"}),E("p",{class:"v1-sub",text:"在目前已加入旅行的瀏覽器產生一次性配對碼，貼到另一個瀏覽器。保留原暱稱及編輯權限，不新增旅伴。"}),button("產生我的裝置配對碼",()=>action(issuePair),"secondary"));
  if(pairCode&&Date.now()<pairUntil){const value=E("input",{id:"voyagePairCode",type:"text",readonly:"readonly",value:pairCode});box.append(E("p",{class:"v1-warning",text:"此碼可登入你的全部共編旅行，請勿傳給朋友或貼到聊天訊息。10 分鐘有效，只能使用一次。"}),value,button("複製裝置配對碼",async()=>{try{await navigator.clipboard.writeText(pairCode);toast("配對碼已複製")}catch{value.select();toast("請長按複製配對碼")}},"primary"))}
  if(identityId()===auth.user.id)box.append(button("取消其他已配對裝置",()=>action(async()=>{if(!confirm("取消其他裝置的雲端權限？目前裝置及原旅行不受影響。"))return;await rpc("voyage_pair_revoke_all",{});pairCode="";uiStatus("其他裝置配對已取消")}),"secondary"));
 }else{
  const input=E("input",{id:"voyagePairInput",type:"text",autocomplete:"off",autocapitalize:"none",spellcheck:"false",placeholder:"貼上一次性配對碼"});
  box.append(E("h3",{text:"恢復既有旅行"}),E("p",{class:"v1-sub",text:"從原本已登入的瀏覽器取得裝置配對碼，不用重設暱稱或重新加入朋友旅行。"}),input,button("恢復我的旅行",()=>action(()=>restorePair(input.value)),"primary"));
 }
}
function firstRun(force=false){
 if(invite||(!force&&(!restoreLinkId&&(auth||["demo","new"].includes(localStorage.getItem("voyage-first-run-choice"))||trips.length!==1||!window.VoyageIsDemoTrip?.(trips[0])))))return;
 document.getElementById("voyageFirstRun")?.remove();const d=document.createElement("dialog");d.id="voyageFirstRun";d.className="voyage-collab-stack";d.style.cssText="width:min(420px,calc(100% - 36px));max-height:85vh;border:1px solid #dedbe8;border-radius:20px;padding:22px;color:#27334f;background:#fff;box-sizing:border-box";const css=document.createElement("style");css.textContent="#voyageFirstRun::backdrop{background:#f8f5ef}#voyageFirstRun button{width:100%;margin-top:9px;white-space:normal}#voyageFirstRun input{width:100%;box-sizing:border-box;font-size:16px}";document.head.append(css);
 
 
 d.append(E("h2",{text:force?"恢復既有旅行":"歡迎使用 VOYAGE"}),E("p",{text:restoreLinkId?"輸入旅行密碼，選擇原本的暱稱即可進入。":"已有旅行？輸入原本的暱稱及旅行密碼。"}));recoveryForm(d,{first:true,linkedId:restoreLinkId});if(!restoreLinkId){const existing=trips.map((t,i)=>({t,i})).filter(({t})=>!window.VoyageIsDemoTrip?.(t)&&t.archived!==true&&t.archived!=="true");if(existing.length){d.append(E("p",{text:"也可開啟本機已保留的旅行"}));for(const {t,i} of existing)d.append(button(t.name,()=>{active=i;day=0;localStorage.setItem("voyage-first-run-choice","restored");localStorage.setItem("voyage-v02-active-id",String(t.id));d.close();redraw();},"secondary"));}}d.append(button("規劃新旅行",()=>{d.close();if(restoreLinkId){restoreLinkId="";history.replaceState(null,"",location.pathname+location.search)}localStorage.setItem("voyage-first-run-choice","new");document.getElementById("newTrip")?.click()},"secondary"),button("先看看示範旅行",()=>{localStorage.setItem("voyage-first-run-choice","demo");window.VoyageTripRecoveryGate?.();if(restoreLinkId){restoreLinkId="";history.replaceState(null,"",location.pathname+location.search)}d.close()},"secondary"));
 d.addEventListener("cancel",e=>e.preventDefault());document.body.append(d);d.showModal();
}
window.VoyageTripRecovery={open:()=>firstRun(true)};
let uiBusy=false;
async function action(fn){if(uiBusy){toast("正在處理，請勿重複點擊");return}uiBusy=true;try{uiStatus(running?"正在完成背景同步，接著執行你的操作…":"處理中…");const until=Date.now()+45000;while(running&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,100));if(running)throw Error("背景同步尚未完成，請再試一次");await fn()}catch(e){uiStatus("未完成："+passwordError(e.message));toast(status)}finally{uiBusy=false;U.renderMore();sync()}}
const collabCss=document.createElement("style");collabCss.textContent=".voyage-collab-stack{display:flex;flex-direction:column;gap:9px;min-width:0}.voyage-collab-stack input,.voyage-collab-stack select,.voyage-collab-stack button{box-sizing:border-box;width:100%;max-width:100%;font-size:16px;white-space:normal}.voyage-collab-stack [hidden],dialog.voyage-collab-stack:not([open]){display:none!important}.voyage-collab-stack h3,.voyage-collab-stack h4,.voyage-collab-stack p{margin:0}.voyage-collab-stack details{padding:9px 0}.voyage-collab-stack details[open]>summary{margin-bottom:9px}.voyage-collab-stack summary{cursor:pointer}.voyage-collab-stack .v1-notice{overflow-wrap:anywhere}.voyage-invite-ready{padding:12px;border:1px solid #d6dfed;border-radius:14px;background:#f5f7fc}";document.head.append(collabCss);
pages.collab=box=>{
 const t=current(),panel=E("div",{class:"voyage-collab-stack"});box.append(panel);
 panel.append(E("h3",{text:invite?"✈️ 加入朋友的旅行":"👥 朋友共編"}));
 const input=E("input",{id:"voyageFriendsName",type:"text",maxlength:"30",placeholder:invite?"第一次加入：自訂你的暱稱":"輸入你自己的暱稱",value:auth?(invite?baseMember():member()):joinPendingName});if(auth)input.disabled=true;
 if(invite){const existing=E("details",{class:"voyage-collab-stack",open:"open"});existing.append(E("summary",{text:"我已加入過｜換手機或筆電"}),E("p",{class:"v1-sub",text:"不要再次加入或建立新暱稱。輸入原暱稱及旅行密碼即可恢復旅行。暱稱請使用原本的拼法。"}));recoveryForm(existing);panel.append(existing,E("p",{class:"v1-sub",text:"只有從未加入這趟旅行的朋友，才使用下方新增暱稱與加入旅行。"}))}
 if(auth&&!invite)panel.append(E("p",{text:"我的暱稱："+member()}));else panel.append(input);
 panel.append(E("div",{id:"voyageFriendsStatus",class:"v1-notice",text:status}));
 if(invite||!t.cloudId){
  const pwd=E("input",{id:"voyageSharePassword",type:"password",autocomplete:invite?"off":"new-password",placeholder:invite?"旅行密碼":"設定旅行密碼（至少 8 字元）"});panel.append(pwd);
  if(!invite){const confirmPwd=E("input",{id:"voyageSharePasswordConfirm",type:"password",autocomplete:"new-password",placeholder:"再次輸入密碼"});panel.append(confirmPwd,button("建立共編並產生邀請連結",()=>action(()=>{if(pwd.value!==confirmPwd.value)throw Error("兩次密碼不一致");return createShare(input.value,pwd.value)}),"primary"))}
  else panel.append(button("加入旅行",()=>{const n=input.value,p=pwd.value;return action(()=>join(n,p))},"primary"));
 }else{
  passwordFields(panel,t);
  panel.append(E("p",{class:"v1-sub",text:"旅伴："+(t.people||[]).map(n=>n===member()?n+"（自己）":n).join("、")+" · 修改自動同步"}));
 }
 if(!invite){
  const more=E("details",{class:"voyage-collab-stack"});more.append(E("summary",{text:"其他同步設定"}));
  if(auth)more.append(button("同步所有共編旅行",async()=>{await sync(true);U.renderMore()},"secondary"));
  const recover=E("details",{class:"voyage-collab-stack"});recover.append(E("summary",{text:"恢復其他旅行"}));recoveryForm(recover);more.append(recover);
  
  panel.append(more);
 }
 if(t.cloudId&&conflictArchiveKeys(t).length)panel.append(button("下載此旅行的歷史衝突備份",()=>exportConflictArchives(t),"secondary"));
 if(conflictFor(t))panel.append(E("p",{class:"v1-warning",text:"這趟旅行有同步衝突；本機修改已保留，其他旅行可繼續同步。請勿清除網站資料。"}),button("重新嘗試安全合併",()=>action(async()=>{markConflict(t,false);uiStatus("重新核對雲端版本；仍有衝突會再次暫停。")}),"secondary"),button("匯出本機旅行備份",()=>U.backup(),"secondary"),button("保留本機備份並載入雲端",()=>action(async()=>{if(!confirm("本機尚未同步的修改不會送出。將先保存當下的完整本機備份，再載入雲端版本。確定繼續？"))return;const row=await getRow(t.cloudId);archiveBeforeCloud(t,row);replace(t,row);markConflict(t,false);uiStatus("已保存本機衝突備份並讀取雲端版本")})));
};
window.VoyageLocationToken=()=>auth?token():null;
// Read-only restoration records are scoped by the existing travel RLS policy.
window.VoyageVerifiedBookmarkRecovery=async(tripId,country)=>{
 if(!auth||!tripId)throw Error("尚未完成旅行登入");
 return request("/rest/v1/voyage_verified_bookmarks?select=url_hash,result&trip_id=eq."+encodeURIComponent(tripId)+"&country=eq."+encodeURIComponent(country),null,await token(),"GET");
};
window.VoyageFriendsIdentity={name:()=>member(),userId:()=>identityId(),isShared:t=>!!(t?.cloudId&&auth)};
function compactNames(prefix,names,total){const wrap=E("div",{class:"v1-sub"});const shown=names.length>2?names.slice(0,2).join("、")+" 等 "+names.length+" 人":names.join("、");wrap.append(E("span",{text:prefix+(shown||"尚無")+(total?" · "+names.length+"/"+total+" 人":"")}));if(names.length>2){const d=E("details");d.append(E("summary",{text:"查看全部姓名"}),E("div",{text:names.join("、")}));wrap.append(d)}return wrap}
const foods=pages.foods;if(foods)pages.foods=box=>{foods(box);const t=current(),who=member();if(!t.cloudId||!who)return;[...box.querySelectorAll(".v3-food-row")].forEach((row,i)=>{const x=t.foodWishlist[i],main=row.querySelector(".v1-item-main");if(!x||!main)return;const by=x.visitedBy||{},names=Object.keys(by).filter(k=>by[k]);const b=[...row.querySelectorAll("button")].find(n=>/已吃過|標記未吃/.test(n.textContent));if(!b)return;const title=main.querySelector("strong");if(title)title.textContent=(by[who]?"✓ ":"")+x.name;b.textContent=by[who]?"取消我的已吃過":"✓ 我已吃過";main.append(compactNames("已吃過：",names,(t.people||[]).length));if(x.visited&&!names.length)main.append(E("div",{class:"v1-sub",text:"舊完成紀錄（未記姓名）"}));b.onclick=()=>{x.visitedBy=x.visitedBy||{};x.visitedBy[who]=!x.visitedBy[who];save();U.renderMore();sync()}})};
const wishlist=pages.wishlist;if(wishlist)pages.wishlist=box=>{wishlist(box);const t=current();if(!t.cloudId||!state[t.cloudId]||!member())return;const rows=[...box.children].filter(r=>r.classList.contains("v1-item"));rows.forEach((r,i)=>{const x=t.wishlist[i],check=r.querySelector(".v1-check"),main=r.querySelector(".v1-item-main");if(!x||!check||!main)return;const purchaseInfo=E("div",{class:"v1-sub",text:x.bought?"已購買："+(x.boughtBy||"未記錄"):"尚未購買"}),notes=main.querySelector(".voyage-food-notes");if(notes)notes.before(purchaseInfo);else main.append(purchaseInfo);check.onchange=()=>{x.bought=check.checked;if(x.bought)x.boughtBy=personName(t);else delete x.boughtBy;save();U.renderMore();sync()}})};
const packing=pages.packing;if(packing)pages.packing=box=>{packing(box);const t=current();if(!t.cloudId||!state[t.cloudId]||!member())return;const who=personName(t);const selector=box.querySelector("#vPackPerson");if(selector){selector.value=who;selector.disabled=true}const rows=[...box.children].filter(r=>r.classList.contains("v1-item"));rows.forEach((r,i)=>{const x=t.packing[i],check=r.querySelector(".v1-check"),main=r.querySelector(".v1-item-main");if(!x||!check||!main)return;x.checkedBy=x.checkedBy||{};check.checked=!!x.checkedBy[who];main.append(compactNames("已打包：",Object.keys(x.checkedBy).filter(k=>x.checkedBy[k]),(t.people||[]).length));check.onchange=()=>{x.checkedBy[who]=check.checked;save();U.renderMore();sync()}})};

let releaseChecking=false,releaseApplying=false;
const runningRelease=document.querySelector('meta[name="voyage-release"]')?.content||"";
async function checkRelease(){
 if(releaseChecking||document.hidden||navigator.onLine===false)return;releaseChecking=true;
 try{
 const url=new URL(location.origin+"/voyage-travel-app/");url.searchParams.set("_release",String(Date.now()));
 const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(12000)});if(!res.ok)return;
 const html=new DOMParser().parseFromString(await res.text(),"text/html");
 const latest=html.querySelector('meta[name="voyage-release"]')?.content;
 const summary=html.querySelector('meta[name="voyage-release-notes"]')?.content||"VOYAGE 功能及穩定性改善。";
 if(latest&&latest!==runningRelease&&releaseInfo?.id!==latest){releaseInfo={id:latest,summary};activityUI();renderActivity();activityToast.textContent="VOYAGE 有新版："+summary;activityToast.hidden=false;clearTimeout(activityTimer);activityTimer=setTimeout(()=>activityToast.hidden=true,8000)}
 }catch{}finally{releaseChecking=false}
}
async function applyRelease(){
 if(releaseApplying)return;if(navigator.onLine===false){toast("目前離線，請恢復連線後再更新網站。");return}releaseApplying=true;
 try{
 if(uiBusy||running||document.querySelector("dialog[open]")||/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||"")){toast("請先完成目前編輯，再更新網站");return}
 save();
 if(auth)await sync(true);
 const pending=trips.some(t=>t.cloudId&&(!state[t.cloudId]||!eq(payload(t),state[t.cloudId].base)));
 if(pending||anyConflict()||running){toast("尚有未同步的修改，請完成同步後更新");return}
 if(!confirm("更新 VOYAGE 網站功能？原旅行、登入及本機資料會保留。"))return;
 const u=new URL(location.href);u.searchParams.set("release",releaseInfo?.id||Date.now());location.replace(u.toString());
 }catch(e){toast("暫時無法更新："+e.message)}finally{releaseApplying=false}
}
setTimeout(checkRelease,2000);setInterval(checkRelease,45000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkRelease()});
window.addEventListener("online",()=>{if(!editingNow()&&!document.hidden&&!uiBusy)sync(true);checkRelease()});window.addEventListener("offline",()=>uiStatus("目前離線；已儲存的本機修改待恢復連線後同步。"));
setInterval(()=>{if(!uiBusy)sync()},5000);if(auth&&!invite)setTimeout(()=>sync(true),800);document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!uiBusy)sync()});if(invite)setTimeout(()=>U.showPage("collab"),700);else if(!auth||restoreLinkId)setTimeout(()=>firstRun(),300);window.addEventListener("hashchange",()=>{const id=tripCode(location.href);if(UUID_RE.test(id)){restoreLinkId=id;firstRun()}});U.renderMore();
})();