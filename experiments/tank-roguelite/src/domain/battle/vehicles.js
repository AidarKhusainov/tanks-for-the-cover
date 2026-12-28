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

function playerDamage(run, damage) {
  return run.upgrades?.includes('plating') ? damage * .85 : damage;
}

function vehicleStats(run) {
  const spec = VEHICLES[run.vehicle];
  const player = run.world.player;
  const upgrades = new Set([...run.upgrades, ...player.upgrades]);
  const guided = [player.weaponId, player.secondaryWeaponId].some(id=>run.weapons[id]?.upgrades?.includes('guidance'));
  return {
    ...spec,
    speed: upgrades.has('drive') ? {road:spec.speed.road*1.12, rough:spec.speed.rough*1.12} : spec.speed,
    acceleration: spec.acceleration * (upgrades.has('acceleration') ? UPGRADE_EFFECTS.acceleration : 1),
    turretTurnRate: spec.turretTurnRate * (upgrades.has('turret') ? UPGRADE_EFFECTS.turret : 1) * (guided ? 1.5 : 1)
  };
}

function restorePlayer(run, geometry, emit, reason = 'timer') {
  const player = run.world.player, spot = geometry.returnPosition(run);
  if (!spot) return false;
  const spec = vehicleStats(run);
  Object.assign(player, spot, { hp: spec.maxHp, maxHp: spec.maxHp, alive: true, speed: 0, respawn: 0, cooldown: 0 });
  if (player.secondaryWeaponId) Object.assign(player, {secondaryCooldown:0, secondaryAngle:player.angle});
  if (run.vehicle==='hover') Object.assign(player,{vx:0,vy:0});
  emit('player-return', { x: player.x, y: player.y, reason });
  return true;
}

function steerHover(run, spec, dt, dx, dy, geometry) {
  const p = run.world.player, {x, y, vx, vy} = p;
  const changeX = dx*spec.speed.road-vx, changeY = dy*spec.speed.road-vy;
  const acceleration = dx || dy ? spec.acceleration : spec.braking;
  // The thrust changes a velocity vector, so a turn retains sideways motion.
  // Integrate up to the target velocity, then coast for the rest of this tick.
  const duration = Math.hypot(changeX, changeY)/acceleration;
  const fraction = duration>dt ? dt/duration : 1;
  p.vx += fraction*changeX;
  p.vy += fraction*changeY;
  const ramp = Math.min(dt,duration)/2;
  const moveX = vx*ramp + p.vx*(dt-ramp), moveY = vy*ramp + p.vy*(dt-ramp);
  if (moveX || moveY) geometry.move(run, p, moveX, moveY);
  // A glancing collision removes only the blocked component of momentum.
  if (Math.abs(p.x-x-moveX)>EPS) p.vx=0;
  if (Math.abs(p.y-y-moveY)>EPS) p.vy=0;
  p.speed = Math.hypot(p.vx,p.vy);
}

function autoRepair(run, dt) {
  const p = run.world.player;
  if (run.phase!=='battle' || p.hp>=p.maxHp || run.world.time-(p.lastAttackSource?.at??-Infinity)<3) {
    p.repairTime=0;
    return;
  }
  p.repairTime=(p.repairTime||0)+dt;
  const restored=Math.floor(p.repairTime+EPS);
  p.hp=Math.min(p.maxHp,p.hp+restored);
  p.repairTime-=restored;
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
  if (run.upgrades.includes('regen')) autoRepair(run,dt);
  let dx = Number.isFinite(input.x) ? input.x : 0, dy = Number.isFinite(input.y) ? input.y : 0;
  const length = Math.hypot(dx, dy);
  if (length > 1) { dx /= length; dy /= length; }
  if (length > EPS) player.bodyAngle = Math.atan2(dy, dx);
  if (run.vehicle==='hover') steerHover(run,spec,dt,dx,dy,geometry);
  else if (length > EPS) {
    player.speed = Math.min(spec.speed[geometry.surfaceAt(player.x, player.y)], player.speed + spec.acceleration * dt);
    const {x,y}=player;
    geometry.move(run, player, dx * player.speed * dt, dy * player.speed * dt);
    if (run.vehicle==='spider') player.trackDistance=(player.trackDistance||0)+Math.hypot(player.x-x,player.y-y);
  } else player.speed = 0;
  if (Number.isFinite(input.aimX) && Number.isFinite(input.aimY) && Math.hypot(input.aimX - player.x, input.aimY - player.y) > EPS) {
    const targetAngle = Math.atan2(input.aimY - player.y, input.aimX - player.x), delta = angleDifference(player.angle, targetAngle), turn = Math.min(Math.abs(delta), spec.turretTurnRate * dt);
    player.angle += Math.sign(delta) * turn;
  }
  if (preparation) {
    delete player.autoAngle;
    if (player.secondaryWeaponId) player.secondaryAngle=player.angle;
  }
}

function killPlayer(run, emit) {
  const player = run.world.player;
  player.alive = false; player.speed = 0; player.respawn = BATTLE.respawnSeconds;
  if (run.vehicle==='hover') player.vx=player.vy=0;
  if (player.secondaryWeaponId) player.secondaryCooldown=0;
  run.stats.deaths++;
  emit('player-death', { x: player.x, y: player.y, respawn: player.respawn });
}

module.exports = { playerDamage, vehicleStats, updatePlayer, restorePlayer, killPlayer, angleDifference, entryLine };
