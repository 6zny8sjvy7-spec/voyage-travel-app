import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../cloudflare-backup/worker.js';
import {replicatePhoto,restorePhoto,sealPhoto} from './photo-backup.mjs';
import {importRecoveryKey,replicateRevision,recoverRevision} from '../backup-continuous/revision-replication.mjs';
const trip='a0000000-0000-4000-8000-000000000001',other='a0000000-0000-4000-8000-000000000002',id='photo-a',kid='qa-key',token='synthetic-token-not-real-credential-123456';
const key=await importRecoveryKey('s'.repeat(64)),bytes=Uint8Array.of(255,216,1,2,3,255,217);
test('real SQLite isolated route: existing revisions preserved; photos encrypted, immutable, isolated, recoverable',async()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec(readFileSync(new URL('../cloudflare-backup/schema.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('./photo-backup-d1.sql',import.meta.url),'utf8'));
 const env={BACKUP_TOKEN:token,BACKUP_DB:{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args),run:async()=>db.prepare(sql).run(...args)}}}}}};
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
 assert.deepEqual(db.prepare('SELECT * FROM voyage_backup').all(),before);
 const restored=await transport('GET','/v1/snapshot/'+trip+'/1');
 assert.equal((await recoverRevision(trip,1,restored.body.envelope,key,kid)).row_json,rev.row_json);
 db.prepare('UPDATE voyage_wishlist_photo_backup SET envelope=? WHERE trip_id=? AND photo_id=?').run('{}',trip,id);
 assert.equal((await request('GET',path)).status,500);
 assert.deepEqual(db.prepare('SELECT * FROM voyage_backup').all(),before);
 }finally{db.close()}
});
