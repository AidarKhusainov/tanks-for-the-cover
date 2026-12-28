const test=require('node:test');
const assert=require('node:assert/strict');
const {makeRun,death,wreck}=require('./roguelite-c-fixtures.cjs');
const {createWeapon,handleEquipmentEvent}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');

test('a carrier killed in a gate grants one gun even after repeated death delivery',()=>{
  const run=makeRun();
  const kill=death({inGate:true,x:0,y:10.5});
  const {events}=handleEquipmentEvent(run,kill);
  assert.deepEqual(handleEquipmentEvent(run,kill).events,[]);
  assert.equal(run.pendingWeapons.length,1);
  const gun=run.weapons[run.pendingWeapons[0]];
  assert.deepEqual(events,[{type:'trophy-secured',weaponId:gun.id,weaponType:'flame',x:kill.x,y:kill.y}]);
  assert.equal(gun.type,'flame');
  assert.deepEqual(gun.source,{runId:'r',wave:1,enemyId:'e1'});
  assert.equal(run.freeConnections,1);
  assert.equal(run.world.wrecks.length,0);
});
test('enemy numbers reused across waves give distinct guns with independent upgrades',()=>{
  const run=makeRun();
  handleEquipmentEvent(run,death());
  run.weapons[run.pendingWeapons[0]].upgrades.push('range');
  run.wave=2;
  handleEquipmentEvent(run,death({wave:2}));
  assert.equal(run.pendingWeapons.length,2);
  assert.notEqual(run.pendingWeapons[0],run.pendingWeapons[1]);
  assert.deepEqual(run.weapons[run.pendingWeapons[1]].upgrades,[]);
});
test('destroying a carrier chassis does not erase its pending gun or insert a second wreck',()=>{
  const run=makeRun(); const body=wreck(); run.world.wrecks.push(body);
  handleEquipmentEvent(run,death({wreck:body}));
  assert.equal(body.expiresAfterWave,3);
  run.world.wrecks=[];
  assert.equal(run.pendingWeapons.length,1);
});
test('each created weapon has exactly one canonical identity and mount',()=>{
  const run=makeRun(); const gun=createWeapon(run,'prototype',{kind:'reserve'});
  assert.equal(run.weapons[gun.id],gun);
  assert.deepEqual(gun.location,{kind:'reserve'});
  assert.deepEqual(gun.upgrades,[]);
});
