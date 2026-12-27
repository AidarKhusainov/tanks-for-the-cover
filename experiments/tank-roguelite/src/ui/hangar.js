'use strict';
const {escape}=require('./dom.js');
const {icon,badge}=require('./art.js');
const {weaponLabel,vehicleLabel,formatTime}=require('./model.js');
const {terrainColors,crossingRoadWidth}=require('./terrain.js');
const {vehicleAvailable,weaponAvailable}=require('../domain/profile.js');
const {VEHICLES}=require('../content/vehicles.js');

function arenaMap(arena){
  const colors=terrainColors(arena);
  const rect=(r,fill)=>`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${fill}"/>`;
  const roads=(arena.roadCenterlines??[]).map(line=>`<polyline points="${line.map(point=>point.join(',')).join(' ')}" fill="none" stroke="${colors.road}" stroke-width="${crossingRoadWidth}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const crossing=arena.water
    ? (arena.rough??[]).map(r=>rect(r,colors.mud)).join('')+
      arena.water.map(r=>rect(r,colors.water)).join('')+
      (arena.bridge?rect(arena.bridge,colors.deck):'')
    : '';
  const {width,height,base,playerStart}=arena;
  const scale=height/22;
  return `<svg class="arena-map" viewBox="0 0 ${width} ${height}" role="img" aria-label="Схема арены ${escape(arena.name)}">
    <rect width="${width}" height="${height}" fill="#789651"/>
    ${(arena.roads||[]).map(r=>rect(r,'#d8b77e')).join('')}${roads}${crossing}
    ${arena.walls.map(r=>rect(r,r.style==='glasshouse'?colors.glass:r.style==='warehouse'?'#7797a7':'#96553c')).join('')}
    <g fill="#d94b34" stroke="#833421" stroke-width=".25">
    ${Object.values(arena.gates).map(g=>`<circle cx="${g.x}" cy="${g.y}" r="${.72*scale}"/>`).join('')}</g>
    <rect x="${base.x-scale}" y="${base.y-scale}" width="${2*scale}" height="${2*scale}" fill="#195d91" stroke="#e2fffb" stroke-width=".32"/>
    <circle cx="${playerStart.x}" cy="${playerStart.y}" r="${.55*scale}" fill="#263f8d"/></svg>`;
}

function recordList(profile,arenas){
  const records=Object.entries(profile.records).map(([key,record])=>{
    const [arenaId,vehicleId,route]=key.split(':');
    const name=arenas.find(a=>a.id===arenaId)?.name;
    const branch=letter=>letter==='M'?'мини-босс':'на время';
    return `<li><div><strong>${escape(name)} (${vehicleLabel(vehicleId).toLowerCase()})</strong>
      <span>5-я волна — ${branch(route[0])}, 10-я — ${branch(route[1])}</span></div>
      <div><strong>${record.won?'Победа':`Волна ${record.wave}`}</strong>
      <span>${icon('clock')} ${formatTime(record.battleTime)} ${icon('aim')} ${record.kills}</span></div></li>`;
  });
  const mastery=(key,text)=>{
    const done=profile.mastery?.includes(key);
    return `<p${done?' class="reward"':''}>${icon(done?'check':'medal')}${done?'<span class="sr-only">Выполнено. </span>':''}${text}</p>`;
  };
  return `<details class="records"><summary>Рекорды и достижения</summary>
    ${records.length?`<ul class="record-list">${records.join('')}</ul><p>Из двух побед в зачёт идёт более быстрая.</p>`:'<p>Первый результат появится после забега.</p>'}
    ${mastery('victory-wheels','Победите на колёсах.')}
    ${mastery('gun-tank-and-point','За один забег попадите по врагам из одного и того же орудия на танке и на турели.')}
  </details>`;
}

const descriptions={
  fork:'Длинная улица с развилкой',courtyard:'Два коротких обхода',
  'fork-large':'Вдвое шире первой карты','mill-crossing':'Единственный мост на севере'
};
function radio(name,id,selected,open=true){
  return `<input type="radio" name="${name}" value="${escape(id)}"${id===selected?' checked':''}${open?'':' disabled'}>
    <span class="choice-mark">${icon(open?'check':'lock')}</span>`;
}
function renderHangar(view,selection){
  const {profile,arenas,run}=view;
  const arenaId=selection.arenaId||run.arenaId,vehicle=selection.vehicle||run.vehicle,weapon=selection.weaponType||'cannon';
  const arenaCards=arenas.map(arena=>`<label class="arena-card${arena.id===arenaId?' selected':''}">
    ${radio('arena',arena.id,arenaId)}${arenaMap(arena)}
    <span class="hangar-info"><strong>${escape(arena.name)}</strong>
    <span>${escape(descriptions[arena.id]||arena.summary)}</span>
    <small>${arena.width} × ${arena.height}</small></span>
  </label>`);
  const traits={
    tracks:'Самая крепкая броня',
    wheels:'Быстрее всех на дороге',
    spider:'Две башни, медленный поворот',
    hover:'Идёт по воде, на поворотах заносит'
  };
  const vehicles=Object.values(VEHICLES).map(spec=>{
    const id=spec.id,open=vehicleAvailable(profile,id);
    const surface=arenaId==='mill-crossing'?'В пойме':arenaId==='mirage-gardens'?'На гравии':'На камнях';
    const speed=n=>String(n).replace('.',',');
    return `<label class="vehicle-card${vehicle===id?' selected':''}${open?'':' locked'}">
      ${radio('vehicle',id,vehicle,open)}
      <span class="gear-title">${badge(id)}<strong>${vehicleLabel(id)}</strong></span>
      <span class="gear-trait">${open?traits[id]:'После первого боя'}</span>
      <span class="gear-stats"><span>Прочность <b>${spec.maxHp} HP</b></span>
      <span>На дороге <b>${speed(spec.speed.road)}</b></span><span>${surface} <b>${speed(spec.speed.rough)}</b></span></span>
    </label>`;
  });
  const guns=['cannon','mg','flame','tesla'];
  const traitsByGun={cannon:'Дальний бой',mg:'Автоогонь при отпущенной кнопке',flame:'Поджог',tesla:'Оглушение'};
  const gunChoices=(name,selected)=>guns.map(type=>{
    const open=weaponAvailable(profile,type);
    return `<label title="${traitsByGun[type]}" class="gun-card${selected===type?' selected':''}${open?'':' locked'}">
      ${radio(name,type,selected,open)}${badge(type)}<span class="gun-name"><strong>${weaponLabel(type)}</strong><small>${traitsByGun[type]}</small></span>
    </label>`;
  }).join('');
  const twin=vehicle==='spider',secondary=selection.secondaryWeaponType||'mg';
  const arenaName=arenas.find(arena=>arena.id===arenaId)?.name;
  const slot=(name,selected,title)=>`<fieldset>
    <legend${twin?'':' class="sr-only"'}>${title}</legend>
    <div class="gun-grid">${gunChoices(name,selected)}</div>
  </fieldset>`;
  return `<section class="hangar" aria-labelledby="hangar-title">
    <div class="hangar-scroll">
      <h2 id="hangar-title">${icon('hangar')} Ангар</h2>
      <fieldset><legend>Карта</legend><div class="arena-grid">${arenaCards.join('')}</div></fieldset>
      <fieldset><legend>Шасси <small>Скорость в клетках за секунду</small></legend><div class="vehicle-grid">${vehicles.join('')}</div></fieldset>
      ${recordList(profile,arenas)}
    </div>
    <div class="hangar-loadout">
      <div class="loadout-title">
        <strong>${twin?'Стартовые орудия':'Стартовое орудие'}</strong>
        <span>${icon('flag')} ${escape(arenaName)}</span>
        <span>${badge(vehicle)} ${escape(vehicleLabel(vehicle))}</span>
      </div>
      ${slot('hangar-weapon',weapon,twin?'Башня I':'Стартовое орудие')}
      ${twin?slot('hangar-secondary',secondary,'Башня II'):''}
      ${guns.some(type=>!weaponAvailable(profile,type))?`<p class="lock-hint">${icon('lock')} Попадите по врагу из трофейного орудия, чтобы взять его на старте.</p>`:''}
    </div>
  </section>`;
}
module.exports={renderHangar,arenaMap};
