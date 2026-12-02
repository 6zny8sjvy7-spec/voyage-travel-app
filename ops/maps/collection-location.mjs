import {lockDestination,publishLockedPosition,publishIndependentPosition,enrichDestination} from './destination-pin.mjs';
import {parse,isMaps,inputKey,destination,placeIdentifier,identityKey,explicitSharePoint,singlePlace} from './map-url.mjs';
import {createWikidataIdentityLookup} from './wikidata-identity.mjs';
import {isSavablePlace} from './location-monitor.mjs';
import {createBuildingLookup, createVenueLookup, localizedKeys} from './place-evidence.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createWikidataLookup} from './wikidata-landmark.mjs';
import {readFileSync} from 'node:fs';
import {delimiter} from 'node:path';

const supported = new Set(['TH','KR','JP','TW']);
const regionBounds = {
  TH:[5.5,20.8,97.25,105.65],
  KR:[32.9,39,124.3,132.2],
  JP:[20.3,46,122.8,154.2],
  TW:[21.8,25.4,118.0,122.2]
};
function overlapsCountry(point,country) {
  const bounds = regionBounds[country];
  return !point || !bounds || (point.lat>=bounds[0] && point.lat<=bounds[1] &&
    point.lon>=bounds[2] && point.lon<=bounds[3]);
}
const pending = (reason, retryable = false, extra = {}) => ({status:'pending', reason, retryable, ...extra});
const normalized = value => (value || '').normalize('NFKD').toLowerCase().replaceAll('臺','台').replace(/[^\p{L}\p{N}]/gu,'');
function thaiFoodIdentity(value) {
  const text=value.normalize('NFKC').toLowerCase()
    .replace(/\b(?:kuai|kuay|guay)\s+(?:tiao|tiew|teow)\s+(?:ruea|rua)\b/gu,'boat noodle')
    .replace(/\bnoodles\b/gu,'noodle');
  return /\bboat\s+noodle\b/u.test(text)?(text.match(/[\p{L}\p{N}]+/gu)||[]).sort().join(' '):'';
}
// Complete Thai dish-name romanizations can vary across sharing and directory services.
function thaiNoodleContactKey(value) {
  const text=normalized(value);
  return text.match(/^(?:kuay|guay|kway|kuai)(?:jab|jub|chap)([a-z]{4,})$/)?.[1] || '';
}
const similar = (left,right) => {
  const a = normalized(left), b = normalized(right);
  return a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a));
};

function civicAddress(raw) {
  const parts = String(raw || '').normalize('NFKC').toLowerCase()
    .replace(/[–—−]/gu,'-').match(/^(\d+(?:\/\d+)?(?:-\d+)?)\s+([^,]+)/u);
  if (!parts) return null;
  const street = parts[2].replace(/\brama (?:1|i)\b/u,'rama i')
    .replace(/\b(?:roads?|rd|soi|alley|aly|street)\b/gu,' ').trim().replace(/\s+/gu,' ');
  return {number:parts[1],street};
}

function addressMatches(left,right,allowAbbreviatedStreet=false) {
  const a=civicAddress(left), b=civicAddress(right);
  if (!a || !b || a.number!==b.number) return false;
  return similar(left,right) || a.street===b.street ||
    (allowAbbreviatedStreet && (
      (a.street.length>=8 && b.street.startsWith(a.street+' ')) ||
      (b.street.length>=8 && a.street.startsWith(b.street+' '))));
}

function mallName(value) {
  return normalized(value.replace(/購物中心|購物商場|商業中心|shopping (?:centre|center|mall)/giu,''));
}

function vettedMallMatches(venues, target, country) {
  const title=mallName(target.names[1] || target.names[0]);
  if (title.length<4 || !target.address) return [];
  const suppliedPostal=target.address.match(/\b\d{5}\b/u)?.[0];
  return venues.filter(venue=>venue.country===country && venue.place.level==='mall' &&
    venue.place.source==='Wikidata' && venue.aliases.some(alias=>mallName(alias)===title) &&
    suppliedPostal===venue.postal && addressMatches(venue.street,target.address));
}

