// Draft Firebase adapter; dependency-injected modular SDK. Not initialized or imported by production.
// assertAuthorized must verify current server-issued room lease; Firestore rules enforce the same independently.
// Do not use the Firebase SDK offline write queue; chat-core owns durable outbox. Reconnect gaps and lease refresh still require integration tests.
export function createFirestoreChatAdapter({sdk,db,roomId,uid,nickname,assertAuthorized,isOnline=()=>navigator.onLine!==false}){
 const idOk=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
 if(!sdk||!db||!idOk(roomId)||!idOk(uid)||typeof nickname!=="string"||nickname.length<1||nickname.length>30||typeof assertAuthorized!=="function")throw Error("CHAT_FIREBASE_CONTEXT");
 const col=sdk.collection(db,"rooms",roomId,"messages"),pageSize=30;
 let cursor=null,started=false,closed=false,stop=null,loading=false,exhausted=false;
 const oldWatches=new Map();
 const ready=async()=>{if(closed||!isOnline())throw Error("CHAT_OFFLINE");await assertAuthorized({roomId,uid});if(closed)throw Error("CHAT_CLOSED")};
 const decode=d=>{
  const x=d.data(),revision=x?.revision??0,retracted=x?.retracted??false,ts=x?.serverTime,at=ts&&Number.isInteger(ts.seconds)&&Number.isInteger(ts.nanoseconds)?ts.seconds*1000000+Math.floor(ts.nanoseconds/1000):NaN,serverTime=Math.floor(at/1000);
  if(!x||x.roomId!==roomId||!idOk(d.id)||x.id!==d.id||!idOk(x.senderId)||typeof x.displayName!=="string"||x.displayName.length<1||x.displayName.length>30||typeof x.text!=="string"||(retracted?x.text!=="":!x.text.trim())||typeof retracted!=="boolean"||!Number.isSafeInteger(revision)||revision<0||(!revision&&retracted)||Array.from(x.text).length>2000||!(x.replyTo===null||idOk(x.replyTo))||!Number.isSafeInteger(at)||at<0||!Number.isSafeInteger(serverTime)||serverTime<0)throw Error("CHAT_FIREBASE_RESPONSE");
  return {id:d.id,roomId,senderId:x.senderId,displayName:x.displayName,text:x.text,replyTo:x.replyTo,serverTime,at,...(revision?{revision,retracted}:{} )};
 };
 const same=(x,m)=>x.id===m.id&&x.roomId===roomId&&x.senderId===uid&&x.displayName===nickname&&x.text===m.text&&x.replyTo===m.replyTo;
 const base=()=>[sdk.orderBy("serverTime","desc"),sdk.orderBy(sdk.documentId(),"desc")];
 return {
  async send(m){
   if(!m||!idOk(m.id)||m.roomId!==roomId||m.senderId!==uid||typeof m.text!=="string"||!m.text.trim()||Array.from(m.text).length>2000||!(m.replyTo===null||idOk(m.replyTo)))throw Error("CHAT_SEND_INVALID");
   await ready();const ref=sdk.doc(col,m.id);
   await sdk.runTransaction(db,async tx=>{
    const old=await tx.get(ref);
    if(old.exists()){if(!same(decode(old),m))throw Error("CHAT_DOCUMENT_CONFLICT");return}
    tx.set(ref,{id:m.id,roomId,senderId:uid,displayName:nickname,text:m.text,replyTo:m.replyTo,serverTime:sdk.serverTimestamp()});
   });
   await ready();const verified=await sdk.getDocFromServer(ref);
   if(!verified.exists()||verified.metadata?.hasPendingWrites||verified.metadata?.fromCache)throw Error("CHAT_SERVER_ACK_REQUIRED");
   const ack=decode(verified);if(!same(ack,m))throw Error("CHAT_DOCUMENT_CONFLICT");return ack;
  },
  async mutate(operation){
   const {id,kind,expectedRevision}=operation??{}, text=kind==="retract"?"":operation?.text?.trim();
   if(!idOk(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||
      !["edit","retract"].includes(kind)||(kind==="edit"&&(!text||Array.from(text).length>2000)))throw Error("CHAT_EDIT_INVALID");
   await ready();
   const ref=sdk.doc(col,id);
   await sdk.runTransaction(db,async tx=>{
    const current=await tx.get(ref);
    if(!current.exists())throw Error("CHAT_EDIT_DENIED");
    const row=decode(current), revision=row.revision??0;
    if(row.senderId!==uid)throw Error("CHAT_EDIT_DENIED");
    if(revision===expectedRevision+1&&row.text===text&&Boolean(row.retracted)===(kind==="retract"))return;
    if(row.retracted||revision!==expectedRevision)throw Error("CHAT_EDIT_CONFLICT");
    tx.update(ref,{text,revision:revision+1,retracted:kind==="retract",changedAt:sdk.serverTimestamp()});
   });
   await ready();
   const doc=await sdk.getDocFromServer(ref);
   if(!doc.exists()||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites)throw Error("CHAT_SERVER_ACK_REQUIRED");
   return decode(doc);
  },
  async listen(onRows,onError){
   if(started||closed||typeof onRows!=="function"||typeof onError!=="function")throw Error("CHAT_LISTENER_INVALID");
   started=true;try{await ready();stop=sdk.onSnapshot(sdk.query(col,...base(),sdk.limit(pageSize)),{includeMetadataChanges:true},snap=>{
    if(closed||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||snap.docs.some(d=>d.metadata?.hasPendingWrites))return;
    try{
     const docs=snap.docs;let historyEnd=false;
     // Only the first confirmed nonempty page can prove the start of history.
     if(!cursor&&docs.length){cursor=docs.at(-1);exhausted=docs.length<pageSize;historyEnd=exhausted}
     else if(!cursor&&!docs.length){exhausted=true;historyEnd=true}
     const rows=docs.map(decode);onRows(rows,{hasOlder:!exhausted,historyEnd});
    }catch{onError("CHAT_FIREBASE_RESPONSE")}
   },()=>{if(!closed)onError("CHAT_LISTENER_FAILED")});}catch(e){started=false;throw e}
  },
  watchLoaded(ids, onChange, onError){
   for(const id of ids){
    if(closed||!idOk(id)||oldWatches.has(id))continue;
    const stop=sdk.onSnapshot(sdk.doc(col,id),{includeMetadataChanges:true},snap=>{
     if(closed||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)return;
     try{if(snap.exists())onChange(decode(snap));else onError("CHAT_HISTORY_MISSING")}
     catch{onError("CHAT_FIREBASE_RESPONSE")}
    },()=>{if(!closed)onError("CHAT_HISTORY_LISTENER_FAILED")});
    oldWatches.set(id,stop);
   }
  },
  async loadOlder(){
   if(closed||loading||exhausted||!cursor)return {rows:[],hasOlder:false,historyEnd:false};
   loading=true;try{await ready();const snap=await sdk.getDocsFromServer(sdk.query(col,...base(),sdk.startAt(cursor),sdk.limit(pageSize)));
    if(closed||snap.metadata?.fromCache||snap.docs.some(d=>d.metadata?.hasPendingWrites))throw Error("CHAT_SERVER_ACK_REQUIRED");
    // Include the previously confirmed boundary so coverage can prove page adjacency.
    // No forward movement or exhausted flag on an inconsistent server response.
    const rows=snap.docs.map(decode),boundary=decode(cursor);
    const first=rows[0];
    if(!first||rows.length>pageSize||new Set(rows.map(m=>m.id)).size!==rows.length||first.id!==boundary.id||first.at!==boundary.at||first.senderId!==boundary.senderId||first.replyTo!==boundary.replyTo||first.displayName!==boundary.displayName)throw Error("CHAT_PAGE_BOUNDARY_MISMATCH");
    const cmp=(a,b)=>a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0);
    if(rows.some((m,i)=>i>0&&cmp(rows[i-1],m)<=0))throw Error("CHAT_PAGE_ORDER_INVALID");
    cursor=snap.docs.at(-1);exhausted=rows.length<pageSize;
    return {rows,hasOlder:!exhausted,historyEnd:exhausted};
   }finally{loading=false}
  },
  close(){closed=true;if(stop)stop();stop=null;for(const cancel of oldWatches.values())cancel();oldWatches.clear()}
 };
}
