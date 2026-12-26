'use strict';
const {vehicleStats}=require('../domain/battle/vehicles.js');
const {BATTLE}=require('../content/vehicles.js');
const {WEAPONS,UPGRADE_EFFECTS}=require('../content/weapons.js');
const {DEFENSES,ECONOMY}=require('../content/economy.js');
const {weaponEffect,weaponsFor}=require('../domain/run/upgrades.js');
const {escape,origin,button,scrapMark}=require('./dom.js');
const {connectionCost}=require('../domain/run/workshop.js');
const {weaponLabel,reasonLabel}=require('./model.js');
const {icon,badge}=require('./art.js');

function upgradeTargets(run,id){
  const {player,base,emplacements}=run.world;
  const points=emplacements.filter(o=>o.kind==='point'&&o.hp>0);
  if(id==='barricade')return emplacements.filter(o=>o.kind==='barricade'&&o.hp>0)
    .map(object=>({object,label:`+${Math.ceil(object.hp*UPGRADE_EFFECTS.barricade)-Math.ceil(object.hp)} HP`}));
  if(id==='turret'||id==='acceleration')return [{object:player,label:'Ваш танк'}];
  const targets=[];
  const eligible=new Set(weaponsFor(run,id));
  function add(gun,object,label){
    if(!gun||run.pendingWeapons.includes(gun.id))return;
    if(id==='retarget'&&object===player)return;
    const name=weaponLabel(gun.type);
    targets.push({object,label,weaponId:gun.id,type:gun.type,disabled:!eligible.has(gun),
      title:`${label}, ${name}, ${origin(gun)}`});
  }
  add(run.weapons[player.weaponId],player,'Ваш танк');
  add(run.weapons[base.weaponId],base,'Штаб');
  points.forEach((point,i)=>add(run.weapons[point.weaponId],point,'Турель '+(i+1)));
  if(weaponEffect(id)){
    let slot=0;
    for(const gun of Object.values(run.weapons))
      if(gun.location.kind==='reserve'&&!run.pendingWeapons.includes(gun.id))add(gun,null,'Склад '+(++slot));
  }
  return targets;
}

const number=n=>String(+n.toFixed(3)).replace('.',',');
function effectSummary(run,id,weaponId){
  const effects=UPGRADE_EFFECTS;
  const change=(label,value,multiplier)=>`<span class="upgrade-unit">${label}</span>
    <span class="upgrade-values"><b><span>Сейчас</span>${number(value)}</b><b><span>С бонусом</span>${number(value*multiplier)}</b></span>`;
  switch(id){
    case 'turret':return change('Поворот башни, рад/с',vehicleStats(run).turretTurnRate,effects.turret);
    case 'acceleration':return change('Ускорение, кл/с²',vehicleStats(run).acceleration,effects.acceleration);
    case 'range':return change('Дальность, клетки',WEAPONS[run.weapons[weaponId].type].range,effects.range);
    case 'opening-shot':return change(`Урон после ${effects.openingRest} с паузы`,WEAPONS[run.weapons[weaponId].type].damage,effects.openingShot);
    case 'retarget':return change('Смена цели, мс',BATTLE.retargetSeconds*1000,effects.retarget);
    case 'barricade':return change('Новая баррикада, HP',DEFENSES.barricade.hp,effects.barricade);
  }
}

function contourMarkup(contours,arena){
  if(!contours.length)return '';
  const shape=sector=>sector.points.map(p=>p.x.toFixed(3)+','+p.y.toFixed(3)).join(' ');
  return `<svg class="upgrade-range" aria-hidden="true" viewBox="0 0 ${arena.width} ${arena.height}">
    <polygon points="${shape(contours[1])}"/><polygon points="${shape(contours[0])}"/></svg>`;
}

