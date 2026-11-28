/* VOYAGE offline Thai mobility: ordered OTP patterns, spatial access, bounded transfers.
   Walking links use straight-line distance only; actual crossing/access must be checked. */
(()=>{"use strict";
const W=window,src=document.currentScript.src;
const hav=(a,b)=>{const r=Math.PI/180,x=(b.lat-a.lat)*r,y=(b.lon-a.lon)*r,h=Math.sin(x/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(y/2)**2;return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))};
const urban=p=>/Bangkok Mass Transit Authority|Thai Smile Bus|Bangkok Metropolitan Administration|Krungthep Thanakom|Property Management of Chulalongkorn University|องค์การขนส่งมวลชนกรุงเทพ|ไทย สมายล์ บัส|กรุงเทพมหานคร/i.test(p[2]||"");
const mode=p=>p[4]||"BUS",cache=new WeakMap();
function index(d,scope){
 let c=cache.get(d);if(!c)cache.set(d,c=new Map());if(c.has(scope))return c.get(scope);
 const ps=d.patterns.filter(p=>scope==="mixed"||mode(p)==="BUS"&&(scope==="regional"||urban(p)));
 const used=new Set(),board=new Map(),grid=new Map(),points=d.stops.map(s=>({lat:s[1],lon:s[2]}));
 const cell=(p)=>[Math.floor(p.lat/.003),Math.floor(p.lon/.003)];
 for(let k=0;k<ps.length;k++)for(let j=0;j<ps[k][3].length;j++){const [id,pick]=ps[k][3][j];used.add(id);if(pick){if(!board.has(id))board.set(id,[]);board.get(id).push([k,j])}}
 for(const id of used){const [x,y]=cell(points[id]),key=x+","+y;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(id)}
 const near=(p,m)=>{const [x,y]=cell(p),n=Math.ceil(m/290)+1,out=[];for(let i=x-n;i<=x+n;i++)for(let j=y-n;j<=y+n;j++)for(const id of grid.get(i+","+j)||[]){const dist=hav(p,points[id]);if(dist<=m)out.push({id,m:dist})}return out.sort((a,b)=>a.m-b.m)};
 const x={ps,used,board,points,near};c.set(scope,x);return x;
}
// Up to four boarded services, no reverse stop order, obey pickup and drop-off.
// Only same stop or geographically close stop transfers; no invented pedestrian route.
function search(d,a,b,{scope="urban",radius=800,maxLegs=4,transferRadius=220}={}){
 const x=index(d,scope),starts=x.near(a,radius),ends=x.near(b,radius),end=new Map(ends.map(s=>[s.id,s.m]));
 const meta={routes:[],nearStart:starts.length,nearEnd:ends.length,radius,patterns:x.ps.length,stops:x.used.size};
 if(!starts.length||!ends.length)return meta;
 const service=p=>mode(p)+"|"+p[2]+"|"+p[0],nearCache=new Map();
 const neighbors=id=>{if(!nearCache.has(id))nearCache.set(id,x.near(x.points[id],transferRadius));return nearCache.get(id)};
 let frontier=new Map(starts.map(s=>[s.id,{score:s.m,walkA:s.m,parts:[],services:[]}]));
 let winner=null;
 for(let round=0;round<maxLegs&&frontier.size;round++){
  const arrived=new Map(),bestBoard=new Map();
  for(const [id,state] of frontier)for(const [k,i] of x.board.get(id)||[]){
   const p=x.ps[k],sv=service(p);if(state.services.includes(sv))continue;
   const key=k+":"+i,old=bestBoard.get(key);if(!old||state.score<old.score)bestBoard.set(key,{...state,k,i});
  }
  for(const st of bestBoard.values()){
   const p=x.ps[st.k],seq=p[3],sv=service(p),from=seq[st.i][0];
   for(let j=st.i+1;j<seq.length;j++){
    const [id,,drop]=seq[j];if(!drop||id===from)continue;
    const prev=seq[j-1][0],last=st.parts.at(-1);
    const score=st.score+(j-st.i)*(mode(p)==="BUS"?70:55)+Math.min(hav(x.points[from],x.points[id])*.025,800)+(round?400:0);
    if(winner&&score>winner.score)continue;
    const old=arrived.get(id);
    if(old&&old.score<=score)continue;
    const state={score,walkA:st.walkA,parts:[...st.parts,{p,i:st.i,j,transferM:last?hav(x.points[last.p[3][last.j][0]],x.points[from]):0}],services:[...st.services,sv]};
    arrived.set(id,state);
    if(end.has(id)){const total=score+end.get(id);if(!winner||total<winner.score)winner={...state,score:total,walkB:end.get(id)}}
   }
  }
  if(winner)break; // prefer fewer boardings; one recommended route.
  frontier=new Map();
  for(const [id,st] of arrived)for(const n of neighbors(id)){
    const score=st.score+n.m*1.8,old=frontier.get(n.id);
    if(!old||score<old.score)frontier.set(n.id,{...st,score})
  }
 }
 if(winner)meta.routes=[winner];
 return meta;
}
function staged(d,a,b,scope="urban"){let last;for(const radius of [500,800,1000,1500]){last=search(d,a,b,{scope,radius});if(last.routes.length)return last}return last}
let p;function network(){return p||(p=fetch(new URL("./assets/thailand-transit-network.json",src),{credentials:"omit"}).then(r=>{if(!r.ok)throw Error("national dataset "+r.status);return r.json()}).then(d=>{if(d.version!==1||!d.patterns?.some(p=>p[4]==="RAIL"))throw Error("national dataset incomplete");return d}).catch(e=>{p=null;throw e}))}
function nearbyRail(d,p,limit=6000){const x=index(d,"mixed"),rail=new Set(d.patterns.filter(p=>mode(p)==="RAIL").flatMap(p=>p[3].map(v=>v[0])));return x.near(p,limit).filter(v=>rail.has(v.id)).slice(0,8)}
// An optional last-mile taxi is not a confirmed taxi service or walking route.
function lastMile(d,a,b){for(const n of nearbyRail(d,b)){if(n.m<1500)continue;const target={lat:d.stops[n.id][1],lon:d.stops[n.id][2]},m=search(d,a,target,{scope:"mixed",radius:1500,maxLegs:4});if(m.routes.length){const r=m.routes[0],last=r.parts.at(-1);if(mode(last.p)!=="RAIL"||last.p[3][last.j][0]!==n.id)continue;return{...m,lastMile:{id:n.id,m:n.m,target}}}}return null}
W.VoyageThaiMobility={index,search,staged,network,nearbyRail,lastMile,mode,hav};
})();
