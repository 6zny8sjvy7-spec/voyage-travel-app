// Synthetic integration regression. No Firebase credentials, production endpoint or travel data.
import {test} from "node:test";
import assert from "node:assert/strict";
import {openRoomController} from "./room-controller.mjs";
import {createReaderFeed,decodeReader} from "./browser-room.mjs";
test("room lifecycle preserves pending messages and ignores stale callbacks",async()=>{
 let online=true,front=true,stops=0,closes=0,locks=0,readers=0,readerError,readerUpdate,visible=[],panelArgs,sendFail=true;
 let roster=[{id:"u",name:"A"}],pending=[{id:"synthetic-message"}];
 const room=await openRoomController({roomId:"synthetic-room",
  session:{ensure:async()=>({roomId:"synthetic-room",uid:"u",nickname:"A",members:roster}),close:async()=>closes++},
  openStorage:async()=>({close:async()=>locks++}),
  makeCore:({transport})=>({load:async()=>{},snapshot:()=>({pending}),close:()=>closes++,async flushOne(){if(!pending.length)return {state:"empty"};try{await transport.send(pending[0]);pending.shift();return {state:"confirmed"}}catch{return {state:"retained"}}}}),
  makeAdapter:()=>({send:async()=>{if(sendFail)throw Error("synthetic-network-error");return{}},close:()=>{}}),
  makeReaders:({onChange,onError})=>{readerUpdate=onChange;readerError=onError;return {start:async()=>{readers++;onChange(new Map(),true)},close:()=>stops++}},
  makeTimeline:()=>({restart:async()=>true,close(){},retryRead(){},state:()=>({gap:false,confirmed:null}),observeVisible:ids=>visible.push(ids)}),
  mount:x=>{panelArgs=x;return {render(){},setStatus(){},dispose(){closes++}}},
  foreground:()=>front,isOnline:()=>online});
 try{
  await room.flush();assert.equal(pending.length,1);
  assert.equal(room.state().receiptReady,true);
  panelArgs.onVisibleIds(["synthetic-message"]);assert.equal(visible.length,1);
  const stale=readerUpdate;online=false;room.disconnect();assert.equal(await room.flush(),false);assert.equal(pending.length,1);
  stale(new Map(),true);assert.equal(room.state().receiptReady,false);
  online=true;sendFail=false;assert.equal(await room.reconnect(),true);await room.flush();assert.equal(pending.length,0);
  readerError("synthetic-error");assert.equal(room.state().receiptReady,false);await room.tick();assert.equal(room.state().receiptReady,true);assert.equal(readers,3);
  roster=[...roster,{id:"v",name:"B"}];await room.tick();assert.equal(panelArgs.getMembers().length,2);
  front=false;assert.equal(await room.tick(),false);
 }finally{await room.close();await room.close()}
 assert.equal(closes,3);assert.equal(locks,1);assert.equal(stops,4);
});
test("read receipt feed requires a confirmed result for every authorized member",async()=>{
 const a="vc_"+"a".repeat(64),b="vc_"+"b".repeat(64),handlers=new Map(),events=[];let stops=0;
 const sdk={doc:(db,...p)=>p.at(-1),onSnapshot:(id,opts,cb,err)=>{handlers.set(id,{cb,err});return()=>stops++}};
 const snap=(exists=true,cache=false,pending=false)=>({metadata:{fromCache:cache,hasPendingWrites:pending},exists:()=>exists,data:()=>({lastId:"synthetic",lastAt:{seconds:1,nanoseconds:0}})});
 const feed=createReaderFeed({sdk,db:{},roomId:"synthetic",uid:a,members:[{id:a,name:"A"},{id:b,name:"B"}],authorize:async()=>{},onChange:(map,ready)=>events.push({map,ready}),onError(){}});
 try{await feed.start();handlers.get(a).cb(snap());assert.equal(events.at(-1).ready,false);handlers.get(b).cb(snap(false));assert.equal(events.at(-1).ready,true);
  handlers.get(b).cb(snap(true,true));assert.equal(events.at(-1).ready,false);handlers.get(b).cb(snap());assert.equal(events.at(-1).map.size,2);handlers.get(b).err();assert.equal(events.at(-1).ready,false);
  assert.throws(()=>decodeReader(snap(true,false,true)));assert.equal(decodeReader(snap()).at,1000000);
 }finally{feed.close()}
 const length=events.length;handlers.get(a).cb(snap());assert.equal(events.length,length);assert.equal(stops,2);
});

test("explicit return persists observed read progress; background room switch never advances it",async()=>{
 for(const explicit of [true,false]){
  let args,flushes=0,sessionCloses=0,roomClosed;
  const done=new Promise(resolve=>roomClosed=resolve);
  const room=await openRoomController({roomId:"synthetic-room",
   session:{ensure:async()=>({roomId:"synthetic-room",uid:"u",nickname:"A",members:[{id:"u",name:"A"}]}),close:async()=>sessionCloses++},
   openStorage:async()=>({close:async()=>{}}),
   makeCore:()=>({load:async()=>{},snapshot:()=>({pending:[]}),flushOne:async()=>({state:"empty"}),close(){}}),
   makeAdapter:()=>({close(){}}),makeReaders:()=>({start:async()=>{},close(){}}),
   makeTimeline:()=>({restart:async()=>true,close(){},state:()=>({ready:true,gap:false,confirmed:{id:"m1",at:1}}),flushRead:async()=>{flushes++;return true}}),
   mount:x=>{args=x;return {render(){},setStatus(){},dispose(){}}},
   foreground:()=>true,isOnline:()=>true,onClose:roomClosed});
  assert.equal(args.timelineReady(),true);
  if(explicit){args.onClose();await done}else await room.close();
  assert.equal(flushes,explicit?1:0);assert.equal(sessionCloses,1);
 }
});
