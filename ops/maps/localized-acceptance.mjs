import {readFile,writeFile} from 'node:fs/promises';
import {createCollectionLocator,inspectMapLink} from './collection-location.mjs';
import {isSavablePlace} from './location-monitor.mjs';

const manifest=process.env.VOYAGE_QA_INPUT;
const output=process.env.VOYAGE_QA_RESULT;
if(!manifest||!output)throw new Error('Set private fixture and result paths');
const fixtures=JSON.parse(await readFile(manifest,'utf8'));
const traces=new Map();
const redirects=new Map();
const fetcher=(url,options)=>{
  if(!redirects.has(url.href))redirects.set(url.href,(async()=>{
    const response=await fetch(url,options);
    const result={status:response.status,headers:[...response.headers]};
    await response.body?.cancel();
    return result;
  })().catch(error=>{redirects.delete(url.href);throw error;}));
  return redirects.get(url.href).then(result=>new Response(null,result));
};
const locator=createCollectionLocator(process.env.VOYAGE_PLACE_INDEX,{fetcher,onQuery:record=>{
  if(!traces.has(record.url))traces.set(record.url,[]);
  traces.get(record.url).push(record);
}});
const rows=[];
try{
  for(let start=0;start<fixtures.length;start+=5){
    rows.push(...await Promise.all(fixtures.slice(start,start+5).map(async item=>{
      const request={country:item.country,url:item.url};
      const parsed=await inspectMapLink(item.url,{fetcher});
      const first=await locator.locate(request);
      const repaired=first.status==='pending'&&parsed.status==='place' ? await locator.repair(request) : first;
      const accepted=repaired.status==='located'&&isSavablePlace(repaired.place);
      return {name:item.name,url:item.url,country:item.country,parsed,
        initial:first.status,automatic:accepted?'located':repaired.status==='located'?'pending':repaired.status,
        reason:accepted?undefined:repaired.reason||'invalid-or-unlicensed',
        place:accepted?repaired.place:undefined,queries:traces.get(item.url)||[]};
    })));
  }
  await writeFile(output,JSON.stringify({rows,distinctRedirectRequests:redirects.size},null,2)+'\n');
}finally{locator.close();}
