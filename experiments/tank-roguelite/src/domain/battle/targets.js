'use strict';

const { BATTLE, ENEMIES } = require('../../content/vehicles.js');
const { weaponStats, canReachTarget, fireWeapon, applyDamage } = require('./weapons.js');
const { angleDifference } = require('./vehicles.js');

const { continueDodge, evade } = require('./evasion.js');

const EPS = 1e-8;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const radius = o => o.r || Math.max(o.w || 0, o.h || 0) / 2;

function nextWaypoint(actor, path, tolerance = .06) {
  // Steering back from a dodge also consumes waypoints. Otherwise a cached
  // route's starting position becomes a new target as soon as the tank turns.
  while (path?.length && distance(actor, path[0]) <= tolerance) path.shift();
  return path?.[0];
}

function followPath(run, actor, path, dt, geometry, speed, tolerance = .06) {
  const next = nextWaypoint(actor, path, tolerance);
  if (!next) return false;
  const dx = next.x - actor.x, dy = next.y - actor.y, d = Math.hypot(dx, dy), travel = Math.min(d, speed * dt);
  actor.bodyAngle = Math.atan2(dy, dx);
  const previous = { x: actor.x, y: actor.y };
  geometry.move(run, actor, dx / d * travel, dy / d * travel);
  return distance(previous, actor) > 1e-5;
}

function cachedPath(run, actor, target, geometry) {
  const signature = [...run.world.wrecks, ...run.world.emplacements].filter(o => o.hp > 0).map(o => `${o.id}:${o.x}:${o.y}:${o.r}`).join('|');
  actor.routeCache = actor.routeCache || {};
  let cached = actor.routeCache[target.id];
  if (!cached || cached.signature !== signature || cached.until <= run.world.time || distance(cached.target, target) > .7) {
    cached = { signature, until: run.world.time + .6, target: { x: target.x, y: target.y }, points: geometry.path(run, actor, target) };
    actor.routeCache[target.id] = cached;
  }
  return cached.points;
}

function blockingObject(run, actor, goal, geometry) {
  const excludeIds = [run.world.player.id, ...run.world.enemies.map(e => e.id)];
  return [...run.world.wrecks, ...run.world.emplacements].filter(o => o.hp > 0 && geometry.visible(run, actor, o, { excludeIds })).sort((a, b) => distance(actor, a) + distance(a, goal) - distance(actor, b) - distance(b, goal) || a.id.localeCompare(b.id))[0] || null;
}

function directBreachTarget(run, enemy, goal, geometry) {
  if (enemy.type !== 'heavy') return null;
  const hit = geometry.raycast(run, enemy, goal, { excludeIds: [run.world.player.id, ...run.world.enemies.map(e => e.id)] });
  return hit && ['wreck', 'barricade'].includes(hit.kind) ? hit.object : null;
}

function blockingPlayer(run, enemy, route, geometry) {
  const player = run.world.player, contact = radius(enemy) + radius(player);
  if (!player.alive || player.hp <= 0 || !route || distance(enemy, player) > contact + .2 || !canReachTarget(run, enemy, player, geometry)) return null;
  const next = route.find(point => distance(enemy, point) > .06);
  if (!next) return null;
  const dx = next.x - enemy.x, dy = next.y - enemy.y, length = Math.hypot(dx, dy);
  const px = player.x - enemy.x, py = player.y - enemy.y;
  const forward = (px * dx + py * dy) / length, lateral = Math.abs(px * dy - py * dx) / length;
  return forward > 0 && lateral < contact + .02 ? player : null;
}

function breakPursuit(run, enemy) {
  enemy.pressure = null;
  enemy.returnUntil = run.world.time + 2;
  enemy.routeCache = null;
  enemy.stuckTime = 0;
}

function updatePursuit(run, enemy, dt, geometry) {
  const { player, time } = run.world;
  if (enemy.type !== 'light' || time < enemy.returnUntil) return;
  const visible = player.alive && distance(enemy, player) <= 7 && geometry.visible(run, enemy, player);
  if (!enemy.pressure && visible) {
    enemy.pressure = { origin: { x: enemy.x, y: enemy.y }, elapsed: 0, blocked: 0 };
    enemy.flank = null;
  }
  const chase = enemy.pressure;
  if (!chase) return;
  if (visible) {
    chase.lastSeen = { x: player.x, y: player.y };
    chase.unseen = 0;
  } else chase.unseen += dt;
  chase.elapsed += dt;
  if (!player.alive || chase.unseen >= .8 - EPS || chase.elapsed >= 3 - EPS ||
      distance(enemy, chase.origin) >= 4 - EPS || chase.blocked >= .4 - EPS) breakPursuit(run, enemy);
}

