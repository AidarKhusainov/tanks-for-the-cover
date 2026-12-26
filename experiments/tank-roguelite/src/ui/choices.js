'use strict';
const {escape,origin,button}=require('./dom.js');
const {directionLabel,weaponLabel,locationLabel,reasonLabel}=require('./model.js');
const {icon}=require('./art.js');
const {weaponsFor}=require('../domain/run/upgrades.js');
const symbols={range:'aim','opening-shot':'cannon',turret:'tank',acceleration:'up',retarget:'compass',barricade:'shield'};
function upgradeRecipient(card,run){
  if(card.available===false)return card.disabledReason==='weapon-unavailable'?'Нет подходящих орудий':reasonLabel(card.disabledReason);
  if(!card.weaponId)return card.targetLabel;
  const weapon=run.weapons[card.weaponId];
  if(!weapon)return 'Ствол недоступен';
  return `${weaponLabel(weapon.type)} · ${locationLabel(weapon.location)} · ${origin(weapon)}`;
}
function renderChoices(view){
  const {run,upgradeOffers}=view;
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
    </div>`;
}
function attackSummary(attack){
  if(!attack)return '';
  if(attack.duration||attack.groups.some(g=>g.whileBossAlive))
    return `<div class="attack-summary">${icon('compass')}<span>${escape(attack.warning)}</span></div>`;
  const lanes=[...new Set(attack.groups.map(g=>g.lane))];
  return `<div class="attack-summary">${icon('compass')}<span>Атака · ${lanes.map(directionLabel).join(', ')}${attack.queue?` · ${attack.queue.length} враг${attack.queue.length===1?'':attack.queue.length<5?'а':'ов'}`:''}</span></div>${attack.warning?`<p class="forecast">${escape(attack.warning)}</p>`:''}`;
}
module.exports={renderChoices,attackSummary};
