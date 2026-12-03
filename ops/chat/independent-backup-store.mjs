// Server-only transport. This client is never loaded by the travel website.
const travelProject = "https://jebxjyxpuxgnmowndhqb.supabase.co";
const bucket = "voyage-chat-archive";
const objectKey = /^vc1\/[a-f0-9]{64}$/;
const temporary = new Set([408, 425, 429, 500, 502, 503, 504]);

export function createIndependentBackupStore({ projectUrl, serverKey, fetcher = fetch, pause = ms => new Promise(r => setTimeout(r, ms)) }) {
 const origin = new URL(projectUrl);
 if(origin.href!==origin.origin+"/"||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin.origin)||origin.origin===travelProject||
    typeof serverKey!=="string"||serverKey.length<30)throw Error("CHAT_BACKUP_DESTINATION");
 const endpoint = origin.origin+"/storage/v1/object/";
 async function send(key, method, body){
  if(!objectKey.test(key))throw Error("CHAT_ARCHIVE_KEY");
  const options={method,redirect:"error",headers:{apikey:serverKey,Authorization:"Bearer "+serverKey,
   ...(method==="POST"?{"Content-Type":"application/json","x-upsert":"false"}:{})},body};
  for(let attempt=0;attempt<3;attempt++){
   let r;
   try{r=await fetcher(endpoint+(method==="GET"?"authenticated/":"")+bucket+"/"+key,{...options,signal:AbortSignal.timeout(6000)})}
   catch(e){if(attempt===2)throw Error("CHAT_BACKUP_NETWORK",{cause:e})}
   if(r&&!temporary.has(r.status))return r;
   if(attempt<2)await pause(300*2**attempt);
  }
  throw Error("CHAT_BACKUP_TEMPORARY");
 }
 return {
  async read(key){
   const result=await send(key,"GET");
   if(result.status===404)return null;
   if(!result.ok){
    const error=await result.json().catch(()=>null);
    if(result.status===400&&(String(error?.statusCode)==="404"||error?.code==="NoSuchKey"||error?.error==="not_found"))return null;
    throw Error("CHAT_BACKUP_READ_"+result.status+"_"+String(error?.code??error?.statusCode??"UNKNOWN").replace(/[^A-Za-z0-9_]/g,""));
   }
   return result.text();
  },
  async create(key,body){
   if(typeof body!=="string")throw Error("CHAT_BACKUP_INVALID_OBJECT");
   const result=await send(key,"POST",body);
   // A concurrent creator may have won. The encrypted archive verifies the existing body on readback.
   if(result.ok||result.status===409)return;
   if(result.status===400){
    const error=await result.json().catch(()=>null);
    if(error?.code==="ResourceAlreadyExists"||error?.error==="Duplicate")return;
   }
   throw Error("CHAT_BACKUP_CREATE");
  }
 };
}
