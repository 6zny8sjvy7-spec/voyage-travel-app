// Restrict gesture recognition to message bubbles and let the browser handle vertical scroll and zoom.
export function bindMessageGestures(node,{reply,menu}) {
 const win=node.ownerDocument.defaultView;
 let point=null,timer=0,suppressClick=false;
 const cancelTimer=()=>{win.clearTimeout(timer);timer=0};
 function reset(){cancelTimer();node.style.removeProperty("translate");node.removeAttribute("data-vc-swipe");point=null;}
 node.style.touchAction="pan-y pinch-zoom";
 node.addEventListener("pointerdown",event=>{
  // A second touch cancels a pending long press or swipe rather than replying during a pinch.
  if(!event.isPrimary){if(event.pointerType==="touch"&&point){suppressClick=true;reset()}return;}
  suppressClick=false;
  if(event.pointerType==="mouse"||event.button!==0||event.target.closest("a,button"))return;
  const viewport=win.visualViewport;
  const left=viewport?.offsetLeft??0,right=left+(viewport?.width??win.innerWidth);
  if(event.clientX-left<28||right-event.clientX<28)return;
  reset();
  point={id:event.pointerId,x:event.clientX,y:event.clientY,mode:"pending",distance:0};
  timer=win.setTimeout(()=>{
   if(point?.mode!=="pending")return;
   point.mode="menu";suppressClick=true;menu();
  },475);
 });
 node.addEventListener("pointermove",event=>{
  if(point?.id!==event.pointerId)return;
  const dx=event.clientX-point.x,dy=event.clientY-point.y;
  if(Math.hypot(dx,dy)>9)cancelTimer();
  if(point.mode==="pending"){
   if(Math.abs(dy)>10&&Math.abs(dy)>=Math.abs(dx)*0.60){point.mode="vertical";return}
   if(dx<-14&&-dx>Math.abs(dy)*1.75){
    point.mode="reply";
    try{node.setPointerCapture(event.pointerId)}catch{}
   }else if(dx>14)point.mode="vertical";
  }
  if(point.mode==="reply"){
   point.distance=Math.max(0,-dx);
   node.style.translate=Math.max(-57,Math.min(0,dx))+"px 0";
   node.dataset.vcSwipe=point.distance>=48?"ready":"drag";
  }
 });
 node.addEventListener("pointerup",event=>{
  if(point?.id!==event.pointerId)return;
  const activate=point.mode==="reply"&&point.distance>=48&&Math.abs(event.clientY-point.y)*1.75<point.distance;
  suppressClick=point.mode==="reply"||point.mode==="menu";
  reset();
  if(activate)reply();
 });
 node.addEventListener("pointercancel",reset);
 node.addEventListener("lostpointercapture",reset);
 node.addEventListener("pointerleave",()=>{if(point?.mode==="pending")reset()});
 node.addEventListener("contextmenu",event=>{
  if(event.target.closest("a,button"))return;
  event.preventDefault();
  if(point?.mode==="menu")return;
  reset();menu();
 });
 node.addEventListener("click",event=>{
  if(!suppressClick)return;
  suppressClick=false;event.preventDefault();event.stopImmediatePropagation();
 },true);
 return reset;
}