function chaseDestination(enemy) {
  const { lastSeen, origin } = enemy.pressure;
  const d = distance(enemy, lastSeen);
  if (d <= 2 + EPS) return null;
  const fraction = Math.min(d - 2, 4 - distance(enemy, origin)) / d;
  return { x: enemy.x + (lastSeen.x - enemy.x) * fraction, y: enemy.y + (lastSeen.y - enemy.y) * fraction };
}

function distanceToBase(actor, base) {
  return Math.hypot(Math.max(0, Math.abs(actor.x - base.x) - base.w / 2),
    Math.max(0, Math.abs(actor.y - base.y) - base.h / 2));
}

// A cannon or Tesla beam may reach an exposed corner while the main ray is
// blocked. Flames use their usual center-in-cone rule for every target.
function baseAim(run, enemy, geometry, spec) {
  const base = run.world.base;
  if (distanceToBase(enemy, base) > spec.range + EPS) return null;
  if (canReachTarget(run, enemy, base, geometry)) return base;
  if (spec.id === 'flame') return null;
  const points = [];
  for (const axis of ['x', 'y']) {
    const other = axis === 'x' ? 'y' : 'x';
    const half = (axis === 'x' ? base.w : base.h) / 2;
    const span = (axis === 'x' ? base.h : base.w) / 2 - .001;
    if (Math.abs(enemy[axis] - base[axis]) <= half) continue;
    // Nudge extreme points inside the rectangle. A line exactly tangent
    // to the corner can miss after several projectile integration steps.
    const edge = base[axis] + Math.sign(enemy[axis] - base[axis]) * (half - .001);
    const nearest = Math.min(span, Math.max(-span, enemy[other] - base[other]));
    for (const offset of [nearest, -span, -span / 2, 0, span / 2, span]) {
      points.push({ [axis]: edge, [other]: base[other] + offset });
    }
  }
  points.sort((a, b) => distance(enemy, a) - distance(enemy, b));
  return points.find(point => distance(enemy, point) <= spec.range + EPS &&
    geometry.raycast(run, enemy, point)?.object.id === base.id) || null;
}

function incomingDamage(run, from, to, geometry) {
  let damage = 0;
  for (const shot of run.world.projectiles) {
    if (shot.source.mountId !== from.id) continue;
    const end = { x: shot.x + shot.dx * shot.remaining, y: shot.y + shot.dy * shot.remaining };
    if (geometry.raycast(run, shot, end, { excludeIds: shot.excludeIds })?.object.id === to.id) damage += shot.damage;
  }
  return damage;
}

function counterfire(run, enemy, geometry, aim, spec) {
  const { time, player, base } = run.world;
  if (!canReachTarget(run, enemy, player, geometry)) return false;
  const incoming = incomingDamage(run, player, enemy, geometry);
  if (incoming) enemy.attackedAt = time;
  const recent = time - (enemy.attackedAt ?? -Infinity) <= .6 + EPS;
  if (enemy.type !== 'heavy' || distanceToBase(enemy, base) > 7 || distanceToBase(player, base) > 7) return recent;

  const gun = weaponStats(run, player);
  const end = { x: player.x + gun.range * Math.cos(player.angle), y: player.y + gun.range * Math.sin(player.angle) };
  const linedUp = geometry.raycast(run, player, end)?.object.id === enemy.id;
  if (linedUp) enemy.aimedAt = time;
  if (!recent && time - (enemy.aimedAt ?? -Infinity) > .2 + EPS) return false;
  if (!aim) return true;
  // A heavy can finish a short duel against HQ if its last hit would land
  // before the defender could destroy it. Include rounds already en route.
  const salvo = incomingDamage(run, enemy, base, geometry);
  const hits = Math.ceil((base.hp - salvo) / spec.damage);
  const finish = hits <= 0 ? 0 : enemy.cooldown + (hits - 1) * spec.cooldown + (spec.speed ? distanceToBase(enemy, base) / spec.speed : 0);
  const needed = Math.ceil((enemy.hp - incoming) / gun.damage);
  const death = needed <= 0 ? 0 : linedUp ? player.cooldown + (needed - 1) * gun.cooldown +
    (gun.speed ? (distance(player, enemy) - enemy.r) / gun.speed : 0) : Infinity;
  return !(finish <= 2.75 && finish + (enemy.intent === 'counter' ? .08 : 0) < death);
}

