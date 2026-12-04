import puppeteer from '@cloudflare/puppeteer';
let used=false;
export default {
 async fetch(req,env){
   if(new URL(req.url).pathname!=='/qa-once'||req.method!=='POST'||req.headers.get('authorization')!=='Bearer '+env.QA_NONCE||!env.QA_NONCE)return new Response(null,{status:404});
   if(used)return new Response(null,{status:409});
   used=true;
   const begin=Date.now();
   let browser,stage='launch',result={bindingPresent:!!env.BROWSER,ok:false};
   try {
     browser=await puppeteer.launch(env.BROWSER);
     result.launchMs=Date.now()-begin;
     stage='navigation';
     const page=await browser.newPage();
     const response=await page.goto('https://example.com/',{waitUntil:'domcontentloaded',timeout:5000});
     result.http=response?.status();
     result.expectedPage=(await page.title())==='Example Domain';
     result.ok=result.http===200&&result.expectedPage;
     stage='close';
   } catch(e) {
     const msg=String(e?.message||'');
     result.failedStage=stage;result.errorCode=msg.match(/\b(401|403|429|503)\b/)?.[1]||'unknown';
   } finally {
     if(browser)try{await browser.close();result.closed=true;}catch{result.closed=false;result.ok=false;}
     result.totalMs=Date.now()-begin;result.underTenSeconds=result.ok&&result.closed&&result.totalMs<10000;
   }
   return Response.json(result);
 }
};
