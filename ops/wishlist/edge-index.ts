// Photo-only Edge Function. Never modifies travel rows. All reads recheck current trip RLS before server-only Storage access.
import postgres from "npm:postgres@3.4.7";
import {commitPhoto} from "./photo-commit.mjs";
import {importRecoveryKey} from "../backup-continuous/revision-replication.mjs";
const ORIGIN="https://6zny8sjvy7-spec.github.io";
const BACKUP="https://muddy-haze-dafc.kngb2sjjd7.workers.dev";
const KEY_ID="recovery-v1";
const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin, Authorization","Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
const reply=(status:number,body:object)=>Response.json(body,{status,headers});
Deno.serve(async req=>{
 const origin=req.headers.get("Origin");
 if(origin&&origin!==ORIGIN)return reply(403,{error:"origin_denied"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const authorization=req.headers.get("Authorization")||"";
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)||authorization.length>8192)return reply(401,{error:"unauthorized"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),dbUrl=Deno.env.get("SUPABASE_DB_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!dbUrl||!service)return reply(503,{error:"not_configured"});
 const authHeaders={Authorization:authorization,apikey:anon,"Cache-Control":"no-store"};
 let db:ReturnType<typeof postgres>|undefined;
 try{
  const user=await fetch(url+"/auth/v1/user",{headers:authHeaders,redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!user.ok)return reply(401,{error:"unauthorized"});
  if(!req.body)return reply(400,{error:"invalid_request"});
  const reader=req.body.getReader();let total=0;const chunks:Uint8Array[]=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>2048){await reader.cancel();return reply(413,{error:"too_large"})}chunks.push(value)}}finally{reader.releaseLock()}
  const input=JSON.parse(await new Blob(chunks).text());
  if(!input||typeof input.tripId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input.tripId)||typeof input.photoId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(input.photoId)||![undefined,"read","commit"].includes(input.action))return reply(400,{error:"invalid_photo_request"});
  // PostgREST checks the actual caller's current trip RLS, not a cached Storage authorization or nickname.
  const authorize=async(trip:string)=>{
    const r=await fetch(url+"/rest/v1/voyage_trips?id=eq."+trip+"&select=id",{headers:authHeaders,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(7000)});
    if(!r.ok)throw Error("source_access_denied");
    const rows=await r.json();if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==trip)throw Error("source_access_denied");
  };
  const download=async(trip:string,id:string)=>{
    await authorize(trip);
    const response=await fetch(url+"/storage/v1/object/authenticated/voyage-wishlist-private/"+trip+"/"+id+".jpg",{headers:{Authorization:"Bearer "+service,apikey:service,"Cache-Control":"no-store"},redirect:"error",signal:AbortSignal.timeout(10000)});
    if(!response.ok||!response.body)throw Error("source_missing");
    const reader=response.body.getReader(),blocks:Uint8Array[]=[];let n=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>512000){await reader.cancel();throw Error("oversize_source")}blocks.push(value)}}finally{reader.releaseLock()}
    const bytes=new Uint8Array(n);let offset=0;for(const b of blocks){bytes.set(b,offset);offset+=b.length}
    if(n<4||bytes[0]!==255||bytes[1]!==216||bytes[n-2]!==255||bytes[n-1]!==217)throw Error("invalid_source");
    await authorize(trip);
    return bytes;
  };
  if(input.action==="read"){const bytes=await download(input.tripId,input.photoId);return new Response(bytes,{status:200,headers:{...headers,"Content-Type":"image/jpeg"}})}
  let remoteToken="";
  const result=await commitPhoto(input,{
   download,
   backupKey:async()=>{
    db=postgres(dbUrl,{max:1,prepare:false,connect_timeout:5,idle_timeout:10});
    const secrets=await db.unsafe("select name,decrypted_secret from vault.decrypted_secrets where name in ('VOYAGE_BACKUP_TOKEN','VOYAGE_BACKUP_RECOVERY_KEY')");
    const tokens=secrets.filter(s=>s.name==="VOYAGE_BACKUP_TOKEN"),keys=secrets.filter(s=>s.name==="VOYAGE_BACKUP_RECOVERY_KEY");
    if(tokens.length!==1||keys.length!==1||typeof tokens[0].decrypted_secret!=="string"||tokens[0].decrypted_secret.length<32||tokens[0].decrypted_secret===keys[0].decrypted_secret)throw Error("credentials_not_ready");
    remoteToken=tokens[0].decrypted_secret;return importRecoveryKey(keys[0].decrypted_secret);
   },
   keyId:KEY_ID,
   transport:async(method:string,path:string,envelope?:object)=>{
    const r=await fetch(BACKUP+path,{method,headers:{Authorization:"Bearer "+remoteToken,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(7000),...(envelope?{body:JSON.stringify(envelope)}:{})});
    return {status:r.status,body:r.status===200?await r.json():null};
   }
  });
  return reply(200,result);
 }catch(e){const reason=e instanceof Error?e.message:"";if(reason==="invalid_photo_request"||reason==="source_digest_mismatch"||reason==="invalid_source")return reply(400,{error:"invalid_photo_request"});if(reason==="source_missing")return reply(404,{error:"photo_not_found"});if(reason==="source_access_denied")return reply(403,{error:"photo_access_denied"});return reply(503,{error:"photo_backup_not_verified"})}
 finally{if(db)await db.end({timeout:1}).catch(()=>{});}
});
