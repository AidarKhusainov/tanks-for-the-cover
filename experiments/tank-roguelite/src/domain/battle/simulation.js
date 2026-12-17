'use strict';

const { ENEMIES, BATTLE, bossPlates } = require('../../content/vehicles.js');
const { updatePlayer } = require('./vehicles.js');
const { fireWeapon, stepProjectiles } = require('./weapons.js');
const { stepEmplacements } = require('./emplacements.js');
const { assignRoles } = require('./tactics.js');
const { stepEnemy } = require('./targets.js');
const { stepBoss, pauseBoss } = require('./boss.js');
const { stepMines } = require('./defenses.js');
const { callForSapper, resolveCalls, stepSapper, releaseSupport, reportedMines, clearPassage } = require('./sapper.js');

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
function entryLine(enemy,item,geometry) {
  const gate = geometry.arena.gates[item.lane];
  const axis = item.lane === 'north' ? 'y' : 'x';
  const across = axis === 'y' ? 'x' : 'y';
  const sign = item.lane === 'east' ? -1 : 1;
  const edge = sign < 0 ? geometry.arena.width : 0;
  const lip = edge + sign * enemy.r;
  const halfWidth = (across === 'x' ? gate.w : gate.h) / 2;
  return {axis,across,sign,edge,lip,halfWidth,gate};
}

function beginEntry(run, enemy, item, geometry, due) {
  if (!geometry.arena?.gates?.[item.lane]) return geometry.positionFree(run, enemy, enemy.x, enemy.y);
  const {axis,across,sign,edge,lip,halfWidth,gate}=entryLine(enemy,item,geometry);
  const closeOrder = !!item.after;
  const waiting = run.world.waveTime - due < (closeOrder ? .35 : 1);
  const slots = [item.passageSlot ?? gate[across]];
  if(!waiting)slots.push(...geometry.entrySlots(run,enemy,axis,lip,gate[across],halfWidth));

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

// Record the decision separately from entering the gate. A late clear
// shortens the break, but a blocked lane never overrides collision checks.
function releaseReserve(run,geometry,emit) {
  const w=run.world, item=w.queue.find(q=>q.trigger && q.readyAt==null);
  if(!item)return;
  const {kind,deadline,rest}=item.trigger;
  if(w.waveTime+1e-8>=deadline)item.readyAt=deadline;
  else if(kind==='clear'){
    if(w.queue.some(q=>q.groupId==='patrol') || w.enemies.some(e=>e.alive && e.hp>0) ||
       w.projectiles.some(p=>p.source.side==='enemy'))return;
    item.readyAt=Math.min(deadline,Math.max(item.at,w.waveTime+rest));
  } else {
    if(w.waveTime+1e-8<item.at)return;
    const fields=reportedMines(run,item);
    if(fields.length){
      const lead={...geometry.spawn(item.lane),id:item.id,type:item.type,r:ENEMIES[item.type].r};
      const {axis,across,lip,gate,halfWidth}=entryLine(lead,item,geometry);
      const slot=geometry.entrySlots(run,lead,axis,lip,gate[across],halfWidth).find(value=>{
        const start={...lead,[across]:value};
        return clearPassage(run,start,{...start,[axis]:lip},fields,geometry);
      });
      if(slot==null)return;
      // The followers use the same reported opening, with normal physical
      // fallback if another hull blocks it by the time they reach the gate.
      for(const q of w.queue)if(q.groupId===item.groupId)q.passageSlot=slot;
    }
    item.readyAt=w.waveTime;
  }
  emit('reserve-ready',{waveTime:w.waveTime,groupId:item.groupId,lane:item.lane,kind,readyAt:item.readyAt});
}

function entryDue(world, item, geometry) {
  if (!item.after) return item.at;
  // A blocked predecessor delays its followers too. Death is different from
  // a missed slot: wait briefly for another living guard, then risk the gap.
  if (item.precededAt == null) return Infinity;
  if (item.trigger && (item.readyAt==null || world.waveTime<=item.precededAt)) return Infinity;
  const due = Math.max(item.readyAt ?? item.at, item.precededAt + item.gap);
  if (item.id !== item.columnId) return due;
  const gate = geometry.spawn(item.lane);
  const covered = world.enemies.some(e => e.columnId === item.id && e.alive && e.hp > 0 &&
    (e.entry || Math.hypot(e.x-gate.x,e.y-gate.y) <= 4));
  return covered ? due : due + .85;
}

function spawnDue(run, geometry, emit) {
  releaseReserve(run,geometry,emit);
  // A delayed sixth vehicle must have begun entry on a previous tick,
  // even when it comes from the opposite gate.
  const vanguardPending=run.wave===8 && run.world.queue.some(q=>q.type!=='boss' && q.type!=='sapper' && !q.escort);
  const pending = [];
  for (const item of run.world.queue) {
    if (item.type==='sapper' && !run.world.mines.some(m=>item.fields.includes(m.id))) continue;
    if (item.type==='boss' && vanguardPending) {
      pending.push(item);
      continue;
    }
    if (item.escort) {
      const boss=run.world.enemies.find(e=>e.type==='boss' && e.alive);
      if (!boss) { pending.push(item); continue; }
      // Count from real entry, not scheduled entry, even if the boss gate was blocked.
      if (item.escort.index===0) item.at=boss.enteredAt+(item.escort.firstDelay??item.escort.interval);
      const helpers=run.world.enemies.filter(e=>e.alive && e.hp>0 && e.type!=='boss' && e.type!=='sapper');
      if(helpers.length>=item.escort.limit){pending.push(item);continue;}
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
    enemy.duty=item.duty;
    enemy.columnId=item.columnId;
    const follower=run.world.queue.find(q=>q.after===item.id);
    if (follower) follower.precededAt=enemy.enteredAt;
    if (item.type==='sapper') enemy.fields=item.fields;
    if (item.type === 'boss') {
      Object.assign(enemy,{cooldown:3.2,plates:bossPlates()});
    }
    run.world.enemies.push(enemy);
    emit('enemy-spawned', { waveTime:enemy.enteredAt, dueAt:due, duty:item.duty, groupId:item.groupId, columnId:item.columnId, enemyId: enemy.id, enemyType: enemy.type, weaponType: enemy.weaponType, carrier: enemy.carrier, lane: item.lane, x: enemy.x, y: enemy.y });
    if (item.escort) {
      const {types,interval,lanes=[item.lane]}=item.escort, index=item.escort.index+1;
      pending.push({...item,id:`${run.id}:${run.wave}:${item.groupId}:${index}`,type:types[index%types.length],
        duty:types[index%types.length]==='light'?'flank':'advance',lane:lanes[index%lanes.length],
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
  // Start the break at the end of the exact tick of the last hit.
  if (!run.world.bossDefeated && run.world.base.hp>0) releaseReserve(run,geometry,emit);
  return finish(run);
}

module.exports = { stepBattle, stepDeployment };
