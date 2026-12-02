import assert from 'node:assert/strict';
import {request} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium,webkit}=require('playwright-core');

const origin='http://127.0.0.1:'+(process.env.VOYAGE_QA_PORT||8173);
const app=origin+'/voyage-travel-app/';
function local(url,options = {}){
 return new Promise((resolve,reject)=>{
  const req=request(url,options,res=>{
   const chunks=[];
   res.on('data',part=>chunks.push(part));
   res.on('end',()=>resolve({status:res.statusCode,json:()=>Promise.resolve(JSON.parse(Buffer.concat(chunks).toString()))}));
  });
  req.on('error',reject);
  req.end(options.body);
 });
}
const mode=process.argv[2]||'chromium';
const privateData=process.env.VOYAGE_QA_INPUT;
const artifacts=process.env.VOYAGE_QA_ARTIFACTS;
const original=JSON.parse(await readFile(privateData,'utf8'))[0];
const blind=JSON.parse(await readFile(process.env.VOYAGE_QA_SHARES || new URL('qa-new-places.json',import.meta.url),'utf8'));
const country={
 TH:['泰國','曼谷',13.7385,100.5590,'Asia/Bangkok'],
 KR:['韓國','首爾',37.5665,126.9780,'Asia/Seoul'],
 JP:['日本','東京',35.6762,139.6503,'Asia/Tokyo'],
 TW:['台灣','台北',25.0375,121.5637,'Asia/Taipei']
};
const people=['QA 旅伴 A','QA 旅伴 B'];
const finalFive=process.argv.includes('--final-five') ? JSON.parse(await readFile(process.env.VOYAGE_QA_FINAL_FIVE,'utf8')) : null;
const sharedVenue=process.argv.includes('--shared-venue');
const existingOnly=process.argv.includes('--existing');
const raceOnly=process.argv.includes('--races');
const dayOnly=process.argv.includes('--daily');
const sharesOnly=process.argv.includes('--shares-only');
const withRoad=process.argv.includes('--monitor-road');
const monitorOnly=withRoad || process.argv.includes('--monitor-repair');
const tid='qa-geo-shared', cloud='qa-geo-row';
const places=Object.entries(country).map(([code,[label,city,lat,lon,tz]])=>({
 id:code==='TH'?tid:'qa-geo-'+code,name:'隔離驗收 '+city,country:label,city,countryCode:code,tz,lat,lon,
 days:[[]],people,packing:[],wishlist:[],expenses:[],foodWishlist:[],ideaPlaces:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD',
 ...(code==='TH'?{friendsOwnerNickname:people[0]}:{})
}));
if(finalFive){
  places[0].foodWishlist=finalFive.previouslyLocated.filter(row=>row.list==='foods');
  places[0].ideaPlaces=finalFive.previouslyLocated.filter(row=>row.list==='ideas');
}
if(existingOnly) Object.assign(places[0],{foodWishlist:original.food,ideaPlaces:original.ideas});
if(monitorOnly){
  places[0].days=[original.food.slice(0,3).map((item,i)=>({id:item.id,name:item.name,
    mapUrl:item.url,time:`1${i}:00`,type:'place'}))];
}
const thumb={width:390,height:844};
const b=mode==='webkit'?await webkit.launch({executablePath:process.env.VOYAGE_WEBKIT}):
 await chromium.launch({executablePath:process.env.VOYAGE_CHROMIUM,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
await mkdir(artifacts,{recursive:true});
const records={engine:mode,scenarios:[],blind:[],net:{}};
const bitmap=(name,p)=>p.screenshot({path:artifacts+'/'+mode+'-'+name+'.png'});
const publicMapAssets=new Set(['tiles.openfreemap.org','tile.openstreetmap.org','a.tile.openstreetmap.org','b.tile.openstreetmap.org','c.tile.openstreetmap.org','unpkg.com']);
const staticCache=new Map();

const savedFinalPositions={};
if(finalFive){
  const db=new DatabaseSync(process.env.VOYAGE_LOCATION_DB,{readOnly:true});
  const lookup=db.prepare("SELECT result FROM location_jobs WHERE country='TH' AND url=?");
  for(const row of finalFive.previouslyLocated){
    const value=lookup.get(row.url);
    assert.ok(value,row.name);
    savedFinalPositions['voyage-open-position-v1:'+JSON.stringify(['TH',row.url])]=value.result;
  }
  db.close();
}

async function browserContext(member,initialTrip=tid,geoError=0) {
  const ctx=await b.newContext({viewport:thumb,isMobile:true,hasTouch:true,serviceWorkers:'block',geolocation:{latitude:13.7385,longitude:100.559}});
  await ctx.addInitScript(({places,tid,cloud,member,people,initialTrip,geoError,savedFinalPositions})=>{
    for(const [key,value] of Object.entries(savedFinalPositions))localStorage.setItem(key,value);
    if(geoError)Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_,reject){queueMicrotask(()=>reject({code:geoError}));}}});
    const actor=member?'qa-b':'qa-a', seed=structuredClone(places);
    seed[0].cloudId=cloud;seed[0].cloudVersion=1;seed[0].friendsOriginalId=tid;
    if(!sessionStorage.getItem('voyage-qa-seeded')){
      localStorage.setItem('voyage-v02',JSON.stringify(seed));
      localStorage.setItem('voyage-v02-active-id',initialTrip);
      localStorage.setItem('voyage-friends-auth-1',JSON.stringify({access_token:actor,refresh_token:actor,user:{id:actor,user_metadata:{nickname:people[member]}},voyageIdentity:{id:actor,nickname:people[member]},expires_at:Date.now()/1000+36000}));
      localStorage.setItem('voyage-friends-state-1',JSON.stringify({[cloud]:{version:1,base:places[0],name:people[member]}}));
      sessionStorage.setItem('voyage-qa-seeded','1');
    }
    const native=window.fetch.bind(window);
    window.fetch=(input,settings)=>{
      if(typeof input==='string'&&input.startsWith('https://jebxjyxpuxgnmowndhqb.supabase.co/')) {
        const url=new URL(input);return native(url.pathname+url.search,settings);
      }
      return native(input,settings);
    };
  },{places,tid,cloud,member,people,initialTrip,geoError,savedFinalPositions});
  await ctx.route(/^https:\/\//,async route=>{
    const u=new URL(route.request().url());
    if(!publicMapAssets.has(u.hostname)) return route.abort();
    if(u.hostname==='unpkg.com'&&!u.pathname.startsWith('/leaflet@1.9.4/')) return route.abort();
    if(u.pathname==='/'||u.pathname.endsWith('.png')&&u.hostname==='unpkg.com') return route.abort();
    try {
      if(!staticCache.has(u.href)){
        staticCache.set(u.href,fetch(u,{redirect:'error',signal:AbortSignal.timeout(15000)}).then(async r=>({
          status:r.status,headers:Object.fromEntries([...r.headers].filter(([k])=>!['content-encoding','content-length','transfer-encoding','set-cookie','connection'].includes(k))),
          body:Buffer.from(await r.arrayBuffer())
        })).catch(e=>{staticCache.delete(u.href);throw e;}));
      }
      const response=await staticCache.get(u.href);
      records.net[u.hostname]=(records.net[u.hostname]||0)+1;
      return route.fulfill(response);
    }catch{return route.abort();}
  });
  const page=await ctx.newPage();
  page.on('dialog',d=>d.accept());
  page.on('pageerror',e=>{(records.errors||=[]).push(e.message);});
  await page.goto(app,{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>typeof window.VoyageUI?.showPage==='function');
  return {ctx,page};
}
const show=(p,n)=>p.evaluate(n=>window.VoyageUI.showPage(n),n);
const card=(p,name,list='ideas')=>p.locator(list==='ideas'?'#v1Content .ideas-card':'#v1Content .v3-food-row').filter({hasText:name});
const badge=(p,name,list)=>card(p,name,list).locator('.voyage-location-badge');
const newItem=async(p,name,url,list='ideas',notes='第一行\n第二行')=>{
  const forms=list==='ideas'?['新增地點／貼上網址','#vIdeaName','#vIdeaUrl','#vIdeaNotes']:['收藏想吃的','#vFoodName','#vFoodURL','#vFoodNotes'];
  await p.getByRole('button',{name:new RegExp(forms[0])}).click();
  await p.locator(forms[1]).fill(name);
  if(url) await p.locator(forms[2]).fill(url);
  await p.locator(forms[3]).fill(notes);
  await p.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
};
const waitBadge=async (p,name,list,expected)=>{
  const field=badge(p,name,list);
  await p.waitForFunction(({selector,name,expected})=>{
    const card=[...document.querySelectorAll(selector)].find(e=>e.textContent.includes(name));
    const status=card?.querySelector('[data-location-status]')?.dataset.locationStatus;
    return !!status&&(expected?status===expected:status!=='loading');
  },{selector:list==='foods'?'#v1Content .v3-food-row':'#v1Content .ideas-card',name,expected},{timeout:18000});
  return field.getAttribute('data-location-status');
};
const existing=original.food.find(x=>x.name.includes('Lon Lon'));
const replace=original.food.find(x=>/fran/i.test(x.name));
let activePage;
try {
  const setup=await local(origin+'/qa/seed',{method:'POST',headers:{'Content-Type':'application/json','X-Voyage-QA':'isolated'},body:JSON.stringify({id:cloud,owner:'qa-a',version:1,payload:places[0]})});
  assert.equal(setup.status,200);
  const {page:a,ctx:aCtx}=await browserContext(0);
  activePage=a;
  const {page:c,ctx:cCtx}=await browserContext(1);
  if(finalFive) {
    const pane = page=>page.locator('#v1Content .voyage-collection-map');
    const data=new DatabaseSync(process.env.VOYAGE_LOCATION_DB,{readOnly:true});
    const byUrl=data.prepare("SELECT result,attempts,next_attempt FROM location_jobs WHERE country='TH' AND url=?");
    const result=url=>{
      const row=byUrl.get(url);
      return row ? {...JSON.parse(row.result),attempts:row.attempts,final:row.next_attempt===null} : null;
    };
    const baseline = new Map();
    for (const item of finalFive.previouslyLocated) {
      const record = await result(item.url);
      assert.equal(record.status,'located',item.name);
      baseline.set(item.url,record.place);
    }
    records.regression=finalFive.previouslyLocated.length;
    for (const [i,item] of finalFive.five.entries()) {
      const label='QA 收藏 '+(i+1);
      await show(a,item.list);await show(c,item.list);
      const request=a.waitForRequest(req=>req.url().endsWith('/qa/locate')&&req.postDataJSON()?.url===item.url);
      await newItem(a,label,item.url,item.list);
      assert.deepEqual((await request).postDataJSON(),{url:item.url,country:'TH',address:''});
      await waitBadge(a,label,item.list);
      await waitBadge(c,label,item.list);
      const expiry=Date.now()+26000;
      let outcome;
      do {
        outcome=await result(item.url);
        if(outcome?.final||outcome?.status==='located')break;
        await new Promise(resolve=>setTimeout(resolve,400));
      } while(Date.now()<expiry);
      assert.ok(outcome&&outcome.final, label+' resolved to a terminal monitoring result');
      const actual=await waitBadge(a,label,item.list,outcome.status);
      const peer=await waitBadge(c,label,item.list,outcome.status);
      const id=await a.evaluate(({label,list})=>{
        const rows=window.VoyageUI.current()[list==='foods'?'foodWishlist':'ideaPlaces'];
        return rows.find(row=>row.name===label).id;
      },{label,list:item.list});
      const pin=page=>pane(page).locator('[data-pin~="'+id+'"]');
      let rendered=false;
      if(outcome.status==='located'){
        for(const page of [a,c]){
          await badge(page,label,item.list).click();
          await pin(page).click();
          assert.equal(await pane(page).locator('.voyage-location-detail h4').textContent(),label);
        }
        rendered=true;
      } else {
        for(const page of [a,c])assert.equal(await pin(page).count(),0);
      }
      let originalAddressLink=false;
      if(rendered){
        const address=pane(c).locator('.voyage-location-detail .voyage-location-address');
        assert.equal(await address.getAttribute('href'),new URL(item.url).href);
        originalAddressLink=true;
        await bitmap('original-address-'+(i+1),c);
      }
      records.blind.push({name:item.name,status:actual,peer,rendered,originalAddressLink,
        place:outcome.place,reason:outcome.reason,
        source:outcome.place?.source,attempts:outcome.attempts,final:outcome.final});
      await writeFile(artifacts+'/'+mode+'-partial.json',JSON.stringify(records,null,2));
    }
    records.gps=[];
    const positions=[{latitude:13.73850,longitude:100.55900},{latitude:13.71870,longitude:100.51410}];
    const planar=(point,position)=>{
      const radians=Math.PI/180;
      return 6371*Math.hypot((point.lat-position.latitude)*radians,
        (point.lon-position.longitude)*radians*Math.cos((point.lat+position.latitude)*radians/2));
    };
    for(const list of ['foods','ideas']){
      await show(a,list);
      await pane(a).locator('[data-basemap=bright]').waitFor({timeout:25000});
      const controls=finalFive.previouslyLocated.filter(row=>row.list===list);
      for(const row of controls)await waitBadge(a,row.name,list,'located');
      await aCtx.grantPermissions(['geolocation'],{origin});
      for(const [index,position] of positions.entries()){
        await aCtx.setGeolocation({...position,accuracy:6});
        await pane(a).getByRole('button',{name:'我的位置'}).click();
        await pane(a).locator('.voyage-location-here').waitFor();
        const measured=controls.map(row=>({...row,km:planar(baseline.get(row.url),position)})).sort((x,y)=>x.km-y.km);
        const selected=measured[0];
        await a.waitForFunction(({name,list,km})=>{
          const selector=list==='foods'?'#v1Content .v3-food-row':'#v1Content .ideas-card';
          const row=[...document.querySelectorAll(selector)].find(row=>row.textContent.includes(name));
          const text=row?.querySelector('.voyage-location-badge')?.textContent || '';
          return Math.abs(Number(text.match(/[\d.]+(?= 公里)/)?.[0])-km)<0.015;
        },{name:selected.name,list,km:selected.km});
        await pane(a).getByRole('button',{name:'全部',exact:true}).click();
        const me=await pane(a).locator('.voyage-location-here').boundingBox();
        const map=await pane(a).locator('.maplibregl-map').boundingBox();
        assert.ok(Math.abs(me.x+me.width/2-map.x-map.width/2)<3);
        assert.ok(Math.abs(me.y+me.height/2-map.y-map.height/2)<3);
        const outcomes=[];
        for(const radius of [1,3,5,Infinity]){
          await pane(a).locator('[data-radius="'+radius+'"]').click();
          const expected=measured.filter(row=>row.km<=radius);
          const rowId=controls.map(row=>row.id);
          const sorted=await a.evaluate(({ids,list})=>{
            const rows=[...document.querySelectorAll(list==='foods'?'#v1Content .v3-food-row':'#v1Content .ideas-card')];
            const source=window.VoyageUI.current()[list==='foods'?'foodWishlist':'ideaPlaces'];
            return rows.filter(row=>!row.hidden).map(row=>({
              id:source.find(x=>ids.includes(x.id)&&row.textContent.includes(x.name))?.id,
              distance:row.querySelector('.voyage-location-badge')?.textContent
            })).filter(x=>x.id);
          },{ids:rowId,list});
          assert.deepEqual(sorted.map(row=>row.id),expected.map(row=>row.id));
          sorted.forEach((row,i)=>assert.ok(Math.abs(Number(row.distance.match(/[\d.]+(?= 公里)/)?.[0])-expected[i].km)<0.015));
          const markerIds=await pane(a).locator('[data-pin]').evaluateAll(pins=>pins.flatMap(pin=>pin.dataset.pin.split(' ')));
          assert.deepEqual(markerIds.filter(id=>rowId.includes(id)).sort(),expected.map(row=>row.id).sort());
          outcomes.push({radius:Number.isFinite(radius)?radius:'all',count:expected.length});
        }
        records.gps.push({list,position,outcomes});
        await bitmap('gps-'+list+'-'+(index+1),a);
      }
    }
    for(const error of [1,3]){
      const fresh=await browserContext(0,tid,error);
      await show(fresh.page,'foods');
      await pane(fresh.page).getByRole('button',{name:'我的位置'}).click();
      await pane(fresh.page).getByText(error===1?/定位權限未開啟/:/定位逾時/).waitFor();
      assert.equal(await pane(fresh.page).locator('.voyage-location-here').count(),0);
      assert.ok(await card(fresh.page,finalFive.previouslyLocated.find(item=>item.list==='foods').name,'foods').isVisible());
      await fresh.ctx.close();
    }
    for(const [url,point] of baseline)assert.deepEqual(result(url).place,point);
    const successful=records.blind.findIndex(item=>item.rendered && finalFive.five[records.blind.indexOf(item)].list==='foods');
    if(successful>=0){
      const {list}=finalFive.five[successful];
      const label='QA 收藏 '+(successful+1);
      const replacement=finalFive.previouslyLocated.find(item=>item.list===list).url;
      await show(a,list);await show(c,list);
      await card(a,label,list).getByRole('button',{name:'編輯',exact:true}).click();
      await a.locator(list==='foods'?'#vFoodEditURL':'#vIdeaUrl').fill(replacement);
      await a.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
      const id=await c.waitForFunction(({label,replacement,list})=>{
        const rows=window.VoyageUI.current()[list==='foods'?'foodWishlist':'ideaPlaces'];
        return rows.find(row=>row.name===label&&row.url===replacement)?.id;
      },{label,replacement,list}).then(handle=>handle.jsonValue());
      const renderedPin=page=>pane(page).locator('[data-pin~="'+id+'"]');
      const oldPointId=finalFive.previouslyLocated.find(item=>item.url===replacement).id;
      await pane(c).locator('[data-pin~="'+id+'"][data-pin~="'+oldPointId+'"]').waitFor();
      const cached=await c.evaluate(url=>JSON.parse(localStorage.getItem('voyage-open-position-v1:'+JSON.stringify(['TH',url]))).place,replacement);
      assert.deepEqual(cached,baseline.get(replacement));
      await card(c,label,list).getByRole('button',{name:/移除收藏|刪除收藏|刪除/}).click();
      await card(a,label,list).waitFor({state:'detached'});
      assert.equal(await renderedPin(a).count(),0);
      records.scenarios.push('A 改網址後 B 沿用新地點座標，B 刪除後 A 自動移除對應圖釘');
    }
    data.close();
    records.scenarios.push('12 筆舊座標原位保留、五筆新收藏在雙旅伴同步、GPS 雙位置與篩選比對、權限拒絕及逾時');
  } else if(sharedVenue) {
    const alias=JSON.parse(await readFile(process.env.VOYAGE_QA_VENUE,'utf8'));
    for(const list of ['foods','ideas']){
      const results=[];
      await show(a,list);await show(c,list);
      const pane=page=>page.locator('#v1Content .voyage-collection-map');
      await pane(a).locator('[data-basemap=bright]').waitFor();
      for(let n=1;n<=5;n++){
        await newItem(a,'QA 商場店家 '+n,alias.url,list,'備註 '+n);
        await waitBadge(c,'QA 商場店家 '+n,list,'located');
      }
      const grouped=page=>pane(page).getByRole('button',{name:'同位置 5 筆收藏'});
      await grouped(c).click();
      const choices=pane(c).locator('.voyage-location-choices');
      assert.equal(await choices.getByRole('button').count(),5);
      await bitmap('shared-'+list,c);
      const ids=(await grouped(c).getAttribute('data-pin')).split(' ');
      assert.equal(new Set(ids).size,5);
      for(let n=1;n<=5;n++){
        await grouped(c).click();
        await choices.getByRole('button',{name:'QA 商場店家 '+n,exact:true}).click();
        const detail=pane(c).locator('.voyage-location-detail');
        assert.equal(await detail.locator('h4').textContent(),'QA 商場店家 '+n);
        assert.equal(await detail.locator('.voyage-location-notes').textContent(),'備註 '+n);
        const link=detail.locator('.voyage-location-address');
        assert.equal(await link.getAttribute('href'),new URL(alias.url).href);
        if(n===1){
          let capture;
          const requested=new Promise(resolve=>{capture=resolve;});
          await cCtx.route(url=>url.href===new URL(alias.url).href,route=>{
            capture(route.request().url());
            return route.fulfill({status:200,body:'QA navigation captured'});
          });
          const popup=c.waitForEvent('popup');
          await link.click();
          const addressed=await popup;
          assert.equal(await requested,new URL(alias.url).href);
          await addressed.close();
          await bitmap('shared-address-'+list,c);
        }
      }
      await card(a,'QA 商場店家 3',list).getByRole('button',{name:'編輯',exact:true}).click();
      const edt=a.locator(list==='foods'?'#vFoodEditNotes':'#vIdeaNotes');
      await edt.fill('旅伴改過的獨立備註');
      await a.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
      await card(c,'QA 商場店家 3',list).getByText('旅伴改過的獨立備註').waitFor();
      await c.bringToFront();
      await card(c,'QA 商場店家 5',list).getByRole('button',{name:/移除收藏|刪除收藏|刪除/}).click();
      await card(c,'QA 商場店家 5',list).waitFor({state:'detached',timeout:12000});
      const expires=Date.now()+18000;
      for(;;) {
        const snapshot=await local(origin+'/qa/operations').then(r=>r.json());
        const key=list==='foods'?'foodWishlist':'ideaPlaces';
        if(!snapshot.row.payload[key].some(item=>item.name==='QA 商場店家 5'))break;
        assert.ok(Date.now()<expires,'The isolated server retains the deleted item');
        await new Promise(resolve=>setTimeout(resolve,400));
      }
      await a.bringToFront();
      const four=pane(a).getByRole('button',{name:'同位置 4 筆收藏'});
      await a.waitForFunction(list=>{
        const collection=window.VoyageUI.current()[list==='foods'?'foodWishlist':'ideaPlaces'];
        return !collection.some(item=>item.name==='QA 商場店家 5') &&
          collection.filter(item=>item.name.startsWith('QA 商場店家 ')).length===4;
      },list,{timeout:22000});
      await pane(a).scrollIntoViewIfNeeded();
      await four.waitFor();
      const denyLocation=route=>route.abort();
      await aCtx.route('**/qa/locate',denyLocation);
      await a.reload({waitUntil:'domcontentloaded'});
      await a.waitForFunction(()=>typeof window.VoyageUI?.showPage==='function');
      await show(a,list);
      await pane(a).scrollIntoViewIfNeeded();
      await four.waitFor({timeout:22000});
      await aCtx.unroute('**/qa/locate',denyLocation);
      assert.equal(new Set((await four.getAttribute('data-pin')).split(' ')).size,4);
      assert.equal(await card(a,'QA 商場店家 5',list).count(),0);
      results.push({list,added:5,uniqueIds:ids.length,afterDeleteAndReload:4,addressOpenedOriginal:true});
      (records.sharedVenue||=[]).push(...results);
    }
  } else if(monitorOnly) {
    const repairUrl=process.env.VOYAGE_QA_REAL_REPAIR_URL||existing.url;
    await show(a,'ideas');await show(c,'ideas');
    await newItem(a,'QA 自動導正共編',repairUrl);
    await waitBadge(a,'QA 自動導正共編','ideas','pending');
    await waitBadge(a,'QA 自動導正共編','ideas','located');
    await waitBadge(c,'QA 自動導正共編','ideas','located');
    for(const p of [a,c]){
      const pane=p.locator('#v1Content .voyage-collection-map');
      await pane.locator('[data-basemap=bright]').waitFor({timeout:30000});
      await badge(p,'QA 自動導正共編').click();
      await pane.locator('[data-pin]').filter({hasText:'●'}).first().click();
      assert.equal(await pane.locator('.voyage-location-notes').textContent(),'第一行\n第二行');
    }
    await bitmap('monitor-guest',c);
    records.scenarios.push(process.env.VOYAGE_QA_REAL_REPAIR_URL?
      '前輪實際待定位地點透過開放資料完成自動導正，兩獨立會話自動出現 Bright 圖釘':
      '受控來源中斷後，監控取回前輪已驗證的開放座標，兩獨立會話自動出現 Bright 圖釘');
    const cached=await a.evaluate(url=>localStorage.getItem('voyage-open-position-v1:'+JSON.stringify(['TH',url])),repairUrl);
    assert.ok(cached);
    await card(c,'QA 自動導正共編').getByRole('button',{name:'編輯',exact:true}).click();
    await c.locator('#vIdeaName').fill('QA 座標不變');
    await c.locator('#vIdeaNotes').fill('僅修改備註');
    await c.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
    await waitBadge(a,'QA 座標不變','ideas','located');
    assert.equal(await a.evaluate(url=>localStorage.getItem('voyage-open-position-v1:'+JSON.stringify(['TH',url])),repairUrl),cached);
    records.scenarios.push('共編修改名稱及備註，已保存的經緯度保持一致');
    await c.route('**/qa/locate',route=>route.abort());
    await c.reload({waitUntil:'domcontentloaded'});
    await c.waitForFunction(()=>typeof window.VoyageUI?.showPage==='function');
    await show(c,'ideas');
    await waitBadge(c,'QA 座標不變','ideas','located');
    records.scenarios.push('定位服務斷線後重新整理，已保存座標仍顯示');
    if(withRoad){
      await a.locator('[data-tablink=itinerary]').click();
      const pane=a.locator('#itinerary .voyage-collection-map');
      await pane.evaluate(el=>el.scrollIntoView({block:'center'}));
      await pane.locator('[data-basemap=bright]').waitFor({timeout:30000});
      const routed=a.waitForResponse(r=>r.url().endsWith('/qa/route'));
      await pane.getByRole('button',{name:'規劃道路路線'}).click();
      const result=await (await routed).json();
      assert.equal(result.status,'routed');
      assert.equal(result.legs,2);
      await pane.getByText(/道路順序已連線/).waitFor();
      records.road={distanceMeters:result.distanceMeters,legs:result.legs,vertices:result.geometry.coordinates.length};
      await bitmap('real-osrm-road',a);
      records.scenarios.push('三個原行程點保持順序，畫出真實 OSRM 道路折線');
    }
  } else if(dayOnly) {
    await show(a,'ideas');
    await newItem(a,'QA 地點加入日程',existing.url);
    await waitBadge(a,'QA 地點加入日程','ideas','located');
    await card(a,'QA 地點加入日程').getByRole('button',{name:'加入每日行程'}).click();
    await a.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
    await card(a,'QA 地點加入日程').locator('.ideas-status').waitFor();
    await a.locator('[data-tablink=itinerary]').click();
    const pane=a.locator('#itinerary .voyage-collection-map');
    await pane.locator('[data-pin]').waitFor({timeout:25000});
    await a.locator('#itinerary #events .v3-schedule-event .v3-event-name').click();
    await pane.locator('.voyage-location-detail h4').waitFor({state:'visible',timeout:8000});
    await pane.locator('[data-pin]').click();
    assert.equal(await pane.locator('.voyage-location-detail h4').textContent(),'QA 地點加入日程');
    await bitmap('daily',a);
    records.scenarios.push('行程名單加入每日行程後，沿用已定位的原地址／URL，在每日地圖可點開');
    await a.locator('#itinerary #events .v3-schedule-event').filter({hasText:'QA 地點加入日程'}).locator('.v3-event-name').dblclick();
    await a.locator('#v1DeleteScheduledEvent').click();
    await show(a,'ideas');
    await waitBadge(a,'QA 地點加入日程','ideas','located');
    assert.equal(await card(a,'QA 地點加入日程').locator('.ideas-status').count(),0);
    records.scenarios.push('以原日程編輯入口刪除事件後，原收藏仍定位，已加入狀態消失');
    await newItem(a,'QA 同址獨立收藏',existing.url);
    await waitBadge(a,'QA 同址獨立收藏','ideas','located');
    await badge(a,'QA 同址獨立收藏','ideas').click();
    const listPanel=a.locator('#v1Content .voyage-collection-map');
    await listPanel.locator('[aria-label="同位置 2 筆收藏"]').click();
    for(const name of ['QA 地點加入日程','QA 同址獨立收藏']){
      await listPanel.locator('.voyage-location-choices').getByRole('button',{name,exact:true}).click();
      assert.equal(await listPanel.locator('.voyage-location-detail h4').textContent(),name);
    }
    await bitmap('same-position',a);
    records.scenarios.push('同一真實網址的兩筆收藏可由重疊圖釘分別點選，保留各自的收藏 ID');
    await show(a,'history');
    await a.locator('#v1Content .v1-item').filter({hasText:'隔離驗收 東京'}).getByRole('button',{name:'開啟',exact:true}).click();
    assert.equal(await a.evaluate(()=>window.VoyageUI.current().id),'qa-geo-JP');
    await show(a,'ideas');
    assert.equal(await card(a,'QA 地點加入日程').count(),0);
    assert.equal(await a.locator('#v1Content [data-pin]').count(),0);
    records.scenarios.push('從歷史旅行開啟日本後，不會帶入泰國收藏或圖釘');

  } else if (raceOnly) {
    await show(a,'foods');await show(c,'foods');
    const holdResponse = async (p,url) => {
      let arrive,finish,complete;
      const received = new Promise(r=>arrive=r), release = new Promise(r=>finish=r), completed=new Promise(r=>complete=r);
      const intercept = async route=>{
        const body=route.request().postDataJSON();
        if(body?.url!==url) return route.continue();
        const real=await local(origin+'/qa/locate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        const resolved=await real.json();
        arrive(resolved);
        await release;
        try {await route.fulfill({status:real.status,json:resolved});} finally {complete();}
      };
      await p.route('**/qa/locate',intercept);
      return {received,finish:async()=>{finish();await completed;await p.unroute('**/qa/locate',intercept);}};
    };
    const replacement = await local(origin+'/qa/locate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:replace.url,country:'TH'})}).then(r=>r.json());
    assert.equal(replacement.status,'located');
    const hold=await holdResponse(a,existing.url);
    await newItem(a,'QA 延遲改址',existing.url,'foods');
    assert.equal((await hold.received).status,'located');
    await card(a,'QA 延遲改址','foods').getByRole('button',{name:'編輯',exact:true}).click();
    await a.locator('#vFoodEditURL').fill(replace.url);
    await a.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
    await waitBadge(a,'QA 延遲改址','foods','located');
    await hold.finish();
    await badge(a,'QA 延遲改址','foods').click();
    assert.equal(await a.locator('#v1Content .voyage-location-detail a').first().getAttribute('href'),replace.url);
    records.scenarios.push('舊網址真實定位回應延後返回，畫面仍採用新網址');
    const delayed=new URL(existing.url);
    delayed.hash='voyage-private-qa';
    const deletion=await holdResponse(a,delayed.href);
    await newItem(a,'QA 延遲刪除',delayed.href,'foods');
    assert.equal((await deletion.received).status,'located');
    await card(c,'QA 延遲刪除','foods').getByRole('button',{name:'移除收藏',exact:true}).click({timeout:22000});
    await card(a,'QA 延遲刪除','foods').waitFor({state:'detached',timeout:22000});
    await deletion.finish();
    const rows=await local(origin+'/qa/operations').then(r=>r.json());
    assert.ok(!rows.row.payload.foodWishlist.some(x=>x.name==='QA 延遲刪除'));
    assert.equal(await card(a,'QA 延遲刪除','foods').count(),0);
    records.scenarios.push('已刪除收藏沒有因延遲的真實定位回應而重現');
    records.sync=rows.operations;
    await bitmap('race',a);
  } else if(existingOnly) {
    records.existing=[];
    for (const [list,items] of [['foods',original.food],['ideas',original.ideas]]) {
      await show(a,list);
      for(const item of items) {
        const status=await waitBadge(a,item.name,list);
        let marker=false;
        if(status==='located') {
          await badge(a,item.name,list).click();
          const pane=a.locator('#v1Content .voyage-collection-map');
          const pin=pane.locator('[data-pin~="'+item.id+'"]');
          await pin.waitFor({timeout:20000});
          await pin.click();
          const choices=pane.locator('.voyage-location-choices');
          if(await choices.isVisible()) await choices.getByRole('button',{name:item.name,exact:true}).click();
          assert.equal(await pane.locator('.voyage-location-detail h4').textContent(),item.name);
          if(item.address) assert.ok((await pane.locator('.voyage-location-detail').textContent()).includes(item.address));
          if(item.notes) assert.equal(await pane.locator('.voyage-location-notes').textContent(),item.notes);
          marker=true;
        }
        records.existing.push({id:item.id,name:item.name,list,status,marker});
      }
      await bitmap('existing-'+list,a);
    }
  } else if (!sharesOnly) {
  await show(a,'foods');await show(c,'foods');
  const report=await local(origin+'/qa/locate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:existing.url,country:'TH'})}).then(x=>x.json());
  const second=await local(origin+'/qa/locate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:replace.url,country:'TH'})}).then(x=>x.json());
  records.controlLocations=[report,second];
  await newItem(a,'QA 新增收藏',existing.url,'foods');
  await waitBadge(a,'QA 新增收藏','foods',report.status);
  await waitBadge(c,'QA 新增收藏','foods',report.status);
  records.scenarios.push('A 新增，B 由隔離 CAS 服務收到收藏且狀態一致');
  if(report.status==='located') {
    const pane=a.locator('#v1Content .voyage-collection-map');
    await pane.locator('[data-basemap=bright]').waitFor({timeout:25000});
    await badge(a,'QA 新增收藏','foods').click();
    await pane.locator('[data-pin]').first().click();
    assert.equal(await pane.locator('.voyage-location-notes').textContent(),'第一行\n第二行');
    await bitmap('new-pin',a);
    await bitmap('peer-pin',c);
    records.scenarios.push('A、B 共用定位結果，真實 Bright 圖磚與新增圖釘可點擊');
    await aCtx.grantPermissions(['geolocation'],{origin});
    await pane.getByRole('button',{name:'我'+'的位置'}).click();
    await pane.locator('.voyage-location-here').waitFor({timeout:8000});
    for(const radius of [1,3,5,Infinity]) await pane.locator('[data-radius="'+radius+'"]').click();
    await bitmap('gps',a);
    records.scenarios.push('實際瀏覽器定位及 1／3／5 公里篩選');
  }
  await card(a,'QA 新增收藏','foods').getByRole('button',{name:'編輯',exact:true}).click();
  await a.locator('#vFoodEditURL').fill(replace.url);
  await a.locator('#v1Dialog').getByRole('button',{name:'儲存',exact:true}).click();
  await c.waitForFunction(url=>JSON.parse(localStorage.getItem('voyage-v02')).some(t=>t.foodWishlist?.some(x=>x.name==='QA 新增收藏'&&x.url===url)),replace.url,{timeout:20000});
  await waitBadge(c,'QA 新增收藏','foods',second.status);
  records.scenarios.push('A 改網址，B 看到新網址和重新定位結果');
  const del=card(c,'QA 新增收藏','foods').getByRole('button',{name:/^(移除收藏|刪除收藏)$/});
  await del.click();
  await card(a,'QA 新增收藏','foods').waitFor({state:'detached',timeout:22000});
  assert.equal(await a.locator('#v1Content [data-pin]').count(),0);
  records.scenarios.push('B 刪除，A 自動移除收藏與圖釘');

  await show(a,'ideas');await show(c,'ideas');
  await Promise.all([newItem(a,'QA 同時 A','https://www.threads.com/'),newItem(c,'QA 同時 B','https://www.youtube.com/')]);
  for(const p of [a,c]) for(const name of ['QA 同時 A','QA 同時 B']) await waitBadge(p,name,'ideas','non-map');
  records.scenarios.push('A、B 同時新增，兩筆資料均保留且同步');
  await cCtx.setOffline(true);
  await newItem(c,'QA 離線新增','');
  await waitBadge(c,'QA 離線新增','ideas','missing');
  assert.equal(await card(a,'QA 離線新增').count(),0);
  await cCtx.setOffline(false);
  await waitBadge(a,'QA 離線新增','ideas','missing');
  records.scenarios.push('B 離線新增仍儲存，恢復後 A 自動收到');
  records.sync=await local(origin+'/qa/operations').then(r=>r.json()).then(x=>x.operations);
  }


} catch(e) {
  records.fatal=e.stack;
  if(sharedVenue){
    const snapshot=await local(origin+'/qa/operations').then(r=>r.json()).catch(()=>null);
    records.sharedDiagnostics={operations:snapshot?.operations?.slice(-15),
      payload:(['foodWishlist','ideaPlaces'].map(key=>[key,snapshot?.row?.payload?.[key]?.map(row=>row.name)]))};
  }
  process.exitCode=1;
} finally {
 try {
  if(mode==='chromium' && activePage && !existingOnly && !raceOnly && !dayOnly && !monitorOnly && !finalFive && !sharedVenue){
    const countryPages=new Map();
    for(const [code,name,url,publisher] of blind) {
      const activeId=code==='TH'?tid:'qa-geo-'+code;
      if(!countryPages.has(code)) countryPages.set(code,(await browserContext(0,activeId)).page);
      const a=countryPages.get(code);
      assert.equal(await a.evaluate(()=>window.VoyageUI.current().id),activeId);
      await show(a,'ideas');
      const started=performance.now();
      const appResponse=a.waitForResponse(response=>{
        if(!response.url().endsWith('/qa/locate')) return false;
        return response.request().postDataJSON()?.url===url;
      },{timeout:24000}).then(async response=>({
        request:response.request().postDataJSON(),http:response.status(),result:await response.json()
      })).catch(error=>({error:error.message.split('\n')[0]}));
      await newItem(a,name,url);
      let status='timeout',reason='browser-wait',marker=false,source=null;
      try {
        status=await waitBadge(a,name,'ideas',process.env.VOYAGE_QA_WAIT_REPAIR==='1'?'located':undefined);
        const located=await local(origin+'/qa/locate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,country:code})}).then(r=>r.json());
        reason=located.reason||'';source=located.place?.source||null;
        if(status==='located') {
          await badge(a,name).click();
          const panel=a.locator('#v1Content .voyage-collection-map');
          await panel.locator('.voyage-location-detail').waitFor({state:'visible'});
          const pin=panel.locator('[data-pin]').filter({visible:true}).getByText('●',{exact:true});
          const named=panel.locator('[data-pin]').and(panel.getByRole('button',{name,exact:true}));
          if(await named.count()===1) await named.click();
          else await pin.first().click();
          assert.equal(await panel.locator('.voyage-location-detail h4').textContent(),name);
          marker=true;
          await bitmap('blind-pin-'+code,a);
        }
      }catch(e){reason+=' '+e.message.split('\n')[0];}
      const exchange=await appResponse;
      assert.equal(exchange.request?.country,code,JSON.stringify(exchange));
      records.blind.push({code,name,url,publisher,status,reason,marker,source,appResponse:exchange,milliseconds:Math.round(performance.now()-started)});
      await writeFile(artifacts+'/'+mode+'-results.json',JSON.stringify(records,null,2));
    }
    if(countryPages.size) await bitmap('blind-collection',[...countryPages.values()].at(-1));
  }
 } catch(e) {records.blindFatal=e.stack;}
  await writeFile(artifacts+'/'+mode+(existingOnly?'-existing':raceOnly?'-races':dayOnly?'-daily':'')+'-results.json',JSON.stringify(records,null,2));
  await b.close();
  console.log(JSON.stringify({engine:mode,scenarios:records.scenarios,blind:records.blind.length,fatal:records.fatal,assets:records.net}));
}
