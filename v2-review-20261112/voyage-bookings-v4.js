/* VOYAGE V4 one source of truth for simple flight/hotel reservations and linked daily events.
   The airline's local departure/arrival clocks remain exactly as entered; timezone conversion is only for validation. */
(function(global){
"use strict";
const U=global.VoyageUI,D=global.VoyageDomain,R=global.VoyageRegionV4;
if(!U||!D||!R)return;
const {field,get,openDialog,button,E,pages,toast,current}=U;
const countries={TW:{name:"台灣",tz:"Asia/Taipei",offset:8},KR:{name:"韓國",tz:"Asia/Seoul",offset:9},TH:{name:"泰國",tz:"Asia/Bangkok",offset:7},JP:{name:"日本",tz:"Asia/Tokyo",offset:9},VN:{name:"越南",tz:"Asia/Ho_Chi_Minh",offset:7}};
const opts=Object.entries(countries).map(([code,c])=>[code,c.name]);
function dayIndex(t,date){if(!D.dayISO(t.startDate||"",0)||!D.dayISO(date||"",0))return -1;const a=Date.parse(t.startDate+"T12:00:00Z"),b=Date.parse(date+"T12:00:00Z");const d=Math.round((b-a)/86400000);return d>=0&&d<t.days.length?d:-1}
function utc(t,date,time,code){if(!D.dayISO(date,0)||!D.validTime(time))throw Error("請確認航班日期與時間");const z=countries[code];if(!z)throw Error("目前此功能只支援台灣、韓國、泰國、日本與越南的自動時區換算");return Date.parse(date+"T"+time+":00Z")-z.offset*3600000}
function linkedEvents(t,documentId){return t.days.flat().filter(x=>x.linkedDocumentId===documentId)}
function shouldLink(t,doc){return typeof doc.linkToItinerary==="boolean"?doc.linkToItinerary:doc.id&&t.documents?.some(d=>d.id===doc.id)?(linkedEvents(t,doc.id).length>0||doc.type==="hotel"):doc.type==="hotel"}
function removeDoc(t,doc){t.documents=t.documents.filter(d=>d.id!==doc.id);for(const events of t.days)for(let i=events.length-1;i>=0;i--)if(events[i].linkedDocumentId===doc.id)events.splice(i,1)}
function reconcile(t,doc){
 const prior=linkedEvents(t,doc.id);
 const enabled=shouldLink(t,doc);
 for(const events of t.days)for(let i=events.length-1;i>=0;i--)if(events[i].linkedDocumentId===doc.id)events.splice(i,1);
 if(!enabled)return 0;
 const entry=(date,time,name,phase,duration,notes)=>{const i=dayIndex(t,date);if(i<0)return;const e={id:prior.find(x=>x.documentPhase===phase||(phase==="flight"&&x.documentPhase==="fullFlight"))?.id||D.uid(),linkedDocumentId:doc.id,documentPhase:phase,type:doc.type,name,time,duration,notes,from:doc.fromPlace||"",to:doc.toPlace||"",source:"已連動預訂",passengers:Array.isArray(doc.passengers)?[...doc.passengers]:[],countryCode:doc.toCountry||R.countryCode(t),url:doc.url||""};if(doc.type==="flight"){e.ticketDepartDate=doc.departDate||doc.date;e.ticketDepartTime=doc.departTime||doc.time;e.ticketArriveDate=doc.arriveDate||doc.endDate;e.ticketArriveTime=doc.arriveTime||doc.endTime;e.ticketStartTZ=doc.startTZ;e.ticketEndTZ=doc.endTZ}t.days[i].push(e)};
 if(doc.type==="flight"){
  const d=doc.departDate||doc.date,dt=doc.departTime||doc.time;
  const a=doc.arriveDate||doc.endDate,at=doc.arriveTime||doc.endTime;
  // Preserve the two local clocks EXACTLY as printed on the ticket.
  // A flight is one continuous itinerary item, never two fake activities.
  entry(d,dt,"✈️ "+doc.name,"flight",doc.elapsedMinutes,
    ["機票出發："+d+" "+dt+"（"+doc.startTZ+"）",
     "機票抵達："+a+" "+at+"（"+doc.endTZ+"）",
     (doc.fromPlace||"")+" → "+(doc.toPlace||""),doc.passengers?.length?"搭乘旅伴："+doc.passengers.join("、"):"",doc.note].filter(Boolean).join("\n"));
  const linked=linkedEvents(t,doc.id)[0];
  if(linked){
    linked.ticketDepartDate=d;linked.ticketDepartTime=dt;
    linked.ticketArriveDate=a;linked.ticketArriveTime=at;
    linked.ticketFromCountry=doc.fromCountry;linked.ticketToCountry=doc.toCountry;
    linked.ticketFromPlace=doc.fromPlace;linked.ticketToPlace=doc.toPlace;
    linked.flightMinutes=doc.elapsedMinutes;
    linked.documentPhase="fullFlight";
    linked.source="照機票原始日期時間保存；完整單段航班";
  }
 }else if(doc.type==="hotel"){
  entry(doc.date,doc.time,"🏨 入住 · "+doc.name,"checkin",30,[doc.place,doc.note].filter(Boolean).join("\n"));
  entry(doc.endDate,doc.endTime,"🧳 退房 · "+doc.name,"checkout",20,[doc.place,doc.note].filter(Boolean).join("\n"));
 }
 return linkedEvents(t,doc.id).length;
}
function saveDoc(t,doc){t.documents??=[];const idx=t.documents.findIndex(x=>x.id===doc.id);if(idx>=0)t.documents[idx]=doc;else t.documents.push(doc);const linked=reconcile(t,doc);
 if(!shouldLink(t,doc))toast("已儲存預訂，未加入共同行程");
 else if(linked===0)toast("預訂已保存，但日期不在目前旅行期間。");
 else toast("已同步 "+linked+" 筆機票／住宿時間到行事曆");
}
function bookingOptions(t,previous,type,fromTimeline=false){
 const people=[...new Set(t.people||["我"])], who=global.VoyageFriendsIdentity?.name()||people[0];
 const existing=Array.isArray(previous?.passengers)?previous.passengers:(previous?[]:type==="hotel"?people:[people.includes(who)?who:people[0]]);
 const wrap=E("div",{class:"full"}),heading=E("strong",{text:type==="flight"?"搭乘旅伴（可複選）":"入住旅伴（可複選）"});wrap.append(heading);
 const choices=E("div",{id:"vBPassengers"});choices.style.cssText="display:flex;flex-wrap:wrap;gap:8px 14px;margin:10px 0";
 for(const name of [...new Set([...people,...existing])]){const check=E("input",{type:"checkbox",value:name});check.checked=existing.includes(name);check.style.cssText="width:18px;height:18px;margin:0;flex:none";const label=E("label",{},[check,E("span",{text:name})]);label.style.cssText="display:flex;flex-direction:row;align-items:center;gap:6px;min-height:34px";choices.append(label)}
 const link=E("input",{id:"vBLinkItinerary",type:"checkbox"});link.checked=previous?shouldLink(t,previous):type==="hotel"||fromTimeline;link.style.cssText="width:18px;height:18px;margin:0;flex:none";
 const row=E("label",{},[link,E("span",{text:"加入共同行程時間軸"})]);row.style.cssText="display:flex;flex-direction:row;align-items:center;gap:8px;min-height:38px";wrap.append(choices,row,E("p",{class:"v1-sub",text:"未勾選時只保存在機票住宿，其他旅伴仍可查看，不會改動共同行程。"}));return wrap;
}
function readBookingOptions(){const passengers=[...document.querySelectorAll("#vBPassengers input:checked")].map(x=>x.value);if(!passengers.length)throw Error("請至少選擇一位旅伴");return {passengers,linkToItinerary:!!document.getElementById("vBLinkItinerary")?.checked}}
function editFlight(previous=null,fromTimeline=false){
 const t=current(),origin=previous?.fromCountry||"TW",destination=previous?.toCountry||R.countryCode(t)||"KR";
 const date=D.dayISO(t.startDate||"",day)||t.startDate||"";
 openDialog(previous?"編輯航班與行事曆":"新增航班 · 依機票填寫當地日期與時間",[
  field("vBFlight","航班號／名稱（例 IT662）","text",previous?.name||""),
  field("vBFromCountry","從哪個國家起飛","select",origin,{options:opts}),
  field("vBToCountry","飛往哪個國家","select",destination,{options:opts}),
  field("vBFrom","出發機場／城市","text",previous?.fromPlace||""),
  field("vBTo","抵達機場／城市","text",previous?.toPlace||t.city||""),
  field("vBDepartDate","機票出發日期（出發地當地）","date",previous?.departDate||previous?.date||date),
  field("vBDepartTime","機票出發時間","time",previous?.departTime||previous?.time||""),
  field("vBArriveDate","機票抵達日期（抵達地當地）","date",previous?.arriveDate||previous?.endDate||date),
  field("vBArriveTime","機票抵達時間","time",previous?.arriveTime||previous?.endTime||""),
  field("vBURL","確認／訂票網址（HTTPS，選填）","url",previous?.url||"",{full:true}),
  field("vBNote","備註（請勿輸入護照號碼、確認碼或信用卡資料）","textarea",previous?.note||"",{full:true}),bookingOptions(t,previous,"flight",fromTimeline)
 ],()=>{
  const name=get("vBFlight"),fromCountry=get("vBFromCountry"),toCountry=get("vBToCountry"),departDate=get("vBDepartDate"),departTime=get("vBDepartTime"),arriveDate=get("vBArriveDate"),arriveTime=get("vBArriveTime"),url=get("vBURL");
  if(!name||!get("vBFrom")||!get("vBTo"))throw Error("請填航班名稱、出發機場與抵達機場");
  if(url&&!/^https:\/\//i.test(url))throw Error("確認網址需要 HTTPS");
  const minutes=Math.round((utc(t,arriveDate,arriveTime,toCountry)-utc(t,departDate,departTime,fromCountry))/60000);
  if(minutes<=0)throw Error("抵達日期 "+arriveDate+" "+arriveTime+" 早於出發日期 "+departDate+" "+departTime+"（已考慮兩國時差），請檢查機票上的抵達日期");if(minutes>60*48)throw Error("航班間隔超過48小時，請檢查出發日期 "+departDate+" 與抵達日期 "+arriveDate);
  const doc={...previous,id:previous?.id||D.uid(),type:"flight",name,fromCountry,toCountry,fromPlace:get("vBFrom"),toPlace:get("vBTo"),departDate,departTime,arriveDate,arriveTime,date:departDate,time:departTime,endDate:arriveDate,endTime:arriveTime,startTZ:countries[fromCountry].tz,endTZ:countries[toCountry].tz,elapsedMinutes:minutes,url,note:get("vBNote"),...readBookingOptions()};
  saveDoc(t,doc);return true
 });
 // Never alter the arrival date in response to a departure date edit: ticket values are authoritative.

}
function editHotel(previous=null,fromTimeline=false){
 const t=current(),date=D.dayISO(t.startDate||"",day)||t.startDate||"";
 openDialog(previous?"編輯住宿與入住／退房行程":"新增住宿 · 連動入住和退房日期",[
  field("vBHotel","飯店／住宿名稱","text",previous?.name||""),
  field("vBAddress","住宿地址／所在地","text",previous?.place||"",{full:true}),
  field("vBCheckin","入住日期（目的地當地）","date",previous?.date||date),
  field("vBCheckinTime","預計入住時間","time",previous?.time||"15:00"),
  field("vBCheckout","退房日期（目的地當地）","date",previous?.endDate||date),
  field("vBCheckoutTime","退房時間","time",previous?.endTime||"11:00"),
  field("vBHotelURL","官方／訂房網址（HTTPS，選填）","url",previous?.url||"",{full:true}),
  field("vBHotelNote","備註","textarea",previous?.note||"",{full:true}),bookingOptions(t,previous,"hotel",fromTimeline)
 ],()=>{
  const name=get("vBHotel"),dateIn=get("vBCheckin"),dateOut=get("vBCheckout"),timeIn=get("vBCheckinTime"),timeOut=get("vBCheckoutTime"),url=get("vBHotelURL");
  if(!name)throw Error("請填寫住宿名稱");
  if(!D.dayISO(dateIn,0)||!D.dayISO(dateOut,0)||dateOut<dateIn)throw Error("入住及退房日期不正確");
  if(!D.validTime(timeIn)||!D.validTime(timeOut))throw Error("請依訂房資訊填入有效時間");
  if(url&&!/^https:\/\//i.test(url))throw Error("確認網址必須使用 HTTPS");
  const doc={...previous,id:previous?.id||D.uid(),type:"hotel",name,date:dateIn,time:timeIn,endDate:dateOut,endTime:timeOut,place:get("vBAddress"),startTZ:t.tz||R.get(t).region,endTZ:t.tz||R.get(t).region,url,note:get("vBHotelNote"),...readBookingOptions()};
  saveDoc(t,doc);return true
 })
}
const baseDocuments=pages.documents;
pages.documents=box=>{
 const t=current();t.documents??=[];
 box.append(E("p",{class:"v1-notice",text:"所有旅伴的航班與住宿集中在這裡。個人航班預設只記錄、不加入共同行程；需要時可自行勾選連動。跨國時差會分別計算。"}));
 const row=E("div",{class:"v1-actions"},[button("✈️ ＋ 新增航班",()=>editFlight(),"primary"),button("🏨 ＋ 新增住宿",()=>editHotel(),"secondary")]);box.append(row);
 if(!D.dayISO(t.startDate||"",0))box.append(E("p",{class:"v1-notice",text:"目前旅行尚未設定開始日期。預訂可以先保存，但要設定旅行日期後才能準確連動行事曆。"}));
 for(const doc of [...t.documents].sort((a,b)=> (a.type==="flight"?0:a.type==="hotel"?1:2)-(b.type==="flight"?0:b.type==="hotel"?1:2)||String(a.date||"").localeCompare(String(b.date||""))||String(a.time||"").localeCompare(String(b.time||"")))){
  const card=E("div",{class:"v1-item"}),description=doc.type==="flight"?
   [doc.departDate||doc.date,doc.departTime||doc.time,countries[doc.fromCountry]?.name,doc.fromPlace,"→",doc.arriveDate||doc.endDate,doc.arriveTime||doc.endTime,countries[doc.toCountry]?.name,doc.toPlace].filter(Boolean).join(" "):
   [doc.date,doc.time,"入住","→",doc.endDate,doc.endTime,"退房",doc.place].filter(Boolean).join(" ");
  const main=E("div",{class:"v1-item-main"},[E("b",{text:(doc.type==="flight"?"✈️ ":doc.type==="hotel"?"🏨 ":"📎 ")+doc.name}),E("div",{class:"v1-sub",text:description}),E("div",{class:"v1-sub",text:(doc.type==="flight"?"搭乘旅伴：":"入住旅伴：")+(doc.passengers?.join("、")||"尚未指定（既有紀錄）")}),E("div",{class:"v1-sub",text:shouldLink(t,doc)?("共同行程已連動 "+linkedEvents(t,doc.id).length+" 筆"):"僅記錄 · 未加入共同行程"})]);card.append(main);
  if(/^https:\/\//i.test(doc.url||""))card.append(E("a",{href:doc.url,target:"_blank",rel:"noopener noreferrer",text:"確認網址"}));
  card.append(button("編輯",()=>doc.type==="flight"?editFlight(doc):editHotel(doc)));
  card.append(button("移除",()=>{if(!confirm("確定刪除預訂「"+doc.name+"」及其連動行事曆事件？其他活動不會受影響。"))return;if(t.cloudId&&!global.VoyageDeleteIntent?.record(t,[{collection:"documents",item:doc},...linkedEvents(t,doc.id).map(item=>({collection:"days",item}))]))return;removeDoc(t,doc);save();render()},"ghost"));
  box.append(card)
 }
 if(!t.documents.length)box.append(E("p",{class:"v1-sub",text:"尚未新增航班或住宿。可以依旅伴分別記錄，不必重複填寫共同行程。"}));
};
const previousEventEditor=U.eventEditor;
U.eventEditor=(index,isNew=false)=>{
 const e=trip().days[day]?.[index];
 if(!isNew&&e?.linkedDocumentId){
  const doc=current().documents?.find(d=>d.id===e.linkedDocumentId);
  if(doc){if(doc.type==="flight")editFlight(doc);else if(doc.type==="hotel")editHotel(doc);else previousEventEditor(index,false);return}
 }
 return previousEventEditor(index,isNew)
};
const composer=document.querySelector("#v3Composer");
if(composer){
 const add=[...composer.querySelectorAll("button")].find(b=>b.textContent.includes("加入當天時間軸"));
 if(add)add.addEventListener("click",event=>{
  const value=document.getElementById("v3NewType")?.value;
  if(value!=="flight"&&value!=="hotel")return;
  event.preventDefault();event.stopImmediatePropagation();
  value==="flight"?editFlight(null,true):editHotel(null,true);
 },true);
}
global.VoyageBookingV4={countries,utc,dayIndex,reconcile,editFlight,editHotel,linkedEvents,shouldLink,saveDoc,removeDoc};
})(window);
