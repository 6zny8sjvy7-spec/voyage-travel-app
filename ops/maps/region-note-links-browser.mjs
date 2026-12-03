// Test actual production scripts in local synthetic browser data only.
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const url=(lat,lon)=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lat+','+lon);
const collection=[
 {id:'qa-near',name:'QA near',url:url(13.740123456,100.559123456),notes:'第一行\nhttps://example.org/menu?a=1&b=2\n第二行',address:'503 505 Sam Sen Rd, Dusit, Dusit District, Bangkok 10300泰國'},
 {id:'qa-same',name:'QA same location',url:url(13.740123456,100.559123456),notes:'separate bookmark'},
 {id:'qa-mid',name:'QA mid',url:url(13.7565,100.559),notes:'一般文字',address:'58 Ngam Duphli Alley, Thung Maha Mek, Sathon, Bangkok 10120泰國'},
 {id:'qa-far',name:'QA far',url:url(13.8,100.559),notes:'far'},
 {id:'qa-external',name:'QA external',url:'https://www.instagram.com/p/synthetic/'},
 {id:'qa-camera',name:'QA camera center',url:'https://www.google.com/maps/place/Example/@13.5,100.1,12z'}
];
const trip={id:'qa-coordinate-first',name:'QA only',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[]],people:['A','B'],packing:[],wishlist:[],foodWishlist:collection,ideaPlaces:collection.map(x=>({...x,id:x.id+'-idea'})),expenses:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD'};
for(const [engine,launcher] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await launcher.launch({headless:true,...(engine==='Chromium'?{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',geolocation:{latitude:trip.lat,longitude:trip.lon}});
 await ctx.grantPermissions(['geolocation'],{origin});
 let workerCalls=0;
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.pathname.endsWith('/v1/locate')||u.pathname.endsWith('/qa/locate')){workerCalls++;return r.abort()}
  if(u.origin!==origin)return r.abort();
  if(u.pathname.endsWith('/leaflet.js')){
   const response=await r.fetch();
   const instrumentation=`\n;window.__qaLegacyMapLifecycle=[]; L.Map.addInitHook(function(){if(this.getContainer().id!=='v3LeafletMap')return;const record={zoomAnimation:this.options.zoomAnimation,markerZoomAnimation:this.options.markerZoomAnimation,unloaded:false,animatingAtUnload:false};window.__qaLegacyMapLifecycle.push(record);this.on('unload',()=>{record.unloaded=true;record.animatingAtUnload=Boolean(this._animatingZoom)});});\n`;
   return r.fulfill({response,body:(await response.text())+instrumentation});
  }
  return r.continue();
 });
 await ctx.addInitScript(t=>{Object.defineProperty(navigator,'onLine',{get:()=>false});window.VOYAGE_QA_MARKERS=true;if(!sessionStorage.getItem('qa-seeded')){localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id);sessionStorage.setItem('qa-seeded','1')}},trip);
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(app,{waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>typeof window.VoyageUI?.showPage==='function');
 const baseline=await page.evaluate(()=>JSON.stringify(window.VoyageUI.current()));
 for(const [list,suffix] of [['foods',''],['ideas','-idea']]){
  await page.evaluate(n=>window.VoyageUI.showPage(n),list);
  const panel=page.locator('#v1Content .voyage-collection-map'),near=panel.locator('[data-pin~="qa-near'+suffix+'"]'),mid=panel.locator('[data-pin~="qa-mid'+suffix+'"]'),far=panel.locator('[data-pin~="qa-far'+suffix+'"]');
  await near.waitFor({state:'attached',timeout:20000});
  assert.equal(await panel.locator('[data-pin~="qa-same'+suffix+'"]').count(),1);
  assert.deepEqual(JSON.parse(await near.getAttribute('data-qa-lng-lat')),[100.559123456,13.740123456]);
  assert.equal(await panel.locator('[data-pin~="qa-camera'+suffix+'"],[data-pin~="qa-external'+suffix+'"]').count(),0);
  assert.equal(await mid.count(),1);assert.equal(await far.count(),1);
  await near.click();await panel.locator('.voyage-location-choices').getByRole('button',{name:'QA near',exact:true}).click();
  const detail=panel.locator('.voyage-location-detail');
  assert.equal(await detail.locator('.voyage-location-notes').textContent(),collection[0].notes);
  assert.equal(await detail.locator('.voyage-note-link').getAttribute('href'),'https://example.org/menu?a=1&b=2');
  assert.equal(await detail.locator('.voyage-note-link').getAttribute('target'),'_blank');
  assert.equal(await detail.locator('.voyage-original-link a').getAttribute('href'),collection[0].url);
  assert.match(await detail.textContent(),/律實區（Dusit）/);
  const cardSelector=list==='foods'?'.v3-food-row':'.ideas-card';
  const nearCard=page.locator('#v1Content '+cardSelector).filter({hasText:'QA near'});
  const midCard=page.locator('#v1Content '+cardSelector).filter({hasText:'QA mid'});
  assert.match(await nearCard.textContent(),/律實區（Dusit）/);
  assert.match(await midCard.textContent(),/沙吞區（Sathon）/);
  assert.equal(await nearCard.locator('.voyage-note-link').getAttribute('href'),'https://example.org/menu?a=1&b=2');
  assert.equal(await nearCard.locator('.voyage-note-link').getAttribute('target'),'_blank');
  assert.equal(await nearCard.locator('.voyage-food-notes p,.ideas-note p').textContent(),collection[0].notes);
  assert.equal(await page.locator('#v1Content '+cardSelector).filter({hasText:'QA external'}).locator('.voyage-location-address-line').isVisible(),false);
  assert.equal(await nearCard.locator('.voyage-note-link').evaluate(a=>getComputedStyle(a).display),'inline');
  // Verify clicking really opens the exact note link in a separate tab.
  await ctx.route('https://example.org/menu?a=1&b=2',r=>r.fulfill({status:200,contentType:'text/plain',body:'isolated note link QA'}));
  const popup=page.waitForEvent('popup');
  await nearCard.locator('.voyage-note-link').click();
  const linked=await popup;
  await linked.waitForLoadState('domcontentloaded');
  assert.equal(linked.url(),'https://example.org/menu?a=1&b=2');
  assert.equal(await linked.locator('body').textContent(),'isolated note link QA');
  await linked.close();
  await ctx.unroute('https://example.org/menu?a=1&b=2');

  await panel.getByRole('button',{name:/我的位置/}).click();
  await panel.locator('.voyage-location-here').waitFor({state:'attached',timeout:15000});
  for(const [radius,showMid] of [[1,false],[3,true],[5,true]]){
   await panel.locator('[data-radius="'+radius+'"]').click();
   await near.waitFor({state:'attached'});
   assert.equal(await mid.count(),Number(showMid));assert.equal(await far.count(),0);
  }
  await panel.locator('[data-radius="Infinity"]').click();await far.waitFor({state:'attached'});
 }
 assert.equal(workerCalls,0,'explicit URL pins need no locator calls');
 assert.equal(await page.evaluate(()=>JSON.stringify(window.VoyageUI.current())),baseline);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.VoyageUI?.showPage==='function');
 await page.evaluate(()=>window.VoyageUI.showPage('foods'));
 await page.locator('#v1Content .voyage-collection-map [data-pin~="qa-near"]').waitFor({state:'attached',timeout:20000});
 assert.equal(await page.evaluate(()=>JSON.stringify(window.VoyageUI.current())),baseline);
 // Rapidly replace map panels and then allow previously queued zoom callbacks to finish.
 for(let i=0;i<4;i++){
  await page.evaluate(()=>window.VoyageUI.showPage('ideas'));
  await page.locator('#v1Content .voyage-collection-map [data-pin~="qa-near-idea"]').waitFor({state:'attached',timeout:20000});
  await page.evaluate(()=>window.VoyageUI.showPage('foods'));
  await page.locator('#v1Content .voyage-collection-map [data-pin~="qa-near"]').waitFor({state:'attached',timeout:20000});
 }
 await page.waitForTimeout(350);
 const legacy=await page.evaluate(()=>window.__qaLegacyMapLifecycle);
 assert.ok(Array.isArray(legacy)&&legacy.length>0,'actual legacy renderer initialized');
 assert.ok(legacy.every(m=>m.zoomAnimation===false&&m.markerZoomAnimation===false&&m.unloaded&&!m.animatingAtUnload),JSON.stringify(legacy));
 assert.equal(await page.evaluate(()=>JSON.stringify(window.VoyageUI.current())),baseline);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('LEAFLET_LIFECYCLE_PASS '+engine+' legacy map removed without pending zoom; rapid page replacement preserved coordinates and trip');
 console.log('COORDINATE_BROWSER_PASS '+engine+' local direct pins, exact coordinates, same-point grouping, GPS 1/3/5km, link, notes, reload, unchanged trip, zero production requests');
 }finally{await browser.close()}
}
