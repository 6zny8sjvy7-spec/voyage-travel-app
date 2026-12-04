// Run the actual serialized production script in a real Chromium/Puppeteer.
// All HTTP responses are local synthetic fixtures. Chrome cannot reach public hosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import puppeteer from 'puppeteer-core';
import {browserScript,isolatedBrowserPoint} from './browser-location-native.mjs';
const dir=mkdtempSync(join(tmpdir(),'voyage-chromium-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
const dest='https://www.google.com/maps/place/Fixture/@13.111,100.222,17z/data=!4m5!3m4!1s0xabc:0x12345678!8m2!3d13.123456!4d100.234567';
const canonical='https://www.google.com/maps?ftid=0xabc:0x12345678';
let externalHits=0;
const server=https.createServer({key:readFileSync(join(dir,'key.pem')),cert:readFileSync(join(dir,'cert.pem'))},(req,res)=>{
 const u=new URL(req.url,'https://'+req.headers.host);
 const redirect=url=>{res.writeHead(302,{location:url});res.end()};
 const html=(s,body)=>{res.writeHead(s,{'content-type':'text/html'});res.end(body)};
 if(req.headers.host==='example.invalid'){externalHits++;return html(200,'external')}
 if(u.pathname==='/fixtureNormal')return redirect(dest);
 if(u.pathname==='/fixtureSlow')return redirect(dest+'?slow=1');
 if(u.pathname==='/fixtureDynamic')return redirect(canonical);
 if(u.pathname==='/fixtureDenied')return html(403,'Forbidden');
 if(u.pathname==='/fixtureRate'){res.writeHead(429,{'retry-after':'42'});return res.end('Rate limited')}
 if(u.pathname==='/fixtureExternal')return redirect('https://example.invalid/');
 if(u.pathname==='/fixtureChallenge')return redirect('https://www.google.com/sorry/index');
 if(u.pathname==='/sorry/index')return html(200,'Verify you are human');
 if(u.pathname==='/maps'&&u.searchParams.has('ftid'))return html(200,'<body>Fixture<script>setTimeout(()=>history.replaceState(null,"",'+JSON.stringify(dest)+'),120)</script></body>');
 if(u.pathname==='/slow.js'){setTimeout(()=>{if(!res.destroyed){res.writeHead(200,{'content-type':'application/javascript'});res.end('')}} ,8500);return}
 if(u.pathname.startsWith('/maps/place/'))return html(200,u.searchParams.has('slow')?'<body>Fixture<script defer src="/slow.js"></script></body>':'<body>Fixture</body>');
 return html(404,'Not found');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
let browser;
try{
 browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,acceptInsecureCerts:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server','--ignore-certificate-errors','--host-resolver-rules=MAP maps.app.goo.gl 127.0.0.1:'+port+', MAP www.google.com 127.0.0.1:'+port+', MAP example.invalid 127.0.0.1:'+port+', MAP * ~NOTFOUND']});
 const run=async suffix=>{
  const src='https://maps.app.goo.gl/'+suffix;const page=await browser.newPage();
  try{const fn=new Function('return ('+browserScript(src)+')')();const start=Date.now();const observed=await fn({page});return {observed,result:isolatedBrowserPoint(src,observed,'Fixture',false),ms:Date.now()-start}}
  finally{await page.close()}
 };
 await test('actual Chromium production script: normal redirect, slow DOM, history update',async()=>{
  for(const suffix of ['fixtureNormal','fixtureSlow','fixtureDynamic']){
    const {result,observed,ms}=await run(suffix);console.log('REAL_CHROMIUM',suffix,result.status,result.reason||'',ms);
    assert.equal(result.status,'located',JSON.stringify(observed));assert.deepEqual([result.place.lat,result.place.lon],[13.123456,100.234567]);
  }
 });
 await test('actual Chromium: refusal, rate limit, challenge and external redirects never produce a point',async()=>{
   for(const [suffix,reason] of [['fixtureDenied','verification'],['fixtureRate','google-rate-limited'],['fixtureChallenge','verification'],['fixtureExternal','unsafe-redirect']]){
     const {result,observed,ms}=await run(suffix);console.log('REAL_CHROMIUM',suffix,result.status,result.reason,ms);assert.equal(result.status,'pending');assert.equal(result.reason,reason,JSON.stringify(observed));if(suffix==='fixtureRate')assert.equal(result.retryAfterMs,42000);
   }
   assert.equal(externalHits,0);
 });
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}
