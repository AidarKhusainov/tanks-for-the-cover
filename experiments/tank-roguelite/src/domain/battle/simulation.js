'use strict';

const { ENEMIES, BATTLE, bossPlates } = require('../../content/vehicles.js');
const { updatePlayer, entryLine } = require('./vehicles.js');
const { fireWeapon, stepProjectiles, applyDamage, weaponStats, canReachTarget } = require('./weapons.js');
const { stepStatuses } = require('./status.js');
const { stepEmplacements } = require('./emplacements.js');
const { assignRoles } = require('./tactics.js');
const { stepEnemy } = require('./targets.js');
const { stepBoss, pauseBoss, stepBossMines } = require('./boss.js');
const { stepMines } = require('./defenses.js');
const { driveWithBarricades, recordBarricadeSlowdown } = require('./barricade-movement.js');
const { callForSapper, resolveCalls, stepSapper, releaseSupport } = require('./sapper.js');

function coolWeapon(run, actor, dt, secondary = false) {
  const key = secondary ? 'secondaryCooldown' : 'cooldown';
  actor[key] = Math.max(0, (actor[key] || 0) - dt);
  const gun = run.weapons[secondary ? actor.secondaryWeaponId : actor.weaponId];
  if (actor[key] <= 1e-8 && gun?.charges === 0) gun.charges = weaponStats(run, actor, secondary).capacity;
}

function updateTimers(run, dt, geometry, emit) {
  run.world.time += dt;
  for (const actor of [run.world.player, run.world.base, ...run.world.enemies, ...run.world.emplacements]) {
    coolWeapon(run, actor, dt);
  }
  if (run.world.player.secondaryWeaponId) coolWeapon(run, run.world.player, dt, true);
  for (const enemy of run.world.enemies) {
    if (!enemy.recentHits) continue;
    for (const [id, hit] of Object.entries(enemy.recentHits)) {
      if (run.world.time - hit.at > 2) delete enemy.recentHits[id];
    }
  }
  for (const effect of run.world.effects) effect.ttl -= dt;
  run.world.effects = run.world.effects.filter(effect => effect.ttl > 0);
  stepStatuses(run, dt, geometry, (target, damage, source) => applyDamage(run, target, damage, source, geometry, emit));
}

function beginEntry(run, enemy, item, geometry, due) {
  if (!geometry.arena?.gates?.[item.lane]) return geometry.positionFree(run, enemy, enemy.x, enemy.y);
  const {axis,across,sign,edge,lip,halfWidth,gate}=entryLine(enemy,item.lane,geometry.arena);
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
  const budget = BATTLE.entrySpeed * dt;
  const travel = Math.min(budget, (end - enemy[axis]) * sign);
  const intended = { ...from, [axis]: enemy[axis] + sign * travel };
  let expected = travel;
  driveWithBarricades(run,enemy,intended,budget,dt,point=>{
    const next=point[axis];
    expected=(next-from[axis])*sign;
    // Until the rear clears the map edge the reserved footprint is sufficient.
    if ((next - lip) * sign <= 0) enemy[axis] = next;
    else {
      if ((enemy[axis] - lip) * sign < 0) enemy[axis] = lip;
      const delta = next - enemy[axis];
      geometry.move(run, enemy, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0);
    }
  });
  const moved = (enemy[axis] - from[axis]) * sign;
  enemy.driveSpeed = moved / dt;
  enemy.trackDistance = (enemy.trackDistance || 0) + moved;
  const blocked=moved < expected - 1e-8;
  if (Math.abs(enemy[axis] - end) < 1e-8 || blocked) {
    delete enemy.entry;
    // Reuse ordinary steering to brake and turn onto the first route.
    // The final fraction of a time step does not change the arrival speed.
    if (enemy.type !== 'boss') {
      enemy.driveSpeed = blocked ? 0 : BATTLE.entrySpeed;
      enemy.returning = true;
    }
  }
  if (enemy.type!=='sapper' && stepMines(run, enemy, from, geometry, emit) && enemy.type === 'boss' && enemy.alive) {
    // A mine by the outer edge can even catch a partially visible boss.
    // Resume the remaining approach after the stun, before normal navigation.
    pauseBoss(enemy, 'mine', emit);
  }
}

