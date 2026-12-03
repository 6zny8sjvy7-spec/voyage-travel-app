// Server-side only. The authorized travel session supplies the existing display name.
// Existing RLS and password-profile/identity functions remain unchanged. Shared travel password permits same-room nickname impersonation by design.
// Firebase UID is room-scoped canonical nickname; no extra user registration. A nickname rename needs migration policy.
// Integration must validate real REST projections, actual signing, session expiry, origin checks, rate limiting and Firebase rules before release.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function chooseChatIdentity({roomId,trip,profile,identity,membership}){
 if(!uuid.test(roomId)||!trip||trip.id!==roomId||!Array.isArray(trip.people))throw Error("CHAT_ACCESS_DENIED");
 const valid=n=>typeof n==="string"&&n===n.trim()&&n.length>=1&&n.length<=30&&!["我","裝置恢復","裝置配對"].includes(n);
 const canonical=trip.people.filter(valid),fold=n=>n.normalize("NFKC").toLowerCase();
 // For existing members without a password profile, the login nickname is only a display name.
 // Room access must already have been proven by the server.
 const memberName=membership===true&&uuid.test(identity?.id)?
  (trip.owner===identity.id?trip.ownerNickname:identity.nickname):null;
 const nickname=profile??memberName;
 if(!valid(nickname)||!canonical.includes(nickname)||canonical.filter(n=>fold(n)===fold(nickname)).length!==1)throw Error("CHAT_ACCESS_DENIED");
 return {roomId,nickname,members:[...new Set(canonical)].filter(n=>canonical.filter(x=>fold(x)===fold(n)).length===1)};
}
export async function loadAuthorizedContext({fetcher,base,publicKey,bearer,roomId,signal}){
 if(base!=="https://jebxjyxpuxgnmowndhqb.supabase.co"||typeof publicKey!=="string"||!publicKey||typeof bearer!=="string"||!bearer||!uuid.test(roomId))throw Error("CHAT_ACCESS_DENIED");
 const call=async(path,method="GET")=>{
  const res=await fetcher(base+path,{method,headers:{apikey:publicKey,Authorization:"Bearer "+bearer,Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json"}:{})},...(method==="POST"?{body:"{}"}:{}),redirect:"error",signal});
  if(!res.ok)throw Error("CHAT_ACCESS_DENIED");return res.json();
 };
 const user=await call("/auth/v1/user");if(!user?.id)throw Error("CHAT_ACCESS_DENIED");
 // RLS authorizes the selected trip; only names/owner are retrieved, not the itinerary.
 const rows=await call("/rest/v1/voyage_trips?id=eq."+roomId+"&select=id,owner,people:payload-%3Epeople,ownerNickname:payload-%3E%3EfriendsOwnerNickname");
 if(!Array.isArray(rows)||rows.length!==1)throw Error("CHAT_ACCESS_DENIED");
 const profiles=await call("/rest/v1/rpc/voyage_trip_password_profiles","POST");
 if(!profiles||typeof profiles!=="object"||Array.isArray(profiles))throw Error("CHAT_ACCESS_DENIED");
 if(Object.prototype.hasOwnProperty.call(profiles,roomId))return {trip:rows[0],profile:profiles[roomId],identity:null,membership:false};
 const identity=await call("/rest/v1/rpc/voyage_identity","POST");
 if(!uuid.test(identity?.id))throw Error("CHAT_ACCESS_DENIED");
 let membership=rows[0].owner===identity.id;
 if(!membership){
  const m=await call("/rest/v1/voyage_members?trip_id=eq."+roomId+"&user_id=eq."+identity.id+"&select=trip_id,user_id");
  membership=Array.isArray(m)&&m.length===1&&m[0].trip_id===roomId&&m[0].user_id===identity.id;
 }
 return {trip:rows[0],profile:null,identity,membership};
}
export async function issueChatLease({roomId,bearer,loadContext,uidFor,sign,now=()=>Math.floor(Date.now()/1000)}){
 if(typeof bearer!=="string"||bearer.length<20||bearer.length>8192||!uuid.test(roomId))throw Error("CHAT_ACCESS_DENIED");
 const context=await loadContext({roomId,bearer}),identity=chooseChatIdentity({roomId,...context});
 const uid=await uidFor(identity.roomId,identity.nickname);
 if(typeof uid!=="string"||!/^vc_[0-9a-f]{64}$/.test(uid))throw Error("CHAT_UID_INVALID");
 const issued=now(),until=issued+600;
 if(!Number.isSafeInteger(issued)||issued<=0)throw Error("CHAT_CLOCK_INVALID");
 const claims={chat_room:roomId,chat_name:identity.nickname,chat_until:until};
 const members=await Promise.all(identity.members.map(async name=>({id:await uidFor(roomId,name),name})));if(members.some(m=>!/^vc_[0-9a-f]{64}$/.test(m.id))||new Set(members.map(m=>m.id)).size!==members.length)throw Error("CHAT_MEMBER_MAP_INVALID");
 const token=await sign({uid,claims,issued,expires:issued+300});
 if(typeof token!=="string"||!token)throw Error("CHAT_SIGN_FAILED");
 return {token,uid,roomId,nickname:identity.nickname,expiresAt:until,members};
}
export async function firebaseChatUid(roomId,nickname){
 const bytes=new TextEncoder().encode(JSON.stringify(["voyage-chat-room-nickname-v1",roomId,nickname]));
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return "vc_"+Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
}
export async function signFirebaseCustomToken({serviceEmail,privateKeyPem,uid,claims,issued,expires}){
 if(typeof serviceEmail!=="string"||!/^[A-Za-z0-9._-]+@voyage-chat-3de0a\.iam\.gserviceaccount\.com$/.test(serviceEmail)||typeof privateKeyPem!=="string"||!privateKeyPem.includes("-----BEGIN PRIVATE KEY-----"))throw Error("CHAT_SIGNER_UNCONFIGURED");
 const enc=new TextEncoder(),b64url=b=>{let s="";for(const n of b)s+=String.fromCharCode(n);return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")};
 const der=Uint8Array.from(atob(privateKeyPem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const header=b64url(enc.encode(JSON.stringify({alg:"RS256",typ:"JWT"}))),payload=b64url(enc.encode(JSON.stringify({iss:serviceEmail,sub:serviceEmail,aud:"https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",iat:issued,exp:expires,uid,claims})));
 const input=header+"."+payload;
 return input+"."+b64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(input))));
}
