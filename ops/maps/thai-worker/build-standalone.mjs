import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const root=dirname(fileURLToPath(import.meta.url));
const modules=['../map-url.mjs','../destination-pin.mjs','../osm-linked-identity.mjs','../wikidata-identity.mjs','./nearby.mjs','./translation.mjs','./positions-queue.mjs','./public-reference.mjs','./address-evidence.mjs','../browser-smoke/quota-preview.mjs','./browser-location-native.mjs','./worker.mjs'].map(x=>resolve(root,x));
let out='// VOYAGE 20261204 browser bookmark candidate; generated from the source tree.\n';
for(const [i,path] of modules.entries()){
 let src=readFileSync(path,'utf8');const exports=[];
 src=src.replace(/^import\s+(\{[^\n]+\})\s+from\s+['"]([^'"\n]+)['"];$/gm,(_,bindings,rel)=>{const j=modules.indexOf(resolve(dirname(path),rel));if(j<0||j>=i)throw Error('Unknown dependency: '+rel);return `const ${bindings}=__rc5_module_${j};`;});
 src=src.replace(/^export\s+((?:async\s+)?function|const)\s+(\w+)/gm,(_,kind,name)=>{exports.push(name);return `${kind} ${name}`;});
 if(i===modules.length-1){src=src.replace(/^export default\s+\{/m,'const workerDefault = {');exports.push('default:workerDefault');}
 if(/^\s*(import|export)\s/m.test(src))throw Error('Unprocessed module syntax: '+path);
 out+=`const __rc5_module_${i}=(()=>{\n${src}\nreturn {${exports.join(',')}};\n})();\n`;
}
out+='export default __rc5_module_'+(modules.length-1)+'.default;\n';
if(!process.argv[2])throw Error('Specify output filename');writeFileSync(process.argv[2],out);
