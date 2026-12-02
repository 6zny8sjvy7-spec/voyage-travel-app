import { mountHomeChat } from "./home-chat-integration.mjs";
import { mountIsolatedRoom, decodeReader } from "./browser-room.mjs";
import { createChatSession } from "./session-controller.mjs";

const sdkBase = "https://www.gstatic.com/firebasejs/11.10.0/";
const projectId = "voyage-chat-3de0a";
const origin = "https://jebxjyxpuxgnmowndhqb.supabase.co";
const issuer = origin + "/functions/v1/voyage-chat-auth";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function sdkModules() {
 const modules = await Promise.all([
  import(sdkBase+"firebase-app.js"), import(sdkBase+"firebase-auth.js"), import(sdkBase+"firebase-firestore.js")
 ]);
 return Object.assign({}, ...modules);
}
async function stopAll(stops) {
 for (const stop of stops.reverse()) {
  try { await stop() } catch {}
 }
}
const micros=timestamp=>timestamp?.seconds*1000000+Math.floor(timestamp?.nanoseconds/1000);
function watchUnread({sdk,db,room,uid,onBadge,stops}) {
 let cursor, messages;
 const show=()=>{
  if(cursor===undefined||!messages)return onBadge("");
  const unread=messages.filter(m=>!cursor||m.at>cursor.at||(m.at===cursor.at&&m.id>cursor.id));
  const count=unread.filter(m=>m.senderId!==uid).length;
  onBadge(count===0?"":count===30?"30+":String(count));
 };
 const bad=()=>{messages=undefined;onBadge("")};
 const reader=sdk.doc(db,"rooms",room,"readers",uid);
 stops.push(sdk.onSnapshot(reader,{includeMetadataChanges:true},snap=>{
  try { cursor=decodeReader(snap);show() } catch { cursor=undefined;onBadge("") }
 },bad));
 const query=sdk.query(sdk.collection(db,"rooms",room,"messages"),sdk.orderBy("serverTime","desc"),sdk.orderBy(sdk.documentId(),"desc"),sdk.limit(30));
 stops.push(sdk.onSnapshot(query,{includeMetadataChanges:true},snap=>{
  if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
  const rows=snap.docs.map(doc=>({id:doc.id,at:micros(doc.data().serverTime),senderId:doc.data().senderId}));
  if(rows.some(row=>!Number.isSafeInteger(row.at)))return bad();
  messages=rows;show();
 },bad));
}

export async function startHomeChat({win=window,doc=document,fetcher=fetch,loadSdk=sdkModules}={}) {
 const readiness=await fetcher(issuer,{cache:"no-store",signal:AbortSignal.timeout(6000)});
 if(!readiness.ok)return null;
 const settings=await readiness.json(), config=settings.firebase;
 if(settings.issuanceEnabled!==true||config?.projectId!==projectId||
    config?.authDomain!==projectId+".firebaseapp.com"||typeof config?.apiKey!=="string"||typeof config?.appId!=="string")return null;
 const getRoom=()=>{
  const trip=win.VoyageUI?.current?.(),identity=win.VoyageFriendsIdentity;
  const memberId=identity?.userId?.();
  if(!uuid.test(trip?.cloudId)||!identity?.isShared?.(trip)||!memberId)return null;
  return {id:trip.cloudId,memberId,name:trip.name,authorized:true};
 };
 const getExistingToken=()=>win.VoyageLocationToken?.();
 const fetchLease=async ({roomId,bearer})=>{
  const response=await fetcher(issuer,{
   method:"POST", cache:"no-store", signal:AbortSignal.timeout(10000),
   headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json"},body:JSON.stringify({roomId})
  });
  if(!response.ok)throw Error("CHAT_LEASE_FAILED");
  return response.json();
 };
 let sdkFlight;
 const setup=async ()=>{
  const sdk=await (sdkFlight??=loadSdk().catch(e=>{sdkFlight=null;throw e}));
  const app=sdk.initializeApp(config,"voyage-chat-"+win.crypto.randomUUID());
  const auth=typeof sdk.initializeAuth==="function"?sdk.initializeAuth(app,{persistence:sdk.inMemoryPersistence}):sdk.getAuth(app);
  return {sdk,app,auth,db:sdk.getFirestore(app)};
 };
 let badgeSession,generation=0,panelOpen=false;
 const online=()=>win.navigator.onLine!==false;
 async function clearBadge(){
  generation++;
  const active=badgeSession;badgeSession=null;
  if(active){home.setBadge(active.room.id,active.room.memberId,"");await stopAll(active.stops);}
 }
 async function updateBadge(){
  if(doc.hidden||!online()||panelOpen)return clearBadge();
  const room=getRoom();
  if(!room)return clearBadge();
  const scope=room.id+"/"+room.memberId;
  if(badgeSession?.scope===scope){
   try {await badgeSession.session?.ensure()}catch{await clearBadge()}
   return;
  }
  void clearBadge().catch(()=>{});
  const gen=generation, stops=[];
  const active={scope,stops,room};badgeSession=active;
  if(gen!==generation)return;
  try {
   const {sdk,app,auth,db}=await setup();
   stops.push(()=>sdk.deleteApp(app));
   if(gen!==generation)return stopAll(stops);
   const session=createChatSession({sdk,auth,roomId:room.id,getExistingToken,fetchLease,isOnline:online});
   active.session=session; stops.push(()=>session.close());
   const {uid}=await session.ensure();
   if(gen!==generation)return stopAll(stops);
   watchUnread({sdk,db,room:room.id,uid,stops,onBadge:value=>{if(gen===generation)home.setBadge(room.id,room.memberId,value)}});
  } catch {if(gen===generation)await clearBadge();else await stopAll(stops)}
 }
 const home=mountHomeChat({doc,getRoom,onError:message=>win.VoyageUI?.toast?.(message),
  async openRoom(room,onClose){
   panelOpen=true; void clearBadge().catch(()=>{});
   const host=doc.createElement("div");doc.body.append(host);
   let cleanup;
   try {
    const {sdk,app,auth,db}=await setup();
    let cleaned=false;
    cleanup=async()=>{if(cleaned)return;cleaned=true;host.remove();panelOpen=false;onClose();await sdk.deleteApp(app);void updateBadge()};
    return await mountIsolatedRoom({sdk,auth,db,host,roomId:room.id,roomName:room.name,
      getExistingToken,fetchLease,storage:win.localStorage,locks:win.navigator.locks,
      makeId:()=>win.crypto.randomUUID(),onClose:()=>{void cleanup().catch(()=>{})}});
   }catch(e){if(cleanup)await cleanup();else{host.remove();panelOpen=false;onClose();void updateBadge()}throw e}
  }
 });
 const refresh=()=>{home.refresh();void updateBadge()};
 const events=[["voyage-trip-changed",doc],["visibilitychange",doc],["online",win],["offline",win]];
 for(const [event,target] of events)target.addEventListener(event,refresh);
 const timer=win.setInterval(refresh,30000);
 refresh();
 return async()=>{win.clearInterval(timer);for(const [event,target] of events)target.removeEventListener(event,refresh);await home.dispose();await clearBadge()};
}
