'use strict';
const {workshopModel,weaponLabel,reasonLabel}=require('./model.js');
const {renderGunline}=require('./gunline.js');
const {escape,commandButton,button}=require('./dom.js');
const {descriptions}=require('../content/upgrades.js');
const {ECONOMY,DEFENSES,BLUEPRINTS}=require('../content/economy.js');
const {FINAL_WAVE}=require('../content/waves.js');
const {ENEMIES,BATTLE}=require('../content/vehicles.js');
const {WEAPONS,UPGRADE_EFFECTS}=require('../content/weapons.js');
const {mineReach,isMineHidden}=require('../domain/battle/defenses.js');
const {BARRICADE_SPEED}=require('../domain/battle/barricades.js');
const {weaponStats}=require('../domain/battle/weapons.js');
const {armorOffer,connectionCost}=require('../domain/run/workshop.js');

const price=cost=>cost?`${cost} ед. лома`:'бесплатно';
const hp=object=>`${Math.ceil(object.hp)} / ${object.maxHp} HP`;
const {icon,badge}=require('./art.js');
const heading=(title,symbol,tag='')=>`<h3 class="object-title">${badge(symbol)}<span>${escape(title)}</span>${tag}</h3>`;
const note=message=>`<p class="muted">${escape(message)}</p>`;
const stack=content=>`<div class="stack">${content}</div>`;
const number=n=>String(+n.toFixed(2)).replace('.',',');
const quantity=(n,one,two,many)=>`${number(n)} ${!Number.isInteger(n)?two:n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?two:many}`;
const cells=n=>quantity(+n.toFixed(2),'клетка','клетки','клеток');
const facts=rows=>`<dl class="object-facts">${rows.map(([title,value])=>`<dt>${escape(title)}</dt><dd>${escape(value)}</dd>`).join('')}</dl>`;
const sapperHint=run=>run.wave<BATTLE.sapper.firstWave?'':' Если на пути два поля и хотя бы пять зарядов, враг может вызвать сапёра.';
const delay=kind=>kind==='mine'?`Первый взрыв остановит Сверхтяжа. Он будет уязвим на ${number(DEFENSES.mine.extraPause)} с дольше. Следующие взрывы только наносят урон.`:
  `После тарана Сверхтяж задержится на ${number(DEFENSES.barricade.extraPause)} с дольше.`;
function mineLegend(mine){
  return `Сплошной круг для танков (${cells(mineReach(mine,ENEMIES.medium))}), пунктир для Сверхтяжа (${cells(mineReach(mine,ENEMIES.boss))}). Считается расстояние до центра машины.`;
}

function purchase(view,label,action,symbol,detail='',danger=false,equipApply=false){
  const result=view.quote(action);
  const armor=action.type==='fortify'&&action.pointId==='base';
  const reason=result.reason==='insufficient-scrap'?(armor?'Мало лома':'Не хватает лома.'):reasonLabel(result.reason);
  const move=equipApply&&result.ok;
  const command=commandButton(label,action,{artwork:symbol,danger,equipApply,cost:result.required??result.cost,refund:result.refund,
    disabled:!result.ok,detail:result.ok?(move?'':detail):reason});
  return move?command+`<p class="gun-moves">${escape(detail)}</p>`:command;
}

function health(object){
  if(!object.maxHp)return '';
  return `<div class="object-health"><span>Прочность</span><b>${hp(object)}</b>
    <div class="object-meter" aria-hidden="true"><i style="width:${100*object.hp/object.maxHp}%"></i></div></div>`;
}
function fortify(view,object){
  const {hp:gain}=armorOffer(object);
  if(object.fortified)return `<div class="health-status">${badge('armor')} Укреплено ${icon('check')}</div>`;
  return purchase(view,`Броня +${gain} HP`,{type:'fortify',pointId:object.id},'armor');
}

function targeting(view,object){
  if(!object.weaponId&&!object.builtin)return '';
  const active=!!object.skipCarriers;
  return purchase(view,active?'Стрелять по всем':'Пропускать носителей',
    {type:'skip-carriers',pointId:object.id,enabled:!active},'aim',
    active?'Сейчас носители вне обстрела.':'Сейчас под огнём все враги.');
}

