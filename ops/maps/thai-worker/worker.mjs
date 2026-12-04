import {destination,placeIdentifier,identityKey,singlePlace,parse,explicitSharePoint} from '../map-url.mjs';
import {lockDestination,publishLockedPosition,publishIndependentPosition,enrichDestination,isSavablePlace} from '../destination-pin.mjs';
import {createWikidataIdentityLookup} from '../wikidata-identity.mjs';

import {nearbySearch} from './nearby.mjs';
import {thaiTranslator,nativeTerm,termLanguage} from './translation.mjs';
import {enqueue,jobURL,resolveQueued,runQueue} from './positions-queue.mjs';
import {retainedIdentity,publicReference,referencePosition} from './public-reference.mjs';
import {destinationAddress,lookupAddressIndex,submittedAddress,lookupBookmarkName,localQueryTerms,originalDestinationName} from './address-evidence.mjs';

const route='/v1/locate';
const activityRoute='/v1/activity';
const cursor=n=>Number.isSafeInteger(n)&&n>=0?n:0;
const regions={TH:{language:'th',qid:'Q869',bounds:[5.5,20.8,97.25,105.65]},KR:{language:'ko',qid:'Q884',bounds:[32.9,39,124.3,132.2]},JP:{language:'ja',qid:'Q17',bounds:[20.3,46,122.8,154.2]},TW:{language:'zh-TW',qid:'Q865',bounds:[21.8,25.4,118,122.2]}};
const withinRegion=(p,country)=>{const b=regions[country]?.bounds;return Boolean(b&&p&&p.lat>=b[0]&&p.lat<=b[1]&&p.lon>=b[2]&&p.lon<=b[3]);};
const failure=(reason,retryable=false)=>({status:'pending',reason,retryable,final:!retryable});

function independentLookup(env){
  const store={
    async get(key){
      const row=await env.LOCATIONS.prepare('SELECT evidence FROM independent_positions WHERE id=?').bind(key).first();
      return row?JSON.parse(row.evidence):null;
    },
    async put(key,value){
      const p=value.place;
      if(p?.previewOnly||!withinRegion(p,key.split(':')[0])||!(p.source==='Wikidata'&&p.licenses?.some(entry=>entry[1]==='CC0-1.0')||env.OPEN_OSM_LINKED==='1'&&p.source==='OpenStreetMap'&&p.licenses?.some(entry=>entry[1]==='ODbL-1.0')))return;
      await env.LOCATIONS.prepare('INSERT OR IGNORE INTO independent_positions VALUES (?,?)').bind(key,JSON.stringify(value)).run();
    }
  };
  return createWikidataIdentityLookup(env.DATA_USER_AGENT,fetch,store,{osmLinkedFallback:true,osmPublish:env.OPEN_OSM_LINKED==='1'});
}
const nameKey=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
function startEnrichment(env,ctx,value,name,id,country='TH'){
  if(!value?.enrichmentPending||!value.place||value.previewOnly)return Promise.resolve();
  const language=regions[country].language;
  const point=value.place;
  const submitted=typeof name==='string'?name.trim().slice(0,300):'';
  const names=[submitted||point.name].filter(Boolean);
  const search=nearbySearch(env,point);
  const translate=thaiTranslator(env,language);
  const aliases=(value.nativeNames||[]).filter(value=>nativeTerm(value,language));
  const task=(async()=>{
    let match;
    try{
      const enriched=await enrichDestination({names,language,search,translate,nativeNames:aliases,
        report:row=>{if(env.ISOLATED_ENRICHMENT_TRACE==='1')console.log(JSON.stringify({...row,center:[point.lat,point.lon]}));}
      });
      const candidate=enriched.match;
      if(candidate&&isSavablePlace(candidate)&&withinRegion(candidate,country)&&(!candidate.destinationIdentity||candidate.destinationIdentity===point.destinationIdentity)){
        const {names:_,...place}=candidate;
        match={...place,positionPrecision:place.positionPrecision||'內建地圖匹配位置（非網址原始座標）'};
      }
    }catch{}
    // Publish metadata/POI separately. The original successful destination is immutable.
    // CAS means a stale background job cannot overwrite a different/newer result.
    if(id&&value.enrichmentPending&&!value.previewOnly){
      const next={...value,enrichmentPending:false,...(match?{matchedPlace:match,matchedFor:nameKey(submitted)}:{})};
      await env.LOCATIONS.prepare('UPDATE location_queue SET result=? WHERE id=? AND result=?')
        .bind(JSON.stringify(next),id,JSON.stringify(value)).run();
    }
  })().catch(()=>{});
  if(ctx?.waitUntil)ctx.waitUntil(task);
  return task;
}
async function authenticate(req,env,canonical=false){
  const authorization=req.headers.get('authorization');
  if(!authorization||!/^Bearer [^\s]{3,4096}$/.test(authorization))return null;
  const init={headers:{Authorization:authorization,apikey:env.SUPABASE_PUBLISHABLE_KEY||''},signal:AbortSignal.timeout(4000)};
  const path=canonical?'/rest/v1/rpc/voyage_identity':'/auth/v1/user';
  const url=new URL(path,env.AUTH?'https://auth.voyage.internal':env.SUPABASE_ORIGIN);
  if(canonical){init.method='POST';init.headers['Content-Type']='application/json';init.body='{}';}
  const response=env.AUTH?await env.AUTH.fetch(url,init):await fetch(url,{...init,redirect:'manual'});
  if(!response.ok)return null;
  const data=await response.json();
  return typeof data.id==='string'&&/^[\w-]{3,100}$/.test(data.id)?data.id:null;
}
async function allowed(env,actor){
  const day=Math.floor(Date.now()/86400000);
  const quota=await env.LOCATIONS.prepare(`INSERT INTO usage_day VALUES (?, ?, 1)
    ON CONFLICT(actor) DO UPDATE SET day=excluded.day,hits=CASE WHEN usage_day.day=excluded.day THEN hits+1 ELSE 1 END
    WHERE usage_day.day<>excluded.day OR usage_day.hits<100`).bind(actor,day).run();
  return Boolean(quota.meta.changes);
}
async function activity(db,actor,{read,seen,claim}){
  const readId=cursor(read),seenId=Math.max(readId,cursor(seen)),claimId=cursor(claim);
  await db.prepare(`INSERT INTO activity_cursor VALUES (?,?,?)
    ON CONFLICT(actor) DO UPDATE SET read_id=max(read_id,excluded.read_id),seen_id=max(seen_id,excluded.seen_id)`)
    .bind(actor,readId,seenId).run();
  const claimed=claimId&&await db.prepare(`UPDATE activity_cursor SET seen_id=?
    WHERE actor=? AND seen_id<? RETURNING seen_id`).bind(claimId,actor,claimId).first();
  const row=await db.prepare('SELECT read_id,seen_id FROM activity_cursor WHERE actor=?').bind(actor).first();
  return {read:row.read_id,seen:row.seen_id,claimed:Boolean(claimed)};
}

