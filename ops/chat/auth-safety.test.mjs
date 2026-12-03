import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseChatIdentity,loadAuthorizedContext,issueChatLease,firebaseChatUid,signFirebaseCustomToken} from './auth-bridge.mjs';
const roomId='12345678-1234-1234-1234-123456789abc',other='12345678-1234-1234-1234-123456789abd';
const owner='12345678-1234-1234-1234-123456789abb', member='12345678-1234-1234-1234-123456789aba';
const trip={id:roomId,owner,ownerNickname:'Owner',people:['Owner','A','B']};
const bearer='synthetic-test-bearer-not-a-real-token';
test('server profile wins over untrusted metadata; room scope and exact canonical names',async()=>{
 assert.equal(chooseChatIdentity({roomId,trip,profile:'A',identity:{id:member,nickname:'B'},membership:true}).nickname,'A');
 assert.equal(chooseChatIdentity({roomId,trip,identity:{id:owner,nickname:'B'},membership:true}).nickname,'Owner');
 assert.equal(chooseChatIdentity({roomId,trip,identity:{id:member,nickname:'B'},membership:true}).nickname,'B');
 assert.throws(()=>chooseChatIdentity({roomId,trip,identity:{id:member,nickname:'B'},membership:false}),/CHAT_ACCESS_DENIED/);
 assert.throws(()=>chooseChatIdentity({roomId:other,trip,profile:'A'}),/CHAT_ACCESS_DENIED/);
 assert.throws(()=>chooseChatIdentity({roomId,trip,profile:'Unknown'}),/CHAT_ACCESS_DENIED/);
 assert.throws(()=>chooseChatIdentity({roomId,trip:{...trip,people:['A','Ａ']},profile:'A'}),/CHAT_ACCESS_DENIED/);
 assert.equal(await firebaseChatUid(roomId,'A'),await firebaseChatUid(roomId,'A'));
 assert.notEqual(await firebaseChatUid(roomId,'A'),await firebaseChatUid(other,'A'));
});
test('existing authenticated profile only reads travel metadata and returns canonical roster',async()=>{
 const calls=[];
 const fetcher=async(url,opts)=>{
  calls.push([url,opts.method]);
  assert.equal(opts.headers.Authorization,'Bearer '+bearer);
  assert.equal(opts.redirect,'error');
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'device'});
  if(url.includes('/rest/v1/voyage_trips?'))return Response.json([trip]);
  if(url.endsWith('/voyage_trip_password_profiles'))return Response.json({[roomId]:'A'});
  throw Error('Unexpected endpoint');
 };
 const loadContext=()=>loadAuthorizedContext({fetcher,base:'https://jebxjyxpuxgnmowndhqb.supabase.co',publicKey:'synthetic',bearer,roomId});
 let signed=null;const result=await issueChatLease({roomId,bearer,loadContext,uidFor:firebaseChatUid,sign:async x=>{signed=x;return 'synthetic'},now:()=>1800000000});
 assert.equal(result.nickname,'A');assert.deepEqual(result.members.map(m=>m.name),trip.people);
 assert.equal(result.uid,await firebaseChatUid(roomId,'A'));assert.equal(result.expiresAt,1800000600);
 assert.deepEqual(signed.claims,{chat_room:roomId,chat_name:'A',chat_until:1800000600});
 assert.equal(calls.length,3);assert.ok(calls.every(([url])=>!url.includes('voyage_save')));
});
test('unauthorized trip, missing membership, or mismatched context never invokes signer',async()=>{
 let signed=0;
 for(const context of [{trip:{...trip,id:other},profile:'A'},{trip,profile:null,identity:{id:member,nickname:'A'},membership:false},{trip,profile:'Missing'}]){
  await assert.rejects(issueChatLease({roomId,bearer,loadContext:async()=>context,uidFor:firebaseChatUid,sign:async()=>{signed++;return 'bad'}}),/CHAT_ACCESS_DENIED/);
 }
 assert.equal(signed,0);
});
test('legacy travel login reuses nickname only after exact membership and trip checks',async()=>{
 const fetcher=async(url)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:member});
  if(url.includes('/rest/v1/voyage_trips?'))return Response.json([trip]);
  if(url.endsWith('/voyage_trip_password_profiles'))return Response.json({});
  if(url.endsWith('/voyage_identity'))return Response.json({id:member,nickname:'A'});
  if(url.includes('/voyage_members?')){
   const filters=new URL(url).searchParams;
   assert.equal(filters.get('trip_id'),'eq.'+roomId);
   assert.equal(filters.get('user_id'),'eq.'+member);
   return Response.json([{trip_id:roomId,user_id:member}]);
  }
  throw Error('Unexpected endpoint');
 };
 const context=await loadAuthorizedContext({fetcher,base:'https://jebxjyxpuxgnmowndhqb.supabase.co',publicKey:'synthetic',bearer,roomId});
 assert.equal(chooseChatIdentity({roomId,...context}).nickname,'A');
 assert.throws(()=>chooseChatIdentity({roomId,...context,identity:{id:member,nickname:'Not in roster'}}),/CHAT_ACCESS_DENIED/);
});
test('local RSA signing and claims format, using only generated throwaway key',async()=>{
 const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const pem='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
 const uid=await firebaseChatUid(roomId,'A'),claims={chat_room:roomId,chat_name:'A',chat_until:1800000600};
 const token=await signFirebaseCustomToken({serviceEmail:'synthetic@voyage-chat-3de0a.iam.gserviceaccount.com',privateKeyPem:pem,uid,claims,issued:1800000000,expires:1800000300});
 const [h,p,s]=token.split('.');assert.equal(JSON.parse(Buffer.from(h,'base64url')).alg,'RS256');const payload=JSON.parse(Buffer.from(p,'base64url'));assert.equal(payload.uid,uid);assert.deepEqual(payload.claims,claims);
 assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pair.publicKey,Buffer.from(s,'base64url'),new TextEncoder().encode(h+'.'+p)));
});

