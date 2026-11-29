import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chromium,webkit} from "playwright";
const js=readFileSync(new URL("../../v2-review-20261112/voyage-ideas-v1.js",import.meta.url),"utf8");
for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
 const browser=await engine.launch();try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.route("**/*",r=>r.abort());
 await page.setContent('<div id="v2Home"></div><div id="v1Content"></div>');
 await page.evaluate(()=>{window.a={id:"a",name:"CLOUDY",url:"https://maps.app.goo.gl/TestA",notes:"5樓",scheduledCount:2};window.b={id:"b",name:"Other",url:a.url,notes:"keep"};window.t={city:"曼谷",ideaPlaces:[a,b],days:[[],[]]};window.saves=0;window.VoyageUI={current:()=>t,pages:{},E(tag,attrs={},children=[]){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==="text")e.textContent=v;else e.setAttribute(k,v)}e.append(...children);return e},button(txt,fn){const e=document.createElement("button");e.textContent=txt;e.onclick=fn;return e},field(){return document.createElement("input")},get(k){return ({vIdeaDay:"0",vIdeaTime:"10:00",vIdeaDuration:"60",vIdeaMemo:"5樓"})[k]},openDialog(title,fields,cb){window.submit=cb},D:{uid:()=>crypto.randomUUID?.()||String(Math.random()),dayISO:()=>""},toast(){},save(){saves++},renderMore(){const box=document.querySelector("#v1Content");box.replaceChildren();this.pages.ideas(box)}}});
 await page.addScriptTag({content:js});const draw=()=>page.evaluate(()=>VoyageUI.renderMore());await draw();
 const badge=()=>page.locator(".ideas-card").first().locator(".ideas-status");assert.equal(await badge().count(),0);
 await page.locator(".ideas-card").first().getByRole("button",{name:"📅 加入每日行程"}).click();await page.evaluate(()=>{if(submit())VoyageUI.renderMore()});assert.equal(await badge().textContent(),"✓ 已加入行程");
 await page.locator(".ideas-card").first().getByRole("button",{name:"📅 加入每日行程"}).click();await page.evaluate(()=>{if(submit())VoyageUI.renderMore()});assert.equal(await badge().textContent(),"✓ 已加入行程 2 次");
 await page.evaluate(()=>{t.days[0].splice(0,1);VoyageUI.renderMore()});assert.equal(await badge().textContent(),"✓ 已加入行程");
 await page.evaluate(()=>{t.days[0]=[];VoyageUI.renderMore()});assert.equal(await badge().count(),0);
 await page.evaluate(()=>{t.days[1].push({id:"legacy",type:"place",name:a.name,mapUrl:a.url});VoyageUI.renderMore()});assert.equal(await badge().textContent(),"✓ 已加入行程");assert.equal(await page.locator(".ideas-card").nth(1).locator(".ideas-status").count(),0);
 await page.evaluate(()=>{t.days[1]=[];VoyageUI.renderMore()});assert.equal(await badge().count(),0);
 assert.deepEqual(await page.evaluate(()=>({notes:a.notes,url:a.url,old:a.scheduledCount,count:t.ideaPlaces.length})),{notes:"5樓",url:"https://maps.app.goo.gl/TestA",old:2,count:2});assert.deepEqual(errors,[]);console.log(name+": 8 idea status DOM scenarios passed");
 }finally{await browser.close()}
}
