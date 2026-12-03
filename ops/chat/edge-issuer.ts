// VOYAGE chat authorization staging. Intentionally cannot issue live Firebase tokens.
// Do not enable until membership mapping, rate limits, Firestore emulator and real token exchange pass.
import { issueChatLease, loadAuthorizedContext, chooseChatIdentity, firebaseChatUid, signFirebaseCustomToken } from "./auth-bridge.mjs";
import { lookupFirebaseWebConfig, publicFirebaseConfig } from "./firebase-web-config.mjs";
const ISSUANCE_ENABLED = false;
const ORIGIN = "https://6zny8sjvy7-spec.github.io";
const PROJECT = "voyage-chat-3de0a";
let configLoad: Promise<ReturnType<typeof publicFirebaseConfig>> | undefined;
let retryConfigAfter = 0;
function webConfig() {
 if(configLoad)return configLoad;
 if(Date.now()<retryConfigAfter)return Promise.resolve(null);
 configLoad=(async()=>{
  const raw=Deno.env.get("VOYAGE_FIREBASE_WEB_CONFIG");
  return raw?publicFirebaseConfig(JSON.parse(raw)):await lookupFirebaseWebConfig(account());
 })().catch(()=>null).then(config=>{
  if(!config){retryConfigAfter=Date.now()+60000;configLoad=undefined}
  return config;
 });
 return configLoad;
}
function account() {
 const raw = Deno.env.get("VOYAGE_FIREBASE_SERVICE_ACCOUNT");
 if (!raw || raw.length > 16384) throw Error("UNCONFIGURED");
 const a = JSON.parse(raw);
 if (a.type !== "service_account" || a.project_id !== PROJECT ||
     typeof a.client_email !== "string" || !a.client_email.endsWith("@"+PROJECT+".iam.gserviceaccount.com") ||
     typeof a.private_key !== "string" || !a.private_key.startsWith("-----BEGIN PRIVATE KEY-----")) throw Error("UNCONFIGURED");
 return a;
}
let probe: Promise<boolean> | undefined;
function keyReady() {
 // Sign a fixed non-token challenge locally, not a Firebase token; never return key or signature.
 return probe ??= (async () => {
  try {
   const a = account();
   const der = Uint8Array.from(atob(a.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")), c=>c.charCodeAt(0));
   const alg = {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
   const key = await crypto.subtle.importKey("pkcs8",der,alg,true,["sign"]);
   const jwk = await crypto.subtle.exportKey("jwk",key);
   const publicKey = await crypto.subtle.importKey("jwk",{kty:"RSA",n:jwk.n,e:jwk.e,alg:"RS256",ext:true},alg,false,["verify"]);
   const data = new TextEncoder().encode("VOYAGE_CHAT_SIGNER_READINESS_V1");
   const sig = await crypto.subtle.sign(alg.name,key,data);
   return await crypto.subtle.verify(alg.name,publicKey,sig,data);
  } catch { return false; }
 })();
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
 const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(origin && origin!==ORIGIN)return json(403,{code:"CHAT_ORIGIN_DENIED"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method==="GET"){
  const ready=await keyReady();
  const config=ISSUANCE_ENABLED&&ready?await webConfig():null;
  return json(ready?200:503,{signerReady:ready,issuanceEnabled:Boolean(config),...(config?{firebase:config}:{})});
 }
 if(req.method!=="POST")return json(405,{code:"CHAT_METHOD_DENIED"});
 // A separately scoped read-only readiness check; never grants Firebase access.
 if(new URL(req.url).searchParams.get("verify")==="existing-session"){
  if(origin!==ORIGIN)return json(403,{code:"CHAT_ORIGIN_DENIED"});
  const bearer=/^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(req.headers.get("authorization")||"");
  if(!bearer)return json(401,{code:"CHAT_ACCESS_DENIED"});
  try{
   const raw=await req.text();
   if(raw.length>256)return json(400,{code:"CHAT_REQUEST_INVALID"});
   const body=JSON.parse(raw);
   if(!body||Object.keys(body).length!==1||typeof body.roomId!=="string")return json(400,{code:"CHAT_REQUEST_INVALID"});
   const context=await loadAuthorizedContext({fetcher:fetch,base:Deno.env.get("SUPABASE_URL"),publicKey:Deno.env.get("SUPABASE_ANON_KEY"),bearer:bearer[1],roomId:body.roomId,signal:AbortSignal.timeout(8000)});
   const identity=chooseChatIdentity({roomId:body.roomId,...context});
   const ready=await keyReady(),config=ready?await webConfig():null;
   if(!ready||!config)return json(503,{code:"CHAT_SIGNER_NOT_READY"});
   return json(200,{eligible:true,nickname:identity.nickname,memberCount:identity.members.length,signerReady:true,configReady:true,issuanceEnabled:ISSUANCE_ENABLED});
  }catch{return json(403,{code:"CHAT_ACCESS_DENIED"})}
 }
 // Normal chat issuance remains closed until formal release.
 if(!ISSUANCE_ENABLED||!(await webConfig()))return json(503,{code:"CHAT_NOT_RELEASED"});
 // Defense in depth: only authenticated Supabase session and RLS; no service-role client.
 const auth=req.headers.get("authorization")||"";
 const match=/^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(auth);
 if(!match)return json(401,{code:"CHAT_ACCESS_DENIED"});
 try {
  const raw=await req.text();
  if(raw.length>256)return json(400,{code:"CHAT_REQUEST_INVALID"});
  const body=JSON.parse(raw);
  if(!body||Object.keys(body).length!==1||typeof body.roomId!=="string")return json(400,{code:"CHAT_REQUEST_INVALID"});
  const a=account();
  const result=await issueChatLease({roomId:body.roomId,bearer:match[1],loadContext:({roomId,bearer})=>loadAuthorizedContext({fetcher:fetch,base:Deno.env.get("SUPABASE_URL"),publicKey:Deno.env.get("SUPABASE_ANON_KEY"),bearer,roomId,signal:AbortSignal.timeout(8000)}),uidFor:firebaseChatUid,sign:args=>signFirebaseCustomToken({...args,serviceEmail:a.client_email,privateKeyPem:a.private_key})});
  return json(200,result);
 }catch{return json(403,{code:"CHAT_ACCESS_DENIED"})}
});
