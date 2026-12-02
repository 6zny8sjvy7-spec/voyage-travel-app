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
export async function lookupOsmLinkedIdentity(q,identity,userAgent,fetcher=fetch){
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
