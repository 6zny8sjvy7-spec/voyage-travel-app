// Shared local reservation ledger; does not modify trip or collection records.
// Conservative reservation, not an account-wide provider billing measurement.
const DAY=86400000, CAP=600000, RESERVE=20000, GAP=20000;
export const nextUtcDay=now=>DAY*(Math.floor(now/DAY)+1)-now;
export const quotaSchema='CREATE TABLE IF NOT EXISTS browser_qa_budget (day INTEGER PRIMARY KEY, reserved INTEGER NOT NULL, last_start INTEGER NOT NULL)';
export function warningBand(ms){return [95,85,70,50].find(p=>ms>=CAP*p/100)||0}
export async function reserveBrowser(db,{now=Date.now(),freeConfirmed=false,accountUsageMs=null,localOnly=false,activeSessions=0,allowedAcquisitions=0}={}){
 if(!freeConfirmed||(!localOnly&&(!Number.isFinite(accountUsageMs)||accountUsageMs<0)))return {allowed:false,reason:'account-usage-unverified'};
 // Local-only reservation is not an account balance; the provider enforces the free-plan cap.
 if(localOnly&&accountUsageMs==null)accountUsageMs=0;
 if(!Number.isFinite(accountUsageMs)||accountUsageMs<0)return {allowed:false,reason:'account-usage-unverified'};
 if(!Number.isSafeInteger(now)||!Number.isInteger(activeSessions)||activeSessions<0||!Number.isInteger(allowedAcquisitions))return {allowed:false,reason:'provider-limits-unverified'};
 if(activeSessions>=3||allowedAcquisitions<1)return {allowed:false,reason:'provider-limit'};
 const day=Math.floor(now/DAY);
 // Max of provider snapshot and local reservations; do not double count their overlap.
 // Keep a reserve on failure as provider may still be closing a session.
 const row=await db.prepare(`INSERT INTO browser_qa_budget(day,reserved,last_start)
 SELECT ?,?+?,? WHERE ?+?<=?
 ON CONFLICT(day) DO UPDATE SET reserved=max(reserved,?)+?,last_start=?
 WHERE last_start<=? AND max(reserved,?)+?<=?
 RETURNING reserved`).bind(day,accountUsageMs,RESERVE,now,accountUsageMs,RESERVE,CAP,accountUsageMs,RESERVE,now,now-GAP,accountUsageMs,RESERVE,CAP).first();
 if(row)return {allowed:true,reservedMs:row.reserved,warning:warningBand(row.reserved),day,reservedAt:now};
 const current=await db.prepare('SELECT reserved,last_start FROM browser_qa_budget WHERE day=?').bind(day).first();
 const atCap=Math.max(current?.reserved||0,accountUsageMs)+RESERVE>CAP;
 return {allowed:false,reason:atCap?'daily-reservation-cap':'acquisition-wait',retryAfterMs:atCap?nextUtcDay(now):Math.max(1000,(current?.last_start||now)+GAP-now)};

}

 // Only refund after a verified close, against the exact reservation receipt.
 // Measured wall time plus 1s is a conservative local estimate, not billed usage.
 // A CAS on last_start prevents duplicate refunds after another launch.
export async function settleBrowser(db,slot,elapsedMs){
   if(!slot?.allowed||!Number.isSafeInteger(slot.day)||!Number.isSafeInteger(slot.reservedAt)||!Number.isFinite(elapsedMs)||elapsedMs<0)return false;
   const actual=Math.max(1000,Math.ceil(elapsedMs)+1000);
   const delta=actual-RESERVE;
   if(delta===0)return true;
   const result=await db.prepare('UPDATE browser_qa_budget SET reserved=max(0,reserved+?) WHERE day=? AND last_start=? AND reserved=?').bind(delta,slot.day,slot.reservedAt,slot.reservedMs).run();
   return !!result.meta.changes;
 }
