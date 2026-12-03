// Authoritative usage sample required. Never estimate missing remote usage as zero.
// No quota writes, deletes, or automatic enabling of billing.
export const firestoreFreeLimits=Object.freeze({storageBytes:1073741824,dailyReads:50000,dailyWrites:20000,dailyDeletes:20000,monthlyEgressBytes:10737418240});
export function assessChatQuota({usage,limits=firestoreFreeLimits,previous={},source,observedAt,now=Date.now(),maxAgeMs=3600000}){
 if(typeof source!=='string'||!source.trim()||!Number.isFinite(observedAt)||observedAt>now||now-observedAt>maxAgeMs)return {verified:false,reason:'STALE_OR_MISSING_USAGE',alerts:[]};
 const thresholds=[50,70,85,95,100],alerts=[],levels={};
 for(const k of Object.keys(limits)){
  const limit=limits[k],used=usage?.[k];if(!Number.isFinite(limit)||limit<=0||!Number.isFinite(used)||used<0)return {verified:false,reason:'INCOMPLETE_USAGE',alerts:[]};
  const percent=100*used/limit,level=thresholds.filter(x=>percent>=x).at(-1)??0;
  levels[k]=level;if(level>(previous[k]??0))alerts.push({metric:k,level,used,limit});
 }
 return {verified:true,levels,alerts};
}
