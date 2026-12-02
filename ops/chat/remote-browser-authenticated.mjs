// GitHub-hosted isolated QA only. Never log bearer tokens or Firebase leases.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base='https://jebxjyxpuxgnmowndhqb.supabase.co/functions/v1/voyage-chat-ci-check';
const audience='voyage-chat-isolated-ci-v1';
const origin='https://6zny8sjvy7-spec.github.io/voyage-travel-app/__qa_ci__';
const room='a287e166-6a70-459e-90f4-29717b4cf75b';
const sdkBase='https://www.gstatic.com/firebasejs/11.10.0/';
const tokenUrl=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
tokenUrl.searchParams.set('audience',audience);
const tokenResponse=await fetch(tokenUrl,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(15000)});
assert.equal(tokenResponse.status,200,'OIDC issuance');
const jwt=(await tokenResponse.json()).value;
let grantResponse;
for(let i=0;i<5;i++){
 grantResponse=await fetch(base,{method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(30000)});
 if(grantResponse.ok)break;
 if(i<4)await new Promise(r=>setTimeout(r,10000));
}
assert.equal(grantResponse.status,200,'Scoped QA grant');
const {config,leases}=await grantResponse.json();
assert.equal(config.projectId,'voyage-chat-3de0a');
assert.equal(leases.length,2);
assert.ok(leases.every(l=>l.roomId===room));
assert.notEqual(leases[0].uid,leases[1].uid);
const browser=await chromium.launch();
let stage='browser';
try{
 const pages=[];
 for(const lease of leases){
  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route(origin,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated QA</title>'}));
  const page=await context.newPage();await page.goto(origin);
  stage='SDK and auth';
  await page.evaluate(async({sdkBase,config,lease})=>{
   const app=await import(sdkBase+'firebase-app.js'),auth=await import(sdkBase+'firebase-auth.js'),fs=await import(sdkBase+'firebase-firestore.js');
   const instance=app.initializeApp(config);
   const a=auth.initializeAuth(instance,{persistence:auth.inMemoryPersistence});
   const credentials=await auth.signInWithCustomToken(a,lease.token);
   if(credentials.user.uid!==lease.uid)throw Error('QA_UID');
   const db=fs.getFirestore(instance);
   window.qa={fs,db,lease,ref:id=>fs.doc(db,'rooms',lease.roomId,'messages',id)};
  },{sdkBase,config,lease});
  pages.push(page);
 }
 const [a,b]=pages;
 const id='ci-'+process.env.GITHUB_RUN_ID+'-'+process.env.GITHUB_RUN_ATTEMPT;
 const waitFor=async(page,revision,retracted,text)=>{
  await page.waitForFunction(({revision,retracted,text})=>window.observed?.revision===revision&&window.observed?.retracted===retracted&&window.observed?.text===text,{revision,retracted,text},{timeout:35000});
 };
 stage='listener';
 await b.evaluate(id=>{
  const {fs,ref}=qa;window.observed=null;
  window.stop=fs.onSnapshot(ref(id),{includeMetadataChanges:true},snap=>{
   if(snap.exists()&&!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites){const d=snap.data();window.observed={revision:d.revision??0,retracted:d.retracted??false,text:d.text,time:d.serverTime?.toMillis()}}
  });
 },id);
 stage='send';
 await a.evaluate(async id=>{const {fs,ref,lease}=qa;await fs.setDoc(ref(id),{id,roomId:lease.roomId,senderId:lease.uid,displayName:lease.nickname,text:'CI synthetic original',replyTo:null,serverTime:fs.serverTimestamp()})},id);
 await waitFor(b,0,false,'CI synthetic original');
 const original=await b.evaluate(()=>window.observed.time);
 stage='peer edit rejection';
 assert.equal(await b.evaluate(async id=>{try{await qa.fs.updateDoc(qa.ref(id),{text:'unauthorized',revision:1,retracted:false,changedAt:qa.fs.serverTimestamp()});return false}catch(e){return e.code==='permission-denied'}},id),true);
 stage='own edit';
 await a.evaluate(async id=>qa.fs.updateDoc(qa.ref(id),{text:'CI synthetic edited',revision:1,retracted:false,changedAt:qa.fs.serverTimestamp()}),id);
 await waitFor(b,1,false,'CI synthetic edited');
 assert.equal(await b.evaluate(()=>window.observed.time),original);
 stage='own recall';
 await a.evaluate(async id=>qa.fs.updateDoc(qa.ref(id),{text:'',revision:2,retracted:true,changedAt:qa.fs.serverTimestamp()}),id);
 await waitFor(b,2,true,'');
 assert.equal(await b.evaluate(()=>window.observed.time),original);
 stage='resurrection rejection';
 assert.equal(await a.evaluate(async id=>{try{await qa.fs.updateDoc(qa.ref(id),{text:'resurrect',revision:3,retracted:false,changedAt:qa.fs.serverTimestamp()});return false}catch(e){return e.code==='permission-denied'}},id),true);
 stage='server readback';
 assert.equal(await b.evaluate(async id=>{const d=(await qa.fs.getDocFromServer(qa.ref(id))).data();return d.retracted===true&&d.text===''&&d.revision===2},id),true);
 console.log('Isolated two-browser sessions: auth, live send, peer deny, own edit, recall, stable timestamp, resurrection deny, server readback PASS');
}catch(e){console.error('QA failed stage:',stage);process.exitCode=1}
finally{await browser.close()}
