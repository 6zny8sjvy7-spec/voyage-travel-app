import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:8465',app=origin+'/voyage-travel-app/',cloud='aaaaaaaa-0000-4000-8000-000000000001';
const clone=x=>JSON.parse(JSON.stringify(x)),base={id:'shared-qa',name:'Shared QA',country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.7,lon:100.5,startDate:'2027-03-19',days:[[{id:'keep-day',name:'原行程',type:'food',time:'12:00',duration:60}]],people:['A','B'],friendsOwnerNickname:'A',packing:[{id:'keep-packing',name:'護照'}],wishlist:[{id:'keep-wish',name:'保留商品',category:'food',cost:20,bought:false}],foodWishlist:[{id:'keep-food',name:'原餐廳',kind:'restaurant'}],ideaPlaces:[{id:'keep-place',name:'原景點'}],expenses:[{id:'keep-expense',title:'原費用',amount:80,paidBy:'A',sharedWith:['A','B']}],documents:[],journal:[],archived:false,budget:0,currency:'THB'};
let server={id:cloud,owner:'aaaaaaaa-0000-4000-8000-000000000002',version:1,payload:clone(base)},failBackup=true,photos=new Map(),backups=new Set(),writes=0;
const hash=b=>createHash('sha256').update(b).digest('hex');
let a,b;
try{a=await chromium.launch();b=await webkit.launch();
 const make=async(browser,name)=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const userId=name==='A'?server.owner:'aaaaaaaa-0000-4000-8000-000000000003';
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),m=req.method();
   if(u.origin!==origin)return route.abort();
   if(u.pathname.endsWith('/voyage-friends-v1.js')){const response=await route.fetch();const source=await response.text();assert.ok(source.includes('https://jebxjyxpuxgnmowndhqb.supabase.co'));return route.fulfill({response,body:source.replaceAll('https://jebxjyxpuxgnmowndhqb.supabase.co',origin)})}
   if(!/^\/(rest|storage|functions)\/v1\//.test(u.pathname))return route.continue();
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-upsert,prefer'};
   const json=(data,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(data)});
   if(m==='OPTIONS')return route.fulfill({status:204,headers});
   if(u.pathname==='/rest/v1/rpc/voyage_identity')return json({id:userId,nickname:name});
   if(u.pathname==='/rest/v1/rpc/voyage_trip_password_profiles')return json({[cloud]:name});
   if(u.pathname==='/rest/v1/voyage_trips')return json([clone(server)]);
   if(u.pathname==='/rest/v1/voyage_activity'||u.pathname==='/rest/v1/voyage_verified_bookmarks')return json([]);
   if(u.pathname==='/rest/v1/rpc/voyage_save'||u.pathname==='/rest/v1/rpc/voyage_save_confirmed_deletions'){
    const p=req.postDataJSON();if(p.p_expected_version!==server.version)return json({message:'VERSION_CONFLICT'},409);
    for(const x of p.p_payload.wishlist||[])for(const id of x.photoIds||[])assert.ok(backups.has(id),'reference must not publish before backup verified');
    server={...server,version:server.version+1,payload:clone(p.p_payload)};writes++;return json(server.version);
   }
   if(u.pathname.startsWith('/storage/v1/object/')){
    const id=u.pathname.split('/').at(-1).replace(/[.]jpg$/,'');
    if(m==='POST'){if(photos.has(id))return json({message:'exists'},409);photos.set(id,req.postDataBuffer());return json({Key:id})}
    if(m==='GET'&&photos.has(id))return route.fulfill({status:200,headers,contentType:'image/jpeg',body:photos.get(id)});
    return json({message:'missing'},404);
   }
   if(u.pathname==='/functions/v1/voyage-wishlist-photo'){
    const p=req.postDataJSON();if(p.action==='read'){assert.equal(p.tripId,cloud);return photos.has(p.photoId)?route.fulfill({status:200,headers,contentType:'image/jpeg',body:photos.get(p.photoId)}):json({error:'missing'},404)}if(failBackup)return json({error:'backup_unavailable'},503);
    assert.equal(p.tripId,cloud);assert.equal(hash(photos.get(p.photoId)),p.sha256);backups.add(p.photoId);return json({state:'verified',sha256:p.sha256});
   }
   return json([],200);
  });
  await ctx.addInitScript(({base,cloud,name,userId})=>{window.VOYAGE_WISHLIST_PHOTOS_READY=true;if(!localStorage.getItem('qa-shared-seeded')){localStorage.setItem('voyage-v02',JSON.stringify([{...base,cloudId:cloud,cloudVersion:1,friendsOriginalId:base.id}]));localStorage.setItem('voyage-v02-active-id',base.id);localStorage.setItem('voyage-friends-auth-1',JSON.stringify({access_token:'qa-access-token',refresh_token:'qa-refresh-token',expires_at:Math.floor(Date.now()/1000)+7200,user:{id:userId,user_metadata:{nickname:name}},voyageIdentity:{id:userId,nickname:name}}));localStorage.setItem('voyage-friends-state-1',JSON.stringify({[cloud]:{base,version:1,name}}));localStorage.setItem('qa-shared-seeded','1')}},{base,cloud,name,userId});
  const p=await ctx.newPage();await p.goto(app,{waitUntil:'domcontentloaded'});await p.evaluate(()=>VoyageUI.showPage('wishlist'));return {ctx,p};
 };
 const A=await make(a,'A'),B=await make(b,'B'),pa=A.p,pb=B.p;
 const content=pa.locator('#v1Content'),d=pa.locator('#v1Dialog');
 await content.getByRole('button',{name:'＋ 新增購物願望',exact:true}).click();await d.locator('#vWishTitle').fill('共編照片商品');
 const png=await pa.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=100;c.getContext('2d').fillRect(0,0,100,100);return c.toDataURL('image/png').split(',')[1]});
 await d.locator('input[type=file]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await d.getByRole('button',{name:'重試未完成照片',exact:true}).waitFor({timeout:15000});
 assert.equal(await pa.evaluate(()=>VoyageUI.current().wishlist.length),1);assert.equal(server.payload.wishlist.length,1);assert.equal(photos.size,1,await pa.locator('#v1Notice').innerText());assert.equal(backups.size,0);
 await d.getByRole('button',{name:'儲存',exact:true}).click();assert.equal(await d.isVisible(),true);assert.equal(server.payload.wishlist.length,1);
 failBackup=false;await d.getByRole('button',{name:'重試未完成照片',exact:true}).click();
 await d.getByText('1 / 3 張（選填）',{exact:true}).waitFor({timeout:15000});assert.equal(photos.size,1);assert.equal(backups.size,1);
 await d.getByRole('button',{name:'儲存',exact:true}).click();
 await pb.waitForFunction(()=>VoyageUI.current().wishlist.some(x=>x.name==='共編照片商品'),null,{timeout:30000});
 await pb.evaluate(()=>VoyageUI.showPage('wishlist'));await pb.locator('#v1Content').getByRole('button',{name:'放大商品照片'}).locator('img').waitFor({timeout:15000});
 await pb.locator('#v1Content').getByRole('button',{name:'放大商品照片'}).click();const viewer=pb.getByRole('dialog',{name:'商品照片',exact:true});await viewer.locator('img').waitFor();await viewer.getByRole('button',{name:'關閉',exact:true}).click();
 const saved=clone(server.payload);assert.equal(saved.wishlist.length,2);assert.equal(saved.wishlist[0].cost,20);assert.ok(writes>0);
 for(const k of ['days','expenses','foodWishlist','ideaPlaces','packing','documents','journal','people'])assert.deepEqual(saved[k],base[k]);
 console.log('WISHLIST_SHARED_MOCK_PASS retry, backup-before-reference, immutable upload, two browsers, original collections unchanged');
 await A.ctx.close();await B.ctx.close();
}finally{await a?.close();await b?.close()}
