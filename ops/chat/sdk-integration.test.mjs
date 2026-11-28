// Real Firestore SDK + local emulator only; never use production credentials.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import * as sdk from "firebase/firestore";
import {createFirestoreChatAdapter} from "./firebase-adapter.mjs";
import {createChatCore} from "./chat-core.mjs";
import {createReceiptWriter} from "./receipt-writer.mjs";
import {createChatTimeline} from "./timeline-controller.mjs";
import {createReaderFeed,decodeReader} from "./browser-room.mjs";
const projectId="demo-voyage-chat-rules",roomId="synthetic-chat-e2e",uidA="vc_"+"a".repeat(64),uidB="vc_"+"b".repeat(64);
async function until(fn,timeout=10000){
 const end=Date.now()+timeout;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,40))}
 throw Error("EMULATOR_EXPECTATION_TIMEOUT");
}
test("actual SDK adapter, history, durable outbox, reply and receipts", {timeout:60000},async()=>{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||"",/^(127\.0\.0\.1|localhost):\d+$/);
 const env=await initializeTestEnvironment({projectId,firestore:{rules:readFileSync(new URL("./firestore.rules.draft",import.meta.url),"utf8")}});
 const claims=name=>({chat_room:roomId,chat_name:name,chat_until:Math.floor(Date.now()/1000)+600});
 const dbA=env.authenticatedContext(uidA,claims("A")).firestore(),dbB=env.authenticatedContext(uidB,claims("B")).firestore();
 const authorize=async()=>{};let online=true,feed,timeline,adapter;const errors=[];let snapshot=null,readerState=null;
 const make=(db,uid,nickname)=>createFirestoreChatAdapter({sdk,db,roomId,uid,nickname,assertAuthorized:authorize,isOnline:()=>online});
 const local=new Map();const storage={async load(k){return structuredClone(local.get(k)||[])},async save(k,v){local.set(k,structuredClone(v))}};
 const core=createChatCore({scope:roomId,uid:uidA,storage,makeId:()=>"offline-message",transport:{async send(m){const a=make(dbA,uidA,"A");try{return await a.send(m)}finally{a.close()}}}});
 const msgRef=(db,id)=>sdk.doc(db,"rooms",roomId,"messages",id);
 try{
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore(),batch=sdk.writeBatch(db);
  for(let n=1;n<=35;n++){const id="seed-"+String(n).padStart(2,"0");batch.set(msgRef(db,id),{id,roomId,senderId:uidB,displayName:"B",text:"Synthetic "+n,replyTo:null,serverTime:sdk.Timestamp.fromMillis(Date.now()-600000+n*1000)})}await batch.commit();
 });
 await core.load();
 adapter=make(dbB,uidB,"B");
 await adapter.listen((rows,meta)=>{snapshot={rows,meta}},e=>errors.push(e));
 await until(()=>snapshot?.rows.length===30);
 assert.equal(snapshot.meta.hasOlder,true);
 const newest=snapshot.rows[0],boundary=snapshot.rows.at(-1);
 const older=await adapter.loadOlder();
 assert.equal(older.rows[0].id,boundary.id);assert.equal(older.hasOlder,false);assert.equal(new Set([...snapshot.rows,...older.rows].map(m=>m.id)).size,35);
 const m={id:"sent-by-b",roomId,senderId:uidB,text:"Synthetic reply",replyTo:newest.id};
 const ack=await adapter.send(m);assert.equal(ack.replyTo,newest.id);assert.equal((await adapter.send(m)).at,ack.at);
 await assert.rejects(adapter.send({...m,text:"collision"}));
 online=false;await core.enqueue("Offline synthetic text",ack.id);assert.equal((await core.flushOne()).state,"retained");assert.equal(core.snapshot().pending.length,1);
 const key="voyage-chat-outbox-v1:"+roomId+":"+uidA;assert.equal(local.get(key).length,1);
 online=true;assert.equal((await core.flushOne()).state,"confirmed");assert.equal(local.get(key).length,0);
 assert.equal((await sdk.getDocFromServer(msgRef(dbB,"offline-message"))).data().replyTo,ack.id);
 const writer=createReceiptWriter({sdk,db:dbA,roomId,uid:uidA,authorize});
 const receiptRef=sdk.doc(dbA,"rooms",roomId,"readers",uidA);
 timeline=createChatTimeline({uid:uidA,core,createAdapter:async()=>make(dbA,uidA,"A"),
  readConfirmed:async()=>decodeReader(await sdk.getDocFromServer(receiptRef)),writeReceipt:writer,foreground:()=>true,onError:e=>errors.push(e)});
 await timeline.restart();await until(()=>timeline.state().ready);assert.equal(timeline.state().gap,true);
 let latest=core.snapshot().messages.at(-1);assert.equal(timeline.observeVisible([latest.id]),false);
 await timeline.loadOlder();assert.equal(timeline.state().gap,false);
 // A new message shifts the live 30-row window after older history was fully loaded.
 const newer=await adapter.send({id:"live-after-history",roomId,senderId:uidB,text:"Synthetic newest",replyTo:null});
 await until(()=>core.snapshot().messages.some(x=>x.id===newer.id));
 latest=core.snapshot().messages.at(-1);assert.equal(latest.id,newer.id);
 const all=core.snapshot().messages;assert.equal(all.length,38);
 assert.equal(timeline.observeVisible(all.slice(-30).map(x=>x.id)),false,"live window must not replace verified oldest unread boundary");
 assert.equal(await timeline.flushRead(),false);
 assert.equal(decodeReader(await sdk.getDocFromServer(receiptRef)),null);
 assert.equal(timeline.observeVisible(all.map(x=>x.id)),true);
 assert.equal(await timeline.flushRead(),true);
 assert.equal(decodeReader(await sdk.getDocFromServer(receiptRef)).id,latest.id);
 feed=createReaderFeed({sdk,db:dbB,roomId,uid:uidB,members:[{id:uidA,name:"A"},{id:uidB,name:"B"}],authorize,onChange:(map,ready)=>{readerState={map,ready}},onError:e=>errors.push(e)});
 await feed.start();await until(()=>readerState?.ready);assert.equal(readerState.map.get(uidA).id,latest.id);
 await assertFails(sdk.updateDoc(sdk.doc(dbB,"rooms",roomId,"readers",uidA),{lastId:ack.id}));
 await timeline.restart();await until(()=>timeline.state().ready);assert.equal(timeline.state().confirmed.id,latest.id);
 assert.deepEqual(errors,[]);
 }finally{feed?.close();timeline?.close();adapter?.close();core.close();await env.cleanup()}
});