test('home readiness retries network and service failures, then uses only approved public config',async()=>{
 const {waitForChatReadiness}=await import('./home-readiness.mjs');
 const projectId='voyage-chat-3de0a',config={projectId,authDomain:projectId+'.firebaseapp.com',apiKey:'synthetic',appId:'synthetic'};
 let calls=0;const waits=[];
 const actual=await waitForChatReadiness({projectId,url:'https://example.invalid',fetcher:async(url,options)=>{
  assert.equal(options.cache,'no-store');assert.equal(options.headers,undefined);
  calls++;if(calls===1)throw Error('network');if(calls===2)return new Response(null,{status:503});
  return Response.json({issuanceEnabled:true,firebase:config});
 },wait:async ms=>{waits.push(ms)}});
 assert.deepEqual(actual,config);assert.equal(calls,3);assert.deepEqual(waits,[1000,3000]);
});
test('offline startup makes no request until online; disabled issuer and mismatched project remain closed',async()=>{
 const {waitForChatReadiness}=await import('./home-readiness.mjs');let online=false,calls=0;
 const projectId='voyage-chat-3de0a';
 const base={projectId,url:'https://example.invalid',isOnline:()=>online,wait:async ms=>{assert.equal(ms,60000);assert.equal(calls,0);online=true}};
 assert.equal(await waitForChatReadiness({...base,fetcher:async()=>{calls++;assert.equal(online,true);return Response.json({issuanceEnabled:false})}}),null);
 assert.equal(calls,1);
 for(const response of [new Response(null,{status:403}),Response.json({issuanceEnabled:true,firebase:{projectId:'wrong'}})]){
  assert.equal(await waitForChatReadiness({...base,fetcher:async()=>response,wait:async()=>{throw Error('must not retry closed gate')}}),null);
 }
});
test('readiness retry is capped at one request per minute after repeated transient errors',async()=>{
 const {waitForChatReadiness}=await import('./home-readiness.mjs');const waits=[];let calls=0;
 const result=await waitForChatReadiness({projectId:'voyage-chat-3de0a',url:'https://example.invalid',fetcher:async()=>++calls<=7?new Response(null,{status:429}):Response.json({issuanceEnabled:false}),wait:async ms=>waits.push(ms)});
 assert.equal(result,null);assert.deepEqual(waits,[1000,3000,10000,30000,60000,60000,60000]);
});