// Independent name discovery is evidence gathering, not a name-only pin.
// A matching public identifier is required to establish the same entity.
async function namedIndependentLookup(env,identity,name,nativeNames=[],country='TH'){
  const language=regions[country].language, wikilang=language.toLowerCase();
  if(!identity||!env.DATA_USER_AGENT||typeof name!=='string'||!name.trim())return null;
  const headers={'User-Agent':env.DATA_USER_AGENT,Accept:'application/json'};
  async function api(params){
    const endpoint=new URL('https://www.wikidata.org/w/api.php');
    for(const [k,v] of Object.entries({...params,format:'json'}))endpoint.searchParams.set(k,v);
    const r=await fetch(endpoint,{headers,redirect:'manual',signal:AbortSignal.timeout(4500)});
    if(!r.ok)throw Error('Wikidata unavailable');return r.json();
  }
  const values=(entity,key)=>(entity.claims?.[key]||[]).filter(c=>c.rank!=='deprecated').map(c=>c.mainsnak?.datavalue?.value);
  function exact(entity){
    if(identity.startsWith('cid:')&&values(entity,'P3749').some(v=>typeof v==='string'&&'cid:'+v===identity))return true;
    return values(entity,'P2888').some(v=>{try{const u=new URL(v);return /^https:\/\/(?:www\.|maps\.)?google\.(?:com|co\.th|co\.kr|co\.jp|com\.tw)\//.test(u.href)&&identityKey(placeIdentifier(u))===identity;}catch{return false;}});
  }
  async function discover(term,lang){
    const a=await api({action:'wbsearchentities',search:term,language:lang,limit:'5',type:'item'});
    const ids=(a.search||[]).map(x=>x.id).filter(x=>/^Q[1-9]\d*$/.test(x));
    if(!ids.length)return null;
    const b=await api({action:'wbgetentities',ids:ids.join('|'),props:'claims|labels',languages:wikilang+'|en'});
    const matches=Object.values(b.entities||{}).filter(exact);
    if(matches.length!==1)return null;
    const entity=matches[0];
    const countries=values(entity,'P17').map(x=>x?.id).filter(Boolean);
    if(countries.length&&!countries.includes(regions[country].qid))return null;
    const points=values(entity,'P625').filter(x=>x?.globe==='http://www.wikidata.org/entity/Q2'&&Number.isFinite(x.latitude)&&Number.isFinite(x.longitude));
    const unique=new Map(points.map(x=>[JSON.stringify([x.latitude,x.longitude]),x]));
    if(unique.size!==1)return null;
    const point=[...unique.values()][0],names=[entity.labels?.[wikilang]?.value,entity.labels?.en?.value].filter(Boolean);
    const place={id:entity.id,name:names[0]||name,lat:point.latitude,lon:point.longitude,level:'place',source:'Wikidata',sourceUrl:'https://www.wikidata.org/wiki/'+entity.id,licenses:[['Wikidata','CC0-1.0']],positionPrecision:'獨立來源標示位置（非 Google 原始座標）',destinationIdentity:identity};
    return withinRegion(place,country)?{status:'verified-independent',place,names}:null;
  }
  let unavailable=false;
  async function tryDiscover(term,lang,stage){
    let result;
    try{result=await discover(term,lang);}
    catch{unavailable=true;}
    if(env.ISOLATED_ENRICHMENT_TRACE==='1')console.log(JSON.stringify({
      stage,terms:[term],language:lang,status:result?'verified-independent':result===null?'no-match':'provider-unavailable'
    }));
    return result;
  }
  const term=name.trim().slice(0,300),lang=termLanguage(term)==='zh-TW'?'zh':termLanguage(term);
  const original=await tryDiscover(term,lang,'identity-original-search');
  if(original)return original;
  const alias=nativeNames.find(value=>typeof value==='string'&&value!==term&&nativeTerm(value,language));
  if(alias){
    const localized=await tryDiscover(alias,wikilang,'identity-native-search');
    if(localized)return localized;
  }
  if(!nativeTerm(term,language)){
    let local;
    try{[local]=await thaiTranslator(env,language)({names:[term]});}
    catch{unavailable=true;}
    if(local&&local!==alias){
      const translated=await tryDiscover(local,wikilang,'identity-translated-search');
      if(translated)return translated;
    }else if(!local&&env.ISOLATED_ENRICHMENT_TRACE==='1'){
      console.log(JSON.stringify({stage:'identity-translated-search',terms:[],language,status:'no-local-term'}));
    }
  }
  return unavailable?{status:'provider-unavailable'}:null;
}
async function locate(url,env,name='',country='TH',address=''){
  let resolved=await destination(url,fetch,{deferIdentityRedirect:true});
  if(!resolved.url){
    const submitted=parse(url);
    const mapsShort=submitted&&(submitted.hostname==='maps.app.goo.gl'||submitted.hostname==='goo.gl'&&submitted.pathname.startsWith('/maps/'))&&jobURL(url);
    if(mapsShort&&['verification','network','rate-limited','provider-unavailable'].includes(resolved.result?.reason)&&env.OPEN_PLACE_INDEX&&regions[country]){
      const translate=thaiTranslator(env,regions[country].language);
      const target=submittedAddress(name,address,country);
      const byAddress=target?await lookupAddressIndex(env,target,name,translate):null;
      const byName=byAddress?.place?byAddress:await lookupBookmarkName(env,{name,address,country,translate});
      if(byName?.place&&withinRegion(byName.place,country)){
        const found=publishIndependentPosition(byName.place,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1'});
        if(found)return {...found,originalLinkVerification:'unavailable'};
      }
    }
    return resolved.result;
  }
  if(!singlePlace(resolved.url))return failure('shared-list-not-single-place');
  const id=identityKey(placeIdentifier(resolved.url));
  let locked=lockDestination(resolved.url);
  const submitted=parse(url);
  const bookmarkOrigin=locked?(submitted&&explicitSharePoint(submitted)?'submitted-url':'normal-url-redirect'):null;
  let lockedResult=locked&&publishLockedPosition(locked,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1',
    bookmarkOrigin:env.BOOKMARK_URL_POINTS==='0'?null:bookmarkOrigin,name:typeof name==='string'?name.trim().slice(0,300):''});
  if(lockedResult?.status==='located')return !lockedResult.previewOnly&&typeof name==='string'&&name.trim()?{...lockedResult,enrichmentPending:true,enrichmentUntil:Date.now()+45000}:lockedResult;
  const retained=id?await retainedIdentity(env.LOCATIONS,id,country):null;
  if(retained?.status==='verified-cache'&&withinRegion(retained.place,country)&&env.BOOKMARK_URL_POINTS!=='0'){
    const value=referencePosition(id,retained.place,{kind:'cached-bookmark',identity:id},name);
    if(value)return value;
  }
  // Resolve positions before optional language and public-reference discovery.
  // A valid result is returned immediately; no remote name query may veto it.
  const publish=result=>result?.place&&withinRegion(result.place,country)
    ?publishIndependentPosition(result.place,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1'}):null;
  if(!locked){
    const cached=publish(retained?.status==='verified-independent'?retained:null);
    if(cached)return cached;
  }
  const originalName=originalDestinationName(resolved.url);
  const target=destinationAddress(resolved.url,country);
  const cardTarget=submittedAddress(name,address,country);
  const translate=thaiTranslator(env,regions[country].language);
  let indexed=null;
  if(!locked&&retained?.status!=='identity-conflict'&&env.OPEN_PLACE_INDEX&&target){
    indexed=await lookupAddressIndex(env,target,name);
    const point=publish(indexed);
    if(point)return point;
  }
  // Only after cache and local evidence miss, try the optional canonical
  // redirect. Initial share URLs with explicit points have already returned.
  if(!locked){
    resolved=await destination(resolved.url.href,fetch);
    if(resolved.url){
      locked=lockDestination(resolved.url);
      if(locked){
        lockedResult=publishLockedPosition(locked,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1',
          bookmarkOrigin:env.BOOKMARK_URL_POINTS==='0'?null:'normal-url-redirect',name:typeof name==='string'?name.trim().slice(0,300):''});
        if(lockedResult.status==='located')return !lockedResult.previewOnly&&name.trim()?{...lockedResult,enrichmentPending:true,enrichmentUntil:Date.now()+45000}:lockedResult;
      }
    }
  }
  // The verified destination URL always wins. If it supplies no point, the card's
  // separately licensed name/address can locate the business without inventing a Google identity.
  if(!locked&&retained?.status!=='identity-conflict'&&env.OPEN_PLACE_INDEX){
    if(cardTarget){const matched=await lookupAddressIndex(env,cardTarget,name);const point=publish(matched);if(point)return point;}
    // Fast original/native exact name index before optional remote identity providers.
    const direct=await lookupBookmarkName(env,{name:originalName||name,address,country,nativeNames:[name,localQueryTerms(target)?.name].filter(Boolean)});
    const point=publish(direct);if(point)return point;
    if(cardTarget){const matched=await lookupAddressIndex(env,cardTarget,originalName||name,translate);const translated=publish(matched);if(translated)return translated;}
  }
  let result=retained?.status==='verified-independent'?retained:id?await independentLookup(env)(id,country):{status:'identity-not-indexed'};
  if(!locked){
    const point=publish(result);
    if(point)return {...point,nativeNames:result.names||[]};
  }
  if(!result.place&&!locked&&result.status!=='identity-conflict'&&retained?.status!=='identity-conflict'&&env.OPEN_PLACE_INDEX&&target){
    const translated=await lookupAddressIndex(env,target,name,translate);
    const point=publish(translated);
    if(point)return point;
    if(translated?.status==='provider-unavailable'||indexed?.status==='provider-unavailable')result={...result,fallbackStatus:'open-index-unavailable'};
  }
  if(!result.place&&result.status!=='identity-conflict'){
    const extra=await namedIndependentLookup(env,id,name,result.names||[],country);
    if(extra?.place)result=extra;else if(extra?.status==='provider-unavailable')result={...result,fallbackStatus:'named-provider-unavailable'};
  }
  if(!result.place&&result.status!=='identity-conflict'&&retained?.status!=='identity-conflict'&&env.PUBLIC_REFERENCE==='1'&&env.BOOKMARK_URL_POINTS!=='0'){
    const ref=await publicReference({identity:id,name,country,language:regions[country].language,languageOf:termLanguage,
      translate,userAgent:env.DATA_USER_AGENT,originalUrl:submitted?.href});
    if(ref?.status==='verified-reference'&&withinRegion(ref.point,country)){
      const value=referencePosition(id,ref.point,ref.reference,name);
      if(value)return value;
    }
    if(ref?.status==='provider-unavailable')result={...result,fallbackStatus:'public-reference-unavailable'};
  }
  if(!result.place&&!locked&&result.status!=='identity-conflict'&&retained?.status!=='identity-conflict'&&env.OPEN_PLACE_INDEX){
    const fallback=await lookupBookmarkName(env,{name,address,country,translate,nativeNames:[originalName,localQueryTerms(target)?.name,...(result.names||[])].filter(Boolean)});
    const point=publish(fallback);if(point)return point;
    if(fallback?.status==='provider-unavailable')result={...result,fallbackStatus:'open-index-unavailable'};
  }
  const retry=['network','rate-limited','provider-unavailable'].includes(resolved.lookupReason)||result.status==='provider-unavailable'||['osm-identity-unavailable','named-provider-unavailable','public-reference-unavailable','open-index-unavailable'].includes(result.fallbackStatus);
  if(!result.place||!withinRegion(result.place,country)){
    return {...lockedResult,...failure(lockedResult?.reason||resolved.lookupReason||'destination-coordinate-unverified',retry),
      identityLookup:result.status,identityFallback:result.fallbackStatus};
  }
  const published=publishIndependentPosition(result.place,{allowIsolatedPreview:env.ISOLATED_PREVIEW==='1'});
  if(!published)return {...(lockedResult||failure('destination-coordinate-unverified')),identityLookup:result.status,...(result.place?.source==='OpenStreetMap'?{independentCandidate:result.place}:{})};
  // Do not silently replace a locked Google destination with a different point.
  // A separate independent candidate can be considered without storing Google coordinates.
  if(lockedResult&&(locked.lat!==published.place.lat||locked.lon!==published.place.lon))
    return {...lockedResult,independentCandidate:published.place,identityLookup:result.status};
  return {...published,nativeNames:result.names||[]};
}

export default {
  async fetch(req,env,ctx){
    const origin=req.headers.get('origin');
    if(origin!==env.APP_ORIGIN)return new Response(null,{status:403});
    const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Cache-Control':'no-store'};
    const json=(body,status=200)=>Response.json(body,{status,headers});
    const path=new URL(req.url).pathname;
    if(path!==route&&path!==activityRoute)return json(failure('route'),404);
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,
      'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization,content-type'}});
    if(req.method!=='POST')return json(failure('method'),405);
    try{
      const actor=await authenticate(req,env,path===activityRoute);
      if(!actor)return json(failure('authentication-required'),401);
      const payload=await req.text();
      if(payload.length>6000)return json(failure('invalid-input'),400);
      const data=JSON.parse(payload)||{};
      if(path===activityRoute)return json(await activity(env.LOCATIONS,actor,data));
      const {url,country,name,address,recheck}=data;
      if(!Object.hasOwn(regions,country))return json(failure('unsupported-region'));
      if(typeof url!=='string')return json(failure('invalid-input'),400);
      const canonical=jobURL(url);
      const resolve=async (url,submittedName=name,jobCountry=country,submittedAddress=address)=>await allowed(env,actor)?locate(url,env,submittedName,jobCountry,typeof submittedAddress==='string'?submittedAddress.trim().slice(0,300):''):failure('rate-limited',true);
      let result;
      if(canonical){
        const id=await enqueue(env.LOCATIONS,canonical,Date.now(),typeof name==='string'?name.trim().slice(0,300):'',typeof address==='string'?address.trim().slice(0,300):'',recheck===true,country);
        const task=resolveQueued(env.LOCATIONS,id,resolve,Date.now(),(value,submitted,id,jobCountry)=>{
          const enrichment=startEnrichment(env,ctx,value,submitted,id,jobCountry);
          if(!ctx?.waitUntil)return enrichment;
        });
        if(ctx?.waitUntil){
          ctx.waitUntil(task.catch(()=>{}));
          let timer;
          try{result=await Promise.race([task,new Promise(done=>{timer=setTimeout(()=>done({...failure('background-check',true),finalType:'google-maps-place',retryAfterMs:3000}),8000)})]);}
          finally{clearTimeout(timer);}
        }else result=await task;
      }else result=await resolve(url);
      return json(result);
    }catch(error){
      if(env.ISOLATED_ENRICHMENT_TRACE==='1')console.error('isolated location service',error.message);
      if(error instanceof SyntaxError)return json(failure('invalid-input'),400);
      return json(failure('provider-unavailable',true),503);
    }
  },
  async scheduled(_event,env,ctx){
    await runQueue(env.LOCATIONS,(url,name,country,address)=>locate(url,env,name,country,address),Date.now(),(result,name,id,country)=>{
      const task=startEnrichment(env,ctx,result,name,id,country);
      if(!ctx?.waitUntil)return task;
    });
  }
};
