// Actual Chromium/WebKit DOM with a synthetic chat room. All external requests blocked.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const allowed=new Set(["chat-panel.mjs","chat-entry.mjs","read-state.mjs"]);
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
  let read=null,ready=false,closed=0,opened=0,older=0;
  const row=(id,senderId,text,at)=>({id,senderId,text,at,serverTime:Math.floor(at/1000),replyTo:null});
  const base=Date.now()*1000;
  messages.push(row("first","b","前面的訊息",base),row("long","b",Array(85).fill("長篇文字需要分段查看").join("\n"),base+1),row("mine","a","我發送的訊息",base+2),row("url","b","你好 😊 https://example.com/path <img src=x onerror=alert(1)> javascript:alert(1)",base+3));
  const core={snapshot:()=>({messages:[...messages],pending:[...pending]}),enqueue:async(text,replyTo)=>{pending.push({id:"pending"+pending.length,senderId:"a",text,replyTo,clientTime:Date.now()})}};
  const entry=mountChatEntry({host:document.querySelector("#header"),initialBadge:"3",onOpen:()=>{opened++}});
  const panel=mountChatPanel({host:document.querySelector("#host"),core,uid:"a",roomName:"合成旅行",resolveName:id=>members.find(m=>m.id===id)?.name||"旅伴",onLoadOlder:async()=>{older++;return false},onClose:()=>closed++,onSend:()=>sends.push(pending.at(-1)),onVisibleIds:ids=>seen.push(...ids),getMembers:()=>members,getReceipts:()=>new Map([["b",{id:"url",at:base+3}]]),getReadCursor:()=>read,receiptsReady:()=>ready,hasGap:()=>false});
  window.qa={entry,panel,seen,sends,pending,stats:()=>({closed,opened,older}),markReady(){ready=true;panel.render()},markRead(){read={id:"url",at:base+3};panel.render()},scrollTo(id,offset=0){const sc=document.querySelector(".vc-scroll"),b=document.querySelector('[data-vc-message-id="'+id+'"]');sc.scrollTop+=b.getBoundingClientRect().top-sc.getBoundingClientRect().top+offset}};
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
 await page.locator(".vc-msg").filter({has:url}).getByRole("button",{name:"回覆",exact:true}).click();assert.match(await page.locator(".vc-replybar").textContent(),/回覆：B/);
 await page.getByRole("textbox",{name:"訊息"}).fill("測試 😊");await page.getByRole("button",{name:"送出"}).click();assert.equal(await page.evaluate(()=>qa.sends[0].replyTo),"url");assert.equal(await page.evaluate(()=>qa.pending[0].text),"測試 😊");assert.match(await page.locator(".vc-msg").last().textContent(),/待傳送/);cases++;
 await page.setViewportSize({width:390,height:420});await page.waitForTimeout(400);
 const bounds=await page.locator(".vc-send").boundingBox();assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=421);cases++;
 await page.getByRole("button",{name:"載入更早訊息"}).click();assert.equal(await page.evaluate(()=>qa.stats().older),1);assert.equal(await page.locator(".vc-older").isVisible(),false);cases++;
 await page.getByRole("button",{name:"‹ 返回",exact:true}).click();assert.equal(await page.locator(".vc-panel").count(),0);assert.equal(await page.evaluate(()=>document.body.style.overflow),"");assert.equal(await page.evaluate(()=>qa.stats().closed),1);cases++;
 assert.deepEqual(errors,[]);console.log(name+": "+cases+" chat DOM cases passed");
 }finally{await browser.close()}
}
