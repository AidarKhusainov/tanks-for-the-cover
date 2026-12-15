'use strict';
const {vehicleStats}=require('../domain/battle/vehicles.js');
const {BATTLE}=require('../content/vehicles.js');
const {WEAPONS,UPGRADE_EFFECTS}=require('../content/weapons.js');
const {DEFENSES,ECONOMY}=require('../content/economy.js');
const {weaponEffect,weaponsFor}=require('../domain/run/upgrades.js');
const {escape,origin,button}=require('./dom.js');
const {weaponLabel,reasonLabel}=require('./model.js');
const {icon}=require('./art.js');

function upgradeTargets(run,id){
  const {player,base,emplacements}=run.world;
  const points=emplacements.filter(o=>o.kind==='point'&&o.hp>0);
  if(id==='barricade')return emplacements.filter(o=>o.kind==='barricade'&&o.hp>0)
    .map(object=>({object,label:`${Math.ceil(object.hp)} → ${Math.ceil(object.hp*UPGRADE_EFFECTS.barricade)} HP`}));
  if(id==='turret'||id==='acceleration')return [{object:player,label:'Ваш танк'}];
  const targets=[];
  const eligible=new Set(weaponsFor(run,id));
  function add(gun,object,label){
    if(!gun||run.pendingWeapons.includes(gun.id))return;
    if(id==='retarget'&&object===player)return;
    const name=weaponLabel(gun.type);
    targets.push({object,label,weaponId:gun.id,type:gun.type,disabled:!eligible.has(gun),
      title:`${label} · ${name} · ${origin(gun)}`});
  }
  add(run.weapons[player.weaponId],player,'Ваш танк');
  add(run.weapons[base.weaponId],base,'Штаб');
  points.forEach((point,i)=>add(run.weapons[point.weaponId],point,'Точка '+(i+1)));
  if(weaponEffect(id)){
    let slot=0;
    for(const gun of Object.values(run.weapons))
      if(gun.location.kind==='reserve'&&!run.pendingWeapons.includes(gun.id))add(gun,null,'Резерв '+(++slot));
  }
  return targets;
}

