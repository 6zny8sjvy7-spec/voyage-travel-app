// Actual Chromium/WebKit DOM with a synthetic chat room. All external requests blocked.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const allowed=new Set(["chat-panel.mjs","chat-entry.mjs","read-state.mjs","message-gestures.mjs"]);
const origin="http://127.0.0.1:8765";
for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
 const browser=await engine.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin)return route.abort();
  if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px Arial,sans-serif}</style><div id="header"><button>通知</button></div><main id="host"></main>'});
  const file=u.pathname.slice(1);
  if(!allowed.has(file))return route.abort();
  return route.fulfill({contentType:"text/javascript",body:readFileSync(new URL("./"+file,import.meta.url),"utf8")});
 });
 await page.goto(origin);
 await page.evaluate(async()=>{
  const {mountChatPanel}=await import("/chat-panel.mjs"),{mountChatEntry}=await import("/chat-entry.mjs");
  const messages=[],pending=[],seen=[],sends=[],members=[{id:"a",name:"A"},{id:"b",name:"B"},{id:"c",name:"C"}];
  let read=null,ready=false,closed=0,opened=0,older=0,timelineReady=true;
  window.confirm=()=>true;
  const row=(id,senderId,text,at)=>({id,senderId,text,at,serverTime:Math.floor(at/1000),replyTo:null});
  const base=Date.now()*1000;
  messages.push(row("first","b","前面的訊息",base),row("long","b",Array(85).fill("長篇文字需要分段查看").join("\n"),base+1),row("mine","a","我發送的訊息",base+2),row("url","b","你好 😊 https://example.com/path <img src=x onerror=alert(1)> javascript:alert(1)",base+3));
  messages.at(-1).replyTo="mine";
  const core={snapshot:()=>({messages:[...messages],pending:[...pending]}),enqueue:async(text,replyTo)=>{pending.push({id:"pending"+pending.length,senderId:"a",text,replyTo,clientTime:Date.now()})}};
  const entry=mountChatEntry({host:document.querySelector("#header"),initialBadge:"3",onOpen:()=>{opened++}});
  const mount=()=>mountChatPanel({host:document.querySelector("#host"),core,uid:"a",roomName:"合成旅行",resolveName:id=>members.find(m=>m.id===id)?.name||"旅伴",onLoadOlder:async()=>{older++;return false},onClose:()=>closed++,onSend:()=>sends.push(pending.at(-1)),onMutate:async op=>{const m=messages.find(row=>row.id===op.id);if(!m||m.senderId!=="a"||(m.revision??0)!==op.expectedRevision)throw Error("CHAT_EDIT_CONFLICT");m.revision=(m.revision??0)+1;m.retracted=op.kind==="retract";m.text=m.retracted?"":op.text;},onVisibleIds:ids=>seen.push(...ids),getMembers:()=>members,getReceipts:()=>new Map([["b",{id:"url",at:base+3}]]),getReadCursor:()=>read,receiptsReady:()=>ready,hasGap:()=>false,timelineReady:()=>timelineReady});
  let panel=mount();
  window.qa={entry,get panel(){return panel},seen,sends,pending,receive(count=3,sender="c"){for(let i=0;i<count;i++){const n=messages.length;messages.push(row("new"+n,sender,"新訊息 "+n,base+n))}panel.render()},reopen(){panel.dispose();timelineReady=false;read={id:"first",at:base};panel=mount();timelineReady=true;panel.render()},stats:()=>({closed,opened,older}),markReady(){ready=true;panel.render()},markRead(){read={id:"url",at:base+3};panel.render()},scrollTo(id,offset=0){const sc=document.querySelector(".vc-scroll"),b=document.querySelector('[data-vc-message-id="'+id+'"]');sc.scrollTop+=b.getBoundingClientRect().top-sc.getBoundingClientRect().top+offset}};
 });
 let cases=0;
 const click=selector=>page.locator(selector).click();
 assert.equal(await page.getByRole("button",{name:"旅伴聊天室，有未讀訊息 3"}).count(),1);await page.getByRole("button",{name:"旅伴聊天室，有未讀訊息 3"}).evaluate(x=>x.click());assert.equal(await page.evaluate(()=>qa.stats().opened),1);cases++;
 assert.equal(await page.getByRole("dialog",{name:"旅伴聊天室"}).count(),1);
 assert.equal(await page.evaluate(()=>document.body.style.overflow),"hidden");cases++;
 await page.evaluate(()=>qa.scrollTo("first"));await page.waitForTimeout(450);
 assert.ok(await page.evaluate(()=>qa.seen.includes("first")));assert.equal(await page.evaluate(()=>qa.seen.includes("long")),false);cases++;
 const long=page.locator('[data-vc-message-id="long"]');
 const height=await long.evaluate(x=>x.getBoundingClientRect().height);
 const view=await page.locator(".vc-scroll").evaluate(x=>x.clientHeight);
 assert.ok(height>view);
 for(let offset=0;offset<height;offset+=Math.floor(view/3)){await page.evaluate(o=>qa.scrollTo("long",o),offset);await page.waitForTimeout(650)}
 await page.evaluate(o=>qa.scrollTo("long",o),Math.max(0,height-view));await page.waitForTimeout(650);
 assert.ok(await page.evaluate(()=>qa.seen.includes("long")));cases++;
 await page.evaluate(()=>qa.scrollTo("mine"));await page.getByRole("button",{name:"已讀確認中",exact:true}).click();
 assert.equal(await page.locator(".vc-read-detail").count(),0);await page.evaluate(()=>qa.markReady());
 assert.equal(await page.getByRole("button",{name:"已讀 1",exact:true}).count(),1);
 if(!(await page.locator(".vc-read-detail").count()))await page.getByRole("button",{name:"已讀 1",exact:true}).click();
 assert.match(await page.locator(".vc-read-detail").textContent(),/已讀：B/);assert.match(await page.locator(".vc-read-detail").textContent(),/尚未確認已讀：C/);cases++;
 await page.evaluate(()=>qa.markRead());assert.equal(await page.locator(".vc-unread").count(),0);cases++;
 const url=page.locator('[data-vc-message-id="url"]');assert.equal(await url.locator("a").count(),1);assert.equal(await url.locator("a").getAttribute("href"),"https://example.com/path");assert.equal(await url.locator("img").count(),0);assert.match(await url.textContent(),/javascript:alert/);cases++;
 assert.equal(await page.locator(".vc-reply").count(),0);assert.equal(await page.getByRole("button",{name:"訊息操作",exact:true}).count(),0);
 await url.focus();await url.press("Enter");await page.getByRole("group",{name:"訊息選單"}).getByRole("button",{name:"回覆",exact:true}).click();assert.match(await page.locator(".vc-replybar").textContent(),/回覆：B/);
 await page.getByRole("textbox",{name:"訊息"}).fill("測試 😊");await page.getByRole("button",{name:"送出"}).click();assert.equal(await page.evaluate(()=>qa.sends[0].replyTo),"url");assert.equal(await page.evaluate(()=>qa.pending[0].text),"測試 😊");assert.match(await page.locator(".vc-msg").last().textContent(),/待傳送/);cases++;
 // Simulate keyboard-height changes; actual iOS IME remains a separate device gate.
 const input=page.getByRole("textbox",{name:"訊息"});
 await input.fill("甲".repeat(2001));
 assert.equal(await page.getByRole("button",{name:"送出"}).isDisabled(),true);
 assert.equal(await page.locator(".vc-limit").textContent(),"2001 / 2000");
 await input.fill("😊".repeat(2000));
 assert.equal(await page.getByRole("button",{name:"送出"}).isEnabled(),true);
 assert.equal(await page.locator(".vc-limit").textContent(),"2000 / 2000");
 await input.fill("保留草稿");
 await input.focus();
 assert.equal(await input.evaluate(n=>getComputedStyle(n).fontSize),"16px");
 await page.evaluate(()=>qa.scrollTo("long",120));
 const anchorOffset=()=>page.locator('[data-vc-message-id="long"]').evaluate(b=>b.getBoundingClientRect().top-document.querySelector(".vc-scroll").getBoundingClientRect().top);
 const initialOffset=await anchorOffset();
 for(const height of [420,844,410,844,420]){
  await page.setViewportSize({width:390,height});await page.waitForTimeout(150);
  const g=await page.evaluate(()=>{
   const v=visualViewport,r=document.querySelector(".vc-panel").getBoundingClientRect(),i=document.querySelector(".vc-inputrow textarea").getBoundingClientRect(),b=document.querySelector(".vc-send").getBoundingClientRect();
   return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,vtop:v.offsetTop,vbottom:v.offsetTop+v.height,vright:v.offsetLeft+v.width,inputBottom:i.bottom,sendBottom:b.bottom,focused:document.activeElement===document.querySelector(".vc-inputrow textarea")};
  });
  assert.ok(g.bottom<=g.vbottom+1&&g.top>=g.vtop-1&&g.right<=g.vright+1&&g.left>=-1,JSON.stringify(g));
  assert.ok(g.inputBottom<=g.vbottom+1&&g.sendBottom<=g.vbottom+1,JSON.stringify(g));
  assert.ok(g.focused,"composer lost focus after viewport resize");
  assert.ok(Math.abs(await anchorOffset()-initialOffset)<=3,"reading position jumped on keyboard resize");
 }
 await page.evaluate(()=>qa.panel.render());
 assert.ok(Math.abs(await anchorOffset()-initialOffset)<=3,"reading position jumped on rerender");
 await page.evaluate(()=>qa.receive());
 assert.ok(Math.abs(await anchorOffset()-initialOffset)<=3,"incoming messages displaced old history");
 assert.equal(await page.locator(".vc-new").isVisible(),true);
 assert.equal(await page.locator(".vc-new").textContent(),"↓ 3 則新訊息");
 await page.evaluate(()=>qa.panel.render());
 assert.equal(await page.locator(".vc-new").textContent(),"↓ 3 則新訊息","rerender must not double count");
 await page.evaluate(()=>qa.receive(2));
 assert.equal(await page.locator(".vc-new").textContent(),"↓ 5 則新訊息");
 await page.evaluate(()=>qa.receive(1,"a"));
 assert.equal(await page.locator(".vc-new").textContent(),"↓ 5 則新訊息","own messages not counted");
 assert.ok(Math.abs(await anchorOffset()-initialOffset)<=3,"multiple batches displaced old reading position");
 await page.locator(".vc-new").click();
 assert.ok(await page.locator(".vc-scroll").evaluate(n=>n.scrollHeight-n.scrollTop-n.clientHeight<=2));
 assert.equal(await page.locator(".vc-new").isVisible(),false);
 await page.evaluate(()=>qa.receive(1));
 assert.ok(await page.locator(".vc-scroll").evaluate(n=>n.scrollHeight-n.scrollTop-n.clientHeight<=2),"follow when already at bottom");
 assert.equal(await page.locator(".vc-new").isVisible(),false);cases++;
 assert.equal(await input.inputValue(),"保留草稿");
 await page.evaluate(()=>qa.reopen());
 const marker=page.locator(".vc-unread");
 assert.equal(await marker.textContent(),"以下為未讀訊息");
 assert.equal(await marker.evaluate(n=>n.nextElementSibling.dataset.vcRowId),"long");
 assert.ok(await marker.evaluate(n=>{const a=n.getBoundingClientRect(),b=document.querySelector(".vc-scroll").getBoundingClientRect();return a.top>=b.top-1&&a.top<b.bottom}),"reopen must show own unread boundary");cases++;

 assert.equal(await input.inputValue(),"");cases++;
 await page.setViewportSize({width:390,height:420});await page.waitForTimeout(400);
 const bounds=await page.locator(".vc-send").boundingBox();assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=421);cases++;
 await page.getByRole("button",{name:"載入更早訊息"}).click();assert.equal(await page.evaluate(()=>qa.stats().older),1);assert.equal(await page.locator(".vc-older").isVisible(),false);cases++;
 const beforeGesture=await page.url();
 const deliver=async(id,x,dx,dy,hold=0)=>{
  await page.evaluate(async({id,x,dx,dy,hold})=>{
   const n=document.querySelector('[data-vc-message-id="'+id+'"]');
   const emit=(name,X,Y)=>n.dispatchEvent(new PointerEvent(name,{bubbles:true,pointerId:3,pointerType:"touch",isPrimary:true,button:0,clientX:X,clientY:Y}));
   emit("pointerdown",x,120);
   if(hold)await new Promise(r=>setTimeout(r,hold));
   if(dx||dy)emit("pointermove",x+dx,120+dy);
   emit("pointerup",x+dx,120+dy);
  },{id,x,dx,dy,hold});
 };
 for(const [dx,dy,x] of [[-12,2,210],[-65,60,210],[-6,85,210],[-65,0,383]]){
  await deliver("mine",x,dx,dy);
  assert.equal(await page.locator(".vc-replybar").isVisible(),false);
 }
 cases++;
 // Second touch and pointer cancellation must cancel a pending swipe.
 await page.evaluate(()=>{
  const n=document.querySelector('[data-vc-message-id="mine"]');
  const emit=(type,id,x,primary=true)=>n.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:id,pointerType:"touch",isPrimary:primary,button:0,clientX:x,clientY:120}));
  emit("pointerdown",3,220);emit("pointermove",3,150);emit("pointerdown",4,180,false);emit("pointerup",3,150);emit("pointerup",4,180,false);
  emit("pointerdown",3,220);emit("pointermove",3,150);emit("pointercancel",3,150);emit("pointerup",3,150);
 });
 assert.equal(await page.locator(".vc-replybar").isVisible(),false);
 assert.equal(await page.locator('[data-vc-message-id="mine"]').getAttribute("data-vc-swipe"),null);
 assert.equal(page.url(),beforeGesture);cases++;
 await deliver("mine",220,-66,3);
 assert.match(await page.locator(".vc-replybar").textContent(),/我發送的訊息/);
 await input.fill("草稿保留");
 await deliver("first",220,-70,1);
 assert.match(await page.locator(".vc-replybar").textContent(),/前面的訊息/);
 assert.equal(await input.inputValue(),"草稿保留");
 assert.equal(await page.url(),beforeGesture);
 await page.getByRole("button",{name:"取消回覆",exact:true}).click();
 cases++;
 await deliver("first",180,-65,1,520);
 assert.match(await page.locator(".vc-replybar").textContent(),/前面的訊息/);
 assert.equal(await page.locator(".vc-menu").count(),0);
 assert.equal(page.url(),beforeGesture);
 await page.getByRole("button",{name:"取消回覆",exact:true}).click();cases++;
 await deliver("first",180,0,0,520);
 assert.equal(await page.getByRole("group",{name:"訊息選單"}).getByRole("button",{name:"複製"}).count(),1);
 assert.equal(await page.getByRole("group",{name:"訊息選單"}).getByRole("button",{name:"編輯"}).count(),0);
 await page.getByRole("group",{name:"訊息選單"}).getByRole("button",{name:"關閉"}).click();
 cases++;
 const own=page.locator('[data-vc-row-id="mine"]');
 await own.locator(".vc-bubble").focus();await own.locator(".vc-bubble").press("Enter");
 const menu=page.getByRole("group",{name:"訊息選單"});
 await menu.getByRole("button",{name:"編輯",exact:true}).click();
 assert.equal(await input.inputValue(),"我發送的訊息");
 await input.fill("已編輯測試訊息");
 await page.getByRole("button",{name:"送出",exact:true}).click();
 assert.match(await own.textContent(),/已編輯/);
 assert.equal(await input.inputValue(),"草稿保留");
 const quote=page.locator('[data-vc-row-id="url"] .vc-quote');
 assert.match(await quote.textContent(),/已編輯測試訊息/);
 await quote.click();
 assert.equal(await own.evaluate(n=>n.classList.contains("vc-highlight")),true);
 cases++;
 await own.locator(".vc-bubble").focus();await own.locator(".vc-bubble").press("Enter");
 await menu.getByRole("button",{name:"收回",exact:true}).click();
 assert.match(await own.textContent(),/收回一則訊息/);
 assert.doesNotMatch(await own.textContent(),/已編輯測試訊息/);
 assert.equal(await quote.textContent(),"訊息已收回");
 assert.equal(await own.locator(".vc-bubble").getAttribute("tabindex"),null);
 cases++;
 await page.getByRole("button",{name:"‹ 返回",exact:true}).click();assert.equal(await page.locator(".vc-panel").count(),0);assert.equal(await page.evaluate(()=>document.body.style.overflow),"");assert.equal(await page.evaluate(()=>qa.stats().closed),1);cases++;
 assert.deepEqual(errors,[]);console.log(name+": "+cases+" chat DOM cases passed");
 }finally{await browser.close()}
}
