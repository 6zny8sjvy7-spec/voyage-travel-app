// Run only against a local Firestore emulator. Never connect to the production project.
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,query,limit,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp,Timestamp} from "firebase/firestore";
test("VOYAGE isolated rules acceptance matrix",async t=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error("LOCAL_EMULATOR_REQUIRED");
 const env=await initializeTestEnvironment({projectId:"demo-voyage-chat-rules",firestore:{rules:readFileSync(new URL("./firestore.rules.draft",import.meta.url),"utf8")}});
 try{
 const room="test-room",other="other-room",a="vc_"+"a".repeat(64),b="vc_"+"b".repeat(64),until=Math.floor(Date.now()/1000)+600;
 const claims={chat_room:room,chat_name:"A",chat_until:until};
 const A=env.authenticatedContext(a,claims).firestore(),B=env.authenticatedContext(b,{...claims,chat_name:"B"}).firestore();
 const anon=env.unauthenticatedContext().firestore(),expired=env.authenticatedContext(a,{...claims,chat_until:until-1200}).firestore(),wrong=env.authenticatedContext(a,{...claims,chat_room:other}).firestore();
 const msg=(db,id="m1",r=room)=>doc(db,"rooms",r,"messages",id),reader=(db,id=a)=>doc(db,"rooms",room,"readers",id);
 const payload=(id="m1",extra={})=>({id,roomId:room,senderId:a,displayName:"A",text:"文字 😊 https://example.com",replyTo:null,serverTime:serverTimestamp(),...extra});
 await t.test("valid member sends plain text",()=>assertSucceeds(setDoc(msg(A),payload())));
 await t.test("valid other member reads",()=>assertSucceeds(getDoc(msg(B))));
 await t.test("anonymous denied",()=>assertFails(getDoc(msg(anon))));
 await t.test("expired denied",()=>assertFails(getDoc(msg(expired))));
 await t.test("wrong room denied",()=>assertFails(getDoc(msg(wrong))));
 await t.test("sender spoof denied",()=>assertFails(setDoc(msg(A,"m2"),payload("m2",{senderId:b}))));
 await t.test("name spoof denied",()=>assertFails(setDoc(msg(A,"m2"),payload("m2",{displayName:"B"}))));
 await t.test("extra field denied",()=>assertFails(setDoc(msg(A,"m2"),payload("m2",{html:"<b>x</b>"}))));
 await t.test("blank denied",()=>assertFails(setDoc(msg(A,"m2"),payload("m2",{text:"   "}))));
 await t.test("oversize denied at client limit",()=>assertFails(setDoc(msg(A,"m2"),payload("m2",{text:"x".repeat(2001)}))));
 await t.test("maximum valid text allowed",()=>assertSucceeds(setDoc(msg(A,"max-text"),payload("max-text",{text:"x".repeat(2000)}))));
 await t.test("cross-room create denied",()=>assertFails(setDoc(msg(A,"m2",other),payload("m2",{roomId:other}))));
 await t.test("overwrite denied",()=>assertFails(updateDoc(msg(A),{text:"changed"})));
 const edit=(revision,text="已編輯",retracted=false)=>({revision,text,retracted,changedAt:serverTimestamp()});
 await t.test("other member cannot edit or retract",async()=>{
  await assertFails(updateDoc(msg(B),edit(1)));
  await assertFails(updateDoc(msg(B),edit(1,"",true)));
 });
 await t.test("owner can edit without moving timeline or changing sender",async()=>{
  const old=(await getDoc(msg(A))).data();
  await assertFails(updateDoc(msg(A),{...edit(1),senderId:b}));
  await assertSucceeds(updateDoc(msg(A),edit(1)));
  const after=(await getDoc(msg(B))).data();
  if(after.text!=="已編輯"||!after.serverTime.isEqual(old.serverTime)||after.senderId!==old.senderId)throw Error("message identity changed");
  await assertFails(updateDoc(msg(A),edit(1,"stale")));
 });
 await t.test("retract blanks text and forbids resurrection",async()=>{
  await assertFails(updateDoc(msg(A),edit(2,"not empty",true)));
  await assertSucceeds(updateDoc(msg(A),edit(2,"",true)));
  const after=(await getDoc(msg(B))).data();
  if(after.text!==""||after.retracted!==true)throw Error("not retracted");
  await assertFails(updateDoc(msg(A),edit(3,"old content")));
 });
 await t.test("delete denied",()=>assertFails(deleteDoc(msg(A))));
 await t.test("bounded history allowed",()=>assertSucceeds(getDocs(query(collection(A,"rooms",room,"messages"),limit(30)))));
 await t.test("unbounded history denied",()=>assertFails(getDocs(collection(A,"rooms",room,"messages"))));
 const at=(await getDoc(msg(A))).data().serverTime;
 await t.test("own read cursor allowed",()=>assertSucceeds(setDoc(reader(A),{lastId:"m1",lastAt:at})));
 await t.test("other reader write denied",()=>assertFails(setDoc(reader(A,b),{lastId:"m1",lastAt:at})));
 await t.test("invented timestamp denied",()=>assertFails(setDoc(reader(A),{lastId:"m1",lastAt:Timestamp.fromMillis(at.toMillis()-10000)})));
 await t.test("missing target denied",()=>assertFails(setDoc(reader(A),{lastId:"missing",lastAt:at})));
 await t.test("reader list allowed",()=>assertSucceeds(getDocs(query(collection(B,"rooms",room,"readers"),limit(30)))));
 await t.test("unrelated collections denied",()=>assertFails(getDoc(doc(A,"private","anything"))));
 }finally{await env.cleanup()}
});
