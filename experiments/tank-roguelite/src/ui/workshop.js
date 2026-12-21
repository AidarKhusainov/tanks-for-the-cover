'use strict';
const {armorHint,workshopModel,weaponLabel,vehicleLabel,directionLabel,reasonLabel}=require('./model.js');
const {escape,commandButton,origin,button}=require('./dom.js');
const {ECONOMY,DEFENSES}=require('../content/economy.js');
const {ENEMIES,BATTLE}=require('../content/vehicles.js');
const {mineReach}=require('../domain/battle/defenses.js');
const {BARRICADE_SPEED}=require('../domain/battle/barricades.js');
const {weaponStats}=require('../domain/battle/weapons.js');
const {armorOffer,connectionCost}=require('../domain/run/workshop.js');

const price=cost=>cost?`${cost} ед. лома`:'бесплатно';
const hp=object=>`${Math.ceil(object.hp)} / ${object.maxHp} HP`;
const {icon}=require('./art.js');
const heading=(title,symbol)=>`<h3>${icon(symbol)} ${escape(title)}</h3>`;
const note=message=>`<p class="muted">${escape(message)}</p>`;
const stack=content=>`<div class="stack">${content}</div>`;
const gunUse={cannon:'Одиночный выстрел.',flame:'Бьёт по группе вблизи.',tesla:'Разряд до трёх целей.'};
const extraPause=kind=>String(DEFENSES[kind].extraPause).replace('.',',')+' с';
const sapperHint=run=>run.wave<BATTLE.sapper.firstWave?'':' Два поля на пути с суммарным запасом от пяти зарядов могут привлечь Сапёра.';
const delay=kind=>kind==='mine'?`Только первый подрыв сверхтяжа на этом поле остановит его. Уязвимость +${extraPause(kind)}. Дальше только урон.`:
  `При столкновении сверхтяж остановится на ${extraPause(kind)} дольше.`;
function mineLegend(mine){
  const radius=actor=>mineReach(mine,actor).toFixed(2).replace('.',',');
  return `До центра цели, в клетках. Танк — ${radius(ENEMIES.medium)} (сплошная), сверхтяж — ${radius(ENEMIES.boss)} (пунктир).`;
}

function purchase(view,label,action,symbol,detail='',danger=false){
  const result=view.quote(action);
  if(result.ok&&action.kind==='mine')detail+=' '+mineLegend(result.state.world.mines.at(-1));
  const reason=result.reason==='insufficient-scrap'?'Не хватает лома.':reasonLabel(result.reason);
  return commandButton(label,action,{symbol,danger,cost:result.required??result.cost,refund:result.refund,
    disabled:!result.ok,detail:result.ok?detail:reason});
}

function fortify(view,object){
  if(object.fortified)return note('Укреплено');
  const {hp:gain}=armorOffer(object);
  return purchase(view,`Укрепить +${gain} HP`,{type:'fortify',pointId:object.id},'armor',
    `Разовая броня → ${Math.ceil(object.hp+gain)} / ${object.maxHp+gain} HP`);
}

function targeting(view,object,title){
  if(!object.weaponId)return '';
  const active=!!object.skipCarriers;
  return purchase(view,active?'Стрелять по всем':'Пропускать носителей',
    {type:'skip-carriers',pointId:object.id,enabled:!active},'aim',
    title+' · сейчас '+(active?'пропускает носителей':'стреляет по всем'));
}

function stats(run,gun){
  const spec=weaponStats(run,{weaponId:gun.id});
  const number=n=>String(+n.toFixed(2)).replace('.',',');
  return `<p class="gun-stats">${icon(gun.type)} ${escape(gunName(gun))}<br>Урон ${number(spec.damage)} · дальность ${number(spec.range)} · каждые ${number(spec.cooldown)} с</p>`;
}

