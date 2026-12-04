const hosts = new Set([
  'google.com','www.google.com','maps.google.com','www.google.co.th','maps.google.co.th',
  'www.google.co.jp','maps.google.co.jp','www.google.co.kr','maps.google.co.kr',
  'www.google.com.tw','maps.google.com.tw'
]);
const redirects = new Set([301,302,303,307,308]);
const pending=(reason,retryable=false)=>({status:'pending',reason,retryable});
export function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
}
export function shortKind(url) {
  if (url.hostname === 'share.google' && /^\/[\w-]{3,128}\/?$/.test(url.pathname)) return 'share';
  if (url.hostname === 'maps.app.goo.gl' && /^\/[\w-]{3,128}\/?$/.test(url.pathname)) return 'maps';
  if (url.hostname === 'goo.gl' && /^\/maps\/[\w-]{3,128}\/?$/.test(url.pathname)) return 'maps';
  return '';
}
export function isMaps(url) {
  return hosts.has(url.hostname) && (/^\/maps(?:\/|$)/.test(url.pathname) || (url.hostname.startsWith('maps.google.') && url.pathname === '/'));
}
function captcha(url) {
  return hosts.has(url.hostname) && /^\/sorry(?:\/|$)/.test(url.pathname);
}
export function inputKey(url) {
  const u = new URL(url);
  for (const key of [...u.searchParams.keys()]) {
    if (/^(g_st|g_ep|skid|entry|hl|lucs|shh|utm_.+)$/i.test(key)) u.searchParams.delete(key);
  }
  u.hash = '';
  return u.href;
}

export async function destination(raw, fetcher, {deferIdentityRedirect=false}={}) {
  let url = parse(raw);
  if (!url) return {result: raw ? {status:'unknown',reason:'invalid-url'} : {status:'missing'}};
  const original = shortKind(url);
  const signal = AbortSignal.timeout(7500);
  const visited = new Set();
  for (let hop = 0; hop <= 4; hop++) {
    if (captcha(url)) return {result:{status:'unknown',reason:'verification'}};
    if (isMaps(url)) {
      // A Maps URL can itself redirect to a more specific canonical place URL.
      // Keep the original verified identity on failure; this is an optional
      // coordinate-resolution attempt, not a new prerequisite for locating.
      if(deferIdentityRedirect)return {url};
      return resolveIdentityRedirect(url,fetcher,signal);
    }
    if (!shortKind(url)) return {result: original === 'share' ? {status:'non-map',reason:'external-share'} : original === 'maps' ? pending('unexpected-redirect') : {status:'non-map',reason:'external-link'}};
    if (hop === 4 || visited.has(url.href)) return {result: original === 'share' ? {status:'unknown',reason:'redirect-limit'} : pending('redirect-limit')};
    visited.add(url.href);
    try {
      const response = await fetcher(url, {redirect:'manual', signal, headers:{Accept:'text/html'}});
      const next = response.headers.get('location');
      await response.body?.cancel();
      if (!redirects.has(response.status) || !next) {
        const temporary = [429,500,502,503,504].includes(response.status) || (response.status>=200&&response.status<300) || (redirects.has(response.status)&&!next);
        return {result:original === 'share' ? {status:'unknown',reason:'share-destination-unconfirmed',retryable:temporary} : pending(response.status===429?'rate-limited':response.status>=500?'provider-unavailable':response.status===403?'verification':'no-redirect',temporary)};
      }
      url = parse(new URL(next,url).href);
      if (!url) return {result: original === 'share' ? {status:'unknown',reason:'unsafe-redirect'} : pending('unsafe-redirect')};
    } catch {
      return {result:original === 'share' ? {status:'unknown',reason:'network',retryable:true} : pending('network',true)};
    }
  }
}

async function resolveIdentityRedirect(original,fetcher,signal) {
  const identity=identityKey(placeIdentifier(original));
  if(!identity || explicitSharePoint(original) || !singlePlace(original))return {url:original};
  let current=original;
  const visited=new Set([current.href]);
  for(let hop=0;hop<3;hop++){
    try{
      const response=await fetcher(current,{redirect:'manual',signal,headers:{Accept:'text/html'}});
      const next=response.headers?.get('location');
      await response.body?.cancel();
      if(response.status===429||response.status>=500)return {url:original,lookupReason:response.status===429?'rate-limited':'provider-unavailable'};
      if(response.status===403)return {url:original,lookupReason:'verification'};
      if(!redirects.has(response.status)||!next)break;
      const candidate=parse(new URL(next,current).href);
      if(candidate&&captcha(candidate))return {url:original,lookupReason:'verification'};
      if(!candidate||!isMaps(candidate)||!singlePlace(candidate)||visited.has(candidate.href))break;
      // Only take a coordinate from an official redirect for the same identity.
      // Different identities and verification pages must never replace the place.
      if(identityKey(placeIdentifier(candidate))!==identity)break;
      if(explicitSharePoint(candidate))return {url:candidate};
      visited.add(candidate.href);
      current=candidate;
    }catch{return {url:original,lookupReason:'network'};}
  }
  return {url:original};
}
export function singlePlace(url){
  return !/\/maps\/(?:dir|embed)(?:\/|$)/.test(url.pathname) &&
    !url.searchParams.has('origin') && !url.searchParams.has('waypoints') &&
    !/^\/maps\/@\/data=.*!11m\d+/i.test(url.pathname);
}

export function placeIdentifier(url) {
  const cid=url.searchParams.get('cid');
  const wrapped=['q','query'].map(k=>/^place_id:([\w-]{8,})$/.exec(url.searchParams.get(k)||'')?.[1]).find(Boolean);
  const fromQuery=['ftid','query_place_id','place_id'].map(k=>url.searchParams.get(k)).find(x=>/^[\w:-]{8,}$/.test(x||''))||
    wrapped||(/^\d{1,20}$/.test(cid||'')?cid:'');
  if(fromQuery)return fromQuery;
  try {
    return decodeURIComponent(url.pathname).match(/!1s([\w:-]{8,})(?:!|$)/)?.[1]||'';
  }catch{return '';}
}

export function identityKey(raw) {
  if (!raw) return '';
  const feature=/^0x[0-9a-f]+:(0x[0-9a-f]+)$/i.exec(raw);
  if(feature)return 'cid:'+BigInt(feature[1]).toString();
  if(/^\d{1,20}$/.test(raw))return 'cid:'+BigInt(raw).toString();
  return 'place:'+raw;
}

// The exact destination is independent of the optional business metadata.
export function explicitSharePoint(url) {
  if (!isMaps(url) || !singlePlace(url)) return null;
  let path;
  try{path=decodeURIComponent(url.pathname);}catch{return null;}
  // Never use @ camera coordinates or ambiguous multi-point URLs.
  const matches=[...path.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  const feature=/!1s[\w:-]{8,}(?:!|$)/.exec(path);
  // Some shared pages include a dropped pin before the actual place record.
  if(matches.length===1&&feature&&matches[0].index<feature.index)return null;
  const q=url.searchParams.get('query')||url.searchParams.get('q')||'';
  const query=q.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  // A coordinate-only place path is an explicit dropped pin, not a camera.
  // Do not infer a destination from a viewport or a named place ID alone.
  const coordinatePath=/^\/maps\/place\/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\/)?$/.exec(path);
  const m=matches.length===1&&/\/maps\/place(?:\/|$)/.test(path)?matches[0]:matches.length===0&&!placeIdentifier(url)?(coordinatePath||query):null;
  if(!m)return null;
  const lat=Number(m[1]),lon=Number(m[2]);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat,lon}:null;
}
