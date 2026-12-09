import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {chromium,webkit} from 'playwright';
const BASE='81a24a5afc9f4da86f33f274f9132afeb0f2601d';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const oldHTML=execFileSync('git',['show',BASE+':index.html'],{maxBuffer:10*1024*1024}).toString();
const oldFriends=execFileSync('git',['show',BASE+':v2-review-20261112/voyage-friends-v1.js'],{maxBuffer:10*1024*1024}).toString();
const currentHTML=await readFile('index.html','utf8');
const currentFriends=await readFile('v2-review-20261112/voyage-friends-v1.js','utf8');
const changed=execFileSync('git',['diff','--name-status',BASE,'HEAD']).toString().trim().split('\n');
for(const line of changed){
 const [status,path]=line.split('\t');
 if(status==='M')assert.ok(['index.html','v2-review-20261112/voyage-friends-v1.js','ops/cloudflare-backup/worker.js'].includes(path),'unexpected existing file change: '+path);
 else assert.equal(status,'A','no deletion or rename of existing files');
}
assert.ok(currentHTML.includes('window.VOYAGE_WISHLIST_PHOTOS_READY=true'),'final candidate must use actual release switch');
const trip={id:'regression-qa',name:'全站安全驗收',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[{id:'keep-day',name:'原行程',type:'food',time:'12:00',duration:60,notes:'原行程備註',lat:13.73,lon:100.55}]],people:['A','B'],packing:[{id:'keep-pack',name:'護照',checked:true}],wishlist:[{id:'old-wish',name:'舊商品',category:'food',cost:88,notes:'原始備註',url:'https://example.com/product',bought:true,boughtBy:'A',unknownField:'preserve'}],foodWishlist:[{id:'keep-food',name:'原餐廳',kind:'restaurant',notes:'原備註',url:'https://maps.google.com/?q=13.73,100.55',lat:13.73,lon:100.55}],ideaPlaces:[{id:'keep-place',name:'原景點',notes:'原景點備註'}],expenses:[{id:'keep-expense',title:'原費用',amount:80,paidBy:'A',sharedWith:['A','B']}],documents:[{id:'keep-doc',title:'原文件',url:'https://example.com/document'}],journal:[{id:'keep-note',title:'原回憶',day:0,body:'原內容'}],archived:false,budget:0,currency:'THB'};
const baselinePages=['overview','expenses','personalExpenses','personalSettlement','packing','documents','history','import','translation','diary','foods','ideas'];
const normalize=s=>s.replace(/\s+/g,' ').trim();
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch();
 try{for(const width of [320,390]){
  const results=[];
  for(const version of ['base','candidate']){
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',async route=>{
     const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
     if(version==='base'&&u.pathname==='/voyage-travel-app/'){
      const response=await route.fetch();
      let html=oldHTML.replace('<head>','<head><script src="/voyage-travel-app/qa-config.js"></script>').replaceAll('https://unpkg.com/leaflet@1.9.4/dist/leaflet.','/voyage-travel-app/v2-review-20261112/leaflet.');
      return route.fulfill({response,body:html});
     }
     if(version==='base'&&u.pathname.endsWith('/voyage-friends-v1.js')){const response=await route.fetch();return route.fulfill({response,body:oldFriends});}
     return route.continue();
    });
    await ctx.addInitScript(t=>{if(!localStorage.getItem('qa-reg-seeded')){localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id);localStorage.setItem('qa-reg-seeded','1');}},trip);
    const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(String(e)));
    await p.goto(app,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.VoyageUI?.pages?.foods);
    const snapshot=await p.evaluate(()=>JSON.stringify(VoyageUI.current()));
    const pages=await p.evaluate(()=>Object.keys(VoyageUI.pages).sort());
    const rows={};
    for(const page of baselinePages){
     await p.evaluate(id=>VoyageUI.showPage(id),page);
     if(page==='expenses')await p.locator('#v1Content').getByText('目前無法取得有效參考匯率；新增費用時可手動輸入。',{exact:true}).waitFor({timeout:20000});
     if(page==='foods'||page==='ideas'){
      const map=p.locator('#v1Content .voyage-map-canvas');
      await map.scrollIntoViewIfNeeded();
      // Blocked external tiles force the same existing Leaflet fallback in both versions.
      await p.locator('#v1Content .voyage-map-canvas[data-basemap="fallback"]').waitFor({timeout:20000});
      await p.locator('#v1Content .leaflet-control-zoom').waitFor({timeout:20000});
     }
     const result=await p.locator('#v1Content').evaluate(el=>({text:el.innerText,buttons:[...el.querySelectorAll('button')].map(b=>b.textContent),fields:[...el.querySelectorAll('input,select,textarea')].map(f=>[f.id,f.type,f.value])}));
     rows[page]={text:normalize(result.text),buttons:result.buttons.map(normalize),fields:result.fields};
    }
    await p.evaluate(()=>VoyageUI.showPage('collab'));
    const collab=await p.locator('#v1Content').evaluate(el=>{const c=el.cloneNode(true);for(const d of c.querySelectorAll('details'))if(d.querySelector('summary')?.textContent==='離線使用與備份')d.remove();return c.textContent;});
    const after=await p.evaluate(()=>JSON.stringify(VoyageUI.current()));
    // Existing formal app fills these three missing legacy defaults on page visits. No other mutations allowed.
    const expected=JSON.parse(snapshot);expected.packing[0].checkedBy??={};expected.packingCollapsed??=false;expected.unplannedEvents??=[];
    assert.deepEqual(JSON.parse(after),expected,'unexpected navigation mutation '+version);
    assert.deepEqual(errors,[],'uncaught page errors '+version);
    results.push({snapshot,after,pages,rows,collab:normalize(collab)});
   }finally{await ctx.close();}
  }
  assert.deepEqual(results[1],results[0],name+' '+width+' non-wishlist UI or trip data differs');
  console.log('WHOLE_APP_DIFFERENTIAL_PASS',name,width,baselinePages.length,'unchanged pages plus existing collaboration controls and original data');
 }}finally{await browser.close();}
}
