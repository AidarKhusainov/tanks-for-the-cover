const test=require('node:test');
const assert=require('node:assert/strict');
const {makeRun,death,wreck}=require('./roguelite-c-fixtures.cjs');
const {handleEquipmentEvent}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {handleEconomyEvent,settleWave}=require('../experiments/tank-roguelite/src/domain/run/settlement.js');
test('light kills pay immediately once regardless of mount, and idle time pays nothing',()=>{
  const run=makeRun(); const event=death({enemyType:'light',carrier:false,source:{ownerId:'player',mountId:'mine:1',side:'player'}});
  handleEquipmentEvent(run,event); handleEconomyEvent(run,event); handleEconomyEvent(run,event);
  assert.equal(run.scrap,1);
  handleEconomyEvent(run,{type:'weapon-hit',damage:20});
  assert.equal(run.scrap,1);
});
test('settlement carries repair balance across a clean wave without paying kills twice',()=>{
  const run=makeRun(); run.phase='battle'; run.world.base.hp=110;
  handleEconomyEvent(run,{type:'base-damaged',amount:60,runId:'r',wave:1,sequence:1,confirmed:true});
  settleWave(run,'cleared');
  assert.equal(run.repairAvailable,40); assert.equal(run.scrap,2);
  run.world.base.hp+=15; run.repairAvailable-=15;
  run.wave=2; run.waveDamage=0;
  settleWave(run,'cleared'); settleWave(run,'cleared');
  assert.equal(run.repairAvailable,25); assert.equal(run.scrap,4);
});
test('settlement rounds each wave damage down and only ages wrecks after their last service',()=>{
  const run=makeRun(); run.waveDamage=5; run.world.base.hp=165;
  const medium=wreck('m','medium'); medium.expiresAfterWave=2;
  const heavy=wreck('h'); run.world.wrecks=[medium,heavy];
  settleWave(run,'cleared');
  assert.equal(run.repairAvailable,3); assert.equal(run.world.wrecks.length,2);
  run.wave=2; run.waveDamage=0; settleWave(run,'cleared');
  assert.deepEqual(run.world.wrecks.map(w=>w.id),['h']);
});
test('pending loot and a destroyed point gun return once only if headquarters survives',()=>{
  const run=makeRun(); handleEquipmentEvent(run,death());
  const gun=run.weapons[run.pendingWeapons[0]];
  gun.location={kind:'point',id:'p'}; run.pendingWeapons=[];
  handleEconomyEvent(run,{type:'point-destroyed',pointId:'p',weaponId:gun.id});
  handleEconomyEvent(run,{type:'point-destroyed',pointId:'p',weaponId:gun.id});
  settleWave(run,'cleared');
  assert.deepEqual(gun.location,{kind:'reserve'}); assert.equal(run.pendingWeapons.length,0);
  const lost=makeRun(); handleEquipmentEvent(lost,death()); lost.world.base.hp=0;
  settleWave(lost,'lost');
  assert.equal(lost.scrap,0); assert.equal(lost.pendingWeapons.length,1);
});
