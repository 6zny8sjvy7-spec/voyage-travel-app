// Real public Bright style, tile requests and MapLibre rendering; no travel data.
// No map double and no fallback map. Both browser engines must succeed.
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const require=createRequire(import.meta.url),js=readFileSync(require.resolve("maplibre-gl/dist/maplibre-gl.js"),"utf8"),css=readFileSync(require.resolve("maplibre-gl/dist/maplibre-gl.css"),"utf8");
const style="https://tiles.openfreemap.org/styles/bright";
const res=await fetch(style,{signal:AbortSignal.timeout(15000)});assert.equal(res.status,200);const json=await res.json();assert.equal(json.version,8);assert.ok(json.layers.length>10);console.log("Real Bright style HTTP 200, valid vector style");
for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
 const browser=await engine.launch(name==="Chromium"?{headless:true,args:["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}:{headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[],tiles=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.on("response",r=>{if(r.ok()&&/tiles\.openfreemap\.org/.test(r.url())&&/\.(pbf|mvt)(?:\?|$)/.test(r.url()))tiles.push(r.url())});
 await page.route("http://127.0.0.1:8765/**",async r=>{const p=new URL(r.request().url()).pathname;if(p==="/")return r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/map.css"><div id="map" style="width:100%;height:450px"></div><script src="/map.js"></script>'});if(p==="/map.js")return r.fulfill({contentType:"text/javascript",body:js});if(p==="/map.css")return r.fulfill({contentType:"text/css",body:css});return r.abort()});
 await page.goto("http://127.0.0.1:8765/");
 await page.evaluate(style=>{window.map=new maplibregl.Map({container:"map",style,center:[100.5018,13.7563],zoom:13,attributionControl:true});window.mapErrors=[];map.on("error",e=>mapErrors.push(String(e.error?.message||e.error||"map error")));window.ready=false;map.once("idle",()=>window.ready=true)},style);
 await page.waitForFunction(()=>window.ready&&map.loaded()&&map.areTilesLoaded(),{},{timeout:60000});
 const actual=await page.evaluate(()=>({layers:map.getStyle().layers.length,features:map.queryRenderedFeatures().length,errors:mapErrors,canvas:map.getCanvas().width,zoom:map.getZoom()}));
 assert.ok(actual.layers>10&&actual.features>0&&actual.canvas>0,JSON.stringify(actual));assert.deepEqual(actual.errors,[]);assert.ok(tiles.length>0,"No successful vector tile responses");
 console.log(name+": Bright tiles and rendered features verified: "+tiles.length+" / "+actual.features);
 await page.evaluate(()=>{const el=document.createElement("button");el.type="button";el.textContent="🍜";el.id="real-food-pin";const point=[100.5018,13.7563];const popup=new maplibregl.Popup({offset:22}).setText("Public test pin").setLngLat(point);el.addEventListener("click",e=>{e.stopPropagation();popup.addTo(map)});new maplibregl.Marker({element:el}).setLngLat(point).addTo(map)});
 await page.locator("#real-food-pin").click();await page.getByText("Public test pin",{exact:true}).waitFor();
 await page.evaluate(()=>map.setZoom(14));await page.waitForFunction(()=>map.getZoom()===14&&map.loaded(),{},{timeout:45000});
 assert.deepEqual(errors,[]);console.log(name+": real Bright rendered, vector tiles="+tiles.length+", features="+actual.features+", pin popup and zoom passed");
 await page.evaluate(()=>map.remove());
 }finally{await browser.close()}
}
