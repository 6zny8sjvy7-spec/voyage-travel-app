import {parse,isMaps,singlePlace,placeIdentifier,identityKey,explicitSharePoint,shortKind,inputKey} from '../map-url.mjs';
import {lockDestination,publishLockedPosition} from '../destination-pin.mjs';
import {reserveBrowser,quotaSchema,settleBrowser,nextUtcDay} from '../browser-smoke/quota-preview.mjs';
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
 const started=Date.now(),navigations=[];
 let rejected=false,mainHttp=null,navigationError=null,googleWaitMs=null;
 const allowed=raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(
   (['maps.app.goo.gl','goo.gl'].includes(u.hostname))||
   (['google.com','www.google.com','maps.google.com','www.google.co.th','maps.google.co.th','www.google.co.jp','maps.google.co.jp','www.google.co.kr','maps.google.co.kr','www.google.com.tw','maps.google.com.tw'].includes(u.hostname)&&
     (/^\/(?:maps|sorry)(?:\/|$)/.test(u.pathname)||u.hostname.startsWith('maps.google.')&&u.pathname==='/'))); }catch{return false}};
 const record=url=>{if(url&&url!=='about:blank'&&navigations.at(-1)!==url)navigations.push(url)};
 const requestHandler=req=>{
   if(req.isNavigationRequest()&&req.frame()===page.mainFrame()){
     if(!allowed(req.url())){rejected=true;return req.abort().catch(()=>{});}
     record(req.url());mainHttp=null;
   }
   return req.continue().catch(()=>{});
 };
 const responseHandler=response=>{
   const req=response.request();
   if(req.isNavigationRequest()&&req.frame()===page.mainFrame()){
     mainHttp=response.status();
     const seconds=Number(response.headers()?.['retry-after']);
     if(mainHttp===429&&Number.isFinite(seconds)&&seconds>0)googleWaitMs=seconds*1000;
   }
 };
 const frameHandler=frame=>{if(frame===page.mainFrame())record(frame.url());};
 try{
   await page.setRequestInterception(true);
   page.on('request',requestHandler);page.on('response',responseHandler);page.on('framenavigated',frameHandler);
   let response;
   // DOMContentLoaded may lag behind a valid main document and explicit URL.
   // Only continue inspecting this same ordinary navigation, not another request.
   try{response=await page.goto(target,{waitUntil:'domcontentloaded',timeout:6000});}
   catch(e){if(rejected)return {unsafe:true};navigationError=/timeout/i.test(String(e?.message||''))?'timeout':'navigation';}
   if(rejected)return {unsafe:true};
   if(response){
     mainHttp=response.status();
     for(const req of response.request().redirectChain())if(!allowed(req.url()))return {unsafe:true};
   }
   while(Date.now()-started<14000){
     if(rejected)return {unsafe:true};
     if(mainHttp===403||mainHttp===429)return {blocked:true,http:mainHttp,...(googleWaitMs?{retryAfterMs:googleWaitMs}:{})};
     if(mainHttp>=400)return {navigationError:'http',http:mainHttp};
     let value;
     try{value=await page.evaluate(()=>{
       const href=location.href;let p;
       try{p=decodeURIComponent(location.pathname)}catch{return {unsafe:true}}
       if(p.startsWith('/sorry'))return {blocked:true};
       if(!document.body)return null;
       const body=document.body.innerText||'';
       if(/unusual traffic|not a robot|verify you are human/i.test(body))return {blocked:true};
       const matches=[...p.matchAll(/!3d(-?[0-9]+(?:[.][0-9]+)?)!4d(-?[0-9]+(?:[.][0-9]+)?)/g)];
       const id=p.match(/!1s([\w:-]+)(?:!|$)/);
       if(p.startsWith('/maps/place/')&&id&&matches.length===1&&matches[0].index>id.index)return {url:href};
       return null;
     });}catch(e){
       if(!/execution context|cannot find context|navigat|detached/i.test(String(e?.message||'')))return {scriptError:'evaluate'};
     }
     if(rejected)return {unsafe:true};
     if(value?.unsafe||value?.blocked)return value;
     if(value?.url&&mainHttp>=200&&mainHttp<300&&allowed(value.url)){
       record(value.url);return {...value,navigations:[...navigations]};
     }
     await new Promise(r=>setTimeout(r,100));
   }
   return navigationError?{navigationError}:{missing:true};
 }catch{return rejected?{unsafe:true}:{scriptError:'setup-or-navigation'}}
 finally{
   // Remove our listeners after the one navigation; never leave interception
   // active across another task. Session closure remains outside the script.
   try{page.off('request',requestHandler);page.off('response',responseHandler);page.off('framenavigated',frameHandler);await page.setRequestInterception(false)}catch{}
 }
}
export function browserScript(target){
 return 'async (ctx) => ('+inspectPage.toString()+')(ctx,'+JSON.stringify(target)+')';
}
export function isolatedBrowserPoint(original,observed,name='',preview=true){
 const source=parse(original),dest=parse(observed?.url);
 if(observed?.http===429)return {...pending('google-rate-limited',true),browserStage:'navigation',browserHttp:429,retryAfterMs:Math.max(20000,Number(observed.retryAfterMs)||60000)};
 if(observed?.blocked||observed?.http===403)return pending('verification');
 if(observed?.scriptError)return {...pending('browser-script-error'),browserStage:observed.scriptError};
 if(observed?.unsafe)return pending('unsafe-redirect');
 if(observed?.navigationError)return {...pending(observed.navigationError==='timeout'?'browser-navigation-timeout':'browser-navigation-error',observed.http!==404&&observed.http!==410),browserStage:'navigation',...(Number.isInteger(observed.http)?{browserHttp:observed.http}:{})};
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
 const diagnostic=(reason,stage,retryable=true,extra={})=>({...pending(reason,retryable),browserStage:stage,...extra});
 try{limits=await b.limits();}catch{return diagnostic('browser-provider-unavailable','limits')}
 if(!Array.isArray(limits?.activeSessions)||!Number.isInteger(limits?.allowedBrowserAcquisitions))return diagnostic('browser-limit-unverified','limits',true,{retryAfterMs:60000});
 if(limits.allowedBrowserAcquisitions<1||limits.activeSessions.length>=Math.min(3,limits.maxConcurrentSessions||3))return diagnostic('browser-rate-limit','limits',true,{retryAfterMs:Math.max(1000,Math.min(60000,Number(limits.timeUntilNextAllowedBrowserAcquisition)||20000))});
 const preview=env.ISOLATED_PREVIEW==='1';
 // The user confirmed Workers Free. Provider cap remains authoritative; local reservations are not account billing.
 const usage=preview?Number(env.BROWSER_QA_ACCOUNT_USAGE_MS):null;
 if(preview&&(env.BROWSER_QA_ACCOUNT_USAGE_MS==null||env.BROWSER_QA_ACCOUNT_USAGE_MS===''||!Number.isFinite(usage)||usage<0))return pending('browser-usage-unverified');
 let slot;
 try{
   await env.LOCATIONS.prepare(quotaSchema).bind().run();
   slot=await reserveBrowser(env.LOCATIONS,{freeConfirmed:true,accountUsageMs:usage,localOnly:!preview,activeSessions:limits.activeSessions.length,allowedAcquisitions:limits.allowedBrowserAcquisitions});
   if(!slot.allowed)return diagnostic(slot.reason==='daily-reservation-cap'?'browser-local-daily-cap':'browser-quota-or-wait','quota',true,{retryAfterMs:slot.retryAfterMs||20000});
   if(!preview&&slot.warning)console.info('voyage-browser-reservation-band',slot.warning);
 }catch{return diagnostic('browser-quota-unavailable','quota',true,{retryAfterMs:60000})}
 const start=Date.now();let id=null,closed=false,result=null,stage='acquire';
 try{
   const session=await b.acquire({keepAlive:10000,recording:false});
   id=session?.sessionId;
   if(!id)throw Error('missing session');
   stage='script';
   const code=browserScript(resolved.url.href);
   const response=await b.script(code,{sessionId:id,library:'puppeteer',timeout:17000});
   if(!response.ok){
     const status=response.status, message=(await response.text().catch(()=>'' )).slice(0,2000);
     let providerCode;try{const parsed=JSON.parse(message);const value=parsed?.errors?.[0]?.code;if(Number.isInteger(value))providerCode=value;}catch{}
     const retryHeader=response.headers?.get('retry-after');
     const retryAfterMs=retryHeader&&Number.isFinite(Number(retryHeader))?Math.max(1000,Number(retryHeader)*1000):20000;
     const daily=status===429&&/time limit exceeded for today|daily browser|browser time limit/i.test(message);
     result=diagnostic(daily?'browser-daily-cap':status===429?'browser-rate-limit':status===401||status===403?'browser-provider-denied':status===408?'browser-script-timeout':status===422||status===400?'browser-script-error':status===404||status===410?'browser-session-expired':'browser-provider-unavailable',stage,![400,401,403,422].includes(status),{browserHttp:status,...(providerCode?{browserProviderCode:providerCode}:{}),...(daily?{retryAfterMs:nextUtcDay(Date.now())}:status===429?{retryAfterMs}:{})});
   }
   else {
     const body=await response.json();
     result=body?.success===true?isolatedBrowserPoint(resolved.url.href,body.result,name,preview):pending('browser-destination-unverified');
   }
 }catch(e){
   const message=String(e?.message||'');
   const status=Number(e?.status||e?.statusCode)||Number(message.match(/\b(401|403|408|422|429|503)\b/)?.[1]);
   const daily=/time limit exceeded for today|daily browser|browser time limit/i.test(message);
   const reason=daily?'browser-daily-cap':status===429||/browser limit reached/i.test(message)?'browser-rate-limit':status===401||status===403?'browser-provider-denied':status===408||/timeout/i.test(message)?'browser-script-timeout':status===422?'browser-script-error':'browser-provider-unavailable';
   result=diagnostic(reason,stage,!['browser-provider-denied','browser-script-error'].includes(reason),{...(Number.isFinite(status)?{browserHttp:status}:{}),...(daily?{retryAfterMs:nextUtcDay(Date.now())}:reason==='browser-rate-limit'?{retryAfterMs:20000}:{})});
 }
 finally{
   if(id)try{const end=await b.closeSession(id);closed=end==='closed'||end?.status==='closed';if(!closed&&typeof b.getSession==='function'){const session=await b.getSession(id);closed=session===null||!!session?.endTime;}}catch{}
 }
 const elapsed=Date.now()-start;
 if(!id){
   // A definitive acquisition refusal created no session; only keep the launch
   // interval, not the full 20s time reservation. Unknown failures stay reserved.
   if(result?.browserStage==='acquire'&&([400,401,403,429].includes(result.browserHttp)||['browser-rate-limit','browser-daily-cap'].includes(result.reason)))try{await settleBrowser(env.LOCATIONS,slot,0)}catch{}
   return result||diagnostic('browser-provider-unavailable','acquire');
 }
 if(closed){try{await settleBrowser(env.LOCATIONS,slot,elapsed)}catch{}}
 // Never erase a verified point because its session closure is uncertain.
 if(!closed&&result?.status!=='located')return {...diagnostic('browser-close-unconfirmed','close',true),browserElapsedMs:elapsed};
 const value={...result,browserElapsedMs:elapsed,browserClosed:closed};
 if(!preview&&value.status!=='located')console.info(JSON.stringify({kind:'voyage-location-stage',stage:value.browserStage||'inspect',reason:value.reason,http:value.browserHttp||null,code:value.browserProviderCode||null,elapsedMs:elapsed,closed}));
 return value;
}
