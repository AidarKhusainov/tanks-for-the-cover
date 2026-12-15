'use strict';
const {workshopModel,weaponLabel,vehicleLabel,directionLabel,reasonLabel}=require('./model.js');
const {escape,commandButton,origin}=require('./dom.js');
const {ECONOMY,DEFENSES}=require('../content/economy.js');
const {ENEMIES}=require('../content/vehicles.js');
const {mineReach}=require('../domain/battle/defenses.js');
const {weaponStats}=require('../domain/battle/weapons.js');
const {armorOffer}=require('../domain/run/workshop.js');

const price=cost=>cost?`${cost} ед. лома`:'бесплатно';
const connection=run=>run.freeConnections?0:ECONOMY.connection;
const hp=object=>`${Math.ceil(object.hp)} / ${object.maxHp} HP`;
const heading=title=>`<h3>${escape(title)}</h3>`;
const note=message=>`<p class="muted">${escape(message)}</p>`;
const stack=content=>`<div class="stack">${content}</div>`;
const remove=(id,label)=>commandButton(label,{type:'dismantle',pointId:id},'quiet danger');
const gunUse={cannon:'Одиночный выстрел.',flame:'Бьёт по группе вблизи.',tesla:'Разряд до трёх целей.'};
const extraPause=kind=>String(DEFENSES[kind].extraPause).replace('.',',')+' с';
const delay=kind=>kind==='mine'?`Мина сорвёт таран сверхтяжа. Уязвимость +${extraPause(kind)}.`:
  `При столкновении сверхтяж остановится на ${extraPause(kind)} дольше.`;
function mineLegend(mine){
  const radius=actor=>mineReach(mine,actor).toFixed(2).replace('.',',');
  return `До центра цели, в клетках. Танк — ${radius(ENEMIES.medium)} (сплошная), сверхтяж — ${radius(ENEMIES.boss)} (пунктир).`;
}

function fortify(object,scrap){
  if(object.fortified)return note('Укреплено · броня установлена');
  const {cost,hp}=armorOffer(object);
  return commandButton(`Укрепить +${hp} HP · ${price(cost)}`,{type:'fortify',pointId:object.id},'',cost>scrap);
}

function targeting(object){
  if(!object.weaponId)return '';
  const active=object.skipCarriers;
  return (active?note('Орудие пропускает носителей.'):'')+
    commandButton(active?'Стрелять по всем':'Пропускать носителей',
      {type:'skip-carriers',pointId:object.id,enabled:!active},active?'primary':'quiet');
}

function stats(run,gun){
  const spec=weaponStats(run,{weaponId:gun.id});
  const number=n=>String(+n.toFixed(2)).replace('.',',');
  return note(`${weaponLabel(gun.type)} · урон ${number(spec.damage)} · дальность ${number(spec.range)} · интервал ${number(spec.cooldown)} с`);
}

function sourceName(model,gun){
  const mount=model.mounts.find(m=>m.weapon?.id===gun.id);
  if(mount)return mount.kind==='point'?mount.title.replace('Точка','Турель'):mount.title;
  return `Резерв ${model.reserve.indexOf(gun)+1}`;
}

function installation(run,model,selectedId,target,body){
  const choices=model.weapons.filter(g=>!run.pendingWeapons.includes(g.id)&&
    (g.location.kind==='reserve'||(target?.weapon&&target.weapon.id!==g.id)));
  if(!choices.length){
    if(body)return note('Для турели нужно орудие из резерва.');
    if(target.kind==='tank'&&run.wave===2)return note('Подбейте носителя во второй волне, чтобы получить огнемёт.');
    return target.weapon?'':note('Для автоогня установите орудие из резерва.');
  }
  const gun=choices.find(g=>g.id===selectedId)||
    choices.find(g=>g.location.kind==='reserve'&&g.source?.wave===run.wave-1)||
    choices.find(g=>g.location.kind==='reserve')||choices[0];
  const label=g=>`${weaponLabel(g.type)} · ${sourceName(model,g)} · ${origin(g)}`;
  const selector=choices.length===1?note(label(gun)):
    `<label class="field">Выберите орудие<select data-role="weapon-select">${choices.map(g=>
      `<option value="${escape(g.id)}"${g===gun?' selected':''}>${escape(label(g))}</option>`).join('')}</select></label>`;
  const cost=target?.weapon?0:connection(run);
  const title=body?'Построить турель':target.weapon?'Обменять орудия':'Поставить на штаб';
  const action=body?{type:'build',kind:'point',wreckId:body.id,weaponId:gun.id}:
    {type:'swap',weaponId:gun.id,target:target.kind==='point'?{kind:'point',id:target.id}:{kind:target.kind}};
  return selector+commandButton(`${title} · ${price(cost)}`,action,'',cost>run.scrap)+
    (cost>run.scrap?note(`Для подключения нужно ${price(cost)}.`):'');
}

