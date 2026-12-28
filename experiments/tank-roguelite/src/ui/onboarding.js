'use strict';
const {escape,button}=require('./dom.js');
const {icon}=require('./art.js');
const {weaponLabel}=require('./model.js');
const fromGate={north:'с севера',east:'с востока',west:'с запада',south:'с юга'};
function untouchedTarget(world){
  return world.enemies.find(e=>e.kind==='target'&&e.alive&&e.hp===e.maxHp);
}
function renderOnboarding(view,showLaunch=true){
  const run=view.run,tutorial=view.tutorial;
  if(run.mode==='training'){
    const [title,text]=tutorial.complete?['Три волны отбиты','Можно вернуться в свой забег. Награды и потери в него не перейдут.']:
      tutorial.canContinue?['Волна 2 — Огнемёт','Подбейте тяжёлый танк за разметкой ворот, чтобы остался корпус.']:
      tutorial.step===1?['Защитите штаб','Двигайтесь клавишами WASD. Наводите мышь на врагов и стреляйте левой кнопкой.']:
      run.wave===2?['Добудьте огнемёт','Дайте тяжёлому танку выехать из восточных ворот. Подбейте его за разметкой, чтобы остался корпус.']:
      ['Удержите оборону','Поставьте трофей на танк, штаб или тяжёлый корпус. Можно начать бой и без трофея.'];
    if(!showLaunch)return `<section class="lesson-goal">
      <details><summary data-lesson="goal">${title}</summary><p>${text}</p></details>
      <button type="button" data-action="training-exit" aria-label="Вернуться к забегу" title="Вернуться к забегу">${icon('undo')}</button>
    </section>`;
    return `<section class="onboarding">
      <span class="eyebrow">${icon('aim')} Тренировка</span><h2>${title}</h2><p>${text}</p>
      <div class="action-row">
      ${showLaunch&&tutorial.canStart?button('Начать учебную волну','start-wave',{className:'primary large',symbol:'play'}):''}
      ${tutorial.canContinue?button('К подготовке','training-next',{className:'primary large',symbol:'tool'}):''}
      ${button('Вернуться к забегу','training-exit',{className:tutorial.complete?'primary':'quiet',symbol:'undo'})}
      </div></section>`;
  }
  const hit=!untouchedTarget(run.world);
  return `<strong>${hit?'Попадание!':'Защитите штаб'}</strong><small>Первая атака ${fromGate[view.attack.groups[0].lane]}</small>`;
}

const GUIDE_KEY='tanks-for-the-cover:roguelite:guide:v1';
const LESSONS=['move','aim','defend','wreck','trophy','repair','upgrade','boss'];
function createGuide(storage){
  let saved='',current=null,battleWave=0;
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
    if(run.mode!=='run'||screen||run.paused)return null;
    if(run.phase==='battle'){
      // Track entry even with hints off. Resuming after a reset is not a new wave.
      if(battleWave===run.wave)return null;
      battleWave=run.wave;
      if(enabled&&run.wave===1)complete('move','aim','defend');
      if(enabled&&run.wave===15)complete('boss');
      return null;
    }
    battleWave=0;
    if(!enabled||!['deployment','prep'].includes(run.phase))return null;
    const {world}=run;
    const lesson=(id,target,symbol,title,text)=>current={id,target,symbol,title,text};
    if(run.phase==='deployment'){
      const dummy=untouchedTarget(world);
      if(!dummy)complete('move','aim');
      else if(run.firstMovement)complete('move');
      if(dummy&&!run.firstMovement&&seen.has('move'))return null;
      if(dummy&&!run.firstMovement)
        return lesson('move','player','tank','Выведите танк','WASD или стрелки');
      if(dummy&&seen.has('aim'))return null;
      if(dummy)
        return lesson('aim',dummy.id,'aim','Попадите в мишень','Цельтесь мышью. Выстрел — ЛКМ или пробел.');
      if(!seen.has('defend'))
        return lesson('defend','base','shield','Удержите штаб 15 волн',`Первая атака ${fromGate[view.attack.groups[0].lane]}.`);
      return null;
    }
    if(run.wave===4&&run.upgradeChosen)complete('upgrade');
    if(run.wave===15&&!seen.has('boss')){
      const lane=view.attack.groups.find(g=>g.id==='boss').lane;
      return lesson('boss','gate:'+lane,'flag','Сверхтяж '+fromGate[lane],'Уходите с красной полосы. Пока горит зелёное кольцо, попадания наносят двойной урон.');
    }
    const prize=Object.values(run.weapons).find(g=>g.source&&g.location.kind==='reserve');
    if(prize&&!seen.has('trophy'))
      return lesson('trophy','base','medal',`${weaponLabel(prize.type)} на складе`,run.freeConnections?'Откройте склад в штабе. Первое орудие на штабе или турели ставится бесплатно.':'Откройте склад в штабе и выберите орудие.');
    const hull=world.wrecks.find(o=>o.type==='medium'&&o.hp>0);
    if(hull&&!seen.has('wreck'))
      return lesson('wreck',hull.id,'tool','Средний корпус','Корпус служит укрытием. Нажмите на корпус, чтобы открыть меню.');
    if(run.repairAvailable>0&&world.base.hp<world.base.maxHp&&!seen.has('repair'))
      return lesson('repair','base','tool','Штаб повреждён','Нажмите на штаб, чтобы узнать цену ремонта.');
    return null;
  }
  return {show,skip,restart,dismiss,seen:id=>seen.has(id),get enabled(){return enabled;}};
}
function guideCard(tip){
  const hint=tip.id==='move'?'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> или стрелки':escape(tip.text);
  return `
    <div class="guide-copy">
      <h3>${icon(tip.symbol)} ${escape(tip.title)}</h3><p>${hint}</p>
      <div class="guide-actions">${button('Без подсказок','skip-guide',{className:'quiet'})}
        ${button('Понятно','dismiss-guide',{className:'secondary'})}</div>
    </div>`;
}
function guideSettings(enabled,restarted=false){
  const status=restarted?'Включены заново':enabled?'Вкл.':'Выкл.';
  return `<h3>Подсказки <span role="status" class="${enabled?'reward':''}">${status}</span></h3>
    <div class="action-row">
      ${button(enabled?'Показать подсказки заново':'Включить подсказки','enable-guide',{symbol:enabled?'undo':'check'})}
      ${enabled?button('Отключить','skip-guide',{className:'quiet'}):''}
    </div>`;
}
module.exports={renderOnboarding,createGuide,guideCard,guideSettings};
