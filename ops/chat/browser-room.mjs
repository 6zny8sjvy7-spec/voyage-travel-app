// Isolated browser wiring. No production import, no new signup, no travel storage access.
// Caller supplies dedicated Firebase app/auth/db, existing login getter and approved lease endpoint.
import {createChatSession} from "./session-controller.mjs";
import {openChatOutbox} from "./outbox-storage.mjs";
import {createChatCore} from "./chat-core.mjs";
import {createFirestoreChatAdapter} from "./firebase-adapter.mjs";
import {createReceiptWriter} from "./receipt-writer.mjs";
import {createChatTimeline} from "./timeline-controller.mjs";
import {mountChatPanel} from "./chat-panel.mjs";
import {openRoomController} from "./room-controller.mjs";

export function decodeReader(snapshot){
 if(snapshot.metadata?.fromCache!==false||snapshot.metadata?.hasPendingWrites!==false)throw Error("CHAT_READER_UNCONFIRMED");
 if(!snapshot.exists())return null;
 const d=snapshot.data(),ts=d?.lastAt,id=d?.lastId;
 const at=ts&&Number.isInteger(ts.seconds)&&Number.isInteger(ts.nanoseconds)?ts.seconds*1000000+Math.floor(ts.nanoseconds/1000):NaN;
 if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!Number.isSafeInteger(at)||at<0)throw Error("CHAT_READER_INVALID");
 return {id,at};
}
export function createReaderFeed({sdk,db,roomId,uid,members,authorize,onChange,onError}){
 if(!Array.isArray(members)||!members.length||new Set(members.map(m=>m.id)).size!==members.length||!members.some(m=>m.id===uid))throw Error("CHAT_READER_ROSTER");
 let closed=false,started=false,stops=[],verified=new Set(),values=new Map();
 const emit=()=>{if(!closed)onChange(new Map(values),verified.size===members.length)};
 function invalidate(id){verified.delete(id);values.delete(id);emit()}
 return {async start(){
  if(started||closed)throw Error("CHAT_READER_STATE");started=true;await authorize({roomId,uid});if(closed)return;
  try{for(const member of members){
   const id=member.id;if(!/^vc_[0-9a-f]{64}$/.test(id))throw Error("CHAT_READER_ID");
   const ref=sdk.doc(db,"rooms",roomId,"readers",id);
   const off=sdk.onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if(closed)return;
    try{const cursor=decodeReader(snap);if(cursor)values.set(id,cursor);else values.delete(id);verified.add(id);emit()}
    catch{invalidate(id)}
   },()=>{if(!closed){invalidate(id);onError("CHAT_READER_LISTENER_FAILED")}});
   if(closed)off();else stops.push(off);
  }}catch(e){for(const off of stops)off();stops=[];verified.clear();values.clear();emit();throw e}
 },close(){closed=true;for(const off of stops)off();stops=[];verified.clear();values.clear()}};
}
export async function mountIsolatedRoom({sdk,auth,db,host,roomId,roomName,getExistingToken,fetchLease,storage,locks,makeId,onClose=()=>{}}){
 const doc=host?.ownerDocument,win=doc?.defaultView;
 if(!win||!sdk||!auth||!db||typeof makeId!=="function")throw Error("CHAT_BROWSER_CONTEXT");
 const online=()=>win.navigator.onLine!==false,foreground=()=>doc.visibilityState==="visible"&&doc.hasFocus();
 const session=createChatSession({sdk,auth,roomId,getExistingToken,fetchLease,isOnline:online});
 const authorize=ctx=>session.assertAuthorized(ctx);
 const makeAdapter=ctx=>createFirestoreChatAdapter({sdk,db,...ctx,assertAuthorized:authorize,isOnline:online});
 let controller,timer,disposed=false;
 const resume=()=>{if(!disposed&&controller)void controller.tick().catch(()=>{})};
 const offline=()=>{if(!disposed)controller?.disconnect()};
 function cleanup(){if(disposed)return;disposed=true;if(timer!==undefined)win.clearInterval(timer);win.removeEventListener("online",resume);win.removeEventListener("offline",offline);doc.removeEventListener("visibilitychange",resume);onClose()}
 controller=await openRoomController({session,roomId,foreground,isOnline:online,
  openStorage:ctx=>openChatOutbox({...ctx,storage,locks}),
  makeCore:ctx=>createChatCore({...ctx,makeId}),
  makeAdapter,
  makeReaders:ctx=>createReaderFeed({sdk,db,authorize,...ctx}),
  makeTimeline:({uid,core,foreground,onChange,onError})=>createChatTimeline({uid,core,foreground,onChange,onError,
   createAdapter:async()=>{const lease=await authorize({roomId,uid});return makeAdapter({roomId,uid,nickname:lease.nickname})},
   readConfirmed:async()=>{await authorize({roomId,uid});return decodeReader(await sdk.getDocFromServer(sdk.doc(db,"rooms",roomId,"readers",uid)))},
   writeReceipt:createReceiptWriter({sdk,db,roomId,uid,authorize})}),
  mount:ctx=>mountChatPanel({host,roomName,...ctx}),onClose:cleanup});
 if(!disposed){timer=win.setInterval(resume,30000);win.addEventListener("online",resume);win.addEventListener("offline",offline);doc.addEventListener("visibilitychange",resume)}
 return controller;
}
