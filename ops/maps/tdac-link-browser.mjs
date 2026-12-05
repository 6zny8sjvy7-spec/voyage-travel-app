import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/',official='https://tdac.immigration.go.th/arrival-card/#/home';
const cashURL='https://www.mofa.gov.tw/CountryInfo.aspx?CASN=5&n=5&s=186&sms=33&tabs=FB09C9C041E34414';
const trip={id:'qa-tdac',name:'QA Thailand',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[]],people:['A','B'],packing:[],wishlist:[],foodWishlist:[],ideaPlaces:[],expenses:[],documents:[],archived:false,budget:0,currency:'THB',countryReminderChecks:{TH:{passport:true,tdac:false,transit:true}}};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin?route.continue():['tdac.immigration.go.th','www.mofa.gov.tw'].includes(u.hostname)?route.fulfill({contentType:'text/html',body:'<title>QA official URL intercept</title>'}):route.abort()});
    await ctx.addInitScript(t=>{localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id)},trip);
    const page=await ctx.newPage();
    await page.goto(app,{waitUntil:'domcontentloaded'});
    const card=page.locator('#v2Home .voyage-story-reminder'),link=card.getByRole('link',{name:/TDAC 官方填寫入口/});
    await link.waitFor();
    assert.equal(await link.getAttribute('href'),official);
    assert.equal(await link.getAttribute('target'),'_blank');
    assert.equal(await link.evaluate(a=>a.closest('label')===null),true);
    const bounds=await link.evaluate(a=>{const x=a.getBoundingClientRect(),c=a.closest('.voyage-story-reminder').getBoundingClientRect(),last=a.closest('.voyage-story-checklist').lastElementChild.getBoundingClientRect();return x.width>0&&x.height>0&&x.left>=c.left&&x.right<=c.right+1&&last.bottom<=c.bottom+1});
    assert.equal(bounds,true,'TDAC link and last checkbox inside reminder card');
    const before=await page.evaluate(()=>JSON.stringify(VoyageUI.current()));
    const checkbox=card.getByRole('checkbox',{name:/TDAC/});
    assert.equal(await checkbox.isChecked(),false);
    const open=async (a,url=official)=>{const [popup]=await Promise.all([ctx.waitForEvent('page'),a.click()]);await popup.waitForURL(url);await popup.close();assert.equal(await page.evaluate(()=>JSON.stringify(VoyageUI.current())),before)};
    await open(link);
    const cash=card.getByRole('checkbox',{name:/20,000 泰銖/}),cashLink=card.getByRole('link',{name:/外交部入境規定/});
    assert.equal(await cash.isChecked(),false);assert.equal(await cashLink.getAttribute('href'),cashURL);assert.equal(await cashLink.evaluate(a=>a.closest('label')===null),true);await open(cashLink,cashURL);assert.equal(await cash.isChecked(),false);
    assert.equal(await checkbox.isChecked(),false);
    await card.getByRole('button',{name:'前往行李清單管理旅行提醒',exact:true}).click();
    const modal=page.locator('dialog.voyage-country-tasks'),detail=modal.getByRole('link',{name:/TDAC 官方填寫入口/});
    await detail.waitFor();assert.equal(await detail.getAttribute('href'),official);
    assert.equal(await detail.evaluate(a=>a.closest('label')===null),true);
    await open(detail);
    const cashDetail=modal.getByRole('link',{name:/外交部入境規定/});await cashDetail.waitFor();await open(cashDetail,cashURL);
    await modal.getByRole('button',{name:'返回旅行首頁'}).click();
    await checkbox.check();await page.waitForFunction(()=>VoyageUI.current().countryReminderChecks?.TH?.tdac===true);
    await checkbox.uncheck();await page.waitForFunction(()=>VoyageUI.current().countryReminderChecks?.TH?.tdac===false);
    assert.deepEqual(await page.evaluate(()=>VoyageUI.current().countryReminderChecks),trip.countryReminderChecks);
    await cash.check();await page.waitForFunction(()=>VoyageUI.current().countryReminderChecks?.TH?.['cash-entry']===true);
    assert.deepEqual(await page.evaluate(()=>VoyageUI.current().countryReminderChecks.TH),{...trip.countryReminderChecks.TH,'cash-entry':true});
    await cash.uncheck();await page.waitForFunction(()=>VoyageUI.current().countryReminderChecks?.TH?.['cash-entry']===false);
    assert.deepEqual(await page.evaluate(()=>VoyageUI.current().countryReminderChecks.TH),{...trip.countryReminderChecks.TH,'cash-entry':false});
   }finally{await ctx.close()}
  }
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await ctx.addInitScript(t=>{localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id)},{...trip,country:'日本',countryCode:'JP',city:'東京',currency:'JPY'});
   const p=await ctx.newPage();await p.goto(app,{waitUntil:'domcontentloaded'});
   const card=p.locator('#v2Home .voyage-story-reminder');await card.getByText(/Visit Japan Web/).waitFor();assert.equal(await card.locator('.voyage-tdac-link').count(),0);
   await card.getByRole('button',{name:'前往行李清單管理旅行提醒',exact:true}).click();const d=p.locator('dialog.voyage-country-tasks');await d.waitFor();assert.equal(await d.locator('.voyage-tdac-link').count(),0);assert.ok(await d.getByRole('link',{name:'官方查核'}).count()>0);
  }finally{await ctx.close()}
  console.log('TDAC_PASS '+name+' home and detail links, independent checkboxes, unchanged trip, 320/390 width, cash reminder and TDAC independent, non-Thailand unchanged');
 }finally{await browser.close()}
}
