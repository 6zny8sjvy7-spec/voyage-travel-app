// Firebase web app config is public; the service account remains server-side.
const project="voyage-chat-3de0a";
const encoder=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const encode=value=>b64(encoder.encode(JSON.stringify(value)));
export function publicFirebaseConfig(value){
 if(value?.projectId!==project||value.authDomain!==project+".firebaseapp.com"||
    typeof value.apiKey!=="string"||!/^AIza[A-Za-z0-9_-]{30,}$/.test(value.apiKey)||
    typeof value.appId!=="string"||!value.appId.includes(":web:"))return null;
 const {projectId,authDomain,apiKey,appId}=value;
 return {projectId,authDomain,apiKey,appId};
}
export async function lookupFirebaseWebConfig(account, fetcher=fetch){
 const der=Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")),c=>c.charCodeAt(0));
 const algorithm={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
 const key=await crypto.subtle.importKey("pkcs8",der,algorithm,false,["sign"]);
 const target="https://oauth2.googleapis.com/token", now=Math.floor(Date.now()/1000);
 const unsigned=encode({alg:"RS256",typ:"JWT"})+"."+encode({iss:account.client_email,scope:"https://www.googleapis.com/auth/firebase.readonly",aud:target,iat:now,exp:now+180});
 const signature=await crypto.subtle.sign(algorithm,key,encoder.encode(unsigned));
 const call=async(url,init={})=>{
  const result=await fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(3000)});
  if(!result.ok)throw Error("CHAT_CONFIG_LOOKUP");
  return result.json();
 };
 const {access_token:token}=await call(target,{method:"POST",body:new URLSearchParams({
  grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64(new Uint8Array(signature))
 })});
 const headers={Authorization:"Bearer "+token};
 const base="https://firebase.googleapis.com/v1beta1/projects/"+project+"/webApps";
 const {apps}=await call(base,{headers});
 if(apps?.length!==1)throw Error("CHAT_CONFIG_APP_SELECTION");
 const config=publicFirebaseConfig(await call(base+"/"+encodeURIComponent(apps[0].appId)+"/config",{headers}));
 if(!config)throw Error("CHAT_CONFIG_INVALID");
 return config;
}
