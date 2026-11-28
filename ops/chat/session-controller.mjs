// Draft client session controller: dedicated Firebase Auth instance per active room, in-memory only.
// Integrate with existing Supabase token refresh. On room change stop listeners before closing; never persist Firebase custom tokens.
// Real Firebase claim exchange, expiry, lease renewal and browser validation still required.
export function createChatSession({sdk,auth,roomId,getExistingToken,fetchLease,now=()=>Math.floor(Date.now()/1000),isOnline=()=>navigator.onLine!==false}){
 if(!sdk||!auth||typeof getExistingToken!=="function"||typeof fetchLease!=="function"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(roomId))throw Error("CHAT_SESSION_CONTEXT");
 let lease=null,flight=null,closed=false,closing=null,initialized=false,expectedUid=null;
 const valid=l=>l&&l.roomId===roomId&&/^vc_[0-9a-f]{64}$/.test(l.uid)&&typeof l.nickname==="string"&&l.nickname.length>0&&l.nickname.length<=30&&Number.isSafeInteger(l.expiresAt)&&l.expiresAt>now()+45&&l.expiresAt<=now()+900;
 // The authorized room roster is returned by the issuer, not inferred from account counts.
 const copyLease=l=>({...l,members:l.members.map(m=>({...m}))});
 function validateRoster(next){
  if(!Array.isArray(next.members)||next.members.length<1)throw Error("CHAT_ROSTER_INVALID");
  const ids=new Set(),names=new Set(),members=[];
  for(const m of next.members){
   if(!m||typeof m.id!=="string"||!/^vc_[0-9a-f]{64}$/.test(m.id)||typeof m.name!=="string"||m.name!==m.name.trim()||m.name.length<1||m.name.length>30||["我","裝置恢復","裝置配對"].includes(m.name))throw Error("CHAT_ROSTER_INVALID");
   const fold=m.name.normalize("NFKC").toLowerCase();
   if(ids.has(m.id)||names.has(fold))throw Error("CHAT_ROSTER_AMBIGUOUS");
   ids.add(m.id);names.add(fold);members.push({id:m.id,name:m.name});
  }
  if(!members.some(m=>m.id===next.uid&&m.name===next.nickname))throw Error("CHAT_ROSTER_IDENTITY_MISMATCH");
  return members;
 }
 const safe=()=>{if(closed)throw Error("CHAT_SESSION_CLOSED");if(!isOnline())throw Error("CHAT_OFFLINE")};
 async function refresh(){
  safe();
  if(!initialized){await sdk.setPersistence(auth,sdk.inMemoryPersistence);initialized=true;safe()}
  const bearer=await getExistingToken();safe();
  if(typeof bearer!=="string"||bearer.length<20)throw Error("CHAT_EXISTING_LOGIN_REQUIRED");
  const next=await fetchLease({roomId,bearer});safe();
  if(!valid(next)||typeof next.token!=="string"||!next.token||(expectedUid&&next.uid!==expectedUid))throw Error("CHAT_LEASE_INVALID");
  const members=validateRoster(next);
  const cred=await sdk.signInWithCustomToken(auth,next.token);safe();
  const user=cred?.user;
  if(!user||user.uid!==next.uid||auth.currentUser?.uid!==next.uid)throw Error("CHAT_IDENTITY_MISMATCH");
  const result=await user.getIdTokenResult();safe();
  const c=result?.claims;
  if(!c||c.chat_room!==roomId||c.chat_name!==next.nickname||c.chat_until!==next.expiresAt)throw Error("CHAT_CLAIMS_MISMATCH");
  expectedUid=next.uid;
  lease={roomId,uid:next.uid,nickname:next.nickname,expiresAt:next.expiresAt,members};return copyLease(lease);
 }
 function ensure(){
  try{safe()}catch(e){return Promise.reject(e)}
  if(flight)return flight;
  if(lease&&lease.expiresAt>now()+60&&auth.currentUser?.uid===lease.uid)return Promise.resolve(copyLease(lease));
  flight=refresh().catch(async e=>{lease=null;try{await sdk.signOut(auth)}catch{}throw e}).finally(()=>{flight=null});
  return flight;
 }
 return {ensure,async assertAuthorized(ctx){const l=await ensure();if(ctx?.roomId!==roomId||ctx.uid!==l.uid)throw Error("CHAT_SCOPE_MISMATCH");return l},close(){if(closing)return closing;closed=true;lease=null;closing=(async()=>{try{await flight}catch{}await sdk.signOut(auth)})();return closing}};
}
