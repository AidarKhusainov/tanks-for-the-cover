'use strict';
const {escape,scrapMark}=require('./dom.js');
const {badge,icon}=require('./art.js');
const {formatNumber,weaponLabel,vehicleLabel}=require('./model.js');
const {shieldReady}=require('./signals.js');
const {FINAL_WAVE}=require('../content/waves.js');
const {BLUEPRINTS}=require('../content/economy.js');
const {descriptions}=require('../content/upgrades.js');

function ramImpact(threat,base){
 if(!threat)return '';
 if(threat.blockedByAlly)return 'Путь перекрыт';
 if(threat.lethalTank)return 'Танк не остановит';
 if(threat.kind==='player')return threat.tankDamage?'Перехват −'+formatNumber(threat.tankDamage)+' HP':'Перехват без урона';
 if(threat.kind==='mine')return 'Мина на пути';
 if(threat.kind==='base'){
  if(!threat.damage)return 'Штаб без урона';
  if(shieldReady(base))return 'Щит штаба готов';
  return base.hp<=threat.damage?'Штаб не выдержит':'Штаб −'+threat.damage+' HP';
 }
 return ['wall','enemy','point','barricade','wreck'].includes(threat.kind)?'Путь перекрыт':'';
}

function battleStatus(run){
 const {world,level,xp,nextLevel}=run;
 if(run.wave===FINAL_WAVE){
  const boss=world.enemies.find(e=>e.type==='boss'&&e.alive);
  if(!boss)return '';
  const time=t=>(Math.ceil(t*10)/10).toFixed(1).replace('.',',')+' с';
  let state='Открыта корма';
  if(boss.stun>1e-8)state='Оглушён '+time(boss.stun)+(boss.bossPhase==='pause'?' · ×2':'');
  else if(boss.bossPhase==='pause')state='Урон ×2 · '+time(boss.phaseTime);
  else if(boss.bossPhase==='warning'||boss.bossPhase==='charge'){
   state=boss.bossPhase==='warning'?'Таран · '+time(boss.phaseTime):'Таран!';
   const impact=ramImpact(boss.threat,world.base);
   if(impact)state+='<br>'+impact;
  }
  return `<span>Сверхтяж</span>${Math.ceil(boss.hp)} HP<i style="--progress:${100*boss.hp/boss.maxHp}%"></i><b>${state}</b>`;
 }
 if(run.mode!=='run')return '';
 const start=level===1?0:nextLevel-110;
 const progress=Math.min(100,100*(xp-start)/(nextLevel-start));
 const scrap=run.phase==='battle'?`<b>Лом ${run.scrap}</b>`:'';
 return `<span>Ур. ${level}</span>Опыт ${xp-start}/${nextLevel-start}<i style="--progress:${progress}%"></i>${scrap}`;
}

function levelPanel(run){
 const player=run.world.player;
 const wave=run.phase==='prep'?run.wave-1:run.wave;
 const trophy=Object.values(run.weapons).find(gun=>gun.source?.wave===wave);
 const reward=trophy?` Трофей волны — «${escape(weaponLabel(trophy.type))}».`:'';
 const cards=run.levelOffers.map((card,i)=>{
  const gun=run.weapons[card.weaponId];
  const blueprint=card.kind==='blueprint';
  const structure=card.id.split('-')[0];
  const art=blueprint?{base:'hq',point:'point',mine:'mine',barrier:'barricade'}[structure]:gun?.type||run.vehicle;
  const slot=!player.secondaryWeaponId?'':card.weaponId===player.weaponId?' · I':' · II';
  const shieldPlan=card.id==='base-shield';
  const label=shieldPlan?'Мастерская':blueprint?'Чертёж · '+({base:'Штаб',point:'Турель',mine:'Мины',barrier:'Баррикада'}[structure]):gun?weaponLabel(gun.type)+slot:vehicleLabel(run.vehicle);
  const balance=run.scrap-card.cost;
  const detail=card.installation
    ?'Установка '+(structure==='base'?'в штабе':'на одну турель')+' <span class="mount-cost">'+card.installation+' '+icon('scrap')+'<span class="sr-only"> ед. лома</span></span>'
    :blueprint?(structure==='mine'?'Только для новых полей':'Только для новых баррикад')
    :balance<0?'Не хватает '+(-balance)+' ед. лома':'Останется '+balance+' ед. лома';
  return `<button type="button" data-level-card="${i}" data-kind="${card.kind}"${balance<0?' disabled':''}>
    <span class="level-kind">${blueprint?icon(art):badge(art)}${escape(label)}</span>
    <strong>${shieldPlan?'Чертёж щита штаба':escape(card.title)}</strong><span class="level-effect">${escape(card.description).replace(/(\d) (с|HP)(?=[., ]|$)/g,'$1 $2')}</span>
    <span class="level-action"><small>${detail}</small>
      <b>${blueprint?'Изучить бесплатно':(gun?'Улучшить орудие':'Улучшить танк')+' '+scrapMark(-card.cost)}</b>
    </span></button>`;
 });
 return `<h2 class="level-heading" tabindex="-1">${icon('up')} Уровень ${run.level}<span>${icon('scrap')} Лом ${run.scrap}</span></h2>
  <p>Выберите одно улучшение. Отменить выбор нельзя. ${run.phase==='battle'?'Бой продолжится сразу.':'Волна отбита.'}${reward}</p>
  <div class="level-cards">${cards.join('')}</div>`;
}

function loadout(run){
 if(run.mode!=='run')return '';
 const names=ids=>ids.map(id=>descriptions[id]?.title).filter(Boolean).join(', ');
 const lines=[];
 const parts=names(run.upgrades.filter(id=>!BLUEPRINTS[id]));
 const plans=names(run.upgrades.filter(id=>BLUEPRINTS[id]));
 if(parts)lines.push(vehicleLabel(run.vehicle)+' · '+parts);
 if(plans)lines.push('Чертежи · '+plans);
 const p=run.world.player;
 for(const w of Object.values(run.weapons))if(w.upgrades.length){
  const place=w.id===p.weaponId?(p.secondaryWeaponId?'Башня I':'Танк'):w.id===p.secondaryWeaponId?'Башня II':
    w.location.kind==='base'?'Штаб':w.location.kind==='point'?'Турель':'Склад';
  lines.push(place+' · '+weaponLabel(w.type)+' · '+names(w.upgrades));
 }
 if(run.world.base.upgrades?.length)lines.push('Установлено в штабе · '+names(run.world.base.upgrades));
 return lines.length?`<details class="loadout"><summary>Улучшения за забег</summary>${lines.map(l=>'<p>'+escape(l)+'</p>').join('')}</details>`:'';
}
module.exports={levelPanel,loadout,battleStatus};
