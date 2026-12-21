'use strict';

const { recognised } = require('./tactics.js');
const { angleDifference } = require('./vehicles.js');
const { driveWithBarricades } = require('./barricade-movement.js');

const EPS = 1e-8;
const clamp = (value, limit) => Math.max(-limit, Math.min(value, limit));

// The same steering step is used by the forecast and by the actual tank.
// A reversal first brakes to a full stop. Never slide sideways through a gap.
function steer(run, actor, heading, speed, dt, geometry, limit = Infinity) {
  const turn = clamp(angleDifference(actor.bodyAngle, heading), dt * 8);
  const old = actor.driveSpeed || 0;
  const request = old * speed < 0 ? 0 : speed;
  actor.driveSpeed = old + clamp(request - old, dt * 16);
  const budget = (old + actor.driveSpeed) / 2 * dt;
  const travel = clamp(budget, limit);
  const mid = actor.bodyAngle + turn / 2;
  actor.bodyAngle += turn;
  const next = { x: actor.x + travel * Math.cos(mid), y: actor.y + travel * Math.sin(mid) };
  return driveWithBarricades(run,actor,next,Math.abs(budget),dt,point=>{
    if (!geometry.segmentFree(run, actor, actor, point)) {
      actor.driveSpeed = 0;
      return false;
    }
    Object.assign(actor, point);
    return true;
  });
}

function intersects(actor, shot, from, to) {
  const x = actor.x - shot.x, y = actor.y - shot.y;
  const along = Math.min(to, Math.max(from, x * shot.dx + y * shot.dy));
  return Math.hypot(x - along * shot.dx, y - along * shot.dy) <= actor.r + EPS;
}

// The battle step moves a tank first, then sweeps the projectile. Clip the
// flight at the first other collider before testing each candidate trajectory.
function forecast(run, geometry, actor, shot, flight, dt, next, speed, dodge) {
  const copy = { id: actor.id, type: actor.type, x: actor.x, y: actor.y, r: actor.r, bodyAngle: actor.bodyAngle, driveSpeed: actor.driveSpeed };
  // Only the current step may be a tiny remainder of a browser frame.
  // Subsequent predictions use the simulation's normal 60 Hz step.
  for (let from = 0; from < flight;) {
    const step = from === 0 ? dt : 1 / 60;
    const to = Math.min(flight, from + step * shot.speed);
    if (dodge) {
      if (!steer(run, copy, dodge.heading, dodge.speed, step, geometry)) return 'blocked';
    } else if (next) {
      const dx = next.x - copy.x, dy = next.y - copy.y;
      const ratio = Math.min(1, step * speed / Math.max(EPS, Math.hypot(dx, dy)));
      const end = { x:copy.x+dx*ratio, y:copy.y+dy*ratio };
      driveWithBarricades(run,copy,end,step*speed,step,point=>geometry.move(run,copy,point.x-copy.x,point.y-copy.y));
    }
    if (intersects(copy, shot, from, to)) return 'hit';
    from = to;
  }
  return 'safe';
}

function chooseDodge(run, actor, next, speed, dt, geometry) {
  if (speed <= 0 || !['light', 'medium'].includes(actor.type)) return null;
  const agile = actor.type === 'light';
  // Finish the return turn before another dodge. Otherwise successive
  // long shots can reverse the tank repeatedly without letting it advance.
  if (actor.returning || !recognised(run.world,actor,run.world.player.id)) return null;
  const dodgeSpeed = agile ? 3 : speed;
  for (const shot of run.world.projectiles) {
    if (shot.source.mountId !== run.world.player.id || !(shot.speed > 0) || !(shot.remaining > 0)) continue;
    if(!geometry.visible(run,actor,shot,{excludeIds:shot.excludeIds}))continue;
    const fresh = shot.source.origin && Math.hypot(shot.x - shot.source.origin.x, shot.y - shot.source.origin.y) < EPS;
    if (fresh && !agile) continue;
    const x = actor.x - shot.x, y = actor.y - shot.y;
    const offset = y * shot.dx - x * shot.dy, along = x * shot.dx + y * shot.dy;
    const reach = actor.r + dodgeSpeed * shot.remaining / shot.speed;
    if (Math.abs(offset) > reach || along < -actor.r || along > shot.remaining + reach) continue;
    const end = { x: shot.x + shot.remaining * shot.dx, y: shot.y + shot.remaining * shot.dy };
    const stop = geometry.raycast(run, shot, end, { excludeIds: [...shot.excludeIds, actor.id] });
    const flight = shot.remaining * (stop?.t ?? 1);
    if (forecast(run, geometry, actor, shot, flight, dt, next, speed) !== 'hit') continue;

    const side = Math.sign(offset) || 1;
    for (const sign of [side, -side]) {
      const heading = Math.atan2(sign * shot.dx, -sign * shot.dy);
      const reverse = Math.abs(angleDifference(actor.bodyAngle, heading)) > Math.PI / 2;
      for (const gear of reverse ? [-1, 1] : [1, -1]) {
        if (fresh && gear < 0) continue;
        const dodge = { id: shot.id, heading: heading + (gear < 0 ? Math.PI : 0), speed: gear * dodgeSpeed };
        if (forecast(run, geometry, actor, shot, flight, dt, next, speed, dodge) === 'safe') return dodge;
      }
    }
  }
  return null;
}

function continueDodge(run, actor, dt, geometry) {
  const { dodge } = actor;
  if (!dodge) return false;
  if (!run.world.projectiles.some(shot => shot.id === dodge.id)) {
    actor.dodge = null;
    return false;
  }
  steer(run, actor, dodge.heading, dodge.speed, dt, geometry);
  return true;
}

function evade(run, actor, next, speed, dt, geometry) {
  const dodge = chooseDodge(run, actor, next, speed, dt, geometry);
  if (dodge) {
    actor.dodge = dodge;
    actor.returning = true;
    actor.routeCache = null;
    actor.flank = null;
    actor.intent = 'dodge';
    steer(run, actor, dodge.heading, dodge.speed, dt, geometry);
    return true;
  }
  if (!actor.returning) return false;
  const dx = next ? next.x - actor.x : 0, dy = next ? next.y - actor.y : 0;
  const heading = next ? Math.atan2(dy, dx) : actor.bodyAngle;
  const gap = Math.abs(angleDifference(actor.bodyAngle, heading));
  const targetSpeed = next && gap < .5 ? speed : 0;
  const free = steer(run, actor, heading, targetSpeed, dt, geometry, next ? Math.hypot(dx, dy) : Infinity);
  if (!free || (gap < .1 && Math.abs(actor.driveSpeed - targetSpeed) < EPS)) actor.returning = false;
  return true;
}

module.exports = { continueDodge, evade };
