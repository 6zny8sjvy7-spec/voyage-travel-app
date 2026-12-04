// Isolated quota ledger: does not run migrations or touch production data.
// Conservative reservation, not an account-wide provider billing measurement.
const DAY=86400000, CAP=600000, RESERVE=20000, GAP=20000;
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
 return row?{allowed:true,reservedMs:row.reserved,warning:warningBand(row.reserved)}:{allowed:false,reason:'quota-or-acquisition-wait'};
}