// The first entry of each batch is the only one that can request a refill.
// While waiting for a slot, keep the same telegraph and queue order.
function announceRefill(w,emit) {
  if(!w.duration||w.refill||w.waveTime+1e-8>=w.duration)return;
  const item=w.queue.find(q=>q.type!=='sapper');
  if(!item?.refill||item.precededAt==null)return;
  if(w.waveTime+1e-8<item.precededAt+6 && w.enemies.filter(e=>e.type!=='sapper'&&e.alive).length>=3)return;
  item.readyAt=w.waveTime+2;
  if(item.readyAt+1e-8>=w.duration)return;
  const lanes=[...new Set(w.queue.filter(e=>e.pack===item.pack).map(e=>e.lane))];
  const arrivals=Object.fromEntries(lanes.map(lane=>{
    const first=w.queue.find(q=>q.pack===item.pack&&q.lane===lane);
    return [lane,item.readyAt+(first.at-item.at)];
  }));
  w.refill={lanes,arrivals,readyAt:item.readyAt,pack:item.pack};
  emit('reserve-ready',{waveTime:w.waveTime,groupId:item.groupId,lane:item.lane,lanes,readyAt:item.readyAt});
}

function entryDue(world, item, geometry) {
  if (!item.after) return item.at;
  // A blocked predecessor delays its followers too. Death is different from
  // a missed slot: wait briefly for another living guard, then risk the gap.
  if (item.precededAt == null) return Infinity;
  if (item.refill && item.readyAt==null) return Infinity;
  const due = Math.max(item.readyAt ?? item.at, item.precededAt + item.gap);
  if (item.id !== item.columnId) return due;
  const gate = geometry.spawn(item.lane);
  const covered = world.enemies.some(e => e.columnId === item.id && e.alive && e.hp > 0 &&
    (e.entry || Math.hypot(e.x-gate.x,e.y-gate.y) <= 4));
  return covered ? due : due + .85;
}

function spawnDue(run, geometry, emit) {
  const w=run.world;
  if(w.duration && w.waveTime+1e-8>=w.duration)return;
  announceRefill(w,emit);
  // A delayed sixth vehicle must have begun entry on a previous tick,
  // even when it comes from the opposite gate.
  const vanguardPending=run.world.queue.some(q=>q.type!=='boss' && q.type!=='sapper' && !q.escort);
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
    if(w.duration && item.type!=='sapper' && (item.after && item.precededAt==null ||
        w.enemies.filter(e=>e.type!=='sapper'&&e.alive).length>=6)){
      pending.push(item);continue;
    }
    const due = entryDue(run.world, item, geometry);
    if (due > run.world.waveTime + 1e-8) { pending.push(item); continue; }
    const spec = ENEMIES[item.type], spot = geometry.spawn(item.lane);
    const heading = ({ west: 0, east: Math.PI, north: Math.PI / 2 })[item.lane];
    const enemy = { id: item.id, kind: 'enemy', side: 'enemy', type: item.type, weaponType: item.weaponType || spec.weaponType, carrier: !!item.carrier, ...spot, r: spec.r, hp: spec.maxHp, maxHp: spec.maxHp, speed: spec.speed, alive: true, angle: heading, bodyAngle: heading, cooldown: .8, stuckTime: 0 };
    if (!beginEntry(run, enemy, item, geometry, due)) { pending.push(item); continue; }
    if(item.miniHp)Object.assign(enemy,{miniBoss:true,hp:item.miniHp,maxHp:item.miniHp});
    if(w.refill&&item.pack===w.refill.pack){
      const pending=w.refill.lanes.filter(lane=>lane!==item.lane);
      if(!pending.length)w.refill=null;
      else{
        w.refill.lanes=pending;
        // The following gate uses the actual departure, including any delay.
        for(const lane of pending){
          const first=w.queue.find(q=>q.pack===item.pack&&q.lane===lane);
          w.refill.arrivals[lane]=w.waveTime+(first.at-item.at);
        }
      }
    }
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
    emit('enemy-spawned', { waveTime:enemy.enteredAt, dueAt:due, duty:item.duty, groupId:item.groupId, columnId:item.columnId, enemyId: enemy.id, enemyType: enemy.type, miniHp:item.miniHp, weaponType: enemy.weaponType, carrier: enemy.carrier, lane: item.lane, x: enemy.x, y: enemy.y });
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
  if(run.world.duration){
    if(run.world.waveTime+1e-8<run.world.duration)return {outcome:null};
    Object.assign(run.world,{enemies:[],queue:[],projectiles:[],refill:null,sapperCalls:[]});
    return {outcome:'cleared'};
  }
  if (!run.world.queue.length && !run.world.enemies.some(e => e.alive && e.hp > 0) && !run.world.projectiles.length) return { outcome: 'cleared' };
  return { outcome: null };
}

