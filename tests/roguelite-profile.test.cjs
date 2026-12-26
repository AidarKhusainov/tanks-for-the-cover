const test=require('node:test'); const assert=require('node:assert/strict');
const {makeRun}=require('./roguelite-c-fixtures.cjs');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {createProfile,applyProfileEvents}=require('../experiments/tank-roguelite/src/domain/profile.js');
const {createProfileStore}=require('../experiments/tank-roguelite/src/adapters/profile-store.js');
function hit(run,gun,overrides={}) {return {type:'weapon-hit',runId:run.id,wave:run.wave,mode:'run',confirmed:true,weaponId:gun.id,weaponType:gun.type,ownerId:'player',mountId:'player',targetId:'e',targetKind:'enemy',damage:1,...overrides};}
test('a trophy unlocks on an enemy hit before defeat and survives a reload',()=>{
  const run=makeRun(); const gun=createWeapon(run,'flame',{kind:'reserve'},{runId:'r',wave:1,enemyId:'e'});
  const profile=createProfile(); applyProfileEvents(profile,[hit(run,gun),{type:'run-result',runId:'r',mode:'run',confirmed:true,outcome:'lost'}],run);
  assert.deepEqual(profile.weapons,['cannon','flame']); assert.deepEqual(profile.vehicles,['tracks','wheels']);
  const data=new Map(); const storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  const store=createProfileStore(storage); store.save(profile);
  assert.deepEqual(createProfileStore(storage).load().weapons,['cannon','flame']);
});
test('wrecks, targets, forecasts and non-run modes never unlock blueprints',()=>{
  for(const overrides of [{targetKind:'wreck'},{targetKind:'target'},{mode:'training'},{mode:'diagnostic'},{confirmed:false}]) {
    const run=makeRun();const gun=createWeapon(run,'tesla',{kind:'tank'},{runId:'r',wave:1,enemyId:'e'});const p=createProfile();
    applyProfileEvents(p,[hit(run,gun,overrides)],run); assert.deepEqual(p.weapons,['cannon']);
  }
});
test('profile records rank victory and tracks mastery of one gun used on tank and point',()=>{
  const run=makeRun();run.vehicle='wheels';run.wave=15;run.time=320;run.stats.kills=30;
  const gun=createWeapon(run,'tesla',{kind:'tank'},{runId:'r',wave:2,enemyId:'e'}); const p=createProfile();
  applyProfileEvents(p,[hit(run,gun),hit(run,gun,{mountId:'point:1'}),{type:'run-result',runId:'r',mode:'run',confirmed:true,outcome:'won'}],run);
  assert.ok(p.mastery.includes('victory-wheels')); assert.ok(p.mastery.includes('gun-tank-and-point'));
  assert.equal(p.records['fork:wheels:MM'].won,true);
  const win={type:'run-result',runId:'r',mode:'run',confirmed:true,outcome:'won'};
  applyProfileEvents(p,[{...win,kills:10,battleTime:318}],run);
  applyProfileEvents(p,[{...win,kills:55,battleTime:319}],run);
  assert.equal(p.records['fork:wheels:MM'].kills,10);
  run.choices={5:'timer',10:'timer'};
  applyProfileEvents(p,[win],run);
  assert.equal(p.records['fork:wheels:TT'].kills,30);
  run.choices={};
  run.wave=1;applyProfileEvents(p,[{type:'run-result',runId:'r',mode:'run',confirmed:true,outcome:'lost'}],run);
  assert.equal(p.records['fork:wheels:MM'].won,true); assert.equal('scrap' in p,false);
});
test('blocked storage keeps session state and unknown data is never overwritten',()=>{
  const blocked=createProfileStore({getItem(){throw Error('denied');},setItem(){throw Error('denied');}});
  const p=blocked.load();p.weapons.push('flame');blocked.save(p);
  assert.deepEqual(blocked.load().weapons,['cannon','flame']);assert.equal(blocked.status.persistent,false);
  let value='{"version":99,"foreign":true}';let writes=0;
  const unknown=createProfileStore({getItem:()=>value,setItem:(_,v)=>{writes++;value=v;}});
  const safe=unknown.load();safe.weapons.push('tesla');unknown.save(safe);
  assert.equal(writes,0);assert.equal(value,'{"version":99,"foreign":true}');
});
for(const [name,alter] of [
  ['unknown arena record',p=>{p.records['unknown:tracks:MM']={wave:2,won:false,kills:2,battleTime:20};}],
  ['unknown chassis',p=>{p.vehicles.push('hover');}],
  ['unknown blueprint',p=>{p.weapons.push('laser');}],
  ['unknown mastery',p=>{p.mastery.push('foreign');}],
  ['out-of-range wave',p=>{p.records['fork:tracks:MM']={wave:16,won:false,kills:2,battleTime:20};}],
  ['fractional kills',p=>{p.records['fork:tracks:MM']={wave:2,won:false,kills:2.5,battleTime:20};}],
  ['foreign record fields',p=>{p.records['fork:tracks:MM']={wave:2,won:false,kills:2,battleTime:20,foreign:true};}]
]) test(`version-two profile rejects ${name} without overwriting its original data`,()=>{
  const invalid=createProfile();alter(invalid);const original=JSON.stringify(invalid);let value=original,writes=0;
  const store=createProfileStore({getItem:()=>value,setItem:(_,text)=>{value=text;writes++;}});
  const safe=store.load();assert.equal(store.status.persistent,false);assert.deepEqual(safe,createProfile());
  safe.weapons.push('flame');assert.equal(store.save(safe).ok,true);
  assert.equal(writes,0);assert.equal(value,original);assert.deepEqual(store.load().weapons,['cannon','flame']);
});
