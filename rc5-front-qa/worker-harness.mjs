import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
const dir=new URL('../',import.meta.url);
const mf=new Miniflare({host:'127.0.0.1',port:8466,modules:true,scriptPath:new URL('rc5-front-qa/worker-built.mjs',dir).pathname,compatibilityDate:'2026-03-01',d1Databases:{LOCATIONS:'rc5-front-local'},bindings:{APP_ORIGIN:'http://127.0.0.1:8465',NEARBY_OSM:'1',DATA_USER_AGENT:'VOYAGE QA mock'},
  serviceBindings:{AUTH:req=>{const id=(req.headers.get('authorization')||'').slice(7);return ['qa-a','qa-b'].includes(id)?Response.json({id}):new Response(null,{status:401});}},outboundService:async req=>{
 const u=new URL(req.url);
 if(u.hostname==='overpass-api.de')return Response.json({elements:u.searchParams.get('data')?.includes('13.750123456,100.520123456')?[{type:'node',id:123,lat:13.750158901,lon:100.520176234,tags:{name:'ร้านตัวอย่าง',amenity:'restaurant','addr:street':'Fixture Road'}}]:[]});
 if(u.hostname==='api.mymemory.translated.net'&&u.searchParams.get('q')==='Fixture Restaurant'){await new Promise(r=>setTimeout(r,4000));return Response.json({responseStatus:200,responseData:{translatedText:'ร้านตัวอย่าง'}});}
 return new Response(null,{status:503});
}});
await mf.ready;
const db=await mf.getD1Database('LOCATIONS');
for(const sql of (await readFile(new URL('ops/maps/thai-worker/schema.sql',dir),'utf8')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
console.log('ready');
await new Promise(resolve=>process.on('SIGTERM',resolve));
await mf.dispose();
