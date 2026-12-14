/* VOYAGE: current approved Thailand V5 scene, rendered directly. Original final CSS and assets unchanged. Presentation only. */
(()=>{'use strict';
const HOME_ID='v2Home',HOME=document.getElementById(HOME_ID);
if(!HOME||document.getElementById('v4-th-approved-style'))return;
const imgUrl=new URL('./assets/voyage-thai-clean-v5.webp',document.currentScript?.src||document.baseURI).href;
const planeUrl=new URL('./assets/voyage-thai-airplane-v5.webp',document.currentScript?.src||document.baseURI).href;
const style=document.createElement('style');
style.id='v4-th-approved-style';
style.textContent=`
#v2Home .vw-scene[data-country="TH"].v4-th-hero{
  position:relative!important;height:clamp(415px,46vw,620px)!important;
  max-width:none!important;max-height:none!important;width:100%!important;
  margin:0 0 13px!important;overflow:hidden!important;border:2px solid #3a5b91!important;
  border-radius:24px!important;isolation:isolate;background:#d8eafb!important;
  box-shadow:0 8px 26px #37476a1e;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero>.vw-art,
#v2Home .vw-scene[data-country="TH"].v4-th-hero>.vw-precip{display:none!important}
#v2Home .v4-th-hero .v4-stage{position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden;
  background:linear-gradient(145deg,#d0eaff 0%,#eadcf5 42%,#8ec3ee 75%,#73a9e6 100%)}
#v2Home .v4-th-hero .v4-picture{position:absolute;right:0;top:0;width:62%;height:100%;display:block}
#v2Home .v4-th-hero .v4-image{display:block;width:100%;height:100%;object-fit:cover;object-position:center center}
#v2Home .v4-th-hero .v4-fade{position:absolute;left:33%;top:0;width:23%;height:100%;z-index:2;
  background:linear-gradient(90deg,#dce6f8 0%,#dce6f8d5 21%,#dce6f8a3 43%,#dce6f800 100%)}
#v2Home .v4-th-hero .v4-nightshade{position:absolute;inset:0;z-index:3;opacity:0;transition:opacity 1.2s;
  background:linear-gradient(125deg,#172e6277,#14235d9e 65%,#213c7388)}
#v2Home .v4-th-hero[data-night="true"] .v4-nightshade{opacity:1}
#v2Home .v4-th-hero .v4-rain{position:absolute;inset:0;z-index:4;pointer-events:none;overflow:hidden;display:none;container-type:size;isolation:isolate}
#v2Home .v4-th-hero[data-v5-weather="rain"] .v4-rain,
#v2Home .v4-th-hero[data-v5-weather="storm"] .v4-rain{display:block}
#v2Home .v4-th-hero .v5-rain-veil{position:absolute;inset:0;background:linear-gradient(180deg,#405c8428,transparent 65%)}
#v2Home .v4-th-hero .v5-rain-drop{position:absolute;top:-14%;width:var(--th);height:var(--h);border-radius:6px;background:linear-gradient(transparent,#eafaff);animation:voyage-v5-rain-fall var(--t) linear infinite;animation-delay:var(--d);opacity:var(--a)}
#v2Home .v4-th-hero .v5-weather-projection{position:absolute;left:50%;top:43%;width:max(100%,calc(100cqh * 1.7768331562));height:max(100%,calc(100cqw * .5627990431));transform:translate(-50%,-43%)}
#v2Home .v4-th-hero .v5-ripple{position:absolute;width:var(--w);aspect-ratio:3.5;border:1px solid #e2faff;border-radius:50%;animation:voyage-v5-ripple 1.6s ease-out infinite;animation-delay:var(--d)}
#v2Home .v4-th-hero .v5-electrical{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;mix-blend-mode:screen;display:none}
#v2Home .v4-th-hero[data-v5-weather="storm"] .v5-electrical{display:block}
#v2Home .v4-th-hero .v5-flash{opacity:0}
#v2Home .v4-th-hero .v5-flash.a{animation:voyage-v5-flash-a 12s linear infinite}
#v2Home .v4-th-hero .v5-flash.b{animation:voyage-v5-flash-b 12s linear infinite}
#v2Home .v4-th-hero .v5-halo{stroke:#98b5ff;fill:none;filter:url(#voyage-v5-halo);stroke-linecap:round;stroke-linejoin:round}
#v2Home .v4-th-hero .v5-middle{stroke:#b5d2ff;fill:none;filter:url(#voyage-v5-edge);stroke-linecap:round;stroke-linejoin:round}
#v2Home .v4-th-hero .v5-core{stroke:#fffef8;fill:none;stroke-linecap:round;stroke-linejoin:round}
@keyframes voyage-v5-rain-fall{to{transform:translate(-9cqw,130cqh)}}
@keyframes voyage-v5-ripple{0%{opacity:0;transform:scale(.12)}15%{opacity:.7}100%{opacity:0;transform:scale(1.5)}}
@keyframes voyage-v5-flash-a{0%,13.3%,18%,100%{opacity:0}13.7%{opacity:1}14.4%{opacity:.84}15.7%{opacity:.28}17%{opacity:.06}}
@keyframes voyage-v5-flash-b{0%,68.1%,72%,100%{opacity:0}68.5%{opacity:1}69.2%{opacity:.68}70.8%{opacity:.12}}
@media(max-width:700px){#v2Home .v4-th-hero .v5-weather-projection{left:58%;top:50%;transform:translate(-58%,-50%)}}
@media(prefers-reduced-motion:reduce){#v2Home .v4-th-hero .v5-electrical{display:none!important}#v2Home .v4-th-hero .v5-rain-drop,#v2Home .v4-th-hero .v5-ripple{animation-play-state:paused}}
#v2Home .v4-th-hero .vw-copy{z-index:8!important;left:4.5%!important;top:10%!important;
  width:42%!important;max-width:570px!important;box-sizing:border-box;background:transparent!important;
  padding:0!important;text-align:left;color:#292b62!important;text-shadow:0 2px 7px #fff9}
#v2Home .v4-th-hero .vw-copy h2{color:#22245b!important;font-size:clamp(25px,3.5vw,47px)!important;
  font-weight:950!important;margin:0 0 10px!important;line-height:1.15!important}
#v2Home .v4-th-hero .vw-copy p{color:#303267!important;font-size:clamp(12px,1.35vw,18px)!important;
  font-weight:800!important;line-height:1.45!important;margin-bottom:9px!important}
#v2Home .v4-th-hero .vw-copy .vw-dates{padding:7px 11px!important;border-radius:18px!important;
  background:#fffafdde!important;box-shadow:0 2px 12px #fff6;display:inline-block;max-width:100%}
#v2Home .v4-th-hero .vw-copy .vw-counter{font-size:clamp(14px,1.8vw,26px)!important;
  color:#28366d!important;background:#fff09b!important;border:2px solid #53609f!important;
  padding:11px 16px!important;border-radius:50px!important;box-shadow:0 4px 0 #ba9acf80;
  display:inline-block;max-width:100%;text-shadow:none}
#v2Home .v4-th-hero[data-night="true"] .vw-copy,
#v2Home .v4-th-hero[data-night="true"] .vw-copy h2,
#v2Home .v4-th-hero[data-night="true"] .vw-copy p{color:#fffaf7!important;text-shadow:0 2px 9px #03173ecf}
#v2Home .v4-th-hero[data-night="true"] .vw-copy .vw-dates{color:#273360!important;text-shadow:none}
#v2Home .v4-th-hero .v4-weather{position:absolute;z-index:7;left:51%;top:5%;max-width:45%;display:flex;gap:11px;
  box-sizing:border-box;align-items:center;padding:9px 14px;background:#2d76cebe;border:1.5px solid #fff;
  border-radius:17px;box-shadow:0 5px 16px #263d6250;backdrop-filter:blur(6px);color:#fff;text-shadow:0 1px 2px #14325680}
#v2Home .v4-th-hero .v4-weather .v4-icon{font-size:clamp(20px,2.2vw,32px);line-height:1.1}
#v2Home .v4-th-hero .v4-weather .v4-temp{font-weight:900;font-size:clamp(13px,1.52vw,20px)}
#v2Home .v4-th-hero .v4-weather .v4-meta{font-size:clamp(10px,.95vw,13px);line-height:1.4;opacity:.92}
#v2Home .v4-th-hero .vw-warning{color:#29345d!important;background:#fff9ecee!important;text-shadow:none!important}
@media(max-width:700px){
  #v2Home .vw-scene[data-country="TH"].v4-th-hero{height:540px!important;border-radius:19px!important}
  #v2Home .v4-th-hero .v4-stage{background:linear-gradient(180deg,#e9e9fc 0%,#e4eafa 42%,#95cbf0 65%)}
  #v2Home .v4-th-hero .v4-picture{top:36%;height:64%;right:0;width:100%}
  #v2Home .v4-th-hero .v4-image{object-fit:cover;object-position:center center}
  #v2Home .v4-th-hero .v4-fade{left:0;top:31%;width:100%;height:20%;
    background:linear-gradient(180deg,#e4eafa 0%,#e4eafad0 35%,transparent 100%)}
  #v2Home .v4-th-hero .vw-copy{left:5%!important;top:4.5%!important;width:90%!important;
    max-width:none!important;background:transparent!important;padding:0!important}
  #v2Home .v4-th-hero .vw-copy h2{font-size:27px!important;margin-bottom:8px!important}
  #v2Home .v4-th-hero .vw-copy p{font-size:13px!important;margin-bottom:8px!important}
  #v2Home .v4-th-hero .vw-copy .vw-dates{font-size:12px!important}
  #v2Home .v4-th-hero .vw-copy .vw-counter{font-size:17px!important;padding:8px 12px!important}
  #v2Home .v4-th-hero .v4-weather{left:5%;top:42%;max-width:90%;padding:7px 11px;gap:7px}
  #v2Home .v4-th-hero .v4-weather .v4-temp{font-size:15px}
  #v2Home .v4-th-hero .v4-weather .v4-meta{font-size:10px}
}
@media(prefers-reduced-motion:reduce){#v2Home .v4-th-hero .v4-rain{animation:none!important}}
`;
document.head.append(style);
const production=document.createElement('style');production.id='voyage-official-thailand-style';
production.textContent=`
/* The approved animated artwork itself remains exactly the one selected by the user. */
#v2Home .vw-scene[data-country="TH"].v4-th-hero{
 height:clamp(550px,58vw,710px)!important;
 max-height:none!important;max-width:100%!important;width:100%!important;
 background:#95c7ed!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-stage{
 background:#95c7ed!important;inset:0!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-picture{
 position:absolute!important;inset:0!important;
 width:100%!important;height:100%!important;
 right:auto!important;top:0!important;
 overflow:hidden!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-image{
 display:block!important;width:100%!important;height:100%!important;
 object-fit:cover!important;object-position:53% 44%!important;transform:none!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-fade{
 position:absolute!important;inset:0!important;width:100%!important;height:100%!important;
 background:linear-gradient(90deg,#eaf4ffe8 0%,#edf5ffb8 24%,#eaf4ff60 42%,transparent 72%)!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy{
 left:3.5%!important;top:8%!important;width:min(49%,580px)!important;
 box-sizing:border-box!important;padding:12px!important;
 background:linear-gradient(90deg,#eef6ff6b,transparent)!important;
 border-radius:17px!important;z-index:8!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy h2{
 color:#1a2b61!important;font-size:clamp(25px,3.5vw,48px)!important;
 text-shadow:0 1px 9px #fff,0 1px 2px #fff!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy p{
 color:#293465!important;text-shadow:0 1px 7px #fff!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-weather{
 left:auto!important;right:2.6%!important;top:4%!important;
 max-width:40%!important;background:#2866b3db!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-nightshade{
 background:linear-gradient(100deg,#1a275426 0%,#0a194e66 100%)!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero[data-night="true"] .v4-nightshade{opacity:.5!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero[data-night="true"] .vw-copy{
 background:linear-gradient(90deg,#f0f6ffed,#eaf1ffc0,transparent)!important;
}
#v2Home .vw-scene[data-country="TH"].v4-th-hero[data-night="true"] .vw-copy h2,
#v2Home .vw-scene[data-country="TH"].v4-th-hero[data-night="true"] .vw-copy p{
 color:#18315b!important;text-shadow:0 1px 7px #fff!important;
}
@media(max-width:700px){
 #v2Home .vw-scene[data-country="TH"].v4-th-hero{height:560px!important;border-radius:18px!important}
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-picture{
   inset:0!important;width:100%!important;height:100%!important;
 }
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-image{
   object-position:61% 48%!important;
 }
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-fade{
   background:linear-gradient(180deg,#ecf6fff4 0%,#edf5ffde 33%,#edf6ff6f 54%,transparent 83%)!important;
 }
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy{
   left:4%!important;top:4%!important;width:92%!important;
   padding:8px!important;background:transparent!important;
 }
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy h2{font-size:27px!important}
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy p{font-size:13px!important}
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-weather{
   left:4%!important;right:auto!important;top:43%!important;max-width:90%!important;
 }
}
`;document.head.appendChild(production);
const flightStyle=document.createElement('style');flightStyle.id='voyage-thai-flight-v5-css';
flightStyle.textContent=`
#v2Home .vw-scene[data-country="TH"].v4-th-hero{overflow:hidden!important;background-color:#42b9ec!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-picture{inset:0!important;width:100%!important;height:100%!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-image{object-fit:cover!important;object-position:center 43%!important;transform:none!important;filter:none!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-fade{z-index:2!important;background:linear-gradient(90deg,#003c642b 0%,transparent 46%)!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy h2,
#v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy p{color:#fff!important;text-shadow:0 2px 4px #15436b,0 1px 11px #16487ebd!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .vw-copy .vw-dates{color:#203a65!important;text-shadow:none!important}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight{position:absolute;z-index:2;left:-27%;top:9%;width:clamp(100px,20%,240px);height:auto;pointer-events:none;animation:voyage-thai-flight-left-to-right 22s linear infinite;will-change:left,transform}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight img{width:100%;height:auto;display:block;filter:drop-shadow(0 2px 1px #0d39652e)}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight::before,
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight::after{content:"";position:absolute;width:62%;height:2px;right:85%;top:66%;border-radius:99px;background:#ffffffa8;transform:rotate(-10deg);box-shadow:0 1px 2px #4a9ad11e}
#v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight::after{top:77%;right:89%;opacity:.7}
@keyframes voyage-thai-flight-left-to-right{0%{left:-29%;transform:translateY(24px) scale(.87);opacity:0}6%{opacity:1}89%{opacity:1}100%{left:114%;transform:translateY(-36px) scale(1.05);opacity:0}}
@media(max-width:700px){
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-image{object-position:58% center!important}
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v4-fade{background:linear-gradient(180deg,#003b6526 0%,transparent 55%)!important}
 #v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight{top:14%;width:29%;animation-duration:20s}
}
@media(prefers-reduced-motion:reduce){#v2Home .vw-scene[data-country="TH"].v4-th-hero .v5-plane-flight{animation:none;left:46%;top:14%;opacity:1}}
`;document.head.appendChild(flightStyle);
const markup=`<div class="v4-stage" aria-hidden="true"><picture class="v4-picture">
  <source media="(prefers-reduced-motion: reduce)" srcset="${imgUrl}"/>
  <img class="v4-image" src="${imgUrl}" alt="" decoding="async" fetchpriority="high"/>
 </picture><div class="v4-fade"></div><div class="v4-nightshade"></div><div class="v4-rain"></div></div>
 <div class="v4-weather" aria-live="polite"><span class="v4-icon">◌</span><div>
 <div class="v4-temp">天氣查詢中</div><div class="v4-meta">依旅行城市取得即時資料</div></div></div>`;
function currentTrip(){try{return window.VoyageUI?.current?.()||null}catch{return null}}
function isThailand(t){return !!(t && window.VoyageRegionV4?.countryCode?.(t)==='TH')}
function validWeather(t,w){return !!(t&&w&&!window.VoyageHomeGuard?.cityMismatch?.(t)
 &&String(w.tripId)===String(t.id)&&w.city===t.city
 &&w.locationKey===JSON.stringify([t.country,t.city,t.lat,t.lon,t.tz])
 &&Number.isInteger(w.code)&&typeof w.isDay==='boolean')}
function populateWeather(layer){
 if(!layer||layer.dataset.ready==='1')return;
 layer.dataset.ready='1';
 const projection=document.createElement('div');projection.className='v5-weather-projection';
 projection.innerHTML="<svg class=\"v5-electrical\" viewBox=\"0 0 1672 941\" aria-hidden=\"true\"><defs><filter id=\"voyage-v5-halo\" x=\"-100%\" y=\"-100%\" width=\"300%\" height=\"300%\"><feGaussianBlur stdDeviation=\"7\"/></filter><filter id=\"voyage-v5-edge\" x=\"-100%\" y=\"-100%\" width=\"300%\" height=\"300%\"><feGaussianBlur stdDeviation=\"1.9\"/></filter><radialGradient id=\"voyage-v5-cloudlit\"><stop offset=\"0\" stop-color=\"#e6f2ff\" stop-opacity=\".35\"/><stop offset=\".38\" stop-color=\"#cae0ff\" stop-opacity=\".15\"/><stop offset=\"1\" stop-color=\"#bbcfff\" stop-opacity=\"0\"/></radialGradient>\n<path id=\"voyage-v5-channel-a\" d=\"M789 309 L779 326 764 329 767 342 748 350 746 361 726 364 733 377 711 382 697 397 699 408 674 416 662 431 642 432 647 445 627 452 611 470 598 479\"/><path id=\"voyage-v5-branches-a\" d=\"M748 350 L720 341 706 346 688 331 673 335 M711 382 L739 390 743 403 762 412 770 425 M674 416 L649 407 637 413 616 403 599 407 M647 445 L668 457 672 475 M697 397 L682 386 674 370\"/><path id=\"voyage-v5-channel-b\" d=\"M277 412 L290 424 287 438 308 449 300 464 313 473 307 485 322 496 318 510 337 529 334 543\"/><path id=\"voyage-v5-branches-b\" d=\"M308 449 L324 441 338 445 350 435 M313 473 L290 478 280 493 264 495 M322 496 L343 492 354 509\"/></defs>\n<g class=\"v5-flash a\"><ellipse cx=\"793\" cy=\"316\" rx=\"193\" ry=\"126\" fill=\"url(#voyage-v5-cloudlit)\"/><use href=\"#voyage-v5-channel-a\" class=\"v5-halo\" stroke-width=\"22\" opacity=\".75\"/><use href=\"#voyage-v5-branches-a\" class=\"v5-halo\" stroke-width=\"11\" opacity=\".42\"/><use href=\"#voyage-v5-channel-a\" class=\"v5-middle\" stroke-width=\"10\" opacity=\".95\"/><use href=\"#voyage-v5-channel-a\" class=\"v5-core\" stroke-width=\"4.6\"/><use href=\"#voyage-v5-branches-a\" class=\"v5-middle\" stroke-width=\"4\" opacity=\".7\"/><use href=\"#voyage-v5-branches-a\" class=\"v5-core\" stroke-width=\"1.8\" opacity=\".82\"/></g>\n<g class=\"v5-flash b\"><ellipse cx=\"280\" cy=\"405\" rx=\"138\" ry=\"85\" fill=\"url(#voyage-v5-cloudlit)\"/><use href=\"#voyage-v5-channel-b\" class=\"v5-halo\" stroke-width=\"16\" opacity=\".65\"/><use href=\"#voyage-v5-channel-b\" class=\"v5-middle\" stroke-width=\"7\" opacity=\".95\"/><use href=\"#voyage-v5-channel-b\" class=\"v5-core\" stroke-width=\"3.3\"/><use href=\"#voyage-v5-branches-b\" class=\"v5-core\" stroke-width=\"1.3\" opacity=\".76\"/></g></svg>";
 const veil=document.createElement('div');veil.className='v5-rain-veil';layer.append(veil,projection);
 let n=23;const rand=()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296);
 const drops=document.createDocumentFragment();
 for(let i=0;i<215;i++){const e=document.createElement('i');e.className='v5-rain-drop';e.style.left=rand()*115+'%';e.style.setProperty('--th',.8+rand()*1.2+'px');e.style.setProperty('--h',10+rand()*24+'px');e.style.setProperty('--a',.22+rand()*.43);e.style.setProperty('--t',.65+rand()*.95+'s');e.style.setProperty('--d',-rand()*3+'s');drops.append(e)}
 for(let i=0;i<35;i++){const e=document.createElement('i');e.className='v5-ripple';e.style.left=39+rand()*16+'%';e.style.top=68+rand()*12+'%';e.style.setProperty('--w',1+rand()*3.5+'%');e.style.setProperty('--d',-rand()*3+'s');projection.append(e)}
 layer.append(drops);
}
function paint(){
 const t=currentTrip();if(!isThailand(t))return;
 const scene=HOME.querySelector('.vw-scene[data-country="TH"]');if(!scene)return;
 if(!scene.classList.contains('v4-th-hero')){
  const holder=document.createElement('div');holder.innerHTML=markup;
  const stage=holder.firstElementChild,weather=holder.lastElementChild;
  const flight=document.createElement('div');flight.className='v5-plane-flight';flight.setAttribute('aria-hidden','true');
  const plane=document.createElement('img');plane.src=planeUrl;plane.alt='';plane.decoding='async';flight.appendChild(plane);
  stage.appendChild(flight);
  scene.insertBefore(stage,scene.firstChild);
  scene.insertBefore(weather,scene.querySelector('.vw-copy'));
  scene.classList.add('v4-th-hero');
 }
 const detail=scene.querySelector('.vw-detail');
 const caption=/曼谷|bangkok/i.test(String(t.city||''))
  ?'水上市場、泰式寺廟與四面佛神龕，陪你探索曼谷。'
  :'泰國代表插畫：曼谷水上市場與寺廟（不是這趟旅行城市的實景）。';
 if(detail&&detail.textContent!==caption)detail.textContent=caption;
 const w=window.VoyageCurrentWeather,valid=validWeather(t,w),box=scene.querySelector('.v4-weather');
 if(!box)return;
 // Weather artwork only: no payload, settings, persistence or API changes.
 const wetKind=valid?(w.code>=95?'storm':((w.code>=51&&w.code<=67)||(w.code>=80&&w.code<=82))?'rain':'none'):'none';
 if(wetKind!=='none')populateWeather(scene.querySelector('.v4-rain'));
 if(scene.dataset.v5Weather!==wetKind)scene.dataset.v5Weather=wetKind;
 const icon=box.querySelector('.v4-icon'),temp=box.querySelector('.v4-temp'),meta=box.querySelector('.v4-meta');
 if(!valid){icon.textContent='◌';temp.textContent='天氣查詢中';meta.textContent='未取得可核對的當地天氣';return}
 const kind=wetKind!=='none'?wetKind:scene.dataset.condition||'unknown',night=scene.dataset.night==='true';
 icon.textContent=kind==='rain'?'🌧️':kind==='storm'?'⛈️':kind==='snow'?'❄️':
 kind==='cloud'?'☁️':night?'🌙':kind==='sun'?'☀️':'◌';
 const fromApp=document.getElementById('temp')?.textContent?.trim()||'';
 const safeTemp=/^-?\d+(?:\.\d+)?°C$/.test(fromApp)?fromApp:'';
 temp.textContent=(safeTemp?safeTemp+' · ':'')+String(t.city||'泰國');
 meta.textContent=w.observedAt?'更新 '+String(w.observedAt).replace('T',' '):'天氣已核對';
}
let queued=false;
function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;paint()})}
new MutationObserver(schedule).observe(HOME,{childList:true,subtree:false});
document.addEventListener('voyage-trip-changed',schedule);
document.addEventListener('voyage-weather',schedule);
setInterval(()=>{if(!document.hidden)schedule()},60000);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule);else schedule();
window.VoyageThaiHeroV4QA={isThailand,validWeather};
window.VoyageThailandHeroV5={asset:imgUrl,airplane:planeUrl,refresh:paint};
paint();
})();