// VOYAGE 20261204 browser bookmark candidate; generated from the source tree.
const __rc5_module_0=(()=>{
const hosts = new Set([
  'google.com','www.google.com','maps.google.com','www.google.co.th','maps.google.co.th',
  'www.google.co.jp','maps.google.co.jp','www.google.co.kr','maps.google.co.kr',
  'www.google.com.tw','maps.google.com.tw'
]);
const redirects = new Set([301,302,303,307,308]);
const pending=(reason,retryable=false)=>({status:'pending',reason,retryable});
function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
}
function shortKind(url) {
  if (url.hostname === 'share.google' && /^\/[\w-]{3,128}\/?$/.test(url.pathname)) return 'share';
  if (url.hostname === 'maps.app.goo.gl' && /^\/[\w-]{3,128}\/?$/.test(url.pathname)) return 'maps';
  if (url.hostname === 'goo.gl' && /^\/maps\/[\w-]{3,128}\/?$/.test(url.pathname)) return 'maps';
  return '';
}
function isMaps(url) {
  return hosts.has(url.hostname) && (/^\/maps(?:\/|$)/.test(url.pathname) || (url.hostname.startsWith('maps.google.') && url.pathname === '/'));
}
function captcha(url) {
  return hosts.has(url.hostname) && /^\/sorry(?:\/|$)/.test(url.pathname);
}
function inputKey(url) {
  const u = new URL(url);
  for (const key of [...u.searchParams.keys()]) {
    if (/^(g_st|g_ep|skid|entry|hl|lucs|shh|utm_.+)$/i.test(key)) u.searchParams.delete(key);
  }
  u.hash = '';
  return u.href;
}

async function destination(raw, fetcher, {deferIdentityRedirect=false}={}) {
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
function singlePlace(url){
  return !/\/maps\/(?:dir|embed)(?:\/|$)/.test(url.pathname) &&
    !url.searchParams.has('origin') && !url.searchParams.has('waypoints') &&
    !/^\/maps\/@\/data=.*!11m\d+/i.test(url.pathname);
}

function placeIdentifier(url) {
  const cid=url.searchParams.get('cid');
  const wrapped=['q','query'].map(k=>/^place_id:([\w-]{8,})$/.exec(url.searchParams.get(k)||'')?.[1]).find(Boolean);
  const fromQuery=['ftid','query_place_id','place_id'].map(k=>url.searchParams.get(k)).find(x=>/^[\w:-]{8,}$/.test(x||''))||
    wrapped||(/^\d{1,20}$/.test(cid||'')?cid:'');
  if(fromQuery)return fromQuery;
  try {
    return decodeURIComponent(url.pathname).match(/!1s([\w:-]{8,})(?:!|$)/)?.[1]||'';
  }catch{return '';}
}

function identityKey(raw) {
  if (!raw) return '';
  const feature=/^0x[0-9a-f]+:(0x[0-9a-f]+)$/i.exec(raw);
  if(feature)return 'cid:'+BigInt(feature[1]).toString();
  if(/^\d{1,20}$/.test(raw))return 'cid:'+BigInt(raw).toString();
  return 'place:'+raw;
}

// The exact destination is independent of the optional business metadata.
function explicitSharePoint(url) {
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

return {parse,shortKind,isMaps,inputKey,destination,singlePlace,placeIdentifier,identityKey,explicitSharePoint};
})();
const __rc5_module_1=(()=>{
const {explicitSharePoint, identityKey, placeIdentifier, inputKey, singlePlace}=__rc5_module_0;

// Shared immutable destination lock. Authorization is a publication decision,
// never a reason to substitute a nearby POI or mutate the destination point.
const validPoint=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p?.lon)&&Math.abs(p.lon)<=180;
function lockDestination(url, verifiedAlias=null){
  if(!singlePlace(url))return null;
  const direct=explicitSharePoint(url);
  const point=direct||verifiedAlias;
  if(!validPoint(point))return null;
  return Object.freeze({lat:point.lat,lon:point.lon,id:identityKey(placeIdentifier(url))||inputKey(url),
    destinationIdentity:identityKey(placeIdentifier(url))||undefined,
    coordinateOrigin:direct?'google-share-url':'google-same-identity'});
}
function publishLockedPosition(lock,{allowIsolatedPreview=false,bookmarkOrigin=null,name='',address='',level='coordinate'}={}){
  if(!validPoint(lock))throw new TypeError('Invalid destination point');
  // A private bookmark point is the numeric destination encoded in the selected link.
  // Keep its provenance; do not represent it as licensed open data or a Google API grant.
  if(!allowIsolatedPreview&&lock.coordinateOrigin==='google-share-url'&&['submitted-url','normal-url-redirect','browser-resolved-url'].includes(bookmarkOrigin)){
    return {status:'located',final:true,finalType:'google-maps-place',previewOnly:false,
      place:{...lock,name,address,level,previewOnly:false,source:'收藏網址座標',
        coordinateOrigin:'bookmark-url-point',bookmarkOrigin,positionPrecision:'網址明示目的地（原始數值）',enrichment:'coordinate-only'}};
  }
  // Other Google-derived coordinates are not granted publication by this policy.
  if(!allowIsolatedPreview)return {status:'pending',reason:'google-coordinate-license-unverified',
    coordinateConfirmed:true,retryable:false,final:true,finalType:'google-maps-place'};
  return {status:'located',final:true,finalType:'google-maps-place',previewOnly:true,
    place:{...lock,name,address,level,previewOnly:true,source:'Google Maps 分享網址 · 隔離驗證',enrichment:'coordinate-only'}};
}
// Metadata providers can fail or hang. They never own the coordinate result.
async function enrichDestination({names=[],language='th',search,translate,nativeNames=[],report=(_row)=>{}}){
  const safeReport=r=>{try{report(r);}catch{}};
  let original=[];try{original=await search(names)||[];}catch{}
  safeReport({stage:'destination-original-search',terms:names,matched:original});
  if(original.length===1)return {match:original[0],terms:[]};
  let terms=nativeNames, status=terms.length?'source-native-label':'unavailable';
  if(terms.length){
    let existing=[];try{existing=await search(terms)||[];}catch{}
    if(existing.length===1){
      safeReport({stage:'destination-local-search',language,status,terms,matched:existing});
      return {match:existing[0],terms};
    }
  }
  if(translate&&names.length)try{
    const answer=await translate({names,language});
    if(Array.isArray(answer)){terms=[...new Set([...terms,...answer.filter(x=>typeof x==='string'&&x.trim())])];status='completed';}
  }catch{status='failed';}
  let local=[];try{local=await search(terms)||[];}catch{}
  safeReport({stage:'destination-local-search',language,status,terms,matched:local});
  return {match:local.length===1?local[0]:null,terms};
}

// A verified independent source can publish its own point, never as a Google exact point.
function publishIndependentPosition(place,{allowIsolatedPreview=false}={}){
  if(!validPoint(place)||place.previewOnly&&!allowIsolatedPreview||!place.previewOnly&&!isSavablePlace(place))return null;
  return {status:'located',final:true,finalType:'google-maps-place',previewOnly:place.previewOnly===true,
    place:{...place,previewOnly:place.previewOnly===true,coordinateOrigin:'independent-open-position'}};
}

const acceptedLicenses=new Set(['CC0-1.0','CDLA-Permissive-2.0','Apache-2.0','MIT','ODbL-1.0','TW-OGL-1.0']);
const sources=new Set(['Overture Places','Wikidata','OpenStreetMap','Taiwan Government Open Data']);

function isSavablePlace(place) {
  if(place?.previewOnly)return false;
  if(place?.source==='收藏網址座標')return validPoint(place)&&typeof place.id==='string'&&place.id.length>0&&
    place.coordinateOrigin==='bookmark-url-point'&&['submitted-url','normal-url-redirect','browser-resolved-url'].includes(place.bookmarkOrigin);
  if (place?.source === 'Taiwan Government Open Data' &&
      (!['座標','NLSC lon/lat'].includes(place.positionField) || !place.licenseUrl || !place.sourceUrl ||
       !place.licenses?.some(row=>row?.[1]==='TW-OGL-1.0'))) return false;
  return Number.isFinite(place?.lat) && Math.abs(place.lat)<=90 && Number.isFinite(place.lon) && Math.abs(place.lon)<=180 &&
    sources.has(place.source) && typeof place.id==='string' && place.id.length>0 &&
    Array.isArray(place.licenses) && place.licenses.length>0 &&
    place.licenses.every(row=>typeof row?.[0]==='string' && acceptedLicenses.has(row?.[1]));
}

return {validPoint,lockDestination,publishLockedPosition,enrichDestination,publishIndependentPosition,isSavablePlace};
})();
const __rc5_module_2=(()=>{
// Isolated fallback only. A direct feature wikidata=* tag links an OSM object
// to the *same* entity, not a brand or a name match. Never call this for
// explicit Google coordinates. ODbL provenance stays separate from Google.
const endpoint='https://overpass-api.de/api/interpreter';
const isPoint=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p?.lon)&&Math.abs(p.lon)<=180;
function areaPoint(g){
  if(!Array.isArray(g)||g.length<4||g.length>10000||!g.every(isPoint))return null;
  if(g[0].lat!==g.at(-1).lat||g[0].lon!==g.at(-1).lon)return null;
  // Use an interior scanline of a simple polygon, not a camera/bounds center.
  // Return null for degenerate shapes; relations with holes are not handled.
  const ys=[...new Set(g.map(p=>p.lat))].sort((a,b)=>a-b);
  let best=null;
  for(let i=0;i<ys.length-1;i++){
    const y=(ys[i]+ys[i+1])/2;
    const xs=[];
    for(let j=1;j<g.length;j++){
      const a=g[j-1],b=g[j];
      if((a.lat>y)!==(b.lat>y))xs.push(a.lon+(y-a.lat)*(b.lon-a.lon)/(b.lat-a.lat));
    }
    xs.sort((a,b)=>a-b);
    if(xs.length%2)return null;
    for(let k=0;k<xs.length;k+=2){const width=xs[k+1]-xs[k];if(width>0&&(!best||width>best.width))best={lat:y,lon:(xs[k]+xs[k+1])/2,width};}
    // Bound computation for large polygons: try central scanlines first in a later release.
    if(i>=99)break;
  }
  return best?{lat:best.lat,lon:best.lon}:null;
}
function usable(e,q){
  const t=e?.tags||{};
  return t.wikidata===q&&/^\d+$/.test(String(e.id))&&
    !t.disused&&!t.abandoned&&!t.demolished&&!/google/i.test([t.source,t['source:geometry'],t['source:position']].filter(Boolean).join(' '))&&
    Boolean(t.amenity||t.shop||t.tourism||t.leisure||t.historic||t.building||t.office||t.craft||t.man_made)&&
    (e.type==='node'||e.type==='way');
}
async function lookupOsmLinkedIdentity(q,identity,userAgent,fetcher=fetch){
  if(!/^Q[1-9]\d*$/.test(q)||!userAgent)return {status:'osm-identity-unavailable'};
  try{
    const url=new URL(endpoint);
    url.searchParams.set('data',`[out:json][timeout:10];nwr["wikidata"="${q}"];out geom;`);
    const response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(14000),headers:{'User-Agent':userAgent,Accept:'application/json'}});
    if(!response.ok)return {status:'osm-identity-unavailable',http:response.status};
    const data=await response.json();
    if(data.remark||!Array.isArray(data.elements))return {status:'osm-identity-unavailable'};
    const linked=data.elements.filter(e=>e?.tags?.wikidata===q);
    if(linked.length!==1)return {status:linked.length?'osm-identity-conflict':'osm-identity-not-indexed'};
    const e=linked[0];
    if(!usable(e,q))return {status:'osm-identity-geometry-unverified'};
    const point=e.type==='node'?(isPoint(e)?{lat:e.lat,lon:e.lon}:null):areaPoint(e.geometry);
    if(!point)return {status:'osm-identity-geometry-unverified'};
    const t=e.tags;
    const names=[t.name,t['name:en'],t['name:th'],t['name:ko'],t['name:ja'],t['name:zh']].filter(Boolean);
    const sourceUrl=`https://www.openstreetmap.org/${e.type}/${e.id}`;
    return {status:'verified-independent-osm',names,place:{id:`${e.type}/${e.id}`,name:names[0]||q,...point,
      level:t.shop==='mall'?'mall':e.type==='way'?'building':'place',source:'OpenStreetMap',sourceUrl,
      licenses:[['OpenStreetMap contributors','ODbL-1.0']],coordinateOrigin:'independent-open-position',
      positionPrecision:e.type==='node'?'OSM 標記點':'OSM 建物／範圍內代表點（非 Google 原始座標）',
      destinationIdentity:identity,previewOnly:true,linkedWikidata:q,
      evidenceUrls:[`https://www.wikidata.org/wiki/${q}`,sourceUrl]}};
  }catch{return {status:'osm-identity-unavailable'};}
}

