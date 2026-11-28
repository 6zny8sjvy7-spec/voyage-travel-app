// VOYAGE low-storage chat read state. No message-per-reader receipts. Not production wired.
// at: exact Firestore timestamp in microseconds; id breaks ties. Client visibility is best-effort, not proof of human reading.
// A server-verified durable cursor is required; never advance across an unloaded gap.
export function cursorOf(m){
 if(!m||typeof m.id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(m.id)||!Number.isSafeInteger(m.at)||m.at<0)throw Error("CHAT_CURSOR_INVALID");
 return {id:m.id,at:m.at};
}
export function compareCursor(a,b){
 if(!a&&!b)return 0;if(!a)return -1;if(!b)return 1;
 a=cursorOf(a);b=cursorOf(b);return a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0);
}
export function readDetails(message,members,receipts){
 const c=cursorOf(message),seen=new Set(),read=[],unread=[];
 for(const member of members){
  if(!member||typeof member.id!=="string"||member.id===message.senderId||seen.has(member.id))continue;
  seen.add(member.id);const receipt=receipts.get(member.id);
  (receipt&&compareCursor(receipt,c)>=0?read:unread).push({id:member.id,name:String(member.name||"旅伴")});
 }
 return {read,unread};
}
export function unreadState(rows,cursor,uid,hasGap=false){
 const unread=rows.filter(m=>m.senderId!==uid&&compareCursor(m,cursor)>0).sort(compareCursor);
 return {firstId:unread[0]?.id??null,count:unread.length,hasUnread:unread.length>0||hasGap,exact:!hasGap,label:hasGap?(unread.length?String(unread.length)+"+":"•"):unread.length?String(unread.length):""};
}
export function createReadProgress({initial=null,write,delayMs=2500,schedule=(fn,ms)=>setTimeout(fn,ms),cancel=t=>clearTimeout(t)}){
 if(typeof write!=="function")throw Error("CHAT_READ_WRITER_REQUIRED");
 let confirmed=initial?cursorOf(initial):null,target=confirmed,timer=null,flight=null,closed=false;
 function arm(){if(!closed&&timer===null&&!flight&&compareCursor(target,confirmed)>0)timer=schedule(()=>{timer=null;flush().catch(()=>{})},delayMs)}
 function observe(cursor,{visible=false,contiguous=false}={}){
  if(closed||!visible||!contiguous)return false;
  cursor=cursorOf(cursor);if(compareCursor(cursor,target)<=0)return false;target=cursor;arm();return true;
 }
 function flush(){
  if(closed)return Promise.resolve(false);
  if(flight)return flight;
  if(timer!==null){cancel(timer);timer=null}
  if(compareCursor(target,confirmed)<=0)return Promise.resolve(false);
  const attempted={...target};
  flight=Promise.resolve().then(()=>write(attempted)).then(result=>{
   const ack=cursorOf(result);if(compareCursor(ack,attempted)<0)throw Error("CHAT_READ_ACK_INVALID");
   if(compareCursor(ack,confirmed)>0)confirmed=ack;
   if(compareCursor(ack,target)>0)target=ack;
   return true;
  }).finally(()=>{flight=null;if(!closed&&compareCursor(target,confirmed)>0&&compareCursor(confirmed,attempted)>=0)arm()});
  return flight;
 }
 return {observe,flush,retry:arm,state:()=>({confirmed:confirmed&&{...confirmed},target:target&&{...target}}),close(){closed=true;if(timer!==null)cancel(timer);timer=null}};
}
export function splitPlainChatText(value){
 const text=String(value??"");const parts=[];let pos=0;
 // Conservative ASCII URL token; raw CJK/emoji stay plain text. Encoded URLs remain intact.
 for(const m of text.matchAll(/https?:\/\/[A-Za-z0-9._~:/?#\[\]@!$&()*+,;=%-]+/gi)){
  const raw=m[0].replace(/[,.!?;)\]}]+$/g,"");
  if(!/^https?:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:[/?#]|$)/i.test(raw))continue;
  const authority=raw.split("/")[2].split(/[?#]/)[0];if(authority.includes("@")||authority.includes("%"))continue;
  if(m.index>pos)parts.push({text:text.slice(pos,m.index)});
  parts.push({text:raw,href:raw});pos=m.index+raw.length;
 }
 if(pos<text.length)parts.push({text:text.slice(pos)});
 return parts;
}