function mapTarget(url) {
  const identity=placeIdentifier(url);
  const explicitSearch = Boolean(identity);
  if (/\/maps\/(dir|embed)(?:\/|$)/.test(url.pathname) || (/\/maps\/search(?:\/|$)/.test(url.pathname) && !explicitSearch) ||
      url.searchParams.has('origin') || url.searchParams.has('waypoints')) return null;
  let place = '';
  try { place = decodeURIComponent(url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1] || '').replaceAll('+',' ').trim(); }
  catch { return null; }
  const query = url.searchParams.get('q') || url.searchParams.get('query') || '';
  if (!identity && !explicitSharePoint(url)) return null;
  const text = place || query;
  if (!text || /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(text.trim())) return {names:[],address:'',identity};
  const [first,...tail] = text.split(/[,，]/);
  const leadingNumber = !place && /^\d+(?:\/\d+)?$/u.test(first.trim()) && tail.length>=2;
  const implicit = !place && /^(.*?)(\d{1,5}(?:\/\d{1,5})?\s+(?=\p{L}))/u.exec(first);
  const title=leadingNumber?tail[0]:implicit?.[1]||first;
  const names = [text,title].map(x => x.trim()).filter(Boolean);
  const addr = place ? '' : (leadingNumber?[first,...tail.slice(1)]:
    [implicit?first.slice(implicit[1].length):'',...tail]).map(part=>part.trim()).filter(Boolean).join(', ');
  // Explicit destination coordinates are transient lookup hints, never saved as open coordinates.
  // The camera center (@latitude,longitude) is never read.
  const pathname = (()=>{try{return decodeURIComponent(url.pathname);}catch{return url.pathname;}})();
  const matches = [...pathname.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  const check = matches.length === 1 ? {lat:Number(matches[0][1]),lon:Number(matches[0][2])} : null;
  return {names:[...new Set(names)],address:addr,check,identity};
}

function km(a,b) {
  const r = x => x*Math.PI/180;
  const s = Math.sin(r(a.lat-b.lat)/2)**2 + Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(r(a.lon-b.lon)/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(s)));
}