function reserveMenu(run,model,gun){
  if(!gun)return '';
  const swap=(kind,title)=>{
    const occupied=model.mounts.find(m=>m.kind===kind).weapon;
    const cost=occupied?0:connection(run);
    const label=occupied?`${title} · обмен на «${weaponLabel(occupied.type)}»`:`${title} · ${price(cost)}`;
    return commandButton(label,{type:'swap',weaponId:gun.id,target:{kind}},'',cost>run.scrap);
  };
  return heading(`${weaponLabel(gun.type)} · ${origin(gun)}`)+stats(run,gun)+note(gunUse[gun.type])+
    (model.overflow?note('Резерв переполнен. Обмен не освободит место.'):'')+
    stack(swap('tank','На танк')+swap('base','На штаб')+
      commandButton(`Разобрать · +${ECONOMY.scrapWeapon} лома`,{type:'scrap-weapon',weaponId:gun.id},'quiet danger'))+
    (model.wrecks.some(w=>w.type==='heavy')&&model.mounts.length<4?note('Для турели нажмите на тяжёлый корпус на карте.'):'');
}

function repair(model){
  const h=model.health,amount=Math.min(Math.floor(h.repair),model.scrap*ECONOMY.repairHpPerScrap);
  if(!h.repair)return h.current===h.max?'':note('Оставшийся урон за этот забег не восстановить.');
  const fix=n=>commandButton(`Ремонт +${n} HP · ${price(Math.ceil(n/ECONOMY.repairHpPerScrap))}`,{type:'repair',amount:n});
  return note(`Ремонт до ${Math.ceil(h.repairMax)} HP.`)+(amount?(amount>10?fix(10):'')+fix(amount):note('Для ремонта нужен лом.'));
}

function wreckMenu(run,model,body,selectedId){
  const heavy=body.type==='heavy';
  const build=(kind,title)=>commandButton(`${title} · ${price(ECONOMY[kind])}`,{type:'build',kind,wreckId:body.id},'',run.scrap<ECONOMY[kind]);
  const actions=heavy
    ?(model.mounts.length>=4?note('Уже стоят две турели. Сначала уберите одну.'):installation(run,model,selectedId,null,body))
    :build('barricade','Баррикада')+build('mine','Мины');
  const needsScrap=!heavy&&run.scrap<Math.min(ECONOMY.mine,ECONOMY.barricade);
  return heading(heavy?'Тяжёлый корпус':'Средний корпус')+
    note(`До конца волны ${body.expiresAfterWave}. ${heavy?'Турель стреляет сама.':
      `Баррикада закроет путь. Мины (${DEFENSES.mine.charges} × ${DEFENSES.mine.damage}) сорвут таран.`}`)+
    (needsScrap?note('Не хватает лома для постройки.'):'')+
    stack(actions+commandButton(`Разобрать · +${ECONOMY.scrapWreck[body.type]} лома`,{type:'scrap-wreck',wreckId:body.id},'quiet'));
}

function gateMenu(attack,lane){
  const units={light:'лёгкий',medium:'средний',heavy:'тяжёлый',boss:'сверхтяж'};
  const counts=new Map();
  for(const entry of attack.queue){
    if(entry.lane!==lane)continue;
    const label=units[entry.type]+(entry.carrier?` · ${weaponLabel(entry.weaponType)}`:'');
    counts.set(label,(counts.get(label)||0)+1);
  }
  return heading(`Ворота · ${directionLabel(lane)}`)+(counts.size?
    note(`Волна ${attack.wave}`)+[...counts].map(([label,n])=>note(`${n} × ${label}`)).join(''):
    note('В этой волне атаки отсюда не будет.'));
}

