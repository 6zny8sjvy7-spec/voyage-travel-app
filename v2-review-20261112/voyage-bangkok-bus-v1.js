/* VOYAGE Bangkok bus: location -> nearby stops -> ordered bus patterns. No fare or live ETA.
   OTP GTFS static route reference; fallback Transitous coordinate routing. */
(()=>{"use strict";
const W=window,D=W.VoyageTransitV5,R=W.VoyageRegionV4,U=W.VoyageUI;
const $=id=>document.getElementById(id),base="https://api.transitous.org",scriptURL=document.currentScript.src;
const norm=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/[\s\-·.,，()（）]/g,"");
const hav=(a,b)=>{const r=Math.PI/180,x=(b.lat-a.lat)*r,y=(b.lon-a.lon)*r,h=Math.sin(x/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(y/2)**2;return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))};
const point=(lat,lon)=>lat!==""&&lon!==""&&lat!=null&&lon!=null&&Number.isFinite(+lat)&&Number.isFinite(+lon)&&Math.abs(+lat)<=90&&Math.abs(+lon)<=180?{lat:+lat,lon:+lon}:null;
const metro=p=>p&&p.lat>=13.35&&p.lat<=14.15&&p.lon>=99.95&&p.lon<=101.05;
const aliases=[["暹羅百麗宮","Siam Paragon","สยามพารากอน"],["恰圖恰週末市集","Chatuchak Weekend Market","ตลาดนัดจตุจักร","乍都乍","洽圖洽","恰圖恰市集","札都甲"],["民主紀念碑","Democracy Monument","อนุสาวรีย์ประชาธิปไตย"],["勝利紀念碑","Victory Monument","อนุสาวรีย์ชัยสมรภูมิ"],["暹羅天地","ICONSIAM","ไอคอนสยาม"],["四面佛","Erawan Shrine","ศาลท้าวมหาพรหม"],["中央世界購物中心","CentralWorld","เซ็นทรัลเวิลด์","中央世界","中央世界購物商場","中央世界購物廣場","中央世界购物广场","中央世界购物中心","Central World"],["考山路","Khao San Road","ถนนข้าวสาร"],["大皇宮","Grand Palace","พระบรมมหาราชวัง"],["水門市場","Pratunam Market","ตลาดประตูน้ำ"],["曼谷火車站","Hua Lamphong","หัวลำโพง"],["阿索克","Asok","อโศก"],["暹羅","Siam","สยาม"],["三燕","Sam Yan","สามย่าน"],["帕亞泰","Phaya Thai","พญาไท"],["廊曼機場","Don Mueang Airport","ท่าอากาศยานดอนเมือง"]];
aliases.push(
 ["廊曼火車站","SRT Don Muang","SRT ดอนเมือง","Don Muang Railway Station","Don Mueang Railway Station"],
 ["廊曼機場三樓下車處","Donmueang Airport (Drop off @ Floor 3)","สนามบินดอนเมือง (จุดจอดส่งสาย A ชั้น 3)"],
 ["農維瓦特火車站","SRT Nong Wiwat","SRT หนองวิวัฒน์","Nong Wiwat","หนองวิวัฒน์"],
 ["東雅囊火車站","SRT Don Ya Nang","SRT ดอนหญ้านาง","Don Ya Nang","ดอนหญ้านาง"],
 ["班帕奇交匯站","SRT Ban Phachi Junction","SRT ชุมทางบ้านภาชี","Ban Phachi Junction","ชุมทางบ้านภาชี"],
 ["大城火車站","SRT Ayutthaya","SRT อยุธยา","Ayutthaya Railway Station","สถานีรถไฟอยุธยา"],
 ["華富里","Lop Buri","ลพบุรี","Lopburi"],
 ["曼谷中央車站","Krung Thep Aphiwat","กรุงเทพอภิวัฒน์","SRT Krung Thep Aphiwat","SRT กรุงเทพอภิวัฒน์","Bang Sue Grand Station"],
 ["恰圖恰公園（第 1 站）","Chatuchak Park ( Stop 1)","สวนจตุจักร (จุดที่ 1)"],
 ["拉差丹利 Big C","Big C Rajdamri","บิ๊กซีราชดำริ","Big C Ratchadamri"],
 ["莫奇第二客運站","Mochit 2","อู่หมอชิต 2","Mo Chit 2"],
 ["中央拉瑪三購物中心","Central RAMA 3","เซ็นทรัลพระราม 3"],
 ["泰國陸路運輸局","Department of Land Transport","กรมการขนส่งทางบก"],
 ["民主紀念碑（後方站牌）","After Democracy Monument","หลังอนุสาวรีย์ประชาธิปไตย"],
 ["民主紀念碑（前方站牌）","Before Democracy Monument","ก่อนอนุสาวรีย์ประชาธิปไตย"],
 ["暹羅廣場","Siam Square","สยามสแควร์"],["Terminal 21 阿索克","Terminal 21 Asok","เทอร์มินอล 21 อโศก"],
 ["曼谷河畔夜市","Asiatique The Riverfront","เอเชียทีค เดอะ ริเวอร์ฟร้อนท์"],
 ["喬德夜市","Jodd Fairs","จ๊อดแฟร์"],["唐人街","Yaowarat Road","ถนนเยาวราช","Chinatown Bangkok"],
 ["鄭王廟","Wat Arun","วัดอรุณ"],["臥佛寺","Wat Pho","วัดโพธิ์"],["MBK 購物中心","MBK Center","เอ็มบีเค เซ็นเตอร์"],
 ["蘇凡納布機場","Suvarnabhumi Airport","ท่าอากาศยานสุวรรณภูมิ","素萬那普機場"],
 ["大城府","Ayutthaya","พระนครศรีอยุธยา"],["芭達雅","Pattaya","พัทยา"],["華欣","Hua Hin","หัวหิน"],["清邁","Chiang Mai","เชียงใหม่"],["北碧","Kanchanaburi","กาญจนบุรี"]
);
const outsidePlaces=[["大府城獅子園","大城府獅子園","大城獅子園","大城獅子王動物園","大城府獅子動物園","Sriayuthaya Lion Park","Sri Ayutthaya Lion Park"]];
const knownOutside=q=>outsidePlaces.some(a=>a.some(x=>norm(x)===norm(q)));
const thailand=p=>p&&p.lat>=5.5&&p.lat<=20.6&&p.lon>=97.3&&p.lon<=105.7;
const knownPlace=q=>knownOutside(q)?{name:"Sriayuthaya Lion Park",zh:"大城府獅子園",en:"Sriayuthaya Lion Park",local:"ศรีอยุธยา ไลอ้อน ปาร์ค",lat:14.49435,lon:100.71609,context:"大城府 · 91 Nong Khanak, Tha Ruea",source:"https://www.openstreetmap.org/way/1214949978"}:null;
const outsideMessage="此地點不在泰國範圍，請確認地點。";
const names=q=>aliases.find(a=>a.some(x=>norm(x)===norm(q)))||[q];
const human=s=>typeof s==="string"?s.replace(/[\u0000-\u001f]/g," ").trim().slice(0,180):"";
const areaLabel=s=>{const a=Array.isArray(s.areas)?s.areas:[];const names=a.map(x=>human(x?.name)).filter(Boolean);return [...new Set(names)].slice(0,3).join(" · ")||human(s.address)};
function placeLabel(s,q){const n=human(s.name||s.place?.name),a=aliases.find(x=>x.some(v=>norm(v)===norm(n))),parts=n.split(";").map(x=>x.trim());return {name:n,zh:a?.[0]||parts.find(x=>/[\u3400-\u9fff]/.test(x))||"",en:a?.[1]||parts.find(x=>/[A-Za-z]/.test(x)&&!/[\u0E00-\u0E7F]/.test(x))||"",local:a?.[2]||parts.find(x=>/[\u0E00-\u0E7F]/.test(x))||"",context:areaLabel(s)}}

