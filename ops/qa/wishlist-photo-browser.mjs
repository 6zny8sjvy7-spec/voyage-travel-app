import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const legacy={id:'old-wish',name:'舊商品',category:'food',cost:88,notes:'原始備註',url:'https://example.com/product',bought:true,boughtBy:'A',unknownField:'preserve'};
const trip={id:'qa-wish',name:'QA Thailand',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[]],people:['A','B'],packing:[],wishlist:[legacy],foodWishlist:[],ideaPlaces:[],expenses:[],documents:[],archived:false,budget:0,currency:'THB'};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch();
 try{for(const width of [320,390]){
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await ctx.addInitScript(t=>{if(!localStorage.getItem('qa-wish-seeded')){localStorage.setItem('voyage-v02',JSON.stringify([t]));localStorage.setItem('voyage-v02-active-id',t.id);localStorage.setItem('qa-wish-seeded','1')}},trip);
   const p=await ctx.newPage();
   await p.goto(app,{waitUntil:'domcontentloaded'});
   const open=()=>p.evaluate(()=>VoyageUI.showPage('wishlist'));
   await open();const content=p.locator('#v1Content'),dialog=p.locator('#v1Dialog');
   await content.getByText('舊商品',{exact:true}).waitFor();
   assert.equal(await content.getByText('88',{exact:false}).count(),0);
   const before=await p.evaluate(()=>JSON.stringify(VoyageUI.current()));
   await content.getByRole('button',{name:'編輯',exact:true}).click();
   assert.equal(await dialog.locator('#vWishCost').count(),0);
   assert.equal(await dialog.locator('#vWishCategory').inputValue(),'food');
   await dialog.getByRole('button',{name:'取消',exact:true}).click();
   assert.equal(await p.evaluate(()=>JSON.stringify(VoyageUI.current())),before);
   await content.getByRole('button',{name:'編輯',exact:true}).click();
   await dialog.locator('#vWishNotes').fill('新備註');
   await dialog.getByRole('button',{name:'儲存',exact:true}).click();
   assert.deepEqual(await p.evaluate(()=>VoyageUI.current().wishlist[0]),{...legacy,notes:'新備註'});
   await content.getByRole('button',{name:'＋ 新增購物願望',exact:true}).click();
   await dialog.locator('#vWishTitle').fill('測試商品');
   await dialog.locator('#vWishNotes').fill('完整備註\n第二行');
   const data=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=120;c.height=120;const x=c.getContext('2d');x.fillStyle='red';x.fillRect(0,0,120,120);return c.toDataURL('image/png').split(',')[1]});
   await dialog.locator('input[type=file]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
   await dialog.getByText('1 / 3 張（選填）',{exact:true}).waitFor();
   await dialog.getByRole('button',{name:'儲存',exact:true}).click();
   const item=await p.evaluate(()=>VoyageUI.current().wishlist[1]);assert.equal(item.name,'測試商品');assert.equal(item.photoIds.length,1);assert.equal(item.cost,undefined);assert.equal(item.notes,'完整備註\n第二行');
   assert.ok(!JSON.stringify(item).includes('data:image'));
   await content.getByRole('button',{name:'放大商品照片'}).click();
   const viewer=p.getByRole('dialog',{name:'商品照片',exact:true});
   await viewer.locator('img').waitFor();
   await viewer.getByRole('button',{name:'＋',exact:true}).click();
   assert.equal(await viewer.locator('img').evaluate(e=>e.style.width),'150%');
   await viewer.getByRole('button',{name:'關閉',exact:true}).click();
   await p.reload({waitUntil:'domcontentloaded'});await open();
   await content.getByRole('button',{name:'放大商品照片'}).locator('img').waitFor();
   assert.equal(await p.evaluate(()=>VoyageUI.current().expenses.length),0);
   const row=content.locator('.v1-item').filter({hasText:'測試商品'});
   await row.getByRole('checkbox').check();
   assert.equal(await p.evaluate(()=>VoyageUI.current().wishlist[1].bought),true);
   p.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'刪除',exact:true}).click();assert.equal(await p.evaluate(()=>VoyageUI.current().wishlist.length),2);
   p.once('dialog',d=>d.accept());await row.getByRole('button',{name:'刪除',exact:true}).click();assert.equal(await p.evaluate(()=>VoyageUI.current().wishlist.length),1);
   assert.deepEqual(await p.evaluate(()=>VoyageUI.current().wishlist[0]),{...legacy,notes:'新備註'});
   console.log('WISHLIST_LOCAL_PASS',name,width);
  }finally{await ctx.close()}
 }}finally{await browser.close()}
}
