import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../v2-review-20261112/voyage-collection-map.js',import.meta.url),'utf8');
const root=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const sample=()=>({id:'qa-trip',days:Array.from({length:9},(_,i)=>[{id:'p'+i,name:'place '+i,time:'10:00',lat:13+i/10,lon:100,notes:'保留'+i},{id:'t'+i,type:'transport',name:'transit'}]),foodWishlist:[{id:'food',notes:'preserve food'}],ideaPlaces:[{id:'idea',notes:'preserve idea'}],documents:[{id:'doc'}],people:['A','B'],packing:[{id:'bag'}],expenses:[{id:'fee'}]});
function harness(t){
 const nodes=[],destroyed=[],placements=[],cards=[];
 const timeline={id:'events',before(n){placements.push(['events',n]);n.isConnected=true;}};
 const week={id:'week',before(n){placements.push(['week',n]);n.isConnected=true;}};
 const ctx={weekMode:false,day:0,document:{querySelectorAll:()=>cards,getElementById:id=>id==='events'?timeline:id==='week'?week:null},window:{VoyageCalendar:{timeInfo:x=>({start:Number(x.time?.split(':')[0]||0)*60})}},link:x=>x.url||x.mapUrl||'',U:{current:()=>ctx.trip},trip:t,panels:new Set(),make:(tag,text)=>({tag,text}),makePanel:(trip,getRows)=>{const n={isConnected:false,prepend(h){this.heading=h},remove(){this.isConnected=false}};const p={node:n,getRows,redraw(){this.rows=getRows()},forceRedraw(){this.redraw()},destroy(){destroyed.push(this)}};ctx.panels.add(p);nodes.push(p);return p;}};
 vm.createContext(ctx);vm.runInContext(slice(source,'  let itineraryPanel,currentTrip,requestedScope;','  function scheduleCollections()')+'\nthis.qa={dailyItems,updateDaily};',ctx);
 return {ctx,nodes,destroyed,placements,qa:ctx.qa};
}
test('day/week/day scope includes all nine days, preserves every original field, and replaces only the map panel',()=>{
 const t=sample(),before=JSON.stringify(t),h=harness(t);h.qa.updateDaily();
 assert.equal(h.nodes[0].rows.map(x=>x.item.id).join(','),'p0');
 h.ctx.day=4;h.qa.updateDaily();assert.equal(h.nodes[1].rows.map(x=>x.item.id).join(','),'p4');assert.equal(h.destroyed.length,1);
 h.ctx.weekMode=true;h.qa.updateDaily();assert.equal(h.nodes[2].rows.map(x=>x.item.id).join(','),Array.from({length:9},(_,i)=>'p'+i).join(','));
 h.ctx.day=8;h.qa.updateDaily();assert.equal(h.nodes.length,3);assert.equal(h.ctx.panels.size,1);
 h.ctx.weekMode=false;h.qa.updateDaily();assert.equal(h.nodes[3].rows.map(x=>x.item.id).join(','),'p8');
 assert.equal(h.placements.every(x=>x[0]==='week'),true);
 assert.equal(JSON.stringify(t),before);
});
test('saved event coordinates are read-only; invalid coordinates and new URLs cannot reuse them',()=>{
 const position=vm.runInNewContext(slice(source,'  function itineraryPosition(','  function makePanel(')+'\nitineraryPosition',{geo:()=>({status:'missing'}),link:x=>x.url||''});
 const t=sample(),item=t.days[0][0],before=JSON.stringify(t);
 assert.equal(position(t,item).place.lat,item.lat);
 assert.equal(position(t,item).place.lon,item.lon);
 assert.equal(position(t,{...item,lat:91}).status,'missing');
 assert.equal(position(t,{...item,url:'https://example.com'}).status,'missing');
 assert.equal(JSON.stringify(t),before);
});
test('linked source metadata stays read-only, original event notes retained',()=>{
 const t=sample(),event=t.days[0][0];Object.assign(event,{sourceCollection:'foodWishlist',sourceItemId:'food',url:'https://example.com'});
 Object.assign(t.foodWishlist[0],{url:event.url,address:'Original address',region:'Region'});
 const before=JSON.stringify(t),h=harness(t),item=h.qa.dailyItems(t)[0].item;
 assert.equal(item.address,'Original address');assert.equal(item.notes,event.notes);assert.equal(JSON.stringify(t),before);
});
test('single map integration retains tap/edit handler, switches through syncView, and prevents a retired map reinitializing',()=>{
 assert.match(root,/點一下行程：定位地圖　｜　點兩下：編輯行程/);
 assert.match(root,/legacyMapDisabled\|\|inlineMap/);
 assert.match(root,/disableLegacyMap\(\)\{legacyMapDisabled=true;inlineMap\?\.remove\(\);inlineMap=null;inlineLayers=null;preview\.remove\(\);\}/);
 assert.match(root,/card\.ondblclick/);assert.match(root,/U\.eventEditor\(index,false\)/);
 assert.match(source,/syncView=function\(\.\.\.args\)\{const value=oldSyncView\.apply\(this,args\);updateDaily\(\);return value;\}/);
 assert.match(source,/window\.VoyageCalendar\?\.disableLegacyMap\?\.\(\)/);
 assert.match(source,/if\(daily\)drawOrder\(weekly\(\)\?\[\]/);
 assert.match(source,/if\(!daily\)row\.hidden=/);
});