const number=n=>String(+n.toFixed(3)).replace('.',',');
function effectSummary(run,id,weaponId){
  const effects=UPGRADE_EFFECTS;
  const change=(value,multiplier)=>number(value)+' → '+number(value*multiplier);
  switch(id){
    case 'turret':return 'Поворот '+change(vehicleStats(run).turretTurnRate,effects.turret)+' рад/с';
    case 'acceleration':return 'Ускорение '+change(vehicleStats(run).acceleration,effects.acceleration)+' кл/с²';
    case 'range':return 'Дальность '+change(WEAPONS[run.weapons[weaponId].type].range,effects.range)+' кл.';
    case 'opening-shot':return `Урон после ${effects.openingRest} с без огня `+change(WEAPONS[run.weapons[weaponId].type].damage,effects.openingShot);
    case 'retarget':return 'Смена цели '+change(BATTLE.retargetSeconds*1000,effects.retarget)+' мс';
    case 'barricade':return 'Новая баррикада '+change(DEFENSES.barricade.hp,effects.barricade)+' HP';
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
function arrange(layer,{arena,run},targets){
  const area={width:layer.clientWidth,height:layer.clientHeight},scale=area.width/arena.width;
  const markers=[...layer.querySelectorAll('.upgrade-mark')];
  const anchors=targets.filter(t=>t.object).map(({object:o})=>({x:o.x*scale,y:o.y*scale,r:Math.max(14,(o.w?o.w*.74:o.r+.42)*scale)}));
  const busy=[];
  function move(el,x,y){
    el.style.left=x+'px';el.style.top=y+'px';
  }
  function place(el,anchor,origin={x:0,y:0},clearance=0,avoid=[]){
    el.hidden=false;
    const size={width:el.offsetWidth,height:el.offsetHeight};
    const rect=avoid.length&&placeNear(anchor,area,size,busy.concat(avoid),clearance)||placeNear(anchor,area,size,busy,clearance);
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
  markers.forEach((el,i)=>place(el.querySelector('span'),anchors[i],busy[i]));
  const panel=layer.querySelector('.upgrade-confirm');
  let below=0;
  function fallback(el){
    el.hidden=false;move(el,(area.width-el.offsetWidth)/2,area.height+below+10);
    below+=el.offsetHeight+10;
  }
  const hint=layer.querySelector('.upgrade-hint');
  if(!place(hint,{x:area.width/2,y:0}))fallback(hint);
  if(panel){
    const selected=markers.findIndex(el=>el.getAttribute('aria-pressed')==='true');
    const single=anchors.length===1&&!markers[0].dataset.upgradeTarget;
    const anchor=anchors[selected]||(single?anchors[0]:{x:area.width/2,y:area.height});
    const nearEdge=(selected>=0||single)&&(anchor.y<area.height*.33||anchor.y>area.height*.75);
    panel.classList.toggle('compact',area.width<600||nearEdge);
    const {base,player,emplacements}=run.world;
    const avoid=[base,player,...emplacements].filter(o=>!targets.some(t=>t.object===o)).map(o=>{
      const r=(o.w?o.w*.74:o.r+.42)*scale;
      return{x:o.x*scale-r,y:o.y*scale-r,width:r*2,height:r*2};
    });
    // Keep the new outer arc visible when there is room on either side.
    const clearance=layer.querySelector('.upgrade-range')?scale*5:0;
    if(!place(panel,anchor,undefined,clearance,avoid)){
      panel.classList.toggle('compact');
      if(!place(panel,anchor,undefined,clearance,avoid))fallback(panel);
    }
  }
  return below;
}

function marker(t,personal,selected){
  const tag=personal?'button':'div';
  const attrs=personal?`type="button" data-upgrade-target="${escape(t.weaponId)}" aria-pressed="${selected}"${t.disabled?' disabled':''}`:'';
  const title=(t.title||t.label)+(t.disabled?' · Уже улучшено':'');
  return `<${tag} class="upgrade-mark" ${attrs} aria-label="${escape(title)}" title="${escape(title)}">
    <span>${t.type?icon(t.type):''}${escape(t.label)}${t.disabled?' ✓':''}</span></${tag}>`;
}
function reserveButton(t,selected){
  return `<button type="button" data-upgrade-target="${escape(t.weaponId)}" aria-pressed="${selected}"${t.disabled?' disabled':''}
      aria-label="${escape(t.title)}" title="${escape(t.title)}">${icon(t.type)}<span>${weaponLabel(t.type)}
      <small>${t.disabled?'Улучшено':t.label}</small></span></button>`;
}

function createUpgradePicker(root,onPreview){
  const frame=root.querySelector('.board-frame'),dock=root.querySelector('footer');
  const layer=root.ownerDocument.createElement('section');
  layer.className='upgrade-map';layer.hidden=true;layer.setAttribute('aria-label','Выбор улучшения');
  frame.append(layer);
  let view,card=null,selected='',teaching=false,targets=[],preview=null,dimensions='',hovered='',hint='';
  const get=selector=>root.querySelector(selector);
  const option=id=>[...dock.querySelectorAll('[data-upgrade]')].find(el=>el.dataset.upgrade===id);
  const target=id=>[...root.querySelectorAll('[data-upgrade-target]')].find(el=>el.dataset.upgradeTarget===id);
  const apply=()=>get('[data-action="apply-upgrade"]');
  function position(){
    const size=frame.clientWidth+'/'+frame.clientHeight+'/'+root.ownerDocument.defaultView.innerWidth;
    if(size===dimensions)return;
    dimensions=size;
    frame.style.marginBottom=arrange(layer,view,targets)+'px';
    const panel=layer.querySelector('.upgrade-confirm');
    if(panel){
      const rect=panel.getBoundingClientRect();
      if(rect.top<0||rect.bottom>root.ownerDocument.defaultView.innerHeight)
        panel.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
  function update(){
    const {run,arena}=view,id=card?.id,personal=weaponEffect(id);
    for(const el of dock.querySelectorAll('[data-upgrade]'))el.setAttribute('aria-pressed',String(el.dataset.upgrade===id));
    targets=card?upgradeTargets(run,id):[];
    const picked=targets.find(t=>t.weaponId===selected&&!t.disabled);
    const ready=card&&(!personal||picked);
    preview=ready?onPreview({type:'upgrade',id,weaponId:selected||undefined}):null;
    const reserves=targets.filter(t=>!t.object);
    dock.querySelector('.upgrade-reserve').innerHTML=reserves.map(t=>reserveButton(t,t===picked)).join('');
    let title=teaching?'Первое улучшение · выберите бонус внизу':'Выберите один бесплатный бонус';
    let tip=teaching?'Проверьте эффект на карте. Подтвердите кнопкой «Применить».':'Бонус действует до конца забега. Esc — осмотреть карту.';
    if(!card && run.wave===8 && run.world.base.hp<=BATTLE.boss.structureDamage)
      tip=`Штаб не выдержит таран (${BATTLE.boss.structureDamage} HP). Проверьте оборону до боя.`;
    if(personal){
      title='Выберите орудие на карте'+(reserves.some(t=>!t.disabled)?' или в резерве':'');
      tip=picked&&preview?.contours?.length?'Пунктир — сейчас · зелёная линия — после улучшения':
        'Бонус остаётся на орудии при переносе. Esc — назад.';
    }else if(card){
      title=id==='retarget'?'Турели и вооружённый штаб':card.targetLabel;
      tip=id==='retarget'?'Бонус для всех нынешних и будущих установок.':
        id==='barricade'?'Бонус для всех нынешних и будущих баррикад.':'Бонус остаётся на танке при смене орудия.';
      if(!targets.length)tip='Пока нет получателей. Бонус действует на будущие постройки.';
    }
    let confirm='';
    if(preview?.ok){
      const label=picked?`${picked.label} · ${weaponLabel(picked.type)}`:card.title;
      const cost=id==='barricade'?ECONOMY.barricade:run.freeConnections?0:ECONOMY.connection;
      const note=picked&&!picked.object?'После установки':!targets.length&&cost?`Постройка · ${cost} лома`:'';
      confirm=`<div class="upgrade-confirm">
        <div role="status"><strong>${escape(label)}</strong><small>${escape(effectSummary(run,id,selected))}</small>${note?`<small>${note}</small>`:''}</div>
        ${button('Назад','back-upgrade',{className:'quiet'})}
        ${button('Применить','apply-upgrade',{className:'primary',symbol:'check'})}</div>`;
    }else if(preview)tip=reasonLabel(preview.reason);
    hovered='';
    hint=`${icon('up')}${escape(title)}<small>${escape(tip)}</small>`;
    layer.innerHTML=`<div class="upgrade-shadow"></div>
      <div class="upgrade-contours">${contourMarkup(preview?.contours||[],arena)}</div>
      <div class="upgrade-hint" role="status">${hint}</div>
      <div class="upgrade-marks">${targets.filter(t=>t.object).map(t=>marker(t,personal,t===picked)).join('')}</div>${confirm}`;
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
    const copy=t?`${t.label} · ${weaponLabel(t.type)} · ${effectSummary(view.run,card.id,id)}`:'';
    const info=contours?.length?'Пунктир — сейчас · зелёная линия — после улучшения':'Выберите орудие, чтобы подтвердить бонус.';
    get('.upgrade-hint').innerHTML=t?escape(copy)+'<small>'+escape(info)+'</small>':hint;
    dimensions='';position();
  }
  function render(next,active,lesson){
    view=next;
    if(!active){
      if(!layer.hidden){
        layer.hidden=true;layer.replaceChildren();frame.style.marginBottom='';
        selected='';card=null;preview=null;targets=[];
      }
      return;
    }
    if(!layer.hidden){position();return;}
    layer.hidden=false;teaching=lesson;update();
    if(dock.getBoundingClientRect().bottom>root.ownerDocument.defaultView.innerHeight)
      dock.scrollIntoView({block:'nearest',behavior:'instant'});
    dock.querySelector('[data-upgrade]:enabled,[data-action="inspect"]')?.focus({preventScroll:true});
  }
  function back(){
    if(!card)return false;
    const previous=selected,previousId=card.id;
    if(selected)selected='';else card=null;
    update();
    (previous?target(previous):option(previousId))?.focus();
    return true;
  }
  function click(el,keyboard,act){
    const data=el.dataset;
    if(data.upgrade){
      card=view.upgradeOffers.find(o=>o.id===data.upgrade&&o.available);
      selected='';update();
      if(keyboard)(apply()||get('[data-upgrade-target]:enabled'))?.focus();
    }else if(data.upgradeTarget){
      if(!targets.some(t=>t.weaponId===data.upgradeTarget&&!t.disabled))return true;
      selected=data.upgradeTarget;update();
      (keyboard?apply():target(selected))?.focus({preventScroll:!keyboard});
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
module.exports={createUpgradePicker,upgradeTargets,effectSummary,placeNear};
