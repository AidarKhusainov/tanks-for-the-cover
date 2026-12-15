'use strict';

const { ENEMIES } = require('../../content/vehicles.js');
const { updatePlayer } = require('./vehicles.js');
const { fireWeapon, stepProjectiles } = require('./weapons.js');
const { stepEmplacements } = require('./emplacements.js');
const { stepEnemy } = require('./targets.js');
const { stepBoss } = require('./boss.js');
const { stepMines } = require('./defenses.js');

function updateTimers(run, dt) {
  run.world.time += dt;
  for (const actor of [run.world.player, run.world.base, ...run.world.enemies, ...run.world.emplacements]) actor.cooldown = Math.max(0, (actor.cooldown || 0) - dt);
  for (const effect of run.world.effects) effect.ttl -= dt;
  run.world.effects = run.world.effects.filter(effect => effect.ttl > 0);
}

function spawnDue(run, geometry, emit) {
  const pending = [];
  for (const item of run.world.queue) {
    if (item.at > run.world.waveTime + 1e-8) { pending.push(item); continue; }
    const spec = ENEMIES[item.type], spot = geometry.spawn(item.lane);
    const heading = spec.turretTurnRate ? ({ west: 0, east: Math.PI, north: Math.PI / 2 })[item.lane] : 0;
    const enemy = { id: item.id, kind: 'enemy', side: 'enemy', type: item.type, weaponType: item.weaponType || spec.weaponType, carrier: !!item.carrier, ...spot, r: spec.r, hp: spec.maxHp, maxHp: spec.maxHp, speed: spec.speed, alive: true, angle: heading, bodyAngle: heading, cooldown: .8, stuckTime: 0 };
    if (!geometry.positionFree(run, enemy, enemy.x, enemy.y)) {
      // If the player camps here or a large unit clips nearby cover, try
      // other free positions within this entrance before retrying next tick.
      const gate = geometry.arena?.gates?.[item.lane];
      if (!gate || run.world.waveTime-item.at < 1) { pending.push(item); continue; }
      const offsets = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,-1],[1,-1],[-1,1]];
      // A large hull does not fit on the outer row at the usual gate
      // offsets. Keep that row available when the inner rows are blocked.
      const {width,height}=geometry.arena;
      const fallback = offsets.map(([x,y])=>({
        x:Math.max(spec.r, Math.min(width-spec.r,spot.x+x*gate.w*.48)),
        y:Math.max(spec.r, Math.min(height-spec.r,spot.y+y*gate.h*.48))
      }))
        .find(p=>geometry.positionFree(run, enemy, p.x, p.y));
      if (!fallback) { pending.push(item); continue; }
      Object.assign(enemy, fallback);
    }
    if (item.type === 'boss') Object.assign(enemy, {entryLane:item.lane, cooldown:3.2});
    run.world.enemies.push(enemy);
    emit('enemy-spawned', { enemyId: enemy.id, enemyType: enemy.type, weaponType: enemy.weaponType, carrier: enemy.carrier, lane: item.lane, x: enemy.x, y: enemy.y });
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
  spawnDue(run, geometry, emit);
  playerFire(run, input, geometry, emit);
  if (!run.world.bossDefeated) stepEmplacements(run, dt, geometry, emit);
  for (const enemy of run.world.enemies.slice()) {
    if (!enemy.alive || enemy.hp <= 0 || run.world.bossDefeated) continue;
    const previous = { x: enemy.x, y: enemy.y };
    if (enemy.type === 'boss') stepBoss(run, enemy, dt, geometry, emit);
    else { stepEnemy(run, enemy, dt, geometry, emit); stepMines(run, enemy, previous, geometry, emit); }
  }
  stepProjectiles(run, dt, geometry, emit);
  run.world.enemies = run.world.enemies.filter(enemy => enemy.alive && enemy.hp > 0);
  return finish(run);
}

module.exports = { stepBattle, stepDeployment };
