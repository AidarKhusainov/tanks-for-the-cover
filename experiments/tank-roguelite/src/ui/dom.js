'use strict';
const {weaponLabel}=require('./model.js');
const {icon}=require('./art.js');
function escape(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function button(label,action,{className='',disabled=false,title='',symbol}={}){
  return `<button type="button" class="${className}" data-action="${action}"${disabled?' disabled':''}${title?` title="${escape(title)}"`:''}>${symbol?icon(symbol):''}${escape(label)}</button>`;
}
function commandButton(label,command,className='',disabled=false){
  return `<button type="button" class="${className}" data-command="${escape(JSON.stringify(command))}"${disabled?' disabled':''}>${escape(label)}</button>`;
}
function origin(weapon){return weapon.source?`Трофей волны ${weapon.source.wave}`:'Стартовое';}
function weaponBadge(w){
  if(!w)return '<span class="empty">Без орудия</span>';
  return `<span class="weapon-badge ${w.type}">${weaponLabel(w.type)}${w.upgrades?.length?` +${w.upgrades.length}`:''}</span>`;
}
module.exports={escape,button,commandButton,weaponBadge,origin};
