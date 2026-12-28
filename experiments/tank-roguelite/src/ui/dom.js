'use strict';
const {weaponLabel}=require('./model.js');
const {icon,badge}=require('./art.js');
function escape(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function button(label,action,{className='',disabled=false,title='',symbol}={}){
  return `<button type="button" class="${className}" data-action="${action}"${disabled?' disabled':''}${title?` title="${escape(title)}"`:''}>${symbol?icon(symbol):''}${escape(label)}</button>`;
}
function scrapMark(delta){
  const n=(delta<0?'−':'+')+Math.abs(delta);
  return `<span class="amount ${delta<0?'pay':'gain'}" title="${n} ед. лома"><span aria-hidden="true">${n} ${icon('scrap')}</span><span class="sr-only">${n} ед. лома</span></span>`;
}
function commandButton(label,command,{symbol,artwork,equipApply=false,detail='',cost=0,refund=0,balance='',disabled=false,danger=false}){
  const amount=refund-cost;
  const sign=(amount>0?'+':'−')+Math.abs(amount);
  const change=balance?`<span class="scrap-balance">Лом ${escape(balance)}</span>`:'';
  return `<button type="button" class="operation${danger?' danger':''}" data-command="${escape(JSON.stringify(command))}"${equipApply?' data-equip-apply':''}${disabled?' disabled':''}>
    ${artwork?badge(artwork):icon(symbol)}<span class="operation-title">${escape(label)}</span>${amount?`<b class="cost">${sign}<span class="sr-only">ед. лома</span>${icon('scrap')}${change}</b>`:''}
    ${detail?`<span class="consequence">${escape(detail)}</span>`:''}</button>`;
}
function origin(weapon){return weapon.source?`Трофей волны ${weapon.source.wave}`:'Стартовое';}
function weaponBadge(w){
  if(!w)return '<span class="empty">Без орудия</span>';
  return `<span class="weapon-badge ${w.type}">${weaponLabel(w.type)}${w.upgrades?.length?` +${w.upgrades.length}`:''}</span>`;
}
module.exports={scrapMark,escape,button,commandButton,weaponBadge,origin};
