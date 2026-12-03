// Candidate-only homepage integration. No production import or backend credential.
// Caller supplies the existing authenticated trip room and authorized room opener.
import {mountChatEntry} from "./chat-entry.mjs";
export function mountHomeChat({doc=document,getRoom,openRoom,onError=()=>{}}){
 if(typeof getRoom!=="function"||typeof openRoom!=="function")throw Error("CHAT_HOME_CONTEXT");
 const win=doc.defaultView;
 if(!win||!doc.body)throw Error("CHAT_HOME_CONTEXT");
 let bell=null;
 const host=doc.createElement("div");
 host.id="voyageHomeChatHost";host.style.cssText="position:fixed;z-index:1100;top:calc(env(safe-area-inset-top,0px) + 9px)";
 doc.body.append(host);
 let active=null,controller=null,opening=false,disposed=false,generation=0;
 const roomId=r=>r&&typeof r.id==="string"&&r.id?r.id:null;
 const identity=r=>roomId(r)&&typeof r.memberId==="string"&&r.memberId?r.id+"\u0000"+r.memberId:null;
 const same=(a,b)=>identity(a)===identity(b)&&b?.authorized===true;
 const entry=mountChatEntry({host,onOpen:async()=>{
  if(disposed||opening||controller)return;
  const room=getRoom();if(!identity(room)||room.authorized!==true)return;
  const gen=generation;opening=true;let closed=false;
  const tab=doc.body.dataset.tab,position={left:win.scrollX,top:win.scrollY};
  const restore=()=>{if(!disposed&&gen===generation&&tab===doc.body.dataset.tab&&same(room,getRoom()))win.scrollTo({...position,behavior:"instant"})};
  try{
   const next=await openRoom(room,()=>{closed=true;if(gen===generation)controller=null;restore();win.requestAnimationFrame(restore)});
   if(disposed||closed||gen!==generation||!same(room,getRoom()))await next?.close?.();
   else controller=next;
  }catch(e){if(!disposed&&gen===generation)onError("聊天室暫時無法連線；原旅行資料不受影響");}
  finally{opening=false;}
 }});
 const button=host.querySelector("button");
 if(button){button.style.minHeight="40px";button.style.fontSize="14px";button.style.fontWeight="800";}
 function refresh(){
  if(disposed)return;
  const room=getRoom(),id=roomId(room),scope=identity(room);
  if(scope!==active||room?.authorized!==true){
   generation++;active=scope;entry.setBadge("");
   if(controller){const previous=controller;controller=null;void Promise.resolve(previous.close()).catch(()=>{});}
  }
  const shown=Boolean(scope&&room.authorized===true);
  host.hidden=!shown;
  const nextBell=doc.getElementById("voyageActivityBell");
  if(nextBell!==bell){if(bell)resize?.unobserve(bell);bell=nextBell;if(bell)resize?.observe(bell);}
  const rect=bell?.getBoundingClientRect();
  host.style.right=(rect?.width>0?Math.max(12,win.innerWidth-rect.left+8):12)+"px";
 }
 const watcher=new win.MutationObserver(refresh);
 // The existing travel bell is created lazily, including when its network response arrives after chat readiness.
 watcher.observe(doc.body,{childList:true,attributes:true,attributeFilter:["data-tab"]});
 const resize=typeof win.ResizeObserver==="function"?new win.ResizeObserver(refresh):null;
 const change=()=>refresh();
 win.addEventListener("resize",change);doc.addEventListener("voyage-trip-changed",change);
 refresh();
 return {refresh,setBadge(roomId,memberId,value){const room=getRoom();if(!disposed&&active===identity(room)&&room?.id===roomId&&room?.memberId===memberId&&room.authorized===true)entry.setBadge(value);},async dispose(){
  if(disposed)return;disposed=true;generation++;watcher.disconnect();resize?.disconnect();win.removeEventListener("resize",change);doc.removeEventListener("voyage-trip-changed",change);entry.dispose();host.remove();const previous=controller;controller=null;await previous?.close?.();
 }};
}