export function createCollectionLocator(indexPath, {fetcher = fetch, wikidataUserAgent = process.env.VOYAGE_WIKIDATA_USER_AGENT,
  venueEvidencePath = process.env.VOYAGE_VERIFIED_VENUES, osmPath = process.env.VOYAGE_OSM_POIS,
  officialEvidencePath = process.env.VOYAGE_OFFICIAL_PLACES,
  localityPath = process.env.VOYAGE_OPEN_LOCALITIES, streetPath = process.env.VOYAGE_OPEN_STREETS, onQuery = () => {}, translateNames = null,
  referenceLinks = [], identityEvidence = [], identityStore=null, osmLinkedFallback=process.env.VOYAGE_QA_OSM_IDENTITY==='1', exactSharePreview = process.env.VOYAGE_QA_EXACT_SHARE_PREVIEW==='1', bookmarkUrlPoints=false} = {}) {
  const db = indexPath ? new DatabaseSync(indexPath,{readOnly:true}) : null;
  const lookup = db?.prepare('SELECT wire FROM aliases JOIN places USING(id) WHERE aliases.country=? AND key=? LIMIT 101');
  const release = db?.prepare("SELECT value FROM meta WHERE key='release'").get()?.value;
  const cache = new Map(), active = new Map();
  const targets=new Map();
  const exactByIdentity=new Map();
  const vettedByIdentity=new Map();
  let referencesReady;
  for(const evidence of identityEvidence){
    const key=identityKey(evidence.identity);
    if(!key||!(evidence.evidenceUrls||[]).length)continue;
    if(evidence.place&&!isSavablePlace(evidence.place))continue;
    const existing=vettedByIdentity.get(key)||[];
    existing.push(evidence);
    vettedByIdentity.set(key,existing);
  }
  const lookupLandmark = createWikidataLookup(wikidataUserAgent,fetcher);
  const lookupIdentity=createWikidataIdentityLookup(wikidataUserAgent,fetcher,identityStore,{osmLinkedFallback:osmLinkedFallback&&exactSharePreview});
  const venues = venueEvidencePath ? JSON.parse(readFileSync(venueEvidencePath,'utf8')) : [];
  const localities = localityPath ? JSON.parse(readFileSync(localityPath,'utf8')) : [];
  const official = new Map();
  for (const path of (officialEvidencePath || '').split(delimiter).filter(Boolean)) {
    for (const record of JSON.parse(readFileSync(path,'utf8'))) {
      const evidenceKey = record.identity || record.mapUrl ||
        (record.name && record.address ? 'name:'+normalized(record.name) : '');
      if (!evidenceKey) continue;
      const key = record.country+':'+evidenceKey;
      if (!official.has(key)) official.set(key,[]);
      official.get(key).push(record);
    }
  }
  const osm = new Map();
  const spatial = new Map();
  const gridKey=(country,y,x)=>`${country}:${y}:${x}`;
  const cell=x=>Math.floor(x*1000);
  const spatialLookup = db?.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='place_spatial'").get()
    ? db.prepare('SELECT wire FROM place_spatial JOIN places USING(id) WHERE places.country=? AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? LIMIT 501') : null;
  function nearby(target,country) {
    if (!target.check) return {rows:[],overflow:false};
    const {lat,lon}=target.check, dy=0.055/110, dx=dy/Math.max(0.1,Math.cos(lat*Math.PI/180));
    const rows=[];
    for(let y=cell(lat-dy);y<=cell(lat+dy);y++) for(let x=cell(lon-dx);x<=cell(lon+dx);x++)
      rows.push(...(spatial.get(gridKey(country,y,x))||[]));
    const indexed=spatialLookup?.all(country,lat-dy,lat+dy,lon-dx,lon+dx)||[];
    for(const {wire} of indexed) {const row=JSON.parse(wire); rows.push({...overturePlace(row),names:row.names||[row.name],country:row.country});}
    const result=[...new Map(rows.filter(p=>km(p,target.check)<=0.055).map(p=>[p.source+':'+p.id,p])).values()];
    return {rows:result,overflow:indexed.length>=501||result.length>500};
  }
  async function coordinateFirst(target,country,address,url,allowTranslation,independentAddress='') {
    if(!target.check) return null;
    const {rows,overflow}=nearby(target,country);
    onQuery({url,country,stage:'coordinate-first',radiusMeters:55,candidates:rows.slice(0,500).map(p=>({id:p.id,name:p.name,address:p.address,source:p.source,distanceMeters:Math.round(km(p,target.check)*1000)})),overflow,overtureSpatialAvailable:Boolean(spatialLookup)});
    if(overflow)return pending('spatial-candidates-overflow',false,{finalType:'google-maps-place'});
    const names=new Set(target.names.map(normalized).filter(n=>n.length>=3));
    const observed=address||target.address;
    const compatible=p=>!observed||Boolean(p.address&&addressMatches(p.address,observed,true));
    const valid=p=>p.level!=='mall'&&p.level!=='building'&&compatible(p);
    const exact=rows.filter(p=>valid(p)&&(p.names||[p.name]).some(n=>names.has(normalized(n))));
    const choose=matches=>{
      if(!matches.length)return null;
      if(matches.some(p=>km(p,matches[0])>0.025))return pending('independent-branch-conflict',false,{finalType:'google-maps-place'});
      return {status:'located',finalType:'google-maps-place',place:matches[0]};
    };
    if(exact.length)return choose(exact);
    if(!allowTranslation)return null;
    const language={TH:'th',KR:'ko',JP:'ja',TW:'zh-TW'}[country];
    if(!translateNames){onQuery({url,country,stage:'coordinate-local-language',language,status:'provider-not-configured',terms:[]});return null;}
    // Translation is a search hint, never independent identity evidence.
    // Only independently corroborated full civic addresses can accept a translated match.
    let terms=[];
    try {const result=await translateNames({names:target.names,language}); if(Array.isArray(result))terms=result.filter(x=>typeof x==='string'&&x.length<=300).slice(0,12);} catch {onQuery({url,country,stage:'coordinate-local-language',language,status:'provider-unavailable',terms:[]});return null;}
    const local=new Set(terms.map(normalized).filter(n=>n.length>=3));
    const matched=rows.filter(p=>valid(p)&&(p.names||[p.name]).some(n=>local.has(normalized(n))));
    onQuery({url,country,stage:'coordinate-local-language',language,status:'queried',terms,matched:matched.map(p=>p.id),addressCorroborated:Boolean(observed)});
    if(!independentAddress||!civicAddress(independentAddress))return null;
    return choose(matched.filter(p=>addressMatches(p.address,independentAddress)));
  }
  const civicPlaces=[];
  const addOpenAlias=(key,place)=>{
    if(!osm.has(key))osm.set(key,[]);
    osm.get(key).push(place);
  };
  for(const path of (osmPath||'').split(delimiter).filter(Boolean)){
    for(const place of JSON.parse(readFileSync(path,'utf8'))){
      if(['mall','building'].includes(place.level))civicPlaces.push(place);
      if(Number.isFinite(place.lat)&&Number.isFinite(place.lon)){const key=gridKey(place.country,cell(place.lat),cell(place.lon));if(!spatial.has(key))spatial.set(key,[]);spatial.get(key).push(place);}
      for(const key of localizedKeys(place.names)) addOpenAlias(place.country+':roman:'+key,place);
      for(const name of new Set(place.names.map(normalized).filter(x=>x.length>=3))){
        addOpenAlias(place.country+':'+name,place);
      }
      if(place.country==='TH'){
        const contactKey=thaiNoodleContactKey(place.contactAlias);
        if(contactKey && place.address && place.names.some(name=>/[\u0e00-\u0e7f]/u.test(name))){
          addOpenAlias('TH:dining-contact:'+contactKey,place);
        }
        for(const identity of new Set(place.names.map(thaiFoodIdentity).filter(Boolean))){
          addOpenAlias('TH:food:'+identity,place);
        }
      }
    }
  }
  const streets=streetPath?JSON.parse(readFileSync(streetPath,'utf8')):[];
  const mallAtAddress=createVenueLookup(civicPlaces,streets);
  const buildingAtAddress=createBuildingLookup(civicPlaces,streets);
  async function targetFor(raw) {
    if(targets.has(raw))return targets.get(raw);
    const resolved=await destination(raw,fetcher);
    if(resolved.url){
      if(targets.size>=500)targets.delete(targets.keys().next().value);
      targets.set(raw,resolved);
    }
    return resolved;
  }
  function openStreetMapMatches(target,country,address,allowCoordinateCheck=false) {
    const names=new Set(target.names.map(normalized));
    if(country==='TH'&&allowCoordinateCheck&&target.check){
      for(const name of target.names.slice(0,2)){
        const contactKey=thaiNoodleContactKey(name);
        if(contactKey)names.add('dining-contact:'+contactKey);
        const identity=thaiFoodIdentity(name);
        if(identity)names.add('food:'+identity);
      }
    }
    const observedAddress=address||target.address;
    if (allowCoordinateCheck && (target.check || observedAddress)) {
      for(const key of localizedKeys(target.names))names.add('roman:'+key);
    }
    const candidates=new Map([...names].flatMap(name=>osm.get(country+':'+name)||[]).map(place=>[place.id,place]));
    const matches=[...candidates.values()].filter(place=>
      (allowCoordinateCheck && target.check ? km(place,target.check)<=0.055 : addressMatches(place.address,observedAddress)) &&
      (!place.address||!observedAddress||addressMatches(place.address,observedAddress,true)));
    return {matches,candidateCount:candidates.size};
  }
  function overturePlace(selected) {
    const level = /(^|_)(shopping_mall|shopping_center|department_store)(_|$)/.test(selected.category) ? 'mall' :
      /(^|_)(park|zoo|museum|tourist_attraction|viewpoint)(_|$)/.test(selected.category) ? 'landmark' : 'place';
    return {id:selected.id,name:selected.name,address:selected.address,region:selected.region,lat:selected.lat,lon:selected.lon,
      level,source:'Overture Places',release,licenses:selected.sources};
  }
  function ruralAddressProof(candidate,target,evidence) {
    if (candidate.country!=='TH' || target.check || !target.address) return null;
    const withoutCountry = value=>normalized(value.replace(/\s*(?:泰國|Thailand)$/iu,''));
    const number = value=>value?.trim().match(/^(\d+(?:\/\d+)?)\s*[, ]/u)?.[1];
    const expected = number(target.address);
    if (!expected || expected!==number(candidate.address)) return null;
    const publisher = evidence.find(item=>!item.mapUrl &&
      normalized(item.name)===normalized(target.names[1]) &&
      withoutCountry(item.address)===withoutCountry(target.address));
    if (!publisher) return null;
    const rows = localities.filter(row=>row.country==='TH' &&
      normalized(target.address).includes(normalized(row.latin)) &&
      normalized(candidate.address).includes(normalized(row.native)));
    return rows.length===1 ? rows[0].sourceUrl : null;
  }
  function retryOverture(target,country,address,evidence) {
    // Only the full destination and its address-separated title qualify during repair.
    const keys = new Set(target.names.map(normalized).filter(key=>key.length>=3));
    const rows = [...keys].flatMap(key=>lookup?.all(country,key)||[]);
    if (rows.length >= 101) return {matches:[],overflow:true,candidateCount:rows.length};
    const candidates = [...new Map(rows.map(({wire})=>{const place=JSON.parse(wire);return [place.id,place];})).values()];
    const observed = address || target.address;
    const rural = candidates.map(place=>({place,witness:ruralAddressProof(place,target,evidence)}))
      .filter(row=>row.witness).map(({place,witness})=>({...overturePlace(place),evidenceUrls:[witness]}));
    const matches = candidates.filter(place=>{
      if (target.check && km(place,target.check)>0.055) return false;
      if (observed && place.address && !addressMatches(place.address,observed,true)) return false;
      return (observed && addressMatches(place.address,observed)) || Boolean(target.check);
    }).map(overturePlace);
    return {matches:[...new Map([...matches,...rural].map(place=>[place.id,place])).values()],candidateCount:candidates.length};
  }
  function publisherEvidence(raw,resolved,target,country) {
    const exact = parse(raw);
    const identity = placeIdentifier(resolved);
    const key = exact ? inputKey(exact) : '';
    return [...new Set([
      ...(official.get(country+':'+key)||[]),
      ...(official.get(country+':'+identity)||[]),
      ...target.names.slice(0,2).flatMap(name=>official.get(country+':name:'+normalized(name))||[])
    ])];
  }
  function rememberIdentity(resolved,point) {
    const key=identityKey(mapTarget(resolved)?.identity);
    if(!key||!point)return;
    const recorded=exactByIdentity.get(key)||new Map();
    recorded.set(JSON.stringify([point.lat,point.lon]),{...point,evidenceUrl:inputKey(resolved)});
    exactByIdentity.set(key,recorded);
  }
  async function prepareReferences(){
    referencesReady ||= Promise.all(referenceLinks.map(async raw=>{
      try {
        const found=await targetFor(raw);
        if(found.url)rememberIdentity(found.url,explicitSharePoint(found.url));
      } catch {}
    }));
    await referencesReady;
  }
  function namedPlaces(country,names){
    const keys=[...new Set(names.map(normalized).filter(x=>x.length>=3))];
    const matches=keys.flatMap(key=>[
      ...(osm.get(country+':'+key)||[]),
      ...(lookup?.all(country,key)||[]).map(({wire})=>overturePlace(JSON.parse(wire)))
    ]);
    return [...new Map(matches.map(place=>[place.source+':'+place.id,place])).values()];
  }
  async function supplement(raw,target,country,point,verified) {
    const names=target?.names?.length?target.names:verified?.names||[];
    const sources=[...(osmPath?['OpenStreetMap']:[]),...(lookup?['Overture Places']:[]),...(verified?.place?[verified.place.source]:[])];
    const available=point?nearby({...target,check:point},country).rows:[];
    const collect=terms=>{
      const keys=new Set(terms.map(normalized));
      const atPoint=available.filter(place=>(place.names||[place.name]).some(name=>keys.has(normalized(name))));
      const index=!point?namedPlaces(country,terms):[];
      const cited=verified?.place&&(verified.names||[]).some(name=>keys.has(normalized(name)))?[verified.place]:[];
      return [...new Map([...atPoint,...index,...cited].map(p=>[p.source+':'+p.id,p])).values()];
    };
    const language={TH:'th',KR:'ko',JP:'ja',TW:'zh-TW'}[country];
    const localScript={th:/[\u0e00-\u0e7f]/u,ko:/\p{Script=Hangul}/u,ja:/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,'zh-TW':/\p{Script=Han}/u}[language];
    return enrichDestination({names,language,search:collect,translate:translateNames,
      nativeNames:(verified?.names||[]).filter(name=>localScript?.test(name)),
      report:record=>onQuery({url:raw,country,sources,...record})});
  }
  async function autonomousIdentity(raw,target,country){
    const key=identityKey(target?.identity);
    if(!key||(!wikidataUserAgent&&!identityStore))return {status:'unsupported-identifier'};
    const result=await lookupIdentity(key,country);
    try{onQuery({url:raw,country,stage:'automatic-open-identity',identity:target.identity,terms:result.names||[],
      sources:['Wikidata P3749/P2888/P625',...(result.fallbackStatus||result.place?.linkedWikidata?['OpenStreetMap wikidata tag']:[])],status:result.status,fallbackStatus:result.fallbackStatus,matched:result.place?[result.place.id]:[]});}catch{}
    if(result.place&&!overlapsCountry(result.place,country))return {status:'source-country-conflict'};
    return result;
  }
  async function coordinatePosition(raw,resolved,target,country,address,lookupReason){
    if(!singlePlace(resolved))return pending('shared-list-not-single-place',false);
    const direct=explicitSharePoint(resolved);
    if(!direct&&!target){
      const reason=/^\/maps\/@\/data=.*!11m\d+/i.test(resolved.pathname)
        ?'shared-list-not-single-place':'no-explicit-destination-coordinate';
      return pending(reason,false);
    }
    const identity=identityKey(target?.identity);
    if(direct&&exactSharePreview)rememberIdentity(resolved,direct);
    if(!direct&&identity&&exactSharePreview)await prepareReferences();
    const alternatives=exactByIdentity.get(identity);
    const alias=exactSharePreview&&!direct&&alternatives?.size===1?[...alternatives.values()][0]:null;
    const verifiedRows=exactSharePreview?(vettedByIdentity.get(identity)||[]).filter(row=>row.country===country):[];
    const exact=direct||alias;
    if(exact){
      const lock=lockDestination(resolved,alias);
      if(lock){
        const result=publishLockedPosition(lock,{allowIsolatedPreview:exactSharePreview,
          bookmarkOrigin:bookmarkUrlPoints&&direct?(parse(raw)&&explicitSharePoint(parse(raw))?'submitted-url':'normal-url-redirect'):null,
          name:target?.names?.at(-1)||'',address:address||target?.address||'',
          level:verifiedRows.length===1&&verifiedRows[0].place?.level==='mall'||target?.names?.some(name=>/購物商場|購物中心|shopping (?:centre|center|mall)/iu.test(name))?'mall':'coordinate'});
        // In isolation, return the point immediately; metadata cannot delay or move it.
        // Production authorization block must not leak coordinates to other providers.
        if(result.status==='located'){
          const verified=verifiedRows.length===1?verifiedRows[0]:null;
          void supplement(raw,target,country,lock,verified).catch(()=>{});
        }
        return result;
      }
    }
    const autonomous=identity&&verifiedRows.length!==1?await autonomousIdentity(raw,target,country):null;
    const verified=verifiedRows.length===1?verifiedRows[0]:(autonomous?.place||autonomous?.names?.length)?{
      names:autonomous.names,place:autonomous.place,evidenceUrls:autonomous.place?.evidenceUrls||[autonomous.place?.sourceUrl].filter(Boolean)
    }:null;
    // A verified independent point is already sufficient; enrichment cannot block it.
    if(autonomous?.place){
      const result=publishIndependentPosition(autonomous.place,{allowIsolatedPreview:exactSharePreview});
      if(result){void supplement(raw,target,country,result.place,verified).catch(()=>{});return result;}
    }
    const independent=verified?.place;
    if(independent&&exactSharePreview){
      const result=publishIndependentPosition({...independent,previewOnly:true,source:independent.source+' · 獨立位置',destinationIdentity:identity},{allowIsolatedPreview:true});
      if(result){void supplement(raw,target,country,result.place,verified).catch(()=>{});return result;}
    }
    // Without a verified point the original/Thai search is supplementary only.
    // It may report candidates, but cannot turn them into a destination lock.
    void supplement(raw,target,country,null,verified).catch(()=>{});
    return pending(alternatives?.size>1?'same-identity-coordinates-conflict':lookupReason||'destination-coordinate-unverified',
      ['network','rate-limited','provider-unavailable'].includes(lookupReason)||autonomous?.status==='provider-unavailable'||autonomous?.fallbackStatus==='osm-identity-unavailable',
      {finalType:'google-maps-place',identityLookup:autonomous?.status,identityFallback:autonomous?.fallbackStatus});
  }
  const build = async (raw,country,address,name) => {
    const found = await targetFor(raw);
    if (found.result) return found.result;
    const target = mapTarget(found.url);
    if(target&&name)target.names=[...new Set([name,...target.names])];
    if(exactSharePreview||country==='TH')return coordinatePosition(raw,found.url,target,country,address,found.lookupReason);
    if(found.lookupReason==='verification'&&!explicitSharePoint(found.url))return pending('verification',false,{finalType:'google-maps-place'});
    if(target?.identity){
      const opened=await autonomousIdentity(raw,target,country);
      if(opened.place)return {status:'located',finalType:'google-maps-place',place:opened.place};
    }
    if (!target) return /\/maps\/place(?:\/|$)/.test(found.url.pathname) ? pending('place-name-unavailable') : {status:'non-map',reason:'not-a-place'};
    if (!supported.has(country)) return pending('area-unsupported',false,{finalType:'google-maps-place'});
    if (!target.names.length) return pending('place-name-unavailable',false,{finalType:'google-maps-place'});
    const malls=vettedMallMatches(venues,target,country);
    if (malls.length===1) {
      return {status:'located',finalType:'google-maps-place',place:malls[0].place};
    }
    if (!overlapsCountry(target.check,country)) return pending('destination-country-conflict',false,{finalType:'google-maps-place'});
    const byCoordinate=await coordinateFirst(target,country,address,raw,false);
    if(byCoordinate)return byCoordinate;
    const exactOsm=openStreetMapMatches(target,country,address).matches;
    if(exactOsm.length===1&&(!target.check||km(exactOsm[0],target.check)<=0.055)){
      return {status:'located',finalType:'google-maps-place',place:exactOsm[0]};
    }
    const keys = [...new Set(target.names.map(normalized))].filter(x => x.length >= 3);
    const matches = keys.map(key=>lookup?.all(country,key)||[]).find(rows=>rows.length)?.map(x=>JSON.parse(x.wire)) || [];
    const unique = [...new Map(matches.map(p => [p.id,p])).values()];
    if (!unique.length) {
      if (target.check) {
        const landmark = await lookupLandmark(target.names[0],country);
        if (landmark && km(landmark,target.check) <= (landmark.level==='mall'?0.16:0.075)) {
          return {status:'located',finalType:'google-maps-place',place:landmark};
        }
      }
      return pending('no-open-match',false,{finalType:'google-maps-place'});
    }
    if (unique.length >= 100) return pending('ambiguous-open-match');
    const observedAddress = address || target.address;
    const strong = observedAddress && unique.filter(p =>
      addressMatches(p.address,observedAddress,Boolean(address && target.check)));
    const candidates = strong?.length ? strong : unique;
    const selected = [...candidates].sort((a,b) => b.confidence-a.confidence)[0];
    if (candidates.some(p => km(p,selected)>0.025)) return pending('ambiguous-open-match');
    if (!target.check && !strong?.length) return pending('branch-unconfirmed');
    if (target.check && km(selected,target.check) > (/park|zoo|national|shopping_mall/.test(selected.category) ? 0.24 : 0.10)) return pending('open-position-conflict');
    const level = /(^|_)(shopping_mall|shopping_center|department_store)(_|$)/.test(selected.category) ? 'mall' : 'place';
    return {status:'located', finalType:'google-maps-place', place:{
      id:selected.id,name:selected.name,address:selected.address,region:selected.region,lat:selected.lat,lon:selected.lon,
      level,source:'Overture Places',release,licenses:selected.sources
    }};
  };
  return {
    async locate({url = '', country = '', address = '',name=''} = {}) {
      const parsed = parse(url);
      const key = JSON.stringify([parsed ? inputKey(parsed) : String(url).slice(0,4096),country, typeof address==='string'?address.slice(0,300):'']);
      const hit = cache.get(key);
      if (hit?.until > Date.now()) return hit.result;
      if (active.has(key)) return active.get(key);
      const task = build(url,country,typeof address==='string'?address.slice(0,300):'',typeof name==='string'?name.slice(0,300):'')
        .then(result => {
          if(result.status==='pending' && ['ambiguous-open-match','branch-unconfirmed','open-position-conflict'].includes(result.reason)) {
            result.finalType='google-maps-place';
          }
          if (!result.retryable) {
            if (cache.size >= 2000) cache.delete(cache.keys().next().value);
            cache.set(key,{result,until:Date.now()+(result.status==='located' ? 7*864e5 : 30*60e3)});
          }
          return result;
        }).finally(() => active.delete(key));
      active.set(key,task);
      return task;
    },
    async repair({url,country,address='',name=''}) {
      const found=await targetFor(url);
      if(found.result)return found.result;
      const target=mapTarget(found.url);
      if(target&&typeof name==='string'&&name)target.names=[...new Set([name.slice(0,300),...target.names])];
      if(exactSharePreview||country==='TH')return coordinatePosition(url,found.url,target,country,address,found.lookupReason);
      if(found.lookupReason==='verification'&&!explicitSharePoint(found.url))return pending('verification',false,{finalType:'google-maps-place'});
        if(target?.identity){
        const opened=await autonomousIdentity(url,target,country);
        if(opened.place)return {status:'located',finalType:'google-maps-place',place:opened.place};
      }
      if(!target?.names.length)return pending('no-complete-place-identity');
      if (!overlapsCountry(target.check,country)) return pending('destination-country-conflict');
      const evidence = publisherEvidence(url,found.url,target,country);
      const addresses = [...new Set(evidence.map(record=>record.address).filter(Boolean))];
      if (addresses.length > 1) return pending('official-branch-conflict');
      if (address && addresses.length && normalized(address)!==normalized(addresses[0]) &&
          !addressMatches(address,addresses[0]) && !similar(address,addresses[0])) return pending('official-branch-conflict');
      const verifiedAddress = address || addresses[0] || target.address;
      onQuery({url,country,stage:'publisher',terms:target.names,matched:evidence.map(record=>record.sourceUrl).filter(Boolean)});
      const linkedPublisherAddress=evidence.find(record=>record.identity===placeIdentifier(found.url) || record.mapUrl && parse(record.mapUrl) && inputKey(parse(record.mapUrl))===inputKey(parse(url)))?.address;
      const byCoordinate=await coordinateFirst(target,country,verifiedAddress,url,true,linkedPublisherAddress || target.address);
      if(byCoordinate)return byCoordinate;
      const mallMatches=mallAtAddress({...target,address:target.address||verifiedAddress},country);
      onQuery({url,country,stage:'open-venue',terms:target.address?[target.address]:[],matched:mallMatches.map(place=>place.id)});
      if (mallMatches.length > 1) return pending('independent-branch-conflict');
      if (mallMatches.length === 1 && (!target.check || km(mallMatches[0],target.check)<=0.24)) {
        return {status:'located',finalType:'google-maps-place',place:mallMatches[0]};
      }
      const published = evidence.filter(record=>record.source==='Taiwan Government Open Data');
      const officialPins = published.filter(record=>target.check &&
        (record.positionField==='NLSC lon/lat' || km(record,target.check)>0.001) && km(record,target.check)<=0.055)
        .map(record=>({...record,name:target.names[0]}));
      if (published.some(record=>target.check && km(record,target.check)>0.055)) {
        return pending('official-position-conflict');
      }
      const alternatives=[...new Set(evidence.flatMap(record=>[record.name,...(record.aliases||[])]).filter(Boolean))];
      const equivalentTarget={...target,names:[...target.names,...alternatives]};
      const open = openStreetMapMatches(equivalentTarget,country,verifiedAddress,true);
      const overture = retryOverture(equivalentTarget,country,verifiedAddress,evidence);
      onQuery({url,country,stage:'local-aliases',terms:equivalentTarget.names,
        romanized:localizedKeys(equivalentTarget.names),osmMatches:open.matches.map(place=>place.id),
        overtureMatches:overture.matches.map(place=>place.id)});
      const foundPins = [...open.matches,...overture.matches,...officialPins];
      if (overture.overflow || foundPins.some(place=>km(place,foundPins[0])>0.025)) {
        return pending('independent-branch-conflict');
      }
      if (foundPins.length) {
        const place = foundPins[0];
        const evidenceUrls = [...new Set([...(place.evidenceUrls||[]),...evidence.map(record=>record.sourceUrl)].filter(Boolean))];
        return {status:'located',finalType:'google-maps-place',place:{...place,evidenceUrls}};
      }
      // A URL-linked publisher or the destination's full civic address can establish the building.
      // A manually supplied address alone cannot confirm what the share link points to.
      const linkedAddress=evidence.find(record=>record.identity===placeIdentifier(found.url) ||
        record.mapUrl && parse(record.mapUrl) && inputKey(parse(record.mapUrl))===inputKey(parse(url)))?.address;
      const civicAddress=linkedAddress || target.address;
      const buildings=buildingAtAddress(civicAddress,country);
      if(buildings.length>1)return pending('independent-branch-conflict');
      if(buildings.length===1 && (!target.check || km(buildings[0],target.check)<=0.055)){
        const place={...buildings[0],evidenceUrls:[...new Set([...buildings[0].evidenceUrls,...evidence.map(record=>record.sourceUrl)].filter(Boolean))]};
        return {status:'located',finalType:'google-maps-place',place};
      }
      if(target.check) {
        const landmark=await lookupLandmark(target.names[0],country);
        if(landmark&&km(landmark,target.check)<0.055)return {status:'located',finalType:'google-maps-place',place:landmark};
      }
      if (published.length) return pending('official-coordinate-origin-unconfirmed');
      return pending(open.candidateCount||overture.candidateCount||evidence.length?
        'address-or-position-not-verified':'no-open-identity-match');
    },
    close:()=>db?.close()
  };
}

export async function inspectMapLink(raw,{fetcher=fetch}={}) {
  const found=await destination(raw,fetcher);
  if(found.result)return found.result;
  const target=mapTarget(found.url);
  const point=explicitSharePoint(found.url);
  if(point||target)return {status:'place',name:target?.names?.[0]||'',identity:target?.identity||'',
    canonicalIdentity:identityKey(target?.identity),address:target?.address||'',
    addressInUrl:Boolean(target?.address),destinationUrl:inputKey(found.url),
    explicitDestination:Boolean(point),...(point?{point}:{})};
  return {status:'unknown',reason:'no-single-destination'};
}