function blueprints(view,object){
  const installed=id=>object.upgrades?.includes(id);
  const ids=view.run.upgrades.filter(id=>BLUEPRINTS[id]?.cost&&id.startsWith(object.kind+'-')&&
    (id!=='base-repair'||view.run.wave!==FINAL_WAVE||installed(id)));
  if(!ids.length)return '';
  const options=ids.map(upgradeId=>{
    const {title,description}=BLUEPRINTS[upgradeId];
    if(installed(upgradeId))return `<div class="health-status">${icon('check')}${escape(title)}</div>`+note(description);
    const symbol={'base-armor':'armor','base-shield':'shield','base-repair':'tool','point-slow':'barricade'}[upgradeId]||'aim';
    return purchase(view,title,{type:'install',pointId:object.id,upgradeId},symbol)+note(description);
  });
  const count=ids.filter(installed).length;
  return branch('blueprints','tool','Чертежи',heading(object.kind==='base'?'Улучшения штаба':'Улучшения турели','tool')+
    `<div class="blueprints">${options.join('')}</div>`,count+'/'+ids.length);
}

function stats(run,gun,object){
  const spec=weaponStats(run,object||{weaponId:gun.id});
  const opening=gun?.upgrades.includes('opening-shot');
  const damage=opening?WEAPONS[gun.type].damage:spec.damage;
  const rows=[['Урон',(spec.pellets>1?spec.pellets+' × ':'')+number(damage)],['Дальность',cells(spec.range)],
    [spec.capacity?'Между выстрелами':'Перезарядка',number(spec.cooldown)+' с']];
  if(opening)rows.push(['После паузы в '+number(UPGRADE_EFFECTS.openingRest)+' с',number(damage*UPGRADE_EFFECTS.openingShot)]);
  if(spec.cumulative)rows.push(['По средним и тяжёлым',spec.cumulative]);
  if(spec.heavyMultiplier)rows.push(['По тяжёлым и боссу',number(damage*spec.heavyMultiplier)]);
  if(spec.coneAngle)rows.push(['Угол обстрела',Math.round(spec.coneAngle*180/Math.PI)+'°']);
  if(spec.burnTicks)rows.push(['Ожог',number(spec.burnTicks)+' с']);
  if(spec.capacity)rows.push(['Зарядов',spec.capacity],['Перезарядка',number(spec.reload)+' с']);
  const gunLabel=gun?weaponInfo(gun):badge('mg')+'<b>Встроенный пулемёт</b>';
  return `<div class="gun-stats">${gunLabel}${facts(rows)}</div>`;
}

function sourceName(model,gun){
  const mount=model.mounts.find(m=>m.weapon?.id===gun.id);
  if(mount)return mount.title;
  return `Склад ${model.reserve.indexOf(gun)+1}`;
}
function bonuses(gun){
  return gun.upgrades.map(id=>{
    if(id==='opening-shot')return 'Первый удар';
    if(id==='range'&&gun.type==='flame')return 'Улучшенный насос';
    return descriptions[id]?.title||id;
  }).join(', ');
}
function weaponInfo(gun,location='',range=''){
  const origin=location?'трофей волны ':'Трофей волны ';
  const details=[location,gun.source?origin+gun.source.wave:'',bonuses(gun)].filter(Boolean);
  return `${badge(gun.type)}<span class="weapon-info"><b>${weaponLabel(gun.type)}</b>
    ${details.length?`<small>${escape(details.join(', '))}</small>`:''}</span>
    ${range?`<span class="weapon-reach">${icon('aim')} ${range}</span>`:''}`;
}
function gunName(gun){
  const stem=gun.source?'Трофейн':'Стартов';
  const name=['flame','mg'].includes(gun.type)?stem+'ый '+weaponLabel(gun.type).toLowerCase():stem+'ая '+(gun.type==='tesla'?'Тесла':'пушка');
  const mods=bonuses(gun);
  return name+(gun.source?' из волны '+gun.source.wave:'')+(mods?' ('+mods+')':'');
}

