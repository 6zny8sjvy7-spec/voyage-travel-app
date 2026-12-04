(() => {
  'use strict';
  const service=window.VoyageLocation;
  const endpoint=service?.endpoint;
  const U = window.VoyageUI;
  if(!U)return;
  async function resolverHeaders(){
    const headers={'Content-Type':'application/json'};
    if(service?.activity){
      const token=await window.VoyageLocationToken?.();
      if(token)headers.Authorization='Bearer '+token;
    }
    return headers;
  }

  const origin = document.baseURI;
  const styleUrl=new URL('voyage-collection-map.css',origin);
  const version=document.querySelector('meta[name="voyage-release"]')?.content;
  if(version)styleUrl.searchParams.set('v',version);
  const style = Object.assign(document.createElement('link'), {rel:'stylesheet',href:styleUrl.href});
  document.head.append(style);
  const labels = {loading:'定位中…', pending:'網址待確認', 'non-map':'分享連結 · 未釘選', unknown:'網址待確認', missing:'未提供地圖網址'};
  const reasonLabels={
    'shared-list-not-single-place':'這是地圖清單，請改貼單一地點',
    'no-explicit-destination-coordinate':'尚未取得目的地座標',
    'location-service-unconfigured':'定位服務尚未配置；原始收藏連結仍可開啟',
    'background-check':'定位服務正持續查證目的地',
    'google-coordinate-license-unverified':'已確認目的地座標，第三方底圖使用授權待確認',
    'invalid-url':'網址解析失敗，請確認 Google Maps 連結',
    'unexpected-redirect':'網址轉址失敗，請確認 Google Maps 連結',
    'unsafe-redirect':'網址轉址失敗，請確認 Google Maps 連結',
    'redirect-limit':'網址無法完成轉址，請確認 Google Maps 連結',
    'share-destination-unconfirmed':'無法確認分享網址目的地',
    'authentication-required':'定位服務需要有效登入',
    'rate-limited':'定位服務暫時達到用量限制',
    'browser-rate-limit':'瀏覽器啟動間隔限制，依回傳可用時間重試',
    'browser-daily-cap':'Cloudflare 今日瀏覽器用量已達上限，台灣時間早上 8 點重置',
    'browser-local-daily-cap':'本機安全額度帳本已達預留上限，非帳號實際用量',
    'browser-navigation-timeout':'地點網頁載入逾時，未取得座標',
    'browser-navigation-error':'地點網頁載入錯誤',
    'browser-script-error':'瀏覽器腳本執行錯誤',
    'browser-script-timeout':'瀏覽器腳本執行逾時',
    'browser-quota-or-wait':'瀏覽器免費額度或啟動間隔限制，稍後自動重試',
    'browser-quota-unavailable':'瀏覽器額度帳本暫時無法讀寫',
    'browser-limit-unverified':'瀏覽器服務未回傳有效額度資訊',
    'browser-provider-denied':'Cloudflare 瀏覽器服務拒絕請求，非店家網址錯誤',
    'browser-provider-unavailable':'Cloudflare 瀏覽器暫時無法啟動或執行',
    'browser-close-unconfirmed':'瀏覽器關閉狀態未確認',
    'browser-destination-unverified':'瀏覽器未能確認目的地座標',
    'no-redirect':'短網址無法開啟，可更換 Google Maps 網址',
    'destination-coordinate-unverified':'尚缺同一地點的座標證據',
    'same-identity-coordinates-conflict':'同一地點的座標來源有差異',
    'identity-conflict':'公開資料的同一識別碼有多組位置',
    'identity-not-indexed':'公開資料尚未收錄此地點識別碼',
    'identity-no-coordinate':'已確認地點身分，公開資料尚無座標',
    'unsupported-identifier':'此類地點識別碼尚未取得可靠座標',
    'provider-unavailable':'定位來源暫時無法連線',
    'verification':'Google 暫時要求驗證，並不表示你貼錯網址；定位服務將保留原連結',
    network:'暫時無網路或定位服務無法連線'
  };
  function statusLabel(value){
    if(value.place)return '已定位';
    if(['browser-daily-cap','browser-local-daily-cap'].includes(value.reason))return '今日定位額度暫停';
    if(['browser-rate-limit','browser-quota-or-wait'].includes(value.reason))return '等待瀏覽器';
    if(String(value.reason||'').startsWith('browser-')||['network','provider-unavailable','rate-limited','authentication-required','verification'].includes(value.reason))return '待重新定位';
    if(value.reason==='google-coordinate-license-unverified'||value.reason==='location-service-unconfigured')return '定位服務待確認';
    if(value.reason==='background-check'||value.status==='loading')return '定位中…';
    if(value.reason==='destination-coordinate-unverified'||value.reason==='no-explicit-destination-coordinate')return '尚未取得座標';
    return labels[value.status]||'待定位';
  }
  function statusDetail(value){
    return ['pending','unknown'].includes(value.status)?reasonLabels[value.reason]||reasonLabels[value.identityLookup]||'尚未取得目的地座標':'';
  }
  const countryNames = {泰國:'TH',韓國:'KR',日本:'JP',台灣:'TW',臺灣:'TW',Thailand:'TH',Japan:'JP',Korea:'KR',Taiwan:'TW'};
  const results = new Map();
  const queue = [];
  const itemRequests = new Map();
  const panels = new Set();
  const scannedTrips = new WeakSet();
  let active = 0;
  let mapAssets;
  const link = item => item.sourceCollection ? (item.mapUrl || item.url || '') : (typeof item.url === 'string' ? item.url : item.mapUrl || '');
  const country = trip => String(trip.countryCode || countryNames[trip.country] || '').toUpperCase();
  const positionKey = (trip,item) => JSON.stringify([country(trip),link(item)]);
  const requestKey = (trip,item) => JSON.stringify([country(trip),link(item),String(item.name||'').trim(),String(item.address||'').trim()]);
  const storageKey=key=>'voyage-open-position-v1:'+key;
  function verifiedRecovery(value){
    if(value?.recoveredFrom==='v83-20261130')return true;
    const p=value?.place,ref=value?.reference;
    // Independently licensed positions verified against a previously resolved
    // original URL may be restored from the existing member-scoped registry.
    // Preserve independent provenance, not Google's coordinate provenance.
    if(value?.recoveredFrom==='verified-independent-address-v1'){
      return p?.source==='Overture Places'&&p.bookmarkOrigin==='prior-verified-same-identity'&&
        ref?.kind==='independent-address'&&ref.identity===p.destinationIdentity&&
        /^(?:cid:\d{1,20}|place:[A-Za-z0-9_-]{8,300})$/.test(ref.identity||'')&&
        ref.sourceId===p.id&&ref.sourceUrl===p.sourceUrl&&
        /^https:\/\/explore\.overturemaps\.org\/places\/[a-z0-9-]+$/.test(p.sourceUrl||'')&&
        ['name-civic-postal','local-name-civic-postal','reverse-street-civic-postal','offline-street-alias-civic-postal'].includes(p.matchEvidence)&&
        Number.isFinite(Date.parse(ref.verifiedAt));
    }
    if(p?.bookmarkOrigin!=='prior-verified-same-identity'||!ref||ref.identity!==p.destinationIdentity||p.id!==ref.identity||!/^(?:cid:\d{1,20}|place:[A-Za-z0-9_-]{8,300})$/.test(ref.identity))return false;
    if(value?.recoveredFrom==='verified-bookmark-cache-v1')return ref.kind==='cached-bookmark'&&Number.isFinite(Date.parse(ref.verifiedAt));
    if(value?.recoveredFrom!=='verified-public-reference-v1')return false;
    try{const u=new URL(ref.publisherUrl);return u.protocol==='https:'&&!u.username&&!u.password&&!!u.hostname&&Number.isFinite(Date.parse(ref.verifiedAt));}catch{return false;}
  }
  function savable(value){
    if(value?.status!=='located'||value.previewOnly||value.place?.previewOnly)return false;
    const p=value.place;
    if(!p||!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lon)||Math.abs(p.lon)>180)return false;
    if(p.source==='收藏網址座標')return typeof p.id==='string'&&p.id.length>0&&p.coordinateOrigin==='bookmark-url-point'&&(['submitted-url','normal-url-redirect','browser-resolved-url'].includes(p.bookmarkOrigin)||(['prior-verified-redirect','prior-verified-same-identity'].includes(p.bookmarkOrigin)&&verifiedRecovery(value)));
    const policy={
      Wikidata:['CC0-1.0'],OpenStreetMap:['ODbL-1.0'],'Taiwan Government Open Data':['TW-OGL-1.0'],
      'Overture Places':['CC0-1.0','CDLA-Permissive-2.0','ODbL-1.0','Apache-2.0','MIT']
    };
    const licenses=Object.hasOwn(policy,p.source)?policy[p.source]:[];
    return Array.isArray(p.licenses)&&p.licenses.length>0&&p.licenses.every(row=>Array.isArray(row)&&licenses.includes(row[1]));
  }
  function storedResult(key){
    try{
      const value=JSON.parse(localStorage.getItem(storageKey(key)));
      if(savable(value))return value;
    }catch{}
    return null;
  }
  const make = (tag,text) => Object.assign(document.createElement(tag),{textContent:text||''});
  function button(text,fn) {
    const b = make('button',text);
    b.type = 'button';
    b.className = 'secondary';
    b.onclick = fn;
    return b;
  }
  const asset = () => mapAssets ||= new Promise((resolve,reject) => {
    if (window.maplibregl) return resolve(window.maplibregl);
    const css = Object.assign(document.createElement('link'),{rel:'stylesheet',href:new URL('maplibre-gl.css',origin).href});
    const script = Object.assign(document.createElement('script'),{src:new URL('maplibre-gl.js',origin).href});
    script.onload = () => resolve(window.maplibregl);
    script.onerror = error=>{mapAssets=undefined;script.remove();css.remove();reject(error);};
    document.head.append(css,script);
  });
  function localLinkStatus(raw){
    if(!raw)return {status:'missing'};
    let u;try{u=new URL(raw);}catch{return {status:'unknown',reason:'invalid-url'};}
    if(u.protocol!=='https:'||u.username||u.password||u.port)return {status:'unknown',reason:'invalid-url'};
    const mapsHost=/^(?:(?:www|maps)\.)?google\.(?:com|co\.th|co\.jp|co\.kr|com\.tw)$/u.test(u.hostname);
    const shortMap=u.hostname==='maps.app.goo.gl'||u.hostname==='share.google'||u.hostname==='goo.gl'&&u.pathname.startsWith('/maps/');
    if(!shortMap&&!(mapsHost&&(/^\/(?:maps|sorry)(?:\/|$)/.test(u.pathname)||u.hostname.startsWith('maps.google.')&&u.pathname==='/')))return {status:'non-map'};
    return null;
  }
  // Position and optional enrichment are different things. A translated name
  // or nearby POI may describe a bookmark, but must never move its verified pin.
  function displayPosition(value,item){
    return value;
  }
  const geo = (trip,item) => localLinkStatus(link(item)) || displayPosition(results.get(requestKey(trip,item))?.value,item) || {status:'loading'};
  const needsLookup=entry=>entry.value.status!=='located'||entry.value.enrichmentPending===true;
  function sameBase(a,b){return savable(a)&&savable(b)&&a.place.id===b.place.id&&a.place.lat===b.place.lat&&a.place.lon===b.place.lon;}
  function mergeLocation(previous,next){
    if(previous?.status!=='located')return next;
    if(!sameBase(previous,next))return previous;
    // A late preliminary/cache response cannot downgrade a completed match.
    if(previous.matchedPlace&&!next.matchedPlace||previous.enrichmentPending===false&&next.enrichmentPending===true)return previous;
    return next;
  }
  const safe = value => {
    try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; }
    catch { return ''; }
  };
  const anchor = (url,text) => Object.assign(make('a',text),{href:url,rel:'noopener noreferrer',target:'_blank'});
  const levelLabel=level=>({mall:'商場位置',building:'建物位置',landmark:'景點位置',place:'店家位置',coordinate:'收藏座標'})[level]||'已定位';
  function originalLinkLabel(original) {
    const {hostname,pathname}=new URL(original);
    return /^(?:maps\.app\.goo\.gl|maps\.google\.[a-z.]+)$/u.test(hostname) ||
      /^(?:www\.)?google\.[a-z.]+$/u.test(hostname)&&pathname.startsWith('/maps')
      ?'在 Google Maps 開啟原始收藏':'開啟原始連結';
  }
  const collectionType=(item,collection,place)=>{
    if(collection==='foodWishlist'||item.type==='food')return 'food';
    if(place?.level==='mall'||item.kind==='shopping'||item.type==='shopping'||
      /購物|香水|香氛|伴手禮|女裝|墨鏡|睡衣|百貨|商場|shopping|perfume/i.test(item.name||''))return 'shopping';
    return 'sight';
  };
  const typeLabels={food:'美食',shopping:'購物',sight:'景點'};
  const eventCount=U.collectionScheduledCount;
  let brightStyle;
  const loadBright=()=>brightStyle ||= fetch('https://tiles.openfreemap.org/styles/bright',{signal:AbortSignal.timeout(8000)})
    .then(r=>{if(!r.ok)throw Error('Bright style unavailable');return r.json();})
    .then(style=>{
      const major=/motorway|trunk|primary/;
      for(const layer of style.layers){
        if(layer.type==='line'&&layer['source-layer']==='transportation'&&/^(highway|bridge|tunnel)-/.test(layer.id)){
          const casing=layer.id.endsWith('-casing');
          layer.paint['line-color']=casing?(major.test(layer.id)?'#c6ced9':'#e0e6ed'):(major.test(layer.id)?'#fcfdff':'#ffffff');
        }
        if(layer.id.startsWith('landuse-'))layer.paint['fill-opacity']=0.35;
        if(layer.id==='water')layer.paint['fill-color']='#b7d8e9';
        if(layer.id==='park')layer.paint['fill-color']='#d9eadc';
        if(layer.id.startsWith('poi_r')){
          layer.filter=['all',layer.filter,['any',
            ['match',['get','subclass'],['mall','park','museum','attraction','monument','zoo','theme_park','viewpoint','stadium','garden','castle'],true,false],
            ['match',['get','class'],['park','attraction','museum','stadium'],true,false]]];
        }
        if(/^highway-name-(?:path|minor)$/.test(layer.id))layer.layout.visibility='none';
      }
      return style;
    }).catch(error=>{brightStyle=null;throw error;});
  const pinShapes={
    food:'M3 2v5a2 2 0 0 0 4 0V2M5 2v12m7-12c-2 2-2 5-2 7h2m0-7v12',
    shopping:'M3 5h10l1 9H2l1-9Zm3 1V4a2 2 0 0 1 4 0v2',
    sight:'m8 1 2.1 4.5L15 6l-3.5 3.5.8 4.9L8 12l-4.3 2.4.8-4.9L1 6l4.9-.5L8 1Z'
  };
  function pinIcon(type){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 16 16');
    svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',pinShapes[type]);
    svg.append(path);
    return svg;
  }
  function venueText(place){
    return [place?.venueName,place?.floor,place?.unit ? '櫃位 '+place.unit : ''].filter(Boolean).join(' · ');
  }

  function clock() {
    for (const panel of panels) {
      if (!panel.node.isConnected) {panel.destroy();panels.delete(panel);}
      else panel.redraw();
    }
  }
  // Restore only exact prior verified bookmarks for the current shared trip.
  // This is separate from travel payloads and the normal resolver.
  const recoveryStates=new Map();
  const collectionItems=t=>[...(t.foodWishlist||[]),...(t.ideaPlaces||[]),...(t.days||[]).flat()];
  function recoveryCanonical(raw){
    try{const u=new URL(raw);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='maps.app.goo.gl'&&/^\/[A-Za-z0-9_-]+$/.test(u.pathname))return u.origin+u.pathname;}catch{}
    return null;
  }
  async function recoveryHash(raw){
    const u=recoveryCanonical(raw);if(!u)return null;
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u))),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function recoverTripPins(trip,records){
    const isCurrent=()=>U.current()?.cloudId===trip.cloudId&&country(U.current())===country(trip);
    if(!trip.cloudId||!Array.isArray(records)||!isCurrent())return 0;
    const valid=new Map(records.filter(r=>/^[a-f0-9]{64}$/.test(r.url_hash)&&savable(r.result)&&verifiedRecovery(r.result)).map(r=>[r.url_hash,r.result]));
    if(!valid.size)return 0;
    let count=0;
    for(const item of collectionItems(U.current())){
      const key=requestKey(trip,item),shared=positionKey(trip,item);
      if(results.get(key)?.value.status==='located')continue;
      const recovered=valid.get(await recoveryHash(link(item)));
      if(!recovered||!isCurrent()||!collectionItems(U.current()).some(i=>requestKey(U.current(),i)===key))continue;
      const current=results.get(key);
      if(current?.value.status==='located')continue;
      const value=storedResult(shared)||{...recovered,place:{...recovered.place}};
      const entry=current||{key,positionKey:shared};entry.value=value;entry.nextCheck=0;
      results.set(key,entry);
      try{localStorage.setItem(storageKey(shared),JSON.stringify(value));}catch{}
      for(const other of results.values())if(other.positionKey===shared&&other.value.status!=='located'){other.value=value;other.nextCheck=0;}
      count++;
    }
    if(count)clock();
    return count;
  }
  function loadRecovery(trip){
    if(!trip?.cloudId||navigator.onLine===false||!window.VoyageVerifiedBookmarkRecovery||!globalThis.crypto?.subtle)return;
    const key=JSON.stringify([trip.cloudId,country(trip)]),state=recoveryStates.get(key);
    if(state?.records&&state.refreshAt>Date.now()){return recoverTripPins(trip,state.records).catch(()=>{});}
    if(state?.inFlight||state?.retryAt>Date.now())return;
    const next={inFlight:true};recoveryStates.set(key,next);
    return Promise.resolve().then(()=>window.VoyageVerifiedBookmarkRecovery(trip.cloudId,country(trip))).then(records=>{
      if(!Array.isArray(records))throw Error('invalid recovery response');
      next.records=records;next.refreshAt=Date.now()+60000;return recoverTripPins(trip,records);
    }).catch(()=>{next.retryAt=Date.now()+30000;}).finally(()=>{next.inFlight=false;});
  }

  // Synchronous local decoding of explicit user-submitted destination coordinates.
  // Identical parsing rules to ops/maps/map-url.mjs; no network or camera-center guess.
  const submittedPoint=(()=>{
const hosts = new Set([
  'google.com','www.google.com','maps.google.com','www.google.co.th','maps.google.co.th',
  'www.google.co.jp','maps.google.co.jp','www.google.co.kr','maps.google.co.kr',
  'www.google.com.tw','maps.google.com.tw'
]);
function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
}
function isMaps(url) {
  return hosts.has(url.hostname) && (/^\/maps(?:\/|$)/.test(url.pathname) || (url.hostname.startsWith('maps.google.') && url.pathname === '/'));
}
function inputKey(url) {
  const u = new URL(url);
  for (const key of [...u.searchParams.keys()]) {
    if (/^(g_st|g_ep|skid|entry|hl|lucs|shh|utm_.+)$/i.test(key)) u.searchParams.delete(key);
  }
  u.hash = '';
  return u.href;
}

function singlePlace(url){
  return !/\/maps\/(?:dir|embed)(?:\/|$)/.test(url.pathname) &&
    !url.searchParams.has('origin') && !url.searchParams.has('waypoints') &&
    !/^\/maps\/@\/data=.*!11m\d+/i.test(url.pathname);
}

function placeIdentifier(url) {
  const cid=url.searchParams.get('cid');
  const wrapped=['q','query'].map(k=>/^place_id:([\w-]{8,})$/.exec(url.searchParams.get(k)||'')?.[1]).find(Boolean);
  const fromQuery=['ftid','query_place_id','place_id'].map(k=>url.searchParams.get(k)).find(x=>/^[\w:-]{8,}$/.test(x||''))||
    wrapped||(/^\d{1,20}$/.test(cid||'')?cid:'');
  if(fromQuery)return fromQuery;
  try {
    return decodeURIComponent(url.pathname).match(/!1s([\w:-]{8,})(?:!|$)/)?.[1]||'';
  }catch{return '';}
}

function identityKey(raw) {
  if (!raw) return '';
  const feature=/^0x[0-9a-f]+:(0x[0-9a-f]+)$/i.exec(raw);
  if(feature)return 'cid:'+BigInt(feature[1]).toString();
  if(/^\d{1,20}$/.test(raw))return 'cid:'+BigInt(raw).toString();
  return 'place:'+raw;
}

// The exact destination is independent of the optional business metadata.
function explicitSharePoint(url) {
  if (!isMaps(url) || !singlePlace(url)) return null;
  let path;
  try{path=decodeURIComponent(url.pathname);}catch{return null;}
  // Never use @ camera coordinates or ambiguous multi-point URLs.
  const matches=[...path.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  const feature=/!1s[\w:-]{8,}(?:!|$)/.exec(path);
  // Some shared pages include a dropped pin before the actual place record.
  if(matches.length===1&&feature&&matches[0].index<feature.index)return null;
  const q=url.searchParams.get('query')||url.searchParams.get('q')||'';
  const query=q.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  const m=matches.length===1&&/\/maps\/place(?:\/|$)/.test(path)?matches[0]:matches.length===0&&!placeIdentifier(url)?query:null;
  if(!m)return null;
  const lat=Number(m[1]),lon=Number(m[2]);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat,lon}:null;
}

    return (raw)=>{const u=parse(raw);if(!u)return null;const p=explicitSharePoint(u);if(!p)return null;const id=identityKey(placeIdentifier(u));return {status:'located',final:true,finalType:'google-maps-place',place:{...p,id:id||inputKey(u),destinationIdentity:id||undefined,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'submitted-url',positionPrecision:'網址明示目的地（原始數值）',level:'coordinate',enrichment:'coordinate-only'}};};
  })();
  function schedule(trip,item) {
    const key = requestKey(trip,item);
    const shared=positionKey(trip,item);
    const identity=item.id?JSON.stringify([trip.id||trip.cloudId||'',item.sourceCollection||'',item.id]):null;
    const previous=identity?itemRequests.get(identity):undefined;
    if(identity)itemRequests.set(identity,key);
    if(localLinkStatus(link(item)))return;
    const old=results.get(key);
    // Re-editing to a previously unsuccessful URL gets a new attempt, without
    // invalidating any confirmed or currently running result shared by other cards.
    if(old&&previous!==undefined&&previous!==key&&old.value.status!=='located'&&old.value.status!=='loading'&&!old.inFlight)results.delete(key);
    if (results.has(key)) return;
    const confirmed=[...results.values()].find(entry=>entry.positionKey===shared&&entry.value.status==='located');
    const saved=confirmed?.value||storedResult(shared);
    if(saved&&!saved.enrichmentPending){results.set(key,{value:saved,positionKey:shared});return;}
    if(!saved){
      const direct=submittedPoint(link(item));
      if(direct&&savable(direct)){
        results.set(key,{value:direct,positionKey:shared});
        try{localStorage.setItem(storageKey(shared),JSON.stringify(direct));}catch{}
        return;
      }
    }
    if(!endpoint){results.set(key,{value:saved||{status:'pending',reason:'location-service-unconfigured'},positionKey:shared});return;}
    const request = {url:link(item),country:country(trip),name:item.name||'',address:item.address||'',recheck:previous!==undefined&&previous!==key};
    const priority=previous!==undefined||scannedTrips.has(trip);
    const entry = {priority,value:saved||{status:'loading'},request,tries:0,key,positionKey:shared};
    results.set(key,entry);
    if(priority)queue.unshift(entry);
    else queue.push(entry);
    run();
  }
  function isLive(entry){
    const current=U.current?.();
    if(!current)return false;
    const items=[...(current.foodWishlist||[]),...(current.ideaPlaces||[]),...(current.days||[]).flat()];
    return items.some(item=>requestKey(current,item)===entry.key);
  }
  function run() {
    if (navigator.onLine === false) return;
    while (queue.length && active<1) {
      const entry = queue.shift();
      if(entry.inFlight||!needsLookup(entry))continue;
       if([...results.values()].some(other=>other!==entry&&other.positionKey===entry.positionKey&&other.inFlight)){queue.push(entry);break;}
      // A queued item may belong to a trip which is no longer active. Do not
      // leave a permanent loading entry; a later visit must enqueue it again.
      if(!isLive(entry)){if(results.get(entry.key)===entry)results.delete(entry.key);continue;}
      active++;
      entry.priority=false;
      entry.tries++;
      entry.inFlight=true;entry.nextCheck=0;
      resolverHeaders().then(headers=>fetch(endpoint,{
        method:'POST',headers,body:JSON.stringify({...entry.request,recheck:entry.tries===1&&entry.request.recheck}),
        signal:AbortSignal.timeout(70000),credentials:'same-origin'
      })).then(r=>r.json()).then(value=>{
        if(entry.value.status==='located'&&!sameBase(entry.value,value))return;
        // A production UI must not render a preview-only or invalid point.
        if(value.status==='located'&&(!window.VOYAGE_MAP_QA&&(value.previewOnly||value.place?.previewOnly)||!Number.isFinite(value.place?.lat)||Math.abs(value.place.lat)>90||!Number.isFinite(value.place?.lon)||Math.abs(value.place.lon)>180)){
          entry.value={status:'pending',reason:'google-coordinate-license-unverified',final:true};return;
        }
        entry.value=mergeLocation(entry.value,value.reason==='authentication-required'?{...value,retryable:true,final:false,retryAfterMs:30000}:value);
        if(savable(entry.value)){
          try{
            const previous=storedResult(entry.positionKey);
            const next=mergeLocation(previous,entry.value);
            localStorage.setItem(storageKey(entry.positionKey),JSON.stringify(next));
            entry.value=next;
            for(const other of results.values())if(other!==entry&&other.positionKey===entry.positionKey){
              other.value=mergeLocation(other.value,next);
              if(other.value.status==='located'&&!other.value.enrichmentPending)other.nextCheck=0;
            }
          }catch{}
        }
      })
        .catch(()=>{if(entry.value.status!=='located')entry.value={...entry.value,status:'pending',reason:'network',retryable:true};})
        .finally(()=>{
          active--;entry.inFlight=false;
          if(entry.value.status==='located'&&entry.value.enrichmentPending){
            // Keep the pin visible and poll only the bounded background match,
            // never redo the coordinate query. A failed refresh cannot erase it.
            entry.nextCheck=Date.now()<=Number(entry.value.enrichmentUntil)?Date.now()+3000:0;
          }else if(entry.value.final===false||entry.value.retryable){
            const interval=Number(entry.value.retryAfterMs)||(entry.value.final===false?15000:entry.tries*3500);
            entry.nextCheck=Date.now()+Math.max(1000,Math.min(86400000,interval));
          }else entry.nextCheck=0;
          clock();
          run();
        });
    }
  }
  function resumePending(){
    const current=U.current?.();
    const items=current?[...(current.foodWishlist||[]),...(current.ideaPlaces||[]),...(current.days||[]).flat()]:[];
    const live=new Set(items.map(item=>requestKey(current,item)));
    for(const [key,entry] of results){
      if(!live.has(key))continue;
      if(!needsLookup(entry)||entry.inFlight||queue.includes(entry)||!entry.request)continue;
      if(entry.nextCheck&&entry.nextCheck<=Date.now())queue.push(entry);
    }
    run();
  }
  window.addEventListener('online',resumePending);
  window.addEventListener('focus',()=>{scheduleCollections();resumePending();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){scheduleCollections();resumePending();}});
  window.addEventListener('storage',event=>{
    if(!event.key?.startsWith('voyage-open-position-v1:'))return;
    const key=event.key.slice('voyage-open-position-v1:'.length);
    const value=storedResult(key);
    if(value){for(const entry of results.values())if(entry.positionKey===key)entry.value=mergeLocation(entry.value,value);clock();}
  });

  function km(a,b) {
    const rad = x => x*Math.PI/180;
    const h = Math.sin(rad(a.lat-b.lat)/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(a.lon-b.lon)/2)**2;
    return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
  }

  function renderLocationBadge(row,item,value,dist,activate){
    let inline=row.querySelector('.voyage-location-badge');
    if (!inline) {inline=make('button');inline.type='button';inline.className='voyage-location-badge';const main=row.querySelector('.v1-item-main')||row;const heading=row.querySelector('.v3-event-title'),title=main.querySelector('strong');if(heading)heading.append(inline);else if(title)title.after(inline);else main.append(inline);}
    let why=row.querySelector('.voyage-location-reason');
    if(!why){why=make('small');why.className='voyage-location-reason';why.hidden=true;const heading=row.querySelector('.v3-event-title');if(heading)heading.after(why);else inline.after(why);}
    const explanation=statusDetail(value);
    const statusKey=JSON.stringify([link(item),value.status,value.reason,value.identityLookup]);
    if(inline.dataset.statusKey!==statusKey)why.hidden=true;
    inline.dataset.statusKey=statusKey;
    why.textContent=explanation;
    if(!explanation)why.hidden=true;
    inline.dataset.locationStatus=value.status;
    inline.dataset.tone=value.place?'success':statusLabel(value)==='網址待確認'?'warning':'neutral';
    inline.textContent=value.place?['已定位',dist==null?'':dist.toFixed(2)+' 公里'].filter(Boolean).join(' · '):statusLabel(value)+(explanation?' ⓘ':'');
    inline.tabIndex=value.place||explanation?0:-1;
    inline.setAttribute('aria-expanded',String(!!explanation&&!why.hidden));
    inline.onclick=e=>{e.stopPropagation();if(value.place){activate();}else if(explanation){why.hidden=!why.hidden;inline.setAttribute('aria-expanded',String(!why.hidden));}};
  }

  function knownMetadata(...values){
    return values.map(v=>typeof v==='string'?v.trim():'').find(v=>v&&!/^(?:尚未取得|未取得|未知|未提供|無資料|待確認|unknown|n\/?a|[-—])$/i.test(v))||'';
  }
  // Display-only district names. Exact address components, never guessed from
  // the name, ZIP code, nearby station, or map camera centre.
  const thaiRegions=[
    ['律實區','Dusit','ดุสิต'],['沙吞區','Sathon','สาทร','Sathorn'],
    ['巴吞旺區','Pathum Wan','ปทุมวัน','Pathumwan'],
    ['瓦他那區','Watthana','วัฒนา','Wattana'],
    ['邦柯蓮區','Bang Kho Laem','บางคอแหลม'],
    ['挽叻區','Bang Rak','บางรัก','Bangrak','banrak'],
    ['披耶泰區','Phaya Thai','พญาไท'],
    ['三攀他旺區','Samphanthawong','สัมพันธวงศ์'],
    ['空堤區','Khlong Toei','คลองเตย','Klong Toey'],
    ['匯權區','Huai Khwang','ห้วยขวาง'],
    ['拉差貼威區','Ratchathewi','ราชเทวี'],
    ['拍那空區','Phra Nakhon','พระนคร'],
    ['曼谷艾區','Bangkok Yai','บางกอกใหญ่'],
    ['曼谷諾伊區','Bangkok Noi','บางกอกน้อย'],
    ['吞武里區','Thon Buri','ธนบุรี','Thonburi'],
    ['乍都節區','Chatuchak','จตุจักร'],
    ['拉拋區','Lat Phrao','ลาดพร้าว'],
    ['席隆','Si Lom','สีลม','Silom'],
    ['小市場','Talat Noi','ตลาดน้อย','Talad Noi'],
    ['大城府','Phra Nakhon Si Ayutthaya','พระนครศรีอยุธยา','Ayutthaya']
  ];
  const regionKey=v=>String(v||'').normalize('NFKC').trim().replace(/^(?:Khet\s+|เขต\s*)/iu,'').replace(/\s+District$/iu,'').replace(/[\s.-]+/gu,'').toLowerCase();
  function thaiRegion(value){
    const key=regionKey(value);
    const entry=thaiRegions.find(row=>row.some(v=>regionKey(v)===key));
    return entry?entry[0]+'（'+entry[1]+'）':'';
  }
  function addressRegion(address,code){
    const raw=knownMetadata(address);
    if(!raw)return '';
    const parts=raw.split(/[,，]/u).map(p=>p.trim()).filter(Boolean);
    if(code==='TH'){
      // A full postal address usually ends in district, city and postal code.
      // Recognize exact components only; do not infer a branch from a street.
      const city=parts.findLastIndex(p=>/^(?:Bangkok|กรุงเทพมหานคร)(?:\s|$)/iu.test(p));
      if(city>0){
        const district=parts[city-1];
        const known=thaiRegion(district);
        if(known)return known;
        if(/^(?:Khet\s+|เขต\s*)/iu.test(district)||/\s+District$/iu.test(district))return district;
        return '';
      }
      for(const part of parts.slice(1).reverse()){
        const clean=part.replace(/\s+\d{5}(?:\s*(?:Thailand|泰國))?\s*$/iu,'').trim();
        const known=thaiRegion(clean);
        if(known)return known;
      }
    }
    // Only explicit administrative designations in other countries.
    if(code==='TW')return raw.match(/(?:[\u4e00-\u9fff]{2,3}[縣市])[\u4e00-\u9fff]{1,4}[區鄉鎮市]/u)?.[0]||'';
    if(code==='KR')return parts.find(p=>/^[\p{L}\s-]+-(?:gu|si|gun)$/iu.test(p))||'';
    if(code==='JP')return parts.find(p=>/^[\p{L}\s-]+-(?:ku|shi)$/iu.test(p))||'';
    return '';
  }
  function displayRegion(item,place,code){
    const saved=knownMetadata(item.region),provided=knownMetadata(place?.region);
    const format=v=>code==='TH'?thaiRegion(v)||v:v;
    return saved?format(saved):addressRegion(item.address,code)||addressRegion(place?.address,code)||(provided?format(provided):'');
  }
  // Preserve each literal character of the note. Only HTTP(S) links become
  // anchors; no HTML parsing, script schemes, or automatic navigation.
  function noteParts(raw){
    const input=String(raw??''),parts=[];let start=0;
    for(const match of input.matchAll(/https?:\/\/[^\s<>"'，。；！？、（）【】「」『』《》]+/giu)){
      let candidate=match[0];
      while(/[.,;:!?]$/u.test(candidate)||candidate.endsWith(')')&&(candidate.match(/\)/g)||[]).length>(candidate.match(/\(/g)||[]).length||candidate.endsWith(']')&&(candidate.match(/\]/g)||[]).length>(candidate.match(/\[/g)||[]).length)candidate=candidate.slice(0,-1);
      let href;
      try{const u=new URL(candidate);if(['http:','https:'].includes(u.protocol)&&u.hostname&&!u.username&&!u.password)href=u.href;}catch{}
      if(!href)continue;
      if(match.index>start)parts.push({text:input.slice(start,match.index)});
      parts.push({text:candidate,href});start=match.index+candidate.length;
    }
    if(start<input.length)parts.push({text:input.slice(start)});
    return parts;
  }
  function renderNote(node,raw){
    if(!node)return;
    const input=String(raw??'');
    if(node.dataset.voyageNote===input)return;
    node.dataset.voyageNote=input;
    node.replaceChildren(...noteParts(input).map(part=>{
      if(!part.href)return document.createTextNode(part.text);
      const a=anchor(part.href,part.text);a.className='voyage-note-link';return a;
    }));
  }
  // Exact coincident points must be one clickable group even when their
  // provenance differs. At overview zoom, a verified mall identity may
  // additionally group its associated entrance/tenant coordinates.
  function groupLocatedRows(rows,detailed){
    const points=rows.filter(x=>x.value.place);
    const mallIds=new Set(points.map(x=>x.value.place).filter(p=>p.level==='mall'&&p.destinationIdentity).map(p=>p.destinationIdentity));
    const groups=[];
    for(const x of points){
      const p=x.value.place;
      const matches=groups.filter(g=>g.some(y=>{
        const q=y.value.place;
        return p.lat===q.lat&&p.lon===q.lon||!detailed&&p.destinationIdentity&&p.destinationIdentity===q.destinationIdentity&&mallIds.has(p.destinationIdentity);
      }));
      if(!matches.length)groups.push([x]);
      else{
        const first=matches[0];first.push(x);
        for(const g of matches.slice(1)){first.push(...g);groups.splice(groups.indexOf(g),1);}
      }
    }
    return groups;
  }
  // Preserve explicitly saved legacy event coordinates without writing them back or treating a changed URL as verified.
  function itineraryPosition(trip,item){
    const value=geo(trip,item);
    if(value.place||link(item)||!Number.isFinite(item.lat)||!Number.isFinite(item.lon)||Math.abs(item.lat)>90||Math.abs(item.lon)>180)return value;
    return {status:'located',place:{id:'legacy-event:'+String(item.id||''),lat:item.lat,lon:item.lon,level:'coordinate',source:'既有行程已保存座標'}};
  }
  function makePanel(trip, getRows, collection) {
    const daily=!collection;
    const position=item=>daily?itineraryPosition(trip,item):geo(trip,item);
    const weekly=()=>daily&&typeof weekMode==='boolean'&&weekMode;
    const node = make('section');
    node.className = 'voyage-collection-map v1-box';
    node.setAttribute('aria-label',daily?'行程地圖':'收藏地圖');
    const toolbar = make('div'), canvas = make('div'), detail = make('section'), choices = make('div'), status = make('p');
    toolbar.className='voyage-map-toolbar';
    canvas.className='voyage-map-canvas';
    detail.className='voyage-location-detail';
    choices.className='v1-actions voyage-location-choices';
    status.className='voyage-map-status v1-sub';
    status.setAttribute('role','status');
    detail.hidden=true;
    choices.hidden=true;
    let map, isBright = true, markers = [], center, radius = Infinity, selected, selectedUrl, movementError='', lastDraw='';
    let mapError = '', building = false, pendingId=null;
    let gpsWatch, fitOnLoad=true, latestPoints=[], orderedPoints=[], roadKey='';
    const roadStatus=make('p');
    roadStatus.className='v1-sub';
    const roadButton=button('規劃道路路線',async()=>{
      const rows=getRows().map(({item})=>({country:country(trip),url:link(item)}));
      const requested=JSON.stringify(rows);
      const renderer=map;
      if(!renderer||!isBright||canvas.dataset.basemap!=='bright'||!renderer.isStyleLoaded()){
        roadStatus.textContent='道路路線需先載入 Bright 底圖';return;
      }
      roadButton.disabled=true;
      roadStatus.textContent='查詢道路中';
      try{
        const response=await fetch(window.VOYAGE_ROAD_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},
          body:requested,signal:AbortSignal.timeout(15000)});
        const result=await response.json();
        if(!node.isConnected||map!==renderer||requested!==roadKey)return;
        if(result.status!=='routed'){
          roadStatus.textContent=result.reason==='unverified-waypoint'?'先確認所有行程地點的圖釘':'暫時無法取得道路路線';
          return;
        }
        const feature={type:'Feature',properties:{},geometry:result.geometry};
        const source=renderer.getSource('voyage-ordered-road');
        if(source)source.setData(feature);
        else{
          renderer.addSource('voyage-ordered-road',{type:'geojson',data:feature});
          renderer.addLayer({id:'voyage-ordered-road',type:'line',source:'voyage-ordered-road',
            paint:{'line-color':'#2563eb','line-width':4}});
        }
        const bounds=result.geometry.coordinates.reduce((box,p)=>box.extend(p),new window.maplibregl.LngLatBounds());
        renderer.fitBounds(bounds,{padding:28,maxZoom:16,duration:0});
        roadStatus.textContent='道路順序已連線 · '+result.source;
      }catch{
        if(node.isConnected&&requested===roadKey)roadStatus.textContent='道路服務暫時無法連線';
      }finally{roadButton.disabled=false;}
    });
    const location = button('⌖ 我的位置',()=>{
      fitOnLoad=false;
      if(gpsWatch!==undefined){if(center)focus(center);return;}
      movementError='定位中';
      redraw();
      if (!navigator.geolocation) {
        movementError='此瀏覽器無法取得位置';
        return redraw();
      }
      gpsWatch=navigator.geolocation.watchPosition(p=>{
        const first=!center;
        center={lat:p.coords.latitude,lon:p.coords.longitude};
        movementError='';
        if(first)focus(center);
        redraw();
      },e=>{
        movementError=({1:'定位權限未開啟',2:'無法取得目前位置',3:'定位逾時'})[e.code] || '定位失敗';
        if(e.code===1){navigator.geolocation.clearWatch(gpsWatch);gpsWatch=undefined;}
        redraw();
      },{timeout:10000,maximumAge:15000});
    });
    const ranges = [1,3,5,Infinity].map(n=>{
      const b=button(Number.isFinite(n)?n+' 公里':daily?'全部行程地標':'全部收藏',()=>{
        radius=n;
        fitOnLoad=!Number.isFinite(n);
        if(fitOnLoad){pendingId=null;selected=null;selectedUrl=null;detail.hidden=true;choices.hidden=true;updateSelection();}
        redraw();
        fit(Number.isFinite(n)&&center?[center,...latestPoints]:latestPoints);
      });
      b.dataset.radius=String(n);
      return b;
    });
    toolbar.append(location,...ranges);
    const attribution=make('details');
    attribution.className='voyage-map-attribution';
    const credits=make('small');
    attribution.append(make('summary','收藏資料來源'),credits);
    credits.append(
      anchor('https://docs.overturemaps.org/attribution/','Overture Places'),
      document.createTextNode(' · '),
      anchor('https://www.wikidata.org/wiki/Wikidata:Licensing','Wikidata'),
      document.createTextNode(' · '),
      anchor('https://www.cga.gov.tw/GipOpen/wSite/ct?ctNode=3233&mp=999&xItem=28755','海洋委員會海巡署'),
      document.createTextNode(' · '),
      anchor('https://data.gov.tw/dataset/139251','內政部國土測繪中心')
    );
    node.append(toolbar,canvas,status,attribution,choices,detail);
    if(/^\/(?!\/)[\w/-]+$/.test(window.VOYAGE_ROAD_ENDPOINT||'')){
      node.append(roadButton,roadStatus);
      roadButton.hidden=true;
    }

    const tripPoint = Number.isFinite(trip.lat)&&Number.isFinite(trip.lon) ? [trip.lon,trip.lat] : [0,0];
    const fit = points => {
      if (!map || !points.length) return;
      if (isBright) {
        const bounds=points.reduce((box,p)=>box.extend([p.lon,p.lat]),new window.maplibregl.LngLatBounds());
        map.fitBounds(bounds,{padding:42,maxZoom:15,duration:0});
      } else map.fitBounds(points.map(p=>[p.lat,p.lon]),{padding:[42,42],maxZoom:15,animate:false});
    };
    const focus = (p,minZoom=14) => {
      if (!map) return;
      fitOnLoad=false;
      if (isBright) map.jumpTo({center:[p.lon,p.lat],zoom:Math.max(map.getZoom(),minZoom)});
      else map.setView([p.lat,p.lon],Math.max(map.getZoom(),minZoom),{animate:false});
    };
    const distanceText=dist=>dist==null?'':dist.toFixed(2)+' 公里';
    const updateSelection=()=>{
      canvas.querySelectorAll('[data-pin]').forEach(pin=>{
        pin.setAttribute('aria-pressed',String(pin.dataset.pin.split(' ').includes(selected)));
      });
    };
    function show(item) {
      const value = position(item);
      selected=item.id;
      selectedUrl=link(item);
      const place = value.place;
      const heading = make('h4',item.name);
      const original=safe(link(item));
      const close = button('收合',()=>{
        pendingId=null;selected=null;
        detail.hidden=true;
        choices.hidden=true;
        updateSelection();
      });
      const type=collectionType(item,collection||item.sourceCollection,place);
      const row=make('div');
      row.className='voyage-location-heading';
      row.append(heading,close);
      detail.replaceChildren(row);
      const summary=make('p',[typeLabels[type],center&&place?distanceText(km(center,place)):'',place?levelLabel(place.level):statusLabel(value)].filter(Boolean).join(' · '));
      summary.className='voyage-location-summary';
      detail.append(summary);
      const region=displayRegion(item,place,country(trip)),address=knownMetadata(item.address,place?.address);
      if(region)detail.append(make('p','區域：'+region));
      if(address)detail.append(make('p','地址：'+address));
      const venue=venueText(place);
      if(venue)detail.append(make('p',venue));
      const count=daily?1:eventCount(trip,item,collection);
      detail.append(make('p',count?'已加入每日行程'+(count>1?' '+count+' 次':''):'尚未加入每日行程'));
      if(original){const block=make('div');block.className='voyage-original-link voyage-collection-field';block.append(make('span',originalLinkLabel(original)),anchor(original,link(item)));detail.append(block);}
      if (item.notes) {
        const notes = make('details');
        notes.open = true;
        const body = make('p');
        renderNote(body,item.notes);
        body.className='voyage-location-notes';
        notes.append(make('summary','備註'),body);
        detail.append(notes);
      }
      if(place?.source){
        const source=make('small','座標來源：'+place.source+(place.positionPrecision?' · '+place.positionPrecision:''));
        source.className='voyage-location-source';
        detail.append(source);
        if(place.source==='OpenStreetMap')detail.append(anchor('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors · ODbL'));
      }
      detail.hidden=false;
      updateSelection();
    }
    function addPin(point,element) {
      if (isBright) {
        const label=element.getAttribute('aria-label');
        const marker=new window.maplibregl.Marker({element,anchor:element.dataset.pin?'bottom':'center'}).setLngLat([point.lon,point.lat]).addTo(map);
        if(window.VOYAGE_MAP_QA||window.VOYAGE_QA_MARKERS)element.dataset.qaLngLat=JSON.stringify(marker.getLngLat().toArray());
        if(label) element.setAttribute('aria-label',label);
        return marker;
      }
      const marker=window.L.marker([point.lat,point.lon],{icon:window.L.divIcon({html:element,className:'voyage-location-leaflet',iconSize:[34,34],iconAnchor:element.dataset.pin?[17,34]:[17,17]})}).addTo(map);
      if(window.VOYAGE_MAP_QA||window.VOYAGE_QA_MARKERS)element.dataset.qaLngLat=JSON.stringify([marker.getLatLng().lng,marker.getLatLng().lat]);
      return marker;
    }
    function redraw() {
      if (!node.isConnected) return;
      if(node.closest('#itinerary')&&roadButton.isConnected){
        const rows=getRows().map(({item})=>({country:country(trip),url:link(item)}));
        const key=JSON.stringify(rows);
        roadButton.hidden=weekly()||rows.length<2;
        if(key!==roadKey){
          roadKey=key;
          roadStatus.textContent='';
          const source=isBright&&map?.getSource('voyage-ordered-road');
          if(source)source.setData({type:'FeatureCollection',features:[]});
        }
      }
      const sourceRows = getRows();
      const currentRows = sourceRows.map(({item,row})=>{
        schedule(trip,item);
        const value = position(item);
        return {item,row,value,dist:value.place&&center?km(value.place,center):null};
      });
      const signature = JSON.stringify([currentRows.map(x=>[x.item.id,link(x.item),x.item.name,x.item.notes,x.item.address,x.item.region,x.item.type,x.value.status,x.value.reason,x.value.identityLookup,x.value.place?.id,x.value.place?.lat,x.value.place?.lon,x.value.place?.destinationIdentity,x.value.place?.region,x.value.place?.address,daily?0:eventCount(trip,x.item,collection)]),center,radius,mapError,movementError]);
      if (signature===lastDraw && (!daily || currentRows.every(x=>!x.row||x.row.querySelector('.voyage-location-badge')))) return;
      lastDraw=signature;
      const filtered = currentRows.filter(x=>!Number.isFinite(radius)||!center||(x.dist!==null&&x.dist<=radius));
      const sorted = daily?filtered:[...filtered].sort((a,b)=>(a.dist??Infinity)-(b.dist??Infinity));
      const positioned = currentRows.filter(x=>x.value.place).length;
      status.textContent=[mapError,movementError,positioned+'／'+currentRows.length+' 筆有圖釘',
        Number.isFinite(radius)?(center?filtered.length+' 筆在 '+radius+' 公里內':'請先開啟「我的位置」'):'',
        daily?(weekly()?'整趟旅行地標':'依行程時間連線'):center?'依直線距離排序':''].filter(Boolean).join(' · ');
      for (const b of ranges) b.setAttribute('aria-pressed',String(Number(b.dataset.radius)===radius));
      for (const [i,{item,row,value,dist}] of currentRows.entries()) {
        if (!row) continue;
        renderLocationBadge(row,item,value,dist,()=>{focus(value.place);show(item);node.scrollIntoView({block:'nearest'});});
        if(!daily){
          let metadata=row.querySelector('.voyage-location-address-line');
          if(!metadata){
            metadata=make('div');
            metadata.className='voyage-location-address-line';
            const main=row.querySelector('.v1-item-main')||row;
            const notes=main.querySelector('.voyage-food-notes,.ideas-note');
            const existingLink=main.querySelector('.voyage-original-link');
            (notes||existingLink||main.querySelector('.ideas-actions'))?.before(metadata);
            if(!metadata.isConnected)main.append(metadata);
          }
          metadata.replaceChildren();
          const region=displayRegion(item,value.place,country(trip));
          const originalRegion=[...row.querySelectorAll('.voyage-original-address')].find(n=>n.textContent.startsWith('區域：'));
          if(originalRegion){originalRegion.hidden=!region;if(region)originalRegion.textContent='區域：'+region;}
          renderNote(row.querySelector('.voyage-food-notes p,.ideas-note p'),item.notes);
          const address=!knownMetadata(item.address)&&knownMetadata(value.place?.address);
          if(region&&!originalRegion)metadata.append(make('span','區域：'+region));
          if(address)metadata.append(make('span','地址：'+address));
          const venue=venueText(value.place);
          if(venue&&!item.venueName&&!item.mall&&!item.floor&&!item.unit)metadata.append(make('small',venue));
          const count=eventCount(trip,item,collection);
          if(collection==='foodWishlist'){
            let badge=row.querySelector('.voyage-scheduled-status');
            if(count){
              if(!badge){badge=make('span');badge.className='ideas-status voyage-scheduled-status';const main=row.querySelector('.v1-item-main');if(main)main.after(badge);else row.append(badge);}
              badge.textContent='已安排到行程 '+count+' 次';
            }else if(badge)badge.remove();
          }
          metadata.hidden=!metadata.childElementCount;
        }
        if(!daily)row.hidden=Boolean(value.place)&&!filtered.includes(currentRows[i]);
        if (!node.closest('#itinerary')) row.onclick=e=>{if(!value.place||e.target.closest('button,a,input,textarea,select,summary,[role=button]'))return;focus(value.place);show(item);node.scrollIntoView({block:'nearest'});};
      }
      if (center && sorted.length && !node.closest('#itinerary') && sourceRows.every(x=>x.row?.parentElement===sourceRows[0].row?.parentElement)) {
        const parent=sourceRows[0].row?.parentElement;
        if (parent) {
          const collection = new Set(sourceRows.map(x=>x.row));
          const tail = [...parent.children].findLast(x=>collection.has(x))?.nextSibling || null;
          for(const x of sorted) parent.insertBefore(x.row,tail);
        }
      }
      latestPoints=sorted.flatMap(x=>x.value.place?[x.value.place]:[]);
      if (map) {
        if (fitOnLoad&&latestPoints.length) {
          // The overview must include every saved point, including distant day trips.
          fit(latestPoints);
        }
        if(daily)drawOrder(weekly()?[]:currentRows.flatMap(x=>x.value.place?[x.value.place]:[]));
        markers.forEach(m=>m.remove());
        markers=[];
        const groups=groupLocatedRows(sorted,(map.getZoom()||0)>=17);
        for (const group of groups) {
          const x=group[0];
          const type=collectionType(x.item,collection||x.item.sourceCollection,x.value.place);
          const p=group[0].value.place;
          const marker=button(group.length>1?String(group.length):daily?String(sorted.indexOf(x)+1):'',e=>{
            e.stopPropagation();
            choices.replaceChildren();
            if(group.length===1){choices.hidden=true;show(group[0].item);}
            else {
              choices.hidden=false;
              selected=null;
              detail.hidden=true;
              updateSelection();
              for(const member of group) choices.append(button(member.item.name,()=>{
                const own=member.value.place;
                if(own.lat!==p.lat||own.lon!==p.lon)focus(own,17);
                show(member.item);
              }));
            }
          });
          marker.className='voyage-location-pin';
          marker.dataset.category=group.length>1?'group':type;
          if(group.length===1&&!daily)marker.append(pinIcon(type));
          marker.dataset.pin=group.map(x=>x.item.id).join(' ');
          marker.setAttribute('aria-label',group.length===1?group[0].item.name:'同位置 '+group.length+' 筆收藏');
          markers.push(addPin(p,marker));
        }
        if(center){
          const me=make('span');
          me.className='voyage-location-pin voyage-location-here';
          me.setAttribute('aria-label','目前位置');
          markers.push(addPin(center,me));
        }
      }
      updateSelection();
      if(pendingId&&map){const pending=currentRows.find(x=>x.item.id===pendingId);if(pending?.value.place){pendingId=null;focus(pending.value.place);show(pending.item);}}
      if (selected) {
        const row=filtered.find(x=>x.item.id===selected && link(x.item)===selectedUrl);
        if(row) show(row.item);
        else {selected=null;detail.hidden=true;choices.hidden=true;updateSelection();}
      }
    }
    function drawOrder(points){
      const coordinates=points.map(p=>[p.lon,p.lat]);
      const key=JSON.stringify(coordinates);
      if(key===orderedPoints)return;
      if(isBright&&!map.isStyleLoaded()&&!map.getSource('voyage-day-order'))return;
      orderedPoints=key;
      if(isBright){
        const data={type:'FeatureCollection',features:coordinates.length<2?[]:[
          {type:'Feature',properties:{},geometry:{type:'LineString',coordinates}}
        ]};
        const source=map.getSource('voyage-day-order');
        if(source)source.setData(data);
        else{
          map.addSource('voyage-day-order',{type:'geojson',data});
          map.addLayer({id:'voyage-day-order',type:'line',source:'voyage-day-order',
            paint:{'line-color':'#4767a8','line-width':3,'line-dasharray':[2,1]}});
        }
      }else{
        if(!leafletRoute)leafletRoute=window.L.polyline([],{color:'#4767a8',dashArray:'6 3'}).addTo(map);
        leafletRoute.setLatLngs(coordinates.map(([lon,lat])=>[lat,lon]));
      }
    }
    let leafletRoute;
    function adopt(m){
      map=m;
      for(const name of ['dragstart','zoomstart'])map.on(name,event=>{if(event.originalEvent)fitOnLoad=false;});
      canvas.addEventListener('click',event=>{
        if(event.target.closest('.maplibregl-ctrl-zoom-in,.maplibregl-ctrl-zoom-out,.leaflet-control-zoom'))fitOnLoad=false;
      },{capture:true});
      let detailed=m.getZoom()>=17;
      m.on('zoomend',()=>{
        const nowDetailed=m.getZoom()>=17;
        if(nowDetailed===detailed)return;
        detailed=nowDetailed;
        // Do not remove/recreate markers inside the renderer's zoom event.
        queueMicrotask(()=>{if(map!==m||!node.isConnected)return;lastDraw='';redraw();});
      });
      lastDraw='';
      redraw();
    }
    function fallback() {
      map?.remove();
      map=null;
      markers=[];
      orderedPoints='';
      if (!window.L) {mapError='底圖暫時無法載入';lastDraw='';return redraw();}
      isBright=false;
      mapError=navigator.onLine?'備用底圖 · OpenStreetMap':'底圖離線 · 顯示已保存收藏';
      canvas.dataset.basemap=navigator.onLine?'fallback':'offline';
      const m=window.L.map(canvas,{scrollWheelZoom:false,zoomAnimation:false,markerZoomAnimation:false}).setView([tripPoint[1],tripPoint[0]],tripPoint[0]===0?2:12);
      if(navigator.onLine)window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(m);
      adopt(m);
    }
    // The bundled MapLibre renderer can place saved coordinates without any
    // network tiles or CDN dependencies. Clearly distinguish it from a basemap.
    function coordinateOnly(){
      map?.remove();map=null;markers=[];orderedPoints='';
      return asset().then(gl=>{
        if(!node.isConnected)return;
        isBright=true;
        mapError=navigator.onLine?'底圖暫時無法載入 · 僅顯示收藏座標':'底圖離線 · 顯示已保存收藏座標（無道路底圖）';
        canvas.dataset.basemap='offline';
        const m=new gl.Map({container:canvas,style:{version:8,sources:{},layers:[{id:'offline-background',type:'background',paint:{'background-color':'#e8edf3'}}]},center:tripPoint,zoom:tripPoint[0]===0?2:12,scrollZoom:false,attributionControl:false});
        m.addControl(new gl.NavigationControl({showCompass:false}));
        m.once('load',()=>{if(m===map){lastDraw='';redraw();}});
        adopt(m);
      }).catch(()=>{if(node.isConnected)fallback();});
    }
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting)) return;
      if(building) return;
      building=true;
      if(navigator.onLine===false){coordinateOnly();return;}
      Promise.all([asset(),loadBright()]).then(([gl,style])=>{
        if(!node.isConnected) return;
        const m=new gl.Map({container:canvas,style:structuredClone(style),center:tripPoint,
          attributionControl:false,
          zoom:tripPoint[0]===0?2:12,scrollZoom:false,
          localIdeographFontFamily:'"PingFang TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif'});
        m.addControl(new gl.AttributionControl({compact:canvas.clientWidth<420}));
        m.addControl(new gl.NavigationControl({showCompass:false}));
        let loaded=false;
        m.once('load',()=>{loaded=true;canvas.dataset.basemap='bright';lastDraw='';redraw();});
        m.on('error',event=>{if(!loaded&&node.isConnected&&!event.sourceId&&m===map){if(navigator.onLine&&window.L)fallback();else coordinateOnly();}});
        adopt(m);
      }).catch(()=>{if(node.isConnected){if(navigator.onLine&&window.L)fallback();else coordinateOnly();}});
    });
    observer.observe(node);
    const controller={node,redraw,activate:id=>{
      const entry=getRows().find(x=>x.item.id===id);
      const point=entry&&position(entry.item).place;
      if(!entry)return false;
      if(Number.isFinite(radius)){radius=Infinity;lastDraw='';redraw();}
      pendingId=point&&map?null:id;
      if(point&&map)focus(point);
      show(entry.item);node.scrollIntoView({block:'start'});return true;
    },forceRedraw:()=>{lastDraw='';redraw();},destroy:()=>{observer.disconnect();if(gpsWatch!==undefined)navigator.geolocation.clearWatch(gpsWatch);map?.remove();}};
    panels.add(controller);
    return controller;
  }

  const pages = [['foods','foodWishlist','.v3-food-row'],['ideas','ideaPlaces','.ideas-card']];
  for (const [page,key,selector] of pages) {
    const original=U.pages[page];
    if(!original) continue;
    U.pages[page]=box=>{
      original(box);
      clock();
      const trip=U.current();
      const cards=[...box.querySelectorAll(selector)];
      const items=trip[key]||[];
      const get=()=>items.map((item,i)=>({item,row:cards[i]}));
      const controller=makePanel(trip,get,key);
      const collection=page==='ideas'?box.querySelector('.ideas-grid'):box.querySelector('.voyage-food-grid')||cards[0]||box.querySelector('.v1-notice');
      if(collection) collection.before(controller.node);
      else box.append(controller.node);
      controller.redraw();
    };
  }

  let itineraryPanel,currentTrip,requestedScope;
  const isWeekly=()=>typeof weekMode==='boolean'&&weekMode;
  function dailyItems(t) {
    const events=isWeekly()?(t.days||[]).flatMap(items=>(items||[]).slice().sort((a,b)=>(window.VoyageCalendar?.timeInfo(a).start??0)-(window.VoyageCalendar?.timeInfo(b).start??0))):t.days?.[typeof day==='number'?day:0]||[];
    const cards=[...document.querySelectorAll(isWeekly()?'#week .v3-schedule-event':'#events .v3-schedule-event')];
    const eligible=events.filter(item=>!['transport','flight'].includes(item.type));
    if(!isWeekly())eligible.sort((a,b)=>(window.VoyageCalendar?.timeInfo(a).start??0)-(window.VoyageCalendar?.timeInfo(b).start??0)||String(a.name).localeCompare(String(b.name)));
    return eligible.map(item=>{
      const original=t[item.sourceCollection]?.find?.(x=>x.id===item.sourceItemId && link(x)===link(item));
      return {item:original?{...item,address:item.address||original.address,kind:original.kind,region:original.region}:item,row:cards.find(x=>x.dataset.eventId===item.id)};
    });
  }
  function updateDaily() {
    const timeline=document.getElementById('events');
    if(!timeline) return;
    const t=U.current();
    const scope=isWeekly()?'all':'day:'+(typeof day==='number'?day:0);
    if(itineraryPanel?.node.isConnected && t===currentTrip && requestedScope===scope){itineraryPanel.forceRedraw();return;}
    if(itineraryPanel){itineraryPanel.destroy();panels.delete(itineraryPanel);itineraryPanel.node.remove();}
    currentTrip=t;requestedScope=scope;
    itineraryPanel=makePanel(t,()=>dailyItems(t));
    const heading=make('h3',isWeekly()?'行程地圖 · 全部旅程':'行程地圖 · 當日');
    itineraryPanel.node.prepend(heading);
    (document.getElementById('week')||timeline).before(itineraryPanel.node);
    itineraryPanel.redraw();
  }
  function scheduleCollections(){
    const t=U.current();
    if(!t||!['TH','KR','JP','TW'].includes(country(t)))return;
    for(const key of ['foodWishlist','ideaPlaces'])for(const item of t[key]||[])schedule(t,item);
    scannedTrips.add(t);
    loadRecovery(t);
  }
  const saveBefore=U.save;
  U.save=function(...args){const value=saveBefore.apply(this,args);scheduleCollections();return value;};
  const renderBefore=render;
  render=function(){renderBefore();scheduleCollections();updateDaily();clock();};
  document.addEventListener('voyage-trip-changed',()=>{scheduleCollections();updateDaily();clock();});
  // A late calendar render may replace cards without changing trip or pin data.
  // Refresh the existing panel only when a newly rendered schedule card needs its status.
  const badgeObserver=new MutationObserver(records=>{
    if(records.some(record=>[...record.addedNodes].some(n=>n.nodeType===1&&(n.matches('.v3-schedule-event')||n.querySelector('.v3-schedule-event')))))updateDaily();
  });
  for(const id of ['events','week']){
    const host=document.getElementById(id);
    if(host)badgeObserver.observe(host,{childList:true,subtree:true});
  }
  window.VoyageCollectionMap={focusEvent:id=>itineraryPanel?.activate(id)===true};
  const oldSyncView=syncView;
  syncView=function(...args){const value=oldSyncView.apply(this,args);updateDaily();return value;};
  window.VoyageCalendar?.disableLegacyMap?.();
  scheduleCollections();
  updateDaily();
  setInterval(()=>{if(!document.hidden)resumePending();},5000);
  setInterval(()=>{if(!document.hidden){scheduleCollections();resumePending();}},15000);
})();
