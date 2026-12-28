'use strict';

const { WEAPONS, CARRIER_WEAPONS, UPGRADE_EFFECTS } = require('../../content/weapons.js');
const { ENEMIES, BATTLE, bossPlates } = require('../../content/vehicles.js');
const { layerDamage } = require('./barricades.js');
const { killPlayer, playerDamage, angleDifference } = require('./vehicles.js');
const { impactStatus } = require('./status.js');

const EPS = 1e-8;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const active = object => object.hp > 0 && object.alive !== false;

function weaponFor(run, shooter, secondary = false) {
  if (shooter.kind === 'enemy') return { type: shooter.weaponType, upgrades: [] };
  const id = secondary ? shooter.secondaryWeaponId : shooter.weaponId;
  if (!id && !secondary && shooter.builtin === true && (shooter.kind === 'base' || shooter.kind === 'point')) {
    return { type: 'mg', builtin: true, upgrades: [] };
  }
  return run.weapons[id];
}

function weaponStats(run, shooter, secondary = false) {
  const weapon = weaponFor(run, shooter, secondary);
  if (!weapon || !WEAPONS[weapon.type]) return null;
  const spec = { ...WEAPONS[weapon.type] };
  if (shooter.kind === 'enemy') {
    if (CARRIER_WEAPONS[weapon.type]) return { ...CARRIER_WEAPONS[weapon.type], label:spec.label };
    const { damage, range, cooldown } = ENEMIES[shooter.type];
    return { ...spec, damage, range, cooldown };
  }
  if (weapon.builtin) Object.assign(spec, {damage: 2, cooldown: .25, range: shooter.kind === 'base' ? 6 : 5});
  const has = id => weapon.upgrades?.includes(id);
  if (has('range')) spec.range *= UPGRADE_EFFECTS.range;
  if (shooter.upgrades?.includes('base-optics') || shooter.upgrades?.includes('point-optics')) spec.range *= 1.15;
  if (has('opening-shot') && run.world.time - (weapon.lastAttackAt ?? -Infinity) >= UPGRADE_EFFECTS.openingRest) spec.damage *= UPGRADE_EFFECTS.openingShot;
  if (spec.id === 'mg') {
    if (has('twin')) { spec.pellets = 2; spec.damage *= .7; }
    if (has('piercing')) spec.damage *= 1.1;
    else spec.heavyMultiplier = .5;
    if (has('cooling')) spec.cooldown *= .8;
  } else if (spec.id === 'cannon') {
    if (has('cumulative')) spec.cumulative = 33;
    if (has('loader')) spec.cooldown = .35;
  } else if (spec.id === 'flame') {
    if (has('sticky')) spec.burnTicks = 5;
    if (has('napalm')) spec.napalm = true;
  } else if (spec.id === 'tesla') {
    if (has('battery')) spec.capacity += 2;
    if (has('capacitor')) spec.reload = .7;
    if (has('chain')) spec.jumpRange = 2;
    if (has('overcharge')) { spec.damage *= 1.4; spec.capacity--; }
  }
  return spec;
}

function attackSource(shooter, weapon) {
  return { ownerId: shooter.side === 'player' ? 'player' : shooter.id, mountId: shooter.id, weaponId: weapon.id ?? null, weaponType: weapon.type, side: shooter.side, origin: { x: shooter.x, y: shooter.y } };
}

function killEnemy(run, enemy, source, geometry, emit) {
  if (!enemy.alive) return;
  enemy.alive = false; run.stats.kills++;
  const spec = ENEMIES[enemy.type], inGate = geometry.inGate(enemy.x, enemy.y);
  let wreck = null;
  if (spec.wreckHp && !inGate) {
    wreck = { id: `${enemy.id}:wreck`, kind: 'wreck', type: enemy.type, x: enemy.x, y: enemy.y, r: enemy.r, hp: spec.wreckHp, maxHp: spec.wreckHp, createdWave:run.wave, expiresAfterWave: run.wave + spec.wreckWaves };
    run.world.wrecks.push(wreck);
  }
  if (enemy.type === 'boss') {run.world.bossDefeated = true;run.world.bossMines=[];}
  emit('enemy-killed', { enemyId: enemy.id, enemyType: enemy.type, ...(enemy.miniBoss ? {miniBoss:true} : {}), carrier: enemy.carrier, weaponType: enemy.weaponType, x: enemy.x, y: enemy.y, inGate, wreck: wreck && { ...wreck }, source: { ...source } });
}

