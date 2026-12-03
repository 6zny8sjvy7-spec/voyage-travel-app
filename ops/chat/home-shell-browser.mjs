// Real production shell, synthetic trip and isolated chat dependency; all external requests blocked.
// Actual Firebase authentication and real mobile device acceptance remain separate gates.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const fixture={id:'qa-chat-shell',name:'QA travel',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,days:[[{id:'place',name:'原行程',time:'10:00',duration:60,notes:'保留原備註'}]],people:['A','B'],packing:[{id:'pack',name:'原行李'}],wishlist:[],expenses:[],foodWishlist:[{id:'food',name:'原美食',notes:'保留'}],ideaPlaces:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD'};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='Chromium'?{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin!==origin)return route.abort();
   const module=u.pathname.match(/^\/voyage-travel-app\/ops\/chat\/(home-chat-integration|chat-entry|chat-panel|read-state|message-gestures)\.mjs$/);
   if(module)return route.fulfill({contentType:'text/javascript',body:readFileSync(new URL('./'+module[1]+'.mjs',import.meta.url),'utf8')});
   // Trigger the actual app notification bell without a live account or cloud writes.
   if(u.searchParams.has('_release'))return route.fulfill({contentType:'text/html',body:'<meta name="voyage-release" content="synthetic-qa-release">'});
   return route.continue();
  });
  await ctx.addInitScript(t=>{
   localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id);
   localStorage.setItem('voyage-friends-auth-1',JSON.stringify({access_token:'synthetic-not-a-real-token',expires_at:4102444800,user:{id:'qa-user'},voyageIdentity:{id:'qa-user',nickname:'A'}}));
  },fixture);
  const page=await ctx.newPage();await page.goto(app,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.VoyageUI&&document.getElementById('voyageActivityBell'),{timeout:15000});
  await page.locator('[data-tablink=trips]').click();
  await page.evaluate(async()=>{
   const {mountHomeChat}=await import('/voyage-travel-app/ops/chat/home-chat-integration.mjs');
   const {mountChatPanel}=await import('/voyage-travel-app/ops/chat/chat-panel.mjs');
   let room={id:'synthetic-room-a',memberId:'qa-user',authorized:true},opens=0,closes=0;
   const payload=JSON.stringify(VoyageUI.current()),legacy=localStorage.getItem('voyage-v02');
   const bell=document.getElementById("voyageActivityBell");bell.remove();
   const home=mountHomeChat({getRoom:()=>room,openRoom:async(r,onClose)=>{
    opens++;let disposed=false,panel;
    const close=()=>{if(disposed)return;disposed=true;closes++;panel?.dispose();onClose()};
    panel=mountChatPanel({host:document.body,core:{snapshot:()=>({messages:[],pending:[]})},uid:r.memberId,roomName:'QA 聊天室',onClose:close});
    return {close};
   }});
   window.qaHome={home,payload,legacy,stats:()=>({opens,closes}),room:()=>room,restoreBell(){document.body.append(bell)},change(r){room=r;document.dispatchEvent(new Event('voyage-trip-changed'))}};
  });
  const button=page.locator('#voyageHomeChatHost button');
  await button.waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>document.getElementById('voyageHomeChatHost').style.right),'12px');
  await page.evaluate(()=>qaHome.restoreBell());
  await page.waitForFunction(()=>{const b=document.getElementById('voyageActivityBell').getBoundingClientRect(),c=document.querySelector('#voyageHomeChatHost button').getBoundingClientRect();return c.right<=b.left-4&&c.left>=0&&Math.abs(c.top-b.top)<=4});
  console.log(name+': delayed travel notification anchor, chat remains available and repositions PASS');
  await page.evaluate(()=>{qaHome.home.setBadge('synthetic-room-a','qa-user','3');qaHome.home.setBadge('synthetic-room-b','qa-user','9');qaHome.home.setBadge('synthetic-room-a','wrong','9')});
  assert.match(await button.getAttribute('aria-label'),/3$/);
  await button.click();await page.getByRole('dialog',{name:'旅伴聊天室'}).waitFor();
  await page.getByRole('button',{name:'‹ 返回',exact:true}).click();await page.locator('.vc-panel').waitFor({state:'detached'});
  await button.click();await page.locator('.vc-panel').waitFor();
  await page.evaluate(()=>qaHome.change({id:'synthetic-room-b',memberId:'qa-user',authorized:true}));await page.locator('.vc-panel').waitFor({state:'detached'});
  assert.equal(await button.getAttribute('aria-label'),'旅伴聊天室');
  for(const tab of ['itinerary','transport','expenses','more','trips']){
   await page.locator('[data-tablink='+tab+']').click();await button.waitFor({state:'visible'});
   await page.evaluate(()=>qaHome.home.setBadge('synthetic-room-b','qa-user','2'));
   assert.match(await button.getAttribute('aria-label'),/2$/);
   // Let the existing tab scroll animation finish before recording the user's position.
   await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,Math.min(90,document.documentElement.scrollHeight-innerHeight));});
   await page.waitForTimeout(100);
   const before=await page.evaluate(()=>{const f=document.getElementById('transitFrom');if(document.body.dataset.tab==='transport')f.value='Unsubmitted route';return {tab:document.body.dataset.tab,value:f.value,y:scrollY}});
   await button.click();await page.locator('.vc-panel').waitFor();
   await page.getByRole('button',{name:'‹ 返回',exact:true}).click();await page.locator('.vc-panel').waitFor({state:'detached'});
   await page.waitForFunction(p=>document.body.dataset.tab===p.tab&&Math.abs(scrollY-p.y)<2&&document.getElementById('transitFrom').value===p.value,before);
   assert.deepEqual(await page.evaluate(()=>({tab:document.body.dataset.tab,value:document.getElementById('transitFrom').value})),{tab:before.tab,value:before.value});
  }
  await page.evaluate(()=>qaHome.change({id:'synthetic-room-b',memberId:'qa-user',authorized:false}));await button.waitFor({state:'hidden'});
  await page.evaluate(()=>qaHome.home.dispose());
  const result=await page.evaluate(()=>({same:qaHome.payload===JSON.stringify(VoyageUI.current()),legacy:qaHome.legacy===localStorage.getItem('voyage-v02'),...qaHome.stats()}));
  assert.deepEqual(result,{same:true,legacy:true,opens:7,closes:7});
  console.log(name+': actual travel shell, real notification anchor, synthetic chat open/close/switch, badge isolation and unchanged travel payload PASS');
 }finally{await browser.close()}
}
