import {isMaps,singlePlace,placeIdentifier,identityKey} from '../map-url.mjs';
import {validPoint,isSavablePlace} from '../destination-pin.mjs';
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
const clean=s=>String(s||'').normalize('NFKC').trim();
const postalOf=s=>[...String(s||'').matchAll(/(?:^|[^\d])(\d{5})(?=[^\d]|$)/g)].at(-1)?.[1]||'';
const nameSet=row=>[...new Set([row.name,...(row.names||[])].map(clean).filter(Boolean))];
const literalIn=(text,needle)=>norm(needle).length>=4&&norm(text).includes(norm(needle));
export function destinationAddress(url,country){
  if(country!=='TH'||!url||!isMaps(url)||!singlePlace(url))return null;
  const identity=identityKey(placeIdentifier(url));if(!identity)return null;
  let title=url.searchParams.get('q')||url.searchParams.get('query')||'';
  if(!title)try{title=decodeURIComponent(url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1]||'').replaceAll('+',' ');}catch{return null;}
  const postal=postalOf(title);
  if(!postal||!/(?:กรุงเทพ|Bangkok|กรุงเทพมหานคร)/iu.test(title))return null;
  return {identity,title:clean(title),postal,country};
}
function civicMatch(text,address,aliases){
  const a=clean(address);if(!a)return false;
  const m=a.match(/^(\d+(?:[/-]\d+)*)[\s,]+(.+)$/u);
  if(!m)return false;
  const number=m[1],street=m[2];
  // Some Maps share titles split a compound civic number across the venue name,
  // e.g. "503 <name>, 505 ...". Preserve both exact endpoints, not an approximate
  // numeric range or a match against any interior number.
  const hasNumber=n=>new RegExp('(?:^|[^0-9/\\\\-])'+n.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&')+'(?=[^0-9/\\\\-]|$)','u').test(text);
  const pair=number.match(/^(\\d+)-(\\d+)$/);
  if(!hasNumber(number)&&!(pair&&hasNumber(pair[1])&&hasNumber(pair[2])))return false;
  const road=s=>norm(String(s).replace(/(?:ถนน|ถ\.|ซอย|ตรอก|(?:\b(?:road|rd|street|alley|soi)\b))/giu,''));
  const key=road(street);
  if(key.length<4)return false;
  // A road alias must originate from the supplied independently licensed street
  // index, not from a guessed or language-model generated coordinate.
  const roads=[street];
  for(const group of aliases||[]){if(group.some(x=>road(x)===key))roads.push(...group);}
  return roads.some(x=>{const k=road(x);return k.length>=4&&road(text).includes(k);});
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
export async function lookupAddressIndex(env,target,name){
  if(!target||!env.OPEN_PLACE_INDEX)return null;
  try{
    const url='https://open-place-index.voyage.internal/TH/'+target.postal+'.json';
    const r=await env.OPEN_PLACE_INDEX.fetch(url,{redirect:'manual',signal:AbortSignal.timeout(5000)});
    if(!r.ok)return {status:'provider-unavailable'};
    const rows=await r.json();
    if(!Array.isArray(rows)||rows.length>50000)return {status:'provider-unavailable'};
    return matchAddressIndex(target,name,rows);
  }catch{return {status:'provider-unavailable'};}
}
