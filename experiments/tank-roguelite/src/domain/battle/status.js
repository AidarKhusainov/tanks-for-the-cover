'use strict';

const { angleDifference } = require('./vehicles.js');
const EPS = 1e-8;

function ignite(target, ticks, source) {
  // Repeated pulses extend one burn. Holding fire must never delay the next tick.
  if (target.burn?.ticks > ticks) return;
  target.burn = { ticks, delay: target.burn?.delay ?? 1, source: { ...source, burn: true } };
}

function impactStatus(target, spec, source) {
  if (target.kind !== 'enemy' || !target.alive) return;
  if (spec.burnTicks) ignite(target, spec.burnTicks, source);
  if (!spec.capacity || target.stun > EPS) return;
  // A battery needs three hits of its own. Hits during stun cannot queue another.
  const hits = target.teslaHits ??= {};
  hits[source.weaponId] = (hits[source.weaponId] || 0) + 1;
  if (hits[source.weaponId] === 3) {
    target.stun = 2;
    delete target.teslaHits;
  }
}

function onFirePatch(patch, target) {
  const dx = target.x - patch.x, dy = target.y - patch.y;
  const relative = angleDifference(patch.angle, Math.atan2(dy, dx));
  if (Math.abs(relative) > patch.coneAngle / 2) return false;
  // The flame front was clipped when the shot landed. A moving blocker
  // cannot drag the burning ground behind it or reveal fire through cover.
  const ray = (relative / patch.coneAngle + .5) * (patch.lengths.length - 1);
  return Math.hypot(dx, dy) <= Math.min(patch.lengths[Math.floor(ray)], patch.lengths[Math.ceil(ray)]);
}

function stepStatuses(run, dt, geometry, hurt) {
  const world = run.world;
  if (run.phase === 'battle') {
    for (const actor of [world.base, world.player]) {
      if (actor.shieldCooldown) actor.shieldCooldown = Math.max(0, actor.shieldCooldown - dt);
    }
  }
  for (const target of world.enemies) {
    if (!target.alive || target.kind !== 'enemy') continue;
    if (target.stun) target.stun = Math.max(0, target.stun - dt);
    const burn = target.burn;
    if (burn) {
      burn.delay -= dt;
      while (burn.delay <= EPS && target.alive && !world.bossDefeated) {
        hurt(target, target.maxHp * (target.type === 'boss' || target.miniBoss ? .05 : .1), burn.source);
        burn.delay += 1;
        if (--burn.ticks === 0) { delete target.burn; break; }
      }
    }
    if (!target.alive || world.bossDefeated || !world.napalm?.length) continue;
    if (geometry.onBoard && !geometry.onBoard(target.x, target.y)) continue;
    for (const patch of world.napalm) {
      if (patch.touched.includes(target.id) || !onFirePatch(patch, target)) continue;
      patch.touched.push(target.id);
      ignite(target, 1, patch.source);
    }
  }
  if (world.napalm) world.napalm = world.napalm.filter(patch => (patch.ttl -= dt) > EPS);
}

module.exports = { impactStatus, stepStatuses };
