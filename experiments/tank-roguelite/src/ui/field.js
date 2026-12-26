'use strict';
const {objectsFor,targetMarkup,anchorAt,nearbyMines,panelBounds,dockBounds,hqBounds}=require('./map.js');
const {scrapMark,escape}=require('./dom.js');
const {renderObjectMenu,barricadePreview,previewText,healthForecast,isBaseHealth}=require('./workshop.js');
const {guideCard}=require('./onboarding.js');
const {icon,badge}=require('./art.js');
const {UPGRADE_EFFECTS}=require('../content/weapons.js');
const {drawBoard}=require('./board.js');
const {trialFrame}=require('./trial.js');
const {weaponStats}=require('../domain/battle/weapons.js');

function weaponForecast({type,upgrades}){
  const gun=weaponStats({world:{time:0},weapons:{preview:{type,upgrades,lastAttackAt:0}}},{weaponId:'preview'});
  const fmt=n=>String(+n.toFixed(2)).replace('.',',');
  const effect=upgrades.includes('opening-shot')?
    fmt(gun.damage*UPGRADE_EFFECTS.openingShot)+' урона после паузы в '+fmt(UPGRADE_EFFECTS.openingRest)+' с':
    {flame:'Бьёт по площади перед собой',cannon:'Бьёт по одной цели',mg:'Автоогонь по ближайшей цели',tesla:'Третье попадание оглушает на 2 с'}[type];
  return `<div class="weapon-preview">${badge(type)}<b>${gun.label}</b>
    <span>${fmt(gun.damage*(gun.pellets||1))} урона каждые ${fmt(gun.cooldown)} с</span><small>${effect}</small></div>`;
}