return {lookupOsmLinkedIdentity};
})();
const __rc5_module_3=(()=>{
const {isSavablePlace}=__rc5_module_1;
const {lookupOsmLinkedIdentity}=__rc5_module_2;
// P3749 identifies the linked Google place. P625 supplies an independent,
// CC0 Wikidata position for the same entity, with its own precision.
const countries={TH:'Q869',KR:'Q884',JP:'Q17',TW:'Q865'};
const languages={TH:'th',KR:'ko',JP:'ja',TW:'zh-tw'};
const endpoint='https://query.wikidata.org/sparql';

function createWikidataIdentityLookup(userAgent,fetcher=fetch,store=null,{osmLinkedFallback=false,osmPublish=false}={}){
  const cache=new Map(),active=new Map();
  let queue=Promise.resolve();
  return async (identity,country)=>{
    const id=/^cid:(\d{1,20})$/.exec(identity||'')?.[1];
    const region=countries[country];
    const placeId=/^place:([A-Za-z0-9_-]{8,300})$/.exec(identity||'')?.[1];
    if((!id&&!placeId)||!region)return {status:'unsupported-identifier'};
    const key=country+':'+(id||identity);
    let retained;
    try{retained=await store?.get(key);}catch{}
    if(retained?.place&&isSavablePlace(retained.place)&&(retained.place.source==='Wikidata'||osmPublish&&retained.place.source==='OpenStreetMap')&&retained.place.destinationIdentity===identity)return retained;
    if(!userAgent)return {status:'unsupported-identifier'};
    const saved=cache.get(key);
    if(saved?.until>Date.now())return saved.value;
    if(active.has(key))return active.get(key);
    const task=queue.then(async()=>{
      try{
        // Group by entity and position before limiting: labels and multiple P31
        // values must not create a false position conflict or hide another entity.
        // Exact public identity links only; never infer an ID from a name or nearby point.
        const links=placeId?[
          `https://www.google.com/maps/place/?q=place_id:${placeId}`,
          `https://www.google.com/maps/search/?api=1&query_place_id=${placeId}`,
          `https://maps.google.com/?q=place_id:${placeId}`,
          `https://www.google.com/maps?q=place_id:${placeId}`
        ]:[`https://maps.google.com/?cid=${id}`,`https://www.google.com/maps?cid=${id}`,`https://www.google.com/maps?cid=${id}&hl=en`];
        const exactLinks=`{ VALUES ?link { ${links.map(link=>`<${link}>`).join(" ")} } ?item wdt:P2888 ?link. }`;
        const identityPattern=id?`{ ?item wdt:P3749 "${id}". } UNION ${exactLinks}`:exactLinks;
        const query=`SELECT ?item ?point (SAMPLE(?nativeLabel) AS ?native) (SAMPLE(?englishLabel) AS ?english)
 (COUNT(DISTINCT ?mallKind) AS ?mall) WHERE {
 ${identityPattern}
 FILTER(!EXISTS { ?item wdt:P17 ?anyCountry } || EXISTS { ?item wdt:P17 wd:${region} })
 OPTIONAL { ?item wdt:P625 ?point. }
 OPTIONAL { ?item rdfs:label ?nativeLabel. FILTER(LANG(?nativeLabel)="${languages[country]}") }
 OPTIONAL { ?item rdfs:label ?englishLabel. FILTER(LANG(?englishLabel)="en") }
 OPTIONAL { ?item wdt:P31 ?mallKind. FILTER(?mallKind IN (wd:Q11315,wd:Q1497364)) }
} GROUP BY ?item ?point LIMIT 31`;
        const url=new URL(endpoint);
        url.searchParams.set('query',query);
        const response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(6500),
          headers:{'User-Agent':userAgent,Accept:'application/sparql-results+json'}});
        if(!response.ok)return {status:'provider-unavailable',http:response.status};
        const data=await response.json();
        if(!Array.isArray(data.results?.bindings))return {status:'provider-unavailable'};
        const bindings=data.results.bindings;
        const entities=new Set(bindings.map(x=>x.item?.value));
        const points=new Set(bindings.map(x=>x.point?.value).filter(Boolean));
        const item=entities.size===1?/^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/.exec([...entities][0]||'')?.[1]:null;
        let value={status:!bindings.length?'identity-not-indexed':entities.size!==1||bindings.length>=31?'identity-conflict':!points.size?'identity-no-coordinate':'identity-conflict'};
        const names=[...new Set(bindings.flatMap(row=>[row.native?.value,row.english?.value]).filter(Boolean))];
        if(item&&points.size===1&&bindings.length<31){
          const coordinate=/^Point\((-?[\d.]+) (-?[\d.]+)\)$/.exec([...points][0]);
          if(coordinate){
            const [,x,y]=coordinate;
            const lat=Number(y),lon=Number(x);
            if(Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180){
              const mall=bindings.some(x=>Number(x.mall?.value)>0||/\/(Q11315|Q1497364)$/.test(x.kind?.value||''));
              value={status:'verified-independent',names,place:{id:item,name:names[0]||item,lat,lon,
                level:mall?'mall':'place',source:'Wikidata',sourceUrl:'https://www.wikidata.org/wiki/'+item,
                licenses:[['Wikidata','CC0-1.0']],coordinateOrigin:'independent-open-position',
                positionPrecision:'獨立來源標示位置（非 Google 原始座標）',destinationIdentity:identity}};
            }
          }
        }
        if(!value.place&&item&&bindings.length<31&&osmLinkedFallback){
          const fallback=await lookupOsmLinkedIdentity(item,identity,userAgent,fetcher);
          if(fallback.place)value={...fallback,place:{...fallback.place,previewOnly:!osmPublish},names:[...new Set([...names,...fallback.names])]};
          else value={...value,names,fallbackStatus:fallback.status};
        }
        if(item&&!value.names)value={...value,names};
        if(cache.size>=1000)cache.delete(cache.keys().next().value);
        if(value.place&&!value.place.previewOnly){try{await store?.put(key,value);}catch{}}
        // A reachable provider's definitive miss can be cached. An outage must not mask recovery.
        if(value.fallbackStatus!=='osm-identity-unavailable')
          cache.set(key,{value,until:Date.now()+(value.place?864e5:15*60e3)});
        return value;
      }catch{return {status:'provider-unavailable'};}
    }).finally(()=>active.delete(key));
    active.set(key,task);
    queue=task.then(()=>new Promise(resolve=>setTimeout(resolve,350)));
    return task;
  };
}

return {createWikidataIdentityLookup};
})();
const __rc5_module_4=(()=>{
const {validPoint,isSavablePlace}=__rc5_module_1;
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
function nearbySearch(env,point) {
  let local,open;
  async function indexed(){
    const dy=0.055/110,dx=dy/Math.max(0.1,Math.cos(point.lat*Math.PI/180));
    const result=await env.LOCATIONS.prepare(`SELECT evidence FROM independent_positions
      WHERE json_extract(evidence,'$.place.lat') BETWEEN ? AND ?
      AND json_extract(evidence,'$.place.lon') BETWEEN ? AND ? LIMIT 100`)
      .bind(point.lat-dy,point.lat+dy,point.lon-dx,point.lon+dx).all();
    return result.results.flatMap(row=>{
      try{
        const evidence=JSON.parse(row.evidence),p=evidence.place;
        // Do not substitute an independently indexed different destination.
        if(!isSavablePlace(p)||p.destinationIdentity&&p.destinationIdentity!==point.destinationIdentity)return [];
        return [{...p,names:[p.name,...(evidence.names||[])]}];
      }catch{return [];}
    });
  }
  async function osm(){
    if(env.NEARBY_OSM!=='1'||!env.DATA_USER_AGENT)return [];
    const endpoint=new URL('https://overpass-api.de/api/interpreter');
    endpoint.searchParams.set('data',`[out:json][timeout:5];nwr(around:80,${point.lat},${point.lon})[name];out center;`);
    const response=await fetch(endpoint,{signal:AbortSignal.timeout(6500),redirect:'manual',
      headers:{'User-Agent':env.DATA_USER_AGENT,Accept:'application/json'}});
    if(!response.ok)return [];
    const data=await response.json();
    if(data.remark||!Array.isArray(data.elements))return [];
    return data.elements.flatMap(({type,id,tags={},lat,lon,center})=>{
      const position=type==='node'?{lat,lon}:center;
      if(!['node','way','relation'].includes(type)||!/^\d+$/.test(String(id))||!validPoint(position)||
        tags.disused||tags.abandoned||tags.demolished||/google/i.test([tags.source,tags['source:geometry'],tags['source:position']].filter(Boolean).join(' '))||
        ![tags.amenity,tags.shop,tags.tourism,tags.leisure,tags.historic,tags.office,tags.building].some(Boolean))return [];
      const names=[tags.name,tags['name:th'],tags['name:ko'],tags['name:ja'],tags['name:en'],tags['name:zh'],tags['name:zh-TW'],...String(tags.alt_name||'').split(';')].filter(Boolean);
      return [{id:type+'/'+id,name:names[0],names,lat:position.lat,lon:position.lon,
        address:[tags['addr:housenumber'],tags['addr:street'],tags['addr:subdistrict'],tags['addr:district'],tags['addr:city'],tags['addr:postcode']].filter(Boolean).join(' '),
        level:tags.shop==='mall'?'mall':type==='node'?'place':'building',source:'OpenStreetMap',sourceUrl:'https://www.openstreetmap.org/'+type+'/'+id,
        licenses:[['OpenStreetMap contributors','ODbL-1.0']],coordinateOrigin:'independent-open-position',
        positionPrecision:type==='node'?'內建地圖附近同名地點（非網址原始座標）':'內建地圖附近同名範圍代表點（非網址原始座標）'}];
    });
  }
  return async terms=>{
    if(!terms.length)return [];
    const keys=new Set(terms.map(normalize).filter(Boolean));
    const match=rows=>rows.filter(row=>row.names.some(name=>keys.has(normalize(name))));
    const first=match(await (local||=indexed().catch(()=>[])));
    const linked=first.filter(p=>p.destinationIdentity&&p.destinationIdentity===point.destinationIdentity);
    if(linked.length)return linked;
    if(first.length>1)return first;
    const second=match(await (open||=osm().catch(()=>[])));
    return [...new Map([...first,...second].map(p=>[p.source+':'+p.id,p])).values()];
  };
}

return {nearbySearch};
})();
const __rc5_module_5=(()=>{
const thai=/[\u0e00-\u0e7f]/u;
const chinese=/[\u3400-\u9fff]/u;
const korean=/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u;
const japanese=/[\u3040-\u30ff]/u;
const nativeScripts={th:thai,ko:korean,ja:japanese,'zh-TW':chinese};
function nativeTerm(value,language){return Boolean(nativeScripts[language]?.test(value));}
function termLanguage(value){return thai.test(value)?'th':korean.test(value)?'ko':japanese.test(value)?'ja':chinese.test(value)?'zh-TW':'en';}
const model='@cf/meta/m2m100-1.2b';
const normalize=name=>name.normalize('NFKC').trim();
// One provider failure must not cause multiple discovery stages to retry a denied service.
// Isolate-local cooldown only; never remove durable translation or position records.
const cooldownByDatabase=new WeakMap();
const inflight=new WeakMap();

function thaiTranslator(env,language='th') {
  const provider=env.TRANSLATOR?'service-binding':language==='th'&&env.THAI_TRANSLATION_PROVIDER==='workers-ai'&&env.AI?'workers-ai':'mymemory';
  let cooldown=cooldownByDatabase.get(env.LOCATIONS);
  if(!cooldown){cooldown=new Map();cooldownByDatabase.set(env.LOCATIONS,cooldown);}
  return async ({names})=>{
    const translate=async original=>{
      const name=normalize(original);
      if(nativeTerm(name,language))return original.trim();
      const source=termLanguage(name);
      const source_lang=source==='zh-TW'?'chinese':source==='en'?'english':source;
      const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([provider,provider==='workers-ai'?model:'v1',source_lang,name,...(language==='th'?[]:[language])])));
      const key=Array.from(new Uint8Array(raw),n=>n.toString(16).padStart(2,'0')).join('');
      const cached=await env.LOCATIONS.prepare('SELECT term FROM thai_translation WHERE id=?').bind(key).first();
      if(cached)return cached.term;
      if(provider==='mymemory'&&new TextEncoder().encode(name).length>500)return '';
      if((cooldown.get(provider)||0)>Date.now())throw Error('Translation provider temporarily unavailable');
      // Share work only inside this environment/database, not across users or projects.
      let active=inflight.get(env.LOCATIONS);
      if(!active){active=new Map();inflight.set(env.LOCATIONS,active);}
      if(active.has(key))return active.get(key);
      const task=(async()=>{
        let output;
        if(provider==='workers-ai'){
          const result=await env.AI.run(model,{text:name,source_lang,target_lang:'thai'});
          output=result?.translated_text;
        }else if(provider==='service-binding'){
          const response=await env.TRANSLATOR.fetch('https://translate.voyage.internal/translate',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({names:[name],language}),signal:AbortSignal.timeout(6500)
          });
          if(!response.ok)throw Error('Translator unavailable');
          [output]=await response.json();
        }else{
          // MyMemory GET: public place name only; never send trip data, URL or credentials.
          if(new TextEncoder().encode(name).length>500)return '';
          const url=new URL('https://api.mymemory.translated.net/get');
          url.searchParams.set('q',name);
          url.searchParams.set('langpair',source+'|'+language);
          const response=await fetch(url,{signal:AbortSignal.timeout(6500),redirect:'manual'});
          if(!response.ok){
            if([403,429,503].includes(response.status))cooldown.set(provider,Date.now()+60000);
            throw Error('MyMemory unavailable');
          }
          const result=await response.json();
          if(Number(result?.responseStatus)!==200||result?.quotaFinished===true){
            if(result?.quotaFinished===true||[403,429,503].includes(Number(result?.responseStatus)))cooldown.set(provider,Date.now()+60000);
            throw Error('MyMemory unavailable or quota exhausted');
          }
          output=result?.responseData?.translatedText;
        }
        const term=typeof output==='string'?normalize(output):'';
        if(!nativeTerm(term,language)&&!(language==='ja'&&chinese.test(term)))return '';
        await env.LOCATIONS.prepare('INSERT OR IGNORE INTO thai_translation (id,term) VALUES (?,?)').bind(key,term).run();
        return term;

      })();
      active.set(key,task);
      try{return await task;}finally{active.delete(key);if(!active.size)inflight.delete(env.LOCATIONS);}
    };
    const terms=await Promise.allSettled([...new Set(names.map(normalize).filter(Boolean))].slice(0,3).map(translate));
    if(terms.length&&terms.every(term=>term.status==='rejected'))throw Error('Local translation unavailable');
    return [...new Set(terms.flatMap(term=>term.status==='fulfilled'&&term.value?[term.value]:[]))];
  };
}

