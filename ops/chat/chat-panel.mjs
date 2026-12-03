// Isolated VOYAGE chat panel. Not loaded by the production entry. Requires authenticated core and server-authorized name resolver.
import {splitPlainChatText,unreadState,readDetails,compareCursor} from "./read-state.mjs";
import {bindMessageGestures} from "./message-gestures.mjs";
export const splitChatText=splitPlainChatText;
// Only complete coverage of an immutable message bubble counts as visible.
// Long messages may be viewed in consecutive portions; resize resets partial evidence.
export function createBubbleVisibility(){
 const partial=new Map();
 return {observe(samples){
  const complete=[];
  for(const s of samples){
   if(!s||typeof s.id!=="string"||!Number.isFinite(s.height)||s.height<=0||!Number.isFinite(s.width)||s.width<=0||!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.end<=s.start)continue;
   // CSS layout and integer scroll offsets can differ by a fractional pixel in WebKit.
   // Only tolerate a single CSS pixel at the outer edges; never bridge interior gaps.
   const clippedStart=Math.max(0,s.start),clippedEnd=Math.min(s.height,s.end);if(clippedEnd<=clippedStart)continue;
   const start=clippedStart<=1?0:clippedStart,end=s.height-clippedEnd<=1?s.height:clippedEnd;
   let p=partial.get(s.id);if(!p||p.height!==s.height||p.width!==s.width)p={height:s.height,width:s.width,ranges:[]};
   const ranges=[...p.ranges,[start,end]].sort((a,b)=>a[0]-b[0]),joined=[];
   for(const x of ranges){const prev=joined.at(-1);if(prev&&x[0]<=prev[1])prev[1]=Math.max(prev[1],x[1]);else joined.push([...x])}
   p.ranges=joined;partial.set(s.id,p);
   if(joined.length===1&&joined[0][0]<=0&&joined[0][1]>=s.height){complete.push(s.id);partial.delete(s.id)}
  }
  return complete;
 },clear(){partial.clear()}};
}

