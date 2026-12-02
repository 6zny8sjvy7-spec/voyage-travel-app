// Browser regression using exact production inline V3 script and actual UI helpers.
// No production network, real user data, or real localStorage keys. Run with Playwright.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const html=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const line=prefix=>{const matches=html.split("\n").filter(x=>x.startsWith(prefix));if(matches.length!==1)throw Error("source anchor "+prefix);return matches[0]};
const at=html.indexOf("/* VOYAGE V3: expandable category-based packing");
assert.ok(at>0);
const v3=html.slice(html.lastIndexOf("<script>",at)+8,html.indexOf("</script>",at));
const helpers=[line("const E=(tag,attrs={},children=[])=>{const x=document.createElement"),line("function field("),line("function button("),line("function get("),line("function openDialog("),line("function manualCoordinateInput(")].join("\n");
const amount=line("D.amount=");
const boot=`(()=>{const $v=id=>document.getElementById(id),dialog=$v("v1Dialog"),D=window.VoyageDomain={money:n=>String(n),uid:()=>"synthetic-new"};${amount}
let saves=0;const save=()=>saves++,render=()=>{};
${helpers}
const pages={},current=()=>window.trip();
window.VoyageUI={E,field,button,get,openDialog,dialog,current,pages,renderMore(){}};
window.savedCount=()=>saves;})();`;
for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
 const browser=await engine.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.route("**/*",r=>r.abort());
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.setContent('<div id="food"></div><dialog id="v1Dialog"><h2 id="v1DialogTitle"></h2><form id="v1DialogForm"><div id="v1DialogWarning" class="hidden"></div><div id="v1DialogFields"></div><button type="submit">儲存</button><button type="button" id="cancel">取消</button></form></dialog><style>.hidden{display:none}</style>');
 await page.evaluate(()=>{window.data={id:"synthetic",foodWishlist:[{id:"a",name:"A",kind:"restaurant",address:"address",cost:20,notes:"  notes  ",url:"https://example.com",visited:true,visitedBy:{friend:true},extra:{x:1}},{id:"b",name:"B"}],days:[[{id:"event"}]],currency:"TWD"};window.trip=()=>window.data});
 await page.addScriptTag({content:boot});await page.addScriptTag({content:v3});
 const draw=()=>page.evaluate(()=>{const b=document.getElementById("food");b.replaceChildren();window.VoyageUI.pages.foods(b)});
 const edit=async()=>{await draw();await page.getByRole("button",{name:"編輯",exact:true}).first().click();assert.equal(await page.locator("#v1Dialog").evaluate(x=>x.open),true)};
 const submit=()=>page.getByRole("button",{name:"儲存",exact:true}).click();
 const data=()=>page.evaluate(()=>window.data);
 const success=async()=>{await submit();assert.equal(await page.locator("#v1Dialog").evaluate(x=>x.open),false);assert.deepEqual(errors,[])};
 let cases=0;const initial=await data();
 for(const kind of ["street","dessert","coffee","market","dish","restaurant"]){await edit();await page.locator("#vFoodEditKind").selectOption(kind);await success();assert.equal((await data()).foodWishlist[0].kind,kind);cases++}
 assert.deepEqual(await data(),initial);cases++;
 for(const [id,val,key,expected] of [["vFoodEditName","New","name","New"],["vFoodEditAddress","New address","address","New address"],["vFoodEditCost","35.5","cost",35.5],["vFoodEditNotes","  new notes  ","notes","  new notes  "],["vFoodEditURL","https://example.org","url","https://example.org"]]){await edit();await page.locator("#"+id).fill(val);await success();assert.equal((await data()).foodWishlist[0][key],expected);cases++}
 let before=await page.evaluate(()=>window.savedCount());await edit();await success();assert.equal(await page.evaluate(()=>window.savedCount()),before);cases++;
 await edit();await page.locator("#vFoodEditKind").selectOption("street");await page.evaluate(()=>window.data.foodWishlist[0].visitedBy={other:true});await success();assert.deepEqual((await data()).foodWishlist[0].visitedBy,{other:true});cases++;
 await edit();await page.locator("#vFoodEditKind").selectOption("coffee");await page.evaluate(()=>window.data.foodWishlist[0].kind="market");await submit();assert.match(await page.locator("#v1DialogWarning").textContent(),/旅伴/);assert.equal((await data()).foodWishlist[0].kind,"market");await page.evaluate(()=>window.VoyageUI.dialog.close());cases++;
 await edit();await page.locator("#vFoodEditName").fill("must not save");await page.locator("#vFoodEditURL").fill("javascript:alert(1)");await page.locator("#v1DialogForm").evaluate(f=>f.dispatchEvent(new Event("submit",{cancelable:true,bubbles:true})));assert.match(await page.locator("#v1DialogWarning").textContent(),/HTTPS/);assert.equal((await data()).foodWishlist[0].name,"New");await page.evaluate(()=>window.VoyageUI.dialog.close());cases++;
 await edit();await page.locator("#vFoodEditCost").fill("-1");await page.locator("#v1DialogForm").evaluate(f=>f.dispatchEvent(new Event("submit",{cancelable:true,bubbles:true})));assert.match(await page.locator("#v1DialogWarning").textContent(),/預算/);assert.equal((await data()).foodWishlist[0].cost,35.5);await page.evaluate(()=>window.VoyageUI.dialog.close());cases++;
 await edit();await page.locator("#vFoodEditCoordinates").fill("13.750123456, 100.520123456");await success();assert.equal((await data()).foodWishlist[0].manualCoordinates,"13.750123456, 100.520123456");cases++;
 await edit();await page.locator("#vFoodEditCoordinates").fill("91, 100");await submit();assert.match(await page.locator("#v1DialogWarning").textContent(),/有效的緯度/);assert.equal((await data()).foodWishlist[0].manualCoordinates,"13.750123456, 100.520123456");await page.evaluate(()=>window.VoyageUI.dialog.close());cases++;
 await edit();await page.locator("#vFoodEditURL").fill("https://maps.app.goo.gl/syntheticNew");await success();assert.equal((await data()).foodWishlist[0].manualCoordinates,"");cases++;
 await edit();await page.locator("#vFoodEditName").fill("cancelled");await page.evaluate(()=>window.VoyageUI.dialog.close());assert.equal((await data()).foodWishlist[0].name,"New");cases++;
 const after=await data();assert.deepEqual(after.days,initial.days);assert.deepEqual(after.foodWishlist[1],initial.foodWishlist[1]);assert.equal(after.foodWishlist[0].id,"a");assert.equal(after.foodWishlist[0].visited,true);assert.deepEqual(after.foodWishlist[0].extra,{x:1});assert.deepEqual(errors,[]);cases++;
 console.log(name+": "+cases+" browser regression cases passed");
 }finally{await browser.close()}
}
