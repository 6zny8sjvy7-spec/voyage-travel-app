import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
const root=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const module=readFileSync(new URL('../../v2-review-20261112/voyage-collection-map.js',import.meta.url),'utf8');
const excerpt=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const event=excerpt(root,'function createEvent(','function drawGrid(');
const actualSync=excerpt(root,'function syncView()','function setTab(');
const harness=String.raw`
Object.defineProperty(navigator,'onLine',{get:()=>false});
const t={id:'synthetic',name:'QA',countryCode:'TH',lat:13,lon:100,days:Array.from({length:9},(_,i)=>[{id:'p'+i,name:'Place '+i,time:'10:00',lat:13+i/10,lon:100,duration:45,notes:'Note '+i}]),foodWishlist:[{id:'food',notes:'Keep'}],ideaPlaces:[{id:'idea',notes:'Keep'}],people:['A','B'],documents:[{id:'doc'}],expenses:[{id:'expense'}],packing:[{id:'bag'}]};
const snapshot=JSON.stringify(t);
let day=0,weekMode=false,edits=[],saves=0,legacy=0;
const trip=()=>t,$=id=>document.getElementById(id),selected={event:null,day:0},pxPerMin=.93;
const timeInfo=x=>({start:600,duration:x.duration||45,actual:true,hasStart:true}),formatMinutes=n=>'10:00',category=x=>'place',routeText=x=>'';
const E=(tag,attrs={})=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='text')e.textContent=v;else if(k==='class')e.className=v;else e.setAttribute(k,v)}return e};
const U=window.VoyageUI={current:()=>t,pages:{},save(){saves++},collectionScheduledCount:()=>0,eventEditor(i){edits.push({day,id:t.days[day][i].id})},toast(){}};
window.VoyageCalendar={timeInfo,disableLegacyMap(){legacy++;$('v3InlineMap').remove()}};
function focusPlace(){throw Error('retired map fallback')}
class MockMap{constructor(o){this.canvas=o.container;this.zoom=12;this.sources={};}on(){}once(name,cb){queueMicrotask(cb)}getZoom(){return this.zoom}jumpTo(o){this.zoom=o.zoom;window.qaFocus=o.center}fitBounds(b){window.qaFit=b.points}isStyleLoaded(){return true}getSource(k){return this.sources[k]}addSource(k,v){this.sources[k]={setData(d){window.qaLine=d},data:v.data};window.qaLine=v.data}addLayer(){}addControl(){}remove(){}}
class Marker{constructor(o){this.el=o.element}setLngLat(p){this.p=p;return this}addTo(m){m.canvas.append(this.el);return this}remove(){this.el.remove()}getLngLat(){return {toArray:()=>this.p}}}
class Bounds{constructor(){this.points=[]}extend(p){this.points.push(p);return this}}
window.maplibregl={Map:MockMap,Marker,LngLatBounds:Bounds,NavigationControl:class{}};
window.VOYAGE_MAP_QA=true;
`+event+actualSync+String.raw`
function render(){
 for(const [id,indices] of [['events',[day]],['week',t.days.map((_,i)=>i)]]){
  const host=$(id);host.replaceChildren();
  for(const i of indices)for(const x of t.days[i]){const card=createEvent(x,i,{first:600},id==='events');card.style.position='relative';card.style.top='0';host.append(card)}
 }
}
window.qa={snapshot:()=>snapshot,current:()=>JSON.stringify(t),stats:()=>({edits,saves,legacy}),setDay(i){day=i;render()},addSynthetic(){t.days[day].push({id:'new',name:'New place',time:'10:00',lat:14.5,lon:101,duration:45});render()},removeSynthetic(){t.days[day].pop();render()}};
render();syncView();
`;
const html='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px sans-serif}.hidden{display:none!important}.voyage-map-canvas{height:180px}.v3-schedule-event{display:block;min-height:40px}.voyage-collection-map{display:block}button{min-height:30px}</style><section id="itinerary"><button id="dailyView">單日時間軸</button><button id="weeklyView">週行事曆</button><div id="week"></div><div id="events"></div><div id="v3InlineMap">legacy</div></section><script>'+harness+'</script><script src="/voyage-collection-map.js"></script>';
const origin='http://127.0.0.1:8765';
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});if(u.pathname==='/voyage-collection-map.js')return route.fulfill({contentType:'text/javascript',body:module});return route.fulfill({status:200,contentType:'text/css',body:''})});
  await page.goto(origin);
  const map=page.locator('#itinerary .voyage-collection-map'),pins=map.locator('[data-pin]');
  const waitPins=async n=>{await map.scrollIntoViewIfNeeded();await page.waitForFunction(n=>document.querySelectorAll('#itinerary .voyage-collection-map [data-pin]').length===n,n)};
  await waitPins(1);assert.equal(await map.count(),1);assert.equal(await page.locator('#v3InlineMap').count(),0);
  assert.equal(await pins.first().getAttribute('data-pin'),'p0');
  await page.locator('#weeklyView').click();await waitPins(9);
  assert.equal(await map.count(),1);assert.equal(await page.evaluate(()=>qaLine.features.length),0);
  const card=page.locator('#week [data-event-id="p8"]');await card.tap();await page.waitForFunction(()=>document.querySelector('.voyage-location-heading h4')?.textContent==='Place 8');
  assert.deepEqual(await page.evaluate(()=>qaFocus),[100,13.8]);
  await card.evaluate(n=>{n.click();n.click()});await page.waitForFunction(()=>qa.stats().edits.length===1);assert.deepEqual(await page.evaluate(()=>qa.stats().edits),[{day:8,id:'p8'}]);
  await page.locator('#dailyView').click();await waitPins(1);assert.equal(await pins.first().getAttribute('data-pin'),'p8');
  await page.evaluate(()=>qa.setDay(3));await waitPins(1);assert.equal(await pins.first().getAttribute('data-pin'),'p3');
  await page.evaluate(()=>qa.addSynthetic());await waitPins(2);await page.evaluate(()=>qa.removeSynthetic());await waitPins(1);
  assert.equal(await page.evaluate(()=>qa.current()===qa.snapshot()),true);assert.equal(await page.evaluate(()=>qa.stats().saves),0);assert.equal(await page.evaluate(()=>qa.stats().legacy),1);
  assert.deepEqual(errors,[]);console.log(name+': itinerary scope, actual tap/edit handlers, map lifecycle and data preservation passed (map renderer double; no real cloud or tiles)');
 }finally{await browser.close()}
}
