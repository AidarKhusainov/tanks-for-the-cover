'use strict';
const {objectsFor,targetMarkup,anchorAt,nearbyMines}=require('./map.js');
const {mineReach}=require('../domain/battle/defenses.js');
const {DEFENSES}=require('../content/economy.js');
const {ENEMIES}=require('../content/vehicles.js');
const {renderObjectMenu,previewText}=require('./workshop.js');
const {guideCard}=require('./onboarding.js');
const {icon}=require('./art.js');
const {drawBoard}=require('./board.js');

function createField(root,onPreview){
  const get=selector=>root.querySelector(selector);
  const frame=get('.board-frame'),canvas=get('canvas'),targets=get('[data-role="targets"]');
  const popup=get('[data-role="popup"]'),guide=get('[data-role="guide"]'),veil=get('.veil');
  const previewBox=get('[data-role="preview"]');
  let view,items=[],signature='',id='',preview=null,command=null;
  let tipId='',hovered='',trigger=null;
  function clearPreview(){
    preview=null;command=null;previewBox.hidden=true;
    trigger?.classList.remove('mine-preview');
  }
  function hideGuide(){
    tipId='';guide.hidden=true;guide.replaceChildren();veil.hidden=true;
    get('.guided')?.classList.remove('guided');
  }
  function close(restoreFocus=false){
    clearPreview();id='';hovered='';popup.hidden=true;
    trigger?.setAttribute('aria-expanded','false');
    if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});
    trigger=null;
  }
  function open(objectId,weaponId,element,keyboard=false){
    close();hideGuide();
    const content=renderObjectMenu(view,objectId,weaponId);
    if(!content)return;
    id=objectId;
    trigger=popup.contains(element)?[...targets.children].find(el=>el.dataset.object===id):element;
    trigger.setAttribute('aria-expanded','true');
    const object=items.find(a=>a.id===id);
    popup.classList.toggle('mine-menu',object?.kind==='mine'||object?.kind==='wreck'&&object.type==='medium');
    popup.innerHTML=`<div class="popup-content"><button class="close" type="button" aria-label="Закрыть" data-action="close-popup">${icon('close')}</button>${content}${nearbyMines(items,id)}</div>`;
    popup.hidden=false;positionPopup();
    if(keyboard){
      // Enter opens an inspection. Do not put initial focus on "remove".
      const first=object?.kind==='mine'?null:popup.querySelector('select,[data-command]:enabled');
      (first||popup.querySelector('button')).focus({preventScroll:true});
    }
  }
  function point(o){
    return {x:o.x*frame.clientWidth/view.arena.width,y:o.y*frame.clientHeight/view.arena.height,
      r:Math.max(18,((o.r||1.02)+.15)*frame.clientWidth/view.arena.width)};
  }
  function reserveAnchor(){
    const b=frame.getBoundingClientRect(),dock=get('.inventory').getBoundingClientRect();
    return {x:Math.max(36,dock.x+dock.width/2-b.x),y:b.height-4,r:8};
  }
  function positionPopup(){
    const o=items.find(a=>a.id===id);
    if(!o&&id!=='reserve'){close();return;}
    const {x,y,r}=o?point(o):reserveAnchor();
    const mine=o?.kind==='mine'?o:o?.kind==='wreck'&&o.type==='medium'?DEFENSES.mine:null;
    const gap=mine?Math.max(r,mineReach(mine,ENEMIES.boss)*frame.clientWidth/view.arena.width):r;
    popup.style.maxWidth=mine?Math.max(165,Math.max(x,frame.clientWidth-x)-gap-16)+'px':'';
    // Reserve room on the opposite edge before hover so the menu never moves under the pointer.
    const above=y>frame.clientHeight/2;
    const band=o?.kind==='mine'?56:frame.clientWidth<410?120:96;
    popup.style.setProperty('--menu-height',Math.max(100,frame.clientHeight-band-12)+'px');
    previewBox.classList.toggle('above',above);
    if(o)anchorAt(popup,x,y,gap,above?{top:band}:{bottom:band});
    else{
      popup.dataset.edge='bottom';popup.style.setProperty('--pin-x','40px');
      popup.style.left='6px';popup.style.top=Math.max(0,frame.clientHeight-popup.offsetHeight-10)+'px';
    }
  }
  function previewAction(el){
    if(!el||el.disabled||!id){clearPreview();return;}
    command=JSON.parse(el.dataset.command);
    preview=onPreview(command);
    trigger?.classList.toggle('mine-preview',preview.ok&&command.kind==='mine');
    previewBox.textContent=previewText(preview,command,view.run);
    previewBox.classList.toggle('refused',!preview.ok);previewBox.hidden=false;
  }
  function highlight(tip){
    if(!tip){if(tipId)hideGuide();return;}
    const object=items.find(o=>o.id===tip.target)||view.run.world.enemies.find(e=>e.id===tip.target);
    const gun=[...root.querySelectorAll('[data-reserve]')].find(el=>el.dataset.reserve===tip.target);
    if(!object&&!gun){hideGuide();return;}
    if(tipId!==tip.id){
      hideGuide();tipId=tip.id;guide.innerHTML=guideCard(tip);
      guide.dataset.step=tip.id;guide.hidden=false;
    }
    // Keep the card stable from pointerdown to click, including when the idle timer expires.
    if(tip.idle&&!guide.matches(':active'))guide.querySelector('.idle-tip').hidden=false;
    if(gun){
      gun.classList.add('guided');
      guide.style.left='6px';guide.style.top=Math.max(0,frame.clientHeight-guide.offsetHeight-10)+'px';
      guide.dataset.edge='bottom';guide.style.setProperty('--pin-x','40px');
      return;
    }
    const {x,y,r}=point(object);
    const radius=Math.max(36,r+(object.kind==='base'?24:17));
    veil.hidden=false;
    const hole=(a,b,size)=>`radial-gradient(circle ${size}px at ${a}px ${b}px,transparent 71%,#000 100%)`;
    const masks=[hole(x,y,radius)];
    if(tip.id==='defend'){
      const gate=point(view.arena.gates[view.attack.groups[0].lane]);
      masks.push(hole(gate.x,gate.y,gate.r+32));
    }
    veil.style.maskImage=masks.join(',');
    veil.style.setProperty('--x',x+'px');veil.style.setProperty('--y',y+'px');
    veil.style.setProperty('--size',(radius*1.6)+'px');
    anchorAt(guide,x,y,radius);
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
      if(player.x!==p.x||player.y!==p.y){
        player.x=p.x;player.y=p.y;
        const el=targets.querySelector('[data-object="player"]');
        el.style.left=100*p.x/view.arena.width+'%';el.style.top=100*p.y/view.arena.height+'%';
        clearPreview();
      }
    }
    if(id)positionPopup();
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
      effect.classList.add('refund');effect.textContent='+'+result.refund;
      dx=dest.x+dest.width/2-x;dy=dest.y+dest.height/2-y;
    }else effect.innerHTML=icon('check');
    root.append(effect);
    const animation=effect.animate([{transform:'translate(-50%,-50%) scale(.6)'},{opacity:1,offset:.7},
      {transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`,opacity:0}],{duration:680,easing:'ease-out'});
    animation.onfinish=()=>effect.remove();
  }
  return {canvas,open,close,render,clearPreview,previewAction,feedback,
    setHover(value){hovered=value;},
    get id(){return id;},get trigger(){return trigger;},get tipId(){return tipId;}};
}
module.exports={createField};
