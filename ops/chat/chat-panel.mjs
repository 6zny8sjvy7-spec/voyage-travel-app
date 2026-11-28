// Isolated VOYAGE chat panel. Not loaded by the production entry. Requires authenticated core and server-authorized name resolver.
export function splitChatText(value) {
 const text=String(value??"");const parts=[];let pos=0;
 for(const m of text.matchAll(/https?:\/\/[^\s<>"'`\\]+/giu)){
  const raw=m[0].replace(/[。！？，、；：,.!?;)\]}]+$/u,"");
  if(!/^https?:\/\/[A-Za-z0-9\u0080-\uFFFF.-]+(?::[0-9]{1,5})?(?:[/?#]|$)/iu.test(raw))continue;
  const authority=raw.split("/")[2].split(/[?#]/)[0];if(authority.includes("@")||authority.includes("%"))continue;
  if(m.index>pos)parts.push({text:text.slice(pos,m.index)});
  parts.push({text:raw,href:raw});pos=m.index+raw.length;
 }
 if(pos<text.length)parts.push({text:text.slice(pos)});
 return parts;
}
export function mountChatPanel({host,core,uid,roomName,resolveName=()=> "旅伴",onLoadOlder,onClose=()=>{},onSend=()=>{},onRead=()=>{}}){
 if(!host||!core||typeof uid!=="string")throw Error("CHAT_PANEL_CONTEXT");
 const doc=host.ownerDocument;
 const e=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const root=e("section","vc-panel"),style=e("style");style.textContent=`
 .vc-panel{display:flex;flex-direction:column;min-height:360px;height:min(72dvh,720px);background:var(--card,#fff);color:var(--ink,#27324c);border:1px solid var(--line,#eae3dc);border-radius:22px;overflow:hidden;font:inherit}
 .vc-panel *{box-sizing:border-box}.vc-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line,#eae3dc)}.vc-heading{flex:1;min-width:0}.vc-heading strong{display:block;overflow-wrap:anywhere}.vc-caption,.vc-meta,.vc-status{font-size:12px;color:var(--muted,#777e98)}
 .vc-panel button{font:inherit;cursor:pointer;border:0;border-radius:12px;padding:8px 12px;color:var(--ink,#27324c);background:var(--soft,#f0f0fa)}.vc-panel button:disabled{opacity:.5;cursor:default}.vc-panel button:focus-visible,.vc-panel textarea:focus-visible{outline:2px solid var(--blue,#4469dd)}
 .vc-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px 12px;background:linear-gradient(160deg,#edf2fb88,#faf2e988)}.vc-older{display:block;margin:0 auto 8px}.vc-msg{display:flex;flex-direction:column;align-items:flex-start;margin:10px 0;max-width:100%}.vc-msg.mine{align-items:flex-end}.vc-bubble{max-width:85%;background:#fff;border:1px solid var(--line,#eae3dc);border-radius:4px 17px 17px 17px;padding:9px 12px;white-space:pre-wrap;overflow-wrap:anywhere;color:#27324c}.mine .vc-bubble{background:#e2eaff;border-color:#d3def8;border-radius:17px 4px 17px 17px}.vc-bubble a{color:#2453b2;text-decoration:underline;overflow-wrap:anywhere}.vc-meta{margin:3px 2px}.vc-panel .vc-reply{font-size:11px;padding:3px 7px}.vc-quote{border-left:3px solid #8ca6d9;padding:3px 7px;margin-bottom:5px;font-size:12px;white-space:normal;overflow:hidden}.vc-composer{padding:10px 12px max(10px,env(safe-area-inset-bottom));border-top:1px solid var(--line,#eae3dc)}.vc-inputrow{display:flex;align-items:flex-end;gap:8px}.vc-inputrow textarea{flex:1;min-width:0;resize:vertical;max-height:110px;min-height:44px;border:1px solid var(--line,#eae3dc);border-radius:14px;padding:9px;font:inherit;font-size:16px;background:var(--card,#fff);color:inherit}.vc-panel .vc-send{background:var(--blue,#4469dd);color:#fff;min-height:44px}.vc-status{min-height:18px;margin-bottom:4px}.vc-empty{text-align:center;color:var(--muted,#777e98);padding:36px 0;font-size:13px}.vc-replybar{display:flex;align-items:center;gap:8px;margin-bottom:6px}.vc-replybar span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vc-panel [hidden]{display:none!important}`;
 const head=e("header","vc-head"),heading=e("div","vc-heading");
 heading.append(e("strong","",String(roomName||"旅伴聊天室")),e("div","vc-caption","旅伴聊天室 · 文字、Emoji、網址"));
 const close=e("button","","關閉");close.type="button";head.append(heading,close);
 const scroller=e("div","vc-scroll");scroller.setAttribute("role","log");scroller.setAttribute("aria-label","聊天訊息");scroller.setAttribute("aria-live","polite");
 const older=e("button","vc-older","載入更早訊息");older.type="button";older.hidden=!onLoadOlder;
 const feed=e("div","");scroller.append(older,feed);
 const composer=e("form","vc-composer"),status=e("div","vc-status",""),replybar=e("div","vc-replybar"),replyText=e("span",""),cancel=e("button","","取消回覆");cancel.type="button";replybar.append(replyText,cancel);replybar.hidden=true;
 const inputrow=e("div","vc-inputrow"),input=e("textarea","","");input.rows=1;input.placeholder="輸入訊息或貼上網址…";input.setAttribute("aria-label","訊息");input.maxLength=4000;
 const send=e("button","vc-send","送出");send.type="submit";inputrow.append(input,send);composer.append(replybar,status,inputrow);root.append(style,head,scroller,composer);host.append(root);
 let reply=null,closed=false,working=false;
 const setReply=m=>{reply=m?.id??null;replyText.textContent=m?"回覆："+resolveName(m.senderId)+"｜"+m.text:"";replybar.hidden=!m};
 const time=m=>new Date(m.serverTime??m.clientTime).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit",hour12:false});
 function render({bottom=false,preserve=false}={}){
  if(closed)return;
  const wasNear=scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<64,oldHeight=scroller.scrollHeight,oldTop=scroller.scrollTop;
  const snap=core.snapshot(),known=new Map(snap.messages.map(m=>[m.id,m]));
  const rows=[...snap.messages,...snap.pending.filter(m=>!known.has(m.id))];feed.replaceChildren();
  if(!rows.length)feed.append(e("div","vc-empty","和旅伴打聲招呼吧 👋"));
  for(const m of rows){
   const mine=m.senderId===uid,isPending=!known.has(m.id),wrap=e("article","vc-msg"+(mine?" mine":"")),bubble=e("div","vc-bubble");
   if(!mine)wrap.append(e("div","vc-meta",resolveName(m.senderId)));
   if(m.replyTo){const q=known.get(m.replyTo);bubble.append(e("div","vc-quote",q?resolveName(q.senderId)+"："+q.text.slice(0,100):"回覆較早的訊息"))}
   for(const p of splitChatText(m.text)){let u;try{if(p.href)u=new URL(p.href)}catch{}if(u&&["http:","https:"].includes(u.protocol)&&!u.username&&!u.password){const a=e("a","",p.text);a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";bubble.append(a)}else bubble.append(doc.createTextNode(p.text))}
   wrap.append(bubble,e("div","vc-meta",time(m)+(isPending?" · 待傳送":"")));
   if(!isPending){const b=e("button","vc-reply","回覆");b.type="button";b.addEventListener("click",()=>{setReply(m);input.focus()});wrap.append(b)}
   feed.append(wrap);
  }
  if(preserve)scroller.scrollTop=oldTop+scroller.scrollHeight-oldHeight;else if(bottom||wasNear)scroller.scrollTop=scroller.scrollHeight;
  if((bottom||wasNear)&&!doc.hidden&&known.size)onRead(snap.messages.at(-1));
 }
 const setStatus=s=>{if(!closed)status.textContent=String(s)};
 cancel.addEventListener("click",()=>setReply(null));
 close.addEventListener("click",()=>{if(!closed){closed=true;root.remove();onClose()}});
 composer.addEventListener("submit",async ev=>{ev.preventDefault();if(working||closed)return;working=true;send.disabled=true;try{await core.enqueue(input.value,reply);input.value="";setReply(null);render({bottom:true});setStatus("已加入待傳送");await onSend();render({bottom:true})}catch{setStatus("未能儲存或傳送，請確認待傳送訊息後重試。")}finally{working=false;send.disabled=false}});
 older.addEventListener("click",async()=>{if(older.disabled||closed)return;older.disabled=true;try{const more=await onLoadOlder();older.hidden=more===false;render({preserve:true})}catch{setStatus("無法載入較早訊息，請稍後再試。")}finally{older.disabled=false}});
 render({bottom:true});
 return {render,setStatus,dispose(){if(!closed){closed=true;root.remove()}}};
}