function moves(run,action,brief=false){
  const model=workshopModel(run),gun=run.weapons[action.weaponId];
  if(action.kind==='point'&&!gun)return 'Турель начнёт стрелять из встроенного пулемёта. Трофей можно установить позже.';
  const target=action.target;
  const site=target&&model.mounts.find(m=>m.kind===target.kind&&(!target.id||m.id===target.id));
  const destination=mount=>mount?.kind==='point'?'на '+mount.title.replace('Турель','турель'):
    mount?.kind==='base'?'на штаб':mount?.kind==='secondary'?'во второй слот Паука':
    mount?.kind==='tank'?(run.world.player.secondaryWeaponId?'в первый слот Паука':'на танк'):'на новую турель';
  const old=site?.weapon;
  const label=g=>{
    if(!model.weapons.some(other=>other!==g&&other.type===g.type))return weaponLabel(g.type);
    const name=gunName(g);
    if(model.weapons.some(other=>other!==g&&gunName(other)===name))return name+' ('+sourceName(model,g)+')';
    return name;
  };
  const free=!old&&(target?.kind==='point'||!connectionCost(run));
  const lines=[];
  if(brief&&!old&&gun.location.kind==='reserve'){
    if(free)lines.push('Установить '+destination(site)+' можно бесплатно.');
    if(!model.overflow)lines.push(model.reserve.length===1?'Склад освободится.':'На складе останется одно орудие.');
  }else if(!brief||!old||gun.type===old.type)lines.push(label(gun)+' встанет '+destination(site)+'.');
  if(old){
    const source=model.mounts.find(m=>m.weapon?.id===gun.id);
    lines.push(label(old)+(source?' перейдёт '+destination(source):' вернётся на склад')+'.');
  }
  if(!brief&&free)lines.push('Сейчас установка бесплатна.');
  if(gun.location.kind==='reserve'&&model.overflow)lines.push(old?'Обмен не освободит место на складе.':'На складе освободится одно место.');
  return lines.join('\n');
}
function removal(run,id){
  const model=workshopModel(run),gun=model.mounts.find(m=>m.id===id)?.weapon;
  if(!gun)return 'Постройка исчезнет. Лом и корпус не вернутся.';
  const count=model.reserve.length+1;
  const fallback=id==='base'?'Штаб продолжит стрелять из пулемёта. ':'';
  return `${weaponLabel(gun.type)} вернётся на склад (${count}/2).${count>2?' До старта освободите место.':''}\n`+
    `${fallback}Без возврата лома. ${id==='base'?'':'Для новой турели нужен тяжёлый корпус. '}Повторная установка — ${price(connectionCost(run))}.`;
}
function unmountHint(model,weapon){
  const count=model.reserve.length+1;
  return `${weaponLabel(weapon.type)} вернётся на склад (${count}/2). Турель продолжит стрелять из пулемёта.${count>2?' До старта освободите место.':''}`;
}
function remove(view,id,label){
  return purchase(view,label,{type:'dismantle',pointId:id},'undo',removal(view.run,id),true);
}
function installation(view,model,selectedId,target,body){
  const {run}=view;
  const choices=model.weapons.filter(g=>!run.pendingWeapons.includes(g.id)&&
    (g.location.kind==='reserve'||(target?.weapon&&target.weapon.id!==g.id)));
  if(!choices.length)return '';
  const gun=choices.find(g=>g.id===selectedId)||
    choices.find(g=>g.location.kind==='reserve'&&g.source?.wave===run.wave-1)||
    choices.find(g=>g.location.kind==='reserve')||choices[0];
  const actionFor=g=>body?{type:'build',kind:'point',wreckId:body.id,weaponId:g.id}:
    {type:'swap',weaponId:g.id,target:target.kind==='point'?{kind:'point',id:target.id}:{kind:target.kind}};
  const options=choices.map(g=>{
    const object=target?.kind==='base'?run.world.base:target?.object;
    const range=weaponStats(run,{weaponId:g.id,upgrades:object?.upgrades}).range;
    return `<button type="button" data-pick-weapon="${escape(g.id)}" aria-pressed="${g===gun}"
      data-preview-command="${escape(JSON.stringify(actionFor(g)))}">${weaponInfo(g,sourceName(model,g),cells(range))}</button>`;
  });
  const action=actionFor(gun);
  const name={mg:'пулемёт',cannon:'пушку',tesla:'Теслу',flame:'огнемёт'}[gun.type];
  const title=body?'Построить турель':'Установить '+name;
  return `<div class="weapon-list">${options.join('')}</div>`+
    purchase(view,title,action,body?'point':'swap',moves(run,action,true),false,true);
}

