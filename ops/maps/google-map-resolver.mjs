// Redirect-only Google Maps resolver. No arbitrary proxy, scraping, DB, secrets or logging.
// All hosts and every redirect validated before network access.
const LONG=new Set(["www.google.com","maps.google.com","google.com","www.google.co.th","maps.google.co.th","www.google.com.tw","maps.google.com.tw","www.google.co.jp","maps.google.co.jp","www.google.co.kr","maps.google.co.kr"]);
function allowed(raw){
 if(typeof raw!=="string"||raw.length>8192)throw Error("MAP_URL_INVALID");
 const u=new URL(raw);if(u.protocol!=="https:"||u.port||u.username||u.password)throw Error("MAP_URL_INVALID");
 const short=u.hostname==="maps.app.goo.gl"&&/^\/[A-Za-z0-9_-]{3,128}\/?$/.test(u.pathname)||u.hostname==="goo.gl"&&/^\/maps\/[A-Za-z0-9_-]{3,128}\/?$/.test(u.pathname);
 const full=LONG.has(u.hostname)&&(u.pathname==="/maps"||u.pathname.startsWith("/maps/")||u.hostname.startsWith("maps.google.")&&u.pathname==="/");
 if(!short&&!full)throw Error("MAP_HOST_NOT_ALLOWED");return {u,short};
}
function pair(a,b){const lat=Number(a),lon=Number(b);if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)return {lat,lon};return null}
export function extractGoogleDestination(raw){
 const {u,short}=allowed(raw);if(short)return null;
 if(u.pathname.includes("/dir/")||u.searchParams.has("origin")||u.searchParams.has("waypoints"))return null;
 for(const k of ["query","q","destination"]){const m=u.searchParams.get(k)?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);if(m)return pair(m[1],m[2])}
 const path=decodeURIComponent(u.pathname);if(!path.includes("/place/"))return null;
 const matches=[...path.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
 if(matches.length===1)return pair(matches[0][1],matches[0][2]);return null;
}
export async function resolveGoogleMap(raw,{fetcher=fetch,signal=AbortSignal.timeout(8000)}={}){
 let {u,short}=allowed(raw);const visited=new Set();
 for(let hop=0;hop<=5;hop++){
  if(signal.aborted)throw Error("MAP_TIMEOUT");
  const c=extractGoogleDestination(u.href);if(c)return {status:"resolved",...c,source:"google-explicit-destination"};
  if(!short)return {status:"unresolved",reason:"NO_EXPLICIT_DESTINATION"};
  if(visited.has(u.href)||hop===5)throw Error("MAP_REDIRECT_LIMIT");visited.add(u.href);
  const response=await fetcher(u.href,{method:"GET",redirect:"manual",signal,credentials:"omit",headers:{Accept:"text/html","User-Agent":"Mozilla/5.0"}});
  const location=response.headers.get("location");await response.body?.cancel();
  if(![301,302,303,307,308].includes(response.status)||!location)return {status:"unresolved",reason:"NO_REDIRECT"};
  ({u,short}=allowed(new URL(location,u).href));
 }
 throw Error("MAP_REDIRECT_LIMIT");
}
