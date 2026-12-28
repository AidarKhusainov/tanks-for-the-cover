'use strict';
const {icon,badge}=require('./art.js');
const {showsTrophy,TROPHY_DIAMOND}=require('./sprites.js');
const {escape}=require('./dom.js');
const {TESLA_TIMING,gateLabel,directionLabel,armorHint,weaponLabel,vehicleLabel}=require('./model.js');
const {weaponStats}=require('../domain/battle/weapons.js');
const {WEAPONS,UPGRADE_EFFECTS}=require('../content/weapons.js');
const {ENEMIES}=require('../content/vehicles.js');

const number=n=>String(+n.toFixed(2)).replace('.',',');
const cells=n=>number(n)+' '+(!Number.isInteger(n)||n>=2&&n<=4?'клетки':'клеток');
const interval=spec=>spec.capacity?TESLA_TIMING.interval:'Перезарядка';
const names={light:'Лёгкий танк',medium:'Средний танк',heavy:'Тяжёлый танк',boss:'Сверхтяж'};
const approaches={west:'с запада',east:'с востока',north:'с севера',south:'с юга'};
const vehicleName=run=>({wheels:'Колёсный танк',tracks:'Гусеничный танк'})[run.vehicle]||vehicleLabel(run.vehicle);

// Use the same red hull, gold carrier turret and gun colours as the field.
function portrait(entry){
  const {type,weaponType}=entry,trophy=showsTrophy(entry);
  const scale={light:.75,medium:.92,heavy:1,boss:1.08}[type];
  const cylinder=weaponType==='tesla'?'#ce83ff':weaponType==='flame'?'#ff892c':'#a4c5d7';
  const barrel=y=>`<g transform="translate(0 ${y})"><path d="M6-3h20v6H6Z" fill="${cylinder}" stroke="#142333" stroke-width="2"/>
    <path d="M8-1h16" stroke="#fff5ce"/><path d="M22-4h5v8h-5Z" fill="${cylinder}" stroke="#142333" stroke-width="1.8"/></g>`;
  return `<svg class="trial-tank" viewBox="-24 -19 56 38" aria-hidden="true">
    <g transform="scale(${scale})" stroke-linejoin="round">
      <rect x="-19" y="-16" width="37" height="32" fill="#111f2f" rx="3"/>
      <path d="M-17-12h34m-34 24h34" stroke="#899499" stroke-width="5" stroke-dasharray="3 2"/>
      <path d="M-17-9h33V9h-33Z" fill="#ce3b36" stroke="#142333" stroke-width="2"/>
      <path d="M-16-7h29" stroke="#ffc570" stroke-width="2"/>
      <path d="M-14-4v9m3-9v9" stroke="#842d3a" stroke-width="2"/>
      ${type==='heavy'||type==='boss'?'<path d="M-14-11h29m-29 22h29" stroke="#ff6248" stroke-width="3"/>':''}
      ${type==='boss'?barrel(-5)+barrel(5):barrel(0)}
      ${trophy?`<circle r="9" fill="#142333" stroke="#ffe075" stroke-width="2"/>
        <rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" fill="${TROPHY_DIAMOND}"/>`:
        `<rect x="-8" y="-8" width="18" height="16" rx="${type==='light'?8:4}" fill="#ff6248" stroke="#142333" stroke-width="2.5"/>
        <path d="M-5-3h11v8H-5Z" fill="#ae3430"/><path d="M-5-4h8" stroke="#ffe09a" stroke-width="2"/>`}
    </g></svg>`;
}

function arrival(entry,index,previous){
  const name=entry.miniHp?'Мини-босс':names[entry.type];
  const hp=entry.miniHp||(entry.type==='boss'?ENEMIES.boss.maxHp:0);
  const extra=[entry.carrier?weaponLabel(entry.weaponType):'',hp?hp+' HP':''].filter(Boolean).join(' ');
  const time=number(entry.at)+' с';
  const reserve=entry.pack>0;
  return `<li${previous&&entry.at-previous.at>=2?' class="spaced"':''}>
    <button type="button" data-trial-index="${index}" aria-pressed="${!previous}" data-trial-name="${name}"
      aria-label="${name}${extra?', '+extra:''}, выезд ${reserve?'не раньше чем ':''}через ${time}">
      ${portrait(entry)}${entry.carrier?'<i>'+icon(entry.weaponType)+'</i>':''}<time>${reserve?'≥':''}${time}</time>
    </button>
    <span class="trial-name"><span>${name}</span>${extra?' <b>'+extra+'</b>':''}</span></li>`;
}

function laneHeader(lane,lanes){
  const switches=lanes.filter(other=>other!==lane).map(other=>
    `<button type="button" data-trial-lane="${other}" aria-label="${gateLabel(other)}" title="${gateLabel(other)}">${icon('up')}</button>`);
  return `<div class="trial-gates"><h4>${icon('compass')}<span>${gateLabel(lane)}</span><span>${directionLabel(lane)}</span></h4>${switches.join('')}</div>`;
}

function firingButton(spec,enabled,gun){
  if(!spec)return '<div class="trial-empty">На танке нет орудия</div>';
  const power=number(gun?.upgrades.includes('opening-shot')?WEAPONS[spec.id].damage:spec.damage*(spec.pellets||1)),range=number(spec.range),cooldown=number(spec.cooldown)+' с';
  const description=`Урон ${power}. Дальность ${cells(spec.range)}. ${interval(spec)} ${cooldown}.`;
  const hit='<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 2 2 6 7-2-4 6 5 4-7 1-3 5-3-5-7-1 5-4-4-6 7 2Z"/></svg>';
  return `<button type="button" class="primary" data-trial-fire aria-label="Пробный выстрел. ${description}"${enabled?'':' disabled'}>
    ${badge(spec.id)}<span>Пробный выстрел<span class="trial-stats">
      <span>${hit}${power}</span><span>${icon('aim')}${range}</span><span>${icon('clock')}${cooldown}</span>
    </span></span></button>`;
}

function gunHeader(run,canEquip,gun,secondary){
  const p=run.world.player;
  const vehicle=vehicleName(run);
  const label=gun?weaponLabel(gun.type):'Выбрать';
  if(p.secondaryWeaponId){
    const tab=(slot,index,active)=>`<button type="button" data-trial-slot="${slot}" aria-pressed="${active}">${index}</button>`;
    const swap=canEquip?`<button type="button" data-branch="${secondary?'secondary':'equipment'}" aria-label="Сменить орудие. ${label}">${icon('swap')}</button>`:'';
    return `<div class="trial-weapon twin">${tab('tank','I',!secondary)}${tab('secondary','II',secondary)}<b>${label}</b>${swap}</div>`;
  }
  const weapon=canEquip&&run.phase==='prep'?
    `<button type="button" data-branch="equipment" aria-label="${gun?'Сменить орудие. '+label:'Установить орудие'}">${label}${icon('swap')}</button>`:
    `<b>${gun?label:'Без орудия'}</b>`;
  return `<div class="trial-weapon"><h4 title="${vehicle}">${badge(run.vehicle)}<span class="sr-only">${vehicle}</span>${Math.ceil(p.hp)} / ${p.maxHp} HP</h4>${weapon}</div>`;
}

function details(attack,entries,escort,run,canEquip,spec,gun){
  const boss=entries.some(q=>q.type==='boss');
  const summary=attack.duration?'Первые группы':boss?'Броня':escort?'Поддержка':'Подробнее';
  const notes=[];
  if(attack.duration){
    notes.push(attack.warning,'Знак ≥ показывает самое раннее время выезда. На поле не больше шести боевых танков.');
  }else if(entries.length){
    if(entries.some(q=>q.type==='heavy'))notes.push('Без прикрытия тяжёлый танк может задержаться.');
    if([2,6,14].includes(attack.wave))notes.push(attack.warning);
    if(boss)notes.push('Сверхтяж выедет после шести танков. Если вы в зоне огня, башня целится в вас. Корпус рвётся к штабу.',armorHint(),
      'Зелёное кольцо после рывка означает двойной урон.');
  }
  if(escort){
    return `<details><summary>${summary}</summary>
      <div class="trial-info" role="region" aria-label="Подкрепления" tabindex="0">
        <p>Два лёгких танка, затем средний. Группа повторяется, пока жив Сверхтяж.</p>
        <p>Через ${number(escort.firstDelay)} с после выезда Сверхтяжа. Подходят по очереди ${approaches[escort.lane]} и ${approaches[escort.otherLane]}, не чаще раза в ${number(escort.interval)} с.</p>
        <p>Если на поле уже два танка помимо Сверхтяжа, остальные ждут.</p>
      </div></details>`;
  }
  if(!canEquip&&run.wave===2)notes.push('Подбейте носителя, чтобы получить огнемёт.');
  let stats='',origin='Без орудия';
  if(spec){
    const damage=gun.upgrades.includes('opening-shot')?WEAPONS[gun.type].damage:spec.damage*(spec.pellets||1);
    origin=gun.source?weaponLabel(gun.type)+' из волны '+gun.source.wave:
      {cannon:'Стартовая пушка',mg:'Стартовый пулемёт',flame:'Стартовый огнемёт',tesla:'Стартовая Тесла'}[gun.type];
    stats=`<div class="trial-facts">
      <span>Урон <b>${number(damage)}</b></span><span>Дальность <b>${cells(spec.range)}</b></span>
      <span>${interval(spec)} <b>${number(spec.cooldown)} с</b></span>
    </div>`;
    if(gun.upgrades.includes('opening-shot'))notes.push(`После паузы в ${UPGRADE_EFFECTS.openingRest} с первый выстрел наносит ${number(damage*UPGRADE_EFFECTS.openingShot)} урона.`);
    if(spec.coneAngle)notes.push('Угол обстрела '+Math.round(spec.coneAngle*180/Math.PI)+'°.');
    if(spec.capacity)notes.push(`Батарея — ${spec.capacity} ${spec.capacity<5?'заряда':'зарядов'}. ${TESLA_TIMING.reload} ${number(spec.reload)} с. Третье попадание оглушает на 2 с.`);
    if(spec.burnTicks)notes.push(`Поджог на ${spec.burnTicks} с. Враг теряет 10% запаса HP в секунду, боссы — 5%.`);
    if(spec.cumulative)notes.push('Против средних и тяжёлых танков урон равен '+spec.cumulative+'.');
    if(spec.heavyMultiplier)notes.push('Половинный урон по тяжёлым танкам и Сверхтяжу.');
    if(run.world.player.secondaryWeaponId){
      const p=run.world.player;
      notes.unshift('Паук · '+Math.ceil(p.hp)+' / '+p.maxHp+' HP. Выберите башню I или II для пробы. При ручной стрельбе работают обе башни.');
    }
  }
  return `<details><summary>${summary}</summary>
    <div class="trial-info" role="region" aria-label="О волне и орудии" tabindex="0">
      <div class="trial-loadout"><span>${badge(run.vehicle)}${vehicleName(run)}</span><span>${spec?badge(spec.id):''}${escape(origin)}</span></div>
      ${stats}${notes.map(n=>'<p>'+escape(n)+'</p>').join('')}
    </div></details>`;
}

function renderGunline({run,attack,trialSecondary},lane,canEquip=false){
  const {queue=[],groups=[]}=attack||{};
  const lanes=[...new Set(groups.flatMap(g=>g.otherLane?[g.lane,g.otherLane]:[g.lane]))];
  lane=lane||queue[0]?.lane||lanes[0];
  const escort=groups.find(g=>g.whileBossAlive&&(g.lane===lane||g.otherLane===lane));
  const entries=queue.filter(q=>q.lane===lane&&!q.escort&&(!attack.duration||q.pack<3));
  const empty=escort?'Поддержка Сверхтяжа':attack?.duration?'Эти ворота откроются позже.':'С этой стороны атаки не будет.';
  const targets=entries.length?`<ol class="trial-lineup">${entries.map((q,i)=>arrival(q,queue.indexOf(q),entries[i-1])).join('')}</ol>`:
    `<div class="trial-empty">${empty}</div>`;
  const p=run.world.player,secondary=!!(trialSecondary&&p.secondaryWeaponId);
  const gun=run.weapons[secondary?p.secondaryWeaponId:p.weaponId];
  const spec=weaponStats(run,p,secondary);
  return `<div class="trial-dock" data-lane="${escape(lane)}">
    ${laneHeader(lane,lanes)}${targets}
    ${gunHeader(run,canEquip,gun,secondary)}${firingButton(spec,entries.length>0,gun)}
    ${details(attack||{},entries,escort,run,canEquip,spec,gun)}
  </div>`;
}
module.exports={renderGunline};
