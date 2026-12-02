// VOYAGE isolated chat core prototype. Not imported by production entry.
// storage: authenticated identity-scoped durable adapter; transport: verified Firebase adapter.
// Scope and uid are supplied only after server-side authorization; this module is not an auth boundary.
// Transport must use deterministic document IDs and confirm server readback; no fallback to Supabase.
// Never pass HTML to a renderer. Do not publish until auth, adapter, emulator and browser tests pass.
export function createChatCore({scope,uid,storage,transport,makeId,clock=()=>Date.now()}){
 const keyPattern=/^[A-Za-z0-9_-]{1,128}$/;
 if(!keyPattern.test(scope)||!keyPattern.test(uid)||!storage||!transport||typeof makeId!=="function")throw Error("CHAT_CONTEXT_INVALID");
 const key="voyage-chat-outbox-v1:"+scope+":"+uid;
 let pending=[],messages=new Map(),busy=false,active=true,loaded=false;
 const ensure=()=>{if(!active)throw Error("CHAT_CLOSED")};
 const validText=t=>typeof t==="string"&&t.trim().length>0&&Array.from(t).length<=2000;
 const validId=id=>typeof id==="string"&&keyPattern.test(id);
 const validReply=id=>id===null||validId(id);
 const validPending=m=>m&&validId(m.id)&&m.roomId===scope&&m.senderId===uid&&validText(m.text)&&validReply(m.replyTo)&&Number.isSafeInteger(m.clientTime)&&m.clientTime>=0;
 const validRemote=m=>m&&validId(m.id)&&m.roomId===scope&&validId(m.senderId)&&(m.retracted===true?m.text===""&&m.revision>0:validText(m.text))&&Number.isSafeInteger(m.revision??0)&&(m.revision??0)>=0&&validReply(m.replyTo)&&Number.isSafeInteger(m.serverTime)&&m.serverTime>=0&&(m.at===undefined||(Number.isSafeInteger(m.at)&&m.at>=0&&Math.floor(m.at/1000)===m.serverTime));
 const copy=m=>({...m});
 const persist=async next=>{await storage.save(key,next.map(copy));if(active)pending=next};
 const merge=list=>{
  ensure();
  if(!Array.isArray(list)||list.length>50||!list.every(validRemote)||new Set(list.map(m=>m.id)).size!==list.length)throw Error("CHAT_RESPONSE_INVALID");
  for(const m of list){
   const old=messages.get(m.id);
   if(!old)continue;
   const rev=m.revision??0,previous=old.revision??0;
   if(old.senderId!==m.senderId||old.displayName!==m.displayName||old.replyTo!==m.replyTo||old.serverTime!==m.serverTime||old.at!==m.at||
      (rev===previous&&(old.text!==m.text||Boolean(old.retracted)!==Boolean(m.retracted)))||
      (rev>previous&&old.retracted))throw Error("CHAT_IMMUTABLE_CONFLICT");
  }
  for(const m of list)if((m.revision??0)>=(messages.get(m.id)?.revision??0))messages.set(m.id,copy(m));
 };
 const snapshot=()=>{ensure();return {messages:[...messages.values()].sort((a,b)=>(a.at??a.serverTime*1000)-(b.at??b.serverTime*1000)||(a.id<b.id?-1:a.id>b.id?1:0)).map(copy),pending:pending.map(copy)}};
 return {
  async load(){ensure();if(busy)throw Error("CHAT_BUSY");busy=true;try{const rows=await storage.load(key);if(!active)return;if(!Array.isArray(rows)||rows.length>100||!rows.every(validPending)||new Set(rows.map(m=>m.id)).size!==rows.length)throw Error("CHAT_OUTBOX_INVALID");pending=rows.map(copy);loaded=true}finally{busy=false}},
  async enqueue(text,replyTo=null){ensure();if(!loaded)throw Error("CHAT_LOAD_REQUIRED");if(busy)throw Error("CHAT_BUSY");if(!validText(text)||!validReply(replyTo))throw Error("CHAT_MESSAGE_INVALID");if(pending.length>=100)throw Error("CHAT_OUTBOX_FULL");const id=makeId(),clientTime=clock();const m={id,roomId:scope,senderId:uid,text:text.trim(),replyTo,clientTime};if(!validPending(m)||pending.some(x=>x.id===id)||messages.has(id))throw Error("CHAT_ID_INVALID");busy=true;try{await persist([...pending,m]);return copy(m)}finally{busy=false}},
  async flushOne(){ensure();if(!loaded)throw Error("CHAT_LOAD_REQUIRED");if(busy)return {state:"busy"};if(!pending.length)return {state:"empty"};busy=true;try{const m=pending[0];let ack;try{ack=await transport.send(copy(m))}catch{return {state:"retained"}}if(!active)return {state:"retained"};if(!validRemote(ack)||ack.id!==m.id||ack.senderId!==uid||ack.text!==m.text||ack.replyTo!==m.replyTo)return {state:"retained"};merge([ack]);await persist(pending.slice(1));return {state:"confirmed",id:m.id}}finally{busy=false}},
  merge,snapshot,
  close(){active=false;messages.clear();pending=[]}
 };
}
