import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const food={id:'food1',name:'QA restaurant',address:'QA 完整地址',url:'https://maps.app.goo.gl/QAFood',notes:'完整備註\n第二行',kind:'restaurant',cost:0};
const events=[
{id:'short',name:'Tudi 墨鏡',time:'10:00',duration:5,notes:'備註一\n備註二完整顯示',lat:13.1,lon:100.1},
{id:'next',name:'緊接著的景點',time:'10:05',duration:10,lat:13.2,lon:100.2},
{id:'long',name:'很長很長的景點名稱需要換行但仍能閱讀',time:'12:00',duration:60,notes:'完整第一行\n第二行\n第三行',lat:13.3,lon:100.3},
{id:'food-event',name:food.name,type:'food',time:'14:00',duration:15,url:food.url,sourceCollection:'foodWishlist',sourceItemId:food.id,notes:food.notes},
...Array.from({length:4},(_,i)=>({id:'overlap'+i,name:'重疊景點 '+i,time:'16:00',duration:15,lat:13.4+i/100,lon:100.4}))
];
const fixture={id:'qa-readable',name:'QA itinerary',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,days:[events,[{id:'day2',name:'第二天',time:'10:00',duration:60,lat:13.6,lon:100.5}]],people:['A','B'],packing:[],wishlist:[],expenses:[],foodWishlist:[food],ideaPlaces:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD'};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='Chromium'?{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await ctx.addInitScript(t=>{
   Object.defineProperty(navigator,'onLine',{get:()=>false});
   if(!sessionStorage.getItem('qa-seeded')){localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id);sessionStorage.setItem('qa-seeded','1');
    const food=t.foodWishlist[0];
    localStorage.setItem('voyage-open-position-v1:'+JSON.stringify(['TH',food.url]),JSON.stringify({status:'located',enrichmentPending:false,place:{id:'cid:1234',lat:13.72,lon:100.52,level:'coordinate',source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'submitted-url'}}));
   }
  },fixture);
  const page=await ctx.newPage();page.on('pageerror',e=>console.log(name+' pageerror: '+e.message));
  await page.goto(app,{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>typeof window.VoyageCollectionMap?.focusEvent==='function');
  await page.locator('[data-tablink=itinerary]').click();
  const before=await page.evaluate(()=>JSON.stringify(window.VoyageUI.current()));
  for(const view of ['daily','weekly']){
   await page.locator('#'+view+'View').click();
   const host=view==='daily'?'#events':'#week';
   await page.waitForFunction(host=>{
    const card=document.querySelector(host+' [data-event-id="short"]');
    return card?.querySelector('.v3-event-title .voyage-location-badge')?.textContent==='已定位'&&card.clientHeight>=card.scrollHeight-1;
   },host,{timeout:12000});
   const report=await page.locator(host+' .v3-schedule-event').evaluateAll(cards=>cards.map(c=>({id:c.dataset.eventId,h:c.clientHeight,scroll:c.scrollHeight,w:c.clientWidth,sw:c.scrollWidth,top:c.offsetTop,left:c.offsetLeft,right:c.offsetLeft+c.offsetWidth,bottom:c.offsetTop+c.offsetHeight,day:c.closest('[data-day]').dataset.day,notes:c.querySelector('.v3-event-detail')?.textContent})));
   console.log(name,view,JSON.stringify(report));
   for(const c of report){assert.ok(c.h>=c.scroll-1,'clipped height '+c.id);assert.ok(c.w>=c.sw-1,'clipped width '+c.id)}
   const a=report.find(x=>x.id==='short'),b=report.find(x=>x.id==='next');assert.ok(a.bottom<=b.top+1,'adjacent short cards overlap');
   assert.equal(a.notes,undefined,'notes belong only to map details');
   assert.equal(await page.locator(host+' .v3-schedule-event .v3-event-detail').count(),0);
   const conflicts=report.filter(x=>x.id.startsWith('overlap'));
   for(let i=0;i<conflicts.length;i++)for(let j=i+1;j<conflicts.length;j++){
     const a=conflicts[i],b=conflicts[j];assert.ok(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1,'actual overlap collision');
   }
   // Verify that the measured calendar actually keeps all events within their time range.
   const geometry=await page.locator(host+' [data-event-id="short"]').evaluate(c=>({
     position:getComputedStyle(c).position,inlineTop:c.style.top,top:c.offsetTop,trackHeight:c.parentElement.offsetHeight,
     trackClass:c.parentElement.className,inlineHeight:c.style.height,
     lanes:[...c.parentElement.querySelectorAll('[data-event-id^="overlap"]')].map(x=>({lane:x.dataset.lane,top:x.style.top,left:x.style.left,width:x.style.width}))
   }));
   console.log(name,view,'geometry',JSON.stringify(geometry));
   if(geometry.position==='absolute'){
     assert.ok(Math.abs(parseFloat(geometry.inlineTop)-geometry.top)<=1,'time-axis alignment');
     assert.equal(new Set(geometry.lanes.map(x=>x.lane)).size,4,'all four lanes assigned');
   }
   assert.equal(await page.locator(host+' [data-event-id="short"] .v3-event-title .voyage-location-badge').count(),1);
   const foodCard=page.locator(host+' [data-event-id="food-event"]');
   assert.equal(await foodCard.locator('.v3-event-title .voyage-location-badge').textContent(),'已定位');
   // Replaced card with identical event/pin: status restored at the next render, no provider call.
   const status=await foodCard.evaluate(async c=>{
      const copy=c.cloneNode(true);copy.querySelector('.voyage-location-badge')?.remove();copy.querySelector('.voyage-location-reason')?.remove();c.replaceWith(copy);
      await Promise.resolve();await Promise.resolve();
      return copy.querySelector('.v3-event-title .voyage-location-badge')?.textContent;
   });
   assert.equal(status,'已定位','existing pin immediately repaints a rebuilt card');
   // Use the actual event click handler on a freshly rendered view again.
   await page.locator('#'+(view==='daily'?'weekly':'daily')+'View').click();
   await page.locator('#'+view+'View').click();
   await page.evaluate(()=>window.VoyageCollectionMap.focusEvent('food-event'));
   const detail=page.locator('#itinerary .voyage-location-detail');
   await detail.waitFor({state:'visible'});
   assert.match(await detail.innerText(),/QA 完整地址/);
   assert.match(await detail.innerText(),/完整備註/);
   assert.match(await detail.innerText(),/第二行/);
   assert.equal(await detail.locator('a').first().getAttribute('href'),food.url);
  }
  await page.evaluate(()=>window.VoyageUI.showPage('foods'));
  await page.locator('.v3-food-row .voyage-scheduled-status').waitFor();
  assert.equal(await page.locator('.v3-food-row .voyage-scheduled-status').textContent(),'已安排到行程 1 次');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.VoyageUI.current())),before);
  console.log(name+': readable 5/10/15/60-minute events, four overlap lanes, cached pin status immediately restored after card rebuild, address/notes map-only, food count, unchanged payload PASS');
 }finally{await browser.close()}
}
