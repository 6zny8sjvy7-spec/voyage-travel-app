// Remote browser smoke test: no login, tokens, credentials, real room access or writes.
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const issuer='https://jebxjyxpuxgnmowndhqb.supabase.co/functions/v1/voyage-chat-auth';
const sdk='https://www.gstatic.com/firebasejs/11.10.0/';
const firestore='https://firestore.googleapis.com/v1/projects/voyage-chat-3de0a/databases/(default)/documents/rooms/qa-readonly-probe/messages/nonexistent';
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch();
 try{
  const context=await browser.newContext();
  await context.route('https://6zny8sjvy7-spec.github.io/voyage-travel-app/__qa_remote_smoke__',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><title>Isolated remote smoke</title>'}));
  const page=await context.newPage();
  await page.goto('https://6zny8sjvy7-spec.github.io/voyage-travel-app/__qa_remote_smoke__');
  const data=await page.evaluate(async({issuer,sdk,firestore})=>{
   const readiness=await fetch(issuer,{cache:'no-store',signal:AbortSignal.timeout(20000)});
   const value=await readiness.json();
   const [app,auth,db]=await Promise.all(['firebase-app.js','firebase-auth.js','firebase-firestore.js'].map(name=>import(sdk+name)));
   const denied=await fetch(firestore,{cache:'no-store',signal:AbortSignal.timeout(20000)});
   return {status:readiness.status,signer:value.signerReady,enabled:value.issuanceEnabled,app:typeof app.initializeApp,auth:typeof auth.signInWithCustomToken,db:typeof db.getFirestore,denied:denied.status};
  },{issuer,sdk,firestore});
  assert.deepEqual({...data,denied:[401,403].includes(data.denied)}, {status:200,signer:true,enabled:false,app:'function',auth:'function',db:'function',denied:true});
  console.log(name+': external DNS/TLS, Firebase SDK imports, issuer closed, anonymous synthetic document denied PASS');
 }finally{await browser.close()}
}