const railNames=W.VoyageBTSNetwork?.unique||[];
const mobility=W.VoyageThaiMobility;
let translated={};let translationPromise;
function loadTranslations(){return translationPromise||(translationPromise=fetch(new URL("./assets/thai-stop-zh.json",scriptURL),{credentials:"omit"}).then(r=>r.ok?r.json():{}).then(d=>{translated=d.names||{};return translated}).catch(()=>({})))}
const glossary=[["ตรงข้าม","對面"],["ป้ายรถเมล์","公車站"],["สถานีรถไฟ","火車站"],["สถานีขนส่ง","客運站"],["โรงพยาบาล","醫院"],["มหาวิทยาลัย","大學"],["โรงเรียน","學校"],["สนามบิน","機場"],["ตลาด","市場"],["วัด","寺廟"],["แยก","路口"],["สะพาน","橋"],["ซอย","巷"],["ถนน","路"],["หมู่บ้าน","住宅區"],["ศูนย์การค้า","購物中心"],["ห้าง","百貨"],["สวน","公園"],["ท่าเรือ","碼頭"],["หน้าปากซอย","巷口"],["สถานีตำรวจ","警察局"],["ที่ว่าการอำเภอ","區公所"],["อนุสาวรีย์","紀念碑"],["สนามกีฬา","體育場"],["สำนักงาน","辦公處"],["การไฟฟ้า","電力局"],["บริษัท","公司"],["ปากซอย","巷口"],["ใต้ทางด่วน","高架道路下"],["ทางเข้า","入口"],["ขาเข้า","進城方向"],["ขาออก","出城方向"]];
function zhGuide(name,thai,en){const key=String(en||thai||name).trim();if(translated[key])return{zh:translated[key],zhType:"機器翻譯參考"};const tokens=glossary.filter(([t])=>String(thai||name).includes(t)).map(x=>x[1]);if(tokens.length)return{zh:[...new Set(tokens)].join("／")+(en?" · "+en:""),zhType:"中文類型參考"};return{zh:"",zhType:""}}

