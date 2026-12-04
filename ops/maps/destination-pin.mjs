import {explicitSharePoint, identityKey, placeIdentifier, inputKey, singlePlace} from './map-url.mjs';

// Shared immutable destination lock. Authorization is a publication decision,
// never a reason to substitute a nearby POI or mutate the destination point.
export const validPoint=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p?.lon)&&Math.abs(p.lon)<=180;
export function lockDestination(url, verifiedAlias=null){
  if(!singlePlace(url))return null;
  const direct=explicitSharePoint(url);
  const point=direct||verifiedAlias;
  if(!validPoint(point))return null;
  return Object.freeze({lat:point.lat,lon:point.lon,id:identityKey(placeIdentifier(url))||inputKey(url),
    destinationIdentity:identityKey(placeIdentifier(url))||undefined,
    coordinateOrigin:direct?'google-share-url':'google-same-identity'});
}
export function publishLockedPosition(lock,{allowIsolatedPreview=false,bookmarkOrigin=null,name='',address='',level='coordinate'}={}){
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
export async function enrichDestination({names=[],language='th',search,translate,nativeNames=[],report=(_row)=>{}}){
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
export function publishIndependentPosition(place,{allowIsolatedPreview=false}={}){
  if(!validPoint(place)||place.previewOnly&&!allowIsolatedPreview||!place.previewOnly&&!isSavablePlace(place))return null;
  return {status:'located',final:true,finalType:'google-maps-place',previewOnly:place.previewOnly===true,
    place:{...place,previewOnly:place.previewOnly===true,coordinateOrigin:'independent-open-position'}};
}

const acceptedLicenses=new Set(['CC0-1.0','CDLA-Permissive-2.0','Apache-2.0','MIT','ODbL-1.0','TW-OGL-1.0']);
const sources=new Set(['Overture Places','Wikidata','OpenStreetMap','Taiwan Government Open Data']);

export function isSavablePlace(place) {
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