function bossDamage(boss,damage,source,time,emit) {
  const spec=BATTLE.boss;
  // Use the hull at impact, even for a shot fired before the charge ended.
  if (boss.bossPhase==='pause') return damage*spec.pauseMultiplier;
  if (!source.origin) return damage;
  const bearing=Math.atan2(source.origin.y-boss.y,source.origin.x-boss.x);
  const angle=angleDifference(boss.bodyAngle,bearing),arc=Math.abs(angle);
  if (arc>2*Math.PI/3) return damage;
  const front=arc<=Math.PI/3;
  const plate=front?'front':angle<0?'left':'right';
  const plates=boss.plates??=bossPlates();
  if (!plates[plate]) return damage;
  // Only the amount actually absorbed is lost. Excess hits the hull immediately.
  const ratio=front?spec.frontalDamage:spec.sideDamage;
  const absorbed=Math.min(plates[plate],damage*(1-ratio));
  plates[plate]-=absorbed;
  boss.plateHitAt??={};
  boss.plateHitAt[plate]=time;
  if (plates[plate]<EPS) {
    plates[plate]=0;
    emit('boss-plate-broken',{enemyId:boss.id,plate,x:boss.x,y:boss.y});
  }
  return damage-absorbed;
}

function deployBossMines(world,boss,run,geometry,emit) {
  boss.minesDropped=true;
  world.bossMines=[];
  for(const [dx,dy] of [[0,-3],[3,0],[0,3],[-3,0]]){
    const x=boss.x+dx,y=boss.y+dy,marker={x,y,r:.25};
    if(!geometry.positionFree(run,marker,x,y)||world.mines.some(m=>distance(marker,m)<=m.r+marker.r))continue;
    world.bossMines.push({x,y,r:1,armAt:world.time+2,owner:boss.id});
  }
  emit('boss-mines',{enemyId:boss.id,seconds:2,positions:world.bossMines.map(({x,y})=>({x,y}))});
}

function applyDamage(run, target, damage, source, geometry, emit) {
  if (run.phase !== 'battle' && (run.phase !== 'deployment' || (target.kind !== 'target' && !(run.mode === 'training' && target.kind === 'enemy')))) return 0;
  if (!active(target) || !(damage > 0) || target.kind === 'wall' || target.kind === 'mine' || target.side === source.side) return 0;
  if (source.side === 'enemy' && !(target.shieldCooldown > EPS) &&
      (target.kind === 'player' && WEAPONS[source.weaponType] && run.upgrades.includes('shield') ||
       target.kind === 'base' && target.upgrades?.includes('base-shield'))) {
    target.shieldCooldown = 10;
    return 0;
  }
  if (target.kind === 'player') damage=playerDamage(run,damage);
  if (target.kind === 'barricade') damage=layerDamage(target,damage);
  if (target.type === 'boss' && source.side === 'player' && WEAPONS[source.weaponType]) {
    damage=bossDamage(target,damage,source,run.world.time,emit);
  }
  // Fractional hits through armour can leave a rounding remainder at zero HP.
  if ((target.type === 'boss' || target.kind === 'player') && Math.abs(target.hp-damage)<EPS) damage=target.hp;
  const amount = Math.min(target.hp, damage);
  target.hp = Math.max(0, target.hp - damage);
  if(target.type==='boss'&&!target.minesDropped&&target.hp>0&&target.hp<=900&&target.hp+amount>900)
    deployBossMines(run.world,target,run,geometry,emit);
  const targetKind = target.kind === 'barricade' ? 'point' : target.kind;
  emit('weapon-hit', { ...source, targetId: target.id, targetKind, damage: amount, x: target.x, y: target.y });
  if (source.weaponType !== 'mine') run.world.effects.push({ kind: 'hit', x: target.x, y: target.y, side: source.side, ttl: .16 });
  // Residual fire awards the kill but does not reveal a shooter's new position.
  if (!source.burn) target.lastAttackSource = { ...source, at: run.world.time };
  if (target.kind === 'enemy' && source.mountId && source.weaponType !== 'mine' && !source.burn) {
    // All simultaneous hits must survive until the victim and its guards observe them.
    target.recentHits ??= {};
    target.recentHits[source.mountId] = target.lastAttackSource;
    if (source.mountId === run.world.player.id) target.attackedAt = run.world.time;
  }
  if (target.kind === 'base') {
    emit('base-damaged', { amount, source: { ...source } });
    if (target.hp === 0) {
      const position = source.origin || run.world.enemies.find(enemy => enemy.id === source.mountId) || target;
      run.baseLoss = { wave: run.wave, hpBefore: amount, damage, source: { ...source }, x: position.x, y: position.y };
    }
  }
  if (target.hp > 0) return amount;
  if (target.kind === 'enemy') killEnemy(run, target, source, geometry, emit);
  else if (target.kind === 'target') target.alive = false;
  else if (target.kind === 'player') killPlayer(run, emit);
  else if (target.kind === 'wreck') run.world.wrecks = run.world.wrecks.filter(w => w.id !== target.id);
  else if (target.kind === 'point' || target.kind === 'barricade') {
    target.alive = false;
    run.world.emplacements = run.world.emplacements.filter(p => p.id !== target.id);
    if (target.kind === 'point') emit('point-destroyed', { pointId: target.id, weaponId: target.weaponId, x: target.x, y: target.y });
  }
  return amount;
}

