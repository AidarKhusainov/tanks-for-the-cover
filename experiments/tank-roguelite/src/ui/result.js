'use strict';
const {escape,button}=require('./dom.js');
const {icon,badge}=require('./art.js');
const {resultModel,weaponLabel,vehicleLabel,barricadeReport}=require('./model.js');

function breachText(breach){
  if(!breach)return '';
  if(breach.source?.weaponType==='charge'){
    return `Таран нанёс ${Math.ceil(breach.damage)} урона. У штаба оставалось ${Math.ceil(breach.hpBefore)} HP.`;
  }
  const gates={west:'западных',east:'восточных',north:'северных',south:'южных'};
  if(gates[breach.lane]){
    const report=Number.isFinite(breach.damage)&&Number.isFinite(breach.hpBefore)
      ?` Урон — ${Math.ceil(breach.damage)}. У штаба оставалось ${Math.ceil(breach.hpBefore)} HP.`:'';
    return `Последний удар нанёс танк из ${gates[breach.lane]} ворот.`+report;
  }
  if(breach.damage!=null)return `Последнее попадание нанесло ${Math.ceil(breach.damage)} урона. У штаба оставалось ${Math.ceil(breach.hpBefore)} HP.`;
  return Object.hasOwn(breach,'lane')?'':breach.description;
}
function battleNotes(run,result){
  const notes=[];
  const add=(symbol,text)=>{if(text)notes.push(`<li>${icon(symbol)}<span>${escape(text)}</span></li>`);};
  if(result.barricadeSlow)add('barricade',barricadeReport(result.barricadeSlow));
  if(run.world){
    const count=run.world.emplacements.filter(p=>p.kind==='point'&&p.hp>0).length;
    const loss=run.lastPointLoss?`Турель уничтожена на ${run.lastPointLoss.wave}-й волне.`:'';
    const saved=count===1?'Одна турель уцелела.':count===2?'Обе турели уцелели.':'';
    add('point',[loss,saved].filter(Boolean).join(' '));
    const trophy=Object.keys(run.stats.weaponUsage||{}).map(id=>run.weapons[id]).find(gun=>gun?.source);
    if(trophy&&!result.unlocks.includes(trophy.type))add(trophy.type,trophy.type==='flame'?'Трофейный огнемёт поразил цель.':trophy.type==='cannon'?'Трофейная пушка поразила цель.':'Трофейная «Тесла» поразила цель.');
  }else{
    add('point',result.lastPoint);
    add('medal',result.highlight);
  }
  return notes.length?`<ul class="battle-notes">${notes.join('')}</ul>`:'';
}

function renderResult(view,retryVehicle){
  const result=resultModel(view),won=result.outcome==='won',training=view.run.mode==='training';
  const vehicle=retryVehicle||result.retryVehicle;
  const title=won?'Штаб устоял':`Штаб потерян на ${result.wave}-й волне`;
  const intro=won?'Сверхтяж уничтожен. Все 15 волн отбиты.':breachText(result.breach);
  const retryLabel=vehicle==='wheels'&&result.retryVehicle==='wheels'?'Повторить на колёсах':'Повторить расклад';
  const controls=training?`<p>Ваш забег сохранён.</p>${button('Вернуться к забегу','training-exit',{className:'primary large',symbol:'undo'})}`:
    `<label class="field">Шасси для повтора<select data-role="retry-vehicle">${[...new Set([...view.profile.vehicles,'spider','hover'])].map(id=>
      `<option value="${id}"${vehicle===id?' selected':''}>${vehicleLabel(id)}</option>`).join('')}</select></label>
      ${button(retryLabel,'retry',{className:'primary large',symbol:'undo'})}
      <p class="muted">При повторе состав и направления атак сохранятся.</p>
      ${button('Новый забег','new-run',{className:'secondary large',symbol:'hangar'})}`;
  const unlocks=result.unlocks.map(id=>`<span>${badge(id)} ${id==='wheels'?vehicleLabel(id):weaponLabel(id)}</span>`);
  const breach=!won&&Number.isFinite(result.breach?.x)&&Number.isFinite(result.breach?.y);
  return `<section class="result" aria-labelledby="result-title">
    <span class="eyebrow">${icon(won?'medal':'flag')} ${escape(view.arena.name)}</span>
    <h2 id="result-title">${title}</h2>
    ${intro?`<p class="result-intro">${escape(intro)}</p>`:''}
    <div class="result-stats">
      <div>${icon('flag')}<strong>${result.wave}/${training?3:15}</strong><span>Волна</span></div>
      <div>${icon('clock')}<strong>${result.time}</strong><span>В бою</span></div>
      <div>${icon('aim')}<strong>${result.kills}</strong><span>Подбито</span></div>
    </div>
    ${unlocks.length?`<div class="unlock"><h3>Теперь в ангаре</h3>${unlocks.join('')}</div>`:''}
    ${controls}
    ${breach?button('Показать место прорыва','breach',{className:'large',symbol:'pin'}):''}
    ${battleNotes(view.run,result)}
    <div class="action-row">${button('Выгрузить журнал','export-journal',{className:'quiet',symbol:'book'})}
      ${button('Скачать игру','download',{className:'quiet',symbol:'download'})}</div>
  </section>`;
}
module.exports={renderResult};
