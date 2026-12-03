// Staged browser outbox. Stores only unsent text, no Firebase tokens or confirmed message archive.
// Browser storage may be evicted or cleared; no guarantee of persistence. Fail closed without Web Locks.
export async function openChatOutbox({roomId,uid,storage,locks}){
 const valid=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
 if(!valid(roomId)||!valid(uid)||!storage||typeof locks?.request!=="function")throw Error("CHAT_STORAGE_UNAVAILABLE");
 const key="voyage-chat-outbox-v1:"+roomId+":"+uid,lockKey=key+":exclusive",mutationKey=key+":changes";
 let active=false,closed=false,release,acquiredResolve,acquiredReject;
 const acquired=new Promise((resolve,reject)=>{acquiredResolve=resolve;acquiredReject=reject});
 const held=new Promise(resolve=>{release=resolve});
 let lockTask;
 try{lockTask=Promise.resolve(locks.request(lockKey,{mode:"exclusive",ifAvailable:true},async lock=>{
  if(!lock){acquiredReject(Error("CHAT_OTHER_TAB_ACTIVE"));return}
  active=true;acquiredResolve();await held;active=false;
 })).catch(e=>{active=false;acquiredReject(e)});await acquired}
 catch(e){closed=true;release();throw e}
 function check(k){if(closed||!active||k!==key)throw Error("CHAT_STORAGE_SCOPE")}
 function validate(rows){if(!Array.isArray(rows)||rows.length>100||new Set(rows.map(m=>m?.id)).size!==rows.length||rows.some(m=>!m||!valid(m.id)||m.roomId!==roomId||m.senderId!==uid||typeof m.text!=="string"||!m.text.trim()||Array.from(m.text).length>2000||!(m.replyTo===null||valid(m.replyTo))||!Number.isSafeInteger(m.clientTime)||m.clientTime<0))throw Error("CHAT_OUTBOX_INVALID")}
 function validateMutations(rows){
  if(!Array.isArray(rows)||rows.length>100||new Set(rows.map(m=>m?.id)).size!==rows.length||
     rows.some(m=>!m||!valid(m.id)||!Number.isSafeInteger(m.expectedRevision)||m.expectedRevision<0||
     !(m.kind==="retract"||(m.kind==="edit"&&typeof m.text==="string"&&m.text.trim()&&Array.from(m.text).length<=2000))))throw Error("CHAT_CHANGES_INVALID");
 }
 return {async loadMutations(){check(key);const rows=JSON.parse(storage.getItem(mutationKey)||"[]");validateMutations(rows);return rows},
 async saveMutations(rows){check(key);validateMutations(rows);const wire=JSON.stringify(rows);storage.setItem(mutationKey,wire);if(storage.getItem(mutationKey)!==wire)throw Error("CHAT_OUTBOX_NOT_DURABLE")},
 async load(k){check(k);const raw=storage.getItem(key);if(raw===null)return [];if(typeof raw!=="string"||raw.length>1000000)throw Error("CHAT_OUTBOX_INVALID");const rows=JSON.parse(raw);validate(rows);return rows},
 async save(k,rows){check(k);validate(rows);const raw=JSON.stringify(rows);if(raw.length>1000000)throw Error("CHAT_OUTBOX_FULL");storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error("CHAT_OUTBOX_NOT_DURABLE")},
 async close(){if(!closed){closed=true;release()}await lockTask}};
}
