const test=require('node:test'); const assert=require('node:assert/strict');
const {makeRun,wreck,geometry}=require('./roguelite-c-fixtures.cjs');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {offerUpgrades,getUpgradeOffers,chooseUpgrade}=require('../experiments/tank-roguelite/src/domain/run/upgrades.js');
const {command,undo}=require('../experiments/tank-roguelite/src/domain/run/workshop.js');
test('offers replace unavailable construction cards and include one effect on assembled equipment',()=>{
  const run=makeRun(); run.wave=3;
  const cards=offerUpgrades(run,['retarget','barricade','turret','range']);
  assert.deepEqual(cards.map(c=>c.id),['turret','range']);
  assert.deepEqual(offerUpgrades(makeRunWithWave(3),['retarget','barricade','turret','range']),cards);
});
function makeRunWithWave(wave){const r=makeRun();r.wave=wave;return r;}
test('future point offers require chassis, weapon, power price and space',()=>{
  const run=makeRunWithWave(5); run.world.wrecks=[wreck()]; run.scrap=3;
  createWeapon(run,'flame',{kind:'reserve'});
  assert.deepEqual(offerUpgrades(run,['retarget','turret','acceleration'],geometry).map(c=>c.id),['turret','acceleration']);
  const ready=makeRunWithWave(5); ready.world.wrecks=[wreck()]; ready.scrap=4;
  createWeapon(ready,'flame',{kind:'reserve'});
  assert.deepEqual(offerUpgrades(ready,['retarget','turret','acceleration'],geometry).map(c=>c.id),['retarget','turret']);
});
test('upgrades remain selected and offers remain fixed through purchase and undo',()=>{
  const run=makeRunWithWave(7); run.scrap=10; run.world.wrecks=[wreck('m','medium')];
  const offered=offerUpgrades(run,['range','turret']);
  command(run,{type:'build',kind:'barricade',wreckId:'m'},geometry);
  assert.equal(chooseUpgrade(run,'range','r:starter').ok,true);
  undo(run);
  assert.deepEqual(run.upgradeOffers,offered); assert.equal(run.upgradeChosen,true);
  assert.deepEqual(run.weapons['r:starter'].upgrades,['range']);
  assert.equal(chooseUpgrade(run,'turret').ok,false);
});
test('barricade upgrade increases current and future defensive health',()=>{
  const run=makeRunWithWave(3); run.world.emplacements=[{id:'bar',kind:'barricade',hp:4,maxHp:4,upgrades:[]}];
  offerUpgrades(run,['barricade','turret']); chooseUpgrade(run,'barricade');
  assert.equal(run.world.emplacements[0].maxHp,6); assert.equal(run.world.emplacements[0].hp,6);
});
test('a fixed weapon card follows an eligible recipient after the original gun is lawfully scrapped',()=>{
  const run=makeRunWithWave(4);run.freeConnections=1;run.world.wrecks=[wreck()];
  const gun=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:2,enemyId:'carrier'});
  command(run,{type:'build',kind:'point',wreckId:'w',weaponId:gun.id},geometry);
  offerUpgrades(run,['opening-shot','turret'],geometry);
  const fixed=JSON.stringify(run.upgradeOffers),pointId=run.world.emplacements[0].id;
  command(run,{type:'dismantle',pointId},geometry);
  command(run,{type:'swap',weaponId:gun.id,target:{kind:'tank'}},geometry);
  command(run,{type:'scrap-weapon',weaponId:'r:starter'},geometry);
  const before=JSON.stringify(run),cards=getUpgradeOffers(run);
  assert.equal(cards[0].id,'opening-shot');assert.equal(cards[0].weaponId,gun.id);assert.equal(cards[0].available,true);
  assert.equal(JSON.stringify(run),before);assert.equal(JSON.stringify(run.upgradeOffers),fixed);
  assert.equal(chooseUpgrade(run,'opening-shot').ok,true);
  assert.deepEqual(run.weapons[gun.id].upgrades,['opening-shot']);
});
test('a fixed weapon card becomes unavailable when its last eligible recipient is scrapped',()=>{
  const run=makeRunWithWave(6);run.weapons['r:starter'].upgrades=['range'];
  const gun=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:2,enemyId:'carrier'});
  offerUpgrades(run,['range','turret'],geometry);const fixedIds=run.upgradeOffers.map(c=>c.id);
  command(run,{type:'scrap-weapon',weaponId:gun.id},geometry);
  const card=getUpgradeOffers(run)[0];assert.equal(card.id,'range');assert.equal(card.weaponId,null);
  assert.equal(card.available,false);assert.equal(card.disabledReason,'weapon-unavailable');
  assert.deepEqual(getUpgradeOffers(run).map(c=>c.id),fixedIds);
  const before=JSON.stringify(run),result=chooseUpgrade(run,'range');
  assert.equal(result.ok,false);assert.equal(result.reason,'weapon-unavailable');assert.equal(JSON.stringify(run),before);
});