function branchButton(id,symbol,label,tag=''){
  return `<button type="button" class="operation" data-branch="${id}">${badge(symbol)}<span class="operation-title">${label}</span>${tag?`<b class="cost">${tag}</b>`:''}</button>`;
}
function branch(id,symbol,label,content,tag){
  return branchButton(id,symbol,label,tag)+`<template data-page="${id}">${content}</template>`;
}
function storageMenu(model){
  return heading('Склад','reserve',`<b>${model.reserve.length}/2</b>`)+
    (model.overflow?note('Склад переполнен. Разберите орудие или установите на свободное место. Обмен не освободит место.'):'')+
    (model.freeConnections&&model.reserve.length?note('Первое орудие можно поставить бесплатно.'):'')+
    (model.reserve.length?`<div class="weapon-list">${model.reserve.map(gun=>`<button type="button" data-reserve="${escape(gun.id)}">${weaponInfo(gun,sourceName(model,gun))}</button>`).join('')}</div>`:note('Склад пуст.'));
}
function reserveMenu(view,model,gun){
  if(!gun)return '';
  const swap=(kind,title)=>{
    const action={type:'swap',weaponId:gun.id,target:{kind}};
    const [move,...rest]=moves(view.run,action).split('\n');
    return purchase(view,title,action,kind==='base'?'shield':'tank',rest.join('\n')||move);
  };
  const mounts=view.run.world.player.secondaryWeaponId?swap('tank','Первое орудие')+swap('secondary','Второе орудие'):swap('tank','На танк');
  return heading(sourceName(model,gun),'reserve')+stats(view.run,gun)+
    (model.overflow?note('Склад переполнен'):'')+
    stack(button('Выбрать на карте','place-weapon',{symbol:'aim',className:'primary'})+
      purchase(view,'Разобрать',{type:'scrap-weapon',weaponId:gun.id},'salvage',gun.upgrades.length?'Улучшения пропадут.':'',true))+
    '<details><summary>Быстрая установка</summary>'+stack(mounts+swap('base','На штаб'))+'</details>';
}

function repairAmount(model){
  return Math.min(Math.floor(model.health.repair),model.scrap*ECONOMY.repairHpPerScrap);
}
function rescueRepair(run,model){
  const missing=Math.floor(BATTLE.boss.structureDamage-run.world.base.hp)+1;
  if(run.wave!==FINAL_WAVE||missing<=0||repairAmount(model)<missing)return 0;
  const unit=ECONOMY.repairHpPerScrap;
  return Math.min(repairAmount(model),Math.ceil(missing/unit)*unit);
}
function repair(view,model){
  const amount=repairAmount(model);
  const last=view.run.history.at(-1)?.action;
  const previous=last?.type==='fortify'&&last.pointId==='base'?view.run.history.at(-2)?.action:last;
  const complete=!Math.floor(model.health.repair);
  if(complete&&previous?.type!=='repair')return '';
  const fix=(n,art)=>purchase(view,`+${n} HP`,{type:'repair',amount:n},art);
  const result=complete?'Ремонт завершён':'Для ремонта нужен лом.';
  const partial=rescueRepair(view.run,model)||10;
  const row=amount?(amount>partial?fix(partial,'tool'):amount>10?fix(10,'tool'):'')+fix(amount,amount>10?'kit':'tool'):
    `<div class="health-status">${badge('tool')}${result}${complete?icon('check'):''}</div>`;
  return `<div class="repair-options">${row}</div>`;
}

const sectionSlow=Math.round((1-BARRICADE_SPEED)*100);
const sectionHint=`Ежи с проволокой замедляют лёгкие, средние танки и сапёра на ${sectionSlow}%.`;
function barricadePanel(view,body){
  const action={type:'build',kind:'barricade',wreckId:body.id,orientation:0,distribution:'split'};
  return heading('Баррикада','barricade')+
    note(sectionHint)+
    '<label class="field">Направление секций<select data-role="barricade-orientation"><option value="0">Запад — восток</option><option value="90">Север — юг</option></select></label>'+
    '<label class="field">Расположение<select data-role="barricade-distribution"><option value="split">По обе стороны</option><option value="negative">Обе к западу</option><option value="positive">Обе к востоку</option></select></label>'+
    commandButton('Построить',action,{artwork:'barricade',cost:ECONOMY.barricade,disabled:!view.quote(action).ok})+
    '<div id="barricade-forecast" data-barricade-forecast aria-live="polite"></div>';
}

