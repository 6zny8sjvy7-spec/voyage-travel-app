// PREVIEW ONLY. Never deploy this file in place of the production Worker.
// No D1, user data, API tokens, Google Maps requests or external inputs.
const script = 'async ({ page }) => { const response = await page.goto("https://example.com/", {waitUntil:"domcontentloaded",timeout:5000}); return {http:response.status(),expectedPage:(await page.title())==="Example Domain"}; }';
let attempted=false;
export default {
 async fetch(request,env){
   const b=env.BROWSER;
   if(!b||typeof b.limits!=='function')return Response.json({ok:false,reason:'BROWSER binding or limits unavailable'});
   let limits;
   try{limits=await b.limits();}catch(e){return Response.json({ok:false,reason:'limits request failed',error:String(e?.message||'').match(/\b(401|403|429|503)\b/)?.[1]||'unknown'});}
   const current={activeSessions:Array.isArray(limits?.activeSessions)?limits.activeSessions.length:null,maxConcurrentSessions:limits?.maxConcurrentSessions??null,allowedBrowserAcquisitions:limits?.allowedBrowserAcquisitions??null,timeUntilNextAllowedBrowserAcquisition:limits?.timeUntilNextAllowedBrowserAcquisition??null};
   if(request.method!=='POST')return Response.json({bindingPresent:true,limits:current,launched:false,note:'Read-only. Verify Workers Free and usage in dashboard before the single POST.'});
   const data=await request.json().catch(()=>null);
   if(data?.confirmFreePlan!==true||data?.confirmRemainingAtLeast30Seconds!==true)return Response.json({ok:false,reason:'free plan or remaining allowance not confirmed'});
   if(attempted)return Response.json({ok:false,reason:'already attempted in this preview isolate'});
   if(!Number.isInteger(current.activeSessions)||!Number.isInteger(current.maxConcurrentSessions)||current.activeSessions>=current.maxConcurrentSessions||!(current.allowedBrowserAcquisitions>=1)||current.timeUntilNextAllowedBrowserAcquisition!==0)return Response.json({ok:false,reason:'provider limit or unknown quota',limits:current});
   attempted=true;
   const start=Date.now();let sessionId=null,stage='acquire',closed=false,http=null,usage=null,result=null,error=null,launchMs=null,scriptMs=null,closeMs=null;
   try{
     const session=await b.acquire({keepAlive:10000,recording:false});sessionId=session?.sessionId;launchMs=Date.now()-start;
     if(!sessionId)throw new Error('missing session id');
     stage='script';const t=Date.now();
     const response=await b.script(script,{sessionId,library:'puppeteer',timeout:7000});scriptMs=Date.now()-t;http=response.status;
     const used=response.headers.get('x-browser-ms-used');if(used!==null&&Number.isFinite(Number(used)))usage=Number(used);
     if(response.ok){const json=await response.json();result=json?.success===true&&json?.result?.http===200&&json?.result?.expectedPage===true;}
   }catch(e){error={stage,code:String(e?.message||'').match(/\b(401|403|429|503)\b/)?.[1]||'unknown'};}
   finally{
     if(sessionId){const t=Date.now();try{const end=await b.closeSession(sessionId);closed=end==='closed'||end?.status==='closed';if(!closed&&typeof b.getSession==='function'){const session=await b.getSession(sessionId);closed=session===null||!!session?.endTime;}}catch{closed=false;}closeMs=Date.now()-t;}
   }
   const totalMs=Date.now()-start;
   return Response.json({ok:result===true&&closed&&!error,launchMs,scriptMs,closeMs,totalMs,underTenSeconds:result===true&&closed&&!error&&totalMs<10000,browserMsBeforeClose:usage,closed,http,error,limits:current});
 }
};
