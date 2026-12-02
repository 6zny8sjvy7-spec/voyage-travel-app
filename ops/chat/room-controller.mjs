// Isolated room lifecycle. No production wiring or travel mutations.
// Factories receive only the authorized room identity. No auth tokens exposed to UI.
export async function openRoomController({session,openStorage,makeCore,makeTimeline,makeAdapter,makeReaders,mount,roomId,foreground,isOnline,onStatus=()=>{},onClose=()=>{}}){
 if(!session||[openStorage,makeCore,makeTimeline,makeAdapter,makeReaders,mount,foreground,isOnline].some(f=>typeof f!=="function"))throw Error("CHAT_ROOM_CONTEXT");
 let closed=false,closing=null,lease,storage,core,panel,timeline,readers,receiptMap=new Map(),receiptReady=false,readerFailed=false,connected=false,epoch=0,connecting=null,flushing=null,mutating=null,mutations=[];
 const status=s=>{if(!closed){panel?.setStatus(s);onStatus(s)}};
 const render=()=>{if(!closed)panel?.render()};
 const check=()=>{if(closed)throw Error("CHAT_ROOM_CLOSED")};
 const guard=gen=>!closed&&gen===epoch;
 function disconnect(){
  epoch++;connected=false;timeline?.close();timeline=null;readers?.close();readers=null;receiptReady=false;readerFailed=false;receiptMap=new Map();render();
 }
 async function authorize(){
  check();const next=await session.ensure();check();
  if(next.roomId!==roomId||!next.uid||!Array.isArray(next.members)||lease&&next.uid!==lease.uid)throw Error("CHAT_ROOM_IDENTITY");
  return next;
 }
 function rosterKey(l){return JSON.stringify(l.members.map(m=>[m.id,m.name]).sort((a,b)=>a[0].localeCompare(b[0])))}
 async function flushChanges(){
  if(mutating)return mutating;
  if(!connected||!isOnline()||!mutations.length)return false;
  mutating=(async()=>{
   while(!closed&&connected&&isOnline()&&mutations.length){
    const pending=mutations[0], next=await authorize();
    const adapter=makeAdapter({roomId,uid:next.uid,nickname:next.nickname});
    try{
     const row=await adapter.mutate(pending);
     if(closed)return false;
     core.merge([row]);
    }catch(error){
     if(!["CHAT_EDIT_CONFLICT","CHAT_EDIT_DENIED"].includes(error?.message))return false;
     status("其他裝置已變更這則訊息；連線後顯示伺服器的最新狀態。");
    }finally{adapter.close()}
    if(closed)return false;
    await storage.saveMutations(mutations.slice(1));mutations=mutations.slice(1);render();
   }
   return true;
  })().finally(()=>{mutating=null});
  return mutating;
 }
 async function queueChange(change){
  check();
  const original=core.snapshot().messages.find(m=>m.id===change.id);
  if(!original||original.senderId!==lease.uid||original.retracted||(original.revision??0)!==change.expectedRevision)throw Error("CHAT_EDIT_CONFLICT");
  if(!storage.saveMutations||mutating||mutations.some(x=>x.id===change.id))throw Error("CHAT_CHANGE_PENDING");
  const operation=change.kind==="retract"?{id:change.id,kind:change.kind,expectedRevision:change.expectedRevision}:change;
  await storage.saveMutations([...mutations,operation]);mutations=[...mutations,operation];
  status("訊息變更待同步");void flushChanges().catch(()=>{});
 }
 async function flush(){
  check();if(flushing)return flushing;
  if(!isOnline()||!connected){status("離線或尚未連線；訊息保留待傳送");return false}
  flushing=(async()=>{
   await flushChanges();
   while(!closed&&connected&&isOnline()){
    const result=await core.flushOne();
    if(closed)return false;
    render();
    if(result.state==="empty"){status("訊息已同步");return true}
    if(result.state!=="confirmed"){status("訊息保留待傳送，連線恢復後重試");return false}
   }
   return false;
  })().catch(()=>{status("待傳送訊息已保留");return false}).finally(()=>{flushing=null});
  return flushing;
 }
 async function reconnect(){
  check();if(connecting)return connecting;
  if(!isOnline()){disconnect();status("目前離線；已儲存的訊息保留待傳送");return false}
  disconnect();const gen=epoch;
  connecting=(async()=>{
   const next=await authorize();if(!guard(gen))return false;lease=next;
   const ctx={roomId,uid:lease.uid,nickname:lease.nickname};
   readers=makeReaders({...ctx,members:lease.members,onChange:(map,ready)=>{
    if(!guard(gen))return;receiptMap=new Map(map);receiptReady=ready===true;render();
   },onError:()=>{if(guard(gen)){receiptReady=false;readerFailed=true;render();status("已讀狀態待重新確認")}}});
   timeline=makeTimeline({...ctx,core,foreground:()=>guard(gen)&&connected&&foreground(),onChange:render,onError:()=>{
    if(guard(gen)){disconnect();status("訊息連線中斷；待傳送內容已保留")}
   }});
   await readers.start();if(!guard(gen))return false;
   connected=await timeline.restart();if(!guard(gen))return false;
   if(!connected)throw Error("CHAT_ROOM_CONNECT");
   render();status("聊天室已連線");void flush();return true;
  })().catch(()=>{if(guard(gen)){disconnect();status("聊天室暫時無法連線；既有旅行不受影響")}return false}).finally(()=>{connecting=null});
  return connecting;
 }
 async function tick(){
  if(closed||connecting)return false;
  if(!isOnline()){disconnect();return false}
  if(!foreground())return false;
  if(!connected||readerFailed)return reconnect();
  try{const next=await authorize();if(rosterKey(next)!==rosterKey(lease))return reconnect();lease=next;timeline?.retryRead();return flush()}
  catch{disconnect();status("授權需重新確認；待傳送訊息已保留");return false}
 }
 function close({flushRead=false}={}){
  if(closing)return closing;
  closing=(async()=>{
   if(flushRead&&connected&&foreground()&&isOnline()&&timeline?.flushRead){let timeout;try{await Promise.race([timeline.flushRead(),new Promise(resolve=>{timeout=setTimeout(resolve,1800)})])}catch{}finally{clearTimeout(timeout)}}
   closed=true;epoch++;connected=false;
   try{timeline?.close()}finally{timeline=null}
   try{readers?.close()}finally{readers=null}
   panel?.dispose();core?.close();
   try{await storage?.close()}finally{try{await session.close()}finally{onClose()}}
  })();return closing;
 }
 try{
  lease=await authorize();storage=await openStorage({roomId,uid:lease.uid});
  core=makeCore({scope:roomId,uid:lease.uid,storage,transport:{async send(m){
   const next=await authorize();if(!connected||!isOnline())throw Error("CHAT_OFFLINE");
   const a=makeAdapter({roomId,uid:next.uid,nickname:next.nickname});
   try{return await a.send(m)}finally{a.close()}
  }}});
  await core.load();mutations=await storage.loadMutations?.()??[];check();
  panel=mount({core,uid:lease.uid,resolveName:id=>lease.members.find(m=>m.id===id)?.name||"旅伴",
   getMembers:()=>lease.members.map(m=>({...m})),getReceipts:()=>new Map(receiptMap),receiptsReady:()=>receiptReady,
   getReadCursor:()=>timeline?.state().confirmed??null,hasGap:()=>timeline?.state().gap??true,timelineReady:()=>timeline?.state().ready===true,
   onVisibleIds:ids=>timeline?.observeVisible(ids),onLoadOlder:()=>{if(!timeline)throw Error("CHAT_OFFLINE");return timeline.loadOlder()},
   onSend:flush,onMutate:storage.saveMutations?queueChange:undefined,onClose:()=>{void close({flushRead:true})}});
  await reconnect();return {tick,reconnect,disconnect,close,flush,state:()=>({connected,receiptReady,pending:closed?null:core.snapshot().pending.length,closed})};
 }catch(e){await close();throw e}
}
