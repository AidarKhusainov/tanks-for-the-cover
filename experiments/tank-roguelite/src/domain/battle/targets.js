'use strict';

const { WEAPONS } = require('../../content/weapons.js');
const { BATTLE, ENEMIES } = require('../../content/vehicles.js');
const { weaponStats, canReachTarget, fireWeapon, applyDamage, instantHits, bossDamage } = require('./weapons.js');
const { breachHits } = require('./barricades.js');
const { angleDifference } = require('./vehicles.js');

const { recognised, observe, formationMove, approach, flameFlank, startSprint, driveSprint, offset } = require('./tactics.js');
const { continueDodge, evade } = require('./evasion.js');
const { driveWithBarricades } = require('./barricade-movement.js');

const EPS = 1e-8;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const radius = o => o.r || Math.max(o.w || 0, o.h || 0) / 2;

function nextWaypoint(run, actor, path, geometry, tolerance = .06) {
  // Steering back from a dodge also consumes waypoints. Otherwise a cached
  // route's starting position becomes a new target as soon as the tank turns.
  while (path?.length && distance(actor, path[0]) <= tolerance) {
    // A nearby corner is only finished when the whole hull can take the
    // following segment. Otherwise reach the corner before turning.
    if (distance(actor, path[0]) > EPS && path.length > 1 &&
        !geometry.segmentFree(run, actor, actor, path[1])) break;
    path.shift();
  }
  return path?.[0];
}

function followPath(run, actor, path, dt, geometry, speed, tolerance = .06) {
  const next = nextWaypoint(run, actor, path, geometry, tolerance);
  if (!next) return false;
  const dx = next.x - actor.x, dy = next.y - actor.y, d = Math.hypot(dx, dy), budget = speed * dt;
  const ratio = Math.min(1,budget/d);
  actor.bodyAngle = Math.atan2(dy, dx);
  const previous = { x: actor.x, y: actor.y };
  const end = { x: actor.x + dx*ratio, y: actor.y + dy*ratio };
  driveWithBarricades(run,actor,end,budget,dt,point=>geometry.move(run,actor,point.x-previous.x,point.y-previous.y));
  return distance(previous, actor) > 1e-5;
}

function cachedPath(run, actor, target, geometry) {
  const signature = [...run.world.wrecks, ...run.world.emplacements].filter(o => o.hp > 0).map(o => `${o.id}:${o.x}:${o.y}:${o.r}`).join('|');
  actor.routeCache = actor.routeCache || {};
  let cached = actor.routeCache[target.id];
  if (!cached || cached.signature !== signature || cached.until <= run.world.time || distance(cached.target, target) > .7) {
    // A static route normally lets a column follow its leader. If two hulls
    // pin each other at a corner, keep a collision-free detour for one turn.
    const jam = actor.stuckTime >= BATTLE.stuckWarningSeconds && run.world.enemies.some(other =>
      other !== actor && other.alive && distance(actor, other) <= actor.r + other.r + .1);
    const detour = jam && geometry.path(run, actor, target, {ignoreActors:false});
    cached = { signature, until: run.world.time + (detour ? 1.5 : .6), target: { x: target.x, y: target.y },
      points: detour || geometry.path(run, actor, target) };
    actor.routeCache[target.id] = cached;
  }
  return cached.points;
}

function remainingPath(actor, path) {
  return path?.reduce((length, point, i) =>
    length + distance(i ? path[i - 1] : actor, point), 0);
}

function progressStep(run, enemy, path, geometry, tolerance = .06) {
  nextWaypoint(run, enemy, path, geometry, tolerance);
  return { x: enemy.x, y: enemy.y, remaining: remainingPath(enemy, path) };
}