function labels(s){
 const [name,lat,lon,zh,en,th]=s;
 const parts=String(name||"").split(";").map(x=>x.trim()).filter(Boolean),thai=parts.find(x=>/[\u0E00-\u0E7F]/.test(x)),eng=parts.find(x=>/[A-Za-z]/.test(x)&&!/[\u0E00-\u0E7F]/.test(x));
 const ns=[name,th,en,thai,eng].filter(Boolean).map(norm);
 const a=aliases.find(x=>x.some(v=>ns.includes(norm(v))));
 const r=railNames.find(x=>[x.en,x.th,x.zh].some(v=>ns.includes(norm(v))));
 const known=zh||a?.[0]||r?.zh||"",english=en||eng||a?.[1]||r?.en||"",local=th||thai||a?.[2]||r?.th||"",guide=known?{zh:known,zhType:"名稱對照"}:zhGuide(name,local,english);
 return {name,lat,lon,...guide,en:english,local};
}
function display(p){return [...new Set([p.zh?(p.zhType&&p.zhType!=="名稱對照"?p.zh+"（"+p.zhType+"）":p.zh):"",p.en,p.local,...String(p.name||"").split(";").map(x=>x.trim())].filter(Boolean))].join(" · ")+(!p.zh?"（中文名稱尚缺）":"")+(!p.local?"（泰文未收錄）":"")}
function nearby(data,p,radius=800){return data.stops.map((s,i)=>({i,m:hav(p,{lat:s[1],lon:s[2]})})).filter(s=>s.m<=radius).sort((a,b)=>a.m-b.m)}
const urbanOperator=p=>/Bangkok Mass Transit Authority|Thai Smile Bus|Bangkok Metropolitan Administration|Krungthep Thanakom|Property Management of Chulalongkorn University|องค์การขนส่งมวลชนกรุงเทพ|ไทย สมายล์ บัส|กรุงเทพมหานคร/i.test(p[2]||"");
function routeStatic(data,a,b,radius=800,{regional=false}={}){
 const ps=regional?data.patterns:data.patterns.filter(urbanOperator),used=new Set();for(const p of ps)for(const v of p[3])used.add(v[0]);
 const start=new Map(nearby(data,a,radius).filter(x=>used.has(x.i)).map(x=>[x.i,x.m])),end=new Map(nearby(data,b,radius).filter(x=>used.has(x.i)).map(x=>[x.i,x.m]));
 const meta={routes:[],nearStart:start.size,nearEnd:end.size,urbanPatterns:ps.length,urbanStops:used.size};
 if(!start.size||!end.size)return meta;
 const from=[],to=[],direct=[];
 const leg=(p,i,j)=>({mode:"BUS",line:p[0],operator:p[2],headsign:p[1]||data.stops[p[3].at(-1)[0]][0],directionVerified:true,headsignIsTerminal:!p[1],stations:p[3].slice(i,j+1).map(v=>labels(data.stops[v[0]])),sequenceComplete:true,stationCount:j-i,duration:0});
 const cost=(dist,i,j)=>dist+70*(j-i);
 const make=(parts,walkA,walkB,score)=>({kind:"otp-th-static",country:"TH",origin:a,destination:b,legs:parts.map(([p,i,j])=>leg(p,i,j)),transfers:parts.length-1,minutes:null,walkA,walkB,source:data.source,label:regional?"OTP 官方跨城公車靜態站序（非當日班表）":"OTP 官方靜態站序（非當日班表）",requestedAt:data.generated,validThrough:data.validThrough,score});
 const bestPush=(arr,x)=>{arr.push(x);arr.sort((a,b)=>a.score-b.score);if(arr.length>4)arr.length=4};
 for(const p of ps){const seq=p[3],starts=[],ends=[];for(let i=0;i<seq.length;i++){const [s,pick,drop]=seq[i];if(pick&&start.has(s))starts.push(i);if(drop&&end.has(s))ends.push(i)}
  if(starts.length)from.push([p,starts]);if(ends.length)to.push([p,ends]);
  for(const i of starts)for(const j of ends)if(j>i&&seq[i][0]!==seq[j][0]){const wa=start.get(seq[i][0]),wb=end.get(seq[j][0]);bestPush(direct,{parts:[[p,i,j]],wa,wb,score:cost(wa+wb,i,j)})}
 }
 let candidates=direct;
 if(!direct.length){
  const outgoing=new Map(),incoming=new Map(),service=p=>p[2]+"|"+p[0];
  const keep=(map,stop,x)=>{let by=map.get(stop);if(!by)map.set(stop,by=new Map());const key=service(x.p),old=by.get(key);if(!old||x.score<old.score)by.set(key,x)};
  for(const [p,indices] of from)for(const i of indices){const wa=start.get(p[3][i][0]);for(let j=i+1;j<p[3].length;j++){const [s,,drop]=p[3][j];if(drop)keep(outgoing,s,{p,i,j,wa,score:cost(wa,i,j)})}}
  for(const [p,indices] of to)for(const j of indices){const wb=end.get(p[3][j][0]);for(let i=0;i<j;i++){const [s,pick]=p[3][i];if(pick)keep(incoming,s,{p,i,j,wb,score:cost(wb,i,j)})}}
  for(const [stop,left] of outgoing){const right=incoming.get(stop);if(!right)continue;
   const la=[...left.values()].sort((a,b)=>a.score-b.score).slice(0,4),ra=[...right.values()].sort((a,b)=>a.score-b.score).slice(0,4);
   for(const x of la)for(const y of ra){if(service(x.p)===service(y.p))continue;bestPush(candidates,{parts:[[x.p,x.i,x.j],[y.p,y.i,y.j]],wa:x.wa,wb:y.wb,score:x.score+y.score+550})}
  }
 }
 const seen=new Set();meta.routes=candidates.map(x=>make(x.parts,x.wa,x.wb,x.score)).filter(r=>{const k=r.legs.map(l=>[l.operator,l.line,l.headsign,l.stations[0].name,l.stations.at(-1).name].join("|")).join(";");if(seen.has(k))return false;seen.add(k);return true});
 return meta;
}
async function request(url,fetcher=fetch){const c=new AbortController(),timer=setTimeout(()=>c.abort(),18000);try{const res=await fetcher(url,{signal:c.signal,credentials:"omit",headers:{Accept:"application/json"}});if(!res.ok)throw Error("資料來源 HTTP "+res.status);return await res.json()}finally{clearTimeout(timer)}}
let networkPromise;
function network(){return networkPromise||(networkPromise=request(new URL("./assets/bangkok-bus-network.json",scriptURL).href).then(d=>{if(d.version!==1||!Array.isArray(d.stops)||!Array.isArray(d.patterns))throw Error("公車路網格式不符");return d}).catch(e=>{networkPromise=null;throw e}))}
function fromText(v){const m=String(v).trim().match(/^(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)$/);return m?point(m[1],m[2]):null}
async function geocode(q,fetcher=fetch){
 const group=names(q),term=group[1]||q;const p=new URLSearchParams({text:term,place:"13.7563,100.5018",numResults:"12",language:"th"});
 let items=[];try{const raw=await request(base+"/api/v1/geocode?"+p,fetcher);items=Array.isArray(raw)?raw:raw?.results||[]}catch{}
 if(!items.some(s=>thailand(D.safeCoords(s))&&D.matchesCountry(s,"TH"))){
  // Explicit user-triggered lookup only; no autocomplete, no background requests.
  const p=new URLSearchParams({q:term+", Thailand",format:"jsonv2",countrycodes:"th",limit:"8","accept-language":"th,en,zh-TW"});
  const raw=await request("https://nominatim.openstreetmap.org/search?"+p,fetcher);
  items=(Array.isArray(raw)?raw:[]).map(x=>({name:x.name||x.display_name,lat:x.lat,lon:x.lon,type:x.type,countryCode:"TH",address:x.display_name}));
 }
 const out=[],seen=new Set();
 for(const s of items){const c=D.safeCoords(s),n=s.name||s.place?.name;if(!thailand(c)||!n||!D.matchesCountry(s,"TH"))continue;const id=String(s.id||s.place?.id||"");const k=norm(n)+"|"+c.lat.toFixed(5)+"|"+c.lon.toFixed(5);if(seen.has(k))continue;seen.add(k);out.push({...c,...placeLabel(s,q),kind:s.type||"",id})}
 return out;
}
async function live(a,b,t,time,fetcher=fetch,{mixed=false}={}){const q=new URLSearchParams({fromPlace:a.lat+","+a.lon,toPlace:b.lat+","+b.lon,transitModes:"BUS",preTransitModes:"WALK",postTransitModes:"WALK",maxPreTransitTime:"900",maxPostTransitTime:"900",numItineraries:"6",detailedLegs:"true",language:"th"});if(mixed)q.delete("transitModes");if(time)q.set("time",time);
 const raw=await request(base+"/api/v6/plan?"+q,fetcher);
 const rs=D.normalizePlan(raw,{origin:a,destination:b,country:"TH"}).filter(r=>{const ls=r.legs.filter(l=>l.mode!=="WALK");return ls.length&&ls.every(l=>(mixed?["BUS","RAIL","SUBWAY","SUBURBAN","TRAM","LIGHT_RAIL","MONORAIL","FERRY"].includes(l.mode):l.mode==="BUS")&&l.sequenceComplete&&l.directionVerified&&l.line!=="公車號未提供")});
 for(const r of rs){const bs=r.legs.filter(l=>l.mode!=="WALK"),f=bs[0].stations[0],l=bs.at(-1).stations.at(-1);r.walkA=hav(a,f);r.walkB=hav(b,l);r.label=mixed?"Transitous 綜合交通路線":"Transitous 指定公車及步行路線";r.legs=bs;r.legs.forEach(l=>l.stations=l.stations.map(s=>({...s,...labels([s.name,s.lat,s.lon,s.zh,s.en,s.local])})))}
 return rs.filter(r=>Number.isFinite(r.walkA)&&Number.isFinite(r.walkB)&&r.walkA<=1500&&r.walkB<=1500).slice(0,4);
}
W.VoyageBangkokBus={nearby,routeStatic,geocode,live,network,metro,thailand,knownOutside,knownPlace,placeLabel};
if(!U||!D||!R)return;
const section=$("transportSection"),result=$("v2RouteResults"),fields=[$("transitFrom"),$("transitTo")],state=[null,null],boxes=[],selects=[];if(!section||!result||fields.some(x=>!x))return;
const E=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n};
const btn=(text,fn)=>{const n=E("button",text,{type:"button",class:"secondary"});n.onclick=fn;return n};
const mixedMode=()=>W.VoyageTransitUIV5?.mode==="mixed";
const active=()=>R.countryCode(trip())==="TH"&&["bus","mixed"].includes(W.VoyageTransitUIV5?.mode);
let generation=0,lastKey="",lastMode="";const originalPlaceholders=fields.map(f=>f.placeholder);
function cancel(){generation++;const b=section.querySelector("[data-th-integrated]");if(b)b.disabled=false}
function set(i,p){if(!thailand(p)){boxes[i].textContent=outsideMessage;return}state[i]={...p,tripId:trip().id};fields[i].value=p.zh||p.name||p.lat.toFixed(5)+","+p.lon.toFixed(5);state[i].text=fields[i].value;boxes[i].replaceChildren(E("p","已選擇："+display({...p,name:p.name||"座標"})+" · "+p.lat.toFixed(5)+", "+p.lon.toFixed(5),{class:"v1-sub"}));cancel()}
function saved(){const t=trip();return [...(t.ideaPlaces||[]).map(x=>({...x,group:"收藏"})),...(t.days||[]).flatMap((d,i)=>d.filter(x=>x.type!=="transport").map(x=>({...x,group:"第 "+(i+1)+" 天"})))].filter(x=>x.name)}
function savedPoint(x){if(x.needsLocation||x.locationVerified===false)return null;const p=point(x.lat??x.latitude,x.lon??x.lng??x.longitude);if(p)return p;try{const u=new URL(x.mapUrl||x.url),q=u.searchParams.get("query")||u.searchParams.get("q")||"";if(/(^|\.)google\.[a-z.]+$/.test(u.hostname)&&fromText(q))return fromText(q)}catch{}return null}
async function choose(i){const q=fields[i].value.trim();if(!q){boxes[i].textContent="請輸入地點或站名";return "empty"}const poi=knownPlace(q);if(poi){set(i,poi);return "selected"}const p=fromText(q);if(p){if(!thailand(p)){boxes[i].textContent=outsideMessage;return "outside"}set(i,{...p,name:q});return "selected"}
 boxes[i].textContent="正在搜尋地點，請選擇實際位置…";const current=trip().id,requestText=q;
 try{let items=[];try{await loadTranslations();const d=await (mobility?.network().catch(()=>network())||network()),query=names(q).map(norm);items=d.stops.map(labels).filter(p=>thailand(p)&&[p.name,p.zh,p.en,p.local].some(n=>norm(n)&&query.includes(norm(n)))).slice(0,12)}catch{}if(!items.length)items=await geocode(q);if(!active()||trip().id!==current||fields[i].value.trim()!==requestText)return null;boxes[i].replaceChildren();if(!items.length){boxes[i].textContent="在泰國找不到此地點。請改用英文、泰文、完整地址、已定位的收藏或經緯度。";return "missing"}items=items.filter(thailand);const exact=items.filter(p=>[p.name,p.zh,p.en,p.local].some(n=>n&&names(q).some(x=>norm(x)===norm(n))));if(exact.length===1&&items.length===1){set(i,exact[0]);return "selected"}
 for(const p of items){const b=btn("",()=>set(i,p));b.className="voyage-bus-candidate";b.append(E("strong",p.zh||p.name||p.en||p.local),E("small",[p.en,p.local].filter(Boolean).join(" · ")||"原始地點名稱："+p.name));if(p.context)b.append(E("small",p.context));b.append(E("small","點選此地點"));boxes[i].append(b)}boxes[i].append(E("a","地點資料：OpenStreetMap／Transitous、OTP",{href:"https://www.openstreetmap.org/copyright",target:"_blank",rel:"noopener noreferrer",class:"voyage-bus-attribution"}));return "choose"
 }catch(e){if(active()&&trip().id===current&&fields[i].value.trim()===requestText)boxes[i].textContent="地點資料暫不可用："+e.message+"；可改用已定位收藏或座標。";return "error"}}
