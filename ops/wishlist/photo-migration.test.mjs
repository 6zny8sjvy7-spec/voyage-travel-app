import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../../v2-review-20261112/voyage-friends-v1.js',import.meta.url),'utf8');
const begin=src.indexOf('const verifiedPhotoRefs=new Set();'),end=src.indexOf('// Explicit release-only switch',begin);
assert.ok(begin>=0&&end>begin);
const local={wishlist:[{id:'old',name:'keep',photoIds:['p1','p2'],cost:123,notes:'original'},{id:'new',name:'new',photoIds:['p3']}],days:[[{id:'day'}]],expenses:[{id:'e',amount:50}],people:['A','B'],packing:[{id:'keep'}]};
const plain=x=>JSON.parse(JSON.stringify(x));
function setup(){
 const events=[],stored=new Map([['p1','a'],['p2','b'],['p3','c']]),remote=new Map(),verified=new Set();
 let fail=false;
 const sandbox={window:{VOYAGE_WISHLIST_PHOTOS_READY:true,VoyageWishlistLocalPhotos:{read:async(t,id)=>{events.push(['read-local',id]);return stored.get(id)},cache:async(t,id)=>{events.push(['cache',id])}}},wishPhotoPath:(t,id)=>t.cloudId+'/'+id,wishPhotoRequest:async(t,id)=>{events.push(['read-remote',id]);if(!remote.has(id))throw Error('missing');return remote.get(id)},wishPhotoDigest:async b=>'sha-'+b,wishConfirmBackup:async(t,id)=>{events.push(['verify',id]);if(fail)throw Error('outage');verified.add(id)},wishVerifiedPut:async(t,id,b)=>{events.push(['put',id]);if(remote.has(id)&&remote.get(id)!==b)throw Error('collision');remote.set(id,b);if(fail)throw Error('outage');verified.add(id)}};
 const f=vm.runInNewContext(src.slice(begin,end)+'\n;({wishRefs,wishWithoutPhotos,wishPrepareRefs})',sandbox);
 return {f,events,stored,remote,verified,sandbox,fail:v=>{fail=v}};
}
test('new shared trip sends no photo references until every local photo has verified backup',async()=>{
 const x=setup(),t={cloudId:'trip-one'},original=plain(local),initial=plain(x.f.wishWithoutPhotos(local));
 assert.equal(initial.wishlist[0].photoIds,undefined);assert.equal(initial.wishlist[1].photoIds,undefined);
 assert.deepEqual(initial,{...original,wishlist:original.wishlist.map(({photoIds,...row})=>row)});
 x.fail(true);await assert.rejects(x.f.wishPrepareRefs(t,local,initial,{localMigration:true}),/outage/);
 assert.deepEqual(local,original);assert.equal(x.remote.size,1);assert.equal(x.verified.size,0);
 x.fail(false);await x.f.wishPrepareRefs(t,local,initial,{localMigration:true});
 assert.deepEqual([...x.verified],['p1','p2','p3']);assert.equal(x.remote.size,3);assert.deepEqual(local,original);
 const count=x.events.length;await x.f.wishPrepareRefs(t,local,initial);assert.equal(x.events.length,count);
});
test('normal sync never uploads local-only bytes, disabled release fails closed, existing references untouched',async()=>{
 const x=setup(),t={cloudId:'trip-one'},initial=plain(x.f.wishWithoutPhotos(local));
 await assert.rejects(x.f.wishPrepareRefs(t,local,initial),/朋友共編/);assert.equal(x.remote.size,0);
 x.sandbox.window.VOYAGE_WISHLIST_PHOTOS_READY=false;
 await assert.rejects(x.f.wishPrepareRefs(t,local,initial,{localMigration:true}),/圖片同步尚未啟用/);assert.equal(x.remote.size,0);
 await x.f.wishPrepareRefs(t,local,local);assert.equal(x.remote.size,0);
 assert.deepEqual(local.wishlist[0].photoIds,['p1','p2']);
});
