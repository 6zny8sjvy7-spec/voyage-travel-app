// Isolated chat backup format. No production credentials, network, storage, or deployment.
// Caller owns independent encryption/key custody. This module canonicalizes immutable message records.
// Cursor documents are kept separately from message history and may only advance.
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const UID=/^vc_[0-9a-f]{64}$/;
function fail(){throw Error("CHAT_BACKUP_INVALID")}
function validId(x){return typeof x==="string"&&ID.test(x)}
function validUid(x){return typeof x==="string"&&UID.test(x)}
function stamp(x){if(!x||!Number.isSafeInteger(x.seconds)||x.seconds<0||!Number.isInteger(x.nanoseconds)||x.nanoseconds<0||x.nanoseconds>=1000000000)fail();return {seconds:x.seconds,nanoseconds:x.nanoseconds}}
function exact(x,keys){return x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(x,k))}
export function canonicalMessage(roomId,docId,record){
 const versioned=Object.hasOwn(record??{},"revision");
 const base=["id","roomId","senderId","displayName","text","replyTo","serverTime"];
 if(versioned&&(!Number.isSafeInteger(record.revision)||record.revision<1||typeof record.retracted!=="boolean"))fail();
 if(!validId(roomId)||!validId(docId)||!exact(record,versioned?[...base,"revision","retracted"]:base)||record.id!==docId||record.roomId!==roomId||!validUid(record.senderId)||typeof record.displayName!=="string"||!record.displayName.trim()||Array.from(record.displayName).length>30||typeof record.text!=="string"||(record.retracted?record.text!=="":!record.text.trim())||Array.from(record.text).length>2000||!(record.replyTo===null||validId(record.replyTo)))fail();
 return {id:docId,roomId,senderId:record.senderId,displayName:record.displayName,text:record.text,replyTo:record.replyTo,serverTime:stamp(record.serverTime),...(versioned?{revision:record.revision,retracted:record.retracted}:{})};
}
export function canonicalReader(roomId,uid,record){
 if(!validId(roomId)||!validUid(uid)||!exact(record,["lastId","lastAt"])||!validId(record.lastId))fail();
 return {roomId,uid,lastId:record.lastId,lastAt:stamp(record.lastAt)};
}
export function compareReader(a,b){
 if(a.roomId!==b.roomId||a.uid!==b.uid)fail();
 return Math.sign(a.lastAt.seconds-b.lastAt.seconds)||Math.sign(a.lastAt.nanoseconds-b.lastAt.nanoseconds)||(a.lastId<b.lastId?-1:a.lastId>b.lastId?1:0);
}
export function verifyReaderTarget(reader,message){
 if(reader.roomId!==message.roomId||reader.lastId!==message.id||reader.lastAt.seconds!==message.serverTime.seconds||reader.lastAt.nanoseconds!==message.serverTime.nanoseconds)fail();
 return true;
}
export async function makeBackupRecord(kind,roomId,docId,record){
 const data=kind==="message"?canonicalMessage(roomId,docId,record):kind==="reader"?canonicalReader(roomId,docId,record):fail();
 const body=JSON.stringify({format:"voyage-chat-backup-v1",kind,data});
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body))),x=>x.toString(16).padStart(2,"0")).join("");
 return {body,hash};
}