function possibleTargets(run, side) {
  return [run.world.player, run.world.base, ...run.world.enemies, ...run.world.wrecks, ...run.world.emplacements].filter(o => active(o) && (o.kind === 'wreck' || o.side !== side));
}

function attackEnd(shooter, angle, range) {
  return { x: shooter.x + Math.cos(angle) * range, y: shooter.y + Math.sin(angle) * range };
}

function attackExclusions(run, shooter, type) {
  const ids = [shooter.id, shooter.foundationId].filter(Boolean);
  if (shooter.kind === 'enemy' ? type === 'flame' : type === 'tesla') ids.push(...[run.world.player, ...run.world.enemies].filter(o => active(o) && o.side !== shooter.side).map(o => o.id));
  return ids;
}

function firstAttackCollision(run, shooter, angle, spec, geometry, excludeIds) {
  return geometry.raycast(run, shooter, attackEnd(shooter, angle, spec.range), { excludeIds });
}

function targetInAttack(run, shooter, target, angle, spec, geometry, excludeIds) {
  if (spec.coneAngle) {
    const bearing = Math.atan2(target.y - shooter.y, target.x - shooter.x);
    if (distance(shooter, target) > spec.range + EPS || Math.abs(angleDifference(angle, bearing)) > spec.coneAngle / 2 + EPS) return false;
    if (geometry.onBoard && !geometry.onBoard(target.x, target.y)) {
      // Visibility excludes the destination hull. At a gate we need its actual
      // point of contact, including for Tesla which otherwise pierces tanks.
      const end = attackEnd(shooter, spec.id === 'tesla' ? angle : bearing, spec.range);
      const hit = geometry.raycast(run, shooter, end, { excludeIds: excludeIds.filter(id => id !== target.id) });
      return hit?.object.id === target.id && geometry.onBoard(shooter.x + hit.t * (end.x - shooter.x), shooter.y + hit.t * (end.y - shooter.y));
    }
    return geometry.visible(run, shooter, target, { excludeIds });
  }
  const hit = firstAttackCollision(run, shooter, angle, spec, geometry, excludeIds);
  return !!hit && hit.object.id === target.id;
}

function canReachTarget(run, shooter, target, geometry, spec = weaponStats(run, shooter)) {
  if (!spec || !active(shooter) || !active(target) || target.side === shooter.side || distance(shooter, target) <= EPS) return false;
  const angle = Math.atan2(target.y - shooter.y, target.x - shooter.x);
  return targetInAttack(run, shooter, target, angle, spec, geometry, attackExclusions(run, shooter, spec.id));
}

