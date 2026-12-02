
const panel=p=>p.locator('#v1Content .voyage-collection-map');
const dist=(p,[lat,lon])=>Math.round(111200*Math.hypot(p.lat-lat,(p.lon-lon)*Math.cos(lat*Math.PI/180)));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const reportPath=artifacts+'/five-results.json';
const save=()=>writeFile(reportPath,JSON.stringify(records,null,2));
try{
 const setup=await local(origin+'/qa/seed',{method:'POST',headers:{'Content-Type':'application/json','X-Voyage-QA':'isolated'},body:JSON.stringify({id:cloud,owner:'qa-a',version:1,payload:places[0]})});
 assert.equal(setup.status,200);
 const {page:a}=await browserContext(0),{page:c}=await browserContext(1);
 const db=new DatabaseSync(process.env.VOYAGE_LOCATION_DB,{readOnly:true});
 const byUrl=db.prepare("SELECT result,attempts,next_attempt FROM location_jobs WHERE country='TH' AND url=?");
 for(const [i,item] of finalFive.five.entries()){
   const label=item.name, row={name:label,list:item.list,created:false,request:false,peer:false,marker:false,bright:false,passed:false};
   let trace=[];
   try{
     await show(a,item.list); await show(c,item.list);
     const request=a.waitForResponse(r=>r.url().endsWith('/qa/locate')&&r.request().postDataJSON()?.url===item.url,{timeout:90000}).then(async r=>({http:r.status(),body:await r.json()})).catch(e=>({error:e.message.split('\n')[0]}));
     await newItem(a,label,item.url,item.list);
     row.created=true;
     const response=await request;
     row.request=!!response.http;
     row.http=response.http;
     let outcome=response.body;
     const expiry=Date.now()+95000;
     do{
       const found=byUrl.get(item.url);
       if(found)outcome={...JSON.parse(found.result),attempts:found.attempts,final:found.next_attempt===null};
       if(outcome?.status==='located'||outcome?.final||!row.request)break;
       await sleep(350);
     }while(Date.now()<expiry);
     row.status=outcome?.status||'no-result';row.reason=outcome?.reason||response.error||null;row.attempts=outcome?.attempts;row.final=outcome?.final;
     const parsed=await inspectMapLink(item.url);
     row.redirectDestination=parsed.status==='place';
     row.explicitDestination=parsed.explicitDestination===true;
     row.parseReason=parsed.reason||null;
     row.ui=await waitBadge(a,label,item.list,row.status==='located'?'located':undefined);
     row.peer=(await waitBadge(c,label,item.list,row.status==='located'?'located':undefined))===row.ui;
     row.bright=await panel(a).locator('[data-basemap=bright]').waitFor({timeout:25000}).then(()=>true,()=>false);
     if(outcome?.status==='located'&&outcome.place){
       row.coordinateSource=outcome.place.source;
       row.previewOnly=outcome.previewOnly===true;
       row.enrichment=outcome.place.enrichment;
       row.referenceDistanceM=dist(outcome.place,item.reference);
       row.exactDestination=!!parsed.point&&outcome.place.lat===parsed.point.lat&&outcome.place.lon===parsed.point.lon;
       row.exactRendered=true;
       row.details=true;
       row.level=outcome.place.level;
       const id=await a.evaluate(({label,list})=>window.VoyageUI.current()[list==='foods'?'foodWishlist':'ideaPlaces'].find(x=>x.name===label).id,{label,list:item.list});
       for(const page of [a,c]){
         await badge(page,label,item.list).click();
         const pin=panel(page).locator('[data-pin~="'+id+'"]');
         await pin.waitFor({state:'visible',timeout:20000});
         const point=JSON.parse(await pin.getAttribute('data-qa-lng-lat'));
         row.exactRendered=row.exactRendered&&!!parsed.point&&point[0]===parsed.point.lon&&point[1]===parsed.point.lat;
         await pin.click();
         const details=panel(page).locator('.voyage-location-detail');
         assert.equal(await details.locator('h4').textContent(),label);
         assert.equal(await details.locator('.voyage-location-notes').textContent(),'第一行\n第二行');
         assert.equal(await details.locator('a').first().getAttribute('href'),item.url);
         assert.ok((await details.textContent()).includes('地址：'));
         row.addressAvailable=!!outcome.place.address;
       }
       row.marker=true;
       row.passed=row.marker&&row.bright&&row.peer&&row.exactDestination&&row.exactRendered&&row.details&&row.previewOnly;
     }else{
       const id=await a.evaluate(({label,list})=>window.VoyageUI.current()[list==='foods'?'foodWishlist':'ideaPlaces'].find(x=>x.name===label)?.id,{label,list:item.list});
       row.noFalsePin=!!id&&await panel(a).locator('[data-pin~="'+id+'"]').count()===0;
     }
   }catch(e){row.error=e.message.split('\n')[0];}
   try{trace=(await readFile(process.env.VOYAGE_QA_LOCATION_TRACE,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse).filter(x=>x.url===item.url).map(({url,...x})=>x);}catch{}
   row.stages=trace;
   records.blind.push(row);
   console.log('LIVE_RESULT '+JSON.stringify(row));
   await save();
 }
 for(const tab of ['foods','ideas']){
  await show(a,tab);
  await panel(a).locator('[data-basemap=bright]').waitFor({timeout:25000});
  const samples=finalFive.five.filter(x=>x.list===tab);
  for(const item of samples)await waitBadge(a,item.name,tab,'located');
  await badge(a,samples[0].name,tab).click();
  const close=panel(a).locator('.voyage-location-detail').getByRole('button',{name:'收合'});
  if(await close.isVisible())await close.click();
  const zoom=panel(a).locator('.maplibregl-ctrl-zoom-out');
  for(let i=0;i<4;i++){if(await zoom.isEnabled()){await zoom.click();await sleep(380);}}
  await sleep(1500);
  await panel(a).scrollIntoViewIfNeeded();
  await bitmap('appearance-'+tab+'-overview',a);
  await panel(a).screenshot({path:artifacts+'/map-'+tab+'-overview.png'});
  await badge(a,samples[0].name,tab).click();
  await sleep(900);
  await panel(a).scrollIntoViewIfNeeded();
  await bitmap('appearance-'+tab+'-detail',a);
  await panel(a).screenshot({path:artifacts+'/map-'+tab+'-detail.png'});
 }
 db.close();
}catch(e){records.fatal=e.message;console.log('FATAL '+e.message);}
finally{
 records.passed=records.blind.filter(x=>x.passed).length;records.total=5;
 await save();
 await b.close();
 console.log('LIVE_SUMMARY '+JSON.stringify({passed:records.passed,total:5,fatal:records.fatal,assets:records.net}));
 if(records.passed!==5)process.exitCode=1;
}
