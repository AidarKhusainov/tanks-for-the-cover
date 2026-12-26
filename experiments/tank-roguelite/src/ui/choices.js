'use strict';
const {escape,origin,button}=require('./dom.js');
const {directionLabel,weaponLabel,locationLabel,reasonLabel}=require('./model.js');
const {icon,badge}=require('./art.js');
const {weaponsFor}=require('../domain/run/upgrades.js');
const {UPGRADE_EFFECTS}=require('../content/weapons.js');
const benefits={
  range:['cannon','Дальность','range','aim'],
  'opening-shot':['cannon','Урон после '+UPGRADE_EFFECTS.openingRest+' с паузы','openingShot','clock'],
  turret:['tank','Поворот башни','turret','undo'],
  acceleration:['tank','Ускорение','acceleration','up'],
  retarget:['point','Время смены цели','retarget'],
  barricade:['barricade','Прочность','barricade']
};
function upgradeRecipient(card,run){
  if(card.available===false)return card.disabledReason==='weapon-unavailable'?'Нет подходящих орудий':reasonLabel(card.disabledReason);
  if(!card.weaponId)return card.targetLabel;
  const weapon=run.weapons[card.weaponId];
  if(!weapon)return 'Орудие недоступно';
  return `${locationLabel(weapon.location)}, ${weaponLabel(weapon.type)}, ${origin(weapon)}`;
}
function renderChoices(view){
  const {run,upgradeOffers}=view;
  if(!upgradeOffers.length||run.upgradeChosen)return '';
  return `
    <div class="upgrade-options">${upgradeOffers.map(card=>{
      const disabled=card.available===false||card.weaponId&&!run.weapons[card.weaponId];
      const single=!disabled&&card.weaponId&&weaponsFor(run,card.id).length===1;
      const [symbol,benefit,effect,mark]=benefits[card.id];
      const illustration=single?run.weapons[card.weaponId].type:symbol==='tank'?run.vehicle:symbol;
      const percent=Math.round(100*(UPGRADE_EFFECTS[effect]-1));
      const delta=(percent>0?'+':'−')+Math.abs(percent)+'%';
      const name=single?card.title+'. '+upgradeRecipient(card,run)+'. ':card.title+'. ';
      const detail=disabled?upgradeRecipient(card,run):card.description;
      return `<button type="button" class="upgrade-option" data-upgrade="${card.id}"${disabled?' disabled':single?` data-weapon="${escape(card.weaponId)}"`:''}
        aria-pressed="false" aria-label="${escape(name+detail)}">
        <span class="upgrade-art">${badge(illustration)}${mark?icon(mark):''}</span><span><strong>${escape(card.title)}</strong>
        <small>${disabled?escape(detail):escape(benefit)+' <b>'+delta+'</b>'}</small></span>
      </button>`;
    }).join('')}</div>
    <div class="upgrade-reserve"></div>
    <div class="upgrade-links">
      ${button('К карте','inspect',{className:'quiet',symbol:'compass'})}
    </div>`;
}
function attackSummary(attack){
  if(!attack)return '';
  if(attack.duration||attack.groups.some(g=>g.whileBossAlive))
    return `<div class="attack-summary">${icon('compass')}<span>${escape(attack.warning)}</span></div>`;
  const lanes=[...new Set(attack.groups.map(g=>g.lane))];
  const count=attack.queue?.length||0;
  const group=count?'<span>'+icon('tank')+count+' '+(count===1?'танк':count<5?'танка':'танков')+'</span>':'';
  return `<div class="attack-summary">${icon('compass')}<span>${escape(lanes.map(directionLabel).join(', '))}</span>${group}</div>${attack.warning?`<p class="forecast">${escape(attack.warning)}</p>`:''}`;
}
module.exports={renderChoices,attackSummary};