function wreckMenu(view,model,body,selectedId){
  const heavy=body.type==='heavy';
  const charges=DEFENSES.mine.charges+(view.run.upgrades.includes('mine-extra')?1:0);
  const camo=view.run.upgrades.includes('mine-camo')?' Маскировка до последнего заряда.':'';
  const actions=heavy
    ?(model.mounts.filter(m=>m.kind==='point').length>=2?note('Уже стоят две турели. Сначала уберите одну.'):
      branch('equipment','point','Турель',heading('Орудие турели','point')+installation(view,model,selectedId,null,body)+
        purchase(view,'Встроенный пулемёт',{type:'build',kind:'point',wreckId:body.id},'mg','Построить турель. Трофей можно установить позже.')))
    :branch('barricade','barricade','Баррикада',barricadePanel(view,body),'−'+ECONOMY.barricade+icon('scrap'))+
      purchase(view,'Мины',{type:'build',kind:'mine',wreckId:body.id},'mine',
        `${quantity(charges,'заряд','заряда','зарядов')} по ${DEFENSES.mine.damage} урона. Проход останется открыт.${camo}`);
  const expiry=body.expiresAfterWave?note(`Исчезнет после ${body.expiresAfterWave}-й волны.`):'';
  return heading(heavy?'Тяжёлый корпус':'Средний корпус',body.type)+expiry+
    stack(actions+purchase(view,'Разобрать',{type:'scrap-wreck',wreckId:body.id},'salvage','Открыть проход',true));
}

const approach={west:'с запада',east:'с востока',north:'с севера',south:'с юга'};
const units={light:'Лёгкий',medium:'Средний',heavy:'Тяжёлый',boss:'Сверхтяж',sapper:'Сапёр'};
function gunlineMenu(view,lane,selectedId){
  if(!view.attack)return '';
  const model=workshopModel(view.run);
  const tank=model.mounts.find(m=>m.kind==='tank');
  const guns=view.run.phase==='prep'?installation(view,model,selectedId,tank):'';
  const equip=view.run.phase==='prep'&&(!!guns||!tank.weapon);
  const secondary=model.mounts.find(m=>m.kind==='secondary');
  const second=equip&&secondary?
    branchButton('secondary','swap','Второе орудие · '+weaponLabel(secondary.weapon.type)):'';
  const title=second?'Первое орудие · '+weaponLabel(tank.weapon.type):'Орудие танка';
  const page=equip?`<template data-page="equipment">${heading(title,'tank')}${second}${guns||
    note('На складе пусто. Снимите орудие со штаба или турели.')}</template>`:'';
  const extra=second?`<template data-page="secondary">${heading('Второе орудие','spider')}${installation(view,model,selectedId,secondary)}</template>`:'';
  return renderGunline(view,lane,equip)+page+extra;
}

function isBaseHealth(command){
  return command?.type==='repair'||(command?.type==='fortify'&&command.pointId==='base');
}

// Read the same quote used for the purchase. Never add the repair allowance
// to the already restored portion, and keep lost HP visible after plating.
function healthForecast(run,after=run){
  const now=Math.ceil(run.world.base.hp),base=after.world.base;
  const next=Math.ceil(base.hp),max=base.maxHp,limit=Math.min(max,next+Math.floor(after.repairAvailable));
  const lost=max-limit,share=n=>100*n/max+'%';
  const label=lost?(next===limit?lost+' HP уже не вернуть':'Можно починить до '+limit+' HP'):'';
  return `<div class="hq-readout${now!==next?' previewing':''}">
    <div><strong>${icon('hq')} Штаб</strong><b>${now!==next?now+' → ':''}${next} / ${max} HP</b></div>
    <div class="object-meter" role="img" aria-label="${next} из ${max} HP, потеряно навсегда ${lost} HP">
      <i style="width:${share(now)}"></i><i class="restored" style="width:${share(next-now)}"></i>
      <i class="lost" style="width:${share(lost)}"></i></div>
    <small>${label?icon('lock')+'<span>'+label+'</span><b>'+lost+' HP</b>':''}</small></div>`;
}

