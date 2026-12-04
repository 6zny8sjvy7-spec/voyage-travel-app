import test from 'node:test';
import assert from 'node:assert/strict';
import {qaD1} from '../qa-d1.mjs';
import {quotaSchema,reserveBrowser,warningBand,settleBrowser} from './quota-preview.mjs';
const base={now:100000,freeConfirmed:true,accountUsageMs:0,activeSessions:0,allowedAcquisitions:1};
function setup(t){const {sqlite,db}=qaD1();sqlite.exec(quotaSchema);t.after(()=>sqlite.close());return db}
test('unverified plan or usage cannot reserve',async t=>{const d=setup(t);assert.equal((await reserveBrowser(d,{...base,freeConfirmed:false})).allowed,false);assert.equal((await reserveBrowser(d,{...base,accountUsageMs:null})).allowed,false)});
test('simultaneous callers atomically reserve just one launch',async t=>{const d=setup(t);const a=await Promise.all(Array.from({length:8},()=>reserveBrowser(d,base)));assert.equal(a.filter(x=>x.allowed).length,1)});
test('new session only after 20 seconds',async t=>{const d=setup(t);assert.equal((await reserveBrowser(d,base)).allowed,true);assert.equal((await reserveBrowser(d,{...base,now:119999})).allowed,false);assert.equal((await reserveBrowser(d,{...base,now:120000})).reservedMs,40000)});
test('respect provider concurrency and acquisition limits',async t=>{const d=setup(t);assert.equal((await reserveBrowser(d,{...base,activeSessions:3})).reason,'provider-limit');assert.equal((await reserveBrowser(d,{...base,allowedAcquisitions:0})).reason,'provider-limit')});
test('account use near limit does not acquire',async t=>{const d=setup(t);assert.equal((await reserveBrowser(d,{...base,accountUsageMs:590000})).allowed,false);assert.equal((await reserveBrowser(d,{...base,accountUsageMs:580000})).reservedMs,600000);assert.equal((await reserveBrowser(d,{...base,now:120000})).allowed,false)});
test('UTC day resets ledger but not observed account consumption',async t=>{const d=setup(t);await reserveBrowser(d,{...base,accountUsageMs:580000});assert.equal((await reserveBrowser(d,{...base,now:86400000,accountUsageMs:1000})).reservedMs,21000)});
test('warning bands',()=>{assert.deepEqual([299999,300000,420000,510000,570000].map(warningBand),[0,50,70,85,95])});
test('known provider use is reconciled with local ledger conservatively',async t=>{const d=setup(t);await reserveBrowser(d,base);assert.equal((await reserveBrowser(d,{...base,now:120000,accountUsageMs:500000})).reservedMs,520000)});

test('verified close reconciles the local reservation exactly once',async t=>{const d=setup(t);const slot=await reserveBrowser(d,base);assert.equal(await settleBrowser(d,slot,7000),true);assert.equal(await settleBrowser(d,slot,7000),false);const next=await reserveBrowser(d,{...base,now:120000});assert.equal(next.reservedMs,28000);});
test('local daily cap and brief acquisition wait have distinct retry deadlines',async t=>{const d=setup(t);await reserveBrowser(d,base);const wait=await reserveBrowser(d,{...base,now:105000});assert.equal(wait.reason,'acquisition-wait');assert.equal(wait.retryAfterMs,15000);const cap=await reserveBrowser(d,{...base,now:120000,accountUsageMs:590000});assert.equal(cap.reason,'daily-reservation-cap');assert.equal(cap.retryAfterMs,86400000-120000);});
