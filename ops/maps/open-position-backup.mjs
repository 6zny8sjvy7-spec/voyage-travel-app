import {isSavablePlace} from './location-monitor.mjs';

// Entries are shared across URL aliases. Google preview responses are excluded.
export function verifiedIdentitySnapshot(entries){
  const output=new Map(), conflicts=new Set();
  for(const row of entries){
    if(!Array.isArray(row))continue;
    const [key,value]=row,place=value?.place;
    const match=/^(TH|KR|JP|TW):(\d{1,20}|place:[A-Za-z0-9_-]{8,300})$/.exec(key||'');
    const identity=match&&(match[2].startsWith('place:')?match[2]:'cid:'+match[2]);
    if(!identity||value?.previewOnly||place?.previewOnly||
      place?.source!=='Wikidata'||place.coordinateOrigin!=='independent-open-position'||
      place.destinationIdentity!==identity||!isSavablePlace(place))continue;
    const old=output.get(key)?.place;
    if(old&&(old.lat!==place.lat||old.lon!==place.lon))conflicts.add(key);
    output.set(key,value);
  }
  for(const key of conflicts)output.delete(key);
  return [...output.entries()];
}
