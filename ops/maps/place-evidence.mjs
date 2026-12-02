// Local evidence matching. Romanized spellings generate candidates only.
export const localKey=value=>String(value||'').normalize('NFKD').toLowerCase().replaceAll('臺','台')
  .replace(/[^\p{L}\p{N}]/gu,'');
const thaiLetters=Object.fromEntries([
  ...Array.from('กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ').map((letter,i)=>[letter,
    'k kh kh kh kh kh ng ch ch ch s ch y d t th th th n d t th th th n b p ph f ph f ph m y r l w s s s h l o h'.split(' ')[i]]),
  ...Object.entries({'ะ':'a','า':'a','ั':'a','ำ':'am','ิ':'i','ี':'i','ึ':'ue','ื':'ue','ุ':'u','ู':'u','เ':'e','แ':'ae','โ':'o','ใ':'ai','ไ':'ai','ฤ':'rue'})
]);
const compactLatin=value=>value.toLowerCase().replace(/sh|ch/gu,'ch').replace(/[^a-z0-9]/gu,'');
export function romanKey(value) {
  const text=String(value||'').normalize('NFC');
  if (/[\u0e00-\u0e7f]/u.test(text)) return compactLatin([...text].map(c=>thaiLetters[c]??c).join(''));
  return compactLatin(text.normalize('NFKD'));
}

export function venueFromAddress(address) {
  // The floor/unit token is never treated as a civic house number.
  const parts=String(address||'').normalize('NFKC').match(
    /(?:^|[, ])(\d{1,2})\s*F\s*([A-Z0-9-]{1,12})[, ]+(?:อาคาร|building|mall)\s+(.+?)(?=\s+[A-Za-z][A-Za-z '-]*\s+(?:Rd\.?|Road|St\.?|Street)\b)/iu);
  if(!parts) return null;
  const offset=parts.index+parts[0].length;
  const street=address.slice(offset).split(',')[0].trim();
  const postal=address.match(/\b\d{5}(?!\d)/u)?.[0];
  return postal&&street ? {floor:parts[1]+'F',unit:parts[1]+'F'+parts[2],name:parts[3].trim(),street,postal} : null;
}
function streetKey(value) {
  return localKey(String(value||'').replace(/^ถนน\s*/u,'').replace(/\s+(?:road|rd\.?|street|st\.?)$/iu,''));
}
function venueNameMatches(candidate,expected){
  const number=expected.match(/\s+([0-9]{1,3})$/u)?.[1];
  if(number && candidate.match(/\s+([0-9]{1,3})$/u)?.[1]!==number)return false;
  const key=value=>romanKey(value.replace(/\s+[0-9]{1,3}$/u,''));
  return key(expected).length>=5 && key(candidate)===key(expected);
}
export function createVenueLookup(places,streets){
  const byPostal=new Map();
  for (const place of places){
    if(place.level!=='mall'||!place.postal||!place.street)continue;
    const key=place.country+':'+place.postal;
    if(!byPostal.has(key))byPostal.set(key,new Map());
    byPostal.get(key).set(place.id,place);
  }
  const equivalents=new Map();
  for(const street of streets){
    const keys=street.names.map(streetKey).filter(Boolean);
    for(const name of keys){
      const key=street.country+':'+name;
      if(!equivalents.has(key))equivalents.set(key,new Set());
      keys.forEach(k=>equivalents.get(key).add(k));
    }
  }
  return (target,country)=>{
    const venue=venueFromAddress(target.address);
    if(!venue)return [];
    const key=streetKey(venue.street);
    const accepted=equivalents.get(country+':'+key)||new Set([key]);
    return [...(byPostal.get(country+':'+venue.postal)?.values()||[])].filter(place=>
      accepted.has(streetKey(place.street)) && place.names.some(name=>
        localKey(name)===localKey(venue.name) || venueNameMatches(name,venue.name))).map(place=>({
        ...place, venueName:place.name, floor:venue.floor, unit:venue.unit, evidenceUrls:[place.sourceUrl],
        evidenceType:'venue-name-street-postal'
      }));
  };
}

export function localizedKeys(names) {
  return [...new Set(names.map(romanKey).filter(key=>key.length>=6))];
}

export function createBuildingLookup(places,streets) {
  const civic=new Map();
  for(const place of places){
    if(place.level!=='building' || !place.postal || !place.street || !place.house)continue;
    const key=[place.country,place.postal,place.house].join(':');
    if(!civic.has(key))civic.set(key,new Map());
    civic.get(key).set(place.id,place);
  }
  const streetPairs=new Map();
  for(const row of streets){
    const names=row.names.map(streetKey);
    for(const name of names){
      const key=row.country+':'+name;
      if(!streetPairs.has(key))streetPairs.set(key,new Set([name]));
      names.forEach(alias=>streetPairs.get(key).add(alias));
    }
  }
  return (address,country)=>{
    const parts=String(address||'').normalize('NFKC').match(/^(\d+(?:\/\d+)?)\s+([^,]+),.+?\b(\d{5})(?!\d)/u);
    if(!parts)return [];
    const key=streetKey(parts[2]);
    const equivalents=streetPairs.get(country+':'+key)||new Set([key]);
    return [...(civic.get([country,parts[3],parts[1]].join(':'))?.values()||[])]
      .filter(place=>equivalents.has(streetKey(place.street)))
      .map(place=>({...place,evidenceUrls:[place.sourceUrl],evidenceType:'civic-house-street-postal'}));
  };
}
