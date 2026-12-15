'use strict';
const WEAPON_LABELS={cannon:'Пушка',flame:'Огнемёт',tesla:'Тесла'};
const VEHICLE_LABELS={tracks:'Гусеницы',wheels:'Колёса'};
const DIRECTIONS={west:'запад',east:'восток',north:'север',south:'юг'};
function weaponLabel(type){return WEAPON_LABELS[type]||type;}
function vehicleLabel(type){return VEHICLE_LABELS[type]||type;}
function directionLabel(direction){return DIRECTIONS[direction]||direction||'подход';}
function formatTime(seconds){const time=Math.max(0,Math.floor(seconds||0));return `${Math.floor(time/60)}:${String(time%60).padStart(2,'0')}`;}
function healthSegments(base,available=0){const max=base?.maxHp||170,current=Math.max(0,Math.min(max,base?.hp||0)),repair=Math.max(0,Math.min(max-current,available));return {current,repair,lost:max-current-repair,max,repairMax:current+repair};}
function locationLabel(location){if(location.kind==='tank')return 'Танк';if(location.kind==='base')return 'Штаб';if(location.kind==='point')return 'Полевая точка';return 'Резерв';}
function workshopModel(run){
  const weapons=Object.values(run.weapons||{}),world=run.world;
  const reserve=weapons.filter(weapon=>weapon.location.kind==='reserve');
  const mounts=[{kind:'tank',id:'player',title:'Танк',weapon:weapons.find(w=>w.location.kind==='tank')},{kind:'base',id:'base',title:'Штаб',weapon:weapons.find(w=>w.location.kind==='base')},...world.emplacements.filter(p=>p.kind==='point').map((p,index)=>({kind:'point',id:p.id,title:`Точка ${index+1}`,weapon:weapons.find(w=>w.id===p.weaponId),object:p}))];
  return {mounts,reserve,overflow:Math.max(0,reserve.length-2),weapons,wrecks:world.wrecks.map(w=>({...w,actions:w.type==='heavy'?['point','scrap-wreck']:['barricade','mine','scrap-wreck']})),health:healthSegments(world.base,run.repairAvailable),scrap:run.scrap,freeConnections:run.freeConnections};
}
function preferredWeapon(run){
  const {reserve}=workshopModel(run);
  return (reserve.find(w=>w.source?.wave===run.wave-1)||reserve[0])?.id||run.world.player.weaponId;
}
function preparationStep(view){
  const {run,scoutChoices}=view;
  if(scoutChoices.length&&!run.choices[run.wave])return 'scout';
  if(!run.upgradeChosen)return 'upgrade';
  return workshopModel(run).overflow?'overflow':'ready';
}
function resultModel(view){const run=view.run,result=view.result,unlocks=result.unlocks;const wheels=unlocks.includes('wheels');return {...result,wave:result.wave,kills:result.kills,time:formatTime(result.battleTime),seed:run.seed,unlocks,retryVehicle:wheels?'wheels':run.vehicle,retryLabel:wheels?'Повторить на колёсах':'Повторить расклад'};}
function breachMarker(view){if(view.run.phase!=='result'||view.result.outcome!=='lost')return null;const breach=view.result.breach;if(!breach||!Number.isFinite(breach.x)||!Number.isFinite(breach.y))return null;return {x:breach.x,y:breach.y,targetX:view.run.world.base.x,targetY:view.run.world.base.y,label:'Прорыв'};}
function visibleSectors(view,preview){if(view.run.phase!=='prep'&&!(view.run.phase==='battle'&&view.futureAttack))return [];return preview?.ok?preview.sectors:view.sectors;}
function fieldInputActive(view){return !view.screen&&!view.run.paused&&['deployment','prep','battle'].includes(view.run.phase);}
function pathLayers(view){
  const run=view.run;
  if(run.phase==='result')return [];
  if(run.phase!=='battle')return [{label:`Атака ${run.wave}`,paths:view.paths,color:'#efc669',dash:[.22,.19],alpha:.6}];
  if(![2,6].includes(run.wave))return [];
  // Keep the dash period identical so shared approaches show alternating colours.
  const layers=[{label:`Текущая волна ${run.wave}`,paths:view.paths,color:'#91bbbe',dash:[.2,.45],alpha:.4}];
  if(view.futureAttack)layers.push({label:`Следующая волна ${view.futureAttack.wave}`,paths:view.futurePaths,color:'#ffdb78',dash:[.32,.33],offset:-.265,alpha:.9});
  return layers;
}
const REASONS={
 'preparation-only':'Это действие доступно между волнами.',
 'weapon-unavailable':'Этот ствол больше недоступен. Выберите другой экземпляр.',
 'invalid-target':'Выберите танк, штаб или полевую точку.',
 'mount-unavailable':'Это гнездо сейчас недоступно.',
 'already-installed':'Этот ствол уже установлен здесь.',
 'empty-mount-requires-reserve':'В пустое гнездо ставится ствол из резерва. Сначала обменяйте его на танке.',
 'insufficient-scrap':'Не хватает лома. Разберите ненужное шасси или продолжите без трат.',
 'wreck-unavailable':'Шасси уже использовано или разрушено.',
 'invalid-building':'Выберите доступный вариант переоборудования.',
 'heavy-chassis-required':'Для огневой точки нужно тяжёлое шасси.',
 'medium-chassis-required':'Для баррикады и мин нужно среднее шасси.',
 'point-capacity':'На поле уже две огневые точки. Сначала демонтируйте одну.',
 'reserve-weapon-required':'Выберите ствол из резерва.',
 'last-exit-blocked':'Постройка перекроет последний выезд из ниши. Оставьте проход.',
 'building-unavailable':'Эта постройка уже недоступна.',
 'already-fortified':'Здесь уже установлена дополнительная броня.',
 'invalid-repair':'Сейчас доступного ремонта нет.',
 'repair-unavailable':'Можно восстановить только отмеченный на шкале запас ремонта.',
 'unknown-command':'Выберите действие мастерской.',
 'nothing-to-undo':'Пока нечего отменять.',
 'tank-weapon-required':'На танке должен остаться один ствол.',
 'reserve-overflow':'В резерве больше двух стволов. Установите или разберите лишнее.',
 'upgrade-choice-required':'Сначала выберите одну модернизацию.',
 'upgrade-already-chosen':'Модернизация этого рубежа уже выбрана.',
 'upgrade-not-offered':'Выберите одну из двух предложенных карточек.',
 'upgrade-already-owned':'Это улучшение уже установлено.'
};
function reasonLabel(reason){return REASONS[reason]||reason||'Действие недоступно.';}
module.exports={preferredWeapon,preparationStep,breachMarker,visibleSectors,fieldInputActive,pathLayers,reasonLabel,weaponLabel,vehicleLabel,directionLabel,formatTime,healthSegments,locationLabel,workshopModel,resultModel};
