import fs from 'node:fs';
import path from 'node:path';
const qa=process.env.QA_DIR;
const samples=[
  {name:'Kuay Jab Mr. Joe',url:'https://maps.app.goo.gl/bE6kR87jnNnJWurD6',list:'foods',reference:[13.7091825,100.5141618]},
  {name:'朱拉50巷廚房',url:'https://maps.app.goo.gl/bT7D5PHcL9sZsdsHA',list:'foods',reference:[13.7342148,100.5273656]},
  {name:'紅拉洽蚵仔煎',url:'https://maps.app.goo.gl/j5aUvzi5vyYQSQRA7',list:'foods',reference:[13.7376020,100.5146784]},
  {name:'December’s',url:'https://maps.app.goo.gl/7YXW7Q1mQJUM9TwG9',list:'ideas',reference:[13.7505484,100.5387185]},
  {name:'TUDI Yaowarat',url:'https://maps.app.goo.gl/MYrNw1bTNuhsfDF2A',list:'ideas',reference:[13.7392738,100.5082985]}
];
fs.writeFileSync(process.env.VOYAGE_QA_INPUT,JSON.stringify([{food:[],ideas:[]}]));
fs.writeFileSync(process.env.VOYAGE_QA_FINAL_FIVE,JSON.stringify({previouslyLocated:[],five:samples}));
const serverPath='ops/maps/isolated-server.mjs';
let server=fs.readFileSync(serverPath,'utf8');
const original="const engine = createCollectionLocator(dataset,traceFile?\n  {onQuery:record=>appendFileSync(traceFile,JSON.stringify(record)+'\\n')}:{ });";
const from="const engine = createCollectionLocator(dataset,traceFile?\n  {onQuery:record=>appendFileSync(traceFile,JSON.stringify(record)+'\\n')}:{});";
if(!server.includes(from)) throw Error('Original server wiring not found');
server="import {execFile} from 'node:child_process';\nimport {promisify} from 'node:util';\nimport {existsSync} from 'node:fs';\n"+server;
server=server.replace(from,"const translatedCache=new Map();\nconst translateNames=existsSync(process.env.QA_DIR+'/translate-ready') ? async ({names,language})=>{if(language!=='th')return [];const key=JSON.stringify(names);if(!translatedCache.has(key)){const task=promisify(execFile)('python',['qa-live-map/translate.py',key],{timeout:45000,maxBuffer:1048576}).then(({stdout})=>JSON.parse(stdout.trim().split('\\n').at(-1)));translatedCache.set(key,task);task.catch(()=>translatedCache.delete(key));}return translatedCache.get(key);} : null;\nconst engine = createCollectionLocator(dataset,{translateNames,onQuery:record=>{if(traceFile)appendFileSync(traceFile,JSON.stringify({url:record.url,stage:record.stage,status:record.status,candidateCount:record.candidates?.length,matchedCount:record.matched?.length,osmMatches:record.osmMatches?.length,overtureMatches:record.overtureMatches?.length,termsCount:record.terms?.length,addressCorroborated:record.addressCorroborated,spatialIndex:record.overtureSpatialAvailable})+'\\n');}});");
fs.writeFileSync(serverPath,server);
const source=fs.readFileSync('ops/maps/browser-qa.mjs','utf8');
const boundary=source.indexOf('const existing=original.food.find');
if(boundary<0)throw Error('Original browser test helpers missing');
let prefix=source.slice(0,boundary).replace('{timeout:18000}','{timeout:45000}');
prefix="import {inspectMapLink} from './collection-location.mjs';\n"+prefix;
const driver=fs.readFileSync('qa-live-map/browser-tail.mjs','utf8');
fs.writeFileSync('ops/maps/live-five-browser.mjs',prefix+driver);
