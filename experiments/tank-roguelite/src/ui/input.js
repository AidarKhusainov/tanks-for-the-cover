'use strict';

const DOUBLE_PRESS_MS=420;

function viewport(width, height, arena) {
  const scale = Math.min(width / arena.width, height / arena.height);
  return {scale, x:(width-arena.width*scale)/2, y:(height-arena.height*scale)/2};
}
function worldPoint(clientX, clientY, rect, arena) {
  const fit=viewport(rect.width,rect.height,arena);
  return {x:Math.max(0,Math.min(arena.width,(clientX-rect.left-fit.x)/fit.scale)), y:Math.max(0,Math.min(arena.height,(clientY-rect.top-fit.y)/fit.scale))};
}
function movement(keys) {
  let x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  let y=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
  const length=Math.hypot(x,y); if(length>1){x/=length;y/=length;}
  return {x,y};
}
function createInput({canvas,arena,active,onPause,onStart}) {
  const doc=canvas.ownerDocument, win=doc.defaultView, keys=new Set(), listeners=[];
  let aim={x:arena().width/2,y:arena().height/2}, firing=false, tap=false;
  let startBlockedUntil=0;
  const listen=(target,type,fn)=>{target.addEventListener(type,fn);listeners.push(()=>target.removeEventListener(type,fn));};
  const clear=()=>{keys.clear();firing=false;tap=false;};
  const menuTarget=target=>/^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY|A)$/.test(target?.tagName)||target?.isContentEditable;
  listen(doc,'keydown',event=>{
    const data=event.target?.dataset;
    const lesson=data?.lesson==='goal';
    const fieldButton=data?.object||data?.reserve||lesson;
    const fromButton=(event.target?.tagName==='BUTTON'||lesson)&&(event.code==='KeyP'||fieldButton&&/^Key[WASD]$|^Arrow/.test(event.code));
    if(menuTarget(event.target)&&event.code!=='Escape'&&!fromButton)return;
    if(event.code==='Escape'||event.code==='KeyP'){event.preventDefault();if(!event.repeat){clear();onPause(event.code);}return;}
    if(!active())return;
    if((event.code==='Enter'||event.code==='NumpadEnter')&&!event.repeat&&!event.defaultPrevented){
      if(event.timeStamp<startBlockedUntil){event.preventDefault();return;}
      if(onStart?.()){event.preventDefault();clear();return;}
    }
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(event.code)){event.preventDefault();keys.add(event.code);}
  });
  listen(doc,'keyup',event=>keys.delete(event.code));
  const point=event=>{aim=worldPoint(event.clientX,event.clientY,canvas.getBoundingClientRect(),arena());};
  listen(canvas,'pointermove',point);
  listen(canvas,'pointerdown',event=>{if(event.button!==0||!active())return;point(event);firing=true;tap=true;canvas.focus?.({preventScroll:true});event.preventDefault();});
  listen(win,'pointercancel',clear);
  listen(win,'pointerup',()=>{firing=false;});
  listen(canvas,'contextmenu',event=>event.preventDefault());
  listen(win,'blur',clear);
  listen(doc,'visibilitychange',()=>{if(doc.hidden)clear();});
  function afterWorkshop(event){
    // A keyboard purchase moves focus to the field, where Enter means start.
    if(event.detail===0&&doc.activeElement===canvas)startBlockedUntil=event.timeStamp+DOUBLE_PRESS_MS;
  }
  return {afterWorkshop,getInput(){const clicked=tap;tap=false;return active()?{...movement(keys),aimX:aim.x,aimY:aim.y,fire:clicked||firing||keys.has('Space')}:{x:0,y:0,aimX:aim.x,aimY:aim.y,fire:false};},clear,destroy(){clear();listeners.forEach(remove=>remove());}};
}
module.exports={viewport,worldPoint,movement,createInput,DOUBLE_PRESS_MS};