function sourceName(model,gun){
  const mount=model.mounts.find(m=>m.weapon?.id===gun.id);
  if(mount)return mount.title.replace('Точка','Турель');
  return `Склад ${model.reserve.indexOf(gun)+1}`;
}
function gunName(gun){
  const stem=gun.source?'Трофейн':'Стартов';
  const name=gun.type==='flame'?stem+'ый огнемёт':stem+'ая '+(gun.type==='tesla'?'Тесла':'пушка');
  const bonuses=gun.upgrades.map(id=>id==='range'?'дальность':'первый удар');
  return [name,...(gun.source?['волна '+gun.source.wave]:[]),...bonuses].join(' · ');
}

function moves(run,action){
  const model=workshopModel(run),gun=run.weapons[action.weaponId];
  const target=action.target;
  const site=target&&model.mounts.find(m=>m.kind===target.kind&&(!target.id||m.id===target.id));
  const destination=site?site.title.replace('Точка','Турель').toLowerCase():'новая турель';
  const old=site?.weapon;
  const label=g=>{
    const name=gunName(g);
    if(model.weapons.some(other=>other!==g&&gunName(other)===name))return name+' ('+sourceName(model,g)+')';
    return gun.source&&old?.source&&gun.type===old.type?[weaponLabel(g.type),...name.split(' · ').slice(1)].join(' · '):name;
  };
  const lines=[label(gun)+' → '+destination];
  if(old)lines.push(label(old)+' → '+sourceName(model,gun).toLowerCase().replace(/склад \d+/,'склад'));
  if(!old&&target?.kind!=='tank')lines.push(connectionCost(run)?
    'Подключение автоогня':'Первое подключение бесплатно · 1 → 0');
  if(gun.location.kind==='reserve'&&model.overflow)lines.push(old?'Обмен не освободит место на складе.':'На складе освободится одно место.');
  return lines.join('\n');
}
function removal(run,id){
  const model=workshopModel(run),gun=model.mounts.find(m=>m.id===id)?.weapon;
  if(!gun)return 'Постройка исчезнет. Лом и корпус не вернутся.';
  const count=model.reserve.length+1;
  return `${weaponLabel(gun.type)} вернётся на склад ${count}/2.${count>2?' Старт заблокируется.':''}\n`+
    `Без возврата лома. ${id==='base'?'':'Для новой турели нужен тяжёлый корпус. '}Подключение — ${price(connectionCost(run))}.`;
}
function remove(view,id,label){
  return purchase(view,label,{type:'dismantle',pointId:id},'undo',removal(view.run,id),true);
}
function installation(view,model,selectedId,target,body){
  const {run}=view;
  const choices=model.weapons.filter(g=>!run.pendingWeapons.includes(g.id)&&
    (g.location.kind==='reserve'||(target?.weapon&&target.weapon.id!==g.id)));
  if(!choices.length){
    if(body)return note('Для турели нужно орудие со склада.');
    if(target.kind==='tank'&&run.wave===2)return note('Подбейте носителя во второй волне, чтобы получить огнемёт.');
    return target.weapon?'':note('Для автоогня установите орудие со склада.');
  }
  const gun=choices.find(g=>g.id===selectedId)||
    choices.find(g=>g.location.kind==='reserve'&&g.source?.wave===run.wave-1)||
    choices.find(g=>g.location.kind==='reserve')||choices[0];
  const label=g=>`${sourceName(model,g)} · ${weaponLabel(g.type)} · ${origin(g)}`;
  const selector=choices.length===1?note(label(gun)):
    `<label class="field">Откуда взять орудие<select data-role="weapon-select">${choices.map(g=>
      `<option value="${escape(g.id)}"${g===gun?' selected':''}>${escape(label(g))}</option>`).join('')}</select></label>`;
  const title=body?'Построить турель':target.weapon?'Обменять':target.kind==='tank'?'На танк':'Поставить на штаб';
  const action=body?{type:'build',kind:'point',wreckId:body.id,weaponId:gun.id}:
    {type:'swap',weaponId:gun.id,target:target.kind==='point'?{kind:'point',id:target.id}:{kind:target.kind}};
  return selector+purchase(view,title,action,body?'point':target.weapon?'swap':gun.type,moves(run,action));
}

