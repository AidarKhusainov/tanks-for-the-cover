'use strict';
const {escape}=require('./dom.js');
const {weaponLabel,vehicleLabel,formatTime}=require('./model.js');
const {terrainColors,crossingRoadWidth}=require('./terrain.js');
function arenaMap(arena){
  const colors=terrainColors(arena);
  const rect=(r,fill)=>`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${fill}"/>`;
  const roads=(arena.roadCenterlines??[]).map(line=>`<polyline points="${line.map(point=>point.join(',')).join(' ')}" fill="none" stroke="${colors.road}" stroke-width="${crossingRoadWidth}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const crossing=arena.water
    ? (arena.rough??[]).map(r=>rect(r,colors.mud)).join('')+
      arena.water.map(r=>rect(r,colors.water)).join('')+
      (arena.bridge?rect(arena.bridge,colors.deck):'')
    : '';
  return `<svg viewBox="0 0 ${arena.width} ${arena.height}" role="img" aria-label="Схема арены ${escape(arena.name)}"><rect width="${arena.width}" height="${arena.height}" fill="#83b454"/>${(arena.roads||[]).map(r=>rect(r,'#e7c484')).join('')}${roads}${crossing}${(arena.walls||[]).map(r=>rect(r,r.style==='glasshouse'?colors.glass:r.style==='warehouse'?'#7797a7':'#9b5038')).join('')}<rect x="${arena.base.x-arena.base.w/2}" y="${arena.base.y-arena.base.h/2}" width="${arena.base.w}" height="${arena.base.h}" fill="#174997"/>${Object.values(arena.gates||{}).map(g=>`<circle cx="${g.x}" cy="${g.y}" r=".65" fill="#e04837"/>`).join('')}<circle cx="${arena.playerStart.x}" cy="${arena.playerStart.y}" r=".55" fill="#2179ff"/></svg>`;
}
function renderHangar(view,selection){
  const profile=view.profile,arenas=view.arenas,selectedArena=selection.arenaId||view.run.arenaId,vehicle=selection.vehicle||view.run.vehicle,weapon=selection.weaponType||'cannon';
  const vehicleTips=selectedArena==='mill-crossing'
    ? {tracks:'90 HP · срезают путь через пойму',wheels:'60 HP · быстрее на сухой дороге'}
    : {tracks:selectedArena==='mirage-gardens'?'90 HP · устойчивы на гравии':'90 HP · устойчивы на камнях',wheels:'60 HP · быстрее на дороге'};
  const records=Object.entries(profile.records).map(([key,record])=>{const [arenaId,vehicleId,route]=key.split(':');return `<li><strong>${escape(arenas.find(arena=>arena.id===arenaId).name)} · ${vehicleLabel(vehicleId)} · ${escape(route)}</strong><span>${record.won?'Победа':`Волна ${record.wave}`} · ${formatTime(record.battleTime)} · ${record.kills} целей</span></li>`;}).join('');
  return `<section class="hangar" aria-labelledby="hangar-title"><span class="eyebrow">Трофейная оборона</span><h2 id="hangar-title">Ангар</h2><div class="arena-grid">${arenas.map(arena=>`<label class="arena-card${arena.id===selectedArena?' selected':''}"><input type="radio" name="arena" value="${escape(arena.id)}"${arena.id===selectedArena?' checked':''}>${arenaMap(arena)}<strong>${escape(arena.name)}</strong><span>${escape(arena.summary)}</span></label>`).join('')}</div><fieldset><legend>Платформа</legend><div class="vehicle-grid">${['tracks','wheels'].map(id=>{const open=profile.vehicles.includes(id);return `<label class="vehicle-card${vehicle===id?' selected':''}${open?'':' locked'}"><input type="radio" name="vehicle" value="${id}"${vehicle===id?' checked':''}${open?'':' disabled'}><strong>${id==='tracks'?'▰':'◉'} ${vehicleLabel(id)}</strong><span>${vehicleTips[id]}</span>${open?'':'<small>Открываются после первого боя.</small>'}</label>`;}).join('')}</div></fieldset><label class="field">Стартовое орудие<select data-role="hangar-weapon">${['cannon','flame','tesla'].map(type=>`<option value="${type}"${weapon===type?' selected':''}${profile.weapons.includes(type)?'':' disabled'}>${weaponLabel(type)}${profile.weapons.includes(type)?'':' — попадите из трофея по врагу'}</option>`).join('')}</select></label><details><summary>Личные результаты и мастерство</summary><p class="muted">15 волн · две буквы обозначают волну 5 и волну 10. M — мини-босс, T — оборона по времени. При равных победах учитывается время боя.</p><ul class="record-list">${records||'<li>Первый результат ещё впереди.</li>'}</ul><p class="muted">Победите на колёсах. Попадите по врагам из одного трофейного орудия на танке и на турели за один забег.</p>${profile.mastery?.length?`<p class="reward">Выполнено: ${escape(profile.mastery.map(id=>({'victory-wheels':'Победа на колёсах','gun-tank-and-point':'Один ствол на танке и точке'}[id]||id)).join(', '))}</p>`:''}</details></section>`;
}
module.exports={renderHangar,arenaMap};