// Compare before/after on the same planned leg, then carry signed progress
// across replans. A new route or moving goal cannot grant distance by itself.
function trackProgress(run, enemy, dt, geometry, emit, moving, path, before, reference) {
  if (!moving) { enemy.navigationProgress = null; return; }
  const progress = enemy.navigationProgress ||= { x: before.x, y: before.y, credit: 0 };
  if (before.remaining != null && path) progress.credit += before.remaining - remainingPath(enemy, path);
  // A stable destination also needs a new best remaining distance. This
  // prevents replans from crediting the return half of an oscillation.
  if (reference && (!progress.reference || progress.reference.id !== reference.id ||
      progress.reference.signature !== reference.signature ||
      (!Number.isFinite(progress.reference.remaining) && Number.isFinite(before.remaining)))) {
    progress.reference = { ...reference, remaining: before.remaining };
  }
  const remaining = remainingPath(enemy, path);
  const speed = enemy.speed ?? ENEMIES[enemy.type].speed;
  const advance = Math.max(.01, Math.min(enemy.r * .5, speed * .5));
  const closer = !reference || progress.reference.remaining - remaining >= advance - EPS;
  if (closer && progress.credit >= advance - EPS && distance(progress, enemy) >= advance - EPS) {
    enemy.navigationProgress = { x: enemy.x, y: enemy.y, credit: 0,
      reference: reference && { ...reference, remaining } };
    enemy.stuckTime = 0;
    enemy.stuckSignaled = false;
    return;
  }
  enemy.stuckTime = (enemy.stuckTime || 0) + dt;
  if (!enemy.stuckSignaled && enemy.stuckTime >= BATTLE.stuckWarningSeconds) {
    enemy.stuckSignaled = true;
    emit('group-stuck', { enemyId: enemy.id, x: enemy.x, y: enemy.y,
      clearing: !!blockingObject(run, enemy, run.world.base, geometry) });
  }
}

function blockingObject(run, actor, goal, geometry) {
  const excludeIds = [run.world.player.id, ...run.world.enemies.map(e => e.id)];
  return [...run.world.wrecks, ...run.world.emplacements].filter(o => o.hp > 0 && geometry.visible(run, actor, o, { excludeIds })).sort((a, b) => distance(actor, a) + distance(a, goal) - distance(actor, b) - distance(b, goal) || a.id.localeCompare(b.id))[0] || null;
}