function threateningPoint(run, enemy, geometry) {
  const { player, enemies, base, time, emplacements } = run.world;
  let best = null;
  for (const point of emplacements) {
    if (point.kind !== 'point' || !canReachTarget(run, enemy, point, geometry)) continue;
    const hit = enemy.lastAttackSource;
    const retaliate = hit?.mountId === point.id && time - (hit.at ?? 0) < 3;
    const recent = retaliate || time - (point.lastFiredAt ?? -Infinity) < 3;
    const blocking = geometry.raycast(run, enemy, base, { excludeIds: [player.id, ...enemies.map(e => e.id)] })?.object.id === point.id;
    if ((blocking || recent) && (!best || distance(enemy, point) < distance(enemy, best))) best = point;
  }
  return best;
}

// A pursuit and the actual line of fire are separate. A light keeps moving
// after it fires and remembers a position, never a hidden live player.
function chooseEnemyTarget(run, enemy, geometry, aim = baseAim(run, enemy, geometry, weaponStats(run, enemy))) {
  const { base, player } = run.world, spec = weaponStats(run, enemy);
  if (aim && base.hp <= spec.damage) return base;
  if (enemy.type === 'light') return enemy.pressure || canReachTarget(run, enemy, player, geometry) ? player : base;
  if (counterfire(run, enemy, geometry, aim, spec)) return player;
  return threateningPoint(run, enemy, geometry) || base;
}

function flankPosition(run, enemy, geometry, spec) {
  const { base, time, enemies } = run.world;
  if (enemy.flank) {
    if (distance(enemy, enemy.flank) > .06 && geometry.segmentFree(run, enemy, enemy, enemy.flank)) return enemy.flank;
    enemy.flank = null;
    return null;
  }
  if (time < enemy.searchAt || distanceToBase(enemy, base) > spec.range + 1.5) return null;
  enemy.searchAt = time + .25;
  if (geometry.raycast(run, enemy, base)?.kind !== 'enemy') return null;
  const d = distance(enemy, base), ux = (base.x - enemy.x) / d, uy = (base.y - enemy.y) / d;
  for (const lateral of [.9, 1.5, 2.1]) for (const forward of [0, .6, 1.2]) for (const side of [1, -1]) {
    if (Math.hypot(lateral, forward) > 2.25) continue;
    const pos = { x: enemy.x + ux * forward - uy * lateral * side, y: enemy.y + uy * forward + ux * lateral * side };
    if (enemies.some(ally => ally !== enemy && ally.flank && distance(ally.flank, pos) < ally.r + enemy.r)) continue;
    if (!geometry.segmentFree(run, enemy, enemy, pos)) continue;
    if (baseAim(run, { ...enemy, ...pos }, geometry, spec)) {
      enemy.flank = pos;
      return pos;
    }
  }
  return null;
}

function turnTurret(enemy, target, dt) {
  const desired = Math.atan2(target.y - enemy.y, target.x - enemy.x);
  const rate = ENEMIES[enemy.type].turretTurnRate;
  const delta = rate ? angleDifference(enemy.angle, desired) : 0;
  const limit = rate ? rate * dt : 0;
  if (Math.abs(delta) <= limit) {
    enemy.angle = desired;
    return 0;
  }
  enemy.angle += Math.sign(delta) * limit;
  return Math.abs(delta) - limit;
}

function pendingBreach(run, enemy, dt, geometry, emit) {
  if (enemy.breachPause > 0) { enemy.breachPause -= dt; return true; }
  if (!enemy.breach) return false;
  const target = [...run.world.wrecks, ...run.world.emplacements].find(o => o.id === enemy.breach.targetId && o.hp > 0);
  if (!target) { enemy.breach = null; enemy.stuckTime = 0; return false; }
  turnTurret(enemy, target, dt);
  enemy.breach.time -= dt;
  if (enemy.breach.time <= 0) {
    applyDamage(run, target, BATTLE.breachDamage, { ownerId: enemy.id, mountId: enemy.id, weaponId: null, weaponType: 'breach', side: 'enemy' }, geometry, emit);
    enemy.breach = null; enemy.breachPause = BATTLE.breachPauseSeconds;
  }
  return true;
}

function overlapsGate(enemy, geometry) {
  const { x, y, r } = enemy;
  return geometry.inGate(x, y) || geometry.inGate(x - r, y) || geometry.inGate(x + r, y) ||
    geometry.inGate(x, y - r) || geometry.inGate(x, y + r);
}

