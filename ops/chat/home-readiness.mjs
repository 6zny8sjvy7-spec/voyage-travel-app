// Read-only issuer readiness. Retry transient failures without touching travel state.
const delays=[1000,3000,10000,30000,60000];
export async function waitForChatReadiness({fetcher,url,projectId,isOnline=()=>true,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 let failures=0;
 for(;;){
  if(!isOnline()){await wait(60000);continue}
  try{
   const response=await fetcher(url,{cache:"no-store",signal:AbortSignal.timeout(6000)});
   if(response.ok){
    const settings=await response.json(),config=settings.firebase;
    // A closed release gate or wrong project is terminal; never bypass it.
    if(settings.issuanceEnabled!==true||config?.projectId!==projectId||
       config?.authDomain!==projectId+".firebaseapp.com"||typeof config?.apiKey!=="string"||!config.apiKey||typeof config?.appId!=="string"||!config.appId)return null;
    return config;
   }
   if(response.status!==408&&response.status!==429&&response.status<500)return null;
  }catch{/* Temporary network/response failure; no credentials sent. */}
  await wait(delays[Math.min(failures++,delays.length-1)]);
 }
}
export function readinessWait(win,ms){
 return new Promise(resolve=>{
  let timer;
  const done=()=>{win.clearTimeout(timer);win.removeEventListener("online",done);resolve()};
  win.addEventListener("online",done,{once:true});
  timer=win.setTimeout(done,ms);
 });
}
