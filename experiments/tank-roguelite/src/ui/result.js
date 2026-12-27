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
  }else add('point',result.lastPoint);
  return notes.length?`<ul class="battle-notes">${notes.join('')}</ul>`:'';
}

function renderResult(view,retryVehicle){
  const result=resultModel(view),won=result.outcome==='won',training=view.run.mode==='training';
  const vehicle=retryVehicle||result.retryVehicle;
  const title=won?'Штаб устоял':'Штаб потерян';
  const intro=won?'':breachText(result.breach);
  const controls=training?`<p>Ваш забег сохранён.</p>${button('Вернуться к забегу','training-exit',{className:'primary large',symbol:'undo'})}`:
    `<label class="field">Шасси для повтора<select data-role="retry-vehicle">${[...new Set([...view.profile.vehicles,'spider','hover'])].map(id=>
      `<option value="${id}"${vehicle===id?' selected':''}>${vehicleLabel(id)}</option>`).join('')}</select></label>
      ${button(result.retryLabel,'retry',{className:'primary large',symbol:'undo',title:'При повторе состав и направления атак сохранятся'})}
      ${button('В ангар','new-run',{className:'secondary large',symbol:'hangar'})}`;
  const unlocks=result.unlocks.map(id=>`<span>${badge(id)} ${id==='wheels'?vehicleLabel(id):weaponLabel(id)}</span>`);
  const achievements={'victory-wheels':'Победа на колёсах','gun-tank-and-point':'Попадания одним орудием с танка и турели'};
  const awards=(result.mastery||[]).map(id=>achievements[id]).filter(Boolean);
  if(result.recordImproved)awards.push('Личный рекорд');
  const breach=!won&&Number.isFinite(result.breach?.x)&&Number.isFinite(result.breach?.y);
  return `<section class="result" aria-labelledby="result-title">
    <span class="eyebrow">${icon(won?'medal':'flag')} ${escape(view.arena.name)}</span>
    <h2 id="result-title">${title} <span class="result-wave">${icon('flag')}<span class="sr-only">Волна </span>${result.wave}/${training?3:15}</span></h2>
    ${intro?`<p class="result-intro">${escape(intro)}</p>`:''}
    ${breach?button('Показать место прорыва','breach',{className:'quiet',symbol:'pin'}):''}
    <div class="result-stats">
      <div>${icon('clock')}<strong>${result.time}</strong><span>В бою</span></div>
      <div>${icon('aim')}<strong>${result.kills}</strong><span>Подбито</span></div>
    </div>
    ${unlocks.length?`<div class="unlock"><h3>Теперь в ангаре</h3>${unlocks.join('')}</div>`:''}
    ${awards.map(text=>`<p class="reward">${icon('medal')} ${text}</p>`).join('')}
    ${battleNotes(view.run,result)}
    ${controls}
    <div class="action-row">${button('Скачать игру','download',{className:'quiet',symbol:'download'})}
      ${button('Экспорт журнала','export-journal',{className:'quiet journal',symbol:'file'})}</div>
  </section>`;
}
module.exports={renderResult};
