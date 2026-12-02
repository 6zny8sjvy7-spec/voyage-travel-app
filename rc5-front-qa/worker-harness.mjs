import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
const dir=new URL('../',import.meta.url);
const mf=new Miniflare({host:'127.0.0.1',port:8466,modules:true,scriptPath:new URL('rc5-front-qa/worker-built.mjs',dir).pathname,compatibilityDate:'2026-03-01',d1Databases:{LOCATIONS:'rc5-front-local'},bindings:{APP_ORIGIN:'http://127.0.0.1:8465'},
  serviceBindings:{AUTH:req=>{const id=(req.headers.get('authorization')||'').slice(7);return ['qa-a','qa-b'].includes(id)?Response.json({id}):new Response(null,{status:401});}},outboundService:()=>new Response(null,{status:503})});
await mf.ready;
const db=await mf.getD1Database('LOCATIONS');
for(const sql of (await readFile(new URL('ops/maps/thai-worker/schema.sql',dir),'utf8')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
console.log('ready');
await new Promise(resolve=>process.on('SIGTERM',resolve));
await mf.dispose();