return {nativeTerm,termLanguage,thaiTranslator};
})();
const __rc5_module_6=(()=>{
const {inputKey,parse}=__rc5_module_0;

const batch=4;
const resolverRevision="20261204-browser-bookmark4";
const backoff=[60000,300000,1800000,21600000,86400000];
const due = `(result IS NULL OR (json_extract(result,'$.status') IN ('pending','unknown') AND json_extract(result,'$.final')=0))`;
const keyFor=async url=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(url))),n=>n.toString(16).padStart(2,'0')).join('');

function jobURL(raw){
  const url=parse(raw);
  if(!url)return null;
  const host=url.hostname;
  if(host==='share.google'&&/^\/[\w-]+\/?$/.test(url.pathname)||/^maps\.app\.goo\.gl$/.test(host)&&/^\/[\w-]+\/?$/.test(url.pathname)||
    host==='goo.gl'&&/^\/maps\/[\w-]+\/?$/.test(url.pathname)){
    return url.origin+url.pathname;
  }
  // Only destination parameters are durable. Preserve the original URL in the collection.
  if(!/^(?:(?:www|maps)\.)?google\.(?:com|co\.th|co\.jp|co\.kr|com\.tw)$/.test(host)||
    !(/^\/maps(?:\/|$)/.test(url.pathname)||host.startsWith('maps.google.')&&url.pathname==='/'))return null;
  for(const name of [...url.searchParams.keys()]){
    if(!['api','q','query','cid','ftid','place_id','query_place_id','origin','waypoints'].includes(name))url.searchParams.delete(name);
  }
  url.searchParams.sort();
  return inputKey(url);
}

// Preserve every legacy Thai key. New country scopes use a prefix in the existing
// primary key, so scheduled jobs retain their country without schema changes.
const countryOf=id=>/^(KR|JP|TW):/.exec(id)?.[1]||'TH';
async function enqueue(db,url,now=Date.now(),name='',address='',recheck=false,country='TH'){
  const original=await keyFor(url);
  const short=/^https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/.test(url);
  const key=!short&&(name||address)?await keyFor(JSON.stringify([url,name.trim(),address.trim()])):original;
  let id=country==='TH'?key:country+':'+key;
  // Reuse a verified position for the identical URL, irrespective of name edits.
  // Never treat a previous miss as a permanent answer for a new edit context.
  const saved=await db.prepare(`SELECT id FROM location_queue WHERE url=? AND json_extract(result,'$.status')='located' AND CASE WHEN ?='TH' THEN instr(id,':')=0 ELSE substr(id,1,3)=?||':' END LIMIT 1`).bind(url,country,country).first();
  if(saved)return saved.id;
  // Short-link resolution is independent of display name/address. Reuse one
  // existing legacy job without deleting any historical records.
  if(short){const prior=await db.prepare("SELECT id FROM location_queue WHERE url=? AND CASE WHEN ?='TH' THEN instr(id,':')=0 ELSE substr(id,1,3)=?||':' END ORDER BY id LIMIT 1").bind(url,country,country).first();if(prior)id=prior.id;}
  await db.prepare(`INSERT INTO location_queue (id,url,next_at,name) VALUES (?,?,?,?)
    ON CONFLICT(id) DO NOTHING`).bind(id,url,now,name).run();
  await db.prepare(`UPDATE location_queue SET result=NULL,attempts=0,next_at=?,expires_at=0,lease_until=0
    WHERE id=? AND json_extract(result,'$.status') IN ('pending','unknown') AND lease_until<=?
    AND (?=1 OR COALESCE(json_extract(result,'$.resolverRevision'),'')<>?)`).bind(now,id,now,recheck?1:0,resolverRevision).run();
  return id;
}

async function resolveQueued(db,id,locate,now=Date.now(),afterLocated){
  const job=await db.prepare(`UPDATE location_queue SET lease_until=?, attempts=attempts+1
    WHERE id=? AND ${due} AND next_at<=? AND lease_until<=?
    RETURNING url,name,attempts,lease_until`).bind(now+90000,id,now,now).first();
  if(!job){
    const row=await db.prepare('SELECT result,next_at FROM location_queue WHERE id=?').bind(id).first();
    if(row?.result){let value=JSON.parse(row.result);if(value.enrichmentPending&&Number(value.enrichmentUntil)<=now)value={...value,enrichmentPending:false};return value.final===false?{...value,retryAfterMs:Math.max(1000,(row.next_at||now)-now)}:value;}
    return {status:'pending',reason:'background-check',final:false,finalType:'google-maps-place',retryAfterMs:3000};
  }
  let result;
  try{result=await locate(job.url,job.name,countryOf(id));}catch{result={status:'pending',reason:'provider-unavailable',retryable:true};}
  if(result.previewOnly||result.place?.previewOnly){
    await db.prepare('DELETE FROM location_queue WHERE id=? AND lease_until=?').bind(id,job.lease_until).run();
    if(result.status==='located'&&afterLocated)await Promise.resolve().then(()=>afterLocated(result,job.name,id,countryOf(id))).catch(()=>{});
    return result;
  }
  const bounded=['no-redirect','share-destination-unconfirmed'].includes(result.reason);
  const retry=(!bounded||job.attempts<3)&&['pending','unknown'].includes(result.status)&&(result.retryable===true||['destination-coordinate-unverified','no-explicit-destination-coordinate'].includes(result.reason));
  const slotWait=['browser-rate-limit','browser-quota-or-wait','browser-local-daily-cap','browser-daily-cap','google-rate-limited'].includes(result.reason);
  const wait=retry?(slotWait?Math.max(1000,Math.min(86400000,Number(result.retryAfterMs)||20000)):result.retryable===true?backoff[Math.min(job.attempts-1,backoff.length-1)]:86400000):0;
  const value={...result,final:!retry,retryable:retry,resolverRevision,...(retry?{retryAfterMs:wait,finalType:'google-maps-place'}:{})};
  // Keep successful results and failure evidence; retry only transient failures,
  // at most daily after initial backoff. A new resolver revision reopens misses.
  const written=await db.prepare('UPDATE location_queue SET result=?,next_at=?,expires_at=0,lease_until=0 WHERE id=? AND lease_until=?')
    .bind(JSON.stringify(value),retry?now+wait:0,id,job.lease_until).run();
  if(written.meta.changes&&value.status==='located'&&afterLocated)await Promise.resolve().then(()=>afterLocated(value,job.name,id,countryOf(id))).catch(()=>{});
  return value;
}

async function runQueue(db,locate,now=Date.now(),afterLocated){
  // A new revision reopens old misses when an active collection submits them.
  // Do not burn the free browser budget by scanning every historical failure.
  // Current-revision retries remain supported while the app is closed.
  const {results}=await db.prepare(`SELECT id FROM location_queue WHERE ${due}
    AND next_at<=? AND lease_until<=? AND (result IS NULL OR json_extract(result,'$.resolverRevision')=?) ORDER BY next_at LIMIT ?`).bind(now,now,resolverRevision,batch).all();
  for(const job of results)await resolveQueued(db,job.id,locate,now,afterLocated);
}

