import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocationMonitor} from './location-monitor.mjs';

const place={id:'fixture',lat:1,lon:2,source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']]};
const request={country:'TH',url:'https://maps.app.goo.gl/test-fixture'};
const missed={status:'pending',finalType:'google-maps-place',reason:'fixture-miss'};
const located={status:'located',finalType:'google-maps-place',place};

test('persist repair and reuse after restart with a provider down',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyage-qa-'));
  try {
    let clock=0;
    const path=join(dir,'map.sqlite');
    const monitor=createLocationMonitor(path,{initial:()=>missed,repair:()=>located,delays:[10,20,30],now:()=>clock});
    assert.equal((await monitor.locate(request)).status,'pending');
    assert.deepEqual(await monitor.run(),[]);
    clock=10;
    assert.equal((await monitor.run())[0].status,'located');
    assert.deepEqual(monitor.alerts(),[]);
    monitor.close();
    const resumed=createLocationMonitor(path,{initial:()=>missed,repair:()=>missed});
    assert.deepEqual((await resumed.locate({...request,name:'Changed',notes:'Changed',address:'Changed'})).place,place);
    assert.equal((await resumed.locate({...request,url:request.url+'-changed'})).status,'pending');
    assert.equal(resumed.verified(request).id,'fixture');
    resumed.close();
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('exclude non-maps and unconfirmed redirects; alert once after retries; reject unlicensed sources',async()=>{
  let clock=0,attempts=0;
  const monitor=createLocationMonitor(':memory:',{
    initial:r=>r.url===request.url?missed:{status:'unknown',reason:'unconfirmed'},
    repair:()=>{attempts++;return {...located,place:{...place,licenses:[]}};},delays:[1,1,1],now:()=>clock});
  await monitor.locate({country:'TH',url:'https://www.threads.com/'});
  await monitor.locate(request);
  assert.deepEqual(monitor.alerts(),[]);
  for(clock=1;clock<=3;clock++){
    const batch=await monitor.run();
    assert.equal(batch.length,1);
    assert.equal(batch[0].reason,'unlicensed-or-invalid');
    assert.equal(monitor.alerts().length,clock===3?1:0);
  }
  assert.deepEqual(await monitor.run(),[]);
  assert.equal(attempts,3);
  assert.equal(monitor.verified(request),null);
  monitor.close();
});

test('a new source release reopens exhausted verified-place jobs once and preserves confirmed results',async()=>{
  let clock=0;
  let available=false;
  const next={...request,url:request.url+'-next'};
  const monitor=createLocationMonitor(':memory:',{
    initial:r=>r.url ? missed : {status:'missing'},
    repair:()=>available?located:missed,delays:[1,1,1],now:()=>clock
  });
  monitor.seedVerified(request,place);
  await monitor.locate(next);
  await monitor.locate({country:'TH',url:''});
  for(clock=1;clock<=3;clock++) await monitor.run();
  assert.equal(monitor.alerts().length,1);
  assert.equal(monitor.requeuePending('source-v2'),1);
  assert.equal(monitor.requeuePending('source-v2'),0);
  assert.deepEqual(monitor.alerts(),[]);
  available=true;
  clock++;
  assert.deepEqual(monitor.verified(request),place);
  assert.equal((await monitor.run())[0].status,'located');
  assert.equal(monitor.alerts().length,0);
  assert.equal(monitor.requeuePending('source-v3'),0);
  assert.deepEqual(monitor.verified(next),place);
  monitor.close();
});
