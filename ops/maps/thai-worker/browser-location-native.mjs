import {parse,isMaps,singlePlace,placeIdentifier,identityKey,explicitSharePoint} from '../map-url.mjs';
import {lockDestination,publishLockedPosition} from '../destination-pin.mjs';
import {reserveBrowser,quotaSchema} from '../browser-smoke/quota-preview.mjs';
const pending=(reason,retryable=false)=>({status:'pending',reason,retryable,final:!retryable,finalType:'google-maps-place'});
const denied=new Set(['verification','rate-limited','provider-unavailable','network']);
const identity=u=>identityKey(placeIdentifier(u));
export function browserEligible(resolved,env){
 const preview=env.ISOLATED_PREVIEW==='1';
 const enabled=preview?env.BROWSER_LOCATION_QA==='1'&&env.BROWSER_FREE_CONFIRMED==='1':env.BROWSER_LOCATION_QA!=='1'&&env.BROWSER_BOOKMARKS!=='0'&&env.BOOKMARK_URL_POINTS!=='0';
 return enabled&&
   !!env.BROWSER&&!!resolved?.url&&isMaps(resolved.url)&&singlePlace(resolved.url)&&
   !!identity(resolved.url)&&!explicitSharePoint(resolved.url)&&!denied.has(resolved.lookupReason);
}
// Runs only in the provider browser; no credentials, clicks or challenge bypass.
async function inspectPage({page},target){
 const started=Date.now();
 const response=await page.goto(target,{waitUntil:'domcontentloaded',timeout:5000});
 if([403,429].includes(response?.status()))return {blocked:true,http:response.status()};
 while(Date.now()-started<6500){
   const value=await page.evaluate(()=>{
     const p=decodeURIComponent(location.pathname);
     const body=document.body?.innerText||'';
     if(p.startsWith('/sorry')||/unusual traffic|not a robot|verify you are human/i.test(body))return {blocked:true};
     const matches=[...p.matchAll(/!3d(-?[0-9]+(?:[.][0-9]+)?)!4d(-?[0-9]+(?:[.][0-9]+)?)/g)];
     const id=p.match(/!1s([\w:-]+)(?:!|$)/);
     if(p.startsWith('/maps/place/')&&id&&matches.length===1&&matches[0].index>id.index)return {url:location.href};
     return null;
   });
   if(value)return value;
   await new Promise(r=>setTimeout(r,100));
 }
 return {missing:true};
}
export function isolatedBrowserPoint(original,observed,name='',preview=true){
 const source=parse(original),dest=parse(observed?.url);
 if(observed?.blocked||[403,429].includes(observed?.http))return pending('verification');
 if(!source||!dest||!isMaps(source)||!isMaps(dest)||!singlePlace(source)||!singlePlace(dest)||!identity(source)||identity(source)!==identity(dest)||!explicitSharePoint(dest))return pending('browser-destination-unverified');
 const point=lockDestination(dest);
 return publishLockedPosition(point,{allowIsolatedPreview:preview,bookmarkOrigin:preview?null:'browser-resolved-url',name});
}
export async function locateWithBrowser(resolved,env,name=''){
 if(!browserEligible(resolved,env))return null;
 const b=env.BROWSER;
 let limits;
 try{limits=await b.limits();}catch{return pending('browser-provider-unavailable',true)}
 if(!Array.isArray(limits?.activeSessions)||!Number.isInteger(limits?.allowedBrowserAcquisitions))return pending('browser-limit-unverified');
 if(limits.allowedBrowserAcquisitions<1||limits.activeSessions.length>=Math.min(3,limits.maxConcurrentSessions||3))return pending('browser-rate-limit',true);
 const preview=env.ISOLATED_PREVIEW==='1';
 // The user confirmed Workers Free. Provider cap remains authoritative; local reservations are not account billing.
 const usage=preview?Number(env.BROWSER_QA_ACCOUNT_USAGE_MS):null;
 if(preview&&(env.BROWSER_QA_ACCOUNT_USAGE_MS==null||env.BROWSER_QA_ACCOUNT_USAGE_MS===''||!Number.isFinite(usage)||usage<0))return pending('browser-usage-unverified');
 try{
   await env.LOCATIONS.prepare(quotaSchema).bind().run();
   const slot=await reserveBrowser(env.LOCATIONS,{freeConfirmed:true,accountUsageMs:usage,localOnly:!preview,activeSessions:limits.activeSessions.length,allowedAcquisitions:limits.allowedBrowserAcquisitions});
   if(!slot.allowed)return pending('browser-quota-or-wait',true);
   if(!preview&&slot.warning)console.info('voyage-browser-reservation-band',slot.warning);
 }catch{return pending('browser-quota-unavailable')}
 const start=Date.now();let id=null,closed=false,result=null;
 try{
   const session=await b.acquire({keepAlive:10000,recording:false});
   id=session?.sessionId;
   if(!id)throw Error('missing session');
   const code='async (ctx) => ('+inspectPage.toString()+')(ctx,'+JSON.stringify(resolved.url.href)+')';
   const response=await b.script(code,{sessionId:id,library:'puppeteer',timeout:7000});
   if(response.status===429)result=pending('browser-rate-limit',true);
   else if(response.status===403)result=pending('browser-provider-denied');
   else if(!response.ok)result=pending('browser-provider-unavailable',true);
   else {
     const body=await response.json();
     result=body?.success===true?isolatedBrowserPoint(resolved.url.href,body.result,name,preview):pending('browser-destination-unverified');
   }
 }catch(e){const status=Number(e?.status||e?.statusCode)||Number(String(e?.message||'').match(/\b(403|429)\b/)?.[1]);result=status===429||/browser limit reached/i.test(String(e?.message||''))?pending('browser-rate-limit',true):status===403?pending('browser-provider-denied'):pending('browser-provider-unavailable',true)}
 finally{
   if(id)try{const end=await b.closeSession(id);closed=end==='closed'||end?.status==='closed';}catch{}
 }
 if(!id)return result||pending('browser-provider-unavailable',true);
 if(!closed)return pending('browser-close-unconfirmed',true);
 return {...result,browserElapsedMs:Date.now()-start,browserClosed:true};
}
