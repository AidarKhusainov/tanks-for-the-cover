'use strict';

const { ENEMIES, BATTLE, bossPlates } = require('../../content/vehicles.js');
const { updatePlayer } = require('./vehicles.js');
const { fireWeapon, stepProjectiles } = require('./weapons.js');
const { stepEmplacements } = require('./emplacements.js');
const { assignRoles } = require('./tactics.js');
const { stepEnemy } = require('./targets.js');
const { stepBoss, pauseBoss } = require('./boss.js');
const { stepMines } = require('./defenses.js');
const { callForSapper, resolveCalls, stepSapper, releaseSupport } = require('./sapper.js');

function updateTimers(run, dt) {
  run.world.time += dt;
  for (const actor of [run.world.player, run.world.base, ...run.world.enemies, ...run.world.emplacements]) actor.cooldown = Math.max(0, (actor.cooldown || 0) - dt);
  for (const enemy of run.world.enemies) {
    if (!enemy.recentHits) continue;
    for (const [id, hit] of Object.entries(enemy.recentHits)) {
      if (run.world.time - hit.at > 2) delete enemy.recentHits[id];
    }
  }
  for (const effect of run.world.effects) effect.ttl -= dt;
  run.world.effects = run.world.effects.filter(effect => effect.ttl > 0);
}

// Speed through the short approach, in map units per second.
const ENTRY_SPEED = 4;
function beginEntry(run, enemy, item, geometry, due) {
  const gate = geometry.arena?.gates?.[item.lane];
  if (!gate) return geometry.positionFree(run, enemy, enemy.x, enemy.y);
  const axis = item.lane === 'north' ? 'y' : 'x';
  const across = axis === 'y' ? 'x' : 'y';
  const sign = item.lane === 'east' ? -1 : 1;
  const edge = sign < 0 ? geometry.arena.width : 0;
  const lip = edge + sign * enemy.r;
  const halfWidth = (across === 'x' ? gate.w : gate.h) / 2;
  const closeOrder = item.after && item.columnId;
  const waiting = run.world.waveTime - due < (closeOrder ? .35 : 1);
  const slots = waiting ? [gate[across]] : geometry.entrySlots(run, enemy, axis, lip, gate[across], halfWidth);

  // Reserve only the first whole footprint, never the road in front of it.
  // An occupied entrance may use a side lane, but cannot spawn behind a blocker.
  for (const slot of slots) {
    enemy[across] = slot;
    enemy[axis] = lip;
    if (!geometry.positionFree(run, enemy, enemy.x, enemy.y)) continue;
    if (waiting && !closeOrder && !geometry.segmentFree(run, enemy, enemy, {...enemy, [axis]:gate[axis]})) continue;
    enemy[axis] = edge - sign * enemy.r;
    enemy.entry = {axis, sign, lip, end:gate[axis]};
    return true;
  }
  return false;
}

function driveIn(run, enemy, dt, geometry, emit) {
  const {axis, sign, lip, end} = enemy.entry;
  const from = {x:enemy.x, y:enemy.y};
  const travel = Math.min(ENTRY_SPEED * dt, (end - enemy[axis]) * sign);
  const next = enemy[axis] + sign * travel;
  // Until the rear clears the map edge the reserved footprint is sufficient.
  if ((next - lip) * sign <= 0) enemy[axis] = next;
  else {
    if ((enemy[axis] - lip) * sign < 0) enemy[axis] = lip;
    const delta = next - enemy[axis];
    geometry.move(run, enemy, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0);
  }
  const moved = (enemy[axis] - from[axis]) * sign;
  enemy.driveSpeed = moved / dt;
  enemy.trackDistance = (enemy.trackDistance || 0) + moved;
  if (Math.abs(enemy[axis] - end) < 1e-8 || moved < travel - 1e-8) {
    delete enemy.entry;
    // Reuse ordinary steering to brake and turn onto the first route.
    // The final fraction of a time step does not change the arrival speed.
    if (enemy.type !== 'boss') {
      enemy.driveSpeed = moved < travel - 1e-8 ? 0 : ENTRY_SPEED;
      enemy.returning = true;
    }
  }
  if (enemy.type!=='sapper' && stepMines(run, enemy, from, geometry, emit) && enemy.type === 'boss' && enemy.alive) {
    // A mine by the outer edge can even catch a partially visible boss.
    // Resume the remaining approach after the stun, before normal navigation.
    pauseBoss(enemy, 'mine', emit);
  }
}

function entryDue(world, item, geometry) {
  if (!item.after) return item.at;
  // A blocked predecessor delays its followers too. Death is different from
  // a missed slot: wait briefly for another living guard, then risk the gap.
  if (item.precededAt == null) return Infinity;
  const due = Math.max(item.at, item.precededAt + .5);
  if (item.id !== item.columnId) return due;
  const gate = geometry.spawn(item.lane);
  const covered = world.enemies.some(e => e.columnId === item.id && e.alive && e.hp > 0 &&
    (e.entry || Math.hypot(e.x-gate.x,e.y-gate.y) <= 4));
  return covered ? due : due + .85;
}

