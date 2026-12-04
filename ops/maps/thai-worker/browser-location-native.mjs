import {parse,isMaps,singlePlace,placeIdentifier,identityKey,explicitSharePoint,shortKind,inputKey} from '../map-url.mjs';
import {lockDestination,publishLockedPosition} from '../destination-pin.mjs';
import {reserveBrowser,quotaSchema} from '../browser-smoke/quota-preview.mjs';
const pending=(reason,retryable=false)=>({status:'pending',reason,retryable,final:!retryable,finalType:'google-maps-place'});
const denied=new Set(['verification','rate-limited','provider-unavailable','network']);
const identity=u=>identityKey(placeIdentifier(u));
export function browserEligible(resolved,env){
 const preview=env.ISOLATED_PREVIEW==='1';
 const enabled=preview?env.BROWSER_LOCATION_QA==='1'&&env.BROWSER_FREE_CONFIRMED==='1':env.BROWSER_LOCATION_QA!=='1'&&env.BROWSER_BOOKMARKS!=='0'&&env.BOOKMARK_URL_POINTS!=='0';
 return enabled&&
   !!env.BROWSER&&!!resolved?.url&&!denied.has(resolved.lookupReason)&&
   (shortKind(resolved.url)==='maps'||isMaps(resolved.url)&&singlePlace(resolved.url)&&!!identity(resolved.url)&&!explicitSharePoint(resolved.url));
}
// Runs only in the provider browser; no credentials, clicks or challenge bypass.
async function inspectPage({page},target){
 const started=Date.now();
 const navigations=[];
 let rejected=false;
 // The browser follows only ordinary, allowlisted top-level Google Maps links.
 // No challenge interaction, credentials, proxy rotation or retry of denied access.
 const allowed=raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(
   (['maps.app.goo.gl','goo.gl'].includes(u.hostname))||
   (['google.com','www.google.com','maps.google.com','www.google.co.th','maps.google.co.th','www.google.co.jp','maps.google.co.jp','www.google.co.kr','maps.google.co.kr','www.google.com.tw','maps.google.com.tw'].includes(u.hostname)&&
     (/^\/(?:maps|sorry)(?:\/|$)/.test(u.pathname)||u.hostname.startsWith('maps.google.')&&u.pathname==='/'))); }catch{return false}};
 const record=url=>{if(url&&url!=='about:blank'&&navigations.at(-1)!==url)navigations.push(url)};
 if(typeof page.setRequestInterception==='function'){
   await page.setRequestInterception(true);
   page.on('request',req=>{if(req.isNavigationRequest()&&req.frame()===page.mainFrame()){
     if(!allowed(req.url())){rejected=true;return req.abort().catch(()=>{});}
     record(req.url());
   }return req.continue().catch(()=>{});});
 }
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())record(frame.url());});
 let response;
 try{response=await page.goto(target,{waitUntil:'domcontentloaded',timeout:5000});}catch(e){if(rejected)return {unsafe:true};throw e;}
 if(rejected)return {unsafe:true};
 if([403,429].includes(response?.status()))return {blocked:true,http:response.status()};
 const chain=response?.request()?.redirectChain()||[];
 for(const request of chain)if(!allowed(request.url()))return {unsafe:true};
 if(!navigations.length){for(const request of chain)record(request.url());record(response?.url());}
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
   if(rejected)return {unsafe:true};
   if(value)return {...value,navigations:[...navigations]};
   await new Promise(r=>setTimeout(r,100));
 }
 return {missing:true};
}
export function isolatedBrowserPoint(original,observed,name='',preview=true){
 const source=parse(original),dest=parse(observed?.url);
 if(observed?.blocked||[403,429].includes(observed?.http))return pending('verification');
 if(observed?.unsafe)return pending('unsafe-redirect');
 if(!source||!dest||!isMaps(dest)||!singlePlace(dest)||!identity(dest)||!explicitSharePoint(dest))return pending('browser-destination-unverified');
 if(shortKind(source)==='maps'){
   const trace=Array.isArray(observed.navigations)?observed.navigations.map(parse):[];
   if(!trace.length||!trace[0]||inputKey(trace[0])!==inputKey(source)||
     trace.some(u=>!u||(!shortKind(u)&&(!isMaps(u)||!singlePlace(u)))||
       isMaps(u)&&identity(u)&&identity(u)!==identity(dest))||
     !trace.some(u=>isMaps(u)&&identity(u)===identity(dest)))return pending('browser-destination-unverified');
 }else if(!isMaps(source)||!singlePlace(source)||!identity(source)||identity(source)!==identity(dest))return pending('browser-destination-unverified');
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
   if(id)try{const end=await b.closeSession(id);closed=end==='closed'||end?.status==='closed';if(!closed&&typeof b.getSession==='function'){const session=await b.getSession(id);closed=session===null||!!session?.endTime;}}catch{}
 }
 if(!id)return result||pending('browser-provider-unavailable',true);
 if(!closed)return pending('browser-close-unconfirmed',true);
 return {...result,browserElapsedMs:Date.now()-start,browserClosed:true};
}
