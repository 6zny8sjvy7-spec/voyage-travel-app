import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const full=readFileSync(new URL('../../v2-review-20261112/voyage-friends-v1.js',import.meta.url),'utf8');
const section=full.slice(full.indexOf('let activityHistory='),full.indexOf('let pairCode='));
assert.ok(section.length>1000);
class N {
 constructor(tag){this.tag=tag;this.children=[];this.hidden=false;this.textContent='';this.scrollTop=0;this.events={};}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(){}
 addEventListener(k,v){this.events[k]=v}
 click(){(this.events.click||this.onclick)?.()}
}
const evt=id=>({id,actor_name:'Synthetic companion',trip_name:'Synthetic trip',detail:'Synthetic change',created_at:'2026-11-29T00:00:00Z'});
function launch(disk, rows, {uid='verified-A',alias='auth-A',fail=false}={}){
 const requests=[],events={},auth={voyageIdentity:{id:uid},user:{id:alias}};
 const ctx={auth,identityId:()=>auth.voyageIdentity?.id||auth.user.id,localStorage:{getItem:k=>disk.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('storage blocked');disk.set(k,v)}},document:{hidden:false,head:new N('head'),body:new N('body'),createElement:t=>new N(t)},window:{addEventListener:(k,f)=>events[k]=f},request:async(path,_body,_token,method)=>{requests.push({path,method});const gt=path.match(/&id=gt\.(\d+)/),lt=path.match(/&id=lt\.(\d+)/);return rows.filter(x=>(!gt||x.id>Number(gt[1]))&&(!lt||x.id<Number(lt[1]))).slice().sort((a,b)=>b.id-a.id).slice(0,60)},token:async()=>'',setTimeout:()=>1,clearTimeout:()=>{},console:{warn:()=>{}},applyRelease:()=>{}};
 vm.createContext(ctx);vm.runInContext(section+'\nglobalThis.qa={pollActivity,markActivityRead,loadOlderActivity,read:activityRead,ui:()=>({bell:activityBell,panel:activityPanel,toast:activityToast,rows:activityRows,seen:activitySeen,history:activityHistory}),restore:activityRestore,advance:activityAdvance};',ctx);
 return {qa:ctx.qa,requests,auth,events};
}
const count=q=>q.ui().bell.children.find(x=>x.className==='va-count')?.textContent||'0';
test('opening and reading once: five complete restarts do not redisplay the same five notices, history remains',async()=>{
 const disk=new Map([['voyage-v02','synthetic-travel-data'],['voyage-friends-auth-1','synthetic-login'],['voyage-friends-state-1','synthetic-sync-state']]);const rows=[91,92,93,94,95].map(evt);
 let {qa,requests}=launch(disk,rows);await qa.pollActivity();assert.equal(count(qa),'5');assert.equal(qa.ui().toast.hidden,false);qa.ui().bell.click();assert.equal(count(qa),'0');assert.equal(qa.read(),95);assert.equal(qa.ui().rows.length,5);
 for(let i=0;i<5;i++){({qa,requests}=launch(disk,rows));await qa.pollActivity();assert.equal(count(qa),'0');assert.equal(qa.ui().toast.hidden,true);qa.ui().bell.click();assert.equal(qa.ui().rows.length,5);assert.ok(requests.every(x=>x.method==='GET'));}
 assert.equal(disk.get('voyage-v02'),'synthetic-travel-data');assert.equal(disk.get('voyage-friends-auth-1'),'synthetic-login');assert.equal(disk.get('voyage-friends-state-1'),'synthetic-sync-state');
});
test('a toast shown but not opened remains unread without reappearing after restart; new notice still alerts',async()=>{
 const disk=new Map(),rows=[95,96].map(evt);let {qa}=launch(disk,rows);await qa.pollActivity();assert.equal(count(qa),'2');assert.equal(qa.ui().toast.hidden,false);
 ({qa}=launch(disk,rows));await qa.pollActivity();assert.equal(count(qa),'2');assert.equal(qa.ui().toast.hidden,true);rows.push(evt(97));await qa.pollActivity();assert.equal(count(qa),'3');assert.equal(qa.ui().toast.hidden,false);qa.ui().toast.click();assert.equal(count(qa),'0');assert.equal(qa.read(),97);
});
test('legacy verified auth alias migrated monotonically; other traveler read record not borrowed',async()=>{
 const disk=new Map([['voyage-activity-read-auth-A','95'],['voyage-activity-read-verified-A','92'],['voyage-activity-read-other','999']]);const rows=[94,95,96].map(evt);const {qa}=launch(disk,rows);await qa.pollActivity();assert.equal(qa.read(),95);assert.equal(count(qa),'1');qa.ui().bell.click();assert.equal(qa.read(),96);qa.advance('voyage-activity-read-verified-A',90);assert.equal(qa.read(),96);assert.equal(disk.get('voyage-activity-read-other'),'999');
});
test('blocked storage: within-session read state remains valid and no data writes are attempted to travel keys',async()=>{
 const disk=new Map([['voyage-v02','keep']]);const {qa}=launch(disk,[evt(100)],{fail:true});await qa.pollActivity();qa.ui().bell.click();assert.equal(count(qa),'0');assert.equal(qa.read(),100);assert.equal(disk.size,1);
});
test('missing canonical identity does not poll or mark under temporary identity',async()=>{
 const disk=new Map(),{qa,requests,auth}=launch(disk,[evt(100)],{uid:''});await qa.pollActivity();assert.equal(requests.length,0);assert.equal(disk.size,0);auth.voyageIdentity.id='verified-A';await qa.pollActivity();assert.equal(count(qa),'1');
});
test('history can still load after opening and marking latest batch as read',async()=>{
 const disk=new Map(),rows=Array.from({length:92},(_,i)=>evt(i+1));const {qa,requests}=launch(disk,rows);await qa.pollActivity();qa.ui().bell.click();assert.equal(qa.ui().rows.length,60);await qa.loadOlderActivity();assert.equal(qa.ui().history.length,32);assert.equal(count(qa),'0');assert.ok(requests.every(x=>x.method==='GET'));
});
function productionMerge(){const ctx={};vm.createContext(ctx);const start=full.indexOf('const ordered='),end=full.indexOf('let tripProfiles=',start),ms=full.indexOf('function merge('),me=full.indexOf('function personName(',ms);vm.runInContext(full.slice(start,end)+full.slice(ms,me)+'\nglobalThis.merge=merge;',ctx);return ctx.merge}
test('actual unchanged three-way merge preserves unrelated travel fields and concurrent additions; same-field conflict stops',()=>{
 const merge=productionMerge(),base={id:'qa',foodWishlist:[{id:'f1',name:'food',url:'old',notes:'a\nb'}],ideaPlaces:[{id:'i1',name:'idea'}],days:[[{id:'d1',name:'event'}]],people:['A','B'],expenses:[{id:'e1',amount:120}],packing:[{id:'p1',checkedBy:{A:true}}],unknownField:{preserve:'yes'}};
 const local=structuredClone(base),remote=structuredClone(base);local.foodWishlist[0].url='new';remote.ideaPlaces.push({id:'i2',name:'new idea'});remote.foodWishlist.push({id:'f2',name:'new food'});remote.expenses.push({id:'e2',amount:200});const result=JSON.parse(JSON.stringify(merge(base,local,remote)));assert.equal(result.foodWishlist[0].url,'new');assert.equal(result.foodWishlist[0].notes,'a\nb');assert.equal(result.foodWishlist.length,2);assert.equal(result.ideaPlaces.length,2);assert.equal(result.expenses.length,2);for(const k of ['days','people','packing','unknownField'])assert.deepEqual(result[k],base[k]);remote.foodWishlist[0].url='other';assert.throws(()=>merge(base,local,remote),/同一欄位被同時修改/);
});