function branch(id,symbol,label,content,tag=''){
  return `<button type="button" data-branch="${id}">${icon(symbol)}<span class="operation-title">${label}</span>${tag?`<b class="cost">${tag}</b>`:''}</button>
    <template data-page="${id}">${content}</template>`;
}
function storageMenu(model){
  return heading('Склад · '+model.reserve.length+'/2','reserve')+
    (model.overflow?note('Переполнен. Поставьте на пустое место или разберите. Обмен не освободит место.'):'')+
    (model.freeConnections?note('Первое подключение бесплатно'):'')+
    (model.reserve.length?stack(model.reserve.map(gun=>`<button type="button" data-reserve="${escape(gun.id)}">${icon(gun.type)} ${escape(gunName(gun))}</button>`).join('')):note('Склад пуст.'));
}
function reserveMenu(view,model,gun){
  if(!gun)return '';
  const swap=(kind,title)=>{
    const action={type:'swap',weaponId:gun.id,target:{kind}};
    const [move,...rest]=moves(view.run,action).split('\n');
    return purchase(view,title,action,kind==='tank'?'tank':'shield',rest.join('\n')||move);
  };
  return heading(sourceName(model,gun),'reserve')+stats(view.run,gun)+
    (model.overflow?note('Склад переполнен'):'')+
    stack(button('Выбрать на карте','place-weapon',{symbol:'aim',className:'primary'})+
      purchase(view,'Разобрать',{type:'scrap-weapon',weaponId:gun.id},'salvage',gun.upgrades.length?'Улучшения пропадут.':'Освободить место',true))+
    '<details><summary>Быстрая установка</summary>'+stack(swap('tank','На танк')+swap('base','На штаб'))+'</details>';
}

function repairAmount(model){
  return Math.min(Math.floor(model.health.repair),model.scrap*ECONOMY.repairHpPerScrap);
}
function repair(view,model){
  const h=model.health,amount=repairAmount(model);
  if(!h.repair)return h.current===h.max?'':note('Оставшийся урон за этот забег не восстановить.');
  const fix=n=>purchase(view,`Ремонт +${n} HP`,{type:'repair',amount:n},'tool',
    `Штаб → ${Math.ceil(h.current+n)} HP · запас ремонта ${Math.floor(h.repair-n)} HP`);
  return note(`Предел ремонта — ${Math.ceil(h.repairMax)} HP. Сейчас можно купить ${amount} HP.`)+
    (amount?(amount>10?fix(10):'')+fix(amount):note('Для ремонта нужен лом.'));
}

const sectionSlow=Math.round((1-BARRICADE_SPEED)*100);
const sectionHint=`Ежи с проволокой замедляют лёгкие, средние танки и сапёра на ${sectionSlow}%.`;
function barricadePanel(view,body){
  const action={type:'build',kind:'barricade',wreckId:body.id,orientation:0,distribution:'split'};
  return heading('Баррикада','barricade')+
    note(sectionHint)+
    '<label class="field">Направление секций<select data-role="barricade-orientation"><option value="0">Запад — восток</option><option value="90">Север — юг</option></select></label>'+
    '<label class="field">Расположение<select data-role="barricade-distribution"><option value="split">По одной с каждой стороны</option><option value="negative">Обе к западу</option><option value="positive">Обе к востоку</option></select></label>'+
    '<p id="barricade-forecast" data-barricade-forecast aria-live="polite"></p>'+
    commandButton('Построить',action,{symbol:'barricade',cost:ECONOMY.barricade,disabled:!view.quote(action).ok});
}

function wreckMenu(view,model,body,selectedId){
  const heavy=body.type==='heavy';
  const build=(kind,title,detail)=>purchase(view,title,{type:'build',kind,wreckId:body.id},kind,detail);
  const actions=heavy
    ?(model.mounts.length>=4?note('Уже стоят две турели. Сначала уберите одну.'):
      branch('equipment','point','Турель',heading('Турель','point')+installation(view,model,selectedId,null,body)))
    :branch('barricade','barricade','Баррикада',barricadePanel(view,body),'−'+ECONOMY.barricade)+
      build('mine','Мины',`Проход открыт · ${DEFENSES.mine.charges} × ${DEFENSES.mine.damage} урона за отдельные въезды. ${delay('mine')}${sapperHint(view.run)}`);
  return heading(heavy?'Тяжёлый корпус':'Средний корпус','tool')+
    note(`До конца волны ${body.expiresAfterWave}. ${heavy?'Для турели.':''}`)+
    stack(actions+purchase(view,'Разобрать',{type:'scrap-wreck',wreckId:body.id},'salvage','Убрать корпус и открыть проход.',true));
}