// Try the nearest free rectangle at the edges of existing rings and labels.
// Positions are in frame pixels so a resize does not change the world-space preview.
function placeNear(anchor,area,size,busy,clearance=0){
  const {width:w,height:h}=size,margin=5;
  if(w>area.width-2*margin||h>area.height-2*margin)return null;
  const xs=[anchor.x-w/2,margin,area.width-w-margin],ys=[anchor.y-h/2,margin,area.height-h-margin];
  if(clearance){
    xs.push(anchor.x+clearance,anchor.x-clearance-w);
    ys.push(anchor.y+clearance,anchor.y-clearance-h);
  }
  for(const rect of busy){
    xs.push(rect.x-w-margin,rect.x+rect.width+margin);
    ys.push(rect.y-h-margin,rect.y+rect.height+margin);
  }
  let best=null,score=Infinity;
  for(const x of xs)for(const y of ys){
    if(x<margin||x+w>area.width-margin||y<margin||y+h>area.height-margin)continue;
    if(busy.some(b=>x<b.x+b.width+margin&&x+w+margin>b.x&&y<b.y+b.height+margin&&y+h+margin>b.y))continue;
    const dx=Math.abs(x+w/2-anchor.x),dy=Math.abs(y+h/2-anchor.y);
    const gap=Math.hypot(Math.max(0,dx-w/2),Math.max(0,dy-h/2));
    const cost=Math.hypot(dx,dy)+Math.max(0,clearance-gap)*2+(y<anchor.y?1:0);
    if(cost<score){score=cost;best={x,y,width:w,height:h};}
  }
  return best;
}
function panelPosition(rect,area,busy){
  const {x,y,width,height}=rect;
  if(!busy.some(b=>x<b.x+b.width+4&&x+width+4>b.x&&y<b.y+b.height+4&&y+height+4>b.y))return rect;
  return placeNear({x:x+width/2,y:y+height/2},area,rect,busy)||rect;
}

// Reserve every possible target before a card is chosen. Only a viewport
// change can affect these positions while moving between the two offers.
function placePanels(layer,{arena,run},panels){
  const area=layer.closest('.arena').getBoundingClientRect(),frame=layer.getBoundingClientRect();
  const scale=frame.width/arena.width;
  const {player,base,emplacements}=run.world;
  const busy=[player,base,...emplacements.filter(o=>o.hp>0)].map(o=>{
    const r=Math.max(14,(o.w?o.w*.74:o.r+.42)*scale);
    return {x:frame.left-area.left+o.x*scale-r,y:frame.top-area.top+o.y*scale-r,width:2*r,height:2*r};
  });
  for(const panel of panels)panel.style.translate='';
  const options=layer.closest('.arena').querySelector('.decisions.upgrade');
  options.classList.remove('split');
  const tank=busy[0],bottom=options.getBoundingClientRect().top-area.top;
  if(tank.y+tank.height+4>bottom&&Math.abs(player.x-arena.width/2)*scale<8){
    options.classList.add('split');
    options.style.setProperty('--tank-gap',Math.ceil(tank.width+24)+'px');
  }
  for(const panel of panels){
    const {left,top,width,height}=panel.getBoundingClientRect();
    if(!width||!height)continue;
    const rect={x:left-area.left,y:top-area.top,width,height};
    const spot=panelPosition(rect,area,busy);
    if(spot!==rect)panel.style.translate=(spot.x-rect.x)+'px '+(spot.y-rect.y)+'px';
    busy.push(spot);
  }
}
function arrange(layer,{arena},targets,overlays){
  const area={width:layer.clientWidth,height:layer.clientHeight},scale=area.width/arena.width;
  const markers=[...layer.querySelectorAll('.upgrade-mark')];
  const anchors=targets.filter(t=>t.object).map(({object:o})=>({x:o.x*scale,y:o.y*scale,r:Math.max(14,(o.w?o.w*.74:o.r+.42)*scale)}));
  const busy=[];
  function move(el,x,y){
    el.style.left=x+'px';el.style.top=y+'px';
  }
  function place(el,anchor,origin){
    el.hidden=false;
    const size={width:el.offsetWidth,height:el.offsetHeight};
    const rect=placeNear(anchor,area,size,busy);
    if(!rect){el.hidden=true;return false;}
    busy.push(rect);move(el,rect.x-origin.x,rect.y-origin.y);
    return true;
  }
  const holes=[];
  markers.forEach((el,i)=>{
    const a=anchors[i];
    // Clip adjacent buttons at the midpoint. Both centres remain directly clickable.
    for(const b of anchors)if(a!==b)a.r=Math.min(a.r,Math.hypot(a.x-b.x,a.y-b.y)/2);
    const {x,y,r}=a;
    el.style.width=el.style.height=r*2+'px';move(el,x-r,y-r);
    busy.push({x:x-r,y:y-r,width:r*2,height:r*2});
    if(!el.disabled)holes.push(`radial-gradient(circle ${r+5}px at ${x}px ${y}px, transparent 70%, #000 100%)`);
  });
  for(const el of layer.querySelectorAll('.upgrade-shadow,.upgrade-range'))el.style.maskImage=holes.join(',');
  const frame=layer.getBoundingClientRect();
  for(const panel of overlays){
    const {left,top,width,height}=panel.getBoundingClientRect();
    if(width&&height)busy.push({x:left-frame.left,y:top-frame.top,width,height});
  }
  markers.forEach((el,i)=>place(el.querySelector('span'),anchors[i],busy[i]));
}

