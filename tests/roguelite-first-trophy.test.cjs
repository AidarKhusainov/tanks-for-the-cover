'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runDiagnostic}=require('../tools/roguelite-scenes.cjs');
test('real final gate hit grants one trophy without a chassis and diagnostics never unlock it',()=>{
  const result=runDiagnostic('carrier-gate');
  assert.equal(result.trophyCount,1);assert.equal(result.wreckCount,0);
  assert.equal(result.carrierDeaths,1);assert.equal(result.inGate,true);
  assert.deepEqual(result.unlockedWeapons,['cannon']);assert.equal(result.mode,'diagnostic');
});
test('shooting through a dead carrier chassis never destroys or duplicates its gun',()=>{
  const result=runDiagnostic('destroyed-chassis');
  assert.equal(result.trophyCount,1);assert.equal(result.wreckCount,0);
  assert.ok(result.wreckHits>=3);assert.equal(result.carrierDeaths,1);
});
test('a point built through the workshop hits a live enemy using the same trophy instance',()=>{
  const result=runDiagnostic('first-point');
  assert.equal(result.built,true);assert.ok(result.pointHits>0);
  assert.equal(result.hitWeaponId,result.installedWeaponId);assert.equal(result.mode,'diagnostic');
});
