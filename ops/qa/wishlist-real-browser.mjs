import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {chromium,webkit} from 'playwright';
const origin='https://6zny8sjvy7-spec.github.io',site=origin+'/voyage-travel-app/',local='http://127.0.0.1:8465';
const source=await readFile('v2-review-20261112/voyage-friends-v1.js','utf8');
const [,base,key]=source.match(/const URL_BASE="([^"]+)",KEY="([^"]+)"/);
assert.equal(base,'https://jebxjyxpuxgnmowndhqb.supabase.co');
const suffix=randomUUID().slice(0,12);
async function api(path,body,token,method){
 const r=await fetch(base+path,{method:method||(body===undefined?'GET':'POST'),headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(path==='/rest/v1/voyage_trips'?{Prefer:'return=representation'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(45000)});
 assert.ok(r.ok,path.split('?')[0]+' HTTP '+r.status);
 return r.json();
}
const rpc=(name,args,t)=>api('/rest/v1/rpc/'+name,args,t);
async function user(role){
 const nick='WISH-QA-'+role+'-'+suffix,a=await api('/auth/v1/signup',{data:{nickname:nick}});
 for(const k of ['access_token','refresh_token'])if(a[k])console.log('::add-mask::'+a[k]);
 const id=await rpc('voyage_identity',{},a.access_token);
 assert.equal(id.nickname,nick);
 return {...a,voyageIdentity:id,expires_at:a.expires_at||Math.floor(Date.now()/1000)+(a.expires_in||3600)};
}
const A=await user('browserA'),B=await user('browserB');
const id=randomUUID(),an=A.voyageIdentity.nickname,bn=B.voyageIdentity.nickname;
console.log('Synthetic browser QA trip:',id);
const t={id:'browser-wish-'+suffix,name:'[PRIVATE QA] wishlist browser '+suffix,country:'泰國',countryCode:'TH',city:'曼谷',tz:'Asia/Bangkok',lat:13.73,lon:100.55,startDate:'2027-03-19',days:[[{id:'keep-day',name:'原行程',type:'food',time:'12:00',duration:60}]],people:[an],friendsOwnerNickname:an,packing:[{id:'keep-packing',name:'護照',owner:an,checked:true}],wishlist:[{id:'keep-wish',name:'原商品',category:'shopping',cost:20,notes:'原備註',bought:false}],foodWishlist:[],ideaPlaces:[],expenses:[],documents:[],journal:[],budget:0,currency:'THB',archived:false};
const aToken=A.access_token,bToken=B.access_token;
const rows=await api('/rest/v1/voyage_trips',{id,owner:A.voyageIdentity.id,payload:t},aToken);assert.equal(rows[0].id,id);
const pwd=randomBytes(16).toString('hex');await rpc('voyage_trip_password_set',{p_trip_id:id,p_password:pwd},aToken);
const invitation=await rpc('voyage_create_invite',{p_trip_id:id,p_role:'editor'},aToken);
const joined=await rpc('voyage_accept_password_invite',{p_token:invitation,p_password:pwd},bToken);assert.equal(joined.tripId,id,joined.error||'join failed');
const row=()=>api('/rest/v1/voyage_trips?id=eq.'+id+'&select=id,version,payload',undefined,aToken).then(x=>x[0]);
const browsers=[];
try{
 async function make(engine,auth,nick){
 const browser=await engine.launch();browsers.push(browser);
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let network=true;
 await ctx.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin&&u.pathname.startsWith('/voyage-travel-app/')){
   // Candidate static files served locally at the genuine app origin; no actual production website changes.
   const res=await fetch(local+u.pathname+u.search);
   const headers={'content-type':res.headers.get('content-type')||'application/octet-stream','cache-control':'no-store'};
   return route.fulfill({status:res.status,headers,body:Buffer.from(await res.arrayBuffer())});
  }
  if(u.origin===base&&network)return route.continue();
  return route.abort();
 });
 await ctx.addInitScript(({t,id,auth,nick})=>{window.VOYAGE_WISHLIST_PHOTOS_READY=true;if(!localStorage.getItem('qa-real-wish-seeded')){
 localStorage.setItem('voyage-v02',JSON.stringify([{...t,cloudId:id,cloudVersion:1,friendsOriginalId:t.id}]));
 localStorage.setItem('voyage-v02-active-id',t.id);localStorage.setItem('voyage-friends-auth-1',JSON.stringify(auth));localStorage.setItem('voyage-friends-state-1',JSON.stringify({[id]:{base:t,version:1,name:nick}}));localStorage.setItem('qa-real-wish-seeded','1');}},{t,id,auth,nick});
 const p=await ctx.newPage();await p.goto(site,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>!!window.VoyageWishlistPhotoStore);
 await p.evaluate(()=>VoyageUI.showPage('wishlist'));
 return {ctx,p,setNetwork:v=>{network=v}};
 }
 const owner=await make(chromium,A,an),editor=await make(webkit,B,bn);
 const pa=owner.p,pb=editor.p,dlg=pa.locator('#v1Dialog'),content=pa.locator('#v1Content');
 await content.getByRole('button',{name:'＋ 新增購物願望',exact:true}).click();await dlg.locator('#vWishTitle').fill('真實雙裝置商品');await dlg.locator('#vWishNotes').fill('QA notes only');
 const png=await pa.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=640;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,640,640);x.fillStyle='black';x.font='40px sans-serif';x.fillText('QA 500 KiB',35,70);return c.toDataURL('image/png').split(',')[1]});
 await dlg.locator('input[type=file]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await dlg.getByText('1 / 3 張（選填）',{exact:true}).waitFor({timeout:65000});await dlg.getByRole('button',{name:'儲存',exact:true}).click();
 await pb.waitForFunction(()=>VoyageUI.current().wishlist.some(x=>x.name==='真實雙裝置商品'),null,{timeout:60000});
 await pb.evaluate(()=>VoyageUI.showPage('wishlist'));
 const thumb=pb.locator('#v1Content').getByRole('button',{name:'放大商品照片'});
 await thumb.locator('img').waitFor({timeout:30000});await thumb.click();let viewer=pb.getByRole('dialog',{name:'商品照片',exact:true});await viewer.locator('img').waitFor();await viewer.getByRole('button',{name:'關閉',exact:true}).click();
 const uploaded=await row();const item=uploaded.payload.wishlist.find(x=>x.name==='真實雙裝置商品');assert.equal(item.photoIds.length,1);
 for(const k of ['days','expenses','packing','foodWishlist','ideaPlaces','documents','journal'])assert.deepEqual(uploaded.payload[k],t[k]);
 // Restart the same browser context while backend connectivity is blocked. Static app files remain available from QA server.
 editor.setNetwork(false);await pb.reload({waitUntil:'domcontentloaded'});await pb.evaluate(()=>VoyageUI.showPage('wishlist'));
 await pb.locator('#v1Content').getByRole('button',{name:'放大商品照片'}).locator('img').waitFor({timeout:12000});
 const bytes=await pb.evaluate(async({id,photo})=>{const b=await window.VoyageWishlistLocalPhotos.read({cloudId:id},photo);return b&&b.size},{id,photo:item.photoIds[0]});assert.ok(bytes>0);
 editor.setNetwork(true);
 await pb.locator('#v1Content .v1-item').filter({hasText:'真實雙裝置商品'}).getByRole('checkbox').check();
 await pa.waitForFunction(()=>VoyageUI.current().wishlist.some(x=>x.name==='真實雙裝置商品'&&x.bought),null,{timeout:60000});
 const final=await row();assert.equal(final.payload.wishlist.find(x=>x.id===item.id).boughtBy,bn);
 for(const k of ['days','expenses','packing','foodWishlist','ideaPlaces','documents','journal'])assert.deepEqual(final.payload[k],t[k]);
 // Verify the actual Storage RLS and final Edge Function with a fresh unpaired, paired, and revoked identity.
 const C=await user('paired'),cToken=C.access_token,photo=item.photoIds[0];
 const photoPath='/storage/v1/object/authenticated/voyage-wishlist-private/'+id+'/'+photo+'.jpg';
 const download=async token=>fetch(base+'/functions/v1/voyage-wishlist-photo',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'read',tripId:id,photoId:photo}),cache:'no-store',signal:AbortSignal.timeout(20000)});
 const direct=await fetch(base+photoPath,{headers:{apikey:key,Authorization:'Bearer '+aToken},signal:AbortSignal.timeout(20000)});assert.ok([400,403,404].includes(direct.status),'direct Storage read must be denied even for owner');
 const original=await download(aToken);assert.equal(original.status,200);
 const originalBytes=Buffer.from(await original.arrayBuffer()),sha256=createHash('sha256').update(originalBytes).digest('hex');
 const input={tripId:id,photoId:photo,sha256};
 const edge=async token=>fetch(base+'/functions/v1/voyage-wishlist-photo',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(60000)});
 const denied=async token=>{const r=await download(token);assert.equal(r.status,403,'unexpected photo proxy denial '+r.status);const e=await edge(token);assert.ok(e.status===401||e.status===403,'unexpected Edge denial '+e.status);};
 await denied(cToken);
 const pair=await rpc('voyage_pair_issue',{},aToken);console.log('::add-mask::'+pair);
 const pairResult=await rpc('voyage_pair_redeem',{p_code:pair},cToken);assert.equal(pairResult.id,A.voyageIdentity.id);
 const paired=await download(cToken);assert.equal(paired.status,200);assert.match(paired.headers.get('cache-control')||'',/no-store/);assert.equal(createHash('sha256').update(Buffer.from(await paired.arrayBuffer())).digest('hex'),sha256);
 const pairedAck=await edge(cToken);assert.equal(pairedAck.status,200);assert.equal((await pairedAck.json()).sha256,sha256);
 assert.equal(await rpc('voyage_pair_revoke_all',{},aToken),true);
 await denied(cToken);
 const stillOwner=await download(aToken);assert.equal(stillOwner.status,200);assert.equal(createHash('sha256').update(Buffer.from(await stillOwner.arrayBuffer())).digest('hex'),sha256);
 const stillEditor=await download(bToken);assert.equal(stillEditor.status,200);assert.equal(createHash('sha256').update(Buffer.from(await stillEditor.arrayBuffer())).digest('hex'),sha256);
 const afterRevoke=await row();assert.deepEqual(afterRevoke,final);
 console.log('REAL_PAIR_REVOKE_PASS current-RLS POST read, direct Storage denied, no-store, paired access then immediate revocation using same JWT; original owner/editor unchanged');
 console.log('REAL_BROWSER_WISHLIST_PASS two real identities, real UI upload and backup, cached photo reload with API blocked, reconnect purchase author, unchanged existing collections');
}finally{for(const b of browsers)await b.close();}
