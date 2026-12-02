import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium,devices}=require(process.env.PW_MODULE);
const origin='http://127.0.0.1:8465', app=origin+'/voyage-travel-app/';
const output=process.env.QA_OUT;
await mkdir(output,{recursive:true});
const url=(lat,lon)=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lat+','+lon);
const fixture=(id,name,lat)=>({id,name,url:url(lat,100.52),notes:'測試第一行\n第二行'});
const trip={id:'qa-trip',name:'RC5 QA 測試旅行',country:'泰國',countryCode:'TH',city:'曼谷',lat:13.73,lon:100.52,tz:'Asia/Bangkok',startDate:'2027-01-10',days:[[]],people:['QA A','QA B'],friendsOwnerNickname:'QA A',foodWishlist:[fixture('F0','QA 0.5km',13.7345),fixture('F1','QA 2km',13.748),fixture('F2','QA 4km',13.766),fixture('F3','QA 6km',13.784)],ideaPlaces:[fixture('I0','QA 初始行程',13.74)],packing:[],wishlist:[],expenses:[],documents:[]};
const cloud='qa-row';
const seed=await fetch(origin+'/qa/seed',{method:'POST',headers:{'content-type':'application/json','x-voyage-qa':'isolated'},body:JSON.stringify({id:cloud,owner:'qa-a',version:1,payload:trip})});assert.equal(seed.status,200);
const checks={engine:'GitHub Actions Chromium emulator',screens:[],stages:{}};
const opts={...devices['Pixel 7'],locale:'zh-TW',geolocation:{latitude:13.73,longitude:100.52},serviceWorkers:'allow'};
const launch={args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']};
let a,b,p,q,browser;
const requests=[];
async function initialize(ctx,member,offline=false){
 if(!offline)await ctx.grantPermissions(['geolocation'],{origin});
 await ctx.addInitScript(({trip,cloud,member})=>{
  window.VOYAGE_QA_MARKERS=true;
  if(!localStorage.getItem('voyage-v02-active-id')){
   const name=member==='qa-a'?'QA A':'QA B';
   localStorage.setItem('voyage-v02',JSON.stringify([{...trip,cloudId:cloud,cloudVersion:1,friendsOriginalId:trip.id}]));
   localStorage.setItem('voyage-v02-active-id',trip.id);
   localStorage.setItem('voyage-friends-auth-1',JSON.stringify({access_token:member,refresh_token:member,user:{id:member,user_metadata:{nickname:name}},voyageIdentity:{id:member,nickname:name},expires_at:Date.now()/1000+86400}));
   localStorage.setItem('voyage-friends-state-1',JSON.stringify({[cloud]:{version:1,base:trip,name}}));
  }
  const native=window.fetch.bind(window);
  window.fetch=(input,settings)=>{
   if(typeof input==='string'&&input.startsWith('https://jebxjyxpuxgnmowndhqb.supabase.co/')){const u=new URL(input);return native(u.pathname+u.search,settings);}
   return native(input,settings);
  };
 },{trip,cloud,member});
 await ctx.route(/^https:\/\//,r=>['tiles.openfreemap.org','tile.openstreetmap.org','unpkg.com'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=ctx.pages()[0]||await ctx.newPage();
 page.on('dialog',d=>d.accept());
 page.on('response',r=>{if(r.url().endsWith(':8466/v1/locate')&&r.request().method()==='POST')requests.push({status:r.status(),name:r.request().postDataJSON()?.name});});
 page.on('pageerror',e=>(checks.pageErrors??=[]).push(e.message));
 await page.goto(app,{waitUntil:'domcontentloaded',timeout:25000});
 await page.waitForFunction(()=>typeof window.VoyageUI?.showPage==='function');
 return page;
}
const panel=p=>p.locator('#v1Content .voyage-collection-map');
const card=(p,text)=>p.locator('#v1Content .ideas-card').filter({hasText:text});
const marker=(p,id)=>panel(p).locator('[data-pin~="'+id+'"]');
const scrollMap=async p=>{await p.waitForFunction(()=>{const map=document.querySelector('#v1Content .voyage-collection-map');if(!map)return false;map.scrollIntoView({block:'start'});return map.isConnected;});};
const show=async(p,name)=>{await p.evaluate(n=>VoyageUI.showPage(n),name);await scrollMap(p);};
const image=async(p,file)=>{await p.screenshot({path:output+'/'+file+'.png'});checks.screens.push(file+'.png');};
const model=(p)=>p.evaluate(()=>VoyageUI.current().ideaPlaces);
const test=async(name,fn)=>{try{checks.stages[name]={ok:true,detail:await fn()};console.log('PASS',name);}catch(e){checks.stages[name]={ok:false,error:String(e.stack||e)};console.log('FAIL',name,String(e.message||e));}};
const checkPin=async(p,id,expected)=>{
 await p.waitForFunction(({id,expected})=>[...document.querySelectorAll('#v1Content .voyage-collection-map [data-pin]')].some(el=>el.dataset.pin.split(' ').includes(id)&&el.dataset.qaLngLat===JSON.stringify(expected)),{id,expected},{timeout:20000});const point=JSON.parse(await marker(p,id).getAttribute('data-qa-lng-lat'));assert.deepEqual(point,expected);return point;};
const save=p=>p.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
const persistent=async offline=>{const context=await chromium.launchPersistentContext(output+'/profile',{...opts,...launch,offline});return [context,await initialize(context,'qa-a',offline)];};
try{
 [a,p]=await persistent(false);
 browser=await chromium.launch(launch);
 checks.version=browser.version();
 b=await browser.newContext({...opts,viewport:{width:1150,height:850}});
 q=await initialize(b,'qa-b');
 await test('persistent cold offline, saved coordinate and concurrent member sync',async()=>{
  await show(p,'ideas'); const original=await checkPin(p,'I0',[100.52,13.74]);
  if(!await p.evaluate(()=>!!navigator.serviceWorker?.controller)){
   await p.evaluate(()=>VoyageUI.showPage('collab'));
   await p.getByText('離線使用與備份',{exact:true}).click();
   await p.getByRole('button',{name:'準備／檢查離線網頁',exact:true}).click();
  }
  await p.waitForFunction(()=>Boolean(navigator.serviceWorker?.controller),null,{timeout:24000}).catch(async e=>{
   checks.offlineDiagnostics=await p.evaluate(async()=>({secure:isSecureContext,support:!!navigator.serviceWorker,online:navigator.onLine,workerURL:location.href, registrations:navigator.serviceWorker?(await navigator.serviceWorker.getRegistrations()).map(r=>({scope:r.scope,active:r.active?.state,waiting:r.waiting?.state,installing:r.installing?.state})):[],cache:window.caches?await caches.keys():[]}));
   throw e;
  });
  await show(p,'ideas');
  const shell=await p.evaluate(()=>new Promise(r=>{const m=new MessageChannel();m.port1.onmessage=e=>r(e.data);navigator.serviceWorker.controller.postMessage({type:'VOYAGE_OFFLINE_STATUS'},[m.port2]);}));assert.equal(shell.ready,true);
  await a.setOffline(true);
  await card(p,'QA 初始行程').getByRole('button',{name:'編輯',exact:true}).click();
  await p.locator('#vIdeaNotes').fill('QA 離線編輯待同步');await save(p);
  await a.close();a=null;
  [a,p]=await persistent(true);assert.equal(await p.evaluate(()=>navigator.onLine),false);
  await show(p,'ideas');assert.deepEqual(await checkPin(p,'I0',original),original);
  await panel(p).locator('[data-basemap=offline]').waitFor({timeout:15000});
  assert.equal((await model(p)).find(i=>i.id==='I0')?.notes,'QA 離線編輯待同步');
  await image(p,'cold-offline');
  await a.setOffline(false);
  await q.waitForFunction(()=>VoyageUI.current().ideaPlaces.some(i=>i.id==='I0'&&i.notes==='QA 離線編輯待同步'),null,{timeout:25000});
  await show(q,'ideas');
  await checkPin(q,'I0',original);
  return {shell,coordinates:original,peerSynced:true};
 });
 await test('online Bright style loaded with real tile data',async()=>{
  const tileResponses=[];
  q.on('response',r=>{if(r.ok()&&r.url().startsWith('https://tiles.openfreemap.org/')&&!r.url().includes('/styles/'))tileResponses.push(new URL(r.url()).pathname);});
  await show(q,'foods');
  try {
    await panel(q).locator('[data-basemap=bright]').waitFor({timeout:15000});
    await checkPin(q,'F0',[100.52,13.7345]);
    assert.ok(tileResponses.length>0,'No successful non-style OpenFreeMap response');
  } finally {
    checks.brightDiagnostics={tileResponses:tileResponses.slice(0,10),basemap:await panel(q).locator('[data-basemap]').getAttribute('data-basemap').catch(()=>null)};
    await image(q,'online-food');
  }
  await show(q,'ideas');
  await panel(q).locator('[data-basemap=bright]').waitFor({timeout:15000});
  await image(q,'online-ideas');
  return checks.brightDiagnostics;
 });
}catch(e){checks.fatal=String(e.stack||e);console.error(e);}
finally{
 await writeFile(output+'/results.json',JSON.stringify({...checks,requests},null,2));
 if(a)await a.close();if(b)await b.close();if(browser)await browser.close();
}
if(checks.fatal||Object.values(checks.stages).some(x=>!x.ok))process.exitCode=1;