function baseControls(view,model,actions){
  const {run}=view,previous=run.history.at(-1);
  const undo=isBaseHealth(previous?.action)?
    `<button type="button" data-action="undo-health" aria-label="Отменить ${previous.action.type==='repair'?'ремонт':'укрепление'}">${icon('undo')}<span>+${previous.scrap-run.scrap}</span>${icon('scrap')}</button>`:'';
  const choices=repair(view,model);
  return `<div data-health-actions>
    <div class="hq-main"><div class="hq-strength">
      <div data-base-meter aria-live="polite">${healthForecast(run)}</div>${undo}
    </div>
    <div class="hq-repairs"><h4>${choices?icon('tool')+' Ремонт':'Лом'}<b>${icon('scrap')}<span data-base-scrap>${run.scrap}</span></b></h4>
      ${choices||'<div class="health-status">'+icon('check')+(model.health.current===model.health.max?'Штаб цел':'Ремонт недоступен')+'</div>'}
    </div></div>
    <div class="hq-tools"><div class="armor-option">${fortify(view,run.world.base)}</div>${actions}</div>
  </div>`;
}

function mountMenu(view,model,mount,selectedId){
  const {run}=view,{kind,id,weapon}=mount;
  const object=mount.object||run.world[id];
  const base=kind==='base';
  const info=heading(mount.title,base?'hq':'point')+health(object);
  const current=weapon||object.builtin?stats(run,weapon,object):'';
  if(run.phase!=='prep')return info+current;

  const actions=[];
  if(base)actions.push(branch('storage','reserve','Склад',storageMenu(model),model.reserve.length+'/2'));
  const guns=installation(view,model,selectedId,mount);
  if(guns||base&&current||weapon&&object.builtin){
    const detach=!weapon?'':base?remove(view,id,'Снять орудие'):
      object.builtin?purchase(view,'Снять орудие',{type:'unmount',pointId:id},'undo',unmountHint(model,weapon)):'';
    const option=heading(base?'Орудие штаба':'Орудие турели',base?'hq':'point')+
      (base?current:'')+guns+stack(detach+(base?targeting(view,object):''));
    const label=base&&current?weaponLabel(weapon?.type||'mg'):weapon?'Сменить орудие':'Установить орудие';
    actions.push(branch('equipment',base&&current?weapon?.type||'mg':'swap',label,option));
  }
  if(!base)actions.push(targeting(view,object));
  actions.push(blueprints(view,object));
  if(base)return baseControls(view,model,actions.join(''));
  actions.push(fortify(view,object),remove(view,id,'Демонтировать турель'));
  return info+current+stack(actions.join(''));
}
function renderObjectMenu(view,id,selectedWeaponId){
  const {run,arena}=view;
  if(!id||view.screen||run.paused||!['prep','deployment'].includes(run.phase))return '';
  if(id==='player')return gunlineMenu(view,'',selectedWeaponId);
  if(id.startsWith('gate:')){
    const lane=id.slice(5);
    return Object.hasOwn(arena.gates,lane)?gunlineMenu(view,lane,selectedWeaponId):'';
  }
  const model=workshopModel(run);
  if(id==='storage')return storageMenu(model);
  const mount=model.mounts.find(m=>m.id===id);
  if(mount)return mountMenu(view,model,mount,selectedWeaponId);
  if(run.phase!=='prep')return '';
  if(id==='reserve')return reserveMenu(view,model,model.reserve.find(g=>g.id===selectedWeaponId));
  const body=model.wrecks.find(w=>w.id===id);
  if(body)return wreckMenu(view,model,body,selectedWeaponId);
  const barricade=run.world.emplacements.find(p=>p.id===id&&p.kind==='barricade');
  if(barricade)return heading('Баррикада','barricade')+health(barricade)+
    (barricade.sections?.length?note(sectionHint):'')+note(delay('barricade'))+
    (barricade.upgrades?.includes('barrier-slow')?note('Зыбкая земля замедляет врагов на 30% в радиусе двух клеток.'):'')+
    stack(fortify(view,barricade)+remove(view,id,'Убрать баррикаду'));
  const mine=run.world.mines.find(m=>m.id===id);
  if(mine)return heading(`Мины №${run.world.mines.indexOf(mine)+1}`,'mine')+
    facts([['Заряды',`${mine.charges} из ${mine.maxCharges??DEFENSES.mine.charges}`],['Урон за въезд',mine.damage]])+
    (mine.upgrades?.includes('mine-camo')?note(isMineHidden(mine)?'Маскировка действует. Враг увидит только последний заряд.':'Маскировка снята.'):'')+
    note(mineLegend(mine))+note(delay('mine')+sapperHint(run))+stack(remove(view,id,'Убрать мины'));
  return '';
}

