'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const core=require('./load-core.cjs');
const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
const {ENEMIES}=require('../experiments/tank-roguelite/src/content/vehicles.js');
const {previewText,barricadeWarning}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {build,spatialSource}=require('../experiments/tank-roguelite/build.cjs');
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
 for(const id of ['fork-finale','courtyard-finale','fork-large-finale','mill-crossing-finale']){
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

function browserCore(){
 const browserGlobal={};
 new Function('globalThis',spatialSource())(browserGlobal);
 return browserGlobal.TankCore;
}

test('the Mill Crossing bridge warns and the northern column resumes after the forecast breach',()=>{
 const core=browserCore();
 const session=createSession({core,...scenes.createDiagnosticScene('mill-crossing-bridge',{core})});
 const {bridge}=session.simulation.geometry.arena;
 const donor=session.run.world.wrecks[0];
 assert.equal(session.run.world.emplacements.length,2);
 assert.ok(donor.x>bridge.x&&donor.x<bridge.x+bridge.w&&donor.y>bridge.y&&donor.y<bridge.y+bridge.h);
 const command={type:'build',kind:'barricade',wreckId:donor.id};
 const preview=session.preview(command);
 assert.equal(preview.ok,true);
 assert.equal(preview.warning,'bridge-blocked');
 const forecasts=Object.fromEntries(preview.paths.filter(route=>route.lane==='north').map(route=>[route.type,route]));
 assert.equal(forecasts.heavy.decision,'breach');
 assert.equal(forecasts.medium.decision,'clear-barricade');
 for(const type of ['heavy','medium']){
  assert.equal(forecasts[type].targetId,preview.state.world.emplacements.at(-1).id);
  assert.equal(forecasts[type].hqSeconds,null);
 }
 const result=session.action('workshop',{command});
 assert.equal(result.ok,true);
 assert.equal(result.warning,preview.warning);
 assert.match(previewText(preview,command,session.run),/Постройка перекроет мост/);
 assert.equal(barricadeWarning(result.warning,true),'Мост перекрыт. Можно начать волну.');
 assert.equal(session.action('start-wave').ok,true);
 const northern=session.run.world.queue.filter(item=>item.lane==='north');
 assert.deepEqual(northern.map(item=>item.type),['medium','heavy']);
 assert.equal(northern[0].columnId,northern[1].id);
 // Isolate the real northern group from the independent eastern scouting group.
 session.run.world.queue=northern;
 const passed=new Set(),events=[];
 for(let i=0;i<400&&passed.size<2;i++){
  session.step(.1,{});
  events.push(...session.drainEvents());
  for(const enemy of session.run.world.enemies){
   if(enemy.y>=bridge.y+bridge.h+enemy.r)passed.add(enemy.type);
  }
 }
 assert.ok(events.some(event=>event.type==='breach-warning'&&event.targetId===forecasts.heavy.targetId));
 assert.ok(passed.has('heavy'),'the heavy must get through after breaching the forecast center');
 assert.ok(passed.has('medium'),'the screen should resume following the now open route');
 assert.ok(session.run.world.emplacements.some(point=>point.hp>0),'a reopened route does not require destroying the entire row');
});


const bridgeWreck=(id,x,y)=>({id,kind:'wreck',type:'medium',x,y,r:.45,hp:45,maxHp:45,expiresAfterWave:5});
const buildBarricade=wreckId=>({type:'build',kind:'barricade',wreckId});

test('Mill Crossing keeps a passable narrow bridge free of a hull-size warning',()=>{
 const core=browserCore();
 const initialRun=createRun({id:1,arenaId:'mill-crossing',mode:'diagnostic',seed:1});
 Object.assign(initialRun,{phase:'prep',wave:3,scrap:3});
 initialRun.world.wrecks.push(bridgeWreck('left',27.5,12.5),bridgeWreck('right',28.5,12.5));
 const session=createSession({core,initialRun});
 assert.equal(session.action('workshop',{command:buildBarricade('left')}).ok,true);
 const command=buildBarricade('right');
 const preview=session.preview(command);
 assert.equal(preview.ok,true);

 const geometry=session.simulation.geometry;
 const north=geometry.spawn('north'),south={x:28,y:18,r:1.33};
 for(const type of ['light','medium','heavy','sapper']){
  assert.ok(geometry.path(preview.state,{id:'probe',r:ENEMIES[type].r,...north},south),type);
 }
 assert.equal(geometry.path(preview.state,{id:'probe',r:ENEMIES.boss.r,...north},south),null);
 assert.ok(preview.paths.filter(route=>route.lane==='north').every(route=>route.decision==='advance'));
 assert.equal(preview.warning,null);
 assert.equal(session.action('workshop',{command}).warning,null);
});

test('Mill Crossing does not attribute a pre-existing closure to a remote barricade',()=>{
 const core=browserCore();
 const session=createSession({core,...scenes.createDiagnosticScene('mill-crossing-bridge',{core})});
 const third=buildBarricade(session.run.world.wrecks[0].id);
 assert.equal(session.action('workshop',{command:third}).warning,'bridge-blocked');

 session.run.world.wrecks.push(bridgeWreck('remote',20,25));
 const command=buildBarricade('remote');
 const preview=session.preview(command);
 assert.equal(preview.ok,true);
 assert.equal(preview.warning,null);
 assert.ok(preview.barricadeForecast.every(route=>route.lane!=='north'));
 assert.equal(session.action('workshop',{command}).warning,null);
});

for(const [side,centers] of [
 ['west',[26.50,28.36,29.40]],
 ['east',[26.60,27.64,29.50]]
]){
 test(`the northern column takes the ${side} gap on a passable Mill Crossing bridge`,()=>{
  const core=browserCore();
  const initialRun=createRun({id:1,arenaId:'mill-crossing',mode:'diagnostic',seed:1});
  Object.assign(initialRun,{phase:'prep',wave:4,choices:{4:'tesla'},scrap:12});
  const session=createSession({core,initialRun});
  for(const [i,x] of centers.entries()){
   const id='gap-'+i;
   session.run.world.wrecks.push(bridgeWreck(id,x,12.5));
   assert.equal(session.action('workshop',{command:buildBarricade(id)}).ok,true);
  }
  const geometry=session.simulation.geometry,{bridge}=geometry.arena;
  const forecast=geometry.previewPaths(session.run,planWave(session.run)).filter(route=>route.lane==='north');
  assert.deepEqual(forecast.map(route=>[route.type,route.decision]),[['heavy','advance'],['medium','advance']]);
  assert.equal(session.action('start-wave').ok,true);
  session.run.world.queue=session.run.world.queue.filter(item=>item.lane==='north');

  const passed=new Set();
  for(let i=0;i<55*60&&passed.size<2;i++){
   session.step(1/60,{});
   for(const enemy of session.run.world.enemies){
    if(enemy.y>bridge.y+bridge.h+enemy.r)passed.add(enemy.type);
   }
  }
  const positions=session.run.world.enemies.map(e=>({type:e.type,x:e.x,y:e.y,stuck:e.stuckTime}));
  assert.deepEqual([...passed].sort(),['heavy','medium'],JSON.stringify(positions));
  assert.deepEqual(session.run.world.emplacements.map(point=>point.hp),[190,190,190]);
 });
}
