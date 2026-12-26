'use strict';

const { WEAPONS, CARRIER_WEAPONS, UPGRADE_EFFECTS } = require('../../content/weapons.js');
const { ENEMIES, BATTLE, bossPlates } = require('../../content/vehicles.js');
const { killPlayer, angleDifference } = require('./vehicles.js');

const EPS = 1e-8;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const active = object => object.hp > 0 && object.alive !== false;

function weaponFor(run, shooter) {
  return shooter.kind === 'enemy' ? { type: shooter.weaponType, upgrades: [] } : run.weapons[shooter.weaponId];
}

function weaponStats(run, shooter) {
  const weapon = weaponFor(run, shooter);
  if (!weapon || !WEAPONS[weapon.type]) return null;
  const spec = { ...WEAPONS[weapon.type] };
  if (shooter.kind === 'enemy') Object.assign(spec, CARRIER_WEAPONS[weapon.type]);
  if (shooter.kind === 'enemy' && weapon.type === 'cannon') Object.assign(spec, { damage: ENEMIES[shooter.type].damage, range: ENEMIES[shooter.type].range, cooldown: ENEMIES[shooter.type].cooldown });
  if (weapon.upgrades.includes('range')) spec.range *= UPGRADE_EFFECTS.range;
  if (weapon.upgrades.includes('opening-shot') && run.world.time - (weapon.lastAttackAt ?? -Infinity) >= UPGRADE_EFFECTS.openingRest) spec.damage *= UPGRADE_EFFECTS.openingShot;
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
  emit('enemy-killed', { enemyId: enemy.id, enemyType: enemy.type, carrier: enemy.carrier, weaponType: enemy.weaponType, x: enemy.x, y: enemy.y, inGate, wreck: wreck && { ...wreck }, source: { ...source } });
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
  if (target.type === 'boss' && source.side === 'player' && WEAPONS[source.weaponType]) {
    damage=bossDamage(target,damage,source,run.world.time,emit);
  }
  // Fractional hits through armour can leave a rounding remainder at zero HP.
  if (target.type === 'boss' && Math.abs(target.hp-damage)<EPS) damage=target.hp;
  const amount = Math.min(target.hp, damage);
  target.hp = Math.max(0, target.hp - damage);
  if(target.type==='boss'&&!target.minesDropped&&target.hp>0&&target.hp<=900&&target.hp+amount>900)
    deployBossMines(run.world,target,run,geometry,emit);
  const targetKind = target.kind === 'barricade' ? 'point' : target.kind;
  emit('weapon-hit', { ...source, targetId: target.id, targetKind, damage: amount, x: target.x, y: target.y });
  if (source.weaponType !== 'mine') run.world.effects.push({ kind: 'hit', x: target.x, y: target.y, side: source.side, ttl: .16 });
  target.lastAttackSource = { ...source, at: run.world.time };
  if (target.kind === 'enemy' && source.mountId && source.weaponType !== 'mine') {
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
  if (type === 'flame') ids.push(...[run.world.player, ...run.world.enemies].filter(o => active(o) && o.side !== shooter.side).map(o => o.id));
  return ids;
}

function firstAttackCollision(run, shooter, angle, spec, geometry, excludeIds) {
  return geometry.raycast(run, shooter, attackEnd(shooter, angle, spec.range), { excludeIds });
}

function targetInAttack(run, shooter, target, angle, spec, geometry, excludeIds) {
  if (spec.id === 'flame') {
    return distance(shooter, target) <= spec.range + EPS
      && Math.abs(angleDifference(angle, Math.atan2(target.y - shooter.y, target.x - shooter.x))) <= spec.coneAngle / 2 + EPS
      && geometry.visible(run, shooter, target, { excludeIds });
  }
  const hit = firstAttackCollision(run, shooter, angle, spec, geometry, excludeIds);
  return !!hit && hit.object.id === target.id;
}

function canReachTarget(run, shooter, target, geometry) {
  const spec = weaponStats(run, shooter);
  if (!spec || !active(shooter) || !active(target) || target.side === shooter.side || distance(shooter, target) <= EPS) return false;
  const angle = Math.atan2(target.y - shooter.y, target.x - shooter.x);
  return targetInAttack(run, shooter, target, angle, spec, geometry, attackExclusions(run, shooter, spec.id));
}

// The HUD samples the same collision and targeting rules as the actual shot.
function aimPreview(run, shooter, geometry) {
  const spec = weaponStats(run, shooter), angle = shooter.angle;
  const excludeIds = attackExclusions(run, shooter, spec.id);
  function ray(direction) {
    const end = attackEnd(shooter, direction, spec.range);
    const hit = geometry.raycast(run, shooter, end, { excludeIds });
    const t = hit?.t ?? 1;
    return { x: shooter.x + (end.x - shooter.x) * t, y: shooter.y + (end.y - shooter.y) * t, kind: hit?.kind };
  }
  const aim = { ...ray(angle), ready: 1 - shooter.cooldown / spec.cooldown };
  if (spec.id === 'flame') {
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
  if (spec.id === 'flame') {
    for (const candidate of possibleTargets(run, shooter.side)) {
      if (targetInAttack(run, shooter, candidate, angle, spec, geometry, excludeIds)) hits.push({ target: candidate, damage: spec.damage });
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

function fireWeapon(run, shooter, target, geometry, emit) {
  const weapon = weaponFor(run, shooter), spec = weaponStats(run, shooter);
  if (!active(shooter) || !spec || shooter.cooldown > EPS) return false;
  const length = distance(shooter, target);
  if (!(length > EPS)) return false;
  const angle = Math.atan2(target.y - shooter.y, target.x - shooter.x), source = attackSource(shooter, weapon);
  const end = attackEnd(shooter, angle, spec.range);
  const excludeIds = [shooter.id, shooter.foundationId].filter(Boolean);
  shooter.cooldown = spec.cooldown; shooter.lastFiredAt = run.world.time;
  if (shooter.kind !== 'enemy') weapon.lastAttackAt = run.world.time;
  if (shooter.kind === 'player') run.stats.shots++;
  emit('shot', { ...source, x: shooter.x, y: shooter.y, endX: end.x, endY: end.y });
  if (weapon.type === 'cannon') {
    run.world.serial = (run.world.serial || 0) + 1;
    run.world.projectiles.push({ id: `${run.id}:shot:${run.world.serial}`, x: shooter.x, y: shooter.y, dx: Math.cos(angle), dy: Math.sin(angle), remaining: spec.range, speed: spec.speed, damage: spec.damage, source: { ...source }, excludeIds });
    return true;
  }
  const hits = instantHits(run, shooter, angle, spec, geometry);
  if (weapon.type === 'flame') {
    run.world.effects.push({ kind: 'flame', x: shooter.x, y: shooter.y, angle, range: spec.range, coneAngle: spec.coneAngle, side: shooter.side, ttl: .14 });
  } else {
    let previous = shooter;
    for (const hit of hits) {
      run.world.effects.push({ kind: 'tesla', x: previous.x, y: previous.y, endX: hit.target.x, endY: hit.target.y, side: shooter.side, ttl: .22 });
      previous = hit.target;
    }
  }
  for (const hit of hits) applyDamage(run, hit.target, hit.damage, source, geometry, emit);
  return true;
}

function stepProjectiles(run, dt, geometry, emit) {
  const surviving = [];
  for (const shot of run.world.projectiles) {
    const travel = Math.min(shot.remaining, shot.speed * dt), end = { x: shot.x + shot.dx * travel, y: shot.y + shot.dy * travel };
    const hit = geometry.raycast(run, shot, end, { excludeIds: shot.excludeIds });
    if (hit) applyDamage(run, hit.object, shot.damage, shot.source, geometry, emit);
    else {
      Object.assign(shot, end, { remaining: shot.remaining - travel });
      if (shot.remaining > EPS && (!geometry.onBoard || geometry.onBoard(end.x, end.y))) surviving.push(shot);
    }
  }
  run.world.projectiles = surviving;
}

module.exports = { bossDamage, instantHits, aimPreview, weaponStats, canReachTarget, applyDamage, fireWeapon, stepProjectiles };
