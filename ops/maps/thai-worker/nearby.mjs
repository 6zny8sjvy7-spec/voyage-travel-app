import {validPoint,isSavablePlace} from '../destination-pin.mjs';
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
export function nearbySearch(env,point) {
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
        region:[tags['addr:subdistrict'],tags['addr:district'],tags['addr:city'],tags['addr:province']||tags['addr:state']].filter(Boolean).join(' '),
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
