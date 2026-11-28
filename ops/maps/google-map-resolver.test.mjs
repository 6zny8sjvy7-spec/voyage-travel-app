import assert from "node:assert/strict";
import {extractGoogleDestination,resolveGoogleMap} from "./google-map-resolver.mjs";
const dest="https://www.google.com/maps/place/Test/@13.7,100.4,15z/data=!3d13.75!4d100.51";
assert.deepEqual(extractGoogleDestination(dest),{lat:13.75,lon:100.51});
assert.equal(extractGoogleDestination("https://www.google.com/maps/@13.7,100.4,15z"),null);
assert.equal(extractGoogleDestination("https://www.google.com/maps/dir/A/B/data=!3d13.7!4d100.4"),null);
assert.equal(extractGoogleDestination("https://www.google.com/maps/place/X/data=!3d13.7!4d100.4!3d14!4d101"),null);
assert.deepEqual(extractGoogleDestination("https://www.google.com/maps/search/?api=1&query=13.75,100.51"),{lat:13.75,lon:100.51});
for(const url of ["http://maps.app.goo.gl/Test","https://maps.app.goo.gl.evil.test/Test","https://127.0.0.1/maps","https://www.google.com:8080/maps","https://www.google.com@evil.test/maps"])assert.throws(()=>extractGoogleDestination(url));
let calls=0;
const response=location=>new Response(null,{status:302,headers:{location}});
const short="https://maps.app.goo.gl/TestABC";
assert.deepEqual(await resolveGoogleMap(short,{fetcher:async()=>{calls++;return response(dest)}}),{status:"resolved",lat:13.75,lon:100.51,source:"google-explicit-destination"});
assert.equal(calls,1);
await assert.rejects(resolveGoogleMap(short,{fetcher:async()=>response("https://127.0.0.1/maps")}),/MAP_HOST_NOT_ALLOWED/);
await assert.rejects(resolveGoogleMap(short,{fetcher:async()=>response(short)}),/MAP_REDIRECT_LIMIT/);
assert.equal((await resolveGoogleMap(short,{fetcher:async()=>new Response("blocked",{status:200})})).status,"unresolved");
console.log("Google redirect resolver: 14 synthetic assertions passed");
// Public Eiffel Tower link published as an example in StackOverflow question 54087623.
// No customer links or travel data leave the project.
const live=await resolveGoogleMap("https://maps.app.goo.gl/GmCgwbfgzPHq1JeHA",{signal:AbortSignal.timeout(15000)});
assert.equal(live.status,"resolved","Public short URL did not expose an explicit destination");
assert.ok(Math.abs(live.lat-48.8584)<0.01&&Math.abs(live.lon-2.2945)<0.01);
console.log("Public Google Maps short-link redirect: real destination verified");
