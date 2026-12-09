import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/';
const legacy={id:'old-wish',name:'舊商品',category:'food',cost:88,notes:'原始備註',url:'https://example.com/product',bought:true,boughtBy:'A',unknownField:'preserve'};
const trip={id:'qa-wish',name:'QA Thailand',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7385,lon:100.559,startDate:'2027-03-19',days:[[{id:'keep-day',name:'原行程',type:'food',time:'12:00',duration:60,notes:'原行程備註'}]],people:['A','B'],packing:[{id:'keep-pack',name:'護照',checked:true}],wishlist:[legacy],foodWishlist:[{id:'keep-food',name:'原餐廳',kind:'restaurant',notes:'原備註'}],ideaPlaces:[{id:'keep-place',name:'原景點',notes:'原景點備註'}],expenses:[{id:'keep-expense',title:'原費用',amount:80,paidBy:'A',sharedWith:['A','B']}],documents:[{id:'keep-doc',title:'原文件',url:'https://example.com/document'}],journal:[{id:'keep-note',title:'原回憶',day:0,body:'原內容'}],archived:false,budget:0,currency:'THB'};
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
   const outside=await p.evaluate(()=>{const {wishlist,...other}=VoyageUI.current();return JSON.stringify(other)}); const verifyOutside=async()=>assert.equal(await p.evaluate(()=>{const {wishlist,...other}=VoyageUI.current();return JSON.stringify(other)}),outside,'all other trip data must remain byte-for-byte unchanged');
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
   // An unsupported or damaged HEIC must leave every field and previous trip record intact.
   const previous=await p.evaluate(()=>JSON.stringify(VoyageUI.current()));
   await dialog.locator('input[type=file]').setInputFiles({name:'unsupported.heic',mimeType:'image/heic',buffer:Buffer.from('not-a-decodable-heic')});
   await p.waitForFunction(()=>document.querySelector('#v1Notice')?.textContent.includes('瀏覽器無法解碼此照片，請改用 JPG 或 PNG'));
   assert.equal(await dialog.locator('#vWishTitle').inputValue(),'測試商品');
   assert.equal(await dialog.locator('#vWishNotes').inputValue(),'完整備註\n第二行');
   assert.equal(await p.evaluate(()=>JSON.stringify(VoyageUI.current())),previous);
   assert.equal(await dialog.isVisible(),true);
   console.log('UNSUPPORTED_IMAGE_FORM_PRESERVED',name,width);
   const data=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=2200;c.height=1600;const x=c.getContext('2d');const a=x.createImageData(c.width,c.height);let n=20261209;for(let i=0;i<a.data.length;i+=4){n=(Math.imul(n,1664525)+1013904223)>>>0;a.data[i]=n>>>24;a.data[i+1]=n>>>16;a.data[i+2]=n>>>8;a.data[i+3]=255;}x.putImageData(a,0,0);x.fillStyle='white';x.fillRect(300,300,1000,240);x.font='70px sans-serif';x.fillStyle='black';x.fillText('MODEL QA 500',340,450);return c.toDataURL('image/png').split(',')[1]});
   assert.ok(Buffer.from(data,'base64').length>512000);
   await dialog.locator('input[type=file]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
   try{await dialog.getByText('1 / 3 張（選填）',{exact:true}).waitFor({timeout:25000})}catch(e){console.log('PHOTO_DIAGNOSTIC',await dialog.innerText(),await p.locator('#v1Notice').innerText());throw e}
   await dialog.getByRole('button',{name:'儲存',exact:true}).click();
   const item=await p.evaluate(()=>VoyageUI.current().wishlist[1]);assert.equal(item.name,'測試商品');assert.equal(item.photoIds.length,1);assert.equal(item.cost,undefined);assert.equal(item.notes,'完整備註\n第二行');
   assert.ok(!JSON.stringify(item).includes('data:image'));
   const cards=content.locator(".voyage-wish-card");assert.equal(await cards.count(),2);const rects=await cards.evaluateAll(es=>es.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,w:e.getBoundingClientRect().width,b:e.getBoundingClientRect().bottom})));assert.ok(rects[1].x>rects[0].x&&Math.abs(rects[0].w-rects[1].w)<1&&Math.abs(rects[1].y-rects[0].y)<1,"first two cards must share the same row");
   await content.getByRole("button",{name:"＋ 新增購物願望",exact:true}).click();await dialog.locator("#vWishTitle").fill("第三筆排列驗收");await dialog.getByRole("button",{name:"儲存",exact:true}).click();assert.equal(await cards.count(),3);const third=await cards.nth(2).boundingBox();assert.ok(Math.abs(third.x-rects[0].x)<1&&third.y>=Math.max(rects[0].b,rects[1].b),"third card must start next row");p.once("dialog",d=>d.accept());await cards.nth(2).getByRole("button",{name:"刪除",exact:true}).click();assert.equal(await cards.count(),2);await verifyOutside();console.log("WISH_TWO_COLUMN_PASS",name,width);assert.equal(await content.locator(".v1-notice").count(),1);
   await content.getByRole('button',{name:'放大商品照片'}).click();
   const viewer=p.getByRole('dialog',{name:'商品照片',exact:true});
   await viewer.locator('img').waitFor();
   const bounds=await viewer.evaluate(d=>{const stage=d.querySelector(".voyage-wish-stage").getBoundingClientRect(),controls=d.querySelector(".voyage-wish-controls").getBoundingClientRect();return {stageBottom:stage.bottom,controlsTop:controls.top,controlsBottom:controls.bottom,height:innerHeight,buttons:[...d.querySelectorAll("button")].map(b=>({label:b.textContent,h:b.getBoundingClientRect().height,y:b.getBoundingClientRect().y}))}});assert.ok(bounds.controlsTop>=bounds.stageBottom&&bounds.controlsBottom<=bounds.height+1,"controls must stay under image and within viewport");assert.equal(bounds.buttons.length,5);assert.ok(bounds.buttons.every(b=>b.h>=44&&b.y>=bounds.controlsTop));console.log("WISH_LAYOUT_BOTTOM_CONTROLS_PASS",name,width);
   await viewer.getByRole('button',{name:'＋',exact:true}).click();
   assert.equal(await viewer.locator('img').evaluate(e=>e.style.width),'150%');
   await viewer.getByRole('button',{name:'關閉',exact:true}).click();
   await p.reload({waitUntil:'domcontentloaded'});await open();
   await content.getByRole('button',{name:'放大商品照片'}).locator('img').waitFor();
   await verifyOutside();
   await p.evaluate(()=>VoyageUI.showPage('collab'));
   const summary=p.locator('details > summary').filter({hasText:'離線使用與備份'});
   await summary.click();const backup=summary.locator('..');
   const downloaded=p.waitForEvent('download');await backup.getByRole('button',{name:'匯出購物照片備份',exact:true}).click();
   const archive=JSON.parse(await readFile(await (await downloaded).path(),'utf8'));
   assert.equal(archive.format,'voyage-wishlist-photo-archive-v1');assert.equal(archive.tripId,trip.id);assert.equal(archive.photos.length,1);assert.equal(archive.photos[0].id,item.photoIds[0]);
   const originalBytes=Buffer.from(archive.photos[0].data,'base64');assert.ok(originalBytes.length<=512000&&originalBytes.length>204800,'detailed photo should use adaptive headroom');assert.equal(createHash('sha256').update(originalBytes).digest('hex'),archive.photos[0].sha256);
   const input=backup.locator('input[type=file][aria-label="選擇購物照片備份檔"]');
   const altered=JSON.parse(JSON.stringify(archive));const newBytes=Buffer.concat([originalBytes.subarray(0,-2),Buffer.from([1]),originalBytes.subarray(-2)]);altered.photos[0].data=newBytes.toString('base64');altered.photos[0].sha256=createHash('sha256').update(newBytes).digest('hex');
   await input.setInputFiles({name:'conflict.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(altered))});
   await p.waitForFunction(()=>document.querySelector('#v1Notice')?.textContent.includes('原照片未變更'));
   // Remove ONLY the synthetic photo from the isolated cache, then restore from the actual downloaded file.
   await p.evaluate(({tripId,id})=>new Promise((resolve,reject)=>{const r=indexedDB.open("voyage-wishlist-photos-v1",1);r.onsuccess=()=>{const db=r.result,tx=db.transaction("photos","readwrite");tx.objectStore("photos").delete(tripId+"/"+id);tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)}}),{tripId:trip.id,id:item.photoIds[0]});
   await input.setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))});
   await p.waitForFunction(()=>document.querySelector('#v1Notice')?.textContent.includes('已核對並復原 1 張照片'));
   const recovered=await p.evaluate(async({tripId,id})=>{const b=await window.VoyageWishlistLocalPhotos.read({id:tripId},id);return Array.from(new Uint8Array(await b.arrayBuffer()))},{tripId:trip.id,id:item.photoIds[0]});
   assert.deepEqual(Buffer.from(recovered),originalBytes);
   await open();await content.getByRole('button',{name:'放大商品照片'}).locator('img').waitFor();await verifyOutside();
   const row=content.locator('.v1-item').filter({hasText:'測試商品'});
   await row.getByRole('checkbox').check();
   assert.equal(await p.evaluate(()=>VoyageUI.current().wishlist[1].bought),true);
   p.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'刪除',exact:true}).click();assert.equal(await p.evaluate(()=>VoyageUI.current().wishlist.length),2);
   p.once('dialog',d=>d.accept());await row.getByRole('button',{name:'刪除',exact:true}).click();assert.equal(await p.evaluate(()=>VoyageUI.current().wishlist.length),1);
   assert.deepEqual(await p.evaluate(()=>VoyageUI.current().wishlist[0]),{...legacy,notes:'新備註'});
   await verifyOutside(); console.log('WISHLIST_LOCAL_PASS',name,width,'all non-wishlist data unchanged');
  }finally{await ctx.close()}
 }}finally{await browser.close()}
}
