import fs from 'node:fs/promises';
import {createCollectionLocator} from './collection-location.mjs';
const [input,out]=process.argv.slice(2);
const [s]=JSON.parse(await fs.readFile(input,'utf8'));
const resolve=createCollectionLocator(process.env.VOYAGE_PLACE_INDEX);
const rows=[...s.food.map((r,i)=>['食品',i+1,r]),...s.ideas.map((r,i)=>['行程',i+1,r])];
const result=[];
for(const [category,i,r] of rows) {
  const t=performance.now();
  const item=await resolve.locate({url:r.url||'',country:'TH',address:r.address||''});
  result.push({category,i,id:r.id,name:r.name,url:r.url,ms:Math.round(performance.now()-t),...item});
}
await fs.writeFile(out,JSON.stringify(result,null,2),{mode:0o600});
resolve.close();
console.log(Object.groupBy(result,x=>x.status).located?.length||0,'located of',result.length);
