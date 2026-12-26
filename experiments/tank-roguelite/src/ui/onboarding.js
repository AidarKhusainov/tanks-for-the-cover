'use strict';
const {escape,button}=require('./dom.js');
const {icon}=require('./art.js');
const {directionLabel,weaponLabel}=require('./model.js');
function renderOnboarding(view){
  const run=view.run,tutorial=view.tutorial;
  if(run.mode==='training')return `<section class="onboarding"><span class="eyebrow">Тренировка · без сохранения</span><h2>${escape(tutorial.title)}</h2><p>${escape(tutorial.text)}</p><div class="action-row">${tutorial.canStart?button('Начать учебную волну','start-wave',{className:'primary large',symbol:'play'}):''}${tutorial.canContinue?button('Следующий эпизод','training-next',{className:'primary large'}):''}${button(tutorial.complete?'Вернуться к своему забегу':'Завершить обучение','training-exit',{className:tutorial.complete?'primary':'quiet'})}</div></section>`;
  const hit=!run.world.enemies.some(e=>e.kind==='target'&&e.alive);
  const lane=directionLabel(view.attack.groups[0].lane);
  return `<strong>${hit?'Попадание!':'Защитите штаб'}</strong><small>Волна 1 · ${lane} · ${view.attack.queue.length} врага</small>`;
}

const GUIDE_KEY='tanks-for-the-cover:roguelite:guide:v1';
const LESSONS=['move','aim','defend','wreck','trophy','repair','upgrade','boss'];
function createGuide(storage){
  let saved='',current=null;
  try{saved=storage?.getItem(GUIDE_KEY)||'';}catch{}
  // Keep the original opt-out value. New guides remember each lesson separately.
  let enabled=saved!=='seen';
  const seen=new Set(saved.split(',').filter(id=>LESSONS.includes(id)));
  function save(){
    try{storage?.setItem(GUIDE_KEY,enabled?[...seen].join(','):'seen');}catch{}
  }
  function complete(...ids){
    const before=seen.size;
    for(const id of ids)seen.add(id);
    if(seen.size===before)return;
    if(seen.size===LESSONS.length)enabled=false;
    save();
  }
  function skip(){enabled=false;current=null;save();}
  function dismiss(target){
    if(!current||target&&current.target!==target)return;
    complete(current.id);current=null;
  }
  function restart(){enabled=true;seen.clear();current=null;save();}
  function show(view){
    const {run,screen}=view;
    current=null;
    if(run.mode!=='run'||!enabled||screen||run.paused)return null;
    if(run.phase==='battle'){
      if(run.wave===1)complete('move','aim','defend');
      if(run.wave===15)complete('boss');
      return null;
    }
    if(!['deployment','prep'].includes(run.phase))return null;
    const {world}=run;
    const lesson=(id,target,symbol,title,text)=>current={id,target,symbol,title,text};
    if(run.phase==='deployment'){
      const dummy=world.enemies.find(e=>e.kind==='target'&&e.alive);
      if(!dummy)complete('move','aim');
      else if(run.firstMovement)complete('move');
      if(dummy&&!run.firstMovement&&seen.has('move'))return null;
      if(dummy&&!run.firstMovement)
        return lesson('move','player','tank','Выведите танк','Движение — WASD или стрелки.');
      if(dummy&&seen.has('aim'))return null;
      if(dummy)
        return lesson('aim',dummy.id,'aim','Сбейте мишень','Щёлкните по красной мишени.');
      if(!seen.has('defend'))
        return lesson('defend','base','shield','Защитите штаб','Удержите штаб 15 волн.');
      return null;
    }
    if(run.wave===4&&run.upgradeChosen)complete('upgrade');
    if(run.wave===15&&!seen.has('boss')){
      const lane=view.attack.groups.find(g=>g.id==='boss').lane;
      return lesson('boss','gate:'+lane,'flag','Сверхтяж · '+directionLabel(lane),'Сначала шесть танков с двух сторон. Красная полоса — таран до 90 HP. Каждое минное поле остановит босса один раз. Перехват танком стоит до 55 HP. Бейте в корму или разбейте пластину. Зелёное кольцо — двойной урон.');
    }
    const prize=Object.values(run.weapons).find(g=>g.source&&g.location.kind==='reserve');
    if(prize&&!seen.has('trophy'))
      return lesson('trophy','base','medal',`${weaponLabel(prize.type)} на складе`,run.freeConnections?'Штаб → Склад. Первое подключение бесплатно.':'Штаб → Склад. Выберите орудие.');
    const hull=world.wrecks.find(o=>o.type==='medium'&&o.hp>0);
    if(hull&&!seen.has('wreck'))
      return lesson('wreck',hull.id,'tool','Используйте корпус','Нажмите на корпус. Мины или баррикада?');
    if(run.repairAvailable>0&&world.base.hp<world.base.maxHp&&!seen.has('repair'))
      return lesson('repair','base','shield','Штаб повреждён','Выберите штаб для ремонта.');
    return null;
  }
  return {show,skip,restart,dismiss,seen:id=>seen.has(id),get enabled(){return enabled;}};
}
function guideCard(tip){
  return `
    <div class="guide-copy"><span class="eyebrow">${icon(tip.symbol)} Обучение</span>
      <h3>${escape(tip.title)}</h3><p>${escape(tip.text)}</p>
      <small class="idle-tip" hidden>${['move','aim'].includes(tip.id)?'Можно сразу начать волну. Справка — в меню.':'Esc скрывает подсказку. В справке можно повторить обучение.'}</small>
      <div class="guide-actions">${button('Пропустить','skip-guide',{className:'quiet'})}
        ${button('Понятно','dismiss-guide',{className:'secondary'})}</div>
    </div>`;
}
module.exports={renderOnboarding,createGuide,guideCard};
