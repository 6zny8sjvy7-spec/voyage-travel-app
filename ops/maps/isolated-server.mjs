import {DatabaseSync} from 'node:sqlite';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {appendFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createCollectionLocator} from './collection-location.mjs';
import {createLocationMonitor} from './location-monitor.mjs';
import {verifiedIdentitySnapshot} from './open-position-backup.mjs';
import {createRoadRouter} from './road-route.mjs';

const app = fileURLToPath(new URL('../../',import.meta.url));
const prefix = '/voyage-travel-app/';
const port = Number(process.env.VOYAGE_QA_PORT || 8173);
const origin = 'http://127.0.0.1:'+port;
const dataset = process.env.VOYAGE_PLACE_INDEX;
const traceFile=process.env.VOYAGE_QA_LOCATION_TRACE;
const translatedCache=new Map();
const translateNames=process.env.VOYAGE_QA_TRANSLATOR ? async ({names,language})=>{
  if(!['th','ko','ja','zh-TW'].includes(language))return [];
  const key=JSON.stringify([language,names]);
  if(!translatedCache.has(key)){
    if(translatedCache.size>=500)translatedCache.delete(translatedCache.keys().next().value);
    const task=promisify(execFile)('python',[process.env.VOYAGE_QA_TRANSLATOR,JSON.stringify(names),language],
      {timeout:8000,maxBuffer:1048576}).then(({stdout})=>JSON.parse(stdout.trim().split('\n').at(-1)));
    translatedCache.set(key,task);
    task.catch(()=>translatedCache.delete(key));
  }
  return translatedCache.get(key);
}:null;
const loadManifest=async file=>file?JSON.parse(await readFile(file,'utf8')):[];
const locationDb=process.env.VOYAGE_LOCATION_DB;
if(!locationDb)throw Error('Set VOYAGE_LOCATION_DB to a private SQLite path');
const identityDb=new DatabaseSync(locationDb);
identityDb.exec('CREATE TABLE IF NOT EXISTS independent_identity_positions (identity TEXT PRIMARY KEY, evidence TEXT NOT NULL)');
const getIdentity=identityDb.prepare('SELECT evidence FROM independent_identity_positions WHERE identity=?');
const writeIdentity=identityDb.prepare('INSERT OR IGNORE INTO independent_identity_positions VALUES (?,?)');
const identityStore={
  get(key){const row=getIdentity.get(key);return row?JSON.parse(row.evidence):null;},
  put(key,value){
    if(value.place?.source==='Wikidata'&&value.place.coordinateOrigin==='independent-open-position')
      writeIdentity.run(key,JSON.stringify(value));
  }
};
const recovered=await loadManifest(process.env.VOYAGE_QA_RESTORED_IDENTITIES);
for(const [key,value] of verifiedIdentitySnapshot(recovered))identityStore.put(key,value);
const engine=createCollectionLocator(dataset,{
  translateNames,identityStore,backgroundEnrichment:true,
  referenceLinks:await loadManifest(process.env.VOYAGE_QA_REFERENCE_LINKS),
  identityEvidence:await loadManifest(process.env.VOYAGE_IDENTITY_EVIDENCE),
  onQuery:record=>{
    if(traceFile)appendFileSync(traceFile,JSON.stringify({
      url:record.url,stage:record.stage,status:record.status,fallbackStatus:record.fallbackStatus,terms:record.terms,sources:record.sources,
      identity:record.identity,candidates:record.candidates?.length,matched:record.matched?.map?.(p=>p?.id||p)
    })+'\n',{mode:0o600});
  }
});

const fixtureDelay=Number(process.env.VOYAGE_QA_REPAIR_MS);
const fixtureFailure=process.env.VOYAGE_QA_OUTAGE_URL;
let fixturePosition;
const monitor=createLocationMonitor(locationDb,{
  initial:params=>fixturePosition&&params.url===fixtureFailure?
    {status:'pending',reason:'isolated-simulated-source-outage',finalType:'google-maps-place'}:engine.locate(params),
  repair:params=>fixturePosition&&params.url===fixtureFailure?
    {status:'located',place:fixturePosition,finalType:'google-maps-place'}:engine.repair(params),
  ...(fixtureDelay>0?{delays:[fixtureDelay,fixtureDelay,fixtureDelay]}:{})});
