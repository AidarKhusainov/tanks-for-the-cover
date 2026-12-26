'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {planMatrix,runCampaign,runDiagnostic}=require('../tools/roguelite-scenes.cjs');
test('all four arenas and all four branch combinations have deterministic queues and unique enemy IDs',()=>{
  const matrix=planMatrix();assert.equal(matrix.length,16);
  for(const id of new Set(matrix.map(e=>e.arenaId))){
    const rows=matrix.filter(e=>e.arenaId===id);
    assert.equal(new Set(rows.map(e=>JSON.stringify(e.branches))).size,4);
    assert.deepEqual(rows.map(e=>e.seed),[1,2,9,30]);
  }
  for(const entry of matrix) {assert.equal(entry.waves.length,15);assert.equal(entry.reproduced,true);assert.equal(entry.uniqueIds,true);assert.equal(entry.bossCount,1);}
});
test('ordinary starter-cannon policy reaches preparation before wave four with a secured trophy',()=>{
  const result=runCampaign({arenaId:'fork',stopBeforeWave:4,maxBattleTime:200});
  assert.equal(result.mode,'run');assert.equal(result.startingWeapon,'cannon');
  assert.ok(result.wave>=4,JSON.stringify(result));assert.ok(result.trophyCount>=1);
  assert.equal(result.forcedChanges,0);assert.ok(result.clearedWaves.includes(3));
});
test('a supplied open profile starts wheels and flame through the real hangar until the first trophy',()=>{
  const profile={version:2,vehicles:['tracks','wheels'],weapons:['cannon','flame','tesla'],records:{},mastery:[]};
  const original=JSON.stringify(profile);
  const result=runCampaign({arenaId:'courtyard',vehicle:'wheels',weaponType:'flame',profile,stopBeforeWave:3,maxBattleTime:120});
  assert.equal(result.startingVehicle,'wheels');assert.equal(result.startingWeapon,'flame');
  assert.equal(result.profileKind,'supplied');assert.equal(result.outcome,'checkpoint',JSON.stringify(result));
  assert.ok(result.trophyCount>=1);assert.equal(result.forcedChanges,0);assert.equal(JSON.stringify(profile),original);
});
test('difficult preparation can show overflow and restore its exact paid state through undo',()=>{
  const scene=runDiagnostic('difficult-preparation');
  assert.equal(scene.mode,'diagnostic');assert.equal(scene.checks.overflowAfterDismantle,true);
  assert.equal(scene.checks.undoRestored,true);assert.equal(scene.profileUnchanged,true);
  assert.ok(scene.commands.some(c=>c.type==='undo'));
});
test('wave nine presents two reproducible carrier lanes from seeds without a manual choice',()=>{
  const scene=runDiagnostic('second-scout');
  assert.deepEqual(scene.variants.map(v=>v.seed),[14,6]);
  assert.deepEqual(scene.variants.map(v=>v.queue.find(e=>e.carrier).lane),['east','west']);
  assert.ok(scene.variants.every(v=>v.queue.filter(e=>e.carrier).length===1));
  assert.ok(scene.checks.unchanged&&scene.checks.oppositeGates&&scene.profileUnchanged);
});
