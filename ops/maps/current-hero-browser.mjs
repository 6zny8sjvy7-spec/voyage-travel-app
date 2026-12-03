import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const th={id:'qa-th',name:'QA Thai',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:Array.from({length:8},()=>[]),people:['A','B'],packing:[{id:'pack',name:'原行李'}],wishlist:[],foodWishlist:[],ideaPlaces:[],expenses:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD'};
const jp={...th,id:'qa-jp',name:'QA Japan',country:'日本',countryCode:'JP',city:'東京',tz:'Asia/Tokyo',lat:35.68,lon:139.76,currency:'JPY'};
for(const [engine,launcher] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await launcher.launch({headless:true,...(engine==='Chromium'?{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
 try{
 for(const [width,height] of [[1280,900],[390,844]]){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',isMobile:width===390,hasTouch:width===390});
  const retired=[],errors=[];
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(/voyage-thai-approved-fourface/.test(u.pathname))retired.push(u.pathname);if(u.origin!==origin)return r.abort();if(u.pathname.endsWith('/voyage-thai-hero-current.js'))await new Promise(resolve=>setTimeout(resolve,650));return r.continue();});
  await ctx.addInitScript(({th,jp})=>{if(!sessionStorage.getItem('seed')){localStorage.setItem('voyage-v02',JSON.stringify([th,jp]));localStorage.setItem('voyage-v02-active-id',th.id);sessionStorage.setItem('seed','1')}window.qaOldArt=[];new MutationObserver(records=>{for(const r of records){const nodes=[...r.addedNodes,r.target];for(const n of nodes){if(n.nodeType!==1)continue;for(const img of [n,...n.querySelectorAll('img,source')])if(/voyage-thai-approved-fourface/.test((img.getAttribute('src')||'')+' '+(img.getAttribute('srcset')||'')))window.qaOldArt.push('retired');}}}).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['src','srcset']});},{th,jp});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(app,{waitUntil:'domcontentloaded',timeout:45000});
  const hero=page.locator('#v2Home .vw-scene[data-country="TH"].v4-th-hero');
  async function verify(){
   await hero.waitFor({state:'visible',timeout:15000});
   await hero.locator('.v4-image').evaluate(img=>img.decode());
   assert.match(await hero.locator('.v4-image').getAttribute('src'),/voyage-thai-clean-v5\.webp$/);
   assert.equal(await hero.locator('.v5-plane-flight').count(),1);
   assert.match(await hero.locator('.v5-plane-flight img').getAttribute('src'),/voyage-thai-airplane-v5\.webp$/);
   assert.equal(await hero.locator('.vw-art').count(),0);
   assert.equal(await hero.locator('.v4-weather').count(),1);
   assert.match(await hero.locator('.vw-copy').textContent(),/曼谷.*2027\/03\/19.*距離出發/s);
   const style=await hero.evaluate(n=>({picture:getComputedStyle(n.querySelector('.v4-picture')).width,scene:getComputedStyle(n).width,anim:getComputedStyle(n.querySelector('.v5-plane-flight')).animationName,copy:getComputedStyle(n.querySelector('h2')).color}));
   assert.equal(style.anim,'voyage-thai-flight-left-to-right');
   assert.equal(await hero.evaluate(n=>Math.abs(n.querySelector('.v4-picture').getBoundingClientRect().width-n.clientWidth)<3),true);
  }
  await verify();
  const baseline=await page.evaluate(()=>JSON.parse(localStorage.getItem('voyage-v02')));
  await page.reload({waitUntil:'domcontentloaded'});await verify();
  await page.evaluate(()=>{const s=document.getElementById('tripSelect');const jp=[...s.options].find(x=>x.textContent.includes('QA Japan'));if(!jp)throw Error('missing existing trip');s.value=jp.value;s.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.locator('#v2Home .vw-scene[data-country="JP"]').waitFor({state:'visible'});
  assert.equal(await page.locator('#v2Home .vw-scene[data-country="JP"] .v5-plane-flight').count(),0);
  await page.evaluate(()=>{const s=document.getElementById('tripSelect');const th=[...s.options].find(x=>x.textContent.includes('QA Thai'));if(!th)throw Error('missing existing trip');s.value=th.value;s.dispatchEvent(new Event('change',{bubbles:true}));});
  await verify();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('voyage-v02'))),baseline);
  assert.deepEqual(await page.evaluate(()=>window.qaOldArt),[]);assert.deepEqual(retired,[]);assert.deepEqual(errors,[]);
  console.log('CURRENT_HERO_PASS '+engine+' '+width+'px current image, exact full-width layout, airplane, slow startup, reload, country switch, zero retired assets, unchanged trips');
  await ctx.close();
 }
 }finally{await browser.close()}
}
