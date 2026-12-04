import {parse,isMaps,singlePlace,placeIdentifier,identityKey,explicitSharePoint} from '../map-url.mjs';

// Read-only browser feasibility adapter. Browser-derived points are not published
// until deployment, source permissions and actual Cloudflare latency are verified.
export function inspectBrowserDestination(original,observed){
  const src=parse(original),url=parse(observed?.url);
  if(observed?.blocked||observed?.status===403||observed?.status===429)return {status:'pending',reason:'verification',retryable:false};
  if(!src||!url||!isMaps(src)||!isMaps(url)||!singlePlace(src)||!singlePlace(url))return {status:'pending',reason:'browser-destination-unverified',retryable:false};
  const expected=identityKey(placeIdentifier(src)),actual=identityKey(placeIdentifier(url));
  const point=explicitSharePoint(url);
  if(!expected||expected!==actual||!point)return {status:'pending',reason:'browser-destination-unverified',retryable:false};
  // No coordinate is returned or persisted by this diagnostic adapter.
  return {status:'pending',reason:'browser-coordinate-publication-unverified',coordinateConfirmed:true,retryable:false};
}
export function shouldInspectBrowser(resolved,env){
  if(env.BROWSER_LOCATION_QA!=='1'||typeof env.BROWSER_LOCATION_PROBE?.inspect!=='function')return false;
  const url=resolved?.url;
  return !!url&&isMaps(url)&&singlePlace(url)&&!!identityKey(placeIdentifier(url))&&!explicitSharePoint(url)&&
    !['verification','rate-limited','provider-unavailable','network'].includes(resolved.lookupReason);
}
export async function inspectBrowserFallback(resolved,env){
  if(!shouldInspectBrowser(resolved,env))return null;
  try{return inspectBrowserDestination(resolved.url.href,await env.BROWSER_LOCATION_PROBE.inspect(resolved.url.href));}
  catch{return {status:'pending',reason:'browser-provider-unavailable',retryable:true};}
}