function playerFire(run, input, geometry, emit) {
  const player = run.world.player;
  if (!player.alive) return;
  delete player.autoAngle;
  const aim = { x: player.x + Math.cos(player.angle), y: player.y + Math.sin(player.angle) };
  function fireBarrel(id, secondary) {
    let target = input.fire ? aim : null;
    if (!target && run.weapons[id]?.type === 'mg') {
      const spec = weaponStats(run, player, secondary);
      let closest = Infinity;
      for (const enemy of run.world.enemies) {
        if (!enemy.alive || enemy.hp <= 0 || enemy.kind !== 'enemy') continue;
        const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
        if (d <= closest && d <= spec.range + enemy.r && canReachTarget(run, player, enemy, geometry, spec)) {
          closest = d;
          target = enemy;
        }
      }
    }
    const angle = target ? Math.atan2(target.y - player.y, target.x - player.x) : player.angle;
    if (secondary) player.secondaryAngle = angle;
    else if (target && target !== aim) player.autoAngle = angle;
    if (target) fireWeapon(run, player, target, geometry, emit, secondary);
  }
  fireBarrel(player.weaponId, false);
  if (player.secondaryWeaponId && !run.world.bossDefeated) fireBarrel(player.secondaryWeaponId, true);
}

function stepDeployment(run, dt, input, geometry, emit) {
  if (run.paused || !(dt > 0) || !Number.isFinite(dt) || run.phase === 'result') return { outcome: null };
  updateTimers(run, dt, geometry, emit);
  updatePlayer(run, dt, input, geometry, emit, { preparation: run.phase === 'prep' });
  if (run.phase === 'deployment') playerFire(run, input, geometry, emit);
  stepProjectiles(run, dt, geometry, emit);
  return { outcome: null };
}

function stepBattle(run, dt, input, geometry, emit) {
  if (run.paused || !(dt > 0) || !Number.isFinite(dt) || run.phase === 'result') return { outcome: null };
  if (run.phase !== 'battle') return stepDeployment(run, dt, input, geometry, emit);
  if (run.world.base.hp <= 0 || run.world.bossDefeated) return finish(run);
  updateTimers(run, dt, geometry, emit);
  run.world.waveTime = (run.world.waveTime || 0) + dt;
  if (run.world.bossDefeated) return finish(run);
  const previousPlayer=run.world.player.alive?{x:run.world.player.x,y:run.world.player.y}:null;
  updatePlayer(run, dt, input, geometry, emit);
  stepBossMines(run,previousPlayer,dt,geometry,emit);
  // Let the last shells land without a held trigger adding new ones forever.
  if (run.world.queue.length || run.world.enemies.some(enemy => enemy.alive && enemy.hp > 0)) {
    playerFire(run, input, geometry, emit);
  }
  if (!run.world.bossDefeated) stepEmplacements(run, dt, geometry, emit);
  // New arrivals must move onto the board before they can be targeted.
  if (!run.world.bossDefeated) spawnDue(run, geometry, emit);
  assignRoles(run.world);
  for (const enemy of run.world.enemies.slice()) {
    if (!enemy.alive || enemy.hp <= 0 || run.world.bossDefeated || enemy.stun > 1e-8) continue;
    const previous = { x: enemy.x, y: enemy.y };
    if (enemy.entry && enemy.bossPhase !== 'pause') driveIn(run, enemy, dt, geometry, emit);
    else if (enemy.type === 'boss') stepBoss(run, enemy, dt, geometry, emit);
    else if (enemy.type === 'sapper') stepSapper(run,enemy,dt,geometry,emit);
    else if (enemy.sprint || enemy.breach || !callForSapper(run,enemy,dt,geometry,emit)) {
      stepEnemy(run, enemy, dt, geometry, emit);
      stepMines(run, enemy, previous, geometry, emit);
    }
    recordBarricadeSlowdown(run,enemy,dt);
  }
  stepProjectiles(run, dt, geometry, emit);
  resolveCalls(run,emit);
  run.world.enemies = run.world.enemies.filter(enemy => enemy.alive && enemy.hp > 0);
  releaseSupport(run.world,emit);
  if(run.world.base.hp>0)announceRefill(run.world,emit);
  return finish(run);
}

module.exports = { stepBattle, stepDeployment };