// The HUD samples the same collision and targeting rules as the actual shot.
function aimPreview(run, shooter, geometry, secondary = false) {
  const spec = weaponStats(run, shooter, secondary);
  const angle = secondary ? shooter.secondaryAngle : shooter.autoAngle ?? shooter.angle;
  const gun = run.weapons[secondary ? shooter.secondaryWeaponId : shooter.weaponId];
  const cooldown = secondary ? shooter.secondaryCooldown : shooter.cooldown;
  const excludeIds = attackExclusions(run, shooter, spec.id);
  function ray(direction) {
    const end = attackEnd(shooter, direction, spec.range);
    const hit = geometry.raycast(run, shooter, end, { excludeIds });
    const t = hit?.t ?? 1;
    return { x: shooter.x + (end.x - shooter.x) * t, y: shooter.y + (end.y - shooter.y) * t, kind: hit?.kind };
  }
  const interval = spec.reload && gun?.charges === 0 ? spec.reload : spec.cooldown;
  const aim = { ...ray(angle), ready: Math.max(0, 1 - cooldown / interval) };
  if (spec.coneAngle) {
    aim.cone = Array.from({length: 25}, (_,i) => ray(angle + spec.coneAngle * (i / 24 - .5)));
    aim.kind = possibleTargets(run, shooter.side).find(target =>
      targetInAttack(run, shooter, target, angle, spec, geometry, excludeIds))?.kind;
  }
  return aim;
}

// The turret checks the same cone or chain as a real pulse before locking a target.
function instantHits(run, shooter, angle, spec, geometry, known = null) {
  const excludeIds = attackExclusions(run, shooter, spec.id);
  const hits = [];
  if (spec.coneAngle) {
    const targets = possibleTargets(run, shooter.side);
    for (const candidate of targets) {
      if (targetInAttack(run, shooter, candidate, angle, spec, geometry, excludeIds)) hits.push({ target: candidate, damage: spec.damage });
    }
    // An upgraded discharge may arc once from each direct victim. Crossing
    // arcs do not deal duplicate damage and cannot relay another chain.
    if (spec.jumpRange) {
      const direct = hits.filter(hit => hit.target.kind !== 'wreck');
      for (const target of targets) {
        if (geometry.onBoard && !geometry.onBoard(target.x, target.y)) continue;
        if (target.kind === 'wreck' || hits.some(hit => hit.target === target)) continue;
        const relay = direct.find(hit => distance(hit.target, target) <= spec.jumpRange &&
          geometry.visible(run, hit.target, target, { excludeIds }));
        if (relay) hits.push({ target, damage: spec.damage * .2, relay: relay.target });
      }
    }
  } else {
    const first = firstAttackCollision(run, shooter, angle, spec, geometry, excludeIds);
    if (first && first.kind !== 'wall' && first.object.side !== shooter.side) {
      hits.push({ target: first.object, damage: spec.damage });
      const visited = new Set([first.object.id]);
      let previous = first.object;
      // A predicted jump uses only known targets. The discharge itself can
      // still reach an unseen defender around a corner through a visible relay.
      const targets = known || possibleTargets(run, shooter.side);
      const hiddenPlayer = known && !known.includes(run.world.player);
      const jumpExclusions = hiddenPlayer ? [...excludeIds, run.world.player.id] : excludeIds;
      if (previous.kind !== 'wreck') for (let hop = 1; hop < spec.jumps; hop++) {
        const next = targets.filter(o => o.kind !== 'wreck' && !visited.has(o.id) && distance(previous, o) <= spec.jumpRange && geometry.visible(run, previous, o, { excludeIds: jumpExclusions })).sort((a, b) => distance(previous, a) - distance(previous, b) || a.id.localeCompare(b.id))[0];
        if (!next) break;
        hits.push({ target: next, damage: spec.damage * spec.jumpMultiplier ** hop });
        visited.add(next.id); previous = next;
      }
    }
  }
  return hits;
}

function flameEffect(run, shooter, angle, spec, source, geometry, excludeIds) {
  const { range, coneAngle } = spec;
  const fx = { kind: 'flame', x: shooter.x, y: shooter.y, angle, range, coneAngle, side: shooter.side, ttl: .14 };
  if (spec.burnTicks) {
    fx.lengths = Array.from({length: 17}, (_,i) => {
      const ray = angle + coneAngle * (i / 16 - .5);
      return range * (firstAttackCollision(run, shooter, ray, spec, geometry, excludeIds)?.t ?? 1);
    });
  }
  run.world.effects.push(fx);
  if (spec.napalm) {
    run.world.napalm ??= [];
    run.world.napalm.push({ ...fx, ttl: 3, source, touched: [] });
  }
}

