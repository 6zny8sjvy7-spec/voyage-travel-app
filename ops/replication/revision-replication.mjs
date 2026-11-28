// Server-only immutable historical revision replication. No credentials in source.
// This module is not scheduled or enabled for production data.
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', {fatal:true});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bytes = s => enc.encode(s);
const b64 = b => { let s=''; for(let i=0;i<b.length;i+=8192) s+=String.fromCharCode(...b.subarray(i,i+8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0));
const hash = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(s))),x=>x.toString(16).padStart(2,'0')).join('');
const aad = (id,v,k) => bytes(JSON.stringify(['voyage-backup-v1',id,v,k]));
const canonical = e => JSON.stringify({alg:e.alg,ciphertext:e.ciphertext,iv:e.iv,key_id:e.key_id});
function validate(r) {
  if(!UUID.test(r.trip_id)||!Number.isSafeInteger(r.version)||r.version<1||r.version>999999999999999||!['full','delta'].includes(r.kind)||typeof r.row_json!=='string') throw Error('invalid_source');
  const x=JSON.parse(r.row_json);
  if(x.trip_id!==r.trip_id||x.version!==r.version||(r.kind==='full'?!Object.hasOwn(x,'payload'):x.previous_version!==r.version-1||!Object.hasOwn(x,'delta')||typeof x.payload_hash!=='string')) throw Error('invalid_source');
}
export async function importRecoveryKey(secret) {
  if(typeof secret!=='string'||!/^[A-Za-z0-9]{64}$/.test(secret)) throw Error('invalid_recovery_key');
  const raw=await crypto.subtle.digest('SHA-256',bytes('VOYAGE independent recovery key v1\0'+secret));
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
export async function seal(r,key,keyId) {
  validate(r); if(!/^[A-Za-z0-9_-]{1,64}$/.test(keyId)) throw Error('invalid_key_id');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const plain=JSON.stringify({format:'voyage-revision-v1',kind:r.kind,row_json:r.row_json});
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(r.trip_id,r.version,keyId),tagLength:128},key,bytes(plain)));
  const e={alg:'AES-256-GCM',ciphertext:b64(cipher),iv:b64(iv),key_id:keyId};
  if(bytes(canonical(e)).length>1450000) throw Error('oversize_record');
  return e;
}
// Independent recovery: source database not needed; authenticated metadata comes from D1 key.
export async function recoverRevision(id,version,e,key,keyId) {
  if(!UUID.test(id)||!Number.isSafeInteger(version)||version<1||version>999999999999999||e.alg!=='AES-256-GCM'||e.key_id!==keyId||unb64(e.iv).length!==12) throw Error('wrong_envelope');
  const plain=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv),additionalData:aad(id,version,keyId),tagLength:128},key,unb64(e.ciphertext))));
  if(plain.format!=='voyage-revision-v1') throw Error('wrong_format');
  validate({trip_id:id,version,kind:plain.kind,row_json:plain.row_json});
  return plain;
}
export async function open(r,e,key,keyId) {
  validate(r);
  const plain=await recoverRevision(r.trip_id,r.version,e,key,keyId);
  if(plain.kind!==r.kind||plain.row_json!==r.row_json) throw Error('source_mismatch');
  return plain;
}
// transport(method, path, envelope) returns {status,body}. The caller owns auth, TLS, timeouts.
// No blind overwrites: even a 409/ambiguous previous attempt is accepted only if
// readback authenticates and equals the immutable source. Mark progress only afterward.
export async function replicateRevision(r,key,keyId,transport) {
  validate(r);const path='/v1/snapshot/'+r.trip_id+'/'+r.version;
  const verify=async result=>{
    if(result.status!==200) throw Error('readback_failed');
    const x=result.body;
    if(x.trip_id!==r.trip_id||x.version!==r.version||await hash(canonical(x.envelope))!==x.digest) throw Error('digest_mismatch');
    await open(r,x.envelope,key,keyId);return x.digest;
  };
  const prior=await transport('GET',path);
  if(prior.status===200)return {state:'already_verified',digest:await verify(prior)};
  if(prior.status!==404)throw Error('remote_read_failed');
  const e=await seal(r,key,keyId);
  const put=await transport('PUT',path,e);
  if(put.status!==200&&put.status!==409)throw Error('remote_write_failed');
  const digest=await verify(await transport('GET',path));
  if(put.status===200&&digest!==await hash(canonical(e)))throw Error('ack_mismatch');
  return {state:put.status===409?'concurrent_verified':'written_verified',digest};
}