const style=E("style",null);style.textContent="#transportSection .voyage-bus-tools{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}#transportSection .voyage-bus-tools[hidden],#transportSection .voyage-bus-candidates[hidden]{display:none!important}#transportSection .voyage-bus-tools button,#transportSection .voyage-bus-tools select{font-size:12px;max-width:100%;min-width:0}#transportSection .voyage-bus-candidates{max-height:220px;overflow:auto;display:grid;gap:5px}#transportSection .voyage-bus-candidate{padding:9px;border:1px solid var(--line);border-radius:10px;background:var(--card);text-align:left;overflow-wrap:anywhere}#transportSection .voyage-bus-route{padding:12px;border:1px solid var(--line);border-radius:14px;margin:10px 0;overflow-wrap:anywhere}#transportSection .voyage-bus-route p{margin:5px 0}#transportSection .voyage-bus-route a{color:var(--blue);font-weight:700}";style.textContent+=`#transportSection.th-integrated .transport-panel,#transportSection.th-integrated .transport-panel label,#transportSection.th-integrated #v2RouteResults,#transportSection.th-integrated .voyage-bus-tools,#transportSection.th-integrated .voyage-bus-candidates{box-sizing:border-box;min-width:0;max-width:100%}#transportSection .voyage-bus-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:6px}#transportSection .voyage-bus-tools select{grid-column:1/-1;width:100%;font-size:16px;min-width:0}#transportSection .voyage-bus-tools button{width:100%;min-width:0;white-space:normal}#transportSection .voyage-bus-candidates{grid-template-columns:minmax(0,1fr);overflow-x:hidden;width:100%;}#transportSection .voyage-bus-candidate{display:block;width:100%;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;word-break:break-word;color:var(--ink);font-size:14px;line-height:1.5}#transportSection .voyage-bus-candidate strong,#transportSection .voyage-bus-candidate small{display:block;white-space:normal;overflow-wrap:anywhere}#transportSection .voyage-bus-candidate small,#transportSection .voyage-bus-attribution{font-size:11px;color:var(--muted);line-height:1.4}#transportSection .voyage-bus-attribution,#transportSection .voyage-bus-candidates p,#transportSection #thBusHint{white-space:normal;overflow-wrap:anywhere;min-width:0;max-width:100%;box-sizing:border-box}`;document.head.append(style);
for(let i=0;i<2;i++){const f=fields[i],tools=E("div",null,{class:"voyage-bus-tools"}),box=E("div",null,{class:"voyage-bus-candidates","aria-live":"polite"});boxes.push(box);const select=E("select",null,{"aria-label":i?"從收藏／行程選目的地":"從收藏／行程選出發地"});selects.push(select);tools.append(btn("搜尋地點",()=>choose(i)),select);
 select.onchange=()=>{const x=saved()[+select.value];if(select.value===""||!x)return;const p=savedPoint(x);if(p&&thailand(p))set(i,{...p,name:x.name,zh:x.name});else{f.value=x.name;state[i]=null;choose(i)}select.value=""};
 if(i===0)tools.append(btn("📍 使用我的位置",()=>{if(!navigator.geolocation){box.textContent="此裝置不支援定位";return}const id=trip().id;box.textContent="等待手機定位授權…";navigator.geolocation.getCurrentPosition(pos=>{if(!active()||trip().id!==id)return;const p=point(pos.coords.latitude,pos.coords.longitude);if(pos.coords.accuracy>300){box.textContent="定位精度不足，請到戶外重試或輸入地點";return}set(i,{...p,name:"我的位置",zh:"我的位置"})},()=>{box.textContent="無法取得定位，請允許 Safari 網站定位或手動輸入地點"},{enableHighAccuracy:true,timeout:12000,maximumAge:30000})}));
 f.after(tools,box);f.addEventListener("input",()=>{state[i]=null;box.replaceChildren();if(active())cancel()});f.addEventListener("keydown",e=>{if(active()&&e.key==="Enter"){e.preventDefault();choose(i)}});tools.hidden=box.hidden=true;
}
function show(text){result.replaceChildren(E("p",text,{class:"v2-route-status"}))}
function mapLink(s,caption){return E("a",caption,{href:"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(s.lat+","+s.lon),target:"_blank",rel:"noopener noreferrer"})}
function present(r,meta,{alternative=false,busMeta=null}={}){
 const title=E("h3",r.legs.some(l=>l.mode!=="BUS")?"🚆 綜合交通搭乘資訊":"🚌 公車搭乘資訊");
 result.replaceChildren();
 if(alternative){const notice=E("section",null,{class:"voyage-bus-route","data-voyage-auto-alternative":"true",role:"status"});notice.append(E("strong","純公車查無完整路線"),E("p",r.lastMile?"已自動查到公車／鐵路等替代交通的部分路線，最後一段需另外安排。":"已自動查到其他大眾運輸搭乘方式，可參考下方綜合轉乘。"),E("p",busMeta?"公車資料搜尋範圍："+busMeta.radius+" 公尺；目的地附近 "+busMeta.nearEnd+" 個已收錄站點。這不代表當地沒有公車。":"純公車來源未能提供完整站序；不代表當地沒有公車。",{class:"v1-sub"}));result.append(notice)}
 result.append(title);
 const total=r.legs.reduce((n,l)=>n+l.stationCount,0);result.append(E("p","共搭乘 "+total+" 站 · "+(r.transfers?"轉乘 "+r.transfers+" 次":"不需轉乘")));
 result.append(E("p",r.kind==="otp-th-static"?"OTP 官方靜態停靠順序；非班表或即時資料。資料有效期："+(r.validThrough||"來源未提供")+"。未來旅行日期須重新核對營運。":"Transitous 公開交通路線，依查詢日期取得，非即時到站倒數。",{class:"v1-sub"}));
 if(meta)result.append(E("p","出發地附近 "+meta.nearStart+" 個站點、"+(r.lastMile?"接駁火車站":"目的地")+"附近 "+meta.nearEnd+" 個站點（"+(meta.radius||800)+" 公尺直線範圍）",{class:"v1-sub"}));if(r.lastMile)result.append(E("p","此為部分可核實的大眾運輸站序，不是完整抵達景點的路線。最後一段需另行確認。",{class:"v2-route-status"}));
 result.append(E("p","出發地至上車站約 "+Math.round(r.walkA)+" 公尺（直線距離，不是步行路程）；請依實際人行道、過街位置與站牌方向。",{class:"v1-sub"}));
 for(const [i,l] of r.legs.entries()){const card=E("section",null,{class:"voyage-bus-route"}),a=l.stations[0],b=l.stations.at(-1);
  if(i){const prev=r.legs[i-1].stations.at(-1),m=Math.round(hav(prev,a));result.append(E("p","↳ 由 "+display(prev)+" 下車，"+(m>10?"兩站直線相距約 "+m+" 公尺，請核對人行道及過街路線，再到 ":"至 ")+display(a)+" 換乘 "+l.line));}
  card.append(E("strong",(l.mode==="BUS"?"🚌 公車 ":l.mode==="FERRY"?"⛴ 渡船 ":"🚆 鐵路 ")+l.line+(l.operator?" · "+l.operator:"")),E("p","上車："+display(a)),mapLink(a,"📍 上車站地圖"),E("p",(l.headsignIsTerminal?"路線終點（非車頭標示）：":"搭乘方向：往 " )+display(labels([l.headsign,null,null,"","",""]))),E("p","搭乘 "+l.stationCount+" 站"),E("p","下車："+display(b)),mapLink(b,"📍 下車站地圖"));
  const details=E("details"),ol=E("ol");details.append(E("summary","展開全部 "+l.stations.length+" 個站點（含上下車）"));for(const s of l.stations)ol.append(E("li",display(s)));details.append(ol);card.append(details);result.append(card)}
 result.append(E("p",r.lastMile?"最後一段：火車站至目的地約 "+Math.round(r.lastMile.m)+" 公尺（直線），建議自行安排計程車；未確認叫車服務、道路及車資。":"下車站至目的地約 "+Math.round(r.walkB)+" 公尺（直線距離）",{class:"v1-sub"}),E("a","資料來源與授權",{href:r.source,target:"_blank",rel:"noopener noreferrer"}));
 const save=btn("將這條路線加入行程",()=>W.VoyageRouteV2?.saveRoute?.(r));save.className="primary";if(!r.lastMile)result.append(save);
 $("transitLine").value=r.legs.map(l=>(l.mode==="BUS"?"公車 ":"鐵路／渡船 ")+l.line+" 往 "+l.headsign+" · "+l.stationCount+" 站").join("；");
}
function convertRoute(d,m,a,b){const w=m.routes[0];if(!w)return null;return {kind:"otp-th-static",country:"TH",origin:a,destination:b,legs:w.parts.map(({p,i,j,transferM})=>({mode:p[4]||"BUS",line:p[0],operator:p[2],headsign:p[1]||d.stops[p[3].at(-1)[0]][0],directionVerified:true,headsignIsTerminal:!p[1],stations:p[3].slice(i,j+1).map(v=>labels(d.stops[v[0]])),sequenceComplete:true,stationCount:j-i,duration:0,transferM})),transfers:w.parts.length-1,minutes:null,walkA:w.walkA,walkB:w.walkB,source:d.source,label:"OTP 官方靜態站序（非當日班表）",requestedAt:d.generated,validThrough:d.validThrough,lastMile:m.lastMile||null}}
async function search(){
 let token=++generation;const b=section.querySelector("[data-th-integrated]");if(b)b.disabled=true;const t=trip();
 try{const issues=[];for(let i=0;i<2;i++){if(!state[i]||state[i].tripId!==t.id||state[i].text!==fields[i].value){const previous=fields[i].value;const status=await choose(i);if(!active()||trip().id!==t.id)return;if(status==="selected"){token=generation;continue}if(previous!==fields[i].value||token!==generation)return;issues.push((i===0?"出發地":"目的地")+"："+(status==="choose"?"請點選候選地點":status==="empty"?"請輸入地點":status==="outside"?"不在泰國範圍":"找不到已確認的位置"));}}if(issues.length){show(issues.join("；")+"。選好後再按查詢。");return}
 const a=state[0],z=state[1];if(hav(a,z)<100){show("兩地距離太近，請確認地點");return}
 const now=generation;token=now;show(mixedMode()?"正在搜尋公車、鐵路及渡船的綜合搭乘路線…":"正在搜尋附近公車站及正確停靠方向…");let d,national=false;try{d=await mobility.network();national=true}catch{try{d=await network()}catch{}}await loadTranslations();
 if(!active()||now!==generation||trip().id!==t.id)return;
 const regional=!metro(a)||!metro(z),mixed=mixedMode();let meta=null;if(d){if(mobility){meta=mobility.staged(d,a,z,mixed&&national?"mixed":regional?"regional":"urban");if(meta.routes.length){present(convertRoute(d,meta,a,z),meta);return}}else{meta=routeStatic(d,a,z,800,{regional});if(meta.routes.length){present(meta.routes[0],meta);return}}}
 const date=$("transitPlanDate")?.value,clock=$("transitTime")?.value;const time=date&&clock?date+"T"+clock+":00+07:00":undefined;
 let rs=[],failure="";try{rs=await live(a,z,t,time,fetch,{mixed})}catch(e){failure=e.message}if(!active()||now!==generation||trip().id!==t.id)return;if(!rs.length){
 if(!mixed){
  show("純公車未查到完整路線，正在自動查詢綜合轉乘…");
  let combined=null,partial=null;
  if(national&&mobility){combined=mobility.staged(d,a,z,"mixed");if(combined.routes.length){present(convertRoute(d,combined,a,z),combined,{alternative:true,busMeta:meta});return}}
  let other=[];try{other=await live(a,z,t,time,fetch,{mixed:true})}catch{}
  if(!active()||now!==generation||trip().id!==t.id)return;
  if(other.length){present(other[0],null,{alternative:true,busMeta:meta});return}
  if(national&&mobility){partial=mobility.lastMile(d,a,z);if(partial){present(convertRoute(d,partial,a,z),partial,{alternative:true,busMeta:meta});return}}
 }else if(national&&mobility){const partial=mobility.lastMile(d,a,z);if(partial){present(convertRoute(d,partial,a,z),partial);return}}
 show("已確認出發地及目的地："+display(a)+" → "+display(z)+"。"+(meta?"已查官方路網："+(meta.radius||800)+" 公尺內出發站 "+meta.nearStart+"、目的站 "+meta.nearEnd+"，沒有可核實的完整搭乘路線。":"靜態路網暫不可用。")+(failure?" 外部路線服務未完成查詢。":" 外部路線服務也沒有可核實的公車站序。"));result.append(E("p",regional?"這是跨城行程，可能需要城際火車／客運再轉計程車；本次沒有查到完整可驗證的搭法。":"可改選附近上車站或調整交通模式。",{class:"v1-sub"}),mapLink(a,"出發地地圖"),E("span"," · "),mapLink(z,"目的地地圖"));if(!mixed)result.append(E("p","也已自動查詢綜合轉乘，仍未取得可核實的完整或部分搭乘路線；不代表當地沒有其他交通。",{class:"v1-sub"}));return}present(rs[0],null)
 }catch(e){if(active()&&trip().id===t.id&&token===generation)show("公車查詢未完成："+e.message+"。請稍後重試或改用已確認的站點。")}finally{if(b)b.disabled=false}
}
function refresh(){const is=active(),mode=W.VoyageTransitUIV5?.mode||"",k=trip().id+"|"+trip().city;if(k!==lastKey||mode!==lastMode){cancel();if(k!==lastKey){state.fill(null);boxes.forEach(x=>x.replaceChildren())}lastKey=k;lastMode=mode}
 fields.forEach((f,i)=>{const tools=f.nextElementSibling;tools.hidden=boxes[i].hidden=!is;if(!is&&R.countryCode(trip())==="TH")f.placeholder=originalPlaceholders[i];if(is){f.placeholder=i?"例如 恰圖恰市集／地址":"例如 飯店／目前位置";const sel=selects[i];sel.replaceChildren(E("option","從收藏／行程選擇",{value:""}));saved().forEach((x,j)=>sel.append(E("option",x.group+" · "+x.name,{value:j})))}})}
 section.addEventListener("click",e=>{if(e.target.closest(".v5-mode-switch button"))requestAnimationFrame(refresh);if(active()&&e.target.closest("[data-th-integrated]")){const net=W.VoyageBTSNetwork,code=v=>String(v).split(" · ")[0];if(mixedMode()&&net?.resolve(code(fields[0].value))?.length===1&&net?.resolve(code(fields[1].value))?.length===1)return;e.preventDefault();e.stopImmediatePropagation();search()}},true);
 document.addEventListener("voyage-trip-changed",refresh);refresh();
})();
