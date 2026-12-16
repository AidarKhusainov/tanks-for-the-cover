'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const {compareChassisLoss,comparePointLoss}=require('../tools/roguelite-calibration-tactics.cjs');
test('controlled chassis-loss calibration uses actual deaths and preserves the same trophy on both sides',()=>{
  const comparison=compareChassisLoss('fork');
  assert.equal(comparison.mode,'diagnostic');assert.equal(comparison.variants.length,2);
  const retained=comparison.variants.find(v=>v.name==='retained'),lost=comparison.variants.find(v=>v.name==='gate-loss');
  const {x,y}=ARENAS.fork.gates.west;
  assert.deepEqual([lost.death.x,lost.death.y],[x,y]);
  assert.equal(retained.metrics.trophyCount,1);assert.equal(lost.metrics.trophyCount,1);
  assert.equal(retained.metrics.wreckCount,1);assert.equal(lost.metrics.wreckCount,0);
  assert.equal(lost.metrics.carrierDeaths,1);assert.equal(lost.fieldAvailable,false);assert.equal(lost.baseAvailable,true);
});

test('the point-loss comparison actually destroys only the weakened turret before the player intervenes', () => {
  for (const arena of ['fork', 'courtyard']) {
    const {variants, playerFireDelay} = comparePointLoss(arena);
    const intact = variants.find(v => v.name === 'intact');
    const lost = variants.find(v => v.name === 'point-loss');
    assert.ok(intact.positionsValid && lost.positionsValid, arena);
    assert.equal(intact.originalPointRemaining, true);
    assert.equal(lost.originalPointRemaining, false);
    assert.ok(lost.lossAt > 0 && lost.lossAt < playerFireDelay);
    assert.equal(lost.weaponLocation.kind, 'reserve');
    assert.ok(lost.sameWeaponId);
  }
});

test('a turret can give the carrier room on either map using the player’s workshop command', () => {
  const {runTacticsCalibration}=require('../tools/roguelite-calibration-tactics.cjs');
  const report=runTacticsCalibration({only:'second-carrier'});
  assert.deepEqual(report.failures,[]);
  assert.equal(report.comparisons.length,2);
  for (const scene of report.comparisons) {
    const active=scene.variants.find(v=>v.name==='competing-point');
    const held=scene.variants.find(v=>v.name==='point-fire-held');
    assert.equal(active.pointKilledBeforePlan,true);
    assert.ok(held.commands.some(c=>c.ok && c.command.type==='skip-carriers' && c.command.enabled));
    assert.equal(held.initialPoint.cooldown,active.initialPoint.cooldown);
    assert.equal(held.pointShots,0);
    assert.ok(held.death.x>=scene.plannedPosition.x);
  }
});