function gateMenu(attack,lane,pending){
  const units={light:'лёгкий',medium:'средний',heavy:'тяжёлый',boss:'сверхтяж'};
  const escort=attack.groups.find(g=>g.whileBossAlive && (g.lane===lane || g.otherLane===lane));
  const arrivals=attack.queue.filter(q=>q.lane===lane && !q.escort);
  const boss=arrivals.some(q=>q.type==='boss');
  const label=q=>units[q.type]+(q.carrier?' · '+weaponLabel(q.weaponType):'');
  const seconds=t=>String(Number(t.toFixed(1))).replace('.',',');
  let html=heading((boss?'Сверхтяж':'Ворота')+' · '+directionLabel(lane),'compass');
  if(pending)html+=note('Основной отряд до выбора разведки.');
  if(!arrivals.length && !escort)return html+note(pending?'Основных сил здесь нет.':'В этой волне атаки отсюда не будет.');
  if(attack.wave===2 || attack.wave===6)html+=note(attack.warning);
  const reserve=arrivals.find(q=>q.trigger);
  const fixed=arrivals.filter(q=>q.groupId!==reserve?.groupId);
  if(fixed.length)html+=note('План выезда, с · '+fixed.map(q=>seconds(q.at)+' '+label(q)).join(' → '));
  if(reserve){
    const group=arrivals.filter(q=>q.groupId===reserve.groupId);
    html+=note('Резерв · '+seconds(reserve.at)+'–'+seconds(reserve.trigger.deadline)+' с. '+
      (reserve.trigger.kind==='clear'?'Через 2,5 с после уничтожения пары и её последних снарядов.':
       'Если здесь вызван сапёр, отряд ждёт прохода, срыва вызова, гибели или ухода сапёра.'));
    html+=note(group.map((q,i)=>(i?'+'+seconds(q.gap)+' с ':'')+label(q)).join(' → '));
  }
  if(boss)html+=note('После шести танков. Корпус · '+ENEMIES.boss.maxHp+' HP')+note(armorHint())+
    note('Зелёное кольцо после рывка открывает весь корпус для двойного урона.');
  if(escort)html+=note('Поддержка по очереди · '+directionLabel(escort.lane)+' → '+directionLabel(escort.otherLane))+
    note('По кругу · '+escort.types.map(type=>units[type]).join(' → '))+
    note('Через '+escort.firstDelay+' с после въезда босса. Дальше не чаще раза в '+escort.interval+' с, пока он жив. При двух бойцах или больше поддержка ждёт.');
  if(attack.wave>=6)html+=note('На плотных минах возможен вызов сапёра. Одна попытка за волну.');
  return html+note('Затор или потеря прикрытия могут задержать выезд.');
}