function directBreachTarget(run, enemy, goal, geometry) {
  if (enemy.type !== 'heavy') return null;
  const hit = geometry.raycast(run, enemy, goal, { excludeIds: [run.world.player.id, ...run.world.enemies.map(e => e.id)] });
  if (!hit || !['wreck', 'barricade'].includes(hit.kind)) {
    if (geometry.hasBarricades?.(run) && !cachedPath(run,enemy,goal,geometry)) {
      return geometry.barricadeObstruction(run,enemy,goal);
    }
    return null;
  }
  const block=hit.object;
  const bypass=cachedPath(run,enemy,goal,geometry);
  if(!bypass && !geometry.hasBarricades?.(run))return block;
  const path=cachedPath(run,enemy,block,geometry);
  if(!bypass)return path?block:geometry.barricadeObstruction(run,enemy,goal);
  if(!path)return null;
  const length=points=>points.reduce((d,p,i)=>d+distance(i?points[i-1]:enemy,p),0);
  const hits=breachHits(block,BATTLE.breachDamage);
  const cost=hits*BATTLE.breachWarningSeconds+(hits-1)*BATTLE.breachPauseSeconds;
  const extra=length(bypass)-length(path)-Math.max(0,distance(block,goal)-radius(goal)-radius(block)-enemy.r);
  // A short swerve beats several hammer blows. Favour a single breach on close calls.
  return extra/ENEMIES.heavy.speed+.65 >= cost ? block : null;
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
  if (enemy.onPoint || enemy.supportId) {
    if (enemy.pressure) breakPursuit(run, enemy);
    return;
  }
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

function chaseDestination(run,enemy,geometry) {
  const { lastSeen, origin } = enemy.pressure;
  const d = distance(enemy, lastSeen);
  if (enemy.contact?.id===run.world.player.id) enemy.pressure.weapon=enemy.contact.weapon;
  const flame=enemy.pressure.weapon==='flame';
  const standoff=flame ? 4.1 : 2;
  if (flame && !enemy.pressure.unseen && d<standoff-EPS) return flameFlank(run,enemy,geometry);
  if (d <= standoff + EPS) return null;
  if (enemy.leaderId!==enemy.id && !enemy.pressure.unseen) {
    for(const side of [enemy.wing,-enemy.wing]){
      const flank=offset(origin,lastSeen,Math.max(1,distance(origin,lastSeen)-standoff),side*2);
      if(geometry.segmentFree(run,enemy,enemy,flank))return flank;
    }
  }
  const fraction = Math.min(d - standoff, 4 - distance(enemy, origin)) / d;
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

// Count only impacts currently unobstructed and due before our next hit.
// Do not credit a round intercepted by another hull, or fire after a sure kill.
function decisiveShot(run, enemy, aim, geometry, spec, damage=spec.damage) {
  if(!aim) return false;
  const {base}=run.world;
  const turn=ENEMIES[enemy.type].turretTurnRate;
  const delta=Math.abs(angleDifference(enemy.angle,Math.atan2(aim.y-enemy.y,aim.x-enemy.x)));
  const ready=Math.max(enemy.cooldown,turn?Math.max(0,delta-(spec.coneAngle||0)/2)/turn:0) +
    (enemy.type==='boss'?BATTLE.boss.lockSeconds:0);
  const flight=spec.speed?distanceToBase(enemy,base)/spec.speed:0;
  return decisiveHit(run,enemy,geometry,damage,ready,ready+flight);
}

function decisiveHit(run,enemy,geometry,damage,ready,arrival) {
  const {base,projectiles}=run.world;
  let hp=base.hp, own=enemy.hp, armour;
  for(const p of projectiles){
    const end={x:p.x+p.dx*p.remaining,y:p.y+p.dy*p.remaining};
    const hit=geometry.raycast(run,p,end,{excludeIds:p.excludeIds});
    if(!hit || (p.source.side==='player' && !geometry.visible(run,enemy,p,{excludeIds:p.excludeIds})))continue;
    const eta=hit.t*p.remaining/p.speed;
    if(hit.object===enemy && p.source.side==='player' && eta<ready){
      if(enemy.type==='boss'){
        // Simulate all pending impacts against the same disposable plates.
        // Never consume real armour, flash the UI or emit a break during aiming.
        armour??={...enemy,plates:enemy.plates && {...enemy.plates},plateHitAt:{}};
        own-=bossDamage(armour,p.damage,p.source,run.world.time+eta,()=>{});
      }else own-=p.damage;
    }
    if(hit.object===base && p.source.side==='enemy' && eta<=arrival) hp-=p.damage;
  }
  return own>EPS && hp>EPS && hp<=damage+EPS;
}

// Evaluate actual weapon hits, including intervening hulls, nearest jumps and
// partial damage. Midpoints cover pairs which neither centre ray can cover.
function pulseAim(run,enemy,geometry,spec,aim,goal){
  const {player,base,emplacements}=run.world;
  const visible=[player,...emplacements].filter(o=>o.hp>0 && o.alive!==false &&
    geometry.visible(run,enemy,o));
  const candidates=visible.filter(o=>distance(enemy,o)<=spec.range+radius(o));
  const known=spec.id==='tesla'?[base,...visible]:null;
  if(aim)candidates.push(aim);
  const angles=candidates.map(o=>Math.atan2(o.y-enemy.y,o.x-enemy.x));
  if(spec.id==='flame'){
    for(const [i,a] of angles.slice().entries())for(const b of angles.slice(0,i)){
      const diff=angleDifference(a,b);
      if(Math.abs(diff)<=spec.coneAngle)angles.push(a+diff/2);
    }
  }
  let best=null;
  for(const angle of angles){
    const point={x:enemy.x+Math.cos(angle),y:enemy.y+Math.sin(angle)};
    const hits=instantHits(run,enemy,angle,spec,geometry,known);
    let score=0, decisive=false;
    for(const {target,damage} of hits){
      if(target===base){
        decisive=decisiveShot(run,enemy,point,geometry,spec,damage);
        score+=decisive?100:6;
      }else if(target===player)score+=goal===player?8:2;
      else if(target.kind==='point')score+=target.weaponId || target===goal?5:1;
    }
    if(score && (!best || score>best.score))best={point,hits,score,decisive};
  }
  return best;
}

function canFinishHQ(run, enemy, geometry) {
  const spec=weaponStats(run,enemy);
  if(!spec)return false;
  const aim=baseAim(run,enemy,geometry,spec);
  return decisiveShot(run,enemy,aim,geometry,spec) ||
    (spec.id!=='cannon' && pulseAim(run,enemy,geometry,spec,aim,run.world.base)?.decisive);
}

function counterfire(run, enemy, geometry, aim, spec) {
  const { time, player, base } = run.world;
  if (!canReachTarget(run, enemy, player, geometry)) return false;
  const contact=enemy.contacts?.[player.id];
  const known=recognised(run.world,enemy,player.id);
  if(contact && !known)return false;
  const recent=known && time-contact.at<=.95+EPS;
  if (enemy.type !== 'heavy' || distanceToBase(enemy, base) > 7 || distanceToBase(player, base) > 7) return recent;

  // Estimate the observed weapon, without reading the player's loadout.
  const incoming = incomingDamage(run, player, enemy, geometry);
  const gun=WEAPONS[known?contact.weapon:'cannon'] || WEAPONS.cannon;
  const end = { x: player.x + gun.range * Math.cos(player.angle), y: player.y + gun.range * Math.sin(player.angle) };
  const linedUp = geometry.raycast(run, player, end)?.object.id === enemy.id;
  if (linedUp) {
    if(time-(enemy.aimedAt??-Infinity)>.2)enemy.aimedSince=time;
    enemy.aimedAt=time;
  }
  if(!recent && time-enemy.aimedSince<.35)return false;
  if (!recent && time - (enemy.aimedAt ?? -Infinity) > .2 + EPS) return false;
  if (!aim) return true;
  // A heavy can finish a short duel against HQ if its last hit would land
  // before the defender could destroy it. Include rounds already en route.
  const salvo = incomingDamage(run, enemy, base, geometry);
  const hits = Math.ceil((base.hp - salvo) / spec.damage);
  const finish = hits <= 0 ? 0 : enemy.cooldown + (hits - 1) * spec.cooldown + (spec.speed ? distanceToBase(enemy, base) / spec.speed : 0);
  const needed = Math.ceil((enemy.hp - incoming) / gun.damage);
  const death = needed <= 0 ? 0 : linedUp ? Math.max(0,gun.cooldown-(time-(enemy.attackedAt??-Infinity))) + (needed - 1) * gun.cooldown +
    (gun.speed ? (distance(player, enemy) - enemy.r) / gun.speed : 0) : Infinity;
  return !(finish <= 2.75 && finish + (enemy.intent === 'counter' ? .08 : 0) < death);
}

function threateningPoint(run, enemy, geometry) {
  const { player, enemies, base, emplacements } = run.world;
  let best = null;
  for (const point of emplacements) {
    if (point.kind !== 'point' || !canReachTarget(run, enemy, point, geometry)) continue;
    const recent=recognised(run.world,enemy,point.id);
    const blocking = geometry.raycast(run, enemy, base, { excludeIds: [player.id, ...enemies.map(e => e.id)] })?.object.id === point.id;
    if ((blocking || recent) && (!best || distance(enemy, point) < distance(enemy, best))) best = point;
  }
  return best;
}

// A pursuit and the actual line of fire are separate. A light keeps moving
// after it fires and remembers a position, never a hidden live player.
function chooseEnemyTarget(run, enemy, geometry, aim = baseAim(run, enemy, geometry, weaponStats(run, enemy))) {
  const { base, player } = run.world, spec = weaponStats(run, enemy);
  // One driver per approach keeps its gun on any exposed HQ. The rest
  // of the detachment can respond to the attacker independently.
  if ((enemy.onPoint && aim) || decisiveShot(run,enemy,aim,geometry,spec)) return base;
  if (enemy.type === 'light') {
    return enemy.pressure || canReachTarget(run, enemy, player, geometry) ? player : base;
  }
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
  if (pendingBreach(run, enemy, dt, geometry, emit)) { enemy.navigationProgress = null; return; }
  if (enemy.sprint) {
    const moving = enemy.sprint.left <= 0, path = [enemy.sprint.end];
    const before = progressStep(run, enemy, path, geometry);
    driveSprint(run, enemy, dt, geometry);
    trackProgress(run, enemy, dt, geometry, emit, moving, path, before);
    return;
  }
  updatePursuit(run, enemy, dt, geometry);
  const dodgePath = enemy.dodge?.navigationPath;
  const dodgeBefore = enemy.dodge && progressStep(run, enemy, dodgePath, geometry);
  if (continueDodge(run, enemy, dt, geometry)) {
    trackProgress(run, enemy, dt, geometry, emit, enemy.dodge.advancing, dodgePath, dodgeBefore, enemy.dodge.navigationReference);
    return;
  }
  const { player, base, time } = run.world;
  const spec = weaponStats(run, enemy);
  const aim = baseAim(run, enemy, geometry, spec);
  const lead = run.world.enemies.find(e=>e.id===enemy.leaderId && e.alive);
  const threat = observe(run,enemy,geometry);
  const decisive = decisiveShot(run,enemy,aim,geometry,spec);
  let goal = chooseEnemyTarget(run, enemy, geometry, aim);
  const reacting=enemy.contacts[player.id] && !recognised(run.world,enemy,player.id);
  const helper=enemy.supportId && enemy.contact?.victim===enemy.supportId;
  if (!decisive && !enemy.onPoint && threat && (helper || (enemy.type==='medium' && lead!==enemy)) &&
      canReachTarget(run,enemy,threat,geometry)) goal=threat;
  const pulse=spec.id!=='cannon' && pulseAim(run,enemy,geometry,spec,aim,goal);
  if (pulse?.decisive) goal=base;
  if (!pulse?.decisive && startSprint(run,enemy,threat,geometry,emit)) return;
  const hunting = goal === player && enemy.pressure;
  const counter = goal === player && enemy.type !== 'light';
  // Do not lock the entire column behind a counterfiring tank in a gate.
  const passing = (!aim && enemy.onPoint && goal!==base) ||
    (goal===player && !hunting && (!counter || overlapsGate(enemy,geometry)));
  const closing = enemy.type === 'light' && goal === base && aim && enemy.cooldown > EPS && distanceToBase(enemy, base) > 2;
  const completingFlank = goal === base && aim && aim !== base && enemy.flank;
  const advancing = !decisive && !pulse?.decisive && (passing || (goal === base && !aim) || closing || completingFlank);
  const breachTarget = advancing && (!passing || enemy.onPoint) ? directBreachTarget(run, enemy, base, geometry) : null;
  let routeTarget = breachTarget || base;
  let route = advancing ? cachedPath(run, enemy, routeTarget, geometry) : null;
  const obstructed = advancing && !route && !breachTarget;
  const delayed = enemy.stuckTime >= BATTLE.clearanceDelay;
  const blocker = advancing && delayed && blockingPlayer(run, enemy, route, geometry);
  let target = blocker || breachTarget || goal;
  // At the bridge, a static route can reopen before the leading vehicle
  // leaves the gap. Wait for it instead of firing at another nearby centre.
  const bridge = geometry.arena?.bridge;
  const atCrossing = bridge && enemy.y <= bridge.y + bridge.h + enemy.r;
  const needsClearance = obstructed || (delayed && !atCrossing);
  if (!blocker && !breachTarget && advancing && needsClearance) {
    const obstacle = (obstructed && geometry.barricadeObstruction?.(run,enemy,base)) ||
      blockingObject(run, enemy, base, geometry);
    if (obstacle) {
      target = obstacle;
      routeTarget = obstacle;
      route = cachedPath(run, enemy, routeTarget, geometry);
    }
  }
  const obstacle = target.kind === 'wreck' || target.kind === 'barricade';
  const breaching = enemy.type === 'heavy' && obstacle;
  if(breaching && target.kind==='barricade' && target.sections)enemy.barricadeLane=target.id;
  else if(enemy.barricadeLane)delete enemy.barricadeLane;
  const formation = !decisive && !pulse?.decisive && formationMove(run,enemy,lead,threat,geometry);
  if (breaching && distance(enemy, target) <= enemy.r + radius(target) + .25 &&
      (!Array.isArray(target.sections) || geometry.visible(run,enemy,target,{excludeIds:[player.id,...run.world.enemies.map(e=>e.id)]}))) {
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
  let next = hunting ? chaseDestination(run,enemy,geometry) : flank || (march && nextWaypoint(run, enemy, route, geometry));
  const detour = !hunting && !flank && approach(run,enemy,next,threat,geometry);
  if (formation) next=formation.pos;
  else if (detour) next=detour;
  enemy.intent = hunting ? 'press' : counter ? 'counter' : flank ? 'flank' : obstacle ? 'breach' :
    canFire && !march ? 'assault' : time < enemy.returnUntil ? 'return' : 'advance';
  if(formation) enemy.intent=formation.intent;
  else if(detour) enemy.intent='bypass';
  const speed = enemy.speed ?? ENEMIES[enemy.type].speed;
  const maneuver = hunting || flank || detour || formation;
  const movementPath = maneuver ? (next ? [next] : null) : route;
  const reference = !maneuver && { id: routeTarget.id, signature: enemy.routeCache?.[routeTarget.id]?.signature };
  const before = progressStep(run, enemy, movementPath, geometry, hunting ? EPS : .06);
  const steering = !decisive && !pulse?.decisive && formation?.intent!=='screen' &&
    evade(run, enemy, next, speed, dt, geometry);
  if (!steering) {
    const moved = next && followPath(run, enemy, movementPath, dt, geometry, speed, hunting ? EPS : .06);
    enemy.driveSpeed = moved ? speed : 0;
    if (hunting) enemy.pressure.blocked = next && !moved ? enemy.pressure.blocked + dt : 0;
  }

  const holding = formation && (['screen', 'support'].includes(formation.intent) ||
    (enemy.barricadeYield && formation.intent==='clear')) &&
    distance(enemy, formation.pos) <= .06;
  const moving = !holding && (obstructed || march || !!(hunting && next) ||
    !!(formation && distance(enemy, formation.pos) > .06));
  if (enemy.dodge) {
    enemy.dodge.advancing = moving;
    enemy.dodge.navigationPath = movementPath?.map(point => ({ x: point.x, y: point.y }));
    enemy.dodge.navigationReference = reference;
  }
  trackProgress(run, enemy, dt, geometry, emit, moving, movementPath, before, reference);

  const hitsBase=pulse && pulse.hits.some(h=>h.target===base);
  // Keep the existing clearance delay against a tank physically blocking
  // the hull. A side shot at a separate target need not stop the march.
  const passingPulse=enemy.carrier && march && enemy.stuckTime < BATTLE.stuckWarningSeconds && distance(enemy,player)>enemy.r+player.r+.2;
  if(pulse && !steering && !breaching && (hitsBase || (passingPulse || canFire || threat) && (!enemy.onPoint || !aim) &&
      !pulse.hits.some(h=>h.target===player && reacting || h.target.kind==='point' &&
        enemy.contacts[h.target.id] && !recognised(run.world,enemy,h.target.id)))){
    const error=turnTurret(enemy,pulse.point,dt);
    if(error>EPS){
      if(spec.id!=='flame')return;
      const actual=instantHits(run,enemy,enemy.angle,spec,geometry);
      if(!pulse.hits.every(h=>actual.some(a=>a.target===h.target)))return;
    }
    fireWeapon(run,enemy,{x:enemy.x+Math.cos(enemy.angle),y:enemy.y+Math.sin(enemy.angle)},geometry,emit);
    return;
  }
  const attack = canFire && !breaching && !flank && (!obstacle || delayed) && !steering;
  const passingShot = !reacting && !attack && march && enemy.weaponType === 'cannon' && !steering && !obstacle &&
    canReachTarget(run, enemy, player, geometry);
  let facing = (target === base && aim) || target;
  if (hunting && enemy.pressure.unseen) facing = enemy.pressure.lastSeen;
  if (passingShot) facing = player;
  const error = turnTurret(enemy, facing, dt);
  if (!attack && !passingShot) return;
  if (target === player && !passingShot && (reacting || !canReachTarget(run, enemy, player, geometry))) return;
  if (error > (spec.coneAngle || 0) / 2 + EPS) return;
  // Fire along the visible barrel even when only the edge of the cone reaches the target.
  const point = error ? { x: enemy.x + Math.cos(enemy.angle), y: enemy.y + Math.sin(enemy.angle) } : facing;
  if(spec.id==='cannon' && geometry.raycast(run,enemy,point)?.kind==='enemy')return;
  fireWeapon(run, enemy, point, geometry, emit);
}

module.exports = { baseAim, canFinishHQ, decisiveShot, decisiveHit, threateningPoint, followPath, cachedPath, blockingObject, chooseEnemyTarget, directBreachTarget, stepEnemy };