function createField(root,onPreview){
  const get=selector=>root.querySelector(selector);
  const frame=get('.board-frame'),canvas=get('canvas'),targets=get('[data-role="targets"]');
  const popup=get('[data-role="popup"]'),guide=get('[data-role="guide"]'),veil=get('.veil');
  const box=get('.popup-content'),area=get('.arena');
  const hint=root.ownerDocument.createElement('div');
  hint.className='field-preview';hint.hidden=true;hint.setAttribute('role','status');popup.append(hint);
  let view,items=[],signature='',id='',preview=null,command=null;
  let armed=null,tipId='',hovered='',trigger=null,dimensions='',page='',weapon='',placing=false;
  const stack=[];
  let pinned=null,displayed=null,keepBase=false;
  let trialSecondary=false,trial=null,trialKey='',lastFire=-Infinity,fireButton=null,readyAt=0;
  const previews=new Map();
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
    const docked=box.classList.contains('field-dock');
    const size={width:area.clientWidth,height:area.clientHeight};
    const a=point(items.find(o=>o.id===id));
    const player=point(view.run.world.player);
    const bounds=!docked?panelBounds(a,size):id==='base'?hqBounds(player,a,size):dockBounds(player,size);
    box.style.width=bounds.width+'px';box.style.maxHeight=bounds.maxHeight+'px';
    position(box,{x:bounds.left,y:bounds.bottom?area.clientHeight-box.offsetHeight-10:bounds.top});
    if(trial){
      positionTrial();
      revealTarget(box.querySelector('[data-trial-index][aria-pressed=true]'));
    }
    locateHint();
  }
  function locateHint(){
    if(hint.hidden)return;
    const a=point(items.find(o=>o.id===id));
    const gap=a.r+12,w=hint.offsetWidth,h=hint.offsetHeight;
    const below=box.offsetTop<a.y&&box.offsetTop+box.offsetHeight<=a.y;
    const side=a.x<box.offsetLeft||a.x>box.offsetLeft+box.offsetWidth;
    const left=side&&a.x>box.offsetLeft?box.offsetLeft+box.offsetWidth+8:8;
    const right=side&&a.x<box.offsetLeft?box.offsetLeft-8:area.clientWidth-8;
    const freeTop=side&&hint.querySelector('.weapon-preview');
    const top=freeTop?box.offsetTop:(below||a.y<gap+h+10?a.y+gap:a.y-gap-h);
    position(hint,{x:Math.max(left,Math.min(right-w,a.x-w/2)),y:Math.min(area.clientHeight-h-8,top)});
  }
  function clearPreview(force=false){
    if(!force&&(armed||page==='barricade'))return;
    armed?.classList.remove('confirm-touch');armed=null;
    if(isBaseHealth(command)&&!force)updateMeter();
    preview=null;command=null;displayed=null;hint.hidden=true;
    trigger?.classList.remove('mine-preview');
    box.querySelector('.after')?.remove();
    if(!force&&pinned)previewAction(pinned);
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
    pinned=null;trial=null;fireButton=null;previews.clear();
    box.classList.remove('field-dock','gunline','hq-dock');
    clearPreview(true);hovered='';box.replaceChildren();box.hidden=true;
    box.style.width='';box.style.maxHeight='';
    trigger?.setAttribute('aria-expanded','false');
    targets.classList.remove('placing');
    for(const el of targets.querySelectorAll('.eligible'))el.classList.remove('eligible');
  }
  function close(restoreFocus=false){
    reset();id='';page='';placing=false;stack.length=0;popup.hidden=true;
    lastFire=-Infinity;readyAt=0;trialKey='';trialSecondary=false;
    if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});
    trigger=null;
  }
  function back(keyboard=true){
    const details=box.querySelector('.trial-dock details[open]');
    if(details){details.open=false;focusInside(details.querySelector('summary'));return;}
    if(!stack.length){close(true);return;}
    const entry=stack.pop();
    show(entry.id,entry.page,entry.weapon,false);
    if(keyboard){
      const last=placing?target(entry.destination):[...popup.querySelectorAll('button')].find(el=>entry.key&&el.dataset[entry.key]===entry.value);
      focusInside(last||popup.querySelector('button:enabled')||trigger);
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
    const html=renderObjectMenu({...view,trialSecondary},id,weapon);
    const group=root.ownerDocument.createElement('div');
    group.innerHTML=html;
    const closeKey=`<button class="close" type="button" aria-label="${stack.length?'Назад':'Закрыть'}" data-action="close-popup">${icon(stack.length?'undo':'close')}</button>`;
    if(placing){
      targets.classList.add('placing');
      for(const o of items)if(['player','base','point'].includes(o.kind)||o.kind==='wreck'&&o.type==='heavy'&&view.run.world.emplacements.filter(p=>p.kind==='point').length<2)
        target(o.id)?.classList.add('eligible');
      box.hidden=false;box.innerHTML=closeKey+'<strong>Куда установить?</strong>';
    }else if(page){
      const sub=group.querySelector(`template[data-page="${page}"]`);
      const content=page==='reserve'?renderObjectMenu(view,'reserve',weapon):
        sub?.innerHTML;
      if(!content){close();return;}
      box.hidden=false;box.innerHTML=closeKey+content;
    }else{
      box.hidden=false;
      box.innerHTML=closeKey+html+nearbyMines(items,id);
      for(const key of box.querySelectorAll('button[data-object]'))key.insertAdjacentHTML('afterbegin',icon('mine'));
    }
    const gunline=box.querySelector('.trial-dock');
    const hq=box.querySelector('[data-health-actions]');
    if(gunline||hq){
      box.classList.add('field-dock',gunline?'gunline':'hq-dock');
      if(gunline){
        const saved=trialKey&&box.querySelector('[data-trial-index="'+trialKey+'"]');
        fireButton=box.querySelector('[data-trial-fire]');
        selectTrial(saved||box.querySelector('[data-trial-index]'),false);
      }
    }
    const title=box.querySelector('h3');
    if(title){
      const header=root.ownerDocument.createElement('div');
      header.className='popup-title';
      header.append(title,box.querySelector('.close'));
      box.prepend(header);
    }
    popup.setAttribute('aria-label',gunline?'Ворота и пробный выстрел':hq?'Штаб':title?.textContent||'Действия на карте');
    popup.dataset.kind=items.find(o=>o.id===id).kind;
    if(page==='equipment'||page==='secondary')pinned=box.querySelector('[data-equip-apply]:enabled');
    if(page==='barricade')changeBarricade();
    const shortcuts=box.querySelector('details');
    if(shortcuts)shortcuts.ontoggle=()=>{if(shortcuts.isConnected)locate();};
    box.scrollTop=0;locate();
    if(pinned)previewAction(pinned);
    const closeButton=box.querySelector('.close');
    let first=closeButton;
    if(placing&&keyboard)first=targets.querySelector('.eligible');
    else if(keyboard&&box.scrollHeight<=box.clientHeight){
      first=box.querySelector('[data-trial-index][aria-pressed=true],[data-trial-lane],[data-pick-weapon][aria-pressed=true],select,[data-reserve],[data-branch],[data-command]:enabled:not(.danger)');
    }
    focusInside(first||closeButton);
  }
  function tab(event){
    if(!id||event.key!=='Tab')return;
    // Map targets remain clickable. Only include them in the keyboard cycle
    // when the player explicitly chooses a destination on the map.
    const controls=placing?[...targets.querySelectorAll('.eligible')]:[];
    for(const el of box.querySelectorAll('button:enabled,select:enabled,summary,.trial-info[tabindex="0"]')){
      if(el.getClientRects().length&&win.getComputedStyle(el).visibility!=='hidden')controls.push(el);
    }
    const current=controls.indexOf(event.target);
    const next=current<0?(event.shiftKey?controls.length-1:0):
      (current+controls.length+(event.shiftKey?-1:1))%controls.length;
    event.preventDefault();
    focusInside(controls[next]);
  }
  function revealTarget(el){
    const list=el?.closest('.trial-lineup');
    if(!list||!list.clientWidth)return;
    const a=el.getBoundingClientRect(),rect=list.getBoundingClientRect();
    if(a.left<rect.left+2)list.scrollLeft+=a.left-rect.left-2;
    else if(a.right>rect.right-2)list.scrollLeft+=a.right-rect.right+2;
  }
  function focusInside(el){
    if(!el)return;
    el.focus({preventScroll:true});
    if(!box.contains(el)||el.closest('.popup-title'))return;
    if(el.classList.contains('close')){box.scrollTop=0;return;}
    const a=el.getBoundingClientRect(),b=box.getBoundingClientRect();
    revealTarget(el);
    if(a.bottom>b.bottom-6)box.scrollTop+=a.bottom-b.bottom+6;
    else{
      const limit=box.querySelector('.popup-title')?.getBoundingClientRect().bottom||b.top;
      if(a.top<limit+5)box.scrollTop-=limit+5-a.top;
    }
  }
  function open(objectId,weaponId,element,keyboard=false,section=''){
    if(placing){
      if(!element.classList.contains('eligible'))return;
      enter('equipment',weapon,objectId,keyboard);return;
    }
    close();show(objectId,section,weaponId,keyboard);
  }
  function changeWeapon(value,keyboard){
    const scroll=box.scrollTop;
    show(id,page,value,false);
    box.scrollTop=scroll;
    const current=box.querySelector('[data-pick-weapon][aria-pressed=true]');
    if(keyboard)focusInside(current);
    else current?.focus({preventScroll:true});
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
    const expanded=forecast.querySelector('details[open]');
    forecast.innerHTML=barricadePreview(preview);
    const details=forecast.querySelector('details');
    if(expanded&&details)details.open=true;
    locate();
  }
  function updateMeter(after=view.run){
    const meter=box.querySelector('[data-base-meter]');
    if(!meter)return;
    meter.innerHTML=healthForecast(view.run,after);
    box.querySelector('[data-base-scrap]').textContent=
      after===view.run?String(after.scrap):view.run.scrap+' → '+after.scrap;
  }
  function positionTrial(){
    const scale=view.arena.width/frame.clientWidth;
    trial.bounds={x:(box.offsetLeft-frame.offsetLeft)*scale,y:(box.offsetTop-frame.offsetTop)*scale,
      w:box.offsetWidth*scale,h:box.offsetHeight*scale};
    trial.frame=null;
    trial.frame=trialFrame(view,trial);
    if(fireButton){
      fireButton.disabled=!trial.frame?.aim;
      if(fireButton.disabled)fireButton.setAttribute('title','Нет места для мишени');
      else fireButton.removeAttribute('title');
    }
  }
  function selectTrial(el,focus=true){
    if(!el)return;
    trialKey=el.dataset.trialIndex;
    for(const b of box.querySelectorAll('[data-trial-index]'))b.setAttribute('aria-pressed',String(el===b));
    trial={secondary:trialSecondary,entry:view.attack.queue[Number(trialKey)],aiming:false,elapsed:null,rest:Infinity};
    if(focus){positionTrial();focusInside(el);}
  }
  function fireTrial(){
    const now=win.performance.now();
    if(!trial?.frame?.aim||now<readyAt)return;
    const cooldown=weaponStats(view.run,view.run.world.player,trial.secondary).cooldown;
    trial.rest=(now-lastFire)/1000;
    trial.elapsed=0;
    lastFire=now;readyAt=now+cooldown*1000;
    fireButton.style.setProperty('--trial-cooldown',cooldown+'s');
    fireButton.classList.remove('reloading');
    void fireButton.offsetWidth;
    fireButton.classList.add('reloading');
  }
  function changeSlot(slot){
    const secondary=slot==='secondary';
    if(trialSecondary===secondary)return;
    trialSecondary=secondary;
    lastFire=-Infinity;readyAt=0;
    show(id,page,weapon,false);
    focusInside(box.querySelector('[data-trial-slot][aria-pressed=true]'));
  }
  function changeLane(lane,keyboard){
    trialKey='';
    show('gate:'+lane,'',weapon,keyboard);
  }
  function previewAction(el){
    if(page==='barricade'||!el||!id||!popup.contains(el)||el.disabled)return;
    if(armed&&armed!==el)clearPreview(true);
    if(el===displayed)return;
    const key=el.dataset.command||el.dataset.previewCommand;
    if(!key)return;
    displayed=el;
    command=JSON.parse(key);
    const health=isBaseHealth(command);
    if(!health)updateMeter();
    // Material changes and player movement invalidate this short-lived cache.
    if(!previews.has(key)){
      const result=health?{...view.quote(command),paths:view.paths,sectors:view.sectors}:onPreview(command);
      previews.set(key,result);
    }
    preview=previews.get(key);
    trigger?.classList.toggle('mine-preview',preview.ok&&command.kind==='mine');
    hint.hidden=true;
    box.querySelector('.after')?.remove();
    if(!preview.ok)return;
    if(health)updateMeter(preview.state);
    if(command.type==='swap'||command.kind==='point'&&command.weaponId){
      hint.innerHTML=weaponForecast(preview.state.weapons[command.weaponId]);
      hint.hidden=false;locateHint();
    }
    if(armed){
      const slot=el.querySelector('.operation-title');
      slot?.insertAdjacentHTML('beforeend',`<span class="after" role="status" aria-label="${escape(previewText(preview,command,view.run))}">Подтвердить</span>`);
    }
  }
  function applyHealth(act,el){
    // The session calls render synchronously with the new snapshot.
    keepBase=true;
    try{
      if(el.dataset.command)act('workshop',{command:JSON.parse(el.dataset.command)});
      else if(isBaseHealth(view.run.history.at(-1)?.action))act('undo');
    }finally{keepBase=false;}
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
    const {x,y,r}=point(object);
    const radius=Math.max(36,r+(object.kind==='base'?24:17));
    veil.hidden=false;
    const hole=(a,b,size)=>`radial-gradient(circle ${size}px at ${a}px ${b}px,transparent 71%,#000 100%)`;
    const fx=x-frame.offsetLeft,fy=y-frame.offsetTop;
    const masks=[hole(fx,fy,radius)];
    const avoid=[view.run.world.player,view.run.world.base].map(point);
    if(tip.id==='defend'){
      const gate=point(view.arena.gates[view.attack.groups[0].lane]);
      avoid.push(gate);
      masks.push(hole(gate.x-frame.offsetLeft,gate.y-frame.offsetTop,gate.r+32));
    }
    veil.style.maskImage=masks.join(',');
    veil.style.setProperty('--x',fx+'px');veil.style.setProperty('--y',fy+'px');
    veil.style.setProperty('--size',(radius*1.6)+'px');
    const portrait=area.clientHeight-frame.clientHeight>guide.offsetHeight*2+140;
    if(portrait)position(guide,{x:(area.clientWidth-guide.offsetWidth)/2,y:frame.offsetTop+frame.clientHeight+13});
    else anchorAt(guide,x,y,radius,{top:area.clientHeight<=360?48:65,bottom:77,avoid});
  }
  function render(next,tip,blocked){
    view=next;
    const run=view.run,p=run.world.player;
    const key=[run.id,run.phase,run.wave,run.history.length,blocked,run.repairAvailable].join('/');
    if(key!==signature){
      const retain=keepBase&&id==='base'&&!blocked;
      const scroll=box.scrollTop;
      close();hideGuide();signature=key;items=blocked?[]:objectsFor(view);
      targets.innerHTML=targetMarkup(items,view.arena);
      if(retain){
        show('base','',weapon,false);
        box.scrollTop=scroll;
        focusInside(box.querySelector('[data-action=undo-health]')||box.querySelector('.close'));
      }
    }
    if(items.length){
      const player=items.find(o=>o.id==='player');
      if(player&&(player.x!==p.x||player.y!==p.y)){
        player.x=p.x;player.y=p.y;
        const el=targets.querySelector('[data-object="player"]');
        el.style.left=100*p.x/view.arena.width+'%';el.style.top=100*p.y/view.arena.height+'%';
        previews.clear();clearPreview();if(trial)locate();
      }
    }
    const size=area.clientWidth+'/'+area.clientHeight;
    if(dimensions!==size){dimensions=size;locate();}
    // Keep the ram shortcut close to HQ, but off selectable hulls. Reserve
    // the space below it for the repair panel, including on short screens.
    if(!id&&!blocked&&run.phase==='prep'&&run.wave===15){
      const key=get('.risk-key');
      if(key&&key.getAttribute('aria-expanded')!=='true'){
        const base=point(run.world.base),height=area.clientHeight;
        const bottom=height<=460?height-98:height/2+6;
        anchorAt(key,base.x,base.y,base.r,{top:64,bottom,avoid:items.filter(o=>o.kind!=='base').map(point)});
      }
    }
    highlight(id||blocked?null:tip);
    if(trial){
      const now=win.performance.now();
      if(trial.elapsed!=null)trial.elapsed=now-lastFire<1400?(now-lastFire)/1000:null;
      if(fireButton&&now>=readyAt&&fireButton.classList.contains('reloading'))fireButton.classList.remove('reloading');
      trial.aiming=!!fireButton?.matches(':hover,:focus-visible');
    }
    drawBoard(canvas,view,{preview,command,trial,guided:!!tipId,selectedId:id||hovered,selectedWeapon:command?.weaponId});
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
      if(event.type!=='enemy-killed'||(!event.miniBoss&&(!event.carrier||event.weaponType==='cannon')))continue;
      const start=point(event),prize=root.ownerDocument.createElement('span');
      prize.className='prize';prize.innerHTML=icon(event.weaponType);prize.setAttribute('aria-hidden','true');
      area.append(prize);
      const fly=(p,s)=>({transform:`translate(${p.x}px,${p.y}px) scale(${s})`});
      const arc={x:(start.x+base.x)/2,y:Math.max(28,(start.y+base.y)/2-72)};
      const animation=prize.animate([fly(start,.7),fly(arc,1.15),fly(base,.88),{...fly(base,.45),opacity:0}],{duration:930,easing:'ease-in-out'});
      animation.onfinish=()=>prize.remove();
    }
  }
  return {canvas,tab,focusInside,armTouch,selectTrial,changeSlot,changeLane,fireTrial,applyHealth,open,enter,back,close,changeWeapon,changeBarricade,render,clearPreview,previewAction,feedback,loot,
    setHover(value){hovered=value;},
    get id(){return id;},get placing(){return placing;},get trigger(){return trigger;},get tipId(){return tipId;}};
}
module.exports={createField,weaponForecast};
