'use strict';
const {escape,origin,button}=require('./dom.js');
const {directionLabel,weaponLabel,locationLabel,reasonLabel}=require('./model.js');
const {icon}=require('./art.js');
const {weaponsFor}=require('../domain/run/upgrades.js');
const symbols={range:'aim','opening-shot':'cannon',turret:'tank',acceleration:'up',retarget:'compass',barricade:'shield'};
const unitNames={light:'лёгкий',medium:'средний',heavy:'тяжёлый',boss:'сверхтяж'};
function upgradeRecipient(card,run){
  if(card.available===false)return reasonLabel(card.disabledReason);
  if(!card.weaponId)return card.targetLabel;
  const weapon=run.weapons[card.weaponId];
  if(!weapon)return 'Ствол недоступен';
  return `${weaponLabel(weapon.type)} · ${locationLabel(weapon.location)} · ${origin(weapon)}`;
}
function describeComposition(types){
  const counts={};
  for(const entry of types)counts[entry.split(':')[0]]=(counts[entry.split(':')[0]]||0)+1;
  return Object.entries(counts).map(([type,n])=>`${n} × ${unitNames[type]}`).join(' · ');
}
function renderChoices(view,step){
  const {run,scoutChoices,upgradeOffers}=view;
  if(step==='scout')return `<section class="choice-section">
    <span class="eyebrow">${icon('compass')} Разведка · Волна ${run.wave}</span>
    <h2>Выберите отряд</h2>
    <p>К основной атаке добавится один отряд. Выберите, за какой наградой пойдёте.</p>
    ${scoutChoices.map(card=>`<button type="button" class="choice-card" data-scout="${card.id}" aria-pressed="${run.choices[run.wave]===card.id}">
      <small>${directionLabel(card.lane)} · ${describeComposition(card.types)}</small>
      <strong>${escape(card.title)}</strong><span>${escape(card.risk)}</span><b>+ ${escape(card.reward)}</b>
    </button>`).join('')}
    <p class="muted">До начала боя отряд можно сменить.</p></section>`;
  if(!upgradeOffers.length||run.upgradeChosen)return '';
  return `<div class="upgrade-lead"><strong>Что улучшить?</strong><small>Один бонус до конца забега</small></div>
    <div class="upgrade-options">${upgradeOffers.map(card=>{
      const disabled=card.available===false||card.weaponId&&!run.weapons[card.weaponId];
      const single=!disabled&&card.weaponId&&weaponsFor(run,card.id).length===1;
      const title=single?upgradeRecipient(card,run):card.description;
      return `<button type="button" class="upgrade-option" data-upgrade="${card.id}"${disabled?' disabled':single?` data-weapon="${escape(card.weaponId)}"`:''}
        aria-pressed="false" title="${escape(title)}">
        ${icon(symbols[card.id])}<span><strong>${escape(card.title)}</strong>
        <small>${escape(disabled?upgradeRecipient(card,run):card.description)}</small></span>
      </button>`;
    }).join('')}</div>
    <div class="upgrade-reserve"></div>
    <div class="upgrade-links">
      ${button('Осмотреть карту','inspect',{className:'quiet'})}
      ${scoutChoices.length?button('Сменить отряд','choose-scout',{className:'quiet'}):''}
    </div>`;
}
function attackSummary(attack){
  if(!attack)return '';
  const lanes=[...new Set(attack.groups.map(g=>g.lane))];
  return `<div class="attack-summary">${icon('compass')}<span>Атака · ${lanes.map(directionLabel).join(', ')}${attack.queue?` · ${attack.queue.length} враг${attack.queue.length===1?'':attack.queue.length<5?'а':'ов'}`:''}</span></div>${attack.warning?`<p class="forecast">${escape(attack.warning)}</p>`:''}`;
}
module.exports={renderChoices,attackSummary,describeComposition};
