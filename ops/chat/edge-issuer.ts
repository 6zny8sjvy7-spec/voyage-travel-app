// VOYAGE chat authorization staging. Intentionally cannot issue live Firebase tokens.
// Do not enable until membership mapping, rate limits, Firestore emulator and real token exchange pass.
import { issueChatLease, loadAuthorizedContext, firebaseChatUid, signFirebaseCustomToken } from "./auth-bridge.mjs";
const ISSUANCE_ENABLED = false;
const ORIGIN = "https://6zny8sjvy7-spec.github.io";
const PROJECT = "voyage-chat-3de0a";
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

// Temporary, time-limited commissioning probe. No real trip claims, no tokens in responses.
// The digest is not a credential; plaintext challenge is not committed.
const COMMISSION_DIGEST = "a0cfaedf5e65fb6146cdb58b93001a4e022e2ff53842d3877bf5283942aab17d";
const COMMISSION_END = 1795896671;
const WEB_API_KEY = "AIzaSyAzpsgKRP3IqDuocdtNedKVJuydrXu8GQw";
let exchangeProbe: Promise<{exchangeReady:boolean;claimsReady:boolean;firestoreDenied:boolean;code:string}> | undefined;
async function allowedCommission(value:string) {
 if(!/^[A-Za-z0-9_-]{32}$/.test(value)||Math.floor(Date.now()/1000)>COMMISSION_END)return false;
 const h = new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));
 return Array.from(h,x=>x.toString(16).padStart(2,"0")).join("")===COMMISSION_DIGEST;
}
function runExchangeProbe() {
 return exchangeProbe ??= (async ()=>{
  let exchangeReady=false,claimsReady=false,firestoreDenied=false;
  const fail=(code:string)=>({exchangeReady,claimsReady,firestoreDenied,code});
  try {
   const a=account(),issued=Math.floor(Date.now()/1000),uid="voyage-chat-probe-v1";
   const token=await signFirebaseCustomToken({serviceEmail:a.client_email,privateKeyPem:a.private_key,uid,claims:{chat_probe:true},issued,expires:issued+60});
   const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key="+WEB_API_KEY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,returnSecureToken:true}),redirect:"error",signal:AbortSignal.timeout(10000)});
   if(!r.ok){
    const e=await r.json().catch(()=>({})), raw=String(e?.error?.message??"");
    const known=["INVALID_CUSTOM_TOKEN","CREDENTIAL_MISMATCH","OPERATION_NOT_ALLOWED","PROJECT_NOT_FOUND","API_KEY_INVALID","TOO_MANY_ATTEMPTS_TRY_LATER"];
    return fail(known.find(x=>raw===x||raw.startsWith(x+" :"))??"FIREBASE_EXCHANGE_HTTP_"+r.status);
   }
   const data=await r.json();
   if(typeof data.idToken!=="string"||typeof data.refreshToken!=="string")return fail("FIREBASE_RESPONSE_INVALID");
   exchangeReady=true;
   const segment=data.idToken.split(".")[1];
   const base=segment.replace(/-/g,"+").replace(/_/g,"/");
   const claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(base.padEnd(Math.ceil(base.length/4)*4,"=")),x=>x.charCodeAt(0))));
   claimsReady=claims.sub===uid&&claims.aud===PROJECT&&claims.iss==="https://securetoken.google.com/"+PROJECT&&claims.chat_probe===true&&!claims.chat_room;
   if(!claimsReady)return fail("PROBE_CLAIMS_INVALID");
   const check=await fetch("https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/(default)/documents/rooms/00000000-0000-0000-0000-000000000000/messages/probe",{headers:{Authorization:"Bearer "+data.idToken},redirect:"error",signal:AbortSignal.timeout(10000)});
   firestoreDenied=check.status===403;
   return fail(firestoreDenied?"PROBE_PASS":"FIRESTORE_DENIAL_NOT_CONFIRMED_"+check.status);
  } catch {return fail("PROBE_NETWORK_OR_RUNTIME_ERROR")}
 })();
}

Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
 const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(origin && origin!==ORIGIN)return json(403,{code:"CHAT_ORIGIN_DENIED"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method==="GET"){
  const ready=await keyReady(),challenge=new URL(req.url).searchParams.get("commission");
  if(challenge!==null){
   if(!await allowedCommission(challenge))return json(403,{code:"PROBE_NOT_AUTHORIZED"});
   if(!ready)return json(503,{signerReady:false,issuanceEnabled:false});
   const result=await runExchangeProbe();
   return json(result.code==="PROBE_PASS"?200:503,{signerReady:ready,issuanceEnabled:false,...result});
  }
  return json(ready?200:503,{signerReady:ready,issuanceEnabled:false});
 }
 if(req.method!=="POST")return json(405,{code:"CHAT_METHOD_DENIED"});
 // Explicit closed gate. No credential, body, or chat token processed while staged.
 if(!ISSUANCE_ENABLED)return json(503,{code:"CHAT_NOT_RELEASED"});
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