function barricadeDetails(result){
  const summary=[],warning=[],routes=[];
  const point=result.state.world.emplacements.at(-1);
  const access=result.access||[];
  summary.push(`В центре ${point.hp} HP. Цена ${price(result.cost)}.`);
  if(point.upgrades?.includes('barrier-slow'))summary.push(BLUEPRINTS['barrier-slow'].description);
  if(!point.sections?.length)summary.push('Места для секций нет.');
  const current=access.find(route=>route.kind==='current');
  const niche=access.find(route=>route.kind==='niche');
  if(current)summary.push(`Путь отсюда к штабу ${current.points.length?'открыт':'перекрыт'}.`);
  if(niche)summary.push(`Выезд из ниши ${niche.points.length?'открыт':'перекрыт'}.`);
  if(result.warning)warning.push(barricadeWarning(result.warning));
  const forecast=result.barricadeForecast||[];
  if(forecast.length){
    const decisions={blocked:'не проедет',breach:'пойдёт напролом',
      'clear-barricade':'пробьёт центр','clear-wreck':'расчистит проход'};
    routes.push(...forecast.map(route=>{
      const estimate=route.delay>.05?`задержится примерно на ${route.delay.toFixed(1).replace('.',',')} с`:'';
      const effect=decisions[route.decision]||estimate||
        (route.replanned?'обойдёт баррикаду':'замедлится на ежах');
      return `${units[route.type]} ${approach[route.lane]} ${effect}`;
    }));
  }else summary.push('Следующая атака обойдёт баррикаду.');
  routes.push('Пунктир показывает путь врагов. Бирюзовые линии показывают, где проедет ваш танк.');
  if(result.unaffordable)warning.push('Не хватает лома.');
  return {summary,warning,routes};
}

function barricadePreview(result){
  if(!result.ok)return note(reasonLabel(result.reason));
  const {summary,warning,routes}=barricadeDetails(result);
  return warning.map(line=>`<p class="warning">${escape(line)}</p>`).join('')+
    summary.map(note).join('')+
    '<details><summary>'+icon('compass')+' Маршруты на карте</summary>'+routes.map(note).join('')+'</details>';
}

function previewText(result,command,run){
  if(!result)return '';
  if(!result.ok)return reasonLabel(result.reason);
  const detail=[];
  if(command?.type==='skip-carriers'){
    return command.enabled?'Орудие оставит носителей вам и продолжит стрелять по остальным.':'Орудие снова будет атаковать и носителей.';
  }
  if(command?.type==='fortify'){
    const world=result.state.world;
    const object=command.pointId==='base'?world.base:world.emplacements.find(p=>p.id===command.pointId);
    detail.push(`Прочность после укрепления — ${hp(object)}. Укрепить можно один раз.`);
  }
  if(command?.kind==='barricade'){
    const {summary,warning,routes}=barricadeDetails(result);
    return [...summary,...warning,...routes].join('\n');
  }
  if(command?.kind==='mine'){
    detail.push(mineLegend(result.state.world.mines.at(-1)),delay('mine'));
  }
  if(command?.type==='install')detail.push(BLUEPRINTS[command.upgradeId].description);
  if(command?.type==='unmount') {
    const model=workshopModel(run);
    detail.push(unmountHint(model,model.mounts.find(m=>m.id===command.pointId).weapon));
  }
  if(command?.type==='dismantle')detail.push(removal(run,command.pointId));
  if(command?.type==='repair')detail.push(`Штаб получит ${command.amount} HP.`);
  if(command?.type==='swap'||command?.kind==='point')detail.push(moves(run,command));
  if(result.refund)detail.push(`Получите: ${result.refund} лома.`);
  if(result.cost)detail.push(`Цена ${price(result.cost)}.`);
  detail.push(`Остаток: ${result.state.scrap}.`);
  return detail.join(' ');
}
function barricadeWarning(reason,applied=false){
  if(reason==='bridge-blocked')return applied
    ?'Мост перекрыт. Можно начать волну.'
    :'Постройка перекроет мост. Можно строить и начать волну.';
  return applied?'Проход закрыт. Можно начать волну.':'Проход будет закрыт. Можно строить и начать волну.';
}
module.exports={healthForecast,isBaseHealth,renderObjectMenu,barricadePreview,previewText,barricadeWarning,moves,gunName,repairAmount,rescueRepair};
