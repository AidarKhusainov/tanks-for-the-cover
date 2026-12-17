'use strict';
const {escape,origin,button,scrapMark}=require('./dom.js');
const {directionLabel,weaponLabel,locationLabel,reasonLabel}=require('./model.js');
const {icon}=require('./art.js');
const {weaponsFor}=require('../domain/run/upgrades.js');
const {ECONOMY}=require('../content/economy.js');
function reward(card){
  const carrier=card.types.find(t=>t.includes(':'))?.split(':')[1];
  const scrap=card.types.filter(t=>t==='light').length*ECONOMY.lightKill;
  const rewards=[];
  if(carrier)rewards.push(icon(carrier)+' '+weaponLabel(carrier)+' за носителя');
  if(scrap)rewards.push(scrapMark(scrap)+' за лёгких');
  return rewards.join(' · ');
}
const symbols={range:'aim','opening-shot':'cannon',turret:'tank',acceleration:'up',retarget:'compass',barricade:'shield'};
const unitNames={light:'лёгкий',medium:'средний',heavy:'тяжёлый',boss:'сверхтяж'};
function upgradeRecipient(card,run){
  if(card.available===false)return card.disabledReason==='weapon-unavailable'?'Нет подходящих орудий':reasonLabel(card.disabledReason);
  if(!card.weaponId)return card.targetLabel;
  const weapon=run.weapons[card.weaponId];
  if(!weapon)return 'Ствол недоступен';
  return `${weaponLabel(weapon.type)} · ${locationLabel(weapon.location)} · ${origin(weapon)}`;
}
function compositionIcons(types){
  const kinds=types.map(t=>t.split(':')[0]);
  return [...new Set(kinds)].map(kind=>{
    const count=kinds.filter(t=>t===kind).length;
    return `<span>${icon(kind)} ${count>1?count+' × ':''}${unitNames[kind]}</span>`;
  }).join('');
}
function renderChoices(view,step){
  const {run,scoutChoices,upgradeOffers}=view;
  if(step==='scout')return `<section class="choice-section">
    <div class="scout-lead">${icon('compass')} Выберите дополнительных врагов${run.wave===6?' · резерв в 5,8–8,8 с. Задержка при вызове сапёра на этой дороге.':''}</div>
    ${scoutChoices.map((card,i)=>`<button type="button" class="choice-card${scoutChoices[0].lane===scoutChoices[1]?.lane?(i?' pair-last':' pair-first'):''}" data-scout="${card.id}" data-lane="${card.lane}" aria-pressed="${run.choices[run.wave]===card.id}">
      <small>${icon('pin')} ${directionLabel(card.lane)}</small>
      <strong>${escape(card.title)}</strong>
      <span class="units">${compositionIcons(card.types)}</span>
      <span>${escape(card.risk)}</span><b>${reward(card)}</b>
    </button>`).join('')}
    ${button('Осмотреть карту','inspect',{className:'inspect',symbol:'pin'})}
    </section>`;
  if(!upgradeOffers.length||run.upgradeChosen)return '';
  return `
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
  if(attack.groups.some(g=>g.whileBossAlive))
    return `<div class="attack-summary">${icon('compass')}<span>${escape(attack.warning)}</span></div>`;
  const lanes=[...new Set(attack.groups.map(g=>g.lane))];
  return `<div class="attack-summary">${icon('compass')}<span>Атака · ${lanes.map(directionLabel).join(', ')}${attack.queue?` · ${attack.queue.length} враг${attack.queue.length===1?'':attack.queue.length<5?'а':'ов'}`:''}</span></div>${attack.warning?`<p class="forecast">${escape(attack.warning)}</p>`:''}`;
}
module.exports={renderChoices,attackSummary};
