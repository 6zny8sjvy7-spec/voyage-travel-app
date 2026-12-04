import {inputKey,parse} from '../map-url.mjs';

const batch=4;
const resolverRevision="20261204-address-fallback2";
const backoff=[60000,300000,1800000,21600000,86400000];
// Existing D1 schema: retain the address alongside the public name, without rewriting legacy rows.
const encodeContext=(name,address)=>address?JSON.stringify({v:1,name,address}):name;
function decodeContext(raw){try{const v=JSON.parse(raw);if(v?.v===1&&typeof v.name==="string"&&typeof v.address==="string")return v;}catch{}return {name:raw||"",address:""};}
const due = `(result IS NULL OR (json_extract(result,'$.status') IN ('pending','unknown') AND json_extract(result,'$.final')=0))`;
const keyFor=async url=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(url))),n=>n.toString(16).padStart(2,'0')).join('');

export function jobURL(raw){
  const url=parse(raw);
  if(!url)return null;
  const host=url.hostname;
  if(host==='share.google'&&/^\/[\w-]+\/?$/.test(url.pathname)||/^maps\.app\.goo\.gl$/.test(host)&&/^\/[\w-]+\/?$/.test(url.pathname)||
    host==='goo.gl'&&/^\/maps\/[\w-]+\/?$/.test(url.pathname)){
    return url.origin+url.pathname;
  }
  // Only destination parameters are durable. Preserve the original URL in the collection.
  if(!/^(?:(?:www|maps)\.)?google\.(?:com|co\.th|co\.jp|co\.kr|com\.tw)$/.test(host)||
    !(/^\/maps(?:\/|$)/.test(url.pathname)||host.startsWith('maps.google.')&&url.pathname==='/'))return null;
  for(const name of [...url.searchParams.keys()]){
    if(!['api','q','query','cid','ftid','place_id','query_place_id','origin','waypoints'].includes(name))url.searchParams.delete(name);
  }
  url.searchParams.sort();
  return inputKey(url);
}

// Preserve every legacy Thai key. New country scopes use a prefix in the existing
// primary key, so scheduled jobs retain their country without schema changes.
const countryOf=id=>/^(KR|JP|TW):/.exec(id)?.[1]||'TH';
export async function enqueue(db,url,now=Date.now(),name='',address='',recheck=false,country='TH'){
  const original=await keyFor(url);
  const key=name||address?await keyFor(JSON.stringify([url,name.trim(),address.trim()])):original;
  const id=country==='TH'?key:country+':'+key;
  // Reuse a verified position for the identical URL, irrespective of name edits.
  // Never treat a previous miss as a permanent answer for a new edit context.
  const saved=await db.prepare(`SELECT id FROM location_queue WHERE url=? AND json_extract(result,'$.status')='located' AND (COALESCE(json_extract(result,'$.place.matchEvidence'),'')<>'independent-exact-name' OR id=?) AND CASE WHEN ?='TH' THEN instr(id,':')=0 ELSE substr(id,1,3)=?||':' END LIMIT 1`).bind(url,id,country,country).first();
  if(saved)return saved.id;
  await db.prepare(`INSERT INTO location_queue (id,url,next_at,name) VALUES (?,?,?,?)
    ON CONFLICT(id) DO NOTHING`).bind(id,url,now,encodeContext(name,address)).run();
  if(address)await db.prepare(`UPDATE location_queue SET name=? WHERE id=? AND lease_until<=? AND (result IS NULL OR json_extract(result,'$.status')<>'located')`).bind(encodeContext(name,address),id,now).run();
  await db.prepare(`UPDATE location_queue SET result=NULL,attempts=0,next_at=?,expires_at=0,lease_until=0
    WHERE id=? AND json_extract(result,'$.status') IN ('pending','unknown') AND lease_until<=?
    AND (?=1 OR COALESCE(json_extract(result,'$.resolverRevision'),'')<>?)`).bind(now,id,now,recheck?1:0,resolverRevision).run();
  return id;
}

export async function resolveQueued(db,id,locate,now=Date.now(),afterLocated){
  const job=await db.prepare(`UPDATE location_queue SET lease_until=?, attempts=attempts+1
    WHERE id=? AND ${due} AND next_at<=? AND lease_until<=?
    RETURNING url,name,attempts,lease_until`).bind(now+90000,id,now,now).first();
  if(!job){
    const row=await db.prepare('SELECT result,next_at FROM location_queue WHERE id=?').bind(id).first();
    if(row?.result){let value=JSON.parse(row.result);if(value.enrichmentPending&&Number(value.enrichmentUntil)<=now)value={...value,enrichmentPending:false};return value.final===false?{...value,retryAfterMs:Math.max(15000,(row.next_at||now)-now)}:value;}
    return {status:'pending',reason:'background-check',final:false,finalType:'google-maps-place',retryAfterMs:3000};
  }
  const context=decodeContext(job.name);
  let result;
  try{result=await locate(job.url,context.name,countryOf(id),context.address);}catch{result={status:'pending',reason:'provider-unavailable',retryable:true};}
  if(result.previewOnly||result.place?.previewOnly){
    await db.prepare('DELETE FROM location_queue WHERE id=? AND lease_until=?').bind(id,job.lease_until).run();
    if(result.status==='located'&&afterLocated)await Promise.resolve().then(()=>afterLocated(result,context.name,id,countryOf(id))).catch(()=>{});
    return result;
  }
  const bounded=['no-redirect','share-destination-unconfirmed','verification'].includes(result.reason);
  const retry=(!bounded||job.attempts<3)&&['pending','unknown'].includes(result.status)&&(result.retryable===true||['destination-coordinate-unverified','no-explicit-destination-coordinate','verification'].includes(result.reason));
  const wait=retry?backoff[Math.min(job.attempts-1,backoff.length-1)]:0;
  const value={...result,final:!retry,retryable:retry,resolverRevision,...(retry?{retryAfterMs:wait,finalType:'google-maps-place'}:{})};
  // Keep successful results and failure evidence; retry only transient failures,
  // at most daily after initial backoff. A new resolver revision reopens misses.
  const written=await db.prepare('UPDATE location_queue SET result=?,next_at=?,expires_at=0,lease_until=0 WHERE id=? AND lease_until=?')
    .bind(JSON.stringify(value),retry?now+wait:0,id,job.lease_until).run();
  if(written.meta.changes&&value.status==='located'&&afterLocated)await Promise.resolve().then(()=>afterLocated(value,context.name,id,countryOf(id))).catch(()=>{});
  return value;
}

export async function runQueue(db,locate,now=Date.now(),afterLocated){
  // Reopen terminal misses once per resolver revision, never successful positions.
  // Limit work per tick and leave original URL/name intact.
  await db.prepare(`UPDATE location_queue SET result=NULL,attempts=0,next_at=?,expires_at=0,lease_until=0
    WHERE id IN (SELECT id FROM location_queue WHERE json_extract(result,'$.status') IN ('pending','unknown')
    AND COALESCE(json_extract(result,'$.resolverRevision'),'')<>? AND lease_until<=? LIMIT ?)`).bind(now,resolverRevision,now,batch).run();
  const {results}=await db.prepare(`SELECT id FROM location_queue WHERE ${due}
    AND next_at<=? AND lease_until<=? ORDER BY next_at LIMIT ?`).bind(now,now,batch).all();
  await Promise.all(results.map(job=>resolveQueued(db,job.id,locate,now,afterLocated)));
}
