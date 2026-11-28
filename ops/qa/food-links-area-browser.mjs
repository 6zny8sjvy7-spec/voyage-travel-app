// Real browsers, synthetic addresses only, no external network or production storage.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const html=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const friends=readFileSync(new URL("../../v2-review-20261112/voyage-friends-v1.js",import.meta.url),"utf8");
const line=prefix=>{const m=html.split("\n").filter(x=>x.startsWith(prefix));assert.equal(m.length,1,prefix);return m[0]};
const at=html.indexOf("/* VOYAGE V3: expandable category-based packing");
const v3=html.slice(html.lastIndexOf("<script>",at)+8,html.indexOf("</script>",at));
const helpers=[line("const E=(tag,attrs={},children=[])=>{const x=document.createElement"),line("function field("),line("function button("),line("function get("),line("function openDialog(")].join("\n");
const wrapper=friends.split("\n").find(x=>x.startsWith("const foods=pages.foods;if(foods)"));assert.ok(wrapper);
const boot=`(()=>{const $v=id=>document.getElementById(id),dialog=$v("v1Dialog"),D=window.VoyageDomain={money:n=>String(n),uid:()=>"synthetic-new"};${line("D.amount=")}
const save=()=>window.saves++,render=()=>{};
${helpers}
const pages={},current=()=>window.trip();window.VoyageUI={E,field,button,get,openDialog,dialog,current,pages,renderMore(){}};})();`;
const fixtures=[
 {id:"a",name:"A",kind:"restaurant",address:"313 Test Road, Bang Kho Laem, Bangkok 10120",url:"https://maps.app.goo.gl/TESTa",visitedBy:{Other:true}},
 {id:"b",name:"B",kind:"street",address:"Test, Phra Nakhon Si Ayutthaya 13000",url:"https://example.com/official"},
 {id:"c",name:"C",kind:"coffee",address:"Test, Pathum Wan, Bangkok 10330",notes:"連結 https://example.com/one 和 https://maps.app.goo.gl/TESTc",url:"https://maps.app.goo.gl/TESTcc"},
 {id:"d",name:"D",kind:"restaurant",address:"",url:"https://www.google.com/maps/search/?api=1&query=Test%2C%20Watthana%2C%20Bangkok"},
 {id:"e",name:"E",kind:"dessert",address:"https://maps.app.goo.gl/TESTe",notes:"<img src=x onerror=alert(1)>",url:"https://maps.app.goo.gl/TESTe"},
 {id:"f",name:"F",kind:"dish",address:"Test, Bangkok",url:"javascript:alert(1)"},
 {id:"g",name:"G",kind:"restaurant",address:"Test, Sathon, Bangkok 10500",url:"https://user:pass@example.com/"}
];
for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
 const browser=await engine.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.abort());
 await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="food"></div><dialog id="v1Dialog"><h2 id="v1DialogTitle"></h2><form id="v1DialogForm"><div id="v1DialogWarning" class="hidden"></div><div id="v1DialogFields"></div><button type="submit">儲存</button></form></dialog><style>.v3-food-row[hidden]{display:none!important}.hidden{display:none}</style>');
 await page.evaluate(items=>{window.saves=0;window.data={id:"synthetic",country:"泰國",city:"曼谷",cloudId:"fake",people:["Me","Other"],foodWishlist:items,days:[[{id:"event"}]],currency:"THB"};window.trip=()=>window.data},fixtures);
 await page.addScriptTag({content:boot});await page.addScriptTag({content:v3});
 await page.addScriptTag({content:`(()=>{const U=window.VoyageUI,{pages,current,E}=U;const member=()=>"Me",compactNames=(label,names,count)=>E("div",{class:"visited-test",text:label+names.join(",")+"/"+count}),save=()=>window.saves++,sync=()=>{};${wrapper}})();`});
 const draw=()=>page.evaluate(()=>{const box=document.querySelector("#food");box.replaceChildren();VoyageUI.pages.foods(box)});
 await draw();let cases=0;const rows=page.locator(".v3-food-row"),row=i=>rows.nth(i),filter=page.getByRole("combobox",{name:"美食區域篩選"});assert.equal(await rows.count(),7);cases++;
 for(const [i,pattern] of [[0,/Bang Kho Laem/],[1,/Ayutthaya/],[2,/Pathum Wan/],[3,/Watthana/],[4,/區域待確認/],[5,/行政區待確認/],[6,/Sathon/]]){assert.match(await row(i).locator(".v3-food-area").textContent(),pattern);cases++}
 assert.equal(await row(0).getByRole("link",{name:"📍 開啟地圖"}).getAttribute("href"),fixtures[0].url);cases++;
 assert.equal(await row(1).getByRole("link",{name:"🔗 開啟網址"}).getAttribute("href"),fixtures[1].url);cases++;
 assert.equal(await row(2).locator(".v3-food-description a").count(),2);assert.equal(await row(4).locator(".v3-food-description a").count(),1);assert.equal(await row(4).locator("img").count(),0);cases++;
 assert.equal(await row(5).locator("a").count(),0);assert.equal(await row(6).locator("a").count(),0);cases++;
 assert.equal(await row(0).locator("a").first().getAttribute("target"),"_blank");assert.equal(await row(0).locator("a").first().getAttribute("rel"),"noopener noreferrer");cases++;
 const label=await row(2).locator(".v3-food-area").textContent();await filter.selectOption(label);assert.equal(await rows.count(),7);assert.equal(await page.locator(".v3-food-row:visible").count(),1);assert.ok(await row(2).isVisible());assert.equal(await row(0).isVisible(),false);cases++;
 assert.deepEqual(await page.evaluate(()=>data.foodWishlist),fixtures);assert.equal(await page.evaluate(()=>saves),0);cases++;
 await row(2).getByRole("button",{name:"✓ 我已吃過",exact:true}).click();const after=await page.evaluate(()=>data);assert.equal(after.foodWishlist[2].visitedBy.Me,true);assert.deepEqual(after.foodWishlist[0].visitedBy,{Other:true});assert.deepEqual(after.days,[ [{id:"event"}] ]);assert.equal(after.foodWishlist[0].id,"a");cases++;
 await draw();assert.equal(await filter.inputValue(),label);assert.equal(await page.locator(".v3-food-row:visible").count(),1);cases++;
 await filter.selectOption("");assert.equal(await page.locator(".v3-food-row:visible").count(),7);assert.deepEqual(await page.evaluate(()=>data.foodWishlist.map(x=>x.id)),fixtures.map(x=>x.id));cases++;
 assert.deepEqual(errors,[]);console.log(name+": "+cases+" food link/area cases passed");
 }finally{await browser.close()}
}
