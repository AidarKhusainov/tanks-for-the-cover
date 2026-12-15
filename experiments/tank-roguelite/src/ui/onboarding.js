'use strict';
const {escape,button}=require('./dom.js');
const {icon,panorama}=require('./art.js');
const {directionLabel,weaponLabel}=require('./model.js');
function renderOnboarding(view){
  const run=view.run,tutorial=view.tutorial;
  if(run.mode==='training')return `<section class="onboarding"><span class="eyebrow">${tutorial.complete?'Учебные бои завершены':`Учебный выезд · ${tutorial.step}/2`}</span><h2>${escape(tutorial.title)}</h2><p>${escape(tutorial.text)}</p><div class="action-row">${tutorial.canStart?button('Начать учебную волну','start-wave',{className:'primary large',symbol:'play'}):''}${tutorial.canContinue?button('Следующий эпизод','training-next',{className:'primary large'}):''}${button(tutorial.complete?'Вернуться к своему забегу':'Завершить обучение','training-exit',{className:tutorial.complete?'primary':'quiet'})}</div><p class="muted">Обучение не меняет рекорды и открытия.</p></section>`;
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
      if(run.wave===8)complete('boss');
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
        return lesson('move','player','tank','Выведите танк','Это ваш танк. Нажмите W, A, S, D или стрелки, чтобы тронуться с места.');
      if(dummy&&seen.has('aim'))return null;
      if(dummy)
        return lesson('aim',dummy.id,'aim','Сбейте мишень','Наведите мышь на красную мишень. Нажмите левую кнопку мыши или пробел.');
      if(!seen.has('defend'))
        return lesson('defend','base','shield','Защитите штаб','Перехватите врагов у красных ворот. Чтобы победить, удержите штаб все 8 волн. Начните первую волну, когда будете готовы.');
      return null;
    }
    if(run.wave===4&&run.upgradeChosen)complete('upgrade');
    if(run.wave===8&&!seen.has('boss'))
      return lesson('boss','gate:north','flag','Сверхтяж с севера','Красная полоса — таран на 90 HP. Его остановят мина или выживший танк. Перехват стоит до 55 HP. После рывка бейте в зелёное кольцо — двойной урон.');
    const prize=Object.values(run.weapons).find(g=>g.source&&g.location.kind==='reserve');
    if(prize&&!seen.has('trophy'))
      return lesson('trophy',prize.id,'medal',`Трофей · ${weaponLabel(prize.type)}`,'Нажмите на орудие в резерве. Выберите, где его установить. С тяжёлого корпуса или штаба оно стреляет само.');
    const hull=world.wrecks.find(o=>o.type==='medium'&&o.hp>0);
    if(hull&&!seen.has('wreck'))
      return lesson('wreck',hull.id,'tool','Используйте корпус','Нажмите на подбитый танк. Проверьте, где пройдут враги, если поставить баррикаду или мины.');
    if(run.repairAvailable>0&&world.base.hp<world.base.maxHp&&!seen.has('repair'))
      return lesson('repair','base','shield','Штаб повреждён','Нажмите на штаб, чтобы посмотреть доступный ремонт. Часть урона останется до конца забега.');
    return null;
  }
  return {show,skip,restart,dismiss,seen:id=>seen.has(id),get enabled(){return enabled;}};
}
function guideCard(tip){
  return `${tip.id==='move'?panorama():''}
    <div class="guide-copy"><span class="eyebrow">${icon(tip.symbol)} Обучение</span>
      <h3>${escape(tip.title)}</h3><p>${escape(tip.text)}</p>
      <small class="idle-tip" hidden>${['move','aim'].includes(tip.id)?'Можно сразу начать волну. Кнопка с книгой откроет справку.':'Esc скрывает подсказку. В справке можно повторить обучение.'}</small>
      <div class="guide-actions">${button('Пропустить обучение','skip-guide',{className:'quiet'})}
        ${button('Понятно','dismiss-guide',{className:'secondary'})}</div>
    </div>`;
}
module.exports={renderOnboarding,createGuide,guideCard};