return {jobURL,enqueue,resolveQueued,runQueue};
})();
const __rc5_module_7=(()=>{
const {parse,isMaps,singlePlace,identityKey,placeIdentifier,explicitSharePoint,inputKey}=__rc5_module_0;
const {validPoint,isSavablePlace}=__rc5_module_1;
const identityOf=u=>identityKey(placeIdentifier(u));
const allowedIdentity=id=>/^(?:cid:\d{1,20}|place:[A-Za-z0-9_-]{8,300})$/.test(id||'');
const publisher='https://www.thailandtravel.or.jp';
const langCode=lang=>lang==='zh-TW'?'zh':lang;
const short=u=>u.hostname==='maps.app.goo.gl'&&/^\/[\w-]+\/?$/.test(u.pathname)||u.hostname==='goo.gl'&&/^\/maps\/[\w-]+\/?$/.test(u.pathname);
const pointKey=p=>JSON.stringify([p.lat,p.lon]);
const normalized=s=>String(s||'').normalize('NFKC').trim();
const slug=s=>/^[a-z0-9][a-z0-9 '&().,-]{3,130}$/i.test(s)?s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-+$/,''):'';
const validSource=u=>u?.origin===publisher||/^https:\/\/(?:en|zh|th|ko|ja)\.wikipedia\.org$/.test(u?.origin||'');
async function retainedIdentity(db,identity,country){
  if(!allowedIdentity(identity))return null;
  try{
    const {results}=await db.prepare("SELECT result FROM location_queue WHERE json_extract(result,'$.status')='located' AND json_extract(result,'$.place.destinationIdentity')=? AND CASE WHEN ?='TH' THEN instr(id,':')=0 ELSE substr(id,1,3)=?||':' END LIMIT 21").bind(identity,country,country).all();
    const rows=results.flatMap(r=>{try{const v=JSON.parse(r.result),p=v.place;if(!v.previewOnly&&p.destinationIdentity===identity&&isSavablePlace(p))return [p];}catch{}return [];});
    if(results.length>20)return {status:'identity-conflict'};
    const exact=rows.filter(p=>p.source==='收藏網址座標');
    const usable=exact.length?exact:rows;
    const points=new Set(usable.map(pointKey));
    if(points.size>1)return {status:'identity-conflict'};
    const p=usable[0];if(!p)return null;
    if(p.source!=='收藏網址座標')return {status:'verified-independent',place:p,names:[]};
    // Reuse only a verified destination point, never another card's name,
    // address, raw bookmark, matchedPlace or private travel metadata.
    return {status:'verified-cache',place:{id:identity,destinationIdentity:identity,lat:p.lat,lon:p.lon,level:p.level==='mall'?'mall':'coordinate'}};
  }catch{return null;}
}
function referencePosition(identity,point,reference,name=''){
  if(!allowedIdentity(identity)||!validPoint(point)||reference.identity!==identity)return null;
  const publicSource=reference.kind==='public-reference';
  if(publicSource&&!validSource(parse(reference.publisherUrl)))return null;
  if(!publicSource&&reference.kind!=='cached-bookmark')return null;
  return {status:'located',final:true,finalType:'google-maps-place',
    recoveredFrom:publicSource?'verified-public-reference-v1':'verified-bookmark-cache-v1',
    reference:{...reference,verifiedAt:new Date().toISOString()},
    place:{id:identity,destinationIdentity:identity,name:normalized(name).slice(0,300),lat:point.lat,lon:point.lon,level:point.level==='mall'?'mall':'coordinate',source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'prior-verified-same-identity',positionPrecision:publicSource?'同地點公開參考網址明示座標':'同地點已驗證收藏座標',enrichment:'coordinate-only'}};
}
async function publicReference({identity,name,country,language,languageOf,translate,fetcher=fetch,userAgent,originalUrl}){
  if(!allowedIdentity(identity)||!userAgent||!normalized(name))return null;
  const headers={'User-Agent':userAgent,Accept:'application/json,text/html;q=0.8'};
  let denied=false,unavailable=false;
  const seen=new Set(),matches=new Map(),english=new Set(),blockedHosts=new Set(),wikiEntities=new Set();
  const original=parse(originalUrl),originalKey=original?inputKey(original):'';
  let mapCalls=0;
  async function get(url,kind,max=350000){
    try{
      const host=new URL(url).hostname;if(blockedHosts.has(host))return null;
      const r=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(4500),headers});
      if([403,429].includes(r.status)){blockedHosts.add(host);if(kind==='map')denied=true;unavailable=true;await r.body?.cancel();return null;}
      if(kind==='map'){const next=r.headers.get('location');await r.body?.cancel();return {status:r.status,next};}
      if(!r.ok){await r.body?.cancel();return null;}
      if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();return null;}
      // Bound streamed bytes, even if Content-Length is missing or compressed.
      const reader=r.body?.getReader();if(!reader)return null;
      let size=0;const chunks=[];
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null;}chunks.push(value);}
      const decoder=new TextDecoder();return chunks.map(c=>decoder.decode(c,{stream:true})).join('')+decoder.decode();
    }catch{unavailable=true;return null;}
  }
  async function examine(raw,source){
    let u=parse(raw);if(!u||!validSource(parse(source)))return;
    const key=inputKey(u);if(seen.has(key)||key===originalKey)return;
    seen.add(key);
    if(short(u)){
      if(denied||mapCalls>=4)return;mapCalls++;
      const r=await get(u,'map');
      if(!r||![301,302,303,307,308].includes(r.status)||!r.next)return;
      try{u=parse(new URL(r.next,u).href);}catch{return;}
      if(u&&/\/sorry(?:\/|$)/.test(u.pathname)){denied=true;return;}
    }
    if(!u||!isMaps(u)||!singlePlace(u)||identityOf(u)!==identity)return;
    const p=explicitSharePoint(u);if(!p)return;
    matches.set(pointKey(p),{point:p,reference:{kind:'public-reference',identity,publisherUrl:source}});
  }
  async function wiki(term,lang){
    if(!['en','zh','th','ko','ja'].includes(lang))return;
    const u=new URL('https://'+lang+'.wikipedia.org/w/api.php');
    for(const [k,v] of Object.entries({action:'query',generator:'search',gsrsearch:term,gsrlimit:'2',prop:'extlinks|langlinks|pageprops',ellimit:'30',lllang:'en',lllimit:'1',ppprop:'wikibase_item',format:'json',formatversion:'2'}))u.searchParams.set(k,v);
    const body=await get(u,'wiki');if(!body)return;
    let pages;try{pages=JSON.parse(body).query?.pages||[];}catch{return;}
    for(const p of pages.slice(0,2)){
      if(lang==='en'&&slug(p.title))english.add(p.title);
      const q=p.pageprops?.wikibase_item;if(/^Q[1-9]\d*$/.test(q||''))wikiEntities.add(q);
      for(const l of p.langlinks||[]){const title=l.title||l['*'];if(l.lang==='en'&&slug(title))english.add(title);}
      const source='https://'+lang+'.wikipedia.org/wiki/'+encodeURIComponent(String(p.title||'').replaceAll(' ','_'));
      for(const l of (p.extlinks||[]).slice(0,30))await examine(l.url||l['*'],source);
    }
  }
  // Cross-language labels come from public entity IDs associated with
  // the search results, not from an untrusted translated coordinate.
  async function crossLanguageLabels(){
    if(!wikiEntities.size)return;
    const u=new URL('https://www.wikidata.org/w/api.php');
    for(const [k,v] of Object.entries({action:'wbgetentities',ids:[...wikiEntities].slice(0,4).join('|'),props:'labels|sitelinks',languages:'en',sitefilter:'enwiki',format:'json'}))u.searchParams.set(k,v);
    const body=await get(u,'wikidata');if(!body)return;
    try{
      for(const e of Object.values(JSON.parse(body).entities||{})){
        for(const title of [e.labels?.en?.value,e.sitelinks?.enwiki?.title])if(slug(title))english.add(title);
      }
    }catch{}
  }
  async function official(){
    if(country!=='TH')return;
    for(const title of [...english].slice(0,4)){
      const path=slug(title);if(!path)continue;
      // English slug is a discovery hint only. A page must actually contain
      // a link whose independently resolved destination identity is identical.
      const url=publisher+'/'+path+'/';
      const html=await get(url,'publisher');
      if(!html)continue;
      const hrefs=[...html.matchAll(/\bhref\s*=\s*["']([^"']{1,4096})["']/gi)].map(m=>m[1].replace(/&amp;/g,'&'));
      for(const href of hrefs){const u=parse(href);if(u&&(isMaps(u)||short(u)))await examine(href,url);}
    }
  }
  const term=normalized(name).slice(0,180),lang=langCode(languageOf(term));
  if(lang==='en'&&slug(term))english.add(term);
  await wiki(term,lang);
  if(!matches.size&&lang!==langCode(language)){
    let terms=[];try{terms=await translate({names:[term]});}catch{unavailable=true;}
    const local=terms.find(t=>normalized(t)&&normalized(t)!==term);
    if(local)await wiki(normalized(local).slice(0,180),langCode(language));
  }
  if(!matches.size&&country==='TH')await crossLanguageLabels();
  if(!matches.size)await official();
  if(matches.size!==1)return {status:matches.size?'identity-conflict':unavailable?'provider-unavailable':'no-public-reference'};
  return {status:'verified-reference',...matches.values().next().value};
}

