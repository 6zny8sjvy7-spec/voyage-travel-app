import test from 'node:test';import assert from 'node:assert/strict';
import {createChatArchive} from './chat-archive.mjs';
const key=()=>crypto.getRandomValues(new Uint8Array(32));
const roomId='synthetic-room',uid='vc_'+'a'.repeat(64);
const row=(id,seconds,text='訊息 😊')=>({id,roomId,senderId:uid,displayName:'A',text,replyTo:null,serverTime:{seconds,nanoseconds:123000}});
const reader=m=>({roomId,uid,lastId:m.id,lastAt:m.serverTime});
test('encrypted append-only independent-store round trip, incremental reuse and no rollback',async()=>{
 const encryptionKey=key(),addressKey=key(),remote=new Map();let writes=0;
 const store={async read(k){return remote.get(k)??null},async create(k,v){if(!remote.has(k)){remote.set(k,v);writes++}}};
 const first=row('one',10),second=row('two',11),third=row('three',12);
 const archive=await createChatArchive({encryptionKey,addressKey,store});
 const c1=await archive.backup({roomId,messages:[first,second],readers:[reader(first)]});
 assert.equal(writes,4);const saved=new Map(remote);
 for(const [k,v] of remote){assert.match(k,/^vc1\/[a-f0-9]{64}$/);assert.ok(!v.includes('訊息')&&!v.includes(roomId)&&!v.includes(uid))}
 const c2=await archive.backup({roomId,messages:[first,second,third],readers:[reader(third)],previous:c1});
 assert.equal(writes,7);for(const [k,v] of saved)assert.equal(remote.get(k),v);
 // New reader/instance has no access to source data or writer's in-memory state.
 const independent=await createChatArchive({encryptionKey,addressKey,store:{read:store.read,create(){throw Error('READ_ONLY')}}});
 const restored=await independent.restore({roomId,checkpoint:c2});assert.equal(restored.messages.length,3);assert.deepEqual(restored.readers,[reader(third)]);
 assert.deepEqual(restored.messages.find(m=>m.id==='three'),third);
 assert.equal((await independent.restore({roomId,checkpoint:c1})).messages.length,2);
 await assert.rejects(archive.backup({roomId,messages:[second,third],readers:[reader(third)],previous:c2}),/HISTORY_LOSS/);
 await assert.rejects(archive.backup({roomId,messages:[first,{...second,text:'changed'},third],readers:[reader(third)],previous:c2}),/HISTORY_LOSS/);
 await assert.rejects(archive.backup({roomId,messages:[first,second,third],readers:[reader(first)],previous:c2}),/READER_ROLLBACK/);
 await assert.rejects(archive.backup({roomId,messages:[first],readers:[{...reader(first),roomId:'other'}]}),/SCOPE/);
 await assert.rejects(independent.restore({roomId:'other',checkpoint:c2}),/SCOPE/);
 await assert.rejects(independent.restore({roomId,checkpoint:{key:c1.key,hash:c2.hash}}),/CHECKPOINT/);
 const wrong=await createChatArchive({encryptionKey:key(),addressKey,store});await assert.rejects(wrong.restore({roomId,checkpoint:c2}));
 const wire=remote.get(c2.key);const modified=JSON.parse(wire);modified.data=(modified.data[0]==='A'?'B':'A')+modified.data.slice(1);remote.set(c2.key,JSON.stringify(modified));await assert.rejects(independent.restore({roomId,checkpoint:c2}));remote.set(c2.key,wire);
 const missing=[...saved.keys()][0];remote.delete(missing);await assert.rejects(independent.restore({roomId,checkpoint:c2}),/MISSING/);
});
test('failed storage readback refuses checkpoint and never restores to production',async()=>{
 const archive=await createChatArchive({encryptionKey:key(),addressKey:key(),store:{async read(){return null},async create(){}}});
 await assert.rejects(archive.backup({roomId,messages:[row('one',10)],readers:[]}),/MISSING/);
});
