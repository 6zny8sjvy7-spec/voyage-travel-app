// Real browser DOM regression with deterministic map/GPS adapter doubles, no live network.
// Provider rendering and actual device location require separate verification.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const html=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const line=prefix=>{const m=html.split("\n").filter(x=>x.startsWith(prefix));assert.equal(m.length,1,prefix);return m[0]};
const at=html.indexOf("/* VOYAGE V3: expandable category-based packing"),v3=html.slice(html.lastIndexOf("<script>",at)+8,html.indexOf("</script>",at));
const helpers=[line("const E=(tag,attrs={},children=[])=>{const x=document.createElement"),line("function field("),line("function button("),line("function get("),line("function openDialog(")].join("\n");
const boot=`(()=>{const $v=id=>document.getElementById(id),dialog=$v("v1Dialog"),D=window.VoyageDomain={money:n=>String(n),uid:()=>"synthetic-new"};${line("D.amount=")}
const save=()=>window.saves++,render=()=>{};${helpers}
const pages={},current=()=>window.trip();window.VoyageUI={E,field,button,get,openDialog,dialog,current,pages,renderMore(){}};})();`;
const fixtures=[
 {id:"a",name:"Near",kind:"restaurant",address:"Test, Pathum Wan, Bangkok",url:"https://www.google.com/maps/search/?api=1&query=13.75,100.51",visitedBy:{Other:true}},
 {id:"b",name:"Far",kind:"street",address:"Test, Ayutthaya",url:"https://www.google.com/maps/place/Test/data=!3d14.36!4d100.58"},
 {id:"c",name:"Short link",kind:"coffee",address:"Test, Sathon, Bangkok",url:"https://maps.app.goo.gl/TESTc"},
 {id:"d",name:"Camera only",kind:"dish",address:"Test, Bangkok",url:"https://www.google.com/maps/@13.75,100.51,15z"},
 {id:"e",name:"No link",kind:"dessert"},
 {id:"f",name:"Verified",kind:"coffee",address:"Test, Bangkok",foodLocation:{lat:13.751,lon:100.511,verified:true,source:JSON.stringify(["Verified","Test, Bangkok",""])}},
 {id:"g",name:"Changed",kind:"coffee",address:"New address",foodLocation:{lat:13.752,lon:100.512,verified:true,source:JSON.stringify(["Changed","Old address",""])}}
];
for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
 const browser=await engine.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.abort());
 await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="food"></div><dialog id="v1Dialog"><h2 id="v1DialogTitle"></h2><form id="v1DialogForm"><div id="v1DialogWarning" class="hidden"></div><div id="v1DialogFields"></div><button type="submit">儲存</button></form></dialog><style>[hidden],.hidden{display:none!important}.v3-food-map-canvas{height:300px}</style>');
 await page.evaluate(items=>{
 window.saves=0;window.data={id:"synthetic",country:"泰國",city:"曼谷",lat:13.75,lon:100.51,foodWishlist:items,days:[[{id:"event"}]],currency:"THB"};window.trip=()=>window.data;
 window.mapState={pins:[],removes:0,styles:[],gps:0};
 class M{constructor(o){this.el=o.container;mapState.styles.push(o.style)}addControl(){}once(ev,cb){queueMicrotask(cb)}on(){}fitBounds(){}remove(){mapState.removes++;this.el.replaceChildren()}}
 class Marker{constructor(o){this.el=o.element}setLngLat(p){this.point=p;return this}setPopup(p){this.popup=p;return this}addTo(m){m.el.append(this.el);mapState.pins.push(this);return this}remove(){this.el.remove();mapState.pins=mapState.pins.filter(x=>x!==this)}}
 class Popup{setDOMContent(el){this.el=el;return this}}
 class Bounds{extend(){return this}}
 window.maplibregl={Map:M,Marker,Popup,LngLatBounds:Bounds,NavigationControl:class{}};
 Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition(ok){mapState.gps++;ok({coords:{latitude:13.75,longitude:100.51}})}}});
 },fixtures);
 await page.addScriptTag({content:boot});await page.addScriptTag({content:v3});
 const draw=()=>page.evaluate(()=>{const b=document.querySelector("#food");b.replaceChildren();VoyageUI.pages.foods(b)});
 await draw();let n=0;
 assert.equal(await page.locator(".v3-food-row:visible").count(),7);assert.equal(await page.evaluate(()=>mapState.gps),0);n++;
 await page.getByRole("button",{name:"📍 地圖模式",exact:true}).click();await page.waitForFunction(()=>mapState.pins.length===3);
 assert.equal(await page.locator(".v3-food-row:visible").count(),0);assert.match(await page.locator(".v3-food-map-panel").textContent(),/3 筆已定位／4 筆待定位/);assert.equal(await page.evaluate(()=>mapState.styles[0]),"https://tiles.openfreemap.org/styles/bright");n++;
 assert.deepEqual(await page.evaluate(()=>mapState.pins.map(x=>x.el.getAttribute("aria-label")).sort()),["Far","Near","Verified"]);n++;
 await page.getByRole("combobox",{name:"地圖美食類型"}).selectOption("coffee");assert.equal(await page.evaluate(()=>mapState.pins.length),1);await page.getByRole("combobox",{name:"地圖美食類型"}).selectOption("");n++;
 await page.getByRole("button",{name:"◎ 我的位置"}).click();assert.equal(await page.evaluate(()=>mapState.gps),1);assert.equal(await page.getByRole("combobox",{name:"附近距離"}).inputValue(),"3");assert.equal(await page.evaluate(()=>mapState.pins.filter(x=>x.el.getAttribute("aria-label")).length),2);assert.match(await page.locator(".v3-food-map-panel").textContent(),/直線距離/);n++;
 await page.getByRole("button",{name:"不限距離"}).click();assert.equal(await page.evaluate(()=>mapState.pins.filter(x=>x.el.getAttribute("aria-label")).length),3);n++;
 assert.deepEqual(await page.evaluate(()=>data.foodWishlist),fixtures);assert.equal(await page.evaluate(()=>saves),0);n++;
 await page.locator(".v3-food-map-pending summary").click();const short=page.locator(".v3-food-map-pending .v3-food-map-result").filter({hasText:"Short link"});await short.getByRole("button",{name:"確認位置"}).click();await page.locator("#vFoodPinLat").fill("13.752");await page.locator("#vFoodPinLon").fill("100.52");await page.locator("#vFoodPinConfirm").check();await page.getByRole("button",{name:"儲存",exact:true}).click();
 assert.equal(await page.locator("#v1Dialog").evaluate(x=>x.open),false);const after=await page.evaluate(()=>data.foodWishlist);assert.equal(after[2].foodLocation.verified,true);assert.equal(after[2].foodLocation.lat,13.752);assert.equal(after[2].url,fixtures[2].url);assert.deepEqual(after[0],fixtures[0]);assert.deepEqual(after[1],fixtures[1]);assert.equal(await page.evaluate(()=>saves),1);n++;
 await draw();await page.waitForFunction(()=>mapState.pins.length===4);n++;
 await page.getByRole("button",{name:"清單模式",exact:true}).click();assert.equal(await page.locator(".v3-food-row:visible").count(),7);assert.equal(await page.evaluate(()=>mapState.pins.length),0);assert.ok(await page.evaluate(()=>mapState.removes>=1));n++;
 assert.deepEqual(await page.evaluate(()=>data.days),[[{id:"event"}]]);assert.deepEqual(errors,[]);n++;console.log(name+": "+n+" food map DOM cases passed");
 }finally{await browser.close()}
}
