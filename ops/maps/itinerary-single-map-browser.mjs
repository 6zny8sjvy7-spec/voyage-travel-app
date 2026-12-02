// Real root and all production scripts; isolated local server, synthetic local trip, no cloud.
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const fixture={id:'qa-itinerary',name:'QA itinerary',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,days:Array.from({length:9},(_,i)=>[{id:'qa-p'+i,name:'QA Place '+i,type:'place',time:'10:00',lat:13+i/10,lon:100,minutes:45,duration:45,notes:'Keep '+i}]),people:['A','B'],packing:[],wishlist:[],expenses:[],foodWishlist:[],ideaPlaces:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD'};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='Chromium'?{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  // External requests always blocked. Saved-coordinate view uses actual bundled renderer.
  await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await ctx.addInitScript(t=>{
   Object.defineProperty(navigator,'onLine',{get:()=>false});
   if(!sessionStorage.getItem('qa-seeded')){localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id);sessionStorage.setItem('qa-seeded','1')}
  },fixture);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log(name+' pageerror: '+e.message)});
  try{
   await page.goto(app,{waitUntil:'domcontentloaded',timeout:45000});
   await page.waitForFunction(()=>typeof window.VoyageCollectionMap?.focusEvent==='function',null,{timeout:15000});
   await page.locator('[data-tablink=itinerary]').click();
   const map=page.locator('#itinerary .voyage-collection-map'),pins=map.locator('[data-pin]');
   const waitPins=async n=>{await map.scrollIntoViewIfNeeded();await page.waitForFunction(n=>document.querySelectorAll('#itinerary .voyage-collection-map [data-pin]').length===n,n,{timeout:20000});assert.equal(await map.count(),1)};
   const before=await page.evaluate(()=>JSON.stringify(window.VoyageUI.current()));
   await waitPins(1);assert.equal(await page.locator('#v3InlineMap').count(),0);
   assert.equal(await pins.first().getAttribute('data-pin'),'qa-p0');
   assert.match(await page.locator('#itinerary').textContent(),/點一下行程：定位地圖/);
   await page.locator('#weeklyView').click();await waitPins(9);
   const ids=await pins.evaluateAll(ns=>ns.flatMap(n=>n.dataset.pin.split(' ')).sort());assert.deepEqual(ids,fixture.days.flat().map(x=>x.id).sort());
   const card=page.locator('#week [data-event-id="qa-p2"]');await card.locator('.v3-event-name').tap();
   await map.locator('.voyage-location-detail h4').filter({hasText:'QA Place 2'}).waitFor({state:'visible',timeout:10000});
   await page.locator('#dailyView').click();await waitPins(1);assert.equal(await pins.first().getAttribute('data-pin'),'qa-p2');
   const event=page.locator('#events [data-event-id="qa-p2"]');
   await event.locator('.v3-event-name').dblclick();
   await page.locator('#v1Dialog').waitFor({state:'visible',timeout:10000});
   assert.equal(await page.evaluate(()=>JSON.stringify(window.VoyageUI.current())),before);
   console.log(name+': actual root single map, 9-day scope, tap, double-click edit and unchanged synthetic payload passed');
  }catch(e){console.log(name+' failure diagnostics: '+JSON.stringify({errors,body:(await page.locator('body').innerText()).slice(0,2000),maps:await page.locator('#itinerary .voyage-collection-map').count(),pins:await page.locator('#itinerary [data-pin]').count()}));throw e}
 }finally{await browser.close()}
}
