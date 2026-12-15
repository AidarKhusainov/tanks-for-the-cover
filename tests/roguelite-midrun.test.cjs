'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {planMatrix,runCampaign,runDiagnostic}=require('../tools/roguelite-scenes.cjs');
test('both arenas and all four branch combinations have deterministic queues and unique enemy IDs',()=>{
  const matrix=planMatrix();assert.equal(matrix.length,8);
  for(const entry of matrix) {assert.equal(entry.waves.length,8);assert.equal(entry.reproduced,true);assert.equal(entry.uniqueIds,true);assert.equal(entry.bossCount,1);}
});
test('ordinary starter-cannon policy reaches preparation before wave four with a secured trophy',()=>{
  const result=runCampaign({arenaId:'fork',stopBeforeWave:4,maxBattleTime:200});
  assert.equal(result.mode,'run');assert.equal(result.startingWeapon,'cannon');
  assert.ok(result.wave>=4,JSON.stringify(result));assert.ok(result.trophyCount>=1);
  assert.equal(result.forcedChanges,0);assert.ok(result.clearedWaves.includes(3));
});
test('a supplied open profile starts wheels and flame through the real hangar until the first trophy',()=>{
  const profile={version:1,vehicles:['tracks','wheels'],weapons:['cannon','flame','tesla'],records:{},mastery:[]};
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
test('the second scouting scene changes the real wave-six group while keeping the upgrade pair',()=>{
  const scene=runDiagnostic('second-scout');
  assert.deepEqual(scene.variants.map(v=>v.choice),['raid','carrier']);
  assert.ok(scene.variants[0].queue.some(e=>e.groupId==='scout-raid'&&e.type==='light'));
  assert.ok(scene.variants[1].queue.some(e=>e.groupId==='scout-carrier'&&e.carrier));
  assert.equal(scene.checks.sameUpgradeOffers,true);assert.equal(scene.profileUnchanged,true);
});