export function mountChatPanel({host,core,uid,roomName,resolveName=()=> "旅伴",onLoadOlder,onClose=()=>{},onSend=()=>{},onMutate,onVisibleIds=()=>{},getMembers=()=>[],getReceipts=()=>new Map(),initialRead=null,getReadCursor=()=>initialRead,receiptsReady=()=>true,hasGap=()=>true,timelineReady=()=>true}){
 if(!host||!core||typeof uid!=="string")throw Error("CHAT_PANEL_CONTEXT");
 const doc=host.ownerDocument;
 const e=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const root=e("section","vc-panel"),style=e("style");root.setAttribute("role","dialog");root.setAttribute("aria-label","旅伴聊天室");root.setAttribute("aria-modal","true");style.textContent=`
 .vc-panel{position:fixed;inset:auto;top:var(--vc-top,0px);left:var(--vc-left,0px);width:var(--vc-width,100%);height:var(--vc-height,100dvh);box-sizing:border-box;z-index:2147483000;display:flex;flex-direction:column;min-height:0;background:var(--card,#fff);color:var(--ink,#27324c);border:1px solid var(--line,#eae3dc);border-radius:0;overflow:hidden;font:inherit}.vc-unread{display:flex;align-items:center;gap:8px;color:var(--muted,#777e98);font-size:12px;margin:14px 0}.vc-unread:before,.vc-unread:after{content:"";height:1px;flex:1;background:#b4c3dc}.vc-read-detail{padding:12px;border:1px solid var(--line,#eae3dc);border-radius:12px;max-width:90%;background:var(--card,#fff);font-size:12px;white-space:pre-wrap}.vc-panel .vc-read-count{padding:1px 4px;font-size:11px;background:transparent;color:var(--muted,#777e98)}.vc-panel .vc-head{padding-top:max(14px,env(safe-area-inset-top))}
 .vc-panel *{box-sizing:border-box}.vc-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line,#eae3dc)}.vc-heading{flex:1;min-width:0}.vc-heading strong{display:block;overflow-wrap:anywhere}.vc-caption,.vc-meta,.vc-status{font-size:12px;color:var(--muted,#777e98)}
 .vc-panel button{font:inherit;cursor:pointer;border:0;border-radius:12px;padding:8px 12px;color:var(--ink,#27324c);background:var(--soft,#f0f0fa)}.vc-panel button:disabled{opacity:.5;cursor:default}.vc-panel button:focus-visible,.vc-panel textarea:focus-visible{outline:2px solid var(--blue,#4469dd)}
 .vc-scroll{flex:1;min-height:0;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;padding:10px 12px;background:linear-gradient(160deg,#edf2fb88,#faf2e988)}.vc-older{display:block;margin:0 auto 8px}.vc-msg{display:flex;flex-direction:column;align-items:flex-start;margin:7px 0;max-width:100%}.vc-msg.mine{align-items:flex-end}.vc-bubble{max-width:85%;background:#fff;border:1px solid var(--line,#eae3dc);border-radius:4px 17px 17px 17px;padding:9px 12px;white-space:pre-wrap;overflow-wrap:anywhere;color:#27324c}.mine .vc-bubble{background:#e2eaff;border-color:#d3def8;border-radius:17px 4px 17px 17px}.vc-bubble a{color:#2453b2;text-decoration:underline;overflow-wrap:anywhere}.vc-meta{margin:2px 2px}.vc-quote{border-left:3px solid #8ca6d9;padding:3px 7px;margin-bottom:5px;font-size:12px;white-space:normal;overflow:hidden}.vc-composer{padding:10px 12px max(10px,env(safe-area-inset-bottom));border-top:1px solid var(--line,#eae3dc)}.vc-inputrow{display:flex;align-items:flex-end;gap:8px}.vc-inputrow textarea{flex:1;min-width:0;resize:none;max-height:110px;min-height:44px;border:1px solid var(--line,#eae3dc);border-radius:14px;padding:9px;font:inherit;font-size:16px;background:var(--card,#fff);color:inherit}.vc-panel .vc-send{background:var(--blue,#4469dd);color:#fff;min-height:44px}.vc-status{min-height:18px;margin-bottom:4px}.vc-limit{font-size:11px;color:var(--muted,#777e98);text-align:right}.vc-limit[data-over=true]{color:#a33b33}.vc-empty{text-align:center;color:var(--muted,#777e98);padding:36px 0;font-size:13px}.vc-replybar{display:flex;align-items:center;gap:8px;margin-bottom:6px}.vc-replybar span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vc-new{position:absolute;right:14px;bottom:8px;z-index:2;box-shadow:0 2px 10px #26334c33}.vc-feed-wrap{position:relative;display:flex;flex:1;min-height:0;flex-direction:column}.vc-panel [hidden]{display:none!important}.vc-bubble[data-vc-swipe]{position:relative}.vc-bubble[data-vc-swipe=ready]::after{content:"↶";position:absolute;left:100%;top:35%;padding-left:8px;color:#4469dd}.vc-menu{display:flex;gap:5px;flex-wrap:wrap;padding:6px;background:var(--card,#fff);border:1px solid var(--line,#eae3dc);border-radius:12px;box-shadow:0 3px 12px #27324c18;max-width:100%}.vc-panel .vc-menu button{font-size:14px;min-height:40px}.vc-bubble:focus-visible{outline:2px solid var(--blue,#4469dd)}.vc-panel .vc-quote{display:block;text-align:left;max-width:100%}.vc-highlight{outline:2px solid #8ca6d9;border-radius:9px}.vc-scroll{overscroll-behavior-x:contain}`;
 const head=e("header","vc-head"),heading=e("div","vc-heading");
 heading.append(e("strong","",String(roomName||"旅伴聊天室")),e("div","vc-caption","旅伴聊天室 · 文字、Emoji、網址"));
 const close=e("button","","‹ 返回");close.type="button";head.append(close,heading);
 const scroller=e("div","vc-scroll");scroller.setAttribute("role","log");scroller.setAttribute("aria-label","聊天訊息");scroller.setAttribute("aria-live","polite");
 const older=e("button","vc-older","載入更早訊息");older.type="button";older.hidden=!onLoadOlder;
 const feed=e("div","");scroller.append(older,feed);const feedWrap=e("div","vc-feed-wrap"),newer=e("button","vc-new","↓ 新訊息");newer.type="button";newer.hidden=true;feedWrap.append(scroller,newer);
 const composer=e("form","vc-composer"),status=e("div","vc-status",""),replybar=e("div","vc-replybar"),replyText=e("span",""),cancel=e("button","","取消回覆");cancel.type="button";replybar.append(replyText,cancel);replybar.hidden=true;
 const inputrow=e("div","vc-inputrow"),input=e("textarea","","");input.rows=1;input.placeholder="輸入訊息或貼上網址…";input.setAttribute("aria-label","訊息");input.maxLength=4000; // UTF-16 ceiling; enforce 2000 Unicode code points below without cutting emoji.
 const send=e("button","vc-send","送出");send.type="submit";inputrow.append(input,send);const limit=e("div","vc-limit");limit.hidden=true;limit.setAttribute("aria-live","polite");composer.append(replybar,status,inputrow,limit);root.append(style,head,feedWrap,composer);host.append(root);
 let reply=null,editing=null,draftBeforeEdit="",activeMenu=null,highlightTimer,gestureCleanup=[],closed=false,working=false,firstRender=true,openDetails=null;const oldOverflow=doc.body.style.overflow;doc.body.style.overflow="hidden";const win=doc.defaultView,visibility=createBubbleVisibility();let visibleTimer=null,viewportFrame=null,knownLatest=null,unseenArrival=0;
 const countText=()=>Array.from(input.value).length;
 function updateLimit(){const count=countText();limit.hidden=count<1800;limit.textContent=count+" / 2000";limit.dataset.over=String(count>2000);send.disabled=working||count>2000;}
 input.addEventListener("input",updateLimit);
 function scrollAnchor(){const box=scroller.getBoundingClientRect();const rows=[...feed.children].filter(n=>n.dataset.vcRowId);const row=rows.find(n=>n.getBoundingClientRect().bottom>box.top+1);return {near:scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<64,top:scroller.scrollTop,id:row?.dataset.vcRowId,offset:row?row.getBoundingClientRect().top-box.top:0};}
 function restoreAnchor(a,forceBottom=false){if(forceBottom||a.near){scroller.scrollTop=scroller.scrollHeight;return;}const row=[...feed.children].find(n=>n.dataset.vcRowId===a.id);if(row)scroller.scrollTop+=row.getBoundingClientRect().top-scroller.getBoundingClientRect().top-a.offset;else scroller.scrollTop=a.top;}
 function resizeViewport(){viewportFrame=null;if(closed)return;const a=scrollAnchor(),v=win.visualViewport;const h=v?.height??win.innerHeight,w=v?.width??win.innerWidth;if(h>0&&w>0){root.style.setProperty("--vc-height",h+"px");root.style.setProperty("--vc-width",w+"px");root.style.setProperty("--vc-top",(v?.offsetTop??0)+"px");root.style.setProperty("--vc-left",(v?.offsetLeft??0)+"px");restoreAnchor(a);resetScan();}}
 function queueViewport(){if(viewportFrame===null&&!closed)viewportFrame=win.requestAnimationFrame(resizeViewport);}
 send.addEventListener("pointerdown",ev=>{if(doc.activeElement===input)ev.preventDefault()});
 const cancelScan=()=>{if(visibleTimer!==null){win.clearTimeout(visibleTimer);visibleTimer=null}};
 function scan(){
  visibleTimer=null;if(closed||!root.isConnected||doc.visibilityState!=="visible"||!doc.hasFocus())return;
  const clip=scroller.getBoundingClientRect(),vv=win.visualViewport;
  const top=Math.max(clip.top,0,vv?.offsetTop??0),bottom=Math.min(clip.bottom,win.innerHeight,(vv?.offsetTop??0)+(vv?.height??win.innerHeight));
  const left=Math.max(clip.left,0,vv?.offsetLeft??0),right=Math.min(clip.right,win.innerWidth,(vv?.offsetLeft??0)+(vv?.width??win.innerWidth));
  if(bottom<=top||right<=left)return;
  const samples=[];for(const bubble of feed.querySelectorAll("[data-vc-message-id]")){
   const b=bubble.getBoundingClientRect();if(b.width<=0||b.height<=0||b.left<left||b.right>right||b.bottom<=top||b.top>=bottom)continue;
   samples.push({id:bubble.dataset.vcMessageId,height:b.height,width:b.width,start:Math.max(top,b.top)-b.top,end:Math.min(bottom,b.bottom)-b.top});
  }
  const ids=visibility.observe(samples);if(ids.length)onVisibleIds(ids);
 }
 function scheduleScan(){cancelScan();if(!closed&&doc.visibilityState==="visible")visibleTimer=win.setTimeout(scan,300)}
 function resetScan(){visibility.clear();scheduleScan()}
 function updateNewer(){newer.hidden=unseenArrival===0;newer.textContent=unseenArrival?"↓ "+unseenArrival+" 則新訊息":"↓ 新訊息";}
 function onScroll(){if(scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<64){unseenArrival=0;updateNewer();}scheduleScan()}
 newer.addEventListener("click",()=>{unseenArrival=0;updateNewer();scroller.scrollTop=scroller.scrollHeight;scheduleScan()});
 scroller.addEventListener("scroll",onScroll,{passive:true});doc.addEventListener("visibilitychange",resetScan);win.addEventListener("focus",scheduleScan);win.addEventListener("blur",resetScan);win.addEventListener("resize",queueViewport);win.visualViewport?.addEventListener("resize",queueViewport);win.visualViewport?.addEventListener("scroll",queueViewport);
 const cleanup=()=>{gestureCleanup.forEach(fn=>fn());win.clearTimeout(highlightTimer);cancelScan();visibility.clear();scroller.removeEventListener("scroll",onScroll);doc.removeEventListener("visibilitychange",resetScan);win.removeEventListener("focus",scheduleScan);win.removeEventListener("blur",resetScan);win.removeEventListener("resize",queueViewport);win.visualViewport?.removeEventListener("resize",queueViewport);win.visualViewport?.removeEventListener("scroll",queueViewport);if(viewportFrame!==null)win.cancelAnimationFrame(viewportFrame);doc.body.style.overflow=oldOverflow;root.remove()};
 const setReply=m=>{if(editing)return;reply=m?.id??null;replyText.textContent=m?"回覆："+resolveName(m.senderId)+"｜"+m.text.slice(0,150):"";replybar.hidden=!m};
 function selectReply(m){activeMenu?.remove();activeMenu=null;setReply(m);input.focus({preventScroll:true})}
 function edit(m){
  setReply(null);draftBeforeEdit=input.value;editing=m;input.value=m.text;
  replyText.textContent="編輯訊息";replybar.hidden=false;input.focus({preventScroll:true});updateLimit();
 }
 function cancelMode(){
  if(editing){editing=null;input.value=draftBeforeEdit;draftBeforeEdit="";updateLimit()}
  setReply(null);
 }
 async function mutate(m,kind,text){
  try{await onMutate({kind,id:m.id,expectedRevision:m.revision??0,text});render({preserve:true});return true}
  catch(error){setStatus(error?.message==="CHAT_EDIT_CONFLICT"?"其他裝置已修改這則訊息，請重新開啟編輯。":"未能儲存訊息變更，請重試。");return false}
 }
 function menuFor(wrap,m,mine){
  activeMenu?.remove();
  const menu=e("div","vc-menu");menu.setAttribute("role","group");menu.setAttribute("aria-label","訊息選單");
  const action=(name,fn)=>{const b=e("button","",name);b.type="button";b.onclick=()=>{menu.remove();activeMenu=null;fn()};menu.append(b)};
  action("回覆",()=>selectReply(m));
  action("複製",()=>{if(!win.navigator.clipboard){setStatus("此瀏覽器無法使用剪貼簿");return}void win.navigator.clipboard.writeText(m.text).catch(()=>setStatus("無法複製訊息"))});
  if(mine&&onMutate){
   action("編輯",()=>edit(m));
   action("收回",()=>{if(win.confirm("收回這則訊息？"))void mutate(m,"retract")});
  }
  action("關閉",()=>{});
  wrap.append(menu);activeMenu=menu;
 }
 let jumping=false;
 async function jumpTo(id){
  if(jumping||closed)return;
  jumping=true;
  try{
   const find=()=>[...feed.children].find(row=>row.dataset.vcRowId===id);
   let row=find(),more=true;
   while(!row&&more!==false&&!closed&&onLoadOlder){
    const before=core.snapshot().messages.length;
    more=await onLoadOlder();render({preserve:true});row=find();
    if(!row&&core.snapshot().messages.length===before)break;
   }
   if(!row){setStatus("目前無法載入原始訊息");return}
   row.scrollIntoView({block:"center"});row.classList.add("vc-highlight");
   win.clearTimeout(highlightTimer);highlightTimer=win.setTimeout(()=>row.classList.remove("vc-highlight"),1400);
  }catch{setStatus("無法跳到原始訊息，請稍後重試")}
  finally{jumping=false}
 }
 const time=m=>new Date(m.serverTime??m.clientTime).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit",hour12:false});
 function render({bottom=false,preserve=false}={}){
  if(closed)return;
  const anchor=scrollAnchor();
  const snap=core.snapshot(),known=new Map(snap.messages.map(m=>[m.id,m]));
  if(reply&&known.has(reply)){const target=known.get(reply);if(target.retracted)setReply(null);else setReply(target)}
  const confirmed=snap.messages.filter(m=>Number.isSafeInteger(m.at));const ready=timelineReady(),cursor=getReadCursor(),unread=unreadState(confirmed,cursor,uid,hasGap());const latest=confirmed.at(-1);if(ready&&latest&&(!knownLatest||compareCursor(latest,knownLatest)>0)){if(knownLatest&&!anchor.near)unseenArrival+=confirmed.filter(m=>m.senderId!==uid&&compareCursor(m,knownLatest)>0).length;knownLatest={id:latest.id,at:latest.at};}const rows=[...snap.messages,...snap.pending.filter(m=>!known.has(m.id))];gestureCleanup.forEach(fn=>fn());gestureCleanup=[];activeMenu=null;feed.replaceChildren();let marker=null;
  if(!rows.length)feed.append(e("div","vc-empty","和旅伴打聲招呼吧 👋"));
  for(const m of rows){
   const mine=m.senderId===uid,isPending=!known.has(m.id),wrap=e("article","vc-msg"+(mine?" mine":"")),bubble=e("div","vc-bubble");
   wrap.dataset.vcRowId=m.id;
   if(ready&&m.id===unread.firstId){marker=e("div","vc-unread",unread.exact?"以下為未讀訊息":"以下為已載入的未讀訊息（較早訊息待載入）");feed.append(marker)}
   if(!mine)wrap.append(e("div","vc-meta",resolveName(m.senderId)));
   if(m.replyTo&&!m.retracted){const q=known.get(m.replyTo),quote=e("button","vc-quote",q?.retracted?"訊息已收回":q?resolveName(q.senderId)+"："+q.text.slice(0,100):"回覆較早的訊息");quote.type="button";quote.onclick=()=>void jumpTo(m.replyTo);bubble.append(quote)}
   if(m.retracted)bubble.textContent=resolveName(m.senderId)+" 已收回一則訊息";
   for(const p of m.retracted?[]:splitChatText(m.text)){let u;try{if(p.href)u=new URL(p.href)}catch{}if(u&&["http:","https:"].includes(u.protocol)&&!u.username&&!u.password){const a=e("a","",p.text);a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";bubble.append(a)}else bubble.append(doc.createTextNode(p.text))}
   if(!isPending&&Number.isSafeInteger(m.at))bubble.dataset.vcMessageId=m.id;
   wrap.append(bubble,e("div","vc-meta",time(m)+(isPending?" · 待傳送":m.revision&&!m.retracted?" · 已編輯":"")));
   if(mine&&!isPending&&Number.isSafeInteger(m.at)){const detail=readDetails(m,getMembers(),getReceipts());const button=e("button","vc-read-count",receiptsReady()?"已讀 "+detail.read.length:"已讀確認中");button.type="button";button.setAttribute("aria-expanded",String(openDetails===m.id));button.addEventListener("click",()=>{openDetails=openDetails===m.id?null:m.id;render()});wrap.append(button);if(openDetails===m.id&&receiptsReady())wrap.append(e("div","vc-read-detail","已讀："+(detail.read.map(x=>x.name).join("、")||"尚無")+"\n尚未確認已讀："+(detail.unread.map(x=>x.name).join("、")||"無")))}
   if(!isPending&&!m.retracted){
    gestureCleanup.push(bindMessageGestures(bubble,{reply:()=>selectReply(m),menu:()=>menuFor(wrap,m,mine)}));
   }
   feed.append(wrap);
  }
  if(firstRender&&ready&&marker){scroller.scrollTop+=marker.getBoundingClientRect().top-scroller.getBoundingClientRect().top-8}else if(firstRender&&ready&&cursor){const last=[...feed.children].find(n=>n.dataset.vcRowId===cursor.id);if(last)scroller.scrollTop+=last.getBoundingClientRect().top-scroller.getBoundingClientRect().top-8;else restoreAnchor(anchor,bottom)}else if(preserve){restoreAnchor({...anchor,near:false})}else restoreAnchor(anchor,bottom);
  if(ready)firstRender=false;
  if(scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<64)unseenArrival=0;
  updateNewer();
  scheduleScan();
  // Only the session controller may certify contiguous coverage; never advance from render or scroll-to-bottom alone.
 }
 const setStatus=s=>{if(!closed)status.textContent=String(s)};
 cancel.addEventListener("click",cancelMode);
 close.addEventListener("click",()=>{if(!closed){closed=true;cleanup();onClose()}});
 composer.addEventListener("submit",async ev=>{ev.preventDefault();if(working||closed)return;if(countText()>2000){setStatus("單則訊息最多 2,000 字元，請分段傳送。");updateLimit();return}working=true;send.disabled=true;try{if(editing){if(await mutate(editing,"edit",input.value)){cancelMode();render({preserve:true})}return}await core.enqueue(input.value,reply);input.value="";setReply(null);updateLimit();render({bottom:true});setStatus("已加入待傳送");await onSend();render()}catch{setStatus("未能儲存或傳送，請確認待傳送訊息後重試。")}finally{working=false;updateLimit()}});
 older.addEventListener("click",async()=>{if(older.disabled||closed)return;older.disabled=true;try{const more=await onLoadOlder();older.hidden=more===false;render({preserve:true})}catch{setStatus("無法載入較早訊息，請稍後再試。")}finally{older.disabled=false}});
 resizeViewport();updateLimit();render({bottom:true});
 return {render,setStatus,dispose(){if(!closed){closed=true;cleanup()}}};
}
