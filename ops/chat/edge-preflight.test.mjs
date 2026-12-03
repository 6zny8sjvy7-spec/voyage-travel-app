import test from 'node:test';
import assert from 'node:assert/strict';
const room='12345678-1234-1234-1234-123456789abc', owner='12345678-1234-1234-1234-123456789abd';
const origin='https://6zny8sjvy7-spec.github.io',base='https://jebxjyxpuxgnmowndhqb.supabase.co',url=base+'/functions/v1/voyage-chat-auth';
const bearer='synthetic-test-session-abcdefghijklmnopqrstuvwxyz';
test('actual staged edge handler uses real authorization path and never issues a token in preflight',async()=>{
 const project='voyage-chat-3de0a',pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const pem='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
 const vars={SUPABASE_URL:base,SUPABASE_ANON_KEY:'synthetic-public-key',VOYAGE_FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:'synthetic@'+project+'.iam.gserviceaccount.com',private_key:pem}),VOYAGE_FIREBASE_WEB_CONFIG:JSON.stringify({projectId:project,authDomain:project+'.firebaseapp.com',apiKey:'AIza'+'a'.repeat(35),appId:'1:123:web:synthetic'})};
 let handler,calls=[];
 const realFetch=globalThis.fetch;
 globalThis.Deno={env:{get:k=>vars[k]},serve:fn=>{handler=fn}};
 globalThis.fetch=async (u,opts)=>{
  calls.push([u,opts.method]);assert.equal(opts.headers.Authorization,'Bearer '+bearer);assert.equal(opts.headers.apikey,'synthetic-public-key');
  if(u===base+'/auth/v1/user')return Response.json({id:owner});
  if(u.startsWith(base+'/rest/v1/voyage_trips?'))return Response.json([{id:room,owner,ownerNickname:'既有擁有者',people:['既有擁有者','既有旅伴']}]);
  if(u===base+'/rest/v1/rpc/voyage_trip_password_profiles')return Response.json({[room]:'既有旅伴'});
  throw Error('Unexpected endpoint');
 };
 try{
  await import('./edge-issuer.ts');
  assert.equal(typeof handler,'function');
  const make=(path='',opts={})=>new Request(url+path,{method:'POST',headers:{origin,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},body:JSON.stringify({roomId:room}),...opts});
  const normal=await handler(make());assert.equal(normal.status,503);assert.deepEqual(await normal.json(),{code:'CHAT_NOT_RELEASED'});assert.equal(calls.length,0);
  const ready=await handler(new Request(url,{headers:{origin}}));assert.equal(ready.status,200);assert.deepEqual(await ready.json(),{signerReady:true,issuanceEnabled:false});
  const path='?verify=existing-session';
  const anon=await handler(make(path,{headers:{origin,'Content-Type':'application/json'}}));assert.equal(anon.status,401);
  const cross=await handler(make(path,{headers:{origin:'https://untrusted.invalid',Authorization:'Bearer '+bearer}}));assert.equal(cross.status,403);
  const malformed=await handler(make(path,{body:JSON.stringify({roomId:room,extra:true})}));assert.equal(malformed.status,400);assert.equal(calls.length,0);
  const verified=await handler(make(path));assert.equal(verified.status,200);
  assert.deepEqual(await verified.json(),{eligible:true,nickname:'既有旅伴',memberCount:2,signerReady:true,configReady:true,issuanceEnabled:false});
  assert.equal(calls.length,3);assert.ok(calls.every(([u])=>!u.includes('save')&&!u.includes('firestore')&&!u.includes('identitytoolkit')));
  const invalid=await handler(make(path,{body:JSON.stringify({roomId:'12345678-1234-1234-1234-123456789abe'})}));assert.equal(invalid.status,403);
 }finally{globalThis.fetch=realFetch;delete globalThis.Deno}
});