function spawnDue(run, geometry, emit) {
  const pending = [];
  for (const item of run.world.queue) {
    if (item.type==='sapper' && !run.world.mines.some(m=>item.fields.includes(m.id))) continue;
    if (item.escort) {
      const boss=run.world.enemies.find(e=>e.type==='boss' && e.alive);
      if (!boss) { pending.push(item); continue; }
      // Count from real entry, not scheduled entry, even if the boss gate was blocked.
      if (item.escort.index===0) item.at=boss.enteredAt+(item.escort.firstDelay??item.escort.interval);
    }
    const due = entryDue(run.world, item, geometry);
    if (due > run.world.waveTime + 1e-8) { pending.push(item); continue; }
    const spec = ENEMIES[item.type], spot = geometry.spawn(item.lane);
    const heading = ({ west: 0, east: Math.PI, north: Math.PI / 2 })[item.lane];
    const enemy = { id: item.id, kind: 'enemy', side: 'enemy', type: item.type, weaponType: item.weaponType || spec.weaponType, carrier: !!item.carrier, ...spot, r: spec.r, hp: spec.maxHp, maxHp: spec.maxHp, speed: spec.speed, alive: true, angle: heading, bodyAngle: heading, cooldown: .8, stuckTime: 0 };
    if (!beginEntry(run, enemy, item, geometry, due)) { pending.push(item); continue; }
    enemy.entryLane=item.lane;
    enemy.enteredAt=run.world.waveTime;
    enemy.groupId=item.groupId;
    enemy.columnId=item.columnId;
    const follower=run.world.queue.find(q=>q.after===item.id);
    if (follower) follower.precededAt=enemy.enteredAt;
    if (item.type==='sapper') enemy.fields=item.fields;
    if (item.type === 'boss') {
      Object.assign(enemy,{cooldown:3.2,plates:bossPlates()});
    }
    run.world.enemies.push(enemy);
    emit('enemy-spawned', { waveTime:enemy.enteredAt, groupId:item.groupId, columnId:item.columnId, enemyId: enemy.id, enemyType: enemy.type, weaponType: enemy.weaponType, carrier: enemy.carrier, lane: item.lane, x: enemy.x, y: enemy.y });
    if (item.escort) {
      const {types,interval}=item.escort, index=item.escort.index+1;
      pending.push({...item,id:`${run.id}:${run.wave}:${item.groupId}:${index}`,type:types[index%types.length],
        at:run.world.waveTime+interval,escort:{...item.escort,index}});
    }
  }
  run.world.queue = pending;
}

function finish(run) {
  if (run.world.base.hp <= 0) return { outcome: 'lost' };
  if (run.world.bossDefeated) {
    run.world.enemies = []; run.world.queue = []; run.world.projectiles = [];
    return { outcome: 'won' };
  }
  if (!run.world.queue.length && !run.world.enemies.some(e => e.alive && e.hp > 0) && !run.world.projectiles.length) return { outcome: 'cleared' };
  return { outcome: null };
}

function playerFire(run, input, geometry, emit) {
  const player = run.world.player;
  if (player.alive && input.fire) fireWeapon(run, player, { x: player.x + Math.cos(player.angle), y: player.y + Math.sin(player.angle) }, geometry, emit);
}

function stepDeployment(run, dt, input, geometry, emit) {
  if (run.paused || !(dt > 0) || !Number.isFinite(dt) || run.phase === 'result') return { outcome: null };
  updateTimers(run, dt);
  updatePlayer(run, dt, input, geometry, emit, { preparation: run.phase === 'prep' });
  if (run.phase === 'deployment') playerFire(run, input, geometry, emit);
  stepProjectiles(run, dt, geometry, emit);
  return { outcome: null };
}

function stepBattle(run, dt, input, geometry, emit) {
  if (run.paused || !(dt > 0) || !Number.isFinite(dt) || run.phase === 'result') return { outcome: null };
  if (run.phase !== 'battle') return stepDeployment(run, dt, input, geometry, emit);
  if (run.world.base.hp <= 0 || run.world.bossDefeated) return finish(run);
  updateTimers(run, dt);
  run.world.waveTime = (run.world.waveTime || 0) + dt;
  updatePlayer(run, dt, input, geometry, emit);
  playerFire(run, input, geometry, emit);
  if (!run.world.bossDefeated) stepEmplacements(run, dt, geometry, emit);
  // New arrivals must move onto the board before they can be targeted.
  if (!run.world.bossDefeated) spawnDue(run, geometry, emit);
  assignRoles(run.world);
  for (const enemy of run.world.enemies.slice()) {
    if (!enemy.alive || enemy.hp <= 0 || run.world.bossDefeated) continue;
    const previous = { x: enemy.x, y: enemy.y };
    if (enemy.entry && enemy.bossPhase !== 'pause') driveIn(run, enemy, dt, geometry, emit);
    else if (enemy.type === 'boss') stepBoss(run, enemy, dt, geometry, emit);
    else if (enemy.type === 'sapper') stepSapper(run,enemy,dt,geometry,emit);
    else if (!enemy.sprint && !enemy.breach && callForSapper(run,enemy,dt,geometry,emit)) continue;
    else { stepEnemy(run, enemy, dt, geometry, emit); stepMines(run, enemy, previous, geometry, emit); }
  }
  stepProjectiles(run, dt, geometry, emit);
  resolveCalls(run,emit);
  run.world.enemies = run.world.enemies.filter(enemy => enemy.alive && enemy.hp > 0);
  releaseSupport(run.world,emit);
  return finish(run);
}

module.exports = { stepBattle, stepDeployment };
