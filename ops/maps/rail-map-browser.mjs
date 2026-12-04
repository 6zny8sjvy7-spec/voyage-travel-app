import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const trip={id:'qa-rail-th',name:'QA Thai',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[]],people:['A','B'],packing:[],wishlist:[],foodWishlist:[],ideaPlaces:[],expenses:[],settlementPayments:[],documents:[],archived:false,budget:0,currency:'TWD'};
const jp={...trip,id:'qa-rail-jp',name:'QA Japan',country:'日本',countryCode:'JP',city:'東京',tz:'Asia/Tokyo',lat:35.68,lon:139.76};
for(const [name,launcher] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await launcher.launch({headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await ctx.addInitScript(({trip,jp})=>{localStorage.setItem('voyage-v02',JSON.stringify([trip,jp]));localStorage.setItem('voyage-v02-active-id',trip.id)},{trip,jp});
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(app,{waitUntil:'domcontentloaded'});
  await page.locator('[data-tablink=transport]').click();
  const box=page.locator('#voyageRailMap');await box.locator('summary').click();
  assert.equal(await box.locator('[data-line]').count(),1+await page.evaluate(()=>Object.keys(VoyageBTSNetwork.lines).length));
  const count=await page.evaluate(()=>window.VoyageBTSNetwork.unique.length);
  assert.equal(await box.locator('[data-station]').count(),count);
  for(const line of await page.evaluate(()=>Object.keys(VoyageBTSNetwork.lines))){
   await box.locator('[data-line="'+line+'"]').click();
   assert.equal(await box.locator('[data-station]').count(),await page.evaluate(k=>new Set(VoyageBTSNetwork.lines[k].stations.map(s=>s.id)).size,line));
  }
  await box.locator('[data-line="suk"]').click();
  const v=await box.locator('svg').getAttribute('viewBox');await box.getByRole('button',{name:'放大',exact:true}).click();assert.notEqual(await box.locator('svg').getAttribute('viewBox'),v);
  await box.getByRole('button',{name:'重置',exact:true}).click();assert.equal(await box.locator('svg').getAttribute('viewBox'),v);
  // Verify full app touch input on the actual SVG; native Chromium touch via CDP.
  const rail=box.locator('svg');await rail.scrollIntoViewIfNeeded();await page.waitForTimeout(150);
  const widthOf=async()=>Number((await rail.getAttribute('viewBox')).split(/ +/)[2]);
  const readView=async()=>await rail.getAttribute('viewBox');
  const originalWidth=await widthOf();const originalScroll=await page.evaluate(()=>scrollY);
  const rect=await rail.boundingBox();const x=rect.x+rect.width*.45,y=rect.y+rect.height*.45;
  const fingers=(d,dx=0,dy=0)=>[{x:x-d+dx,y:y+dy,id:1},{x:x+d+dx,y:y+dy,id:2}];
  const client=name==='Chromium'?await ctx.newCDPSession(page):null;
  const send=async(type,pts)=>{
   if(client){await client.send('Input.dispatchTouchEvent',{type,touchPoints:pts});return}
   await rail.evaluate((el,{type,pts})=>{
    // Playwright WebKit does not expose a constructible Touch on this runner.
    // Exercise the handler with explicit touch-shaped event data; real device
    // gesture delivery remains a separate acceptance item.
    const touches=pts.map(p=>({identifier:p.id,target:el,clientX:p.x,clientY:p.y,screenX:p.x,screenY:p.y}));
    const evt=new Event(type.toLowerCase(),{bubbles:true,cancelable:true});
    for(const prop of ['touches','targetTouches','changedTouches'])Object.defineProperty(evt,prop,{value:touches});
    el.dispatchEvent(evt);if(!evt.defaultPrevented)throw Error('map gesture not canceled');
   },{type,pts});
  };
  await send('touchStart',fingers(30));await send('touchMove',fingers(45));await send('touchMove',fingers(65));await send('touchEnd',[]);
  assert.ok(await widthOf()<originalWidth,'pinch out must zoom in');
  const zoomed=await widthOf();await send('touchStart',fingers(65));await send('touchMove',fingers(42));await send('touchMove',fingers(25));await send('touchEnd',[]);assert.ok(await widthOf()>zoomed,'pinch in must zoom out');
  const beforePan=await readView();await send('touchStart',[{x,y,id:1}]);await send('touchMove',[{x:x+30,y:y+24,id:1}]);await send('touchEnd',[]);assert.notEqual(await readView(),beforePan,'one finger pans map');
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-originalScroll)<=1,'touch map should not scroll app');await client?.detach();
  await box.getByRole('button',{name:'重置',exact:true}).click();
  console.log('TOUCH_PASS '+name+' pinch out/in, pan, unchanged document scroll; '+(client?'native CDP touches':'synthetic WebKit touch-shaped events'));

  await box.getByRole('button',{name:'全螢幕',exact:true}).click();assert.match(await box.getAttribute('class'),/vrm-full/);await box.getByRole('button',{name:'關閉全螢幕',exact:true}).click();
  async function pick(code,action){await box.locator('[data-station="'+code+'"]').focus();await page.keyboard.press('Enter');await box.getByRole('button',{name:action,exact:true}).click()}
  await box.locator('[data-station="CEN"] circle').first().tap();await box.getByRole('button',{name:'設為出發站',exact:true}).click();await pick('E4','設為抵達站');
  assert.match(await page.locator('#transitFrom').inputValue(),/^CEN ·/);assert.match(await page.locator('#transitTo').inputValue(),/^E4 ·/);
  await page.locator('[data-th-integrated]').click();const result=page.locator('#v2RouteResults');await result.getByText('搭乘 4 站 · 不需換線',{exact:true}).waitFor();assert.match(await result.innerText(),/Kheha/);
  await box.locator('[data-line="blue"]').click();await pick('BL27','設為抵達站');await page.locator('[data-th-integrated]').click();await result.getByText(/轉乘 1 次/).waitFor();assert.match(await result.innerText(),/方向：往/);
  const expected=await page.evaluate(()=>VoyageBTSNetwork.route('CEN','BL27').stops);assert.match(await result.locator('h3').innerText(),new RegExp('搭乘 '+expected+' 站'));
  await page.evaluate(()=>window.VoyageUI.showPage('history'));await page.locator('#v1Content .v1-item').filter({hasText:'QA Japan'}).getByRole('button',{name:'開啟',exact:true}).click();await page.locator('[data-tablink=transport]').click();assert.equal(await box.isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('RAIL_MAP_PASS '+name+' '+count+' unique stations, all lines, direction, count, transfer, zoom, full screen and country isolation');
  await ctx.close();
 }finally{await browser.close()}
}
