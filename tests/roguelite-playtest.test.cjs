'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const core=require('./load-core.cjs');
const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {build}=require('../experiments/tank-roguelite/build.cjs');
let scenes={};try{scenes=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');}catch(error){if(error.code!=='MODULE_NOT_FOUND')throw error;}

test('named playtest scenes are canonical isolated starts and reject arbitrary names',()=>{
 assert.equal(typeof scenes.createDiagnosticScene,'function');
 for(const scene of scenes.DIAGNOSTIC_SCENES){
  const options=scenes.createDiagnosticScene(scene.id,{core});
  assert.equal(options.initialRun.mode,'diagnostic');
  assert.equal(options.initialRun.id,1);
  assert.equal(options.store.status.persistent,false);
  assert.equal(options.sceneId,scene.id);
  assert.equal(options.initialRun.world.enemies.length,0);
  const before=JSON.stringify(options.store.load());
  const session=createSession({core,...options,sessionId:'playtest-'+scene.id});
  assert.equal(session.run.mode,'diagnostic');
  session.action('scout',{id:'carrier'});
  assert.equal(JSON.stringify(options.store.load()),before);
  assert.equal(session.exportJournal().events.find(event=>event.type==='run-start').sceneId,scene.id);
 }
 assert.throws(()=>scenes.createDiagnosticScene('{"mode":"run"}',{core}),/Unknown playtest scene/);
});

test('opposing approaches preserve the arena and working point and use real wave plans',()=>{
 assert.equal(typeof scenes.createDiagnosticScene,'function');
 for(const arenaId of ['fork','courtyard']){
  const normal=scenes.createDiagnosticScene(`${arenaId}-second-scout`,{core}).initialRun;
  const opposite=scenes.createDiagnosticScene(`${arenaId}-second-scout-opposite`,{core}).initialRun;
  assert.equal(normal.arenaId,opposite.arenaId);
  assert.deepEqual(normal.world.emplacements,opposite.world.emplacements);
  assert.equal(normal.world.base.hp,100);assert.equal(normal.repairAvailable,35);
  assert.equal(normal.world.emplacements[0].hp,42);
  assert.equal(normal.carrierClaimed,true,'the first carrier connection has already been consumed');
  assert.equal(normal.freeConnections,0);
  assert.notEqual(normal.seed,opposite.seed);
  assert.deepEqual(normal.upgradeOffers,opposite.upgradeOffers);
  for(const run of [normal,opposite])run.choices[6]='carrier';
  const a=planWave(normal),b=planWave(opposite);
  const carrierA=a.queue.find(enemy=>enemy.carrier),carrierB=b.queue.find(enemy=>enemy.carrier);
  assert.ok(carrierA&&carrierB);assert.notEqual(carrierA.lane,carrierB.lane);
  assert.equal(carrierA.at,carrierB.at);
  assert.equal(carrierA.weaponType,carrierB.weaponType);
 }
});

test('difficult preparation retains real actions and full undo before play starts',()=>{
 assert.equal(typeof scenes.createDiagnosticScene,'function');
 const options=scenes.createDiagnosticScene('fork-difficult-preparation',{core});
 const session=createSession({core,...options}),initial=JSON.stringify(session.run);
 const point=session.run.world.emplacements[0];
 assert.equal(session.action('workshop',{command:{type:'dismantle',pointId:point.id}}).ok,true);
 assert.equal(Object.values(session.run.weapons).filter(weapon=>weapon.location.kind==='reserve').length,3);
 assert.equal(session.action('start-wave').ok,false);
 assert.equal(session.action('undo').ok,true);
 assert.equal(JSON.stringify(session.run),initial);
});

test('playtest is a deterministic offline artifact excluded from the ordinary build',()=>{
 const normal=build({write:false}),playtest=build({write:false,playtest:true});
 assert.ok(playtest!==normal,'playtest uses a separate entry and scene catalog');
 assert.equal(playtest,build({write:false,playtest:true}));
 assert.match(playtest,/playtest-main\.js/);assert.match(playtest,/diagnostic-scene\.js/);
 assert.doesNotMatch(normal,/playtest-main\.js|diagnostic-scene\.js|playtest-toolbar/);
 assert.doesNotMatch(playtest,/<script[^>]+src=|<link[^>]+href=|https?:\/\//i);
 const sandbox=vm.createContext({});
 for(const block of playtest.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))vm.runInContext(block[1],sandbox);
 assert.equal(typeof sandbox.TankCore.Geometry,'function');
});

test('a played diagnostic battle retains its isolated profile through a real outcome',()=>{
 const options=scenes.createDiagnosticScene('fork-second-scout',{core});
 const session=createSession({core,...options,sessionId:'playtest-battle'}),before=JSON.stringify(session.profile);
 const card=session.view().upgradeOffers.find(offer=>offer.available);
 assert.equal(session.action('upgrade',{id:card.id,...(card.weaponId?{weaponId:card.weaponId}:{})}).ok,true);
 assert.equal(session.action('scout',{id:'carrier'}).ok,true);
 assert.equal(session.action('start-wave').ok,true);
 for(let tick=0;tick<600&&!session.run.result;tick++)session.step(.1,{});
 assert.ok(session.run.result,'the actual scene reaches an outcome without state edits');
 assert.ok(session.exportJournal().events.some(event=>event.type==='weapon-hit'));
 assert.equal(JSON.stringify(session.profile),before);
 assert.equal(JSON.stringify(options.store.load()),before);
 assert.ok(session.exportJournal().events.every(event=>event.mode==='diagnostic'));
});

test('all final preparations use real grants, affordable repair and the authored escort',()=>{
 for(const id of ['fork-finale','courtyard-finale','fork-large-finale']){
  const session=createSession({core,...scenes.createDiagnosticScene(id,{core})});
  const run=session.run;
  assert.equal(run.world.base.hp,74);
  const card=session.view().upgradeOffers.find(offer=>offer.id==='range');
  assert.ok(card);
  assert.equal(session.action('upgrade',{id:card.id,weaponId:run.world.player.weaponId}).ok,true);
  assert.equal(session.action('workshop',{command:{type:'repair',amount:20}}).ok,true);
  assert.equal(session.run.world.base.hp,94);
  assert.equal(session.action('start-wave').ok,true);
  assert.deepEqual(session.run.world.queue,planWave(session.run).queue);
  assert.equal(session.run.world.queue[0].groupId,'vanguard');
  const escorts=session.run.world.queue.filter(e=>e.escort);
  assert.equal(escorts.length,1);
  assert.deepEqual(escorts[0].escort.types,planWave(run).groups.find(g=>g.id==='escort').types);
  assert.equal(escorts[0].escort.types.length,3);
 }
});
