import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseChatIdentity,loadAuthorizedContext,issueChatLease,firebaseChatUid,signFirebaseCustomToken} from './auth-bridge.mjs';
const roomId='12345678-1234-1234-1234-123456789abc',other='12345678-1234-1234-1234-123456789abd';
const trip={id:roomId,owner:'owner',ownerNickname:'Owner',people:['Owner','A','B']};
const bearer='synthetic-test-bearer-not-a-real-token';
test('server profile wins over untrusted metadata; room scope and exact canonical names',async()=>{
 assert.equal(chooseChatIdentity({roomId,trip,profile:'A',identity:{id:'member',nickname:'B'},membership:true}).nickname,'A');
 assert.equal(chooseChatIdentity({roomId,trip,identity:{id:'owner',nickname:'B'},membership:true}).nickname,'Owner');
 assert.throws(()=>chooseChatIdentity({roomId,trip,identity:{id:'member',nickname:'B'},membership:true}),/CHAT_ACCESS_DENIED/);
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
test('unauthorized trip, missing profile, or mismatched context never invokes signer',async()=>{
 let signed=0;
 for(const context of [{trip:{...trip,id:other},profile:'A'},{trip,profile:null,identity:{id:'member',nickname:'A'},membership:true},{trip,profile:'Missing'}]){
  await assert.rejects(issueChatLease({roomId,bearer,loadContext:async()=>context,uidFor:firebaseChatUid,sign:async()=>{signed++;return 'bad'}}),/CHAT_ACCESS_DENIED/);
 }
 assert.equal(signed,0);
});
test('local RSA signing and claims format, using only generated throwaway key',async()=>{
 const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const pem='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
 const uid=await firebaseChatUid(roomId,'A'),claims={chat_room:roomId,chat_name:'A',chat_until:1800000600};
 const token=await signFirebaseCustomToken({serviceEmail:'synthetic@voyage-chat-3de0a.iam.gserviceaccount.com',privateKeyPem:pem,uid,claims,issued:1800000000,expires:1800000300});
 const [h,p,s]=token.split('.');assert.equal(JSON.parse(Buffer.from(h,'base64url')).alg,'RS256');const payload=JSON.parse(Buffer.from(p,'base64url'));assert.equal(payload.uid,uid);assert.deepEqual(payload.claims,claims);
 assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pair.publicKey,Buffer.from(s,'base64url'),new TextEncoder().encode(h+'.'+p)));
});
