'use strict';

const { VEHICLES, BATTLE } = require('../../content/vehicles.js');
const { UPGRADE_EFFECTS } = require('../../content/weapons.js');

const EPS = 1e-8;
function angleDifference(a, b) { return Math.atan2(Math.sin(b - a), Math.cos(b - a)); }

function entryLine(actor, lane, arena) {
  const gate = arena.gates[lane];
  const axis = lane === 'north' ? 'y' : 'x';
  const across = axis === 'y' ? 'x' : 'y';
  const sign = lane === 'east' ? -1 : 1;
  const edge = sign < 0 ? arena.width : 0;
  const lip = edge + sign * actor.r;
  const halfWidth = (across === 'x' ? gate.w : gate.h) / 2;
  return {axis,across,sign,edge,lip,halfWidth,gate};
}

function vehicleStats(run) {
  const spec = VEHICLES[run.vehicle];
  const upgrades = new Set([...run.upgrades, ...run.world.player.upgrades]);
  return { ...spec, acceleration: spec.acceleration * (upgrades.has('acceleration') ? UPGRADE_EFFECTS.acceleration : 1), turretTurnRate: spec.turretTurnRate * (upgrades.has('turret') ? UPGRADE_EFFECTS.turret : 1) };
}

function restorePlayer(run, geometry, emit, reason = 'timer') {
  const player = run.world.player, spot = geometry.returnPosition(run);
  if (!spot) return false;
  const spec = vehicleStats(run);
  Object.assign(player, spot, { hp: spec.maxHp, maxHp: spec.maxHp, alive: true, speed: 0, respawn: 0, cooldown: 0 });
  emit('player-return', { x: player.x, y: player.y, reason });
  return true;
}

function updatePlayer(run, dt, input, geometry, emit, { preparation = false } = {}) {
  const player = run.world.player, spec = vehicleStats(run);
  if (!player.alive) {
    player.respawn = preparation ? 0 : Math.max(0, player.respawn - dt);
    if (player.respawn <= EPS) restorePlayer(run, geometry, emit, preparation ? 'preparation' : 'timer');
    if (!player.alive) return;
  } else if (preparation) {
    player.hp = player.maxHp = spec.maxHp;
  }
  let dx = Number.isFinite(input.x) ? input.x : 0, dy = Number.isFinite(input.y) ? input.y : 0;
  const length = Math.hypot(dx, dy);
  if (length > 1) { dx /= length; dy /= length; }
  if (length > EPS) {
    player.speed = Math.min(spec.speed[geometry.surfaceAt(player.x, player.y)], player.speed + spec.acceleration * dt);
    player.bodyAngle = Math.atan2(dy, dx);
    geometry.move(run, player, dx * player.speed * dt, dy * player.speed * dt);
  } else player.speed = 0;
  if (Number.isFinite(input.aimX) && Number.isFinite(input.aimY) && Math.hypot(input.aimX - player.x, input.aimY - player.y) > EPS) {
    const targetAngle = Math.atan2(input.aimY - player.y, input.aimX - player.x), delta = angleDifference(player.angle, targetAngle), turn = Math.min(Math.abs(delta), spec.turretTurnRate * dt);
    player.angle += Math.sign(delta) * turn;
  }
}

function killPlayer(run, emit) {
  const player = run.world.player;
  player.alive = false; player.speed = 0; player.respawn = BATTLE.respawnSeconds;
  run.stats.deaths++;
  emit('player-death', { x: player.x, y: player.y, respawn: player.respawn });
}

module.exports = { vehicleStats, updatePlayer, restorePlayer, killPlayer, angleDifference, entryLine };
