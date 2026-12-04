import {isMaps,singlePlace,placeIdentifier,identityKey} from '../map-url.mjs';
import {validPoint,isSavablePlace} from '../destination-pin.mjs';
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
const clean=s=>String(s||'').normalize('NFKC').trim();
const postalOf=s=>[...String(s||'').matchAll(/(?:^|[^\d])(\d{5})(?=[^\d]|$)/g)].at(-1)?.[1]||'';
const nameSet=row=>[...new Set([row.name,...(row.names||[])].map(clean).filter(Boolean))];
const literalIn=(text,needle)=>norm(needle).length>=4&&norm(text).includes(norm(needle));
// A card's independently matched address is not proof of its Google identifier.
// Preserve the complete original destination label, including its branch.
// Do not reduce a bilingual branch name to an unrelated chain name.
export function originalDestinationName(url){
  if(!url||!isMaps(url)||!singlePlace(url))return '';
  const q=clean(url.searchParams.get('q')||url.searchParams.get('query'));
  if(q&&!/^place_id:/i.test(q)&&!/^[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d+(?:\.\d+)?$/.test(q))return q.slice(0,300);
  try{return clean(decodeURIComponent(url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1]||'').replaceAll('+',' ')).slice(0,300)}catch{return ''}
}
export function submittedAddress(name,address,country){
  if(country!=='TH'||!clean(name)||!clean(address))return null;
  const postal=postalOf(address);
  if(!postal||!/(?:กรุงเทพ|Bangkok|กรุงเทพมหานคร)/iu.test(address))return null;
  if(!/(?:^|[^\d])\d{1,7}(?:[/-]\d+)*\s+\p{L}/u.test(address))return null;
  return {title:clean(name)+', '+clean(address),postal,country};
}
export function destinationAddress(url,country){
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
export function localQueryTerms(target){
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
export function matchLocalAddressIndex(target,rows,localName,localRoad){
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
export function matchNestedRetailVenue(target,rows){
  const matches=rows.map(r=>nestedRetailVenue(r,target)).filter(Boolean);
  const unique=new Map(matches.map(r=>[r.id,r]));
  if(unique.size!==1)return {status:unique.size?'identity-conflict':'no-address-match'};
  return {status:'verified-independent-address',place:[...unique.values()][0]};
}
export function matchAddressIndex(target,name,rows,aliases=[]){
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
export function civicShardPaths(target){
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
export function explicitVenueNames(target){
  if(!target)return [];
  const title=clean(target.title);
  const names=[...title.matchAll(/(?:\s+[-–—]\s+|\s+@\s*|\s+(?:at|inside)\s+)([^,]{3,100})/giu)].map(m=>clean(m[1]));
  // Only venue labels explicitly separated from the store, never fuzzy
  // substrings of an arbitrary business name.
  return [...new Set(names.filter(n=>norm(n).length>=5&&norm(n).length<=100))].slice(0,3);
}
// A mall with a matching exact civic address can be accepted without
// knowing the tenant's name. A neighboring mall or a street center cannot.
export function matchVenueLayer(target,rows){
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
export async function matchPremiseLayer(target,rows,translate){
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
export function matchOfflineStreetAliases(target,name,rows,aliases){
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
export async function lookupAddressIndex(env,target,name,translate){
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

/* Read bounded exact-name shards derived solely from the same licensed public index.
   Names with multiple genuinely different positions are not guessed. */
export async function lookupBookmarkName(env,{name,address,country,translate,nativeNames=[]}){
  if(country!=='TH'||!env.OPEN_PLACE_INDEX||!clean(name))return null;
  const terms=[...new Set([name,...nativeNames].map(clean).filter(Boolean))].slice(0,4);
  const postal=postalOf(address),full=submittedAddress(name,address,country);
  async function find(values){
    const keys=[...new Set(values.map(norm).filter(k=>k.length>=4))];
    const rows=[];
    for(const key of keys){
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)));
      const shard=Array.from(hash.slice(0,2),x=>x.toString(16).padStart(2,'0')).join('').slice(0,3);
      const r=await env.OPEN_PLACE_INDEX.fetch('https://open-place-index.voyage.internal/TH/names/'+shard+'.json',{signal:AbortSignal.timeout(3500),redirect:'manual'});
      if(r.status===404)continue;if(!r.ok)throw Error('name index unavailable');
      const data=await r.json();if(!Array.isArray(data)||data.length>10000)throw Error('name index malformed');
      rows.push(...data.filter(p=>p.country===country&&p.level!=='building'&&!p.closed&&validPoint(p)&&isSavablePlace(p)&&nameSet(p).some(n=>norm(n)===key)&&(!postal||!p.postal||p.postal===postal)&&(!full||civicMatch(full.title,p.address,[]))));
    }
    const unique=[...new Map(rows.map(r=>[r.source+':'+r.id,r])).values()];
    if(unique.length!==1)return {status:unique.length?'identity-conflict':'no-name-match'};
    const {names,confidence,postal:sourcePostal,country:sourceCountry,closed,...place}=unique[0];
    return {status:'verified-independent-name',place:{...place,matchEvidence:'independent-exact-name',positionPrecision:'獨立開放資料同名位置（非 Google 原始座標）'}};
  }
  try{
    const original=await find(terms);if(original.status!=='no-name-match')return original;
    if(typeof translate==='function'){
      let localized=[];try{localized=await translate({names:terms});}catch{}
      if(localized.length)return await find(localized);
    }
    return original;
  }catch{return {status:'provider-unavailable'};}
}
