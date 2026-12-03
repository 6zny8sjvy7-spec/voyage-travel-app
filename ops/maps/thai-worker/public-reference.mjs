import {parse,isMaps,singlePlace,identityKey,placeIdentifier,explicitSharePoint,inputKey} from '../map-url.mjs';
import {validPoint,isSavablePlace} from '../destination-pin.mjs';
const identityOf=u=>identityKey(placeIdentifier(u));
const allowedIdentity=id=>/^(?:cid:\d{1,20}|place:[A-Za-z0-9_-]{8,300})$/.test(id||'');
const publisher='https://www.thailandtravel.or.jp';
const langCode=lang=>lang==='zh-TW'?'zh':lang;
const short=u=>u.hostname==='maps.app.goo.gl'&&/^\/[\w-]+\/?$/.test(u.pathname)||u.hostname==='goo.gl'&&/^\/maps\/[\w-]+\/?$/.test(u.pathname);
const pointKey=p=>JSON.stringify([p.lat,p.lon]);
const normalized=s=>String(s||'').normalize('NFKC').trim();
const slug=s=>/^[a-z0-9][a-z0-9 '&().,-]{3,130}$/i.test(s)?s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-+$/,''):'';
const validSource=u=>u?.origin===publisher||/^https:\/\/(?:en|zh|th|ko|ja)\.wikipedia\.org$/.test(u?.origin||'');
export async function retainedIdentity(db,identity,country){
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
export function referencePosition(identity,point,reference,name=''){
  if(!allowedIdentity(identity)||!validPoint(point)||reference.identity!==identity)return null;
  const publicSource=reference.kind==='public-reference';
  if(publicSource&&!validSource(parse(reference.publisherUrl)))return null;
  if(!publicSource&&reference.kind!=='cached-bookmark')return null;
  return {status:'located',final:true,finalType:'google-maps-place',
    recoveredFrom:publicSource?'verified-public-reference-v1':'verified-bookmark-cache-v1',
    reference:{...reference,verifiedAt:new Date().toISOString()},
    place:{id:identity,destinationIdentity:identity,name:normalized(name).slice(0,300),lat:point.lat,lon:point.lon,level:point.level==='mall'?'mall':'coordinate',source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'prior-verified-same-identity',positionPrecision:publicSource?'同地點公開參考網址明示座標':'同地點已驗證收藏座標',enrichment:'coordinate-only'}};
}
export async function publicReference({identity,name,country,language,languageOf,translate,fetcher=fetch,userAgent,originalUrl}){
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