const road=createRoadRouter();
if(process.env.VOYAGE_QA_VERIFIED_SNAPSHOT){
  const snapshot=JSON.parse(await readFile(process.env.VOYAGE_QA_VERIFIED_SNAPSHOT,'utf8'));
  for(const item of snapshot){
    if(item.status!=='located')continue;
    if(item.url===fixtureFailure)fixturePosition=item.place;
    else monitor.seedVerified({country:'TH',url:item.url},item.place);
  }
}
if(process.env.VOYAGE_QA_SOURCE_REVISION){
  const queued=monitor.requeuePending(process.env.VOYAGE_QA_SOURCE_REVISION);
  console.log('Requeued prior verified-place misses:',queued);
}
setInterval(()=>{monitor.run().catch(()=>{});},fixtureDelay>0?Math.min(fixtureDelay,1000):15000).unref();
const mime = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const auth = {'qa-a':'QA 旅伴 A','qa-b':'QA 旅伴 B','qa-a-second':'QA 旅伴 A'};
const canonical=actor=>actor==='qa-a-second'?'qa-a':actor;
let activityRows=[];
let row = null;
const limits = new Map();
const operations = [];
function send(res,status,value) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
async function body(req,limit=8192) {
  let size=0;
  const chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>limit) throw new Error('BODY_LIMIT');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function allow(key) {
  const now=Date.now(),record=limits.get(key);
  if (!record || now-record.start>=60000) {
    limits.set(key,{start:now,count:1});
    return true;
  }
  return ++record.count<=Math.max(40,Number(process.env.VOYAGE_QA_RATE_LIMIT)||40);
}
async function syncApi(req,res,u) {
  const actor=req.headers.authorization?.replace(/^Bearer /,'');
  if (!auth[actor]) return send(res,401,{message:'Private QA identities only'});
  if (u.pathname==='/rest/v1/voyage_activity' && process.env.VOYAGE_QA_ACTIVITY==='1') {
    const match=(key,op,value)=>Number(u.searchParams.get(key)?.startsWith(op+'.')?u.searchParams.get(key).slice(3):value);
    const rows=activityRows.filter(x=>x.actor_id!==canonical(actor)&&x.id>match('id','gt',-1)&&x.id<match('id','lt',Infinity));
    if(req.method==='HEAD'){
      res.writeHead(200,{'Content-Range':'*/'+rows.length});
      return res.end();
    }
    const sorted=rows.sort((a,b)=>u.searchParams.get('order')==='id.asc'?a.id-b.id:b.id-a.id);
    return send(res,200,sorted.slice(0,60));
  }
  if (u.pathname==='/rest/v1/voyage_trips' && req.method==='GET') {
    if (!row) return send(res,200,[]);
    const id=u.searchParams.get('id');
    if (id && id!=='eq.'+row.id) return send(res,200,[]);
    if (u.searchParams.get('select')==='id,version') return send(res,200,[{id:row.id,version:row.version}]);
    return send(res,200,[row]);
  }
  if (u.pathname.endsWith('/voyage_identity')) return send(res,200,{id:canonical(actor),nickname:auth[actor]});
  if (u.pathname.endsWith('/voyage_trip_password_profiles')) return send(res,200,row ? {[row.id]:auth[actor]} : {});
  if (u.pathname.endsWith('/voyage_save') || u.pathname.endsWith('/voyage_save_confirmed_deletions')) {
    const update=await body(req,512*1024);
    if (!row || row.id!==update.p_trip_id || row.version!==update.p_expected_version) return send(res,409,{message:'VERSION_CONFLICT'});
    const p=update.p_payload;
    if (p.id!==row.payload.id || !Array.isArray(p.days)) return send(res,422,{message:'Invalid QA payload'});
    const deleted=['foodWishlist','ideaPlaces'].flatMap(k=>(row.payload[k]||[]).filter(i=>!(p[k]||[]).some(x=>x.id===i.id)).map(i=>[k,i.id]));
    if (deleted.some(([collection,id])=>!update.p_deletions?.some(d=>d.collection===collection && d.id===id))) return send(res,409,{message:'UNCONFIRMED_DELETE'});
    row={...row,payload:p,version:row.version+1};
    operations.push({actor,version:row.version,deleted:deleted.length,count:(p.foodWishlist?.length||0)+(p.ideaPlaces?.length||0)});
    return send(res,200,row.version);
  }
  return send(res,200,[]);
}
const server=http.createServer(async (req,res)=>{
  try {
    if (req.headers.host!==new URL(origin).host) return send(res,403,{message:'Local QA origin required'});
    const u=new URL(req.url,origin);
    if (req.headers.origin && req.headers.origin!==origin) return send(res,403,{message:'Cross-origin disabled'});
    if (['/rest/v1/voyage_trips','/rest/v1/voyage_activity'].includes(u.pathname) || u.pathname.startsWith('/rest/v1/rpc/')) return await syncApi(req,res,u);
    if (u.pathname==='/qa/activity'&&req.method==='POST'&&process.env.VOYAGE_QA_ACTIVITY==='1'){
      if(req.headers['x-voyage-qa']!=='isolated')return send(res,403,{message:'QA setup only'});
      activityRows=await body(req,128*1024);
      return send(res,200,{count:activityRows.length});
    }
    if (u.pathname==='/qa/seed' && req.method==='POST') {
      if (req.headers['x-voyage-qa']!=='isolated') return send(res,403,{message:'QA setup only'});
      row=await body(req,64*1024);
      operations.length=0;
      return send(res,200,{ok:true});
    }
    if (u.pathname==='/qa/operations' && req.method==='GET') return send(res,200,{operations,row});
    if ([prefix+'qa-config.js','/qa/config.js'].includes(u.pathname) && req.method==='GET') {
      res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
      const locationUrl=process.env.VOYAGE_QA_WORKER_URL||'/qa/locate';
      return res.end(`window.VOYAGE_LOCATION_ENDPOINT=${JSON.stringify(locationUrl)};window.VOYAGE_ROAD_ENDPOINT='/qa/route';window.VOYAGE_MAP_QA=true;`);
    }
    if (u.pathname==='/qa/locate' && req.method==='POST') {
      if (!allow(req.socket.remoteAddress)) return send(res,429,{status:'pending',reason:'rate-limited',retryable:true});
      const params=await body(req);
      if (typeof params.url!=='string' || typeof params.country!=='string') return send(res,422,{status:'pending',reason:'input'});
      if(process.env.VOYAGE_QA_EXACT_SHARE_PREVIEW==='1'){
        const result=await engine.locate(params);
        if(result.previewOnly===true)return send(res,200,{...result,final:!result.retryable});
      }
      return send(res,200,await monitor.locate(params));
    }
    if (u.pathname==='/qa/route' && req.method==='POST') {
      if(req.headers.origin!==origin)return send(res,403,{message:'Local QA origin required'});
      const rows=await body(req,32*1024);
      if(!Array.isArray(rows)||rows.length<2||rows.length>12||rows.some(x=>!x||typeof x.url!=='string'||typeof x.country!=='string')){
        return send(res,422,{status:'pending',reason:'route-input'});
      }
      return send(res,200,await road(rows.map(row=>monitor.verified(row))));
    }
    if (req.method!=='GET' || !u.pathname.startsWith(prefix)) return send(res,404,{message:'Not found'});
    const relative=decodeURIComponent(u.pathname.slice(prefix.length))||'index.html';
    if (!/^[a-z\d_./-]+$/i.test(relative) || relative.split('/').some(p=>p.startsWith('.'))) return send(res,404,{message:'Not found'});
    if (relative.startsWith('ops/') || relative.startsWith('supabase/')) return send(res,404,{message:'Not found'});
    if (process.env.VOYAGE_MAPLIBRE_DIR&&/^v2-review-20261112\/maplibre-gl\.(?:js|css)$/.test(relative)) {
      const external=path.join(process.env.VOYAGE_MAPLIBRE_DIR,relative.endsWith('.js')?'maplibre.js':'maplibre.css');
      const bytes=await readFile(external);
      res.writeHead(200,{'Content-Type':mime[path.extname(relative)]});
      return res.end(bytes);
    }
    if(relative==='voyage-sw.js'&&!process.env.VOYAGE_QA_OFFLINE_ASSETS)
      return send(res,404,{message:'Offline app shell disabled on private QA origin'});
    if(/^v2-review-20261112\/leaflet\.(?:js|css)$/.test(relative)&&process.env.VOYAGE_QA_OFFLINE_ASSETS){
      const data=await readFile(path.join(process.env.VOYAGE_QA_OFFLINE_ASSETS,path.basename(relative)));
      res.writeHead(200,{'Content-Type':mime[path.extname(relative)]});
      return res.end(data);
    }
    const local=path.join(app,relative);
    let bytes=await readFile(local);
    if (relative==='index.html') {
      bytes=bytes.toString('utf8');
      if(process.env.VOYAGE_QA_RELEASE_CANDIDATE==='1'){
        const candidate=process.env.VOYAGE_QA_WORKER_URL;
        if(candidate&&!/^http:\/\/127\.0\.0\.1:\d+\/v1\/locate$/.test(candidate))throw Error('Invalid isolated Worker origin');
        bytes=bytes.replace(/name="voyage-location-endpoint" content="[^"]*"/,
          'name="voyage-location-endpoint" content="'+(candidate||'')+'"');
      }else bytes=bytes.replace('<head>','<head><script src="/voyage-travel-app/qa-config.js"></script>');
      if(process.env.VOYAGE_QA_OFFLINE_ASSETS){
        bytes=bytes.replaceAll('https://unpkg.com/leaflet@1.9.4/dist/leaflet.',
          '/voyage-travel-app/v2-review-20261112/leaflet.');
      }
      res.setHeader('Content-Security-Policy',
        "connect-src 'self' https://tiles.openfreemap.org https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://unpkg.com "+(process.env.VOYAGE_QA_FX_FIXTURE==='1'?"https://api.frankfurter.dev https://open.er-api.com ":"")+(process.env.VOYAGE_QA_WORKER_URL?new URL(process.env.VOYAGE_QA_WORKER_URL).origin:""));
    }
    res.writeHead(200,{'Content-Type':mime[path.extname(local)]||'application/octet-stream','Cache-Control':'no-store'});
    return res.end(bytes);
  } catch (e) {
    return send(res,e.code==='ENOENT'?404:e.message==='BODY_LIMIT'?413:500,{status:'pending',reason:'service',retryable:true});
  }
});
server.listen(port,'127.0.0.1',()=>console.log('VOYAGE isolated QA listening on '+origin));
