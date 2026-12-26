'use strict';

const { applyDamage } = require('./weapons.js');

// Both the range rings and the swept collision test use the enemy centre.
function mineReach(mine, actor) {
  return mine.r + actor.r;
}

function segmentDistance(from, to, target) {
  const dx = to.x - from.x, dy = to.y - from.y, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((target.x - from.x) * dx + (target.y - from.y) * dy) / length)) : 0;
  return Math.hypot(from.x + dx * t - target.x, from.y + dy * t - target.y);
}

function isMineHidden(mine) {
  return !!mine.upgrades?.includes('mine-camo') && mine.charges*3>(mine.maxCharges??3);
}

function canStopBoss(mine, boss) {
  return mine.charges>0 && mine.stoppedBossId!==boss.id && !mine.occupants?.includes(boss.id);
}

// Return whether to interrupt the boss. Re-entering a spent trap still deals damage.
function stepMines(run, actor, previous, geometry, emit) {
  let interrupt = false;
  for (const mine of run.world.mines) {
    if (mine.charges <= 0 || !actor.alive) continue;
    mine.occupants = mine.occupants || [];
    const reach = mineReach(mine, actor) + 1e-8; // Include tangencies after coordinate subtraction.
    const inside = Math.hypot(actor.x - mine.x, actor.y - mine.y) <= reach;
    const crossing = segmentDistance(previous, actor, mine) <= reach;
    if (!mine.occupants.includes(actor.id) && crossing) {
      if (actor.type==='boss' && canStopBoss(mine,actor)) {
        mine.stoppedBossId=actor.id;
        interrupt=true;
      }
      mine.charges--;
      mine.occupants.push(actor.id);
      applyDamage(run, actor, mine.damage, { ownerId: 'player', mountId: mine.id, weaponId: null, weaponType: 'mine', side: 'player' }, geometry, emit);
      emit('mine-triggered', { mineId: mine.id, enemyId: actor.id, x: mine.x, y: mine.y, charges: mine.charges });
      run.world.effects.push({ kind: 'mine', x: mine.x, y: mine.y, ttl: .3 });
      if (actor.type!=='boss' || !actor.alive) interrupt=true;
    }
    if (!inside) mine.occupants = mine.occupants.filter(id => id !== actor.id);
  }
  run.world.mines = run.world.mines.filter(mine => mine.charges > 0);
  return interrupt;
}

module.exports = { stepMines, segmentDistance, mineReach, canStopBoss, isMineHidden };
