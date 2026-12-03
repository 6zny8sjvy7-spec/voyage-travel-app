import test from 'node:test';import assert from 'node:assert/strict';import {assessChatQuota,firestoreFreeLimits} from './chat-quota.mjs';
test('only new or worsening threshold notifications; verified remote metric required',()=>{
 const now=10000000,base={source:'synthetic-meter',observedAt:now,now};
 const usage=Object.fromEntries(Object.entries(firestoreFreeLimits).map(([k,v])=>[k,v*.49]));
 const run=(overrides={})=>assessChatQuota({...base,usage,...overrides});
 assert.deepEqual(run().alerts,[]);
 for(const level of [50,70,85,95,100]){usage.dailyReads=firestoreFreeLimits.dailyReads*level/100;const result=run();assert.equal(result.alerts[0].level,level);assert.deepEqual(run({previous:result.levels}).alerts,[])}
 assert.equal(run({observedAt:0}).verified,false);
 assert.equal(run({source:''}).verified,false);
 assert.equal(run({usage:{dailyReads:0}}).verified,false);
 assert.equal(run({usage:{...usage,dailyWrites:-1}}).verified,false);
});
