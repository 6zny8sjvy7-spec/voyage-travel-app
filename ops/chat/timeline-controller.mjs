// Isolated timeline integration. No production entry, no travel writes.
// createAdapter: fresh room-scoped adapter per reconnect; readConfirmed: server-only receipt.
// UI supplies actual visible IDs, never an assumed bottom cursor.
import {createCoverage} from "./coverage.mjs";
import {createReadProgress} from "./read-state.mjs";
export function createChatTimeline({uid,core,createAdapter,readConfirmed,writeReceipt,foreground,onChange=()=>{},onError=()=>{},maxRows=600}){
 if(typeof uid!=="string"||!uid||!core||[createAdapter,readConfirmed,writeReceipt,foreground].some(f=>typeof f!=="function"))throw Error("CHAT_TIMELINE_CONTEXT");
 let generation=0,closed=false,active=null,starting=false;
 const current=s=>!closed&&active===s&&generation===s.gen;
 const stop=()=>{const s=active;active=null;if(s){s.progress?.close();s.adapter?.close()}};
 const fail=(s,error)=>{if(current(s)){stop();onError(String(error?.message||error||"CHAT_TIMELINE_ERROR"))}};
 function state(){const s=active;return {ready:!!s?.received,hasOlder:s?.hasOlder??true,gap:s?.coverage?.state().gap??true,confirmed:s?.confirmed??null}};
 function watch(s,ids){
  s.adapter.watchLoaded?.(ids,row=>{
   if(!current(s))return;
   try{core.merge([row]);onChange(state())}catch(error){fail(s,error)}
  },error=>fail(s,error));
 }
 function ingest(s,rows,hasOlder,historyEnd){
  if(!current(s))return;
  if(!Array.isArray(rows)||typeof hasOlder!=="boolean"||typeof historyEnd!=="boolean"||(historyEnd&&hasOlder))throw Error("CHAT_TIMELINE_PAGE");
  const ids=new Set([...core.snapshot().messages.map(m=>m.id),...rows.map(m=>m.id)]);
  if(ids.size>maxRows)throw Error("CHAT_TIMELINE_WINDOW_FULL");
  s.coverage.ingest(rows,{historyEnd});
  core.merge(rows);s.received=true;s.hasOlder=hasOlder;
  onChange(state());
 }
 async function restart(){
  if(closed||starting)throw Error("CHAT_TIMELINE_BUSY");
  starting=true;stop();const s={gen:++generation,received:false,hasOlder:true,loading:false};active=s;
  try{
   const cursor=await readConfirmed();if(!current(s))return false;
   s.confirmed=cursor;s.coverage=createCoverage({uid,readCursor:cursor,maxRows});
   s.progress=createReadProgress({initial:cursor,write:async attempted=>{
    if(!current(s)||!foreground())throw Error("CHAT_READ_PAUSED");
    const ack=await writeReceipt(attempted);
    if(current(s)){s.coverage.confirm(ack);s.confirmed=ack;onChange(state())}
    return ack;
   }});
   s.adapter=await createAdapter();if(!current(s)){s.adapter?.close();return false}
   await s.adapter.listen((rows,meta)=>{
    try{
     const latest=new Set(rows.map(m=>m.id));
     watch(s,core.snapshot().messages.filter(m=>!latest.has(m.id)).map(m=>m.id));
     ingest(s,rows,meta?.hasOlder,meta?.historyEnd);
    }catch(e){fail(s,e)}
   },e=>fail(s,e));
   return current(s);
  }catch(e){fail(s,e);throw e}finally{starting=false}
 }
 return {restart,state,
  async loadOlder(){
   const s=active;if(!s?.received||s.loading)throw Error("CHAT_TIMELINE_BUSY");
   if(!s.hasOlder)return false;
   s.loading=true;try{const result=await s.adapter.loadOlder();if(!current(s))return false;ingest(s,result.rows,result.hasOlder,result.historyEnd);watch(s,result.rows.map(m=>m.id));return s.hasOlder}
   catch(e){fail(s,e);throw e}finally{s.loading=false}
  },
  observeVisible(ids){
   const s=active;if(!s?.received||!foreground()||!Array.isArray(ids))return false;
   try{const cursor=s.coverage.observe(ids,{foreground:true});return cursor?s.progress.observe(cursor,{visible:true,contiguous:true}):false}
   catch(e){fail(s,e);return false}
  },
  async flushRead(){const s=active;if(!s?.received||!foreground())return false;return s.progress.flush()},
  retryRead(){const s=active;if(s?.received&&foreground())s.progress.retry()},
  close(){closed=true;generation++;stop()}
 };
}
