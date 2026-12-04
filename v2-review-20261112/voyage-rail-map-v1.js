/* VOYAGE Bangkok rail map. Schematic geometry only; route/order/transfer data
   are from VoyageBTSNetwork. No external map calls, data writes or route guessing. */
(()=>{'use strict';
const W=window,D=document,U=W.VoyageUI,N=W.VoyageBTSNetwork,section=D.getElementById('transportSection');
if(!U||!N||!section)return;
const labels={suk:'BTS 淺綠',sil:'BTS 深綠',gold:'金線',blue:'MRT 藍',purple:'MRT 紫',yellow:'MRT 黃',pink:'MRT 粉紅',pinkbranch:'粉紅支線',rednorth:'SRT 深紅',redwest:'SRT 淺紅',arl:'ARL'};
const anchors={
 suk:[['N24',950,100],['CEN',950,990],['E23',2070,990]],
 sil:[['W1',790,990],['CEN',950,990],['S1',950,1060],['S6',950,1350],['S12',380,1350]],
 gold:[['G1',820,1300],['G2',820,1205],['G3',740,1205]],
 blue:[['BL01',380,1190],['BL05',270,850],['BL10',520,680],['BL11',600,680],['BL13',735,720],['BL14',820,720],['BL15',1140,720],['BL20',1140,910],['BL22',1140,1040],['BL26',930,1190],['BL28',730,1190],['BL32',460,1190],['BL01',380,1190],['BL38',95,1190]],
 purple:[['PP01',95,440],['PP11',520,440],['PP16',520,630]],
 yellow:[['YL01',1200,700],['YL11',1670,840],['YL23',1670,1090]],
 pink:[['PK01',520,395],['PK10',720,395],['PK14',850,395],['PK16',990,395],['PK30',2000,395]],
 pinkbranch:[['PK10',720,395],['MT01',720,280],['MT02',640,280]],
 rednorth:[['RN01',600,620],['RN06',810,345],['RN10',810,90]],
 redwest:[['RW01',570,600],['RW02',470,570],['RW06',110,610]],
 arl:[['A1',2070,850],['A4',1690,850],['A6',1190,850],['A8',990,880]]
};
const layout={};for(const [key,line] of Object.entries(N.lines)){
 const path=anchors[key];let prev=-1,stops=line.stations;
 const indexed=path.map(([id,x,y])=>{const i=stops.findIndex((s,i)=>i>prev&&s.id===id);if(i<0)throw Error('Rail geometry anchor '+key+' '+id);prev=i;return [i,x,y]});
 layout[key]=stops.map((s,i)=>{let j=indexed.findIndex(a=>a[0]>=i);if(j<1)j=1;const a=indexed[j-1],b=indexed[j],t=(i-a[0])/(b[0]-a[0]);return {...s,line:key,x:a[1]+(b[1]-a[1])*t,y:a[2]+(b[2]-a[2])*t,vertical:Math.abs(b[2]-a[2])>Math.abs(b[1]-a[1])}});
}
const make=(tag,text,cls)=>{const el=D.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
const btn=(text,fn,cls)=>{const b=make('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
const svg=(tag,attrs)=>{const el=D.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el};
const details=make('details',null,'vrm-details');details.id='voyageRailMap';
const summary=make('summary','🚇 曼谷鐵道路線圖');details.append(summary);
const content=make('div',null,'vrm-content'),filters=make('div',null,'vrm-filters'),frame=make('div',null,'vrm-frame'),controls=make('div',null,'vrm-controls'),info=make('div',null,'vrm-info');
const map=svg('svg',{viewBox:'0 0 2160 1450',role:'group','aria-label':'曼谷鐵道示意路線圖',preserveAspectRatio:'xMidYMid meet'}),world=svg('g',{});map.append(world);frame.append(map,controls);content.append(filters,frame,info);details.append(content);section.append(details);
let filter='all',picked=null,base=[0,0,2160,1450],view=[...base],full=false,oldOverflow='',lastTrip='',moved=false;
const style=make('style');style.textContent=`
#voyageRailMap{margin:12px 0 0;padding:12px;border:1px solid var(--line,#e5ded7);border-radius:15px;background:var(--card,#fff)}
#voyageRailMap[hidden]{display:none!important}
#voyageRailMap summary{font-weight:750;cursor:pointer}
#voyageRailMap .vrm-content{margin-top:10px;min-width:0}
#voyageRailMap .vrm-filters{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:9px}
#voyageRailMap button{font:inherit;cursor:pointer}
#voyageRailMap .vrm-filter{padding:5px 9px;border:1px solid var(--line);border-radius:20px;background:var(--card);color:var(--ink);font-size:12px;font-weight:700;white-space:nowrap}
#voyageRailMap .vrm-filter[aria-pressed=true]{background:#405fc7;color:white;border-color:#405fc7}
#voyageRailMap .vrm-frame{position:relative;background:#f7faf9;border:1px solid #dce5e3;border-radius:12px;overflow:hidden;touch-action:none;overscroll-behavior:contain}
#voyageRailMap svg{display:block;width:100%;height:clamp(260px,58vw,550px);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#voyageRailMap svg *{touch-action:none}
#voyageRailMap .vrm-controls{position:absolute;right:7px;top:7px;display:grid;gap:5px}
#voyageRailMap .vrm-controls button{width:35px;height:35px;padding:0;border:1px solid #dce3e6;border-radius:8px;background:white;color:#34415b;font-size:20px}
#voyageRailMap .vrm-info{background:var(--soft,#f0f3fc);padding:10px;border-radius:11px;margin-top:10px;min-width:0}
#voyageRailMap .vrm-info:empty{display:none}
#voyageRailMap .vrm-actions{display:flex;gap:8px;margin-top:8px}
#voyageRailMap .vrm-actions button{flex:1;padding:9px 5px;background:white;color:#3655aa;border:1px solid #b8c6e7;border-radius:9px;font-size:13px;font-weight:700}
#voyageRailMap.vrm-full{position:fixed;inset:0;z-index:2147482000;margin:0;border:0;border-radius:0;padding:calc(env(safe-area-inset-top,0px) + 12px) 12px calc(env(safe-area-inset-bottom,0px) + 12px);overflow:auto;background:var(--card,#fff)}
#voyageRailMap.vrm-full svg{height:calc(100dvh - 245px);min-height:240px}
`;D.head.append(style);
function apply(){map.setAttribute('viewBox',view.join(' '))}
function reset(){view=[...base];apply()}
function bounds(points){const xs=points.map(p=>p.x),ys=points.map(p=>p.y),x=Math.min(...xs)-105,y=Math.min(...ys)-85;return [x,y,Math.max(300,Math.max(...xs)-x+105),Math.max(240,Math.max(...ys)-y+85)]}
function updateInfo(s){info.replaceChildren();if(!s)return;
 const title=make('strong',s.id+' · '+s.zh+' · '+s.en),sub=make('div',s.th),lines=Object.entries(N.lines).filter(([k,l])=>l.stations.some(p=>p.id===s.id)).map(([k])=>labels[k]);
 const transfers=N.transferPairs.filter(p=>p.includes(s.id)).map(p=>N.unique.find(n=>n.id===p.find(id=>id!==s.id))).filter(Boolean);
 const line=make('div',lines.join('／')+(transfers.length?' · 轉乘 '+transfers.map(p=>p.id+' '+p.en).join('、'):''));
 sub.style.fontSize=line.style.fontSize='12px';const row=make('div',null,'vrm-actions');
 for(const [text,id] of [['設為出發站','transitFrom'],['設為抵達站','transitTo']])row.append(btn(text,()=>{
  const field=D.getElementById(id);if(!field)return;
  if(W.VoyageTransitUIV5?.mode==='bus')section.querySelector('.v5-mode-switch button')?.click();
  field.value=s.id+' · '+s.zh+' · '+s.en;
  field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
  section.querySelectorAll('.th-bts-suggestions').forEach(n=>n.hidden=true);
  row.querySelectorAll('button').forEach(b=>b.textContent=b.dataset.label||b.textContent);
  const b=[...row.children].find(b=>b.dataset.label===text);if(b)b.textContent='✓ '+text;
 }));
 for(const b of row.children)b.dataset.label=b.textContent;info.append(title,sub,line,row);
}
function render(reframe=true){
 world.replaceChildren();const keys=filter==='all'?Object.keys(layout):[filter],pts=keys.flatMap(k=>layout[k]);
 if(reframe){base=filter==='all'?[0,0,2160,1450]:bounds(pts);reset()}
 const byId=new Map();for(const p of pts)if(!byId.has(p.id))byId.set(p.id,p);
 if(filter==='all')for(const [a,b] of N.transferPairs){const p=byId.get(a),q=byId.get(b);if(p&&q)world.append(svg('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:'#8694a2','stroke-width':4,'stroke-dasharray':'8 7'}))}
 for(const k of keys){const p=layout[k];world.append(svg('polyline',{points:p.map(s=>s.x+','+s.y).join(' '),fill:'none',stroke:N.lines[k].color,'stroke-width':8,'stroke-linecap':'round','stroke-linejoin':'round'}))}
 for(const s of byId.values()){
  const transfer=N.transferPairs.some(p=>p.includes(s.id))||Object.values(N.lines).filter(l=>l.stations.some(p=>p.id===s.id)).length>1;
  const g=svg('g',{'data-station':s.id,tabindex:0,role:'button','aria-label':s.id+' '+s.en+' '+s.zh,style:'cursor:pointer'});
  g.append(svg('circle',{cx:s.x,cy:s.y,r:17,fill:'transparent'}),svg('circle',{cx:s.x,cy:s.y,r:transfer?8:5.5,fill:'white',stroke:picked?.id===s.id?'#df901d':transfer?'#26334e':N.lines[s.line].color,'stroke-width':picked?.id===s.id?5:3}));
  const t=svg('text',{x:s.x+(s.vertical?-13:0),y:s.y+(s.vertical?5:-12),'text-anchor':s.vertical?'end':'middle','font-size':filter==='all'?14:15,fill:'#29334e',stroke:'#f7faf9','stroke-width':3,'paint-order':'stroke','pointer-events':'none'});
  t.textContent=s.en;if(!s.vertical)t.setAttribute('transform','rotate(-45 '+s.x+' '+(s.y-12)+')');
  g.append(t);const choose=()=>{picked=s;render(false);updateInfo(s)};
  g.addEventListener('click',()=>{if(!moved)choose()});g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose()}});world.append(g)
 }
}
for(const [k,label] of [['all','全部'],...Object.entries(labels)]){const b=btn(label,()=>{filter=k;for(const other of filters.children)other.setAttribute('aria-pressed',String(other===b));render()},'vrm-filter');b.dataset.line=k;b.setAttribute('aria-pressed',String(k==='all'));if(k!=='all')b.style.borderBottomColor=N.lines[k].color;filters.append(b)}
function zoom(f,cx=view[0]+view[2]/2,cy=view[1]+view[3]/2){const next=Math.max(base[2]/12,Math.min(base[2]*1.3,view[2]/f)),k=next/view[2];view=[cx+(view[0]-cx)*k,cy+(view[1]-cy)*k,next,view[3]*k];apply()}
const plus=btn('＋',()=>zoom(1.45)),minus=btn('−',()=>zoom(1/1.45)),resetButton=btn('⟳',reset),expand=btn('⛶',()=>toggleFull(!full));
for(const [b,label] of [[plus,'放大'],[minus,'縮小'],[resetButton,'重置'],[expand,'全螢幕']]){b.setAttribute('aria-label',label);controls.append(b)}
function toggleFull(on){if(full===on)return;full=on;if(on){oldOverflow=D.body.style.overflow;D.body.style.overflow='hidden'}else D.body.style.overflow=oldOverflow;details.classList.toggle('vrm-full',on);expand.textContent=on?'×':'⛶';expand.setAttribute('aria-label',on?'關閉全螢幕':'全螢幕');if(on)details.open=true}
D.addEventListener('keydown',e=>{if(e.key==='Escape'&&full)toggleFull(false)});details.addEventListener('toggle',()=>{if(!details.open&&full)toggleFull(false)});
// Mouse/pen use pointer events. Touch uses a non-passive SVG-local gesture
// handler, including Safari. Do not disable scrolling anywhere else.
const pointers=new Map();let touchState=null;
function point(e){const m=map.getScreenCTM();if(!m)return null;const p=map.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(m.inverse())}
function pan(old,next){const a=point(old),b=point(next);if(a&&b){view[0]-=b.x-a.x;view[1]-=b.y-a.y;apply()}}
function midpoint(a,b){return {clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2}}
function distance(a,b){return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
function fingers(e){return Array.from(e.touches).filter(t=>map.contains(t.target)).sort((a,b)=>a.identifier-b.identifier).slice(0,2).map(t=>({identifier:t.identifier,clientX:t.clientX,clientY:t.clientY}))}
function stopNative(e){if(e.cancelable)e.preventDefault()}
map.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'||e.button!==0)return;moved=false;pointers.set(e.pointerId,{clientX:e.clientX,clientY:e.clientY});});
map.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const old=pointers.get(e.pointerId);if(!old)return;const next={clientX:e.clientX,clientY:e.clientY};if(!moved&&distance(old,next)<4)return;moved=true;try{map.setPointerCapture(e.pointerId)}catch{}pointers.set(e.pointerId,next);pan(old,next)});
const end=e=>pointers.delete(e.pointerId);map.addEventListener('pointerup',end);map.addEventListener('pointercancel',end);map.addEventListener('lostpointercapture',end);map.addEventListener('pointerleave',e=>{if(!map.hasPointerCapture(e.pointerId))end(e)});
map.addEventListener('touchstart',e=>{stopNative(e);const points=fingers(e);if(!points.length)return;
 if(!touchState){moved=false;touchState={points,station:e.target.closest?.('[data-station]')||null,start:points[0]};}
 else touchState.points=points;
 if(points.length>1){moved=true;touchState.station=null;}
},{passive:false});
map.addEventListener('touchmove',e=>{stopNative(e);if(!touchState)return;const next=fingers(e),old=touchState.points;if(!next.length)return;
 if(old.length!==next.length||next.some((p,i)=>p.identifier!==old[i].identifier)){touchState.points=next;if(next.length>1){moved=true;touchState.station=null}return}
 if(next.length===2){moved=true;touchState.station=null;const prior=distance(old[0],old[1]),current=distance(next[0],next[1]),from=midpoint(old[0],old[1]),to=midpoint(next[0],next[1]);const anchor=point(from);if(anchor&&prior>0&&current>0){zoom(current/prior,anchor.x,anchor.y);pan(from,to)}}
 else{if(!moved&&distance(touchState.start,next[0])<4)return;moved=true;touchState.station=null;pan(old[0],next[0])}
 touchState.points=next;
},{passive:false});
map.addEventListener('touchend',e=>{stopNative(e);if(!touchState)return;const remaining=fingers(e);if(remaining.length){touchState.points=remaining;return}
 const station=!moved&&touchState.station;touchState=null;if(station?.isConnected)station.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:W}));
},{passive:false});
map.addEventListener('touchcancel',e=>{stopNative(e);touchState=null;moved=true},{passive:false});
for(const type of ['gesturestart','gesturechange','gestureend'])map.addEventListener(type,stopNative,{passive:false});
W.addEventListener('blur',()=>{touchState=null;pointers.clear();moved=true});
map.addEventListener('wheel',e=>{e.preventDefault();const p=point(e);if(p)zoom(e.deltaY<0?1.18:1/1.18,p.x,p.y)},{passive:false});
function refresh(){const trip=U.current(),isThai=W.VoyageRegionV4?.countryCode(trip)==='TH',key=String(trip?.id)+'|'+String(trip?.country);details.hidden=!isThai;if(lastTrip!==key){lastTrip=key;picked=null;updateInfo(null);if(full)toggleFull(false);details.open=false;filter='all';for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.line==='all'));render()}if(D.body.dataset.tab!=='transport'&&full)toggleFull(false)}
D.addEventListener('voyage-trip-changed',refresh);new MutationObserver(refresh).observe(D.body,{attributes:true,attributeFilter:['data-tab']});refresh();
W.VoyageRailMapQA={layout,refresh};
})();
