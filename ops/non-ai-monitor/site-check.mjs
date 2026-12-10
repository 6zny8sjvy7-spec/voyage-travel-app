// Candidate only; not scheduled. Node >= 20; no packages, no AI APIs.
import {readFile, writeFile, rename} from "node:fs/promises";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const SITE="https://6zny8sjvy7-spec.github.io/voyage-travel-app/";
function extractRelease(html){return html.match(/<meta\b[^>]*\bname=["']voyage-release["'][^>]*\bcontent=["']([A-Za-z0-9._-]+)["'][^>]*>/i)?.[1]??null}
function classify(samples){if(samples.length!==2)return{status:"unverified",reason:"two probes required"};if(samples.every(s=>s.kind==="healthy"))return samples[0].release===samples[1].release?{status:"healthy",release:samples[0].release}:{status:"unverified",reason:"release changed during probes"};if(samples.every(s=>s.kind==="bad"))return {status:"incident",reason:samples[0].reason===samples[1].reason?samples[0].reason:"repeated public endpoint failure"};return {status:"unverified",reason:"inconsistent probes"}}
function decision(previous,current){if(current.status==="healthy")return {notify:false,next:{sent:null}};if(current.status!=="incident")return {notify:false,next:previous};const key="voyage-public-site:"+current.reason;return{notify:previous.sent!==key,key,next:previous}}
async function probe(){
  try{
    const r=await fetch(SITE,{redirect:"follow",cache:"no-store",signal:AbortSignal.timeout(15000),headers:{"Cache-Control":"no-cache","Accept":"text/html"}});
    if(!r.ok)return {kind:"bad",reason:"HTTP "+r.status};
    if(new URL(r.url).origin!==new URL(SITE).origin||new URL(r.url).pathname!==new URL(SITE).pathname)return {kind:"bad",reason:"unexpected destination"};
    const release=extractRelease(await r.text());
    return release?{kind:"healthy",release}:{kind:"bad",reason:"release marker missing"};
  }catch{return {kind:"bad",reason:"network or timeout"}}
}
async function save(path,state){await writeFile(path+".tmp",JSON.stringify(state),{mode:0o600});await rename(path+".tmp",path)}
async function run(){
  const path=process.env.MONITOR_STATE_FILE;
  if(!path)throw new Error("Private persistent MONITOR_STATE_FILE required; no state committed to public repo");
  let prior;try{prior=JSON.parse(await readFile(path,"utf8"))}catch(e){if(e.code!=="ENOENT")throw new Error("Monitor state unreadable");prior={sent:null}}
  if(!prior||!(prior.sent===null||typeof prior.sent==="string"))throw new Error("Invalid state");
  const first=await probe();await delay(5000);const current=classify([first,await probe()]);
  const d=decision(prior,current);
  if(d.notify){
    const hook=process.env.MONITOR_WEBHOOK_URL;
    if(!hook||new URL(hook).protocol!=="https:")throw new Error("Private HTTPS notification channel not configured; incident NOT acknowledged");
    // Generic private webhook; must acknowledge delivery with 2xx. No secrets or trip data in payload.
    const result=await fetch(hook,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"Content-Type":"application/json","Idempotency-Key":d.key},body:JSON.stringify({event:d.key,time:new Date().toISOString(),message:"VOYAGE public endpoint: "+current.reason+"; repeated independent probes, verify external reachability."})});
    if(!result.ok)throw new Error("Notification not acknowledged");
    await save(path,{sent:d.key});
  }else if(current.status==="healthy"&&prior.sent!==null){await save(path,d.next)}
  // Probe results are diagnostic only; no healthy notification. Unverified is not healthy.
  console.log(JSON.stringify({status:current.status,release:current.release??null,reason:current.reason??null,notification:d.notify?"acknowledged":"none",scope:"public HTTP and release marker only"}));
}
if(process.argv.includes("--self-test")){
 assert.equal(extractRelease('<meta name="voyage-release" content="20261209-wishlist-grid1">'),"20261209-wishlist-grid1");
 assert.equal(extractRelease("<html>unrelated</html>"),null);
 const h={kind:"healthy",release:"a"},b={kind:"bad",reason:"HTTP 503"};
 assert.equal(classify([h,h]).status,"healthy");
 assert.equal(classify([h,{...h,release:"b"}]).status,"unverified");
 assert.equal(classify([b,h]).status,"unverified");
 assert.equal(classify([b,b]).status,"incident");
 assert.equal(decision({sent:null},{status:"incident",reason:b.reason}).notify,true);
 assert.equal(decision({sent:"voyage-public-site:HTTP 503"},{status:"incident",reason:b.reason}).notify,false);
 assert.equal(decision({sent:"old"},{status:"healthy"}).next.sent,null);
 assert.equal(decision({sent:"old"},{status:"unverified"}).next.sent,"old");
 console.log("10 fixture assertions passed");
}else run().catch(()=>{console.error("Monitor execution or delivery failed; no success claimed");process.exitCode=1});
