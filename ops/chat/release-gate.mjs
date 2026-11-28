// Release evidence validator, not an automatic deployer. No database writes. Never commit real IDs, hashes, payloads or secrets to public GitHub.
// All booleans must come from independently observed checks. Not a substitute for full release review or actual remote recovery.
export function assertChatRelease({before,after,allowedFiles,changedFiles,checks}){
 const fail=code=>{throw Error(code)};
 if(!before||!after||!Array.isArray(before.trips)||!Array.isArray(after.trips)||!Array.isArray(changedFiles)||!Array.isArray(allowedFiles))fail("RELEASE_EVIDENCE_MISSING");
 const required=["freshBackupAllCurrent","independentRestoreVerified","rulesEmulatorPassed","existingLoginPassed","concurrentEditPassed","offlineReconnectPassed","noLegacyStorageWrites","noTripSaveOnChatOpenClose","sameProductionEntry","noDataMigration"];
 if(required.some(k=>checks?.[k]!==true))fail("RELEASE_GATE_NOT_PASSED");
 if(changedFiles.some(f=>!allowedFiles.includes(f)&&!f.startsWith("ops/chat/")))fail("UNAPPROVED_FILE_CHANGE");
 const ids=new Set(after.trips.map(t=>t.id));
 if(ids.size!==after.trips.length||new Set(before.trips.map(t=>t.id)).size!==before.trips.length)fail("DUPLICATE_TRIP_ID");
 const next=new Map(after.trips.map(t=>[t.id,t]));
 for(const old of before.trips){
  const cur=next.get(old.id);
  if(!cur||!Number.isSafeInteger(cur.version)||!Number.isSafeInteger(old.version)||cur.version<old.version)fail("TRIP_REMOVED_OR_ROLLED_BACK");
  if(cur.owner!==old.owner)fail("TRIP_OWNER_CHANGED");
  if(cur.version===old.version&&cur.hash!==old.hash)fail("SAME_VERSION_PAYLOAD_CHANGED");
  if(cur.restoredHash!==cur.hash)fail("CURRENT_RESTORE_MISMATCH");
  // A higher version could still carry a stale payload. Require reviewed intervening revisions,
  // and preserve the exact pre-release version in history; version numbers alone are insufficient.
  if(cur.version>old.version&&(cur.beforeVersionHash!==old.hash||cur.interveningChangesReviewed!==true))fail("CONCURRENT_CHANGE_NOT_VERIFIED");
 }
 for(const cur of after.trips)if(cur.hash!==cur.restoredHash||cur.remoteCurrentVerified!==true)fail("CURRENT_REVISION_NOT_PROTECTED");
 if(before.membersHash!==after.membersHash&&checks.membershipChangesReviewed!==true)fail("MEMBER_CHANGE_NOT_REVIEWED");
 if(before.activityHash!==after.activityHash&&checks.activityChangesReviewed!==true)fail("ACTIVITY_CHANGE_NOT_REVIEWED");
 return {pass:true,checkedTrips:after.trips.length};
}