function stepEnemy(run, enemy, dt, geometry, emit) {
  if (pendingBreach(run, enemy, dt, geometry, emit)) return;
  updatePursuit(run, enemy, dt, geometry);
  if (continueDodge(run, enemy, dt, geometry)) return;
  const { player, base, time } = run.world;
  const spec = weaponStats(run, enemy);
  const aim = baseAim(run, enemy, geometry, spec);
  const goal = chooseEnemyTarget(run, enemy, geometry, aim);
  const hunting = goal === player && enemy.pressure;
  const counter = goal === player && enemy.type !== 'light';
  // Do not lock the entire column behind a counterfiring tank in a gate.
  const passing = goal === player && !hunting && (!counter || overlapsGate(enemy, geometry));
  const closing = enemy.type === 'light' && goal === base && aim && enemy.cooldown > EPS && distanceToBase(enemy, base) > 2;
  const completingFlank = goal === base && aim && aim !== base && enemy.flank;
  const advancing = passing || (goal === base && !aim) || closing || completingFlank;
  const breachTarget = advancing && !passing ? directBreachTarget(run, enemy, base, geometry) : null;
  let route = advancing ? cachedPath(run, enemy, breachTarget || base, geometry) : null;
  const obstructed = advancing && !route && !breachTarget;
  const delayed = enemy.stuckTime >= BATTLE.clearanceDelay;
  const blocker = delayed && blockingPlayer(run, enemy, route, geometry);
  let target = blocker || breachTarget || goal;
  if (!blocker && !breachTarget && advancing && (obstructed || delayed)) {
    const obstacle = blockingObject(run, enemy, base, geometry);
    if (obstacle) {
      target = obstacle;
      route = cachedPath(run, enemy, obstacle, geometry);
    }
  }
  const obstacle = target.kind === 'wreck' || target.kind === 'barricade';
  const breaching = enemy.type === 'heavy' && obstacle;
  if (breaching && distance(enemy, target) <= enemy.r + radius(target) + .25) {
    enemy.intent = 'breach';
    turnTurret(enemy, target, dt);
    enemy.breach = { targetId: target.id, time: BATTLE.breachWarningSeconds };
    emit('breach-warning', { enemyId: enemy.id, targetId: target.id, x: target.x, y: target.y, seconds: BATTLE.breachWarningSeconds });
    return;
  }

  const canFire = target === base ? !!aim : canReachTarget(run, enemy, target, geometry);
  const march = advancing && (!canFire || breaching || (passing && !blocker) || closing || completingFlank);
  const flank = march && target === base && !obstructed ? flankPosition(run, enemy, geometry, spec) : null;
  if (!flank) enemy.flank = null;
  const next = hunting ? chaseDestination(enemy) : flank || (march && nextWaypoint(enemy, route));
  enemy.intent = hunting ? 'press' : counter ? 'counter' : flank ? 'flank' : obstacle ? 'breach' :
    canFire && !march ? 'assault' : time < enemy.returnUntil ? 'return' : 'advance';
  const speed = enemy.speed ?? ENEMIES[enemy.type].speed;
  const steering = evade(run, enemy, next, speed, dt, geometry);
  if (!steering) {
    const moved = next && followPath(run, enemy, hunting || flank ? [next] : route, dt, geometry, speed, hunting ? EPS : .06);
    enemy.driveSpeed = moved ? speed : 0;
    if (hunting) enemy.pressure.blocked = next && !moved ? enemy.pressure.blocked + dt : 0;
    if (obstructed || (march && !moved)) {
      enemy.stuckTime = (enemy.stuckTime || 0) + dt;
      if (!enemy.stuckSignaled && enemy.stuckTime >= BATTLE.stuckWarningSeconds) {
        enemy.stuckSignaled = true;
        emit('group-stuck', { enemyId: enemy.id, x: enemy.x, y: enemy.y, clearing: !!blockingObject(run, enemy, base, geometry) });
      }
    } else if (moved) { enemy.stuckTime = 0; enemy.stuckSignaled = false; }
  }

  const attack = canFire && !breaching && !flank && (!obstacle || delayed) && !steering;
  const passingShot = !attack && march && enemy.weaponType === 'cannon' && !steering && !obstacle &&
    canReachTarget(run, enemy, player, geometry);
  let facing = (target === base && aim) || target;
  if (hunting && enemy.pressure.unseen) facing = enemy.pressure.lastSeen;
  if (passingShot) facing = player;
  const error = turnTurret(enemy, facing, dt);
  if (!attack && !passingShot) return;
  if (target === player && !passingShot && !canReachTarget(run, enemy, player, geometry)) return;
  if (error > (spec.coneAngle || 0) / 2 + EPS) return;
  // Fire along the visible barrel even when only the edge of the cone reaches the target.
  const point = error ? { x: enemy.x + Math.cos(enemy.angle), y: enemy.y + Math.sin(enemy.angle) } : facing;
  fireWeapon(run, enemy, point, geometry, emit);
}

module.exports = { followPath, cachedPath, blockingObject, chooseEnemyTarget, directBreachTarget, stepEnemy };
