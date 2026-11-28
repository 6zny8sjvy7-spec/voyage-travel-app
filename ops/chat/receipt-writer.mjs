// Isolated draft. Firestore reader rules and actual room authorization must be validated before integration.
// One document per room/member; transaction rejects regression and fabricated target. Never store per-message receipts.
export function createReceiptWriter({sdk,db,roomId,uid,authorize}){
 const ok=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
 if(!ok(roomId)||!ok(uid)||typeof authorize!=="function")throw Error("CHAT_RECEIPT_CONTEXT");
 const ref=sdk.doc(db,"rooms",roomId,"readers",uid);
 const convert=(id,ts)=>{const at=ts&&Number.isInteger(ts.seconds)&&Number.isInteger(ts.nanoseconds)?ts.seconds*1000000+Math.floor(ts.nanoseconds/1000):NaN;if(!ok(id)||!Number.isSafeInteger(at)||at<0)throw Error("CHAT_RECEIPT_INVALID");return {id,at}};
 const cmp=(a,b)=>a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0);
 return async cursor=>{
  if(!ok(cursor?.id)||!Number.isSafeInteger(cursor.at)||cursor.at<0)throw Error("CHAT_RECEIPT_INVALID");
  await authorize({roomId,uid});
  const target=sdk.doc(db,"rooms",roomId,"messages",cursor.id);
  await sdk.runTransaction(db,async tx=>{
   const prior=await tx.get(ref);
   if(prior.exists()){const p=prior.data();if(cmp(convert(p.lastId,p.lastAt),cursor)>=0)return}
   const msg=await tx.get(target);
   if(!msg.exists())throw Error("CHAT_RECEIPT_TARGET_MISSING");
   const d=msg.data();
   if(d.roomId!==roomId||d.id!==cursor.id||cmp(convert(d.id,d.serverTime),cursor)!==0)throw Error("CHAT_RECEIPT_TARGET_INVALID");
   tx.set(ref,{lastId:cursor.id,lastAt:d.serverTime});
  });
  await authorize({roomId,uid});
  const confirmed=await sdk.getDocFromServer(ref);
  if(!confirmed.exists()||confirmed.metadata?.fromCache||confirmed.metadata?.hasPendingWrites)throw Error("CHAT_RECEIPT_ACK_REQUIRED");
  const x=confirmed.data(),result=convert(x.lastId,x.lastAt);
  if(cmp(result,cursor)<0)throw Error("CHAT_RECEIPT_ACK_REQUIRED");return result;
 };
}
