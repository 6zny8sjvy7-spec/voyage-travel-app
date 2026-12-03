// A stationary hold opens the menu on release; holding then swiping left replies once.
export function bindMessageGestures(node,{reply,menu}) {
 const win=node.ownerDocument.defaultView;
 let point=null,timer=0,suppressClick=false,lastTouch=-Infinity;
 const cancelTimer=()=>{win.clearTimeout(timer);timer=0};
 function reset(){cancelTimer();node.style.removeProperty("translate");node.removeAttribute("data-vc-swipe");point=null;}
 const interactive=event=>event.target.closest("a,button");
 node.style.touchAction="pan-y pinch-zoom";
 node.style.userSelect="none";node.style.webkitUserSelect="none";node.style.webkitTouchCallout="none";
 node.tabIndex=0;node.setAttribute("aria-label","訊息，長按或按 Enter 開啟操作，向左滑回覆");
 node.addEventListener("pointerdown",event=>{
  if(!event.isPrimary){if(event.pointerType==="touch"&&point){suppressClick=true;reset()}return}
  suppressClick=false;
  if(event.pointerType==="mouse"||event.button!==0||interactive(event))return;
  lastTouch=Date.now();
  const viewport=win.visualViewport,left=viewport?.offsetLeft??0,right=left+(viewport?.width??win.innerWidth);
  // Reserve the native screen edge; do not reject the whole left-aligned bubble.
  if(event.clientX-left<20||right-event.clientX<20)return;
  reset();point={id:event.pointerId,x:event.clientX,y:event.clientY,mode:"pending",distance:0,held:false};
  timer=win.setTimeout(()=>{if(point?.mode==="pending")point.held=true},475);
 });
 node.addEventListener("pointermove",event=>{
  if(point?.id!==event.pointerId)return;
  const dx=event.clientX-point.x,dy=event.clientY-point.y;
  if(Math.hypot(dx,dy)>9){cancelTimer();point.held=false}
  if(point.mode==="pending"){
   if(Math.abs(dy)>10&&Math.abs(dy)>=Math.abs(dx)*0.60){point.mode="vertical";return}
   if(dx<-12&&-dx>Math.abs(dy)*1.75){point.mode="reply";try{node.setPointerCapture(event.pointerId)}catch{}}
   else if(dx>14)point.mode="vertical";
  }
  if(point.mode==="reply"){point.distance=Math.max(0,-dx);node.style.translate=Math.max(-48,Math.min(0,dx))+"px 0";node.dataset.vcSwipe=point.distance>=36?"ready":"drag"}
 });
 node.addEventListener("pointerup",event=>{
  if(point?.id!==event.pointerId)return;
  const dx=event.clientX-point.x,dy=event.clientY-point.y;
  const activate=point.mode==="reply"&&dx<=-36&&-dx>Math.abs(dy)*1.75;
  const hold=point.mode==="pending"&&point.held&&Math.hypot(dx,dy)<=9;
  suppressClick=activate||hold||point.mode==="reply";lastTouch=Date.now();reset();
  if(activate)reply();else if(hold)menu();
 });
 node.addEventListener("pointercancel",reset);
 node.addEventListener("lostpointercapture",reset);
 node.addEventListener("contextmenu",event=>{
  if(interactive(event))return;event.preventDefault();
  // iOS may dispatch contextmenu before the finger has lifted. Do not interrupt a swipe.
  if(point||Date.now()-lastTouch<1000)return;
  reset();menu();
 });
 node.addEventListener("keydown",event=>{
  if(interactive(event)||event.target!==node)return;
  if(event.key==="Enter"||event.key===" "||event.key==="ContextMenu"||(event.shiftKey&&event.key==="F10")){event.preventDefault();menu()}
 });
 node.addEventListener("click",event=>{
  if(suppressClick){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();return}
  if(!interactive(event)&&event.pointerType==="mouse"&&Date.now()-lastTouch>=1000)menu();
 },true);
 return reset;
}
