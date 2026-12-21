'use strict';
const {objectsFor,targetMarkup,anchorAt,nearbyMines,ringPositions}=require('./map.js');
const {scrapMark,escape}=require('./dom.js');
const {renderObjectMenu,previewText}=require('./workshop.js');
const {guideCard}=require('./onboarding.js');
const {icon}=require('./art.js');
const {drawBoard}=require('./board.js');

function createField(root,onPreview){
  const get=selector=>root.querySelector(selector);
  const frame=get('.board-frame'),canvas=get('canvas'),targets=get('[data-role="targets"]');
  const popup=get('[data-role="popup"]'),guide=get('[data-role="guide"]'),veil=get('.veil');
  const box=get('.popup-content'),ring=get('.ring'),area=get('.arena');
  let view,items=[],signature='',id='',preview=null,command=null;
  let armed=null,tipId='',hovered='',trigger=null,dimensions='',page='',weapon='',placing=false;
  const stack=[];
  const target=id=>[...targets.children].find(el=>el.dataset.object===id);
  const win=root.ownerDocument.defaultView;
  const position=(el,p)=>{el.style.left=p.x+'px';el.style.top=p.y+'px';};
  function point(o){
    return {x:frame.offsetLeft+o.x*frame.clientWidth/view.arena.width,y:frame.offsetTop+o.y*frame.clientHeight/view.arena.height,
      r:Math.max(17,((o.r||1.02)+.15)*frame.clientWidth/view.arena.width)};
  }
  function locate(){
    if(!id)return;
    if(placing){
      // A destination can sit directly next to HQ. Use the vacant corner
      // of the wave control, keeping the entire field available for taps.
      position(box,{x:area.clientWidth-box.offsetWidth-12,y:area.clientHeight-box.offsetHeight-12});
      return;
    }
    const a=point(items.find(o=>o.id===id));
    if(page==='barricade'&&area.clientWidth>2*box.offsetWidth+96){
      const x=a.x<area.clientWidth/2?area.clientWidth-box.offsetWidth-12:12;
      const y=Math.max(66,Math.min(a.y-box.offsetHeight/2,area.clientHeight-box.offsetHeight-12));
      position(box,{x,y});
      return;
    }
    const buttons=[...ring.children],size=buttons[0]?.offsetWidth||44;
    const avoid=items.filter(o=>o.id!==id).map(point);
    if(id==='base')avoid.push({x:a.x,y:a.y+.066*frame.clientHeight+8,r:19});
    const points=ringPositions(a,{width:area.clientWidth,height:area.clientHeight},buttons.length,size,avoid);
    points.forEach((p,i)=>position(buttons[i],p));
    const reach=points.length?Math.max(...points.map(p=>Math.hypot(a.x-p.x,a.y-p.y)))+size/2+6:a.r;
    if(!box.hidden){
      const top=area.clientHeight>box.offsetHeight+92?66:6;
      anchorAt(box,a.x,a.y,reach,{top,bottom:8});
    }
  }
  function clearPreview(force=false){
    if(!force&&(armed||page==='barricade'))return;
    armed?.classList.remove('confirm-touch');armed=null;
    preview=null;command=null;
    trigger?.classList.remove('mine-preview');
    if(ring.children.length)box.hidden=true;
    box.querySelector('.after')?.remove();
  }
  function armTouch(el){
    if(armed===el)return false;
    if(page==='barricade'){
      armed=el;
      el.classList.add('confirm-touch');
      el.querySelector('.operation-title').insertAdjacentHTML('beforeend','<span class="after">Подтвердить</span>');
      return true;
    }
    clearPreview(true);armed=el;el.classList.add('confirm-touch');
    previewAction(el);return true;
  }
  function hideGuide(){
    tipId='';guide.hidden=true;guide.replaceChildren();veil.hidden=true;
  }
  function reset(){
    clearPreview(true);hovered='';ring.replaceChildren();box.replaceChildren();box.hidden=true;
    trigger?.setAttribute('aria-expanded','false');
    targets.classList.remove('placing');
    for(const el of targets.querySelectorAll('.eligible'))el.classList.remove('eligible');
  }
  function close(restoreFocus=false){
    reset();id='';page='';placing=false;stack.length=0;popup.hidden=true;
    if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});
    trigger=null;
  }
  function back(keyboard=true){
    if(!stack.length){close(keyboard);return;}
    const entry=stack.pop();
    show(entry.id,entry.page,entry.weapon,false);
    if(keyboard){
      const last=placing?target(entry.destination):[...popup.querySelectorAll('button')].find(el=>entry.key&&el.dataset[entry.key]===entry.value);
      (last||popup.querySelector('button:enabled')||trigger)?.focus({preventScroll:true});
    }
  }
  function enter(nextPage,nextWeapon=weapon,nextId=id,keyboard=false){
    const key=nextPage==='reserve'?'reserve':nextPage==='place'?'action':'branch';
    stack.push({id,page,weapon,key,destination:nextId,value:key==='reserve'?nextWeapon:key==='action'?'place-weapon':nextPage});
    show(nextId,nextPage,nextWeapon,keyboard);
  }
  function show(objectId,section,weaponId,keyboard){
    reset();hideGuide();id=objectId;page=section;weapon=weaponId;
    placing=page==='place';
    trigger=target(id);
    if(!trigger){close();return;}
    trigger.setAttribute('aria-expanded','true');
    popup.hidden=false;popup.dataset.page=page;
    const html=renderObjectMenu(view,id,weapon);
    const group=root.ownerDocument.createElement('div');
    group.innerHTML=html;
    const heading=group.querySelector('h3')?.textContent||'Действия';
    popup.setAttribute('aria-label',heading);
    const closeKey=`<button class="close" type="button" aria-label="${stack.length?'Назад':'Закрыть'}" data-action="close-popup">${icon(stack.length?'undo':'close')}</button>`;
    if(placing){
      targets.classList.add('placing');
      for(const o of items)if(['player','base','point'].includes(o.kind)||o.kind==='wreck'&&o.type==='heavy'&&view.run.world.emplacements.filter(p=>p.kind==='point').length<2)
        target(o.id)?.classList.add('eligible');
      box.hidden=false;box.innerHTML=closeKey+'<strong>Куда установить?</strong>';
    }else if(page){
      const sub=group.querySelector(`template[data-page="${page}"]`);
      const content=page==='reserve'?renderObjectMenu(view,'reserve',weapon):
        page==='info'?group.innerHTML:sub?.innerHTML;
      if(!content){close();return;}
      box.hidden=false;box.innerHTML=closeKey+content;
    }else{
      const actions=[...group.querySelectorAll('button')];
      const nearby=root.ownerDocument.createElement('div');
      nearby.innerHTML=nearbyMines(items,id);
      for(const key of nearby.children)key.insertAdjacentHTML('afterbegin',icon('mine'));
      if(actions.length||nearby.children.length){
        for(const action of [...actions,...nearby.children]){
          if(action.disabled){
            action.disabled=false;action.setAttribute('aria-disabled','true');
          }
          ring.append(action);
        }
        ring.insertAdjacentHTML('beforeend',`<button type="button" data-branch="info" aria-label="${escape(heading)} · Сведения">${icon('info')}</button>`);
      }else{
        box.hidden=false;box.innerHTML=closeKey+html;
      }
    }
    if(page==='info')box.querySelector('.stack')?.remove();
    if(page==='barricade')changeBarricade();
    const shortcuts=box.querySelector('details');
    if(shortcuts)shortcuts.ontoggle=()=>{if(shortcuts.isConnected)locate();};
    box.scrollTop=0;locate();
    if(keyboard){
      const first=placing?targets.querySelector('.eligible'):
        popup.querySelector('select,[data-reserve],[data-branch],[data-command]:enabled:not(.danger)');
      (first||popup.querySelector('button:enabled'))?.focus({preventScroll:true});
    }
  }
  function open(objectId,weaponId,element,keyboard=false,section=''){
    if(placing){
      if(!element.classList.contains('eligible'))return;
      enter('equipment',weapon,objectId,keyboard);return;
    }
    close();show(objectId,section,weaponId,keyboard);
  }
  function changeWeapon(value){
    const focus=page;
    show(id,focus,value,false);
    box.querySelector('select')?.focus({preventScroll:true});
    box.querySelector('select')?.closest('.field')?.scrollIntoView({block:'nearest',container:'nearest'});
  }
  function changeBarricade(){
    const orientation=box.querySelector('[data-role="barricade-orientation"]');
    const distribution=box.querySelector('[data-role="barricade-distribution"]');
    const build=box.querySelector('[data-command]');
    const forecast=box.querySelector('[data-barricade-forecast]');
    const rotated=orientation.value==='90';
    distribution.options[1].textContent=rotated?'Обе к северу':'Обе к западу';
    distribution.options[2].textContent=rotated?'Обе к югу':'Обе к востоку';
    armed?.classList.remove('confirm-touch');
    armed=null;
    build.querySelector('.after')?.remove();
    command={type:'build',kind:'barricade',wreckId:id,orientation:Number(orientation.value),distribution:distribution.value};
    build.dataset.command=JSON.stringify(command);
    preview=onPreview(command);
    build.disabled=!preview.ok||!!preview.unaffordable;
    build.setAttribute('aria-describedby','barricade-forecast');
    forecast.textContent=previewText(preview,command,view.run);
    forecast.classList.toggle('warning',!!preview.warning);
    locate();
  }
  function previewAction(el){
    if(page==='barricade'||!el||!id||!popup.contains(el))return;
    if(armed&&armed!==el)clearPreview(true);
    const radial=ring.contains(el);
    const action=el.dataset.command;
    if(action&&el.getAttribute('aria-disabled')!=='true'){
      command=JSON.parse(action);preview=onPreview(command);
      trigger?.classList.toggle('mine-preview',preview.ok&&command.kind==='mine');
    }else{preview=null;command=null;}
    if(radial){
      const title=el.querySelector('.operation-title')?.textContent||el.getAttribute('aria-label')||el.textContent;
      const description=el.querySelector('.consequence')?.textContent;
      box.hidden=false;
      box.innerHTML=`<strong>${escape(title)}</strong>${description?`<small>${escape(description)}</small>`:''}`;
    }
    box.querySelector('.after')?.remove();
    if(preview?.ok&&(radial||armed)){
      const message=previewText(preview,command,view.run);
      const balance=preview.refund||preview.cost?`${icon('scrap')} ${view.run.scrap} → ${preview.state.scrap}`:'';
      // Changing the size of an anchored card between two taps can move
      // a different operation under the finger. Reuse the title's slot.
      const slot=radial?box:el.querySelector('.operation-title');
      const text=radial?balance+(armed?' Нажмите ещё раз':''):'Подтвердить';
      slot.insertAdjacentHTML('beforeend',`<span class="after" role="status" aria-label="${escape(message)}">${text}</span>`);
    }
    if(radial)locate();
  }
  function highlight(tip){
    if(!tip){if(tipId)hideGuide();return;}
    const object=items.find(o=>o.id===tip.target)||view.run.world.enemies.find(e=>e.id===tip.target);
    if(!object){hideGuide();return;}
    const preparing=view.run.phase==='prep';
    if(tipId!==tip.id){
      guide.classList.toggle('lesson',preparing);
      hideGuide();tipId=tip.id;guide.innerHTML=guideCard(tip);
      guide.dataset.step=tip.id;guide.hidden=false;
    }
    // Keep the card stable from pointerdown to click, including when the idle timer expires.
    if(tip.idle&&!guide.matches(':active'))guide.querySelector('.idle-tip').hidden=false;
    const {x,y,r}=point(object);
    const radius=Math.max(36,r+(object.kind==='base'?24:17));
    veil.hidden=false;
    const hole=(a,b,size)=>`radial-gradient(circle ${size}px at ${a}px ${b}px,transparent 71%,#000 100%)`;
    const fx=x-frame.offsetLeft,fy=y-frame.offsetTop;
    const masks=[hole(fx,fy,radius)];
    if(tip.id==='defend'){
      const gate=point(view.arena.gates[view.attack.groups[0].lane]);
      masks.push(hole(gate.x-frame.offsetLeft,gate.y-frame.offsetTop,gate.r+32));
    }
    veil.style.maskImage=masks.join(',');
    veil.style.setProperty('--x',fx+'px');veil.style.setProperty('--y',fy+'px');
    veil.style.setProperty('--size',(radius*1.6)+'px');
    const portrait=area.clientHeight-frame.clientHeight>guide.offsetHeight*2+140;
    if(portrait)position(guide,{x:(area.clientWidth-guide.offsetWidth)/2,y:frame.offsetTop+frame.clientHeight+13});
    else anchorAt(guide,x,y,radius,{top:65,bottom:77});
  }
  function render(next,tip,blocked){
    view=next;
    const run=view.run,p=run.world.player;
    const key=[run.id,run.phase,run.wave,run.history.length,blocked,run.repairAvailable].join('/');
    if(key!==signature){
      close();hideGuide();signature=key;items=blocked?[]:objectsFor(view);
      targets.innerHTML=targetMarkup(items,view.arena);
    }
    if(items.length){
      const player=items.find(o=>o.id==='player');
      if(player&&(player.x!==p.x||player.y!==p.y)){
        player.x=p.x;player.y=p.y;
        const el=targets.querySelector('[data-object="player"]');
        el.style.left=100*p.x/view.arena.width+'%';el.style.top=100*p.y/view.arena.height+'%';
        clearPreview();
      }
    }
    const size=area.clientWidth+'/'+area.clientHeight;
    if(dimensions!==size){dimensions=size;locate();}
    highlight(id||blocked?null:tip);
    drawBoard(canvas,view,{preview,command,guided:!!tipId,selectedId:id||hovered,selectedWeapon:command?.weaponId});
  }
  function feedback(result){
    if(!trigger||!view||root.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const start=trigger.getBoundingClientRect();
    const effect=root.ownerDocument.createElement('span');
    const x=start.x+start.width/2,y=start.y+start.height/2;
    effect.className='applied';effect.style.left=x+'px';effect.style.top=y+'px';
    let dx=0,dy=-30;
    if(result.refund){
      const dest=get('.stat.scrap').getBoundingClientRect();
      effect.classList.add('refund');effect.innerHTML=scrapMark(result.refund);
      dx=dest.x+dest.width/2-x;dy=dest.y+dest.height/2-y;
    }else effect.innerHTML=icon('check');
    root.append(effect);
    const animation=effect.animate([{transform:'translate(-50%,-50%) scale(.6)'},{opacity:1,offset:.7},
      {transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`,opacity:0}],{duration:680,easing:'ease-out'});
    animation.onfinish=()=>effect.remove();
  }
  function loot(events){
    if(!view||win.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const base=point(view.run.world.base);
    for(const event of events){
      if(event.type!=='enemy-killed'||!event.carrier||event.weaponType==='cannon')continue;
      const start=point(event),prize=root.ownerDocument.createElement('span');
      prize.className='prize';prize.innerHTML=icon(event.weaponType);prize.setAttribute('aria-hidden','true');
      area.append(prize);
      const fly=(p,s)=>({transform:`translate(${p.x}px,${p.y}px) scale(${s})`});
      const arc={x:(start.x+base.x)/2,y:Math.max(28,(start.y+base.y)/2-72)};
      const animation=prize.animate([fly(start,.7),fly(arc,1.15),fly(base,.88),{...fly(base,.45),opacity:0}],{duration:930,easing:'ease-in-out'});
      animation.onfinish=()=>prize.remove();
    }
  }
  return {canvas,armTouch,open,enter,back,close,changeWeapon,changeBarricade,render,clearPreview,previewAction,feedback,loot,
    setHover(value){hovered=value;},
    get id(){return id;},get placing(){return placing;},get trigger(){return trigger;},get tipId(){return tipId;}};
}
module.exports={createField};
