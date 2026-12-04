import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {explicitSharePoint,destination} from './map-url.mjs';
const base='https://www.google.com/maps';
const pin={lat:13.75,lon:100.52};
const cases=[
 ['/place/13.75,100.52',pin],['/place/13.75%2C100.52/',pin],
 ['/search/?api=1&query=13.75%2C100.52',pin],['?q=13.75,100.52',pin],
 ['/place/Shop/@13.7,100.5,17z/data=!1sfixture1234!8m2!3d13.75!4d100.52',pin],
 ['/@13.75,100.52,17z',null],['?ll=13.75,100.52',null],
 ['/place/Shop/@13.75,100.52,17z',null],['?ftid=0xabc:0x1234',null],
 ['/place/13.75,100.52?ftid=0xabc:0x1234',null],['/place/95,100',null],
 ['/place/13,181',null],['/dir/13.75,100.52/13.8,100.6',null],
 ['/place/Shop/data=!3d13.75!4d100.52!1sfixture1234',null],
 ['/place/Shop/data=!1sfixture1234!3d13.75!4d100.52!3d13.8!4d100.6',null],
 ['/search/?query=13.75,100.52&query_place_id=fixture1234',null]];
for(const [suffix,want] of cases)test('direct form '+suffix,()=>assert.deepEqual(explicitSharePoint(new URL(base+suffix)),want));
test('direct URL without fetching, repeated local benchmark',()=>{let t=performance.now();for(let i=0;i<10000;i++)assert.deepEqual(explicitSharePoint(new URL(base+cases[i%cases.length][0])),cases[i%cases.length][1]);console.log('LOCAL_PARSER_10000_MS',Math.round(performance.now()-t));});
test('direct coordinate redirect does not load page',async()=>{let calls=0;const r=await destination('https://maps.app.goo.gl/examplePin',async()=>{calls++;return new Response(null,{status:302,headers:{location:base+'/place/13.75,100.52'}})});assert.equal(calls,1);assert.deepEqual(explicitSharePoint(r.url),pin)});
test('same place identity ordinary redirect returns destination rather than camera',async()=>{const src=base+'?ftid=0xabc:0x1234';const out=base+'/place/Shop/@13.7,100.5,17z/data=!1s0xabc:0x1234!8m2!3d13.75!4d100.52';const r=await destination(src,async()=>new Response(null,{status:302,headers:{location:out}}));assert.deepEqual(explicitSharePoint(r.url),pin)});
test('HTTP denial remains a verification result, never uses alternate hosts',async()=>{let n=0;const r=await destination(base+'?ftid=0xabc:0x1234',async()=>{n++;return new Response(null,{status:403})});assert.equal(n,1);assert.equal(r.lookupReason,'verification')});