function renderObjectMenu(view,id,selectedWeaponId){
  const {run,attack,arena}=view;
  if(!id||view.screen||run.paused||!['prep','deployment'].includes(run.phase))return '';
  if(id.startsWith('gate:')){
    const lane=id.slice(5);
    return Object.hasOwn(arena.gates,lane)?gateMenu(attack,lane):'';
  }
  const model=workshopModel(run),mount=model.mounts.find(m=>m.id===id);
  if(mount){
    const object=mount.object||run.world[id];
    const title=mount.kind==='tank'?`Ваш танк · ${vehicleLabel(run.vehicle)}`:mount.title.replace('Точка','Турель');
    const info=heading(title)+note(hp(object))+(mount.weapon?stats(run,mount.weapon):'');
    if(run.phase!=='prep')return info;
    return info+stack((mount.kind==='base'?repair(model):'')+installation(run,model,selectedWeaponId,mount)+
      (mount.kind==='tank'?'':targeting(object)+fortify(object,run.scrap))+
      (mount.kind==='point'?remove(id,'Демонтировать турель'):mount.kind==='base'&&mount.weapon?remove(id,'Снять орудие'):''));
  }
  if(run.phase!=='prep')return '';
  if(id==='reserve')return reserveMenu(run,model,model.reserve.find(g=>g.id===selectedWeaponId));
  const body=model.wrecks.find(w=>w.id===id);
  if(body)return wreckMenu(run,model,body,selectedWeaponId);
  const barricade=run.world.emplacements.find(p=>p.id===id&&p.kind==='barricade');
  if(barricade)return heading('Баррикада')+note(hp(barricade))+note(delay('barricade'))+
    stack(fortify(barricade,run.scrap)+remove(id,'Убрать баррикаду'));
  const mine=run.world.mines.find(m=>m.id===id);
  if(mine)return heading(`Мины №${run.world.mines.indexOf(mine)+1}`)+note(`Заряды · ${mine.charges} из ${DEFENSES.mine.charges} · по ${mine.damage} за вход`)+
    note(mineLegend(mine))+note(delay('mine'))+stack(remove(id,'Убрать мины'));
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
  if(command?.kind==='barricade'||command?.kind==='mine'){
    if(command.kind==='barricade')detail.push(`Баррикада · ${result.state.world.emplacements.at(-1).hp} HP.`);
    if(command.kind==='mine')detail.push(mineLegend(result.state.world.mines.at(-1)));
    detail.push(delay(command.kind));
  }
  if(command?.type==='dismantle'){
    const p=command.pointId==='base'?run.world.base:run.world.emplacements.find(p=>p.id===command.pointId);
    if(p?.weaponId){
      detail.push(`${weaponLabel(run.weapons[p.weaponId].type)} вернётся в резерв. Повторное подключение — ${price(connection(run))}.`);
      const slots=workshopModel(result.state).reserve.length;
      if(slots>2)detail.push(`Резерв ${slots}/2.`);
    }
    detail.push('Без возврата лома.');
  }
  if(command?.type==='repair')detail.push(`Штаб получит ${command.amount} HP.`);
  if(command?.type==='swap'||command?.kind==='point'){
    const gun=run.weapons[command.weaponId];
    const destination=command.kind==='point'?'турель':{tank:'танк',point:'турель',base:'штаб'}[command.target.kind];
    detail.push(`${weaponLabel(gun.type)} → ${destination}.`);
    if(command.type==='swap'){
      const model=workshopModel(run);
      const old=model.mounts.find(m=>m.kind===command.target.kind&&(!command.target.id||m.id===command.target.id))?.weapon;
      if(old)detail.push(`${weaponLabel(old.type)} → ${gun.location.kind==='reserve'?'резерв':sourceName(model,gun).toLowerCase()}.`);
    }
    if(result.state.freeConnections<run.freeConnections)detail.push('Используется бесплатное подключение.');
  }
  if(result.refund)detail.push(`Получите: ${result.refund} лома.`);
  if(result.cost)detail.push(`Цена ${price(result.cost)}.`);
  detail.push(`Остаток: ${result.state.scrap}.`);
  return detail.join(' ');
}
module.exports={renderObjectMenu,previewText};
