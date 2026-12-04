import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const people=['A','B','C','D','E','F','G','H','I'];
const old={id:'old-expense',title:'Old shared purchase',category:'food',amount:900,currency:'THB',rate:.9,rateSource:'old locked',rateAt:'2026-12-01',twd:810,paidBy:'A',sharedWith:people,note:'keep exactly',createdAt:'2026-12-01T10:00:00Z'};
const fixture={id:'qa-expenses',name:'QA expense nine',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[{id:'keep-day',name:'Keep',time:'10:00',type:'place',lat:13.7,lon:100.5}]],people,packing:[{id:'keep-pack',name:'Keep packing',owner:'A',checkedBy:{A:true}}],wishlist:[],foodWishlist:[],ideaPlaces:[],expenses:[old],settlementPayments:[{id:'keep-paid',from:'B',to:'A',amount:10,currency:'THB',createdAt:'2026-12-02T10:00:00Z'}],documents:[],archived:false,budget:10000,currency:'THB'};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const seen=[];let mode='primary';
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin)return route.continue();
   if(u.hostname==='api.frankfurter.dev'){seen.push('primary:'+u.pathname);if(mode!=='primary')return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'outage'});return route.fulfill({json:{date:'2026-12-04',base:'THB',quote:'TWD',rate:.97},headers:{'access-control-allow-origin':'*'}})}
   if(u.hostname==='open.er-api.com'){seen.push('backup:'+u.pathname);if(mode==='offline')return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'outage'});return route.fulfill({json:{result:'success',base_code:u.pathname.split('/').pop(),rates:{TWD:.98},time_last_update_utc:'Fri, 04 Dec 2026 00:00:00 +0000'},headers:{'access-control-allow-origin':'*'}})}
   return route.abort();
  });
  await ctx.addInitScript(t=>{localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id)},fixture);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{window.VoyageFriendsIdentity={...window.VoyageFriendsIdentity,name:()=> 'C',isShared:()=>false};window.VoyageUI.showPage('expenses')});
  const content=page.locator('#v1Content');
  await content.getByText('個人支出',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.getElementById('v2FXResult')?.textContent.includes('Frankfurter'),null,{timeout:12000}).catch(async e=>{console.log('FX_TEST_DIAGNOSTIC',seen,errors,await page.locator('#v2FXResult').textContent());throw e});
  const before=await page.evaluate(()=>JSON.stringify(VoyageUI.current()));
  await content.getByText(/2026\/12\/01 · 1 筆/).click();
  await content.getByText(/Old shared purchase/).click();
  assert.match(await content.innerText(),/old locked/);
  await content.getByText(/泰銖.*待結算/).click();
  await content.getByText(/B 應付給 A/).waitFor();assert.match(await content.innerText(),/B 應付給 A/);
  assert.equal(await page.evaluate(()=>JSON.stringify(VoyageUI.current())),before);
  await content.getByRole('button',{name:'＋ 新增費用',exact:true}).click();
  const dialog=page.locator('#v1Dialog');
  assert.equal(await dialog.locator('#vExCategory').count(),0);
  assert.equal(await dialog.locator('#vExPaid').inputValue(),'C');
  assert.equal(await dialog.locator('.voyage-expense-people input:checked').count(),1);
  await dialog.locator('#vExTitle').fill('水果');
  await dialog.locator('#vExAmount').fill('180');
  await dialog.locator('#vExDate').fill('2026-12-04');
  await page.waitForFunction(()=>document.getElementById('vExRate')?.value==='0.97');
  assert.match(await dialog.locator('#vExFX').innerText(),/174\.60/);
  await dialog.getByRole('button',{name:'全部旅伴',exact:true}).click();
  assert.equal(await dialog.locator('.voyage-expense-people input:checked').count(),9);
  await dialog.getByRole('button',{name:'只有自己',exact:true}).click();
  await dialog.locator('.voyage-expense-people label').filter({hasText:'A'}).locator('input').check();
  await dialog.locator('.voyage-expense-people label').filter({hasText:'B'}).locator('input').check();
  assert.equal(await dialog.locator('.voyage-expense-people input:checked').count(),3);
  await dialog.getByRole('button',{name:'儲存',exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  const after=await page.evaluate(()=>VoyageUI.current());
  const oldTrip=JSON.parse(before),added=after.expenses.at(-1);
  assert.deepEqual(after.expenses[0],oldTrip.expenses[0]);assert.deepEqual(after.settlementPayments,oldTrip.settlementPayments);assert.deepEqual(after.days,oldTrip.days);assert.deepEqual(after.packing,oldTrip.packing);
  assert.equal(added.title,'水果');assert.equal(added.rate,.97);assert.equal(added.twd,174.6);assert.equal(added.expenseDate,'2026-12-04');assert.equal(added.paidBy,'C');assert.deepEqual(added.sharedWith,['A','B','C']);
  assert.equal(seen.filter(x=>x.startsWith('primary:')).length,1,'same device/day cache');
  await content.getByRole('button',{name:'個人支出',exact:true}).click();
  assert.equal(await content.getByLabel('查看個人支出').inputValue(),'C');
  assert.match(await content.innerText(),/148\.20/);
  await content.getByText(/2026\/12\/04 · 1 筆/).click();await content.getByText(/水果.*60\.00/).waitFor();assert.match(await content.innerText(),/水果.*60\.00/);
  await content.getByRole('button',{name:'← 返回費用紀錄',exact:true}).click();
  await content.getByRole('button',{name:'我的旅行結算',exact:true}).click();
  assert.equal(await content.getByLabel('查看旅伴結算').inputValue(),'C');
  assert.match(await content.innerText(),/曾替他人代墊/);assert.match(await content.innerText(),/抵銷後最終結算/);
  await content.getByLabel('查看旅伴結算').selectOption('B');await page.waitForTimeout(100);
  assert.equal(await content.getByRole('button',{name:'登記付款',exact:true}).count(),0);
  await content.getByRole('button',{name:'← 返回費用紀錄',exact:true}).click();
  mode='fallback';const backup=await page.evaluate(()=>VoyageExpenseFX.get('THB',{force:true}));assert.equal(backup.source,'ExchangeRate-API');assert.equal(backup.rate,.98);
  mode='offline';const stale=await page.evaluate(()=>VoyageExpenseFX.get('THB',{force:true}));assert.equal(stale.stale,true);assert.equal(stale.rate,.98);
  const twd=await page.evaluate(()=>VoyageExpenseFX.get('TWD'));assert.equal(twd.rate,1);
  await assert.rejects(page.evaluate(()=>VoyageExpenseFX.get('JPY',{force:true})));
  assert.equal(await page.evaluate(()=>VoyageUI.current().expenses[0].rate),.9);
  assert.equal(await page.evaluate(()=>VoyageUI.current().expenses.at(-1).rate),.97);
  assert.deepEqual(errors,[]);
  console.log('EXPENSE_PASS '+name+' nine members, legacy data unchanged, auto FX, cache, fallback, offline, original settlement and date grouping');
 }finally{await browser.close()}
}
