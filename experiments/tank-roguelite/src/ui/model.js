'use strict';
const {BATTLE,VEHICLES}=require('../content/vehicles.js');
function armorHint(){
  const {frontPlateHp,plateHp,frontalDamage,sideDamage}=BATTLE.boss;
  const percent=ratio=>Math.round((1-ratio)*100)+'%';
  return `Лобовая пластина (${frontPlateHp} HP) поглощает ${percent(frontalDamage)} урона, бортовые (по ${plateHp} HP) — ${percent(sideDamage)}. Корма и места без пластин получают полный урон.`;
}
const WEAPON_LABELS={cannon:'Пушка',mg:'Пулемёт',flame:'Огнемёт',tesla:'Тесла'};
const TESLA_TIMING={interval:'Интервал выстрелов',reload:'Зарядка батареи'};
const DIRECTIONS={west:'запад',east:'восток',north:'север',south:'юг'};
function weaponLabel(type){return WEAPON_LABELS[type]||type;}
function vehicleLabel(type){return VEHICLES[type]?.label||type;}
function directionLabel(direction){return DIRECTIONS[direction]||direction||'подход';}
function gateLabel(lane){
  return {west:'Западные ворота',east:'Восточные ворота',north:'Северные ворота',south:'Южные ворота'}[lane]||'Ворота';
}
function formatNumber(value){return String(+value.toFixed(2)).replace('.',',');}
function formatTime(seconds){const time=Math.max(0,Math.floor(seconds||0));return `${Math.floor(time/60)}:${String(time%60).padStart(2,'0')}`;}
function barricadeReport({enemies,seconds}){
  if(!enemies)return 'Ежи не задержали врагов.';
  const end=enemies%100,ones=enemies%10;
  const word=end>=11&&end<=14?'танков':ones===1?'танк':ones>=2&&ones<=4?'танка':'танков';
  return `Ежи замедлили ${enemies} ${word}. Всего ${seconds.toFixed(1).replace('.',',')} с.`;
}
function healthSegments(base,available=0){const max=base?.maxHp||170,current=Math.max(0,Math.min(max,base?.hp||0)),repair=Math.max(0,Math.min(max-current,available));return {current,repair,lost:max-current-repair,max,repairMax:current+repair};}
function locationLabel(location){if(location.kind==='tank')return 'Танк';if(location.kind==='secondary')return 'Паук, второе орудие';if(location.kind==='base')return 'Штаб';if(location.kind==='point')return 'Турель';return 'Склад';}
function workshopModel(run){
  const weapons=Object.values(run.weapons||{}),world=run.world;
  const reserve=weapons.filter(weapon=>weapon.location.kind==='reserve'&&!run.pendingWeapons?.includes(weapon.id));
  const twin=world.player.secondaryWeaponId;
  const mounts=[
    {kind:'tank',id:'player',title:twin?'Паук, первое орудие':'Танк',weapon:weapons.find(w=>w.location.kind==='tank')},
    ...(twin?[{kind:'secondary',id:'secondary',title:'Паук, второе орудие',weapon:weapons.find(w=>w.location.kind==='secondary'),object:world.player}]:[]),
    {kind:'base',id:'base',title:'Штаб',weapon:weapons.find(w=>w.location.kind==='base')},
    ...world.emplacements.filter(p=>p.kind==='point').map((p,index)=>({kind:'point',id:p.id,title:`Турель ${index+1}`,weapon:weapons.find(w=>w.id===p.weaponId),object:p}))
  ];
  return {mounts,reserve,overflow:Math.max(0,reserve.length-2),weapons,wrecks:world.wrecks.map(w=>({...w,actions:w.type==='heavy'?['point','scrap-wreck']:['barricade','mine','scrap-wreck']})),health:healthSegments(world.base,run.repairAvailable),scrap:run.scrap,freeConnections:run.freeConnections};
}
function preferredWeapon(run){
  const {reserve}=workshopModel(run);
  return (reserve.find(w=>w.source?.wave===run.wave-1)||reserve[0])?.id||run.world.player.weaponId;
}
function preparationStep(view){return view.launch.step;}
// Browsing the map must never replace a start requirement.
function preparationNavigation(){
  let intent='auto';
  return {
    reset(){intent='auto';},
    inspect(){intent='inspect';},
    panel(view){
      if(intent==='inspect'||view.run.phase!=='prep')return '';
      const step=preparationStep(view);
      return step==='upgrade'?step:'';
    }
  };
}
function resultModel(view){const run=view.run,result=view.result,unlocks=result.unlocks;const wheels=unlocks.includes('wheels');return {...result,wave:result.wave,kills:result.kills,time:formatTime(result.battleTime),seed:run.seed,unlocks,retryVehicle:wheels?'wheels':run.vehicle,retryLabel:'Повторить те же волны'};}
function breachMarker(view){if(view.run.phase!=='result'||view.result.outcome!=='lost')return null;const breach=view.result.breach;if(!breach||!Number.isFinite(breach.x)||!Number.isFinite(breach.y))return null;return {x:breach.x,y:breach.y,targetX:view.run.world.base.x,targetY:view.run.world.base.y,label:'Прорыв'};}
function visibleSectors(view,preview){return view.run.phase==='prep'?(preview?.ok?preview.sectors:view.sectors):[];}
function fieldInputActive(view){return !view.screen&&!view.run.paused&&['deployment','prep','battle'].includes(view.run.phase);}
function pathLayers(view){
  const run=view.run;
  if(!['prep','deployment'].includes(run.phase))return [];
  return [{label:`Атака ${run.wave}`,paths:view.paths,color:'#ffb281',dash:[.22,.19]}];
}
const REASONS={
 'preparation-only':'Это действие доступно между волнами.',
 'weapon-unavailable':'Орудие недоступно. Выберите другое.',
 'invalid-target':'Выберите танк, штаб или турель.',
 'mount-unavailable':'Сюда нельзя установить орудие.',
 'already-installed':'Это орудие уже стоит здесь.',
 'empty-mount-requires-reserve':'На свободное место подходит только орудие со склада.',
 'insufficient-scrap':'Не хватает лома. Можно разобрать ненужный корпус.',
 'wreck-unavailable':'Корпус уже использован или разрушен.',
 'invalid-building':'Выберите, что построить.',
 'invalid-barricade-layout':'Выберите направление и расположение секций.',
 'heavy-chassis-required':'Для турели нужен тяжёлый корпус.',
 'medium-chassis-required':'Для баррикады и мин нужен средний корпус.',
 'point-capacity':'Уже стоят две турели. Сначала уберите одну.',
 'reserve-weapon-required':'Выберите орудие на складе.',
 'last-exit-blocked':'Постройка перекроет последний выезд из ниши. Оставьте проход.',
 'building-unavailable':'Эта постройка уже недоступна.',
 'already-fortified':'Здесь уже установлена дополнительная броня.',
 'invalid-repair':'Сейчас починить штаб нельзя.',
 'repair-unavailable':'Столько прочности восстановить нельзя.',
 'unknown-command':'Выберите действие.',
 'nothing-to-undo':'Пока нечего отменять.',
 'tank-weapon-required':'Установите орудие на танк.',
 'reserve-overflow':'Склад переполнен. Установите или разберите лишнее орудие.',
 'upgrade-choice-required':'Сначала выберите улучшение.',
 'upgrade-already-chosen':'Вы уже выбрали улучшение для этой волны.',
 'upgrade-not-offered':'Выберите один из предложенных вариантов.',
 'upgrade-already-owned':'Это улучшение уже установлено.'
};
function reasonLabel(reason){return REASONS[reason]||reason||'Действие недоступно.';}
module.exports={TESLA_TIMING,armorHint,preparationNavigation,preferredWeapon,preparationStep,breachMarker,visibleSectors,fieldInputActive,pathLayers,reasonLabel,weaponLabel,vehicleLabel,directionLabel,gateLabel,formatNumber,formatTime,barricadeReport,healthSegments,locationLabel,workshopModel,resultModel};