function marker(t,personal,selected){
  const tag=personal?'button':'div';
  const attrs=personal?`type="button" data-upgrade-target="${escape(t.weaponId)}" aria-pressed="${selected}"${t.disabled?' disabled':''}`:'';
  const title=(t.title||t.label)+(t.disabled?', уже улучшено':'');
  return `<${tag} class="upgrade-mark" ${attrs} aria-label="${escape(title)}">
    <span>${t.type?icon(t.type):''}${escape(t.label)}${t.disabled?' ✓':''}</span></${tag}>`;
}
function reserveButton(t,selected){
  return `<button type="button" data-upgrade-target="${escape(t.weaponId)}" aria-pressed="${selected}"${t.disabled?' disabled':''}
      aria-label="${escape(t.title)}">${badge(t.type)}<span>${weaponLabel(t.type)}
      <small>${t.disabled?'Улучшено':t.label}</small></span></button>`;
}

function createUpgradePicker(root,onPreview){
  const frame=root.querySelector('.board-frame'),dock=root.querySelector('footer');
  const layer=root.ownerDocument.createElement('section');
  layer.className='upgrade-map';layer.hidden=true;layer.setAttribute('aria-label','Выбор улучшения');
  frame.append(layer);
  const info=root.ownerDocument.createElement('section');
  info.className='upgrade-info';info.hidden=true;
  dock.after(info);
  let view,card=null,selected='',teaching=false,targets=[],preview=null,dimensions='',hovered='',hint='';
  const get=selector=>root.querySelector(selector);
  const option=id=>[...dock.querySelectorAll('[data-upgrade]')].find(el=>el.dataset.upgrade===id);
  const target=id=>[...root.querySelectorAll('[data-upgrade-target]')].find(el=>el.dataset.upgradeTarget===id);
  const apply=()=>get('[data-action="apply-upgrade"]');
  const fixedPanels=[...root.querySelectorAll('.stat,.menu-key')];
  function position(){
    const {innerWidth,innerHeight}=root.ownerDocument.defaultView;
    const size=[frame.clientWidth,frame.clientHeight,innerWidth,innerHeight].join('/');
    if(size===dimensions)return;
    dimensions=size;
    const panels=[...fixedPanels,info,...dock.querySelectorAll('.upgrade-option,.upgrade-links'),dock.querySelector('.upgrade-reserve')];
    placePanels(layer,view,panels);
    arrange(layer,view,targets,panels);
  }
  function comparison(t){
    const id=card.id,{run}=view;
    const title=t?t.label+', '+weaponLabel(t.type):id==='barricade'?'Все баррикады':card.targetLabel;
    let note='';
    if(t&&!t.object)note='После установки';
    if(!targets.length){
      const wall=id==='barricade',cost=wall?ECONOMY.barricade:connectionCost(run);
      note=cost?(wall?'Постройка ':'Установка ')+scrapMark(-cost):'После установки';
    }
    return `<div class="upgrade-compare${id==='range'&&t?.object?' with-range':''}">
      <strong>${escape(title)}</strong>${effectSummary(run,id,t?.weaponId)}
      ${note?`<small>${note}</small>`:''}</div>`;
  }
  function update(){
    const {run,arena}=view,id=card?.id,personal=weaponEffect(id);
    for(const el of dock.querySelectorAll('[data-upgrade]'))el.setAttribute('aria-pressed',String(el.dataset.upgrade===id));
    targets=card?upgradeTargets(run,id):[];
    const picked=targets.find(t=>t.weaponId===selected&&!t.disabled);
    const ready=card&&(!personal||picked);
    preview=ready?onPreview({type:'upgrade',id,weaponId:selected||undefined}):null;
    const reserves=targets.filter(t=>!t.object);
    const shelf=dock.querySelector('.upgrade-reserve'),scroll=shelf.scrollLeft;
    shelf.innerHTML=reserves.map(t=>reserveButton(t,t===picked)).join('');
    shelf.scrollLeft=scroll;
    let title=teaching?'Выберите первое улучшение':'Выберите улучшение';
    let tip='Бонус останется до конца забега';
    if(view.upgradeOffers.every(o=>o.available===false)){
      title='Нет подходящих орудий';
      tip='На карте отмените разбор орудия.';
    }else if(personal){
      title='Выберите орудие';
      tip=reserves.some(t=>!t.disabled)?'На карте или на складе':'Нажмите на подсвеченную цель';
    }
    if(preview&&!preview.ok)tip=reasonLabel(preview.reason);
    hovered='';
    hint=`<strong>${icon('up')}${escape(title)}</strong><small>${escape(tip)}</small>`;
    layer.innerHTML=`<div class="upgrade-shadow"></div>
      <div class="upgrade-contours">${contourMarkup(preview?.contours||[],arena)}</div>
      <div class="upgrade-marks">${targets.filter(t=>t.object).map(t=>marker(t,personal,t===picked)).join('')}</div>`;
    info.innerHTML=`<div class="upgrade-confirm">
      <div class="upgrade-readout" role="status">${preview?.ok?comparison(picked):hint}</div>
      ${card?`<div class="upgrade-controls">
        ${button('Назад','back-upgrade',{className:'quiet',symbol:'undo'})}
        ${button('Применить','apply-upgrade',{className:'primary',symbol:'check',disabled:!preview?.ok})}</div>`:''}</div>`;
    dimensions='';position();
  }
  // Keep the actual button in the DOM while the pointer or focus moves across it.
  function hover(el){
    if(layer.hidden||!weaponEffect(card?.id)||selected)return;
    const id=el?.closest?.('[data-upgrade-target]:enabled')?.dataset.upgradeTarget||'';
    if(id===hovered)return;
    hovered=id;
    const t=targets.find(item=>item.weaponId===id);
    const contours=t&&card.id==='range'?onPreview({type:'upgrade',id:card.id,weaponId:id}).contours:[];
    get('.upgrade-contours').innerHTML=contourMarkup(contours||[],view.arena);
    info.querySelector('.upgrade-readout').innerHTML=t?comparison(t):hint;
  }
  function render(next,active,lesson){
    view=next;
    if(!active){
      if(!layer.hidden){
        layer.hidden=true;layer.replaceChildren();info.hidden=true;info.replaceChildren();
        for(const panel of fixedPanels)panel.style.translate='';
        selected='';card=null;preview=null;targets=[];
      }
      return;
    }
    if(!layer.hidden){position();return;}
    layer.hidden=false;info.hidden=false;teaching=lesson;update();
    if(dock.getBoundingClientRect().bottom>root.ownerDocument.defaultView.innerHeight)
      dock.scrollIntoView({block:'nearest',behavior:'instant'});
    dock.querySelector('[data-upgrade]:enabled,[data-action="inspect"]')?.focus({preventScroll:true});
  }
  function back(){
    if(!card)return false;
    const previous=selected,previousId=card.id;
    if(selected)selected='';else card=null;
    update();
    (previous?target(previous):option(previousId))?.focus({preventScroll:true});
    return true;
  }
  function click(el,keyboard,act){
    const data=el.dataset;
    if(data.upgrade){
      card=view.upgradeOffers.find(o=>o.id===data.upgrade&&o.available);
      selected='';update();
      if(keyboard)(preview?.ok?apply():get('[data-upgrade-target]:enabled'))?.focus({preventScroll:true});
    }else if(data.upgradeTarget){
      if(!targets.some(t=>t.weaponId===data.upgradeTarget&&!t.disabled))return true;
      selected=data.upgradeTarget;update();
      (keyboard?apply():target(selected))?.focus({preventScroll:true});
    }else if(data.action==='back-upgrade')back();
    else if(data.action==='apply-upgrade'){
      if(preview?.ok&&el===apply()&&!view.run.upgradeChosen)
        act('upgrade',{id:card.id,...(selected?{weaponId:selected}:{})});
    }else return false;
    return true;
  }
  function keydown(event){
    if(layer.hidden)return;
    if(event.repeat&&['Enter','NumpadEnter','Space'].includes(event.code)){event.preventDefault();return;}
    if(!event.code.startsWith('Arrow'))return;
    const selector=event.target.dataset.upgrade?'[data-upgrade]:enabled':'[data-upgrade-target]:enabled';
    const list=[...root.querySelectorAll(selector)];
    if(!list.length)return;
    event.preventDefault();
    const step=['ArrowLeft','ArrowUp'].includes(event.code)?-1:1;
    const index=Math.max(0,list.indexOf(event.target===apply()?target(selected):event.target));
    list[(index+step+list.length)%list.length].focus();
  }
  return {render,back,click,keydown,hover,get active(){return !layer.hidden;}};
}
module.exports={createUpgradePicker,upgradeTargets,effectSummary,placeNear,panelPosition};
