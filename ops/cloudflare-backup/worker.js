import {photoBackupRoute} from "./wishlist-photo-route.mjs";
// Staging only. Administrative encrypted backup, not a live collaboration API.
// BACKUP_TOKEN: server-only secret. BACKUP_DB: D1 binding.
const MAX=1500000, UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const enc=new TextEncoder();
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function sha256(s){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))),b=>b.toString(16).padStart(2,"0")).join("")}
async function authorized(req,env){
 const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return false;
 const a=await sha256(h.slice(7)),b=await sha256(env.BACKUP_TOKEN);let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
async function boundedBody(req){
 const reader=req.body?.getReader();if(!reader)throw Error("empty");const chunks=[];let len=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;len+=value.byteLength;if(len>MAX){await reader.cancel();throw Error("too_large")}chunks.push(value)}}finally{reader.releaseLock()}
 const all=new Uint8Array(len);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length}return new TextDecoder("utf-8",{fatal:true}).decode(all);
}
function validEnvelope(e){return e&&Object.keys(e).sort().join(",")==="alg,ciphertext,iv,key_id"&&e.alg==="AES-256-GCM"&&typeof e.key_id==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(e.key_id)&&typeof e.iv==="string"&&/^[A-Za-z0-9+/]{16}$/.test(e.iv)&&typeof e.ciphertext==="string"&&e.ciphertext.length>=24&&e.ciphertext.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(e.ciphertext)}
async function handle(req,env){
 if(!env.BACKUP_DB||typeof env.BACKUP_TOKEN!=="string"||env.BACKUP_TOKEN.length<32)return json(503,{error:"not_configured"});
 if(!await authorized(req,env))return json(401,{error:"unauthorized"});
 if(new URL(req.url).pathname.startsWith("/v1/wishlist-photo/"))return photoBackupRoute(req,env.BACKUP_DB);
 const u=new URL(req.url),m=u.pathname.match(/^\/v1\/snapshot\/([^/]+)\/([1-9][0-9]{0,14})$/);
 if(!m||!UUID.test(m[1])||u.search)return json(404,{error:"not_found"});
 const id=m[1],v=Number(m[2]);if(!Number.isSafeInteger(v))return json(400,{error:"invalid_version"});
 try{
  if(req.method==="GET"){
   const row=await env.BACKUP_DB.prepare("SELECT ciphertext,digest FROM voyage_backup WHERE trip_id=? AND version=?").bind(id,v).first();
   if(!row)return json(404,{error:"not_found"});
   if(await sha256(row.ciphertext)!==row.digest)return json(500,{error:"integrity_failure"});
   return json(200,{trip_id:id,version:v,envelope:JSON.parse(row.ciphertext),digest:row.digest});
  }
  if(req.method!=="PUT")return json(405,{error:"method_not_allowed"});
  if(!/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||""))return json(415,{error:"json_required"});
  let e;try{e=JSON.parse(await boundedBody(req))}catch(err){return json(err.message==="too_large"?413:400,{error:"invalid_body"})}
  if(!validEnvelope(e))return json(400,{error:"encrypted_envelope_required"});
  const canonical=JSON.stringify({alg:e.alg,ciphertext:e.ciphertext,iv:e.iv,key_id:e.key_id}),digest=await sha256(canonical);
  await env.BACKUP_DB.prepare("INSERT INTO voyage_backup(trip_id,version,ciphertext,digest) VALUES(?,?,?,?) ON CONFLICT(trip_id,version) DO NOTHING").bind(id,v,canonical,digest).run();
  const row=await env.BACKUP_DB.prepare("SELECT digest FROM voyage_backup WHERE trip_id=? AND version=?").bind(id,v).first();
  if(!row||!/^[0-9a-f]{64}$/.test(row.digest))return json(503,{error:"backup_not_verified"});
  if(row.digest!==digest)return json(409,{error:"version_conflict"});
  return json(200,{trip_id:id,version:v,digest});
 }catch{return json(503,{error:"backup_unavailable"})}
}
// Scheduler has a separate scoped invocation credential. It never receives recovery keys or plaintext.
async function runReplication(env,request,logger,timeoutSignal){
 const fail=(code)=>{logger.warn(code);throw Error(code)};
 const raw=env.REPLICATION_INVOKE_TOKEN;
 if(typeof raw!=="string"||!raw.trim())fail("VOYAGE_REPLICATION_SCHEDULER_SECRET_MISSING");
 const token=raw.trim();
 if(!/^[a-f0-9]{64}$/.test(token))fail("VOYAGE_REPLICATION_SCHEDULER_SECRET_FORMAT_INVALID");
 let signal;
 try{signal=timeoutSignal()}catch{fail("VOYAGE_REPLICATION_SCHEDULER_TIMEOUT_INIT_FAILED")}
 let r;
 try{
  r=await request("https://jebxjyxpuxgnmowndhqb.supabase.co/functions/v1/voyage-revision-backup?mode=replicate",{
   method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:"{}",redirect:"manual",signal
  });
 }catch(err){
  const kind=err?.name==="TypeError"?"TYPE_ERROR":err?.name==="TimeoutError"?"TIMEOUT":err?.name==="AbortError"?"ABORTED":"OTHER";
  fail("VOYAGE_REPLICATION_SCHEDULER_TRANSPORT_"+kind);
 }
 if(r.status!==200){
  try{if(r.body)await r.body.cancel()}catch{}
  fail("VOYAGE_REPLICATION_SCHEDULER_HTTP_"+r.status);
 }
 let result;
 try{result=await r.json()}catch{fail("VOYAGE_REPLICATION_SCHEDULER_RESPONSE_INVALID")}
 if(result?.state==="ok"&&Number.isInteger(result.verified)&&result.verified>=0&&result.verified<=3){
  logger.log("VOYAGE_REPLICATION_SCHEDULER_VERIFIED_"+result.verified);return;
 }
 if(result?.state==="trial_limit_reached"&&result.verified===0){logger.log("VOYAGE_REPLICATION_SCHEDULER_TRIAL_LIMIT_REACHED");return}
 if(result?.state==="busy"&&result.verified===0)fail("VOYAGE_REPLICATION_SCHEDULER_BUSY");
 fail("VOYAGE_REPLICATION_SCHEDULER_RESPONSE_INVALID");
}
async function scheduled(_event,env){await runReplication(env,(url,init)=>globalThis.fetch(url,init),console,()=>AbortSignal.timeout(45000))}
export default {fetch:handle,scheduled};
