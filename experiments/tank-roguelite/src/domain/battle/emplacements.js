'use strict';

const { BATTLE } = require('../../content/vehicles.js');
const { UPGRADE_EFFECTS } = require('../../content/weapons.js');
const { weaponStats, fireWeapon, instantHits } = require('./weapons.js');

function risksCarrier(run, mount, target, spec, geometry) {
  if (target.carrier) return true;
  if (spec.id === 'cannon') return false; // The direct line is already clear at launch.
  const angle = Math.atan2(target.y - mount.y, target.x - mount.x);
  return instantHits(run, mount, angle, spec, geometry).some(hit => hit.target.carrier);
}

function stepEmplacements(run, dt, geometry, emit) {
  for (const mount of [run.world.base, ...run.world.emplacements]) {
    if (mount.hp <= 0 || !mount.weaponId) continue;
    const spec = weaponStats(run, mount);
    if (!spec) continue;
    const targets = run.world.enemies.filter(e => e.alive && e.hp > 0
      && Math.hypot(mount.x - e.x, mount.y - e.y) <= spec.range && geometry.visible(run, mount, e)
      && !(mount.skipCarriers && risksCarrier(run, mount, e, spec, geometry)));
    const target = targets.find(e => e.id === mount.targetId) || targets.sort((a, b) => Math.hypot(mount.x - a.x, mount.y - a.y) - Math.hypot(mount.x - b.x, mount.y - b.y) || a.id.localeCompare(b.id))[0];
    if (!target) { mount.targetId = null; mount.retargetTime = 0; continue; }
    if (mount.targetId !== target.id) {
      mount.targetId = target.id;
      mount.retargetTime = BATTLE.retargetSeconds * ((run.upgrades.includes('retarget') || mount.upgrades?.includes('retarget')) ? UPGRADE_EFFECTS.retarget : 1);
    }
    mount.retargetTime = Math.max(0, mount.retargetTime - dt);
    mount.angle = Math.atan2(target.y - mount.y, target.x - mount.x);
    if (mount.retargetTime === 0) fireWeapon(run, mount, target, geometry, emit);
    if (run.world.bossDefeated) break;
  }
}

module.exports = { stepEmplacements };
