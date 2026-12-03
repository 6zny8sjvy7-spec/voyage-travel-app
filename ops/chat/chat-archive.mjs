// Independent encrypted backup transport contract. Server-only, never import into app.
// Store must implement create-if-absent and read, with no update/delete API.
// A separate trusted checkpoint (not the backup store's latest pointer) is required for restore.
// No production credentials, no Supabase writes, no automatic restore to production.
import {canonicalMessage,canonicalReader,compareReader,verifyReaderTarget,makeBackupRecord} from './chat-backup-format.mjs';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const b64=b=>{let s='';for(const x of new Uint8Array(b))s+=String.fromCharCode(x);return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const fail=(s)=>{throw Error(s)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function createChatArchive({encryptionKey,addressKey,store}){
 if(!(encryptionKey instanceof Uint8Array)||encryptionKey.length!==32||!(addressKey instanceof Uint8Array)||addressKey.length!==32||hex(encryptionKey)===hex(addressKey)||typeof store?.create!=='function'||typeof store?.read!=='function')fail('CHAT_ARCHIVE_CONTEXT');
 const aes=await crypto.subtle.importKey('raw',encryptionKey,'AES-GCM',false,['encrypt','decrypt']);
 const mac=await crypto.subtle.importKey('raw',addressKey,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const keyFor=async body=>'vc1/'+hex(await crypto.subtle.sign('HMAC',mac,encoder.encode(body)));
 async function read(key){
  if(!/^vc1\/[a-f0-9]{64}$/.test(key))fail('CHAT_ARCHIVE_KEY');
  const wire=await store.read(key);
  if(typeof wire!=='string')fail('CHAT_ARCHIVE_MISSING');
  const x=JSON.parse(wire);
  if(x.v!==1||typeof x.iv!=='string'||typeof x.data!=='string')fail('CHAT_ARCHIVE_INVALID');
  const iv=unb64(x.iv);if(iv.length!==12)fail('CHAT_ARCHIVE_INVALID');
  const body=decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(key)},aes,unb64(x.data)));
  if(await keyFor(body)!==key)fail('CHAT_ARCHIVE_TAMPER');
  return body;
 }
 async function put(body){
  const key=await keyFor(body);
  if(await store.read(key)!=null){if(await read(key)!==body)fail('CHAT_ARCHIVE_READBACK');return key;}
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(key)},aes,encoder.encode(body));
  await store.create(key,JSON.stringify({v:1,iv:b64(iv),data:b64(data)}));
  if(await read(key)!==body)fail('CHAT_ARCHIVE_READBACK');
  return key;
 }
 function validate(roomId,messages,readers){
  if(!Array.isArray(messages)||!Array.isArray(readers))fail('CHAT_ARCHIVE_SNAPSHOT');
  const m=new Map(),r=new Map();
  for(const item of messages){const data=canonicalMessage(roomId,item.id,item);if(m.has(data.id))fail('CHAT_ARCHIVE_DUPLICATE');m.set(data.id,data)}
  for(const item of readers){
   if(item.roomId!==roomId)fail('CHAT_ARCHIVE_SCOPE');
   const data=canonicalReader(roomId,item.uid,{lastId:item.lastId,lastAt:item.lastAt});
   if(r.has(data.uid))fail('CHAT_ARCHIVE_DUPLICATE');
   if(!m.has(data.lastId))fail('CHAT_ARCHIVE_READER_TARGET');
   verifyReaderTarget(data,m.get(data.lastId));r.set(data.uid,data);
  }
  return {messages:[...m.values()].sort((a,b)=>a.id.localeCompare(b.id)),readers:[...r.values()].sort((a,b)=>a.uid.localeCompare(b.uid))};
 }
 async function restore({roomId,checkpoint}){
  if(!checkpoint||typeof checkpoint.key!=='string'||typeof checkpoint.hash!=='string')fail('CHAT_ARCHIVE_CHECKPOINT');
  const body=await read(checkpoint.key);if(await sha(body)!==checkpoint.hash)fail('CHAT_ARCHIVE_CHECKPOINT');
  const manifest=JSON.parse(body);
  if(manifest.format!=='voyage-chat-manifest-v1'||manifest.roomId!==roomId||!Array.isArray(manifest.messages)||!Array.isArray(manifest.readers))fail('CHAT_ARCHIVE_SCOPE');
  const load=async (keys,kind)=>Promise.all(keys.map(async key=>{const x=JSON.parse(await read(key));if(x.format!=='voyage-chat-backup-v1'||x.kind!==kind||x.data?.roomId!==roomId)fail('CHAT_ARCHIVE_SCOPE');return x.data}));
  const result=validate(roomId,await load(manifest.messages,'message'),await load(manifest.readers,'reader'));
  if(result.messages.length!==manifest.messages.length||result.readers.length!==manifest.readers.length)fail('CHAT_ARCHIVE_INCOMPLETE');
  return result;
 }
 async function backup({roomId,messages,readers,previous=null}){
  const snapshot=validate(roomId,messages,readers);
  if(previous){
   const old=await restore({roomId,checkpoint:previous});
   const m=new Map(snapshot.messages.map(x=>[x.id,x])),r=new Map(snapshot.readers.map(x=>[x.uid,x]));
   for(const row of old.messages){
    const next=m.get(row.id);
    if(same(row,next))continue;
    if(!next||row.retracted||(next.revision??0)<=(row.revision??0)||
       !same([row.roomId,row.id,row.displayName,row.senderId,row.serverTime,row.replyTo],
             [next.roomId,next.id,next.displayName,next.senderId,next.serverTime,next.replyTo]))fail('CHAT_ARCHIVE_HISTORY_LOSS');
   }
   for(const row of old.readers)if(!r.has(row.uid)||compareReader(r.get(row.uid),row)<0)fail('CHAT_ARCHIVE_READER_ROLLBACK');
  }
  const messageKeys=[],readerKeys=[];
  for(const row of snapshot.messages){const rec=await makeBackupRecord('message',roomId,row.id,row);messageKeys.push(await put(rec.body))}
  for(const row of snapshot.readers){const rec=await makeBackupRecord('reader',roomId,row.uid,{lastId:row.lastId,lastAt:row.lastAt});readerKeys.push(await put(rec.body))}
  const manifest=JSON.stringify({format:'voyage-chat-manifest-v1',roomId,previous:previous?.key??null,messages:messageKeys,readers:readerKeys});
  const checkpoint={key:await put(manifest),hash:await sha(manifest)};
  if(!same(await restore({roomId,checkpoint}),snapshot))fail('CHAT_ARCHIVE_RESTORE_MISMATCH');
  return checkpoint;
 }
 return {backup,restore};
}