return {retainedIdentity,referencePosition,publicReference};
})();
const __rc5_module_8=(()=>{
const {isMaps,singlePlace,placeIdentifier,identityKey}=__rc5_module_0;
const {validPoint,isSavablePlace}=__rc5_module_1;
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
const clean=s=>String(s||'').normalize('NFKC').trim();
const postalOf=s=>[...String(s||'').matchAll(/(?:^|[^\d])(\d{5})(?=[^\d]|$)/g)].at(-1)?.[1]||'';
const nameSet=row=>[...new Set([row.name,...(row.names||[])].map(clean).filter(Boolean))];
const literalIn=(text,needle)=>norm(needle).length>=4&&norm(text).includes(norm(needle));
function destinationAddress(url,country){
  if(country!=='TH'||!url||!isMaps(url)||!singlePlace(url))return null;
  const identity=identityKey(placeIdentifier(url));if(!identity)return null;
  let title=url.searchParams.get('q')||url.searchParams.get('query')||'';
  if(!title)try{title=decodeURIComponent(url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1]||'').replaceAll('+',' ');}catch{return null;}
  const postal=postalOf(title);
  if(!postal||!/(?:กรุงเทพ|Bangkok|กรุงเทพมหานคร)/iu.test(title))return null;
  return {identity,title:clean(title),postal,country};
}
function civicParts(text,address){
  const a=clean(address);if(!a)return null;
  const m=a.match(/^(\d+(?:[/-]\d+)*)[\s,]+(.+)$/u);
  if(!m)return null;
  const number=m[1],street=m[2];
  const hasNumber=n=>new RegExp('(?:^|[^0-9/-])'+n+'(?=[^0-9/-]|$)','u').test(text);
  const pair=number.match(/^(\d+)-(\d+)$/);
  return hasNumber(number)||(pair&&hasNumber(pair[1])&&hasNumber(pair[2]))?{number,street}:null;
}
const road=s=>norm(String(s).replace(/(?:ถนน|ถ\.|ซอย|ตรอก|(?:\b(?:road|rd|street|alley|soi)\b))/giu,''));
function civicMatch(text,address,aliases){
  const part=civicParts(text,address);if(!part)return false;
  const street=part.street,key=road(street);
  if(key.length<4)return false;
  const roads=[street];
  for(const group of aliases||[]){if(group.some(x=>road(x)===key))roads.push(...group);}
  return roads.some(x=>{const k=road(x);return k.length>=4&&road(text).includes(k);});
}
// Transliteration-only spelling variants; never use this as a name-only geocoder.
// All three Thai sibilants have the same sound in this context.
const thaiNameKey=s=>norm(s).replace(/[ศษส]/gu,'ส');
function thaiRoads(text){
  return [...String(text).matchAll(/(?:ถนน|ถ\.|ซอย)\s*([\u0e01-\u0e5b]+)(?:\s+(\d+(?:[/-]\d+)*))?(?=\s|,|$)/gu)].map(x=>road(x[1]+(x[2]||'')));
}
function localQueryTerms(target){
  if(!target)return null;
  // The title may contain commas, or no separator between the venue and civic number.
  // Translate only the public destination name and street, not private display labels.
  const title=clean(target.title);
  const m=title.match(/^(.+?)(?:,\s*|\s*)(\d+(?:[/-]\d+)*)\s+(.+?)(?:,|$)/u);
  let name,street;
  if(m&&/\p{L}/u.test(m[1])){
    name=m[1].trim().replace(/^\d+(?:[/-]\d+)*\s+/u,'').replace(/,\s*$/u,'');
    street=m[3].trim();
  }else{
    const parts=title.split(',').map(clean);
    name=parts[0]?.replace(/^\d+(?:[/-]\d+)*\s+/u,'').replace(/\s+@.+$/u,'').trim();
    street=parts.slice(1).map(p=>p.replace(/^\d+(?:[/-]\d+)*\s+/u,'').trim()).find(p=>/^[a-z][a-z0-9 .'-]{2,70}\s+(?:rd\.?|road|street|alley|soi)$/i.test(p));
  }
  if(street&&/^(?:ซอย|ถนน|ถ\.)/u.test(street)){
    street=street.split(/\s+(?:แขวง|เขต|จังหวัด|กรุงเทพ)/u)[0].trim();
  }
  if(!street||!name)return null;
  name=name.replace(/\s+@.+$/u,'').trim();
  if(!/^[a-z][a-z0-9 .'-]{2,70}\s+(?:rd\.?|road|street|alley|soi)$/i.test(street)&&!/^(?:ซอย|ถนน|ถ\.)\s*[\u0e00-\u0e7f]/u.test(street))return null;
  return {name,street:street.replace(/\brd\.?$/i,'Road')};
}
function matchLocalAddressIndex(target,rows,localName,localRoad){
  if(!target||!Array.isArray(rows)||!/[\u0e00-\u0e7f]/u.test(localName||'')||! /^(?:ถนน|ถ\.|ซอย)/u.test(localRoad||''))return {status:'no-address-match'};
  const key=thaiNameKey(localName),street=road(localRoad);
  if(key.length<5||street.length<4)return {status:'no-address-match'};
  const found=rows.filter(row=>row&&row.country===target.country&&row.postal===target.postal&&!row.closed&&row.level==='place'&&validPoint(row)&&isSavablePlace(row)&&
    civicParts(target.title,row.address)&&thaiRoads(row.address).includes(street)&&nameSet(row).some(n=>/[\u0e00-\u0e7f]/u.test(n)&&thaiNameKey(n)===key));
  const unique=new Map(found.map(row=>[row.id,row]));
  if(unique.size!==1)return {status:unique.size?'identity-conflict':'no-address-match'};
  const {names,postal,closed,country,confidence,...row}=[...unique.values()][0];
  return {status:'verified-independent-address',place:{...row,destinationIdentity:target.identity,matchEvidence:'local-name-civic-postal',positionPrecision:'獨立開放資料當地名稱、門牌、街道與郵遞區號吻合（非 Google 原始座標）'}};
}
function mallNameIn(title,name){
  const n=clean(name);if(norm(n).length<5)return false;
  if(/^[\x20-\x7e]+$/.test(n)){
    const esc=n.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
    return new RegExp('(?:^|[^a-z0-9])'+esc+'(?=[^a-z0-9]|$)','i').test(title);
  }
  return literalIn(title,n);
}
function candidate(row,target,name,aliases){
  if(!row||row.country!==target.country||row.postal!==target.postal||!validPoint(row)||!isSavablePlace(row)||row.closed)return null;
  const names=nameSet(row),submitted=norm(name);
  const sameName=names.some(n=>norm(n).length>=4&&(norm(n)===submitted||literalIn(target.title,n)));
  if(sameName&&civicMatch(target.title,row.address,aliases)){
    return {...row,destinationIdentity:target.identity,positionPrecision:'獨立開放資料店名及門牌街道郵遞區號比對（非 Google 原始座標）',matchEvidence:'name-civic-postal'};
  }
  if(row.level==='mall'&&names.some(n=>mallNameIn(target.title,n))&&row.confidence>=0.7){
    // A specific mall explicitly written in the original destination with the
    // same postal code can represent the venue, never a store-level point.
    return {...row,destinationIdentity:target.identity,venueName:row.name,positionPrecision:'原網址明示商場＋郵遞區號的開放資料商場位置（非店家精確座標）',matchEvidence:'named-mall-postal'};
  }
  return null;
}
// A shopping centre explicitly identified as part of the named complex
// is valid at complex precision, not at the individual tenant's precision.
function nestedRetailVenue(row,target){
  if(row?.level!=='mall'||!Number.isFinite(row.confidence)||row.confidence<0.7||row.closed||!validPoint(row)||!isSavablePlace(row)||row.country!==target.country||row.postal!==target.postal)return null;
  if(nameSet(row).some(n=>/\b(?:construction|closed|demolished|proposed)\b|กำลังก่อสร้าง/iu.test(n)))return null;
  const names=explicitVenueNames(target).map(norm);
  const parent=nameSet(row).map(n=>n.match(/\s+(?:at|inside|within)\s+(.+)$/iu)?.[1]).find(n=>n&&names.includes(norm(n)));
  if(!parent)return null;
  // Do not substitute a distinct civic address for a tenant with an explicit house number.
  const civic=explicitCivic(target);
  if(civic&&row.address&&/^\d/u.test(row.address)&&!civicParts(target.title,row.address))return null;
  const {names:aliases,postal,country,closed,confidence,...place}=row;
  return {...place,level:'mall',destinationIdentity:target.identity,venueName:parent,matchEvidence:'named-retail-subvenue',positionPrecision:'獨立開放資料同一商場園區位置（非店家精確座標）'};
}
function matchNestedRetailVenue(target,rows){
  const matches=rows.map(r=>nestedRetailVenue(r,target)).filter(Boolean);
  const unique=new Map(matches.map(r=>[r.id,r]));
  if(unique.size!==1)return {status:unique.size?'identity-conflict':'no-address-match'};
  return {status:'verified-independent-address',place:[...unique.values()][0]};
}
function matchAddressIndex(target,name,rows,aliases=[]){
  if(!target||!Array.isArray(rows))return null;
  const matches=rows.map(row=>candidate(row,target,name,aliases)).filter(Boolean);
  const exact=matches.filter(x=>x.matchEvidence==='name-civic-postal'&&x.level!=='mall');
  const pool=exact.length?exact:matches;
  const unique=new Map(pool.map(p=>[p.id,p]));
  if(unique.size!==1)return {status:unique.size?'identity-conflict':'no-address-match'};
  const row=[...unique.values()][0];
  // Don't expose stored name variants or the address index internals.
  const {names,postal,closed,country,confidence,...place}=row;
  return {status:'verified-independent-address',place};
}
// Small immutable index shards. Compound addresses share the first numeric
// group; named malls have their own shard. The public query is never a filename.
function civicShardPaths(target){
  if(!target||target.country!=='TH'||!/^\d{5}$/.test(target.postal))return [];
  const numbers=[...String(target.title).matchAll(/(?:^|[^\d])(\d{1,7})(?=[^\d]|$)/g)]
    .map(m=>m[1]).filter(n=>n!==target.postal).map(n=>Number(n)%32);
  const keys=[...new Set(numbers)].slice(0,6);
  return [...keys.map(n=>'/TH/'+target.postal+'/n'+String(n).padStart(2,'0')+'.json'),'/TH/'+target.postal+'/mall.json'];
}
async function readAddressRows(env,target){
  const paths=env.OPEN_INDEX_LAYOUT==='civic-v1'?civicShardPaths(target):['/TH/'+target.postal+'.json'];
  const chunks=await Promise.all(paths.map(async path=>{
    const r=await env.OPEN_PLACE_INDEX.fetch('https://open-place-index.voyage.internal'+path,{redirect:'manual',signal:AbortSignal.timeout(5000)});
    if(r.status===404&&env.OPEN_INDEX_LAYOUT==='civic-v1')return [];
    if(!r.ok)throw Error('open index unavailable');
    if(Number(r.headers.get('content-length'))>16000000)throw Error('open index size');
    const rows=await r.json();
    if(!Array.isArray(rows)||rows.length>50000)throw Error('open index format');
    return rows;
  }));
  return [...new Map(chunks.flat().map(row=>[row.id+':'+row.postal+':'+row.address,row])).values()];
}
// When the shared destination already uses Thai but the independent record
// uses English, translate the public record's street, not the private card.
async function reverseStreetMatch(target,name,rows,translate){
  const terms=localQueryTerms(target);
  if(!terms||!/^(?:ซอย|ถนน|ถ\.)/u.test(terms.street)||typeof translate!=='function')return null;
  const submitted=norm(name);
  const matches=rows.filter(r=>r&&r.country===target.country&&r.postal===target.postal&&r.level==='place'&&!r.closed&&validPoint(r)&&isSavablePlace(r)&&
    nameSet(r).some(n=>norm(n).length>=5&&(norm(n)===submitted||literalIn(terms.name,n)))&&civicParts(target.title,r.address));
  const distinct=[...new Map(matches.map(x=>[x.id,x])).values()];
  if(distinct.length!==1)return {status:distinct.length?'identity-conflict':'no-address-match'};
  const row=distinct[0],parts=civicParts(target.title,row.address);
  if(!parts||!/^[a-z][a-z0-9 .'-]{2,70}\s+(?:rd\.?|road|street|alley|soi)$/i.test(parts.street))return null;
  const [translated]=await translate({names:[parts.street.replace(/\brd\.?$/i,'Road')]});
  const expected=thaiRoads(terms.street),actual=thaiRoads(translated);
  if(expected.length!==1||actual.length!==1||expected[0]!==actual[0])return null;
  const {names,postal,closed,country,confidence,...place}=row;
  return {status:'verified-independent-address',place:{...place,destinationIdentity:target.identity,matchEvidence:'reverse-street-civic-postal',positionPrecision:'獨立開放資料店名、反向翻譯街道、門牌與郵遞區號吻合（非 Google 原始座標）'}};
}
// A separate open venue layer may contain polygon-derived mall points even
// when a POI catalogue classifies the complex as a museum or construction.
function explicitVenueNames(target){
  if(!target)return [];
  const title=clean(target.title);
  const names=[...title.matchAll(/(?:\s+[-–—]\s+|\s+@\s*|\s+(?:at|inside)\s+)([^,]{3,100})/giu)].map(m=>clean(m[1]));
  // Only venue labels explicitly separated from the store, never fuzzy
  // substrings of an arbitrary business name.
  return [...new Set(names.filter(n=>norm(n).length>=5&&norm(n).length<=100))].slice(0,3);
}
// A mall with a matching exact civic address can be accepted without
// knowing the tenant's name. A neighboring mall or a street center cannot.
function matchVenueLayer(target,rows){
  if(!target||!Array.isArray(rows))return {status:'no-address-match'};
  const names=explicitVenueNames(target).map(norm),civic=explicitCivic(target);
  const eligible=rows.filter(r=>r&&r.country===target.country&&r.level==='mall'&&r.source==='OpenStreetMap'&&r.venueEvidence==='osm-retail-area'&&!r.closed&&validPoint(r)&&isSavablePlace(r)&&r.postal===target.postal);
  const byName=eligible.filter(r=>nameSet(r).some(n=>names.includes(norm(n)))&&(!civic||!r.address||!/^\d/u.test(r.address)||civicParts(target.title,r.address)));
  const byAddress=civic?eligible.filter(r=>{
    const m=clean(r.address).match(/^(\d+(?:[/-]\d+)*)\s+(.+)$/u);
    return m&&m[1]===civic.number&&road(m[2])===road(civic.street);
  }):[];
  // Explicit mall name wins only if its own address does not contradict the
  // named destination. Never substitute an address match for a different
  // explicitly named mall.
  const matches=names.length?byName:byAddress;
  const distinct=new Map(matches.map(r=>[r.id,r]));
  if(distinct.size!==1)return {status:distinct.size?'identity-conflict':'no-address-match'};
  const {names:aliases,postal,country,closed,confidence,...place}=[...distinct.values()][0];
  return {status:'verified-independent-address',place:{...place,destinationIdentity:target.identity,venueName:place.name,matchEvidence:names.length?'explicit-named-open-retail-area':'exact-address-open-retail-area',positionPrecision:names.length?'原網址明示商場＋郵遞區號的獨立開放商場位置（非店家精確座標）':'原網址完整門牌街道＋郵遞區號吻合的獨立商場位置（非店家精確座標）'}};
}
async function lookupVenueLayer(env,target){
  if(env.OPEN_INDEX_VENUES!=='1'||!target||(!explicitVenueNames(target).length&&!explicitCivic(target)))return null;
  const r=await env.OPEN_PLACE_INDEX.fetch('https://open-place-index.voyage.internal/TH/'+target.postal+'/venues.json',{redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(r.status===404)return null;
  if(!r.ok||Number(r.headers.get('content-length'))>2000000)throw Error('venue index unavailable');
  const rows=await r.json();
  if(!Array.isArray(rows)||rows.length>5000)throw Error('venue index format');
  return matchVenueLayer(target,rows);
}
// Exact independently mapped building address is not a name-only POI guess.
// Keep the original destination identity and label the precision as premises.
function explicitCivic(target){
  const terms=localQueryTerms(target);
  if(!terms)return null;
  const m=clean(target.title).match(/^(.+?)(?:,\s*|\s*)(\d+(?:[/-]\d+)*)\s+(.+?)(?:,|$)/u);
  if(!m||/^\d/u.test(m[1].trim()))return null;
  return {number:m[2],street:terms.street};
}
async function matchPremiseLayer(target,rows,translate){
  const civic=explicitCivic(target);
  if(!civic||!Array.isArray(rows))return null;
  const pool=rows.filter(r=>r&&r.country===target.country&&r.postal===target.postal&&r.source==='OpenStreetMap'&&r.level==='building'&&r.premiseEvidence==='osm-exact-building-address'&&validPoint(r)&&isSavablePlace(r)&&r.houseNumber===civic.number&&typeof r.streetName==='string');
  const match=pool.filter(r=>road(r.streetName)===road(civic.street));
  // If the same exact house number occurs on multiple streets, never choose
  // one on the basis of transliterated name or distance.
  let candidates=match;
  if(!candidates.length&&typeof translate==='function'&&pool.length<=8){
    const local=async s=>/[\u0e00-\u0e7f]/u.test(s)?s:(await translate({names:[s]}))[0];
    const requested=await local(civic.street);
    if(requested){
      candidates=[];
      for(const r of pool){const found=await local(r.streetName);if(found&&road(found)===road(requested))candidates.push(r)}
    }
  }
  const unique=new Map(candidates.map(r=>[r.id,r]));
  if(unique.size!==1)return {status:unique.size?'identity-conflict':'no-address-match'};
  const {names,postal,country,houseNumber,streetName,...place}=[...unique.values()][0];
  return {status:'verified-independent-address',place:{...place,destinationIdentity:target.identity,matchEvidence:'exact-open-building-address',positionPrecision:'原網址明示地址的獨立建物位置（非店家精確座標）'}};
}
async function lookupPremiseLayer(env,target,translate){
  if(env.OPEN_INDEX_PREMISES!=='1')return null;
  const civic=explicitCivic(target);
  if(!civic)return null;
  const key=String(Number(civic.number.match(/^\d+/)[0])%32).padStart(2,'0');
  const r=await env.OPEN_PLACE_INDEX.fetch('https://open-place-index.voyage.internal/TH/'+target.postal+'/a'+key+'.json',{redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(r.status===404)return null;
  if(!r.ok||Number(r.headers.get('content-length'))>2000000)throw Error('premise index unavailable');
  const rows=await r.json();
  if(!Array.isArray(rows)||rows.length>5000)throw Error('premise index format');
  return matchPremiseLayer(target,rows,translate);
}
async function lookupOSMBusinesses(env,target){
  if(env.OPEN_INDEX_OSM_POIS!=='1')return [];
  const paths=civicShardPaths(target).filter(p=>/\/n\d{2}\.json$/.test(p)).map(p=>p.replace(/\/n(\d{2})\.json$/,'/o$1.json'));
  const parts=await Promise.all(paths.map(async path=>{
    const r=await env.OPEN_PLACE_INDEX.fetch('https://open-place-index.voyage.internal'+path,{redirect:'manual',signal:AbortSignal.timeout(5000)});
    if(r.status===404)return [];
    if(!r.ok||Number(r.headers.get('content-length'))>2000000)throw Error('OSM business index unavailable');
    const rows=await r.json();
    if(!Array.isArray(rows)||rows.length>5000)throw Error('OSM business index format');
    return rows.filter(p=>p.source==='OpenStreetMap'&&p.level==='place'&&p.poiEvidence==='osm-named-business-address');
  }));
  return [...new Map(parts.flat().map(r=>[r.id+':'+r.address,r])).values()];
}
// Offline RTGS aliases are derived from the public regional index, not
// from particular bookmark examples or a remote translation provider.
function matchOfflineStreetAliases(target,name,rows,aliases){
  if(!target||!Array.isArray(rows)||!aliases||typeof aliases!=='object')return {status:'no-address-match'};
  const terms=localQueryTerms(target);if(!terms)return {status:'no-address-match'};
  const requested=road(terms.street);
  const forms=k=>{
    const result=new Set([k,...(Array.isArray(aliases[k])?aliases[k].filter(x=>typeof x==='string'):[])]);
    const numbered=k.match(/^(.+?)(\d+)$/u);
    if(numbered&&numbered[1].length>=4&&Array.isArray(aliases[numbered[1]])){
      for(const root of aliases[numbered[1]])if(typeof root==='string'&&!/\d$/u.test(root))result.add(root+numbered[2]);
    }
    return result;
  };
  const wanted=forms(requested),submitted=norm(name);
  const found=rows.filter(r=>{
    if(!r||r.level!=='place'||r.closed||r.country!==target.country||r.postal!==target.postal||!validPoint(r)||!isSavablePlace(r))return false;
    if(!nameSet(r).some(n=>norm(n).length>=5&&(norm(n)===submitted||literalIn(terms.name,n))))return false;
    const civic=civicParts(target.title,r.address);if(!civic)return false;
    const local=road(civic.street);
    // The complete road name, including alley number, must match an
    // unambiguous offline form. No substring or nearest-address guess.
    return local.length>=4&&[...forms(local)].some(k=>wanted.has(k));
  });
  const unique=new Map(found.map(r=>[r.id,r]));
  if(unique.size!==1)return {status:unique.size?'identity-conflict':'no-address-match'};
  const {names,postal,country,closed,confidence,...place}=[...unique.values()][0];
  return {status:'verified-independent-address',place:{...place,destinationIdentity:target.identity,matchEvidence:'offline-street-alias-civic-postal',positionPrecision:'獨立開放資料同名店家及離線雙語街道門牌郵區吻合（非 Google 原始座標）'}};
}
async function lookupOfflineAliases(env,target,name,rows,osm){
  if(env.OPEN_INDEX_ALIASES!=='1'||!localQueryTerms(target))return null;
  const r=await env.OPEN_PLACE_INDEX.fetch('https://open-place-index.voyage.internal/TH/'+target.postal+'/street-aliases.json',{redirect:'manual',signal:AbortSignal.timeout(3000)});
  if(!r.ok||Number(r.headers.get('content-length'))>250000)return null;
  const aliases=await r.json();
  if(!aliases||Array.isArray(aliases)||Object.keys(aliases).length>4000)return null;
  for(const candidates of [rows,osm]){
    const match=matchOfflineStreetAliases(target,name,candidates,aliases);
    if(match.status!=='no-address-match')return match;
  }
  return null;
}
async function lookupAddressIndex(env,target,name,translate){
  if(!target||!env.OPEN_PLACE_INDEX)return null;
  try{
    const rows=await readAddressRows(env,target);
    const direct=matchAddressIndex(target,name,rows);
    if(direct?.status!=='no-address-match')return direct;
    const osm=await lookupOSMBusinesses(env,target);
    const osmDirect=matchAddressIndex(target,name,osm);
    if(osmDirect?.status!=='no-address-match')return osmDirect;
    const offline=await lookupOfflineAliases(env,target,name,rows,osm).catch(()=>null);
    if(offline?.status==='verified-independent-address'||offline?.status==='identity-conflict')return offline;
    // Independent sources are matched separately. Duplicate records from
    // different catalogues cannot manufacture an ambiguity or choose a point.
    if(typeof translate==='function'){
      for(const candidates of [rows,osm]){
        if(!candidates.length)continue;
        const reverse=await reverseStreetMatch(target,name,candidates,translate).catch(()=>null);
        if(reverse?.status==='verified-independent-address'||reverse?.status==='identity-conflict')return reverse;
      }
      const terms=localQueryTerms(target);
      if(terms){
        const result=await Promise.allSettled([translate({names:[terms.name]}),translate({names:[terms.street]})]);
        if(result.every(x=>x.status==='fulfilled')){
          const [[localName],[localRoad]]=result.map(x=>x.value);
          for(const candidates of [rows,osm]){
            const local=matchLocalAddressIndex(target,candidates,localName,localRoad);
            if(local.status!=='no-address-match')return local;
          }
        }
      }
    }
    const venue=await lookupVenueLayer(env,target);
    if(venue?.status==='verified-independent-address'||venue?.status==='identity-conflict')return venue;
    const nested=matchNestedRetailVenue(target,rows);
    if(nested.status!=='no-address-match')return nested;
    return (await lookupPremiseLayer(env,target,translate))||direct;
  }catch{return {status:'provider-unavailable'};}
}

return {destinationAddress,localQueryTerms,matchLocalAddressIndex,matchNestedRetailVenue,matchAddressIndex,civicShardPaths,explicitVenueNames,matchVenueLayer,matchPremiseLayer,matchOfflineStreetAliases,lookupAddressIndex};
})();
const __rc5_module_9=(()=>{
// Shared local reservation ledger; does not modify trip or collection records.
// Conservative reservation, not an account-wide provider billing measurement.
const DAY=86400000, CAP=600000, RESERVE=20000, GAP=20000;
const nextUtcDay=now=>DAY*(Math.floor(now/DAY)+1)-now;
const quotaSchema='CREATE TABLE IF NOT EXISTS browser_qa_budget (day INTEGER PRIMARY KEY, reserved INTEGER NOT NULL, last_start INTEGER NOT NULL)';
function warningBand(ms){return [95,85,70,50].find(p=>ms>=CAP*p/100)||0}
async function reserveBrowser(db,{now=Date.now(),freeConfirmed=false,accountUsageMs=null,localOnly=false,activeSessions=0,allowedAcquisitions=0}={}){
 if(!freeConfirmed||(!localOnly&&(!Number.isFinite(accountUsageMs)||accountUsageMs<0)))return {allowed:false,reason:'account-usage-unverified'};
 // Local-only reservation is not an account balance; the provider enforces the free-plan cap.
 if(localOnly&&accountUsageMs==null)accountUsageMs=0;
 if(!Number.isFinite(accountUsageMs)||accountUsageMs<0)return {allowed:false,reason:'account-usage-unverified'};
 if(!Number.isSafeInteger(now)||!Number.isInteger(activeSessions)||activeSessions<0||!Number.isInteger(allowedAcquisitions))return {allowed:false,reason:'provider-limits-unverified'};
 if(activeSessions>=3||allowedAcquisitions<1)return {allowed:false,reason:'provider-limit'};
 const day=Math.floor(now/DAY);
 // Max of provider snapshot and local reservations; do not double count their overlap.
 // Keep a reserve on failure as provider may still be closing a session.
 const row=await db.prepare(`INSERT INTO browser_qa_budget(day,reserved,last_start)
 SELECT ?,?+?,? WHERE ?+?<=?
 ON CONFLICT(day) DO UPDATE SET reserved=max(reserved,?)+?,last_start=?
 WHERE last_start<=? AND max(reserved,?)+?<=?
 RETURNING reserved`).bind(day,accountUsageMs,RESERVE,now,accountUsageMs,RESERVE,CAP,accountUsageMs,RESERVE,now,now-GAP,accountUsageMs,RESERVE,CAP).first();
 if(row)return {allowed:true,reservedMs:row.reserved,warning:warningBand(row.reserved),day,reservedAt:now};
 const current=await db.prepare('SELECT reserved,last_start FROM browser_qa_budget WHERE day=?').bind(day).first();
 const atCap=Math.max(current?.reserved||0,accountUsageMs)+RESERVE>CAP;
 return {allowed:false,reason:atCap?'daily-reservation-cap':'acquisition-wait',retryAfterMs:atCap?nextUtcDay(now):Math.max(1000,(current?.last_start||now)+GAP-now)};

}

 // Only refund after a verified close, against the exact reservation receipt.
 // Measured wall time plus 1s is a conservative local estimate, not billed usage.
 // A CAS on last_start prevents duplicate refunds after another launch.
async function settleBrowser(db,slot,elapsedMs){
   if(!slot?.allowed||!Number.isSafeInteger(slot.day)||!Number.isSafeInteger(slot.reservedAt)||!Number.isFinite(elapsedMs)||elapsedMs<0)return false;
   const actual=Math.max(1000,Math.ceil(elapsedMs)+1000);
   const delta=actual-RESERVE;
   if(delta===0)return true;
   const result=await db.prepare('UPDATE browser_qa_budget SET reserved=max(0,reserved+?) WHERE day=? AND last_start=? AND reserved=?').bind(delta,slot.day,slot.reservedAt,slot.reservedMs).run();
   return !!result.meta.changes;
 }

return {nextUtcDay,quotaSchema,warningBand,reserveBrowser,settleBrowser};
})();
const __rc5_module_10=(()=>{
const {parse,isMaps,singlePlace,placeIdentifier,identityKey,explicitSharePoint,shortKind,inputKey}=__rc5_module_0;
const {lockDestination,publishLockedPosition}=__rc5_module_1;
const {reserveBrowser,quotaSchema,settleBrowser,nextUtcDay}=__rc5_module_9;
const pending=(reason,retryable=false)=>({status:'pending',reason,retryable,final:!retryable,finalType:'google-maps-place'});
const denied=new Set(['verification','rate-limited','provider-unavailable','network']);
const identity=u=>identityKey(placeIdentifier(u));
function browserEligible(resolved,env){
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
function browserScript(target){
 return 'async (ctx) => ('+inspectPage.toString()+')(ctx,'+JSON.stringify(target)+')';
}
function isolatedBrowserPoint(original,observed,name='',preview=true){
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
async function locateWithBrowser(resolved,env,name=''){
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

return {browserEligible,browserScript,isolatedBrowserPoint,locateWithBrowser};
})();
const __rc5_module_11=(()=>{
const {destination,placeIdentifier,identityKey,singlePlace,parse,explicitSharePoint ,shortKind}=__rc5_module_0;
const {lockDestination,publishLockedPosition,publishIndependentPosition,enrichDestination,isSavablePlace}=__rc5_module_1;
const {createWikidataIdentityLookup}=__rc5_module_3;

const {nearbySearch}=__rc5_module_4;
const {thaiTranslator,nativeTerm,termLanguage}=__rc5_module_5;
const {enqueue,jobURL,resolveQueued,runQueue}=__rc5_module_6;
const {retainedIdentity,publicReference,referencePosition}=__rc5_module_7;
const {destinationAddress,lookupAddressIndex}=__rc5_module_8;
const {locateWithBrowser,browserEligible}=__rc5_module_10;

const route='/v1/locate';
const activityRoute='/v1/activity';
const cursor=n=>Number.isSafeInteger(n)&&n>=0?n:0;
const regions={TH:{language:'th',qid:'Q869',bounds:[5.5,20.8,97.25,105.65]},KR:{language:'ko',qid:'Q884',bounds:[32.9,39,124.3,132.2]},JP:{language:'ja',qid:'Q17',bounds:[20.3,46,122.8,154.2]},TW:{language:'zh-TW',qid:'Q865',bounds:[21.8,25.4,118,122.2]}};
const withinRegion=(p,country)=>{const b=regions[country]?.bounds;return Boolean(b&&p&&p.lat>=b[0]&&p.lat<=b[1]&&p.lon>=b[2]&&p.lon<=b[3]);};
const failure=(reason,retryable=false)=>({status:'pending',reason,retryable,final:!retryable});

function independentLookup(env){
  const store={
    async get(key){
      const row=await env.LOCATIONS.prepare('SELECT evidence FROM independent_positions WHERE id=?').bind(key).first();
      return row?JSON.parse(row.evidence):null;
    },
    async put(key,value){
      const p=value.place;
      if(p?.previewOnly||!withinRegion(p,key.split(':')[0])||!(p.source==='Wikidata'&&p.licenses?.some(entry=>entry[1]==='CC0-1.0')||env.OPEN_OSM_LINKED==='1'&&p.source==='OpenStreetMap'&&p.licenses?.some(entry=>entry[1]==='ODbL-1.0')))return;
      await env.LOCATIONS.prepare('INSERT OR IGNORE INTO independent_positions VALUES (?,?)').bind(key,JSON.stringify(value)).run();
    }
  };
  return createWikidataIdentityLookup(env.DATA_USER_AGENT,fetch,store,{osmLinkedFallback:true,osmPublish:env.OPEN_OSM_LINKED==='1'});
}
const nameKey=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
function startEnrichment(env,ctx,value,name,id,country='TH'){
  if(!value?.enrichmentPending||!value.place||value.previewOnly)return Promise.resolve();
  const language=regions[country].language;
  const point=value.place;
  const submitted=typeof name==='string'?name.trim().slice(0,300):'';
  const names=[submitted||point.name].filter(Boolean);
  const search=nearbySearch(env,point);
  const translate=thaiTranslator(env,language);
  const aliases=(value.nativeNames||[]).filter(value=>nativeTerm(value,language));
  const task=(async()=>{
    let match;
    try{
      const enriched=await enrichDestination({names,language,search,translate,nativeNames:aliases,
        report:row=>{if(env.ISOLATED_ENRICHMENT_TRACE==='1')console.log(JSON.stringify({...row,center:[point.lat,point.lon]}));}
      });
      const candidate=enriched.match;
      if(candidate&&isSavablePlace(candidate)&&withinRegion(candidate,country)&&(!candidate.destinationIdentity||candidate.destinationIdentity===point.destinationIdentity)){
        const {names:_,...place}=candidate;
        match={...place,positionPrecision:place.positionPrecision||'內建地圖匹配位置（非網址原始座標）'};
      }
    }catch{}
    // Publish metadata/POI separately. The original successful destination is immutable.
    // CAS means a stale background job cannot overwrite a different/newer result.
    if(id&&value.enrichmentPending&&!value.previewOnly){
      const next={...value,enrichmentPending:false,...(match?{matchedPlace:match,matchedFor:nameKey(submitted)}:{})};
      await env.LOCATIONS.prepare('UPDATE location_queue SET result=? WHERE id=? AND result=?')
        .bind(JSON.stringify(next),id,JSON.stringify(value)).run();
    }
  })().catch(()=>{});
  if(ctx?.waitUntil)ctx.waitUntil(task);
  return task;
}
async function authenticate(req,env,canonical=false){
  const authorization=req.headers.get('authorization');
  if(!authorization||!/^Bearer [^\s]{3,4096}$/.test(authorization))return null;
  const init={headers:{Authorization:authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY||''},signal:AbortSignal.timeout(4000)};
  const path=canonical?'/rest/v1/rpc/voyage_identity':'/auth/v1/user';
  const url=new URL(path,env.AUTH?'https://auth.voyage.internal':env.SUPABASE_ORIGIN);
  if(canonical){init.method='POST';init.headers['Content-Type']='application/json';init.body='{}';}
  const response=env.AUTH?await env.AUTH.fetch(url,init):await fetch(url,{...init,redirect:'manual'});
  if(!response.ok)return null;
  const data=await response.json();
  return typeof data.id==='string'&&/^[\w-]{3,100}$/.test(data.id)?data.id:null;
}
async function allowed(env,actor){
  const day=Math.floor(Date.now()/86400000);
  const quota=await env.LOCATIONS.prepare(`INSERT INTO usage_day VALUES (?, ?, 1)
    ON CONFLICT(actor) DO UPDATE SET day=excluded.day,hits=CASE WHEN usage_day.day=excluded.day THEN hits+1 ELSE 1 END
    WHERE usage_day.day<>excluded.day OR usage_day.hits<100`).bind(actor,day).run();
  return Boolean(quota.meta.changes);
}
async function activity(db,actor,{read,seen,claim}){
  const readId=cursor(read),seenId=Math.max(readId,cursor(seen)),claimId=cursor(claim);
  await db.prepare(`INSERT INTO activity_cursor VALUES (?,?,?)
    ON CONFLICT(actor) DO UPDATE SET read_id=max(read_id,excluded.read_id),seen_id=max(seen_id,excluded.seen_id)`)
    .bind(actor,readId,seenId).run();
  const claimed=claimId&&await db.prepare(`UPDATE activity_cursor SET seen_id=?
    WHERE actor=? AND seen_id<? RETURNING seen_id`).bind(claimId,actor,claimId).first();
  const row=await db.prepare('SELECT read_id,seen_id FROM activity_cursor WHERE actor=?').bind(actor).first();
  return {read:row.read_id,seen:row.seen_id,claimed:Boolean(claimed)};
}

// Independent name discovery is evidence gathering, not a name-only pin.
// A matching public identifier is required to establish the same entity.
async function namedIndependentLookup(env,identity,name,nativeNames=[],country='TH'){
  const language=regions[country].language, wikilang=language.toLowerCase();
  if(!identity||!env.DATA_USER_AGENT||typeof name!=='string'||!name.trim())return null;
  const headers={'User-Agent':env.DATA_USER_AGENT,Accept:'application/json'};
  async function api(params){
    const endpoint=new URL('https://www.wikidata.org/w/api.php');
    for(const [k,v] of Object.entries({...params,format:'json'}))endpoint.searchParams.set(k,v);
    const r=await fetch(endpoint,{headers,redirect:'manual',signal:AbortSignal.timeout(4500)});
    if(!r.ok)throw Error('Wikidata unavailable');return r.json();
  }
  const values=(entity,key)=>(entity.claims?.[key]||[]).filter(c=>c.rank!=='deprecated').map(c=>c.mainsnak?.datavalue?.value);
  function exact(entity){
    if(identity.startsWith('cid:')&&values(entity,'P3749').some(v=>typeof v==='string'&&'cid:'+v===identity))return true;
    return values(entity,'P2888').some(v=>{try{const u=new URL(v);return /^https:\/\/(?:www\.|maps\.)?google\.(?:com|co\.th|co\.kr|co\.jp|com\.tw)\//.test(u.href)&&identityKey(placeIdentifier(u))===identity;}catch{return false;}});
  }
  async function discover(term,lang){
    const a=await api({action:'wbsearchentities',search:term,language:lang,limit:'5',type:'item'});
    const ids=(a.search||[]).map(x=>x.id).filter(x=>/^Q[1-9]\d*$/.test(x));
    if(!ids.length)return null;
    const b=await api({action:'wbgetentities',ids:ids.join('|'),props:'claims|labels',languages:wikilang+'|en'});
    const matches=Object.values(b.entities||{}).filter(exact);
    if(matches.length!==1)return null;
    const entity=matches[0];
    const countries=values(entity,'P17').map(x=>x?.id).filter(Boolean);
    if(countries.length&&!countries.includes(regions[country].qid))return null;
    const points=values(entity,'P625').filter(x=>x?.globe==='http://www.wikidata.org/entity/Q2'&&Number.isFinite(x.latitude)&&Number.isFinite(x.longitude));
    const unique=new Map(points.map(x=>[JSON.stringify([x.latitude,x.longitude]),x]));
    if(unique.size!==1)return null;
    const point=[...unique.values()][0],names=[entity.labels?.[wikilang]?.value,entity.labels?.en?.value].filter(Boolean);
    const place={id:entity.id,name:names[0]||name,lat:point.latitude,lon:point.longitude,level:'place',source:'Wikidata',sourceUrl:'https://www.wikidata.org/wiki/'+entity.id,licenses:[['Wikidata','CC0-1.0']],positionPrecision:'獨立來源標示位置（非 Google 原始座標）',destinationIdentity:identity};
    return withinRegion(place,country)?{status:'verified-independent',place,names}:null;
  }
  let unavailable=false;
  async function tryDiscover(term,lang,stage){
    let result;
    try{result=await discover(term,lang);}
    catch{unavailable=true;}
    if(env.ISOLATED_ENRICHMENT_TRACE==='1')console.log(JSON.stringify({
      stage,terms:[term],language:lang,status:result?'verified-independent':result===null?'no-match':'provider-unavailable'
    }));
    return result;
  }
  const term=name.trim().slice(0,300),lang=termLanguage(term)==='zh-TW'?'zh':termLanguage(term);
  const original=await tryDiscover(term,lang,'identity-original-search');
  if(original)return original;
  const alias=nativeNames.find(value=>typeof value==='string'&&value!==term&&nativeTerm(value,language));
  if(alias){
    const localized=await tryDiscover(alias,wikilang,'identity-native-search');
    if(localized)return localized;
  }
  if(!nativeTerm(term,language)){
    let local;
    try{[local]=await thaiTranslator(env,language)({names:[term]});}
    catch{unavailable=true;}
    if(local&&local!==alias){
      const translated=await tryDiscover(local,wikilang,'identity-translated-search');
      if(translated)return translated;
    }else if(!local&&env.ISOLATED_ENRICHMENT_TRACE==='1'){
      console.log(JSON.stringify({stage:'identity-translated-search',terms:[],language,status:'no-local-term'}));
    }
  }
  return unavailable?{status:'provider-unavailable'}:null;
}
async function locate(url,env,name='',country='TH'){
  // A Maps-only short bookmark is opened by the ordinary browser as its FIRST
  // provider request. No preliminary HTTP probe that can reject navigation.
  // If the browser is disabled or not bound, retain the original resolver.
  const initial=parse(url);
  if(initial&&shortKind(initial)==='maps'&&browserEligible({url:initial},env)){
    const direct=await locateWithBrowser({url:initial},env,name);
    if(direct?.status==='located')return !direct.previewOnly&&name.trim()?{...direct,enrichmentPending:true,enrichmentUntil:Date.now()+45000}:direct;
    // Never retry a rejected provider via a different access path.
    if(direct)return direct;
  }
  let resolved=await destination(url,fetch,{deferIdentityRedirect:true});
  if(!resolved.url)return resolved.result;
  if(!singlePlace(resolved.url))return failure('shared-list-not-single-place');
  const id=identityKey(placeIdentifier(resolved.url));
  let locked=lockDestination(resolved.url);
  const submitted=parse(url);
  const bookmarkOrigin=locked?(submitted&&explicitSharePoint(submitted)?'submitted-url':'normal-url-redirect'):null;
  let lockedResult=locked&&publishLockedPosition(locked,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1',
    bookmarkOrigin:env.BOOKMARK_URL_POINTS==='0'?null:bookmarkOrigin,name:typeof name==='string'?name.trim().slice(0,300):''});
  if(lockedResult?.status==='located')return !lockedResult.previewOnly&&typeof name==='string'&&name.trim()?{...lockedResult,enrichmentPending:true,enrichmentUntil:Date.now()+45000}:lockedResult;
  if(!id)return lockedResult||failure(resolved.lookupReason||'no-explicit-destination-coordinate',['network','rate-limited','provider-unavailable'].includes(resolved.lookupReason));
  const retained=await retainedIdentity(env.LOCATIONS,id,country);
  if(retained?.status==='verified-cache'&&withinRegion(retained.place,country)&&env.BOOKMARK_URL_POINTS!=='0'){
    const value=referencePosition(id,retained.place,{kind:'cached-bookmark',identity:id},name);
    if(value)return value;
  }
  // Resolve positions before optional language and public-reference discovery.
  // A valid result is returned immediately; no remote name query may veto it.
  const publish=result=>result?.place&&withinRegion(result.place,country)
    ?publishIndependentPosition(result.place,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1'}):null;
  if(!locked){
    const cached=publish(retained?.status==='verified-independent'?retained:null);
    if(cached)return cached;
  }
  // Clean canonical identities use ordinary browser navigation directly.
  // Do not make an extra HTTP probe of the same page before browser navigation.
  let browserResult=null;
  const browserFirst=!locked&&retained?.status!=='identity-conflict'&&browserEligible(resolved,env);
  if(browserFirst){
    browserResult=await locateWithBrowser(resolved,env,name);
    if(browserResult?.status==='located')return !browserResult.previewOnly&&name.trim()?{...browserResult,enrichmentPending:true,enrichmentUntil:Date.now()+45000}:browserResult;
    if(browserResult?.reason==='verification')resolved={...resolved,lookupReason:'verification'};
    if(browserResult?.retryable)return browserResult;
  }
  // Before remote open-index/name lookups, resolve a normal canonical redirect.
  // A saved exact identity remains the fastest path; do not replace it.
  if(!locked&&!browserFirst){
    resolved=await destination(resolved.url.href,fetch);
    if(resolved.url){
      locked=lockDestination(resolved.url);
      if(locked){
        lockedResult=publishLockedPosition(locked,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1',
          bookmarkOrigin:env.BOOKMARK_URL_POINTS==='0'?null:'normal-url-redirect',name:typeof name==='string'?name.trim().slice(0,300):''});
        if(lockedResult.status==='located')return !lockedResult.previewOnly&&name.trim()?{...lockedResult,enrichmentPending:true,enrichmentUntil:Date.now()+45000}:lockedResult;
      }
    }
  }
  // Native Binding fallback is now wired into the authenticated resolver.
  // Single user-selected bookmark URL only; no bulk crawling or page content storage.
  // Browser is attempted at most once. Independent data remains usable on denial.
  const target=destinationAddress(resolved.url,country);
  const translate=thaiTranslator(env,regions[country].language);
  let indexed=null;
  if(!locked&&retained?.status!=='identity-conflict'&&env.OPEN_PLACE_INDEX&&target){
    indexed=await lookupAddressIndex(env,target,name);
    const point=publish(indexed);
    if(point)return point;
  }
  let result=retained?.status==='verified-independent'?retained:await independentLookup(env)(id,country);
  if(!locked){
    const point=publish(result);
    if(point)return {...point,nativeNames:result.names||[]};
  }
  if(!result.place&&!locked&&result.status!=='identity-conflict'&&retained?.status!=='identity-conflict'&&env.OPEN_PLACE_INDEX&&target){
    const translated=await lookupAddressIndex(env,target,name,translate);
    const point=publish(translated);
    if(point)return point;
    if(translated?.status==='provider-unavailable'||indexed?.status==='provider-unavailable')result={...result,fallbackStatus:'open-index-unavailable'};
  }
  if(!result.place&&result.status!=='identity-conflict'){
    const extra=await namedIndependentLookup(env,id,name,result.names||[],country);
    if(extra?.place)result=extra;else if(extra?.status==='provider-unavailable')result={...result,fallbackStatus:'named-provider-unavailable'};
  }
  if(!result.place&&result.status!=='identity-conflict'&&retained?.status!=='identity-conflict'&&env.PUBLIC_REFERENCE==='1'&&env.BOOKMARK_URL_POINTS!=='0'&&!['verification','rate-limited'].includes(resolved.lookupReason)&&!browserResult?.reason?.includes('denied')){
    const ref=await publicReference({identity:id,name,country,language:regions[country].language,languageOf:termLanguage,
      translate,userAgent:env.DATA_USER_AGENT,originalUrl:submitted?.href});
    if(ref?.status==='verified-reference'&&withinRegion(ref.point,country)){
      const value=referencePosition(id,ref.point,ref.reference,name);
      if(value)return value;
    }
    if(ref?.status==='provider-unavailable')result={...result,fallbackStatus:'public-reference-unavailable'};
  }
  const retry=resolved.lookupReason!=='verification'&&browserResult?.reason!=='browser-provider-denied'&&(['network','rate-limited','provider-unavailable'].includes(resolved.lookupReason)||result.status==='provider-unavailable'||['osm-identity-unavailable','named-provider-unavailable','public-reference-unavailable','open-index-unavailable'].includes(result.fallbackStatus));
  if(!result.place||!withinRegion(result.place,country)){
    return {...lockedResult,...failure(lockedResult?.reason||browserResult?.reason||resolved.lookupReason||'destination-coordinate-unverified',retry||browserResult?.retryable===true),
      identityLookup:result.status,identityFallback:result.fallbackStatus};
  }
  const published=publishIndependentPosition(result.place,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1'});
  if(!published)return {...(lockedResult||failure('destination-coordinate-unverified')),identityLookup:result.status,...(result.place?.source==='OpenStreetMap'?{independentCandidate:result.place}:{})};
  // Do not silently replace a locked Google destination with a different point.
  // A separate independent candidate can be considered without storing Google coordinates.
  if(lockedResult&&(locked.lat!==published.place.lat||locked.lon!==published.place.lon))
    return {...lockedResult,independentCandidate:published.place,identityLookup:result.status};
  return {...published,nativeNames:result.names||[]};
}

const workerDefault = {
  async fetch(req,env,ctx){
    const origin=req.headers.get('origin');
    if(origin!==env.APP_ORIGIN)return new Response(null,{status:403});
    const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Cache-Control':'no-store'};
    const json=(body,status=200)=>Response.json(body,{status,headers});
    const path=new URL(req.url).pathname;
    if(path!==route&&path!==activityRoute)return json(failure('route'),404);
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,
      'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization,content-type'}});
    if(req.method!=='POST')return json(failure('method'),405);
    try{
      const actor=await authenticate(req,env,path===activityRoute);
      if(!actor)return json(failure('authentication-required'),401);
      const payload=await req.text();
      if(payload.length>6000)return json(failure('invalid-input'),400);
      const data=JSON.parse(payload)||{};
      if(path===activityRoute)return json(await activity(env.LOCATIONS,actor,data));
      const {url,country,name,address,recheck}=data;
      if(!Object.hasOwn(regions,country))return json(failure('unsupported-region'));
      if(typeof url!=='string')return json(failure('invalid-input'),400);
      const canonical=jobURL(url);
      const resolve=async (url,submittedName=name,jobCountry=country)=>await allowed(env,actor)?locate(url,env,submittedName,jobCountry):failure('rate-limited',true);
      let result;
      if(canonical){
        const id=await enqueue(env.LOCATIONS,canonical,Date.now(),typeof name==='string'?name.trim().slice(0,300):'',typeof address==='string'?address.trim().slice(0,300):'',recheck===true,country);
        const task=resolveQueued(env.LOCATIONS,id,resolve,Date.now(),(value,submitted,id,jobCountry)=>{
          const enrichment=startEnrichment(env,ctx,value,submitted,id,jobCountry);
          if(!ctx?.waitUntil)return enrichment;
        });
        if(ctx?.waitUntil){
          ctx.waitUntil(task.catch(()=>{}));
          let timer;
          try{result=await Promise.race([task,new Promise(done=>{timer=setTimeout(()=>done({...failure('background-check',true),finalType:'google-maps-place',retryAfterMs:3000}),8000)})]);}
          finally{clearTimeout(timer);}
        }else result=await task;
      }else result=await resolve(url);
      return json(result);
    }catch(error){
      if(env.ISOLATED_ENRICHMENT_TRACE==='1')console.error('isolated location service',error.message);
      if(error instanceof SyntaxError)return json(failure('invalid-input'),400);
      return json(failure('provider-unavailable',true),503);
    }
  },
  async scheduled(_event,env,ctx){
    await runQueue(env.LOCATIONS,(url,name,country)=>locate(url,env,name,country),Date.now(),(result,name,id,country)=>{
      const task=startEnrichment(env,ctx,result,name,id,country);
      if(!ctx?.waitUntil)return task;
    });
  }
};

return {default:workerDefault};
})();
export default __rc5_module_11.default;
