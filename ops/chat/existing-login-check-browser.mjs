import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../../chat-login-check.html',import.meta.url),'utf8');
const origin='https://6zny8sjvy7-spec.github.io',url=origin+'/voyage-travel-app/chat-login-check.html';
const endpoint='https://jebxjyxpuxgnmowndhqb.supabase.co/functions/v1/voyage-chat-auth?verify=existing-session';
const room='12345678-1234-1234-1234-123456789abc';
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  const ctx=await browser.newContext({serviceWorkers:'block'});let calls=0;
  await ctx.route('**/*',route=>{
   const req=route.request();
   if(req.url()===url)return route.fulfill({contentType:'text/html',body:html});
   if(req.url()!==endpoint)return route.abort();
   const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   calls++;assert.equal(req.method(),'POST');assert.equal(req.headers()['authorization'],'Bearer synthetic-test-session');
   assert.deepEqual(req.postDataJSON(),{roomId:room});
   return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify({eligible:true,nickname:'QA本人',memberCount:2,signerReady:true,configReady:true,issuanceEnabled:false})});
  });
  await ctx.addInitScript(({room})=>{
   localStorage.setItem('voyage-v02',JSON.stringify([{id:'local-a',cloudId:room,people:['QA本人','QA旅伴']}]));
   localStorage.setItem('voyage-v02-active-id','local-a');
   localStorage.setItem('voyage-friends-auth-1',JSON.stringify({access_token:'synthetic-test-session',expires_at:4102444800}));
   window.original=JSON.stringify(Object.entries(localStorage).sort());
  },{room});
  const p=await ctx.newPage();await p.goto(url);
  await p.locator('#check').click();await p.waitForFunction(()=>document.getElementById('status').textContent.includes('驗收通過'));
  assert.equal(calls,1);assert.ok(await p.evaluate(()=>window.original===JSON.stringify(Object.entries(localStorage).sort())));
  assert.ok(!(await p.locator('#status').innerText()).includes('synthetic-test-session'));
  await p.evaluate(()=>localStorage.removeItem('voyage-friends-auth-1'));
  await p.locator('#check').click();await p.waitForFunction(()=>document.getElementById('status').textContent.includes('沒有有效'));
  assert.equal(calls,1);
  console.log(name+': existing session preflight UI read-only, exact issuer request and no secret output PASS');
 }finally{await browser.close()}
}
