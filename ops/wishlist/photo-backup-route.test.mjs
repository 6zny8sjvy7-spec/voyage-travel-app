import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../cloudflare-backup/worker.js';
import {photoBackupRoute} from '../cloudflare-backup/wishlist-photo-route.mjs';
import {replicatePhoto,restorePhoto,sealPhoto} from './photo-backup.mjs';
import {importRecoveryKey,replicateRevision,recoverRevision} from '../backup-continuous/revision-replication.mjs';
const trip='a0000000-0000-4000-8000-000000000001',other='a0000000-0000-4000-8000-000000000002',id='photo-a',kid='qa-key',token='synthetic-token-not-real-credential-123456';
const key=await importRecoveryKey('s'.repeat(64)),bytes=Uint8Array.of(255,216,1,2,3,255,217);
test('real SQLite isolated route: existing revisions preserved; photos encrypted, immutable, isolated, recoverable',async()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec(readFileSync(new URL('../cloudflare-backup/schema.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('./photo-backup-d1.sql',import.meta.url),'utf8'));
 const env={BACKUP_TOKEN:token,BACKUP_DB:{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args),run:async()=>{const result=db.prepare(sql).run(...args);return {success:true,meta:{size_after:db.prepare('PRAGMA page_count').get().page_count*db.prepare('PRAGMA page_size').get().page_size},result}}}}}}}};
 const request=(method,path,body,auth=token)=>worker.fetch(new Request('https://example.invalid'+path,{method,headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
 const transport=async(m,p,b)=>{const r=await request(m,p,b);return{status:r.status,body:await r.json()}};
 const rev={trip_id:trip,version:1,kind:'full',row_json:JSON.stringify({trip_id:trip,version:1,payload:{wishlist:[],expenses:[99],days:[['keep']]}})};
 await replicateRevision(rev,key,kid,transport);const before=db.prepare('SELECT * FROM voyage_backup').all();
 const path='/v1/wishlist-photo/'+trip+'/'+id;
 assert.equal((await request('GET',path,undefined,'bad-token')).status,401);
 assert.equal((await request('GET',path)).status,404);
 const hash=await replicatePhoto(trip,id,bytes,key,kid,transport);
 assert.equal(await replicatePhoto(trip,id,bytes,key,kid,transport),hash);
 assert.deepEqual(await restorePhoto(trip,id,(await transport('GET',path)).body,key,kid),bytes);
 assert.equal((await request('GET','/v1/wishlist-photo/'+other+'/'+id)).status,404);
 assert.equal((await request('DELETE',path)).status,405);
 assert.equal((await request('PUT',path,{format:'plaintext'})).status,400);
 assert.equal((await request('PUT',path,await sealPhoto(trip,id,Uint8Array.of(255,216,5,255,217),key,kid))).status,409);
 const large=new Uint8Array(512000);large.fill(42);large.set([255,216]);large.set([255,217],large.length-2);
 const maxId='max-size';await replicatePhoto(trip,maxId,large,key,kid,transport);
 assert.deepEqual(await restorePhoto(trip,maxId,(await transport('GET','/v1/wishlist-photo/'+trip+'/'+maxId)).body,key,kid),large);
 const oversized=new Uint8Array(512001);oversized.set([255,216]);oversized.set([255,217],oversized.length-2);
 await assert.rejects(sealPhoto(trip,'oversized',oversized,key,kid));
 assert.deepEqual(db.prepare('SELECT * FROM voyage_backup').all(),before);
 const restored=await transport('GET','/v1/snapshot/'+trip+'/1');
 assert.equal((await recoverRevision(trip,1,restored.body.envelope,key,kid)).row_json,rev.row_json);
 db.prepare('UPDATE voyage_wishlist_photo_backup SET envelope=? WHERE trip_id=? AND photo_id=?').run('{}',trip,id);
 assert.equal((await request('GET',path)).status,500);
 assert.deepEqual(db.prepare('SELECT * FROM voyage_backup').all(),before);
 }finally{db.close()}
});

test('capacity guard blocks only new photos; previous photos, idempotent retry and travel backup remain available',async()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec(readFileSync(new URL('../cloudflare-backup/schema.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('./photo-backup-d1.sql',import.meta.url),'utf8'));
 let size=10000;
 const binding={prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args),run:async()=>{db.prepare(sql).run(...args);return{success:true,meta:{size_after:size}}}}}}}};
 const env={BACKUP_TOKEN:token,BACKUP_DB:binding};
 const request=(method,path,body,options)=>photoBackupRoute(new Request('https://example.invalid'+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),binding,options);
 const envelope=await sealPhoto(trip,id,bytes,key,kid),path='/v1/wishlist-photo/'+trip+'/'+id,newPath='/v1/wishlist-photo/'+trip+'/new-photo';
 const budget=Buffer.byteLength(JSON.stringify(envelope));
 assert.equal((await request('PUT',path,envelope,{photoBudget:budget})).status,200);
 const another=await sealPhoto(trip,'new-photo',bytes,key,kid);
 assert.equal((await request('PUT',newPath,another,{photoBudget:budget})).status,507);
 size=349999999;
 assert.equal((await request('PUT',newPath,another)).status,507);
 assert.equal((await request('PUT',path,envelope)).status,200);
 assert.equal((await request('GET',path)).status,200);
 assert.equal((await request('GET',newPath)).status,404);
 const transport=async(method,path,body)=>{const r=await worker.fetch(new Request('https://example.invalid'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);return{status:r.status,body:await r.json()}};
 const rev={trip_id:trip,version:1,kind:'full',row_json:JSON.stringify({trip_id:trip,version:1,payload:{expenses:[123],days:[['original']]}})};
 await replicateRevision(rev,key,kid,transport);
 const recovered=await transport('GET','/v1/snapshot/'+trip+'/1');
 assert.equal((await recoverRevision(trip,1,recovered.body.envelope,key,kid)).row_json,rev.row_json);
 assert.equal(db.prepare('SELECT count(*) AS n FROM voyage_wishlist_photo_backup').get().n,1);
 }finally{db.close()}
});
