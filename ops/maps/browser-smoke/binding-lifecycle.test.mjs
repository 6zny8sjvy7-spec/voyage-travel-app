import test from 'node:test';
import assert from 'node:assert/strict';
import {smokeBinding} from './binding-lifecycle.mjs';
function setup({status=200,close='closed',fail=false}={}){
 const calls=[];const b={acquire:async()=>{calls.push('acquire');return {sessionId:'fixture'}},script:async(_code,opts)=>{calls.push('script');assert.equal(opts.sessionId,'fixture');if(fail)throw Error('network');return Response.json({success:true,result:{http:200,expectedPage:true}},{status,headers:{'x-browser-ms-used':'2200'}})},closeSession:async id=>{assert.equal(id,'fixture');calls.push('close');return {status:close}}};
 return {b,calls};
}
const opts={freeConfirmed:true,reserve:async()=>({allowed:true})};
test('unconfirmed plan never launches',async()=>{const {b,calls}=setup();assert.equal((await smokeBinding(b)).reason,'free-plan-unverified');assert.deepEqual(calls,[])});
test('unconfirmed quota never launches',async()=>{const {b,calls}=setup();assert.equal((await smokeBinding(b,{freeConfirmed:true})).reason,'quota-unverified');assert.deepEqual(calls,[])});
test('quota refused never launches',async()=>{const {b,calls}=setup();assert.equal((await smokeBinding(b,{...opts,reserve:async()=>({allowed:false,reason:'quota-full'})})).reason,'quota-full');assert.deepEqual(calls,[])});
test('success closes known session and reports elapsed and usage separately',async()=>{const {b,calls}=setup();let t=0;const res=await smokeBinding(b,{...opts,now:()=>t+=4000});assert.equal(res.ok,true);assert.equal(res.elapsedMs,4000);assert.equal(res.browserMsBeforeClose,2200);assert.equal(res.underTenSeconds,true);assert.deepEqual(calls,['acquire','script','close'])});
test('HTTP failure still closes session',async()=>{const {b,calls}=setup({status:429});const res=await smokeBinding(b,opts);assert.equal(res.ok,false);assert.equal(res.http,429);assert.deepEqual(calls,['acquire','script','close'])});
test('thrown script still closes session',async()=>{const {b,calls}=setup({fail:true});assert.equal((await smokeBinding(b,opts)).ok,false);assert.deepEqual(calls,['acquire','script','close'])});
test('closing is not confirmed closed',async()=>{const {b}=setup({close:'closing'});assert.equal((await smokeBinding(b,opts)).ok,false)});
test('ten seconds is not under ten seconds',async()=>{const {b}=setup();let t=0;assert.equal((await smokeBinding(b,{...opts,now:()=>t+=10000})).underTenSeconds,false)});