function renderObjectMenu(view,id,selectedWeaponId){
  const {run,attack,arena}=view;
  if(!id||view.screen||run.paused||!['prep','deployment'].includes(run.phase))return '';
  if(id.startsWith('gate:')){
    const lane=id.slice(5);
    return Object.hasOwn(arena.gates,lane)?gateMenu(attack,lane,view.launch.step==='scout'):'';
  }
  const model=workshopModel(run);
  if(id==='storage')return storageMenu(model);
  const mount=model.mounts.find(m=>m.id===id);
  if(mount){
    const object=mount.object||run.world[id];
    const title=mount.kind==='tank'?`Ваш танк · ${vehicleLabel(run.vehicle)}`:mount.title.replace('Точка','Турель');
    const info=heading(title,{tank:'tank',base:'shield',point:'point'}[mount.kind])+note(hp(object))+(mount.weapon?stats(run,mount.weapon)+note(gunUse[mount.weapon.type]):'');
    if(run.phase!=='prep')return info;
    const base=mount.kind==='base',actions=[];
    if(base){
      actions.push(branch('storage','reserve','Склад',storageMenu(model),model.reserve.length?model.reserve.length+'/2':''));
      const fixes=repair(view,model);
      if(fixes)actions.push(branch('repair','tool','Ремонт',heading('Ремонт · '+hp(object),'tool')+fixes));
    }
    const guns=installation(view,model,selectedWeaponId,mount);
    if(guns||base&&mount.weapon){
      const option=heading(mount.weapon?'Сменить орудие':'Установить орудие','swap')+guns+
        (base&&mount.weapon?remove(view,id,'Снять орудие'):'');
      actions.push(branch('equipment','swap','Вооружение',option));
    }
    if(mount.kind!=='tank'){
      actions.push(targeting(view,object,title),fortify(view,object));
      if(!base)actions.push(remove(view,id,'Демонтировать турель'));
    }
    return info+stack(actions.join(''));
  }
  if(run.phase!=='prep')return '';
  if(id==='reserve')return reserveMenu(view,model,model.reserve.find(g=>g.id===selectedWeaponId));
  const body=model.wrecks.find(w=>w.id===id);
  if(body)return wreckMenu(view,model,body,selectedWeaponId);
  const barricade=run.world.emplacements.find(p=>p.id===id&&p.kind==='barricade');
  if(barricade)return heading('Баррикада','barricade')+note(hp(barricade))+
    (barricade.sections?.length?note(sectionHint):'')+note(delay('barricade'))+
    stack(fortify(view,barricade)+remove(view,id,'Убрать баррикаду'));
  const mine=run.world.mines.find(m=>m.id===id);
  if(mine)return heading(`Мины №${run.world.mines.indexOf(mine)+1}`,'mine')+note(`Заряды · ${mine.charges} из ${DEFENSES.mine.charges} · по ${mine.damage} за вход`)+
    note(mineLegend(mine))+note(delay('mine')+sapperHint(run))+stack(remove(view,id,'Убрать мины'));
  return '';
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
    const point=result.state.world.emplacements.at(-1);
    const access=result.access||[];
    detail.push(`Центр · ${point.hp} HP. Цена ${price(result.cost)}.`);
    if(!point.sections?.length)detail.push('Места для секций нет.');
    const current=access.find(route=>route.kind==='current');
    const niche=access.find(route=>route.kind==='niche');
    if(current)detail.push(`Путь отсюда к штабу ${current.points.length?'открыт':'перекрыт'}.`);
    if(niche)detail.push(`Выезд из ниши ${niche.points.length?'открыт':'перекрыт'}.`);
    if(result.warning)detail.push(barricadeWarning(result.warning));
    const forecast=result.barricadeForecast||[];
    if(forecast.length){
      const labels={light:'лёгкий',medium:'средний',heavy:'тяжёлый',boss:'сверхтяж',sapper:'сапёр'};
      const decisions={blocked:'путь закрыт',breach:'пойдёт на пролом',
        'clear-barricade':'путь закрыт, расчистит центр','clear-wreck':'расчистит проход'};
      detail.push(forecast.map(route=>{
        const estimate=route.delay>.05?`≈ +${route.delay.toFixed(1).replace('.',',')} с`:'';
        const effect=decisions[route.decision]||estimate||
          (route.replanned?'обходит баррикаду к штабу':'попадёт под замедление');
        return `${directionLabel(route.lane)} · ${labels[route.type]} · ${effect}`;
      }).join('\n'));
    }else detail.push('Следующая атака обойдёт баррикаду по текущему прогнозу.');
    detail.push('Пунктир — враги. Бирюзовые линии — проходы для вашего танка.');
    if(result.unaffordable)detail.push('Не хватает лома.');
    return detail.join('\n');
  }
  if(command?.kind==='mine'){
    detail.push(mineLegend(result.state.world.mines.at(-1)),delay('mine'));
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
module.exports={renderObjectMenu,previewText,barricadeWarning,moves,gunName,repairAmount};
