import {isSavablePlace} from './destination-pin.mjs';
import {lookupOsmLinkedIdentity} from './osm-linked-identity.mjs';
// P3749 identifies the linked Google place. P625 supplies an independent,
// CC0 Wikidata position for the same entity, with its own precision.
const countries={TH:'Q869',KR:'Q884',JP:'Q17',TW:'Q865'};
const languages={TH:'th',KR:'ko',JP:'ja',TW:'zh-tw'};
const endpoint='https://query.wikidata.org/sparql';

export function createWikidataIdentityLookup(userAgent,fetcher=fetch,store=null,{osmLinkedFallback=false,osmPublish=false}={}){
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
