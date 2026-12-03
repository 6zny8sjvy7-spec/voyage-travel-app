import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8'),root='v2-review-20261112/';
const css=(s,v)=>s.split(v+'.textContent=\x60')[1].split('\x60;')[0];
test('current hero reuses every final CSS rule byte-for-byte and directly uses the original V5 assets',()=>{
 const s=read(root+'voyage-thai-hero-current.js'),h=read('index.html');
 for(const [oldFile,oldVar,newVar] of [['voyage-thailand-approved-art-v4.js','style','style'],['voyage-thailand-production-v1.js','el','production'],['voyage-thai-hero-v5.js','css','flightStyle']])assert.equal(css(s,newVar),css(read(root+oldFile),oldVar));
 assert.match(s,/voyage-thai-clean-v5\.webp/);assert.match(s,/voyage-thai-airplane-v5\.webp/);
 assert.doesNotMatch(s,/voyage-thai-approved-fourface/);
 assert.doesNotMatch(h,/<script[^>]+src="[^"]*(?:voyage-thailand-approved-art-v4|voyage-thailand-production-v1|voyage-thai-hero-v5)\.js/);
 assert.match(h,/voyage-thai-hero-current\.js/);
});