function fireWeapon(run, shooter, target, geometry, emit, secondary = false) {
  const weapon = weaponFor(run, shooter, secondary), spec = weaponStats(run, shooter, secondary);
  const cooldown = secondary ? 'secondaryCooldown' : 'cooldown';
  if (!active(shooter) || !spec || shooter[cooldown] > EPS) return false;
  if (!(distance(shooter, target) > EPS)) return false;
  const angle = Math.atan2(target.y - shooter.y, target.x - shooter.x), source = attackSource(shooter, weapon);
  const end = attackEnd(shooter, angle, spec.range);
  const excludeIds = [shooter.id, shooter.foundationId].filter(Boolean);
  shooter[cooldown] = spec.cooldown;
  if (spec.capacity) {
    weapon.charges = Math.min(weapon.charges || spec.capacity, spec.capacity) - 1;
    if (!weapon.charges) shooter[cooldown] = spec.reload;
  }
  shooter.lastFiredAt = run.world.time;
  if (weapon.id) weapon.lastAttackAt = run.world.time;
  if (shooter.kind === 'player') run.stats.shots++;
  emit('shot', { ...source, x: shooter.x, y: shooter.y, endX: end.x, endY: end.y });
  if (spec.speed) {
    for (let i = 0; i < (spec.pellets || 1); i++) {
      run.world.serial = (run.world.serial || 0) + 1;
      const shot = { id: run.id + ':shot:' + run.world.serial, x: shooter.x, y: shooter.y, dx: Math.cos(angle), dy: Math.sin(angle), remaining: spec.range, speed: spec.speed, damage: spec.damage, source: { ...source }, excludeIds };
      if (spec.pellets === 2) shot.offset = i ? .11 : -.11;
      if (spec.heavyMultiplier) shot.heavyMultiplier = spec.heavyMultiplier;
      if (spec.cumulative) shot.cumulative = spec.cumulative;
      run.world.projectiles.push(shot);
    }
    return true;
  }
  const hits = instantHits(run, shooter, angle, spec, geometry);
  if (weapon.type === 'flame') {
    flameEffect(run, shooter, angle, spec, source, geometry, excludeIds);
  } else {
    let previous = shooter;
    for (const hit of hits) {
      const from = hit.relay || previous;
      run.world.effects.push({ kind: 'tesla', x: from.x, y: from.y, endX: hit.target.x, endY: hit.target.y, side: shooter.side, ttl: .22 });
      if (spec.jumps) previous = hit.target;
    }
  }
  for (const hit of hits) {
    const damage = applyDamage(run, hit.target, hit.damage, source, geometry, emit);
    if (damage && !hit.relay) impactStatus(hit.target, spec, source);
  }
  return true;
}

function projectileDamage(shot, target) {
  if (target.kind !== 'enemy') return shot.damage;
  if (shot.heavyMultiplier && ['heavy', 'boss'].includes(target.type)) return shot.damage * shot.heavyMultiplier;
  if (shot.cumulative && ['medium', 'heavy'].includes(target.type)) return shot.cumulative;
  return shot.damage;
}

function stepProjectiles(run, dt, geometry, emit) {
  const surviving = [];
  for (const shot of run.world.projectiles) {
    const travel = Math.min(shot.remaining, shot.speed * dt), end = { x: shot.x + shot.dx * travel, y: shot.y + shot.dy * travel };
    const hit = geometry.raycast(run, shot, end, { excludeIds: shot.excludeIds });
    if (hit?.kind === 'wall') {
      const chip = { kind: 'wall-chip', x: shot.x + shot.dx * travel * hit.t, y: shot.y + shot.dy * travel * hit.t, ttl: .16 };
      const previous = run.world.effects.find(fx => fx.kind === 'wall-chip' && distance(fx, chip) < .3);
      if (previous) Object.assign(previous, chip);
      else run.world.effects.push(chip);
    } else if (hit) applyDamage(run, hit.object, projectileDamage(shot, hit.object), shot.source, geometry, emit);
    else {
      Object.assign(shot, end, { remaining: shot.remaining - travel });
      if (shot.remaining > EPS && (!geometry.onBoard || geometry.onBoard(end.x, end.y))) surviving.push(shot);
    }
  }
  run.world.projectiles = surviving;
}

module.exports = { projectileDamage, bossDamage, instantHits, aimPreview, weaponStats, canReachTarget, applyDamage, fireWeapon, stepProjectiles };
