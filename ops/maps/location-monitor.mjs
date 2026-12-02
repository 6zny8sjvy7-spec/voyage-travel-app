import {isSavablePlace} from './destination-pin.mjs';
export {isSavablePlace};
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const hash=(country,url)=>createHash('sha256').update(JSON.stringify([country,url])).digest('hex');
const boundedString=(value,n)=>typeof value==='string'?value.slice(0,n):'';


export function createLocationMonitor(filename,{initial,repair,delays=[60_000,300_000,3_600_000],now=Date.now}) {
  const db=new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS location_jobs(
      key TEXT PRIMARY KEY, country TEXT, url TEXT, address TEXT, first_attempt INTEGER,
      attempts INTEGER, next_attempt INTEGER, initial_result TEXT, result TEXT);
    CREATE TABLE IF NOT EXISTS location_alerts(key TEXT PRIMARY KEY, created INTEGER, reason TEXT);
    CREATE TABLE IF NOT EXISTS location_source_retries(
      key TEXT, revision TEXT, PRIMARY KEY(key,revision));
    CREATE INDEX IF NOT EXISTS location_due ON location_jobs(next_attempt);
  `);
  const byKey=db.prepare('SELECT * FROM location_jobs WHERE key=?');
  const due=db.prepare('SELECT * FROM location_jobs WHERE next_attempt<=? ORDER BY next_attempt LIMIT ?');
  const insert=db.prepare('INSERT OR IGNORE INTO location_jobs VALUES(?,?,?,?,?,?,?,?,?)');
  const save=db.prepare('UPDATE location_jobs SET attempts=?,next_attempt=?,result=? WHERE key=?');
  const alert=db.prepare('INSERT OR IGNORE INTO location_alerts VALUES(?,?,?)');
  const resolvedAlert=db.prepare('DELETE FROM location_alerts WHERE key=?');
  const previousMisses=db.prepare(
    "SELECT key FROM location_jobs WHERE next_attempt IS NULL AND json_extract(result,'$.status')='pending' AND COALESCE(json_extract(result,'$.reason'),'')<>'google-coordinate-license-unverified'");
  const recordRevision=db.prepare('INSERT OR IGNORE INTO location_source_retries VALUES(?,?)');
  const requeue=db.prepare('UPDATE location_jobs SET attempts=0,next_attempt=?,first_attempt=? WHERE key=?');
  const pending=new Map();
  let monitoring=false;
  const status=row=>{
    const result=JSON.parse(row.result);
    return {...result,attempts:row.attempts,final:row.next_attempt===null,
      elapsedMs:result.elapsedMs,retryAfterMs:row.next_attempt===null?undefined:Math.max(0,row.next_attempt-now())};
  };
  async function tryLocator(locator,request) {
    try {
      const result=await locator(request);
      if(result.status==='located'&&(result.previewOnly||!isSavablePlace(result.place))){
        return {status:'pending',reason:'unlicensed-or-invalid',finalType:result.finalType};
      }
      return result;
    } catch {
      return {status:'pending',reason:'source-unavailable',retryable:true};
    }
  }
  return {
    async locate({country,url,address,name}={}) {
      country=boundedString(country,2).toUpperCase();
      url=boundedString(url,4096);
      address=boundedString(address,300);
      const key=hash(country,url), existing=byKey.get(key);
      if(existing)return status(existing);
      if(pending.has(key))return pending.get(key);
      const task=(async()=>{
        const started=now();
        const result=await tryLocator(initial,{country,url,address,name:boundedString(name,300)});
        const genuine=result.finalType==='google-maps-place';
        if(!genuine) return {...result,final:!result.retryable};
        // Authorization is not a transient lookup failure; do not keep retrying it.
        const next=result.status==='pending'&&result.reason!=='google-coordinate-license-unverified'?now()+delays[0]:null;
        const wire=JSON.stringify({...result,elapsedMs:now()-started});
        insert.run(key,country,url,address,started,0,next,wire,wire);
        return status(byKey.get(key));
      })().finally(()=>pending.delete(key));
      pending.set(key,task);
      return task;
    },
    async run(limit=8) {
      if(monitoring)return [];
      monitoring=true;
      try {
        const outcomes=[];
        for(const job of due.all(now(),limit)){
          const result=await tryLocator(repair,{country:job.country,url:job.url,address:job.address});
          const attempts=job.attempts+1;
          const resolved=result.status==='located';
          const next=!resolved&&result.reason!=='google-coordinate-license-unverified'&&attempts<delays.length?now()+delays[attempts]:null;
          // Only a confirmed place enters the queue. Transient errors cannot reclassify it.
          const outcome=resolved?result:{...result,status:'pending',finalType:'google-maps-place'};
          const elapsedMs=now()-job.first_attempt;
          save.run(attempts,next,JSON.stringify({...outcome,elapsedMs}),job.key);
          if(resolved)resolvedAlert.run(job.key);
          else if(next===null&&outcome.reason!=='google-coordinate-license-unverified')alert.run(job.key,now(),outcome.reason||'unconfirmed');
          outcomes.push({key:job.key,attempts,elapsedMs,status:outcome.status,reason:outcome.reason});
        }
        return outcomes;
      }finally{monitoring=false;}
    },
    requeuePending(revision) {
      if (!/^[a-zA-Z0-9._-]{1,80}$/.test(revision || '')) throw new TypeError('A source revision is required');
      if (monitoring) return 0;
      db.exec('BEGIN IMMEDIATE');
      try {
        let queued=0;
        const started=now();
        for (const {key} of previousMisses.all()) {
          if (!recordRevision.run(key,revision).changes) continue;
          queued+=Number(requeue.run(started+delays[0],started,key).changes);
        }
        db.exec('COMMIT');
        return queued;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    seedVerified(request,place) {
      if(!isSavablePlace(place))throw new TypeError('Verified open position and license required');
      const key=hash(request.country,request.url);
      const data=JSON.stringify({status:'located',finalType:'google-maps-place',place,elapsedMs:0});
      insert.run(key,request.country,request.url,'',now(),0,null,data,data);
    },
    verified({country,url}) {
      const row=byKey.get(hash(boundedString(country,2).toUpperCase(),boundedString(url,4096)));
      if(!row)return null;
      const result=JSON.parse(row.result);
      return result.status==='located'&&isSavablePlace(result.place)?result.place:null;
    },
    alerts:()=>db.prepare(
      'SELECT location_alerts.* FROM location_alerts JOIN location_jobs USING (key) WHERE next_attempt IS NULL ORDER BY created'
    ).all(),
    close:()=>db.close()
  };
}
