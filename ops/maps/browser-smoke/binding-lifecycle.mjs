// Native Browser Run binding smoke. Neutral URL only. No production writes.
const code='async ({ page }) => { const r=await page.goto("https://example.com/",{waitUntil:"domcontentloaded",timeout:5000}); return {http:r.status(),expectedPage:(await page.title())==="Example Domain"}; }';
export async function smokeBinding(binding,{freeConfirmed=false,reserve,now=Date.now}={}){
 if(!freeConfirmed)return {ok:false,reason:'free-plan-unverified'};
 if(!binding||!['acquire','script','closeSession'].every(k=>typeof binding[k]==='function'))return {ok:false,reason:'binding-unavailable'};
 if(typeof reserve!=='function')return {ok:false,reason:'quota-unverified'};
 const slot=await reserve();
 if(!slot?.allowed)return {ok:false,reason:slot?.reason||'quota-unavailable'};
 const started=now();let sessionId=null,closed=false,body=null,status=null,usage=null,stage='acquire',error=null;
 try{
   const session=await binding.acquire({keepAlive:10000,recording:false});
   sessionId=session?.sessionId;
   if(!sessionId)throw new Error('session-id-missing');
   stage='script';
   const response=await binding.script(code,{sessionId,library:'puppeteer',timeout:7000});
   status=response.status;
   const raw=response.headers.get('x-browser-ms-used');
   usage=raw!==null&&Number.isFinite(Number(raw))?Number(raw):null;
   if(response.ok)body=await response.json();
 }catch(e){error=stage;}
 finally{
   if(sessionId){try{const close=await binding.closeSession(sessionId);closed=close?.status==='closed'||close==='closed';}catch{error='close';}}
 }
 const elapsedMs=now()-started;
 const ok=!error&&status===200&&body?.success===true&&body?.result?.http===200&&body?.result?.expectedPage===true&&closed;
 return {ok,elapsedMs,browserMsBeforeClose:usage,closed,http:status,reason:error||(!closed?'close-unconfirmed':ok?null:'script-failed'),underTenSeconds:ok&&elapsedMs<10000};
}
