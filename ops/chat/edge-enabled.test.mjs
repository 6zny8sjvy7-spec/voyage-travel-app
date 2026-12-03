// Exact issuer with only the release flag switched in a temporary copy. No real keys, accounts or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {firebaseChatUid} from './auth-bridge.mjs';
const base='https://jebxjyxpuxgnmowndhqb.supabase.co', origin='https://6zny8sjvy7-spec.github.io';
const room='12345678-1234-1234-1234-123456789abc',other='12345678-1234-1234-1234-123456789abe',owner='12345678-1234-1234-1234-123456789abd';
const project='voyage-chat-3de0a',bearer='synthetic-only-existing-session-test';
test('actual issuer enabled path: canonical existing session, verified signed claims, rejects unauthorized room and no travel writes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'voyage-issuer-enabled-')),previousFetch=globalThis.fetch,previousDeno=globalThis.Deno;
 try{
  const source=await readFile(new URL('./edge-issuer.ts',import.meta.url),'utf8');
  const flag='const ISSUANCE_ENABLED = false;';
  assert.equal(source.split(flag).length,2);
  await writeFile(join(dir,'index.ts'),source.replace(flag,'const ISSUANCE_ENABLED = true;'));
  for(const file of ['auth-bridge.mjs','firebase-web-config.mjs'])await copyFile(new URL('./'+file,import.meta.url),join(dir,file));
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const pem='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
  const config={projectId:project,authDomain:project+'.firebaseapp.com',apiKey:'AIza'+'a'.repeat(35),appId:'1:123:web:synthetic'};
  const vars={SUPABASE_URL:base,SUPABASE_ANON_KEY:'synthetic-public-key',VOYAGE_FIREBASE_WEB_CONFIG:JSON.stringify(config),VOYAGE_FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:'synthetic@'+project+'.iam.gserviceaccount.com',private_key:pem})};
  let handler,calls=[];
  globalThis.Deno={env:{get:key=>vars[key]},serve:fn=>{handler=fn}};
  globalThis.fetch=async(url,opts)=>{
   calls.push([url,opts.method]);
   assert.equal(opts.headers.Authorization,'Bearer '+bearer);
   if(url===base+'/auth/v1/user')return Response.json({id:owner});
   if(url.startsWith(base+'/rest/v1/voyage_trips?'))return Response.json(new URL(url).searchParams.get('id')==='eq.'+room?[{id:room,owner,ownerNickname:'Owner',people:['Owner','A','B']}]:[]);
   if(url===base+'/rest/v1/rpc/voyage_trip_password_profiles')return Response.json({[room]:'A'});
   throw Error('Unexpected network or travel write');
  };
  await import(pathToFileURL(join(dir,'index.ts')).href);
  const req=(roomId=room,headers={origin,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},body=JSON.stringify({roomId}))=>new Request(base+'/functions/v1/voyage-chat-auth',{method:'POST',headers,body});
  const ready=await handler(new Request(base+'/functions/v1/voyage-chat-auth',{headers:{origin}}));
  assert.equal(ready.status,200);assert.deepEqual(await ready.json(),{signerReady:true,issuanceEnabled:true,firebase:config});
  assert.equal((await handler(req(room,{origin}))).status,401);
  assert.equal((await handler(req(room,{origin:'https://invalid.example',Authorization:'Bearer '+bearer}))).status,403);
  assert.equal((await handler(req(room,undefined,JSON.stringify({roomId:room,extra:true})))).status,400);
  assert.equal(calls.length,0);
  assert.equal((await handler(req(other))).status,403);
  const authorized=await handler(req());assert.equal(authorized.status,200);
  const lease=await authorized.json();
  assert.equal(lease.nickname,'A');assert.equal(lease.roomId,room);
  assert.equal(lease.uid,await firebaseChatUid(room,'A'));
  assert.deepEqual(lease.members.map(m=>m.name),['Owner','A','B']);
  const [h,p,s]=lease.token.split('.');
  const claims=JSON.parse(Buffer.from(p,'base64url'));
  assert.deepEqual(claims.claims,{chat_room:room,chat_name:'A',chat_until:lease.expiresAt});
  assert.equal(claims.uid,lease.uid);assert.equal(claims.exp-claims.iat,300);
  assert.equal(lease.expiresAt-claims.iat,600);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pair.publicKey,Buffer.from(s,'base64url'),new TextEncoder().encode(h+'.'+p)));
  assert.ok(calls.every(([url,method])=>method==='GET'||(method==='POST'&&url.endsWith('/voyage_trip_password_profiles'))));
 }finally{globalThis.fetch=previousFetch;if(previousDeno===undefined)delete globalThis.Deno;else globalThis.Deno=previousDeno;await rm(dir,{recursive:true,force:true})}
});
