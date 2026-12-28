'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=require('./load-core.cjs');
const sessionPath='../experiments/tank-roguelite/src/application/session.js';
function create(options={}){assert.ok(fs.existsSync(path.join(__dirname,sessionPath)),'headless application session exists');return require(sessionPath).createSession({core,...options});}
test('session starts once, pauses simulation and drains enriched facts once',()=>{
 const s=create();assert.equal(s.run.phase,'deployment');assert.equal(s.run.id,1);
 assert.equal(s.action('start-wave').ok,true);assert.equal(s.action('start-wave').ok,false);
 s.action('pause');s.step(1,{x:1});assert.equal(s.run.time,0);s.action('resume');s.step(.1,{});assert.ok(s.run.time>0);
 const events=s.drainEvents();assert.ok(events.some(e=>e.type==='wave-start'));assert.equal(s.drainEvents().length,0);
 assert.ok(events.every(e=>e.runId===1&&e.mode==='run'&&e.confirmed));
});
test('preview and simulation forecasts cannot change live world, loot, offers or profile',()=>{
 const s=create();s.action('start-wave');s.step(2,{});
 const before=JSON.stringify(s.run),profile=JSON.stringify(s.profile);
 s.simulation.forecast(s.run,1,{fire:true,aimX:1,aimY:9});
 s.preview({type:'repair',amount:3});
 assert.equal(JSON.stringify(s.run),before);assert.equal(JSON.stringify(s.profile),profile);
});
test('ordinary clear and final HQ loss cannot settle a wave or finish a run twice',()=>{
 const s=create();s.action('start-wave');s.run.world.queue=[];s.run.world.enemies=[];s.run.world.projectiles=[];
 s.step(.02,{});assert.equal(s.run.phase,'prep');assert.equal(s.run.wave,2);
 const scrap=s.run.scrap;s.step(.1,{});assert.equal(s.run.scrap,scrap);
 s.action('start-wave');s.run.world.base.hp=0;s.step(.02,{});assert.equal(s.run.result.outcome,'lost');
 const count=s.exportJournal().events.filter(e=>e.type==='run-result').length;s.step(1,{});assert.equal(s.exportJournal().events.filter(e=>e.type==='run-result').length,count);
 const id=s.run.id;s.action('retry');assert.equal(s.run.id,id+1);assert.equal(s.run.phase,'deployment');assert.equal(s.run.scrap,0);
});
test('new wave restarts its spawn clock, previews use blocked sectors, result lists earlier unlocks',()=>{
 const s=create();const r=s.run;
 const result=s.preview({type:'repair',amount:1});assert.equal(result.ok,false);
 r.phase='prep';r.scrap=3;r.repairAvailable=5;r.world.base.hp-=5;
 const preview=s.preview({type:'repair',amount:5});assert.equal(preview.ok,true);assert.ok(preview.sectors.some(z=>z.id==='player'&&z.points.length===48));
 s.action('start-wave');r.world.queue=[];r.world.enemies=[];r.world.projectiles=[];s.step(.02,{});
 assert.ok(s.profile.vehicles.includes('wheels'));s.action('start-wave');assert.equal(r.world.waveTime,0);
 s.step(.05,{});assert.equal(r.world.enemies.length,0,'second wave waits for scheduled spawn');
 r.world.base.hp=0;s.step(.02,{});assert.ok(r.result.unlocks.includes('wheels'));
});
test('training is a separate attempt and cannot alter the normal profile or run',()=>{
 const s=create();const old=s.run,profile=JSON.stringify(s.profile);
 s.action('training');assert.equal(s.run.mode,'training');assert.equal(s.run.id,old.id+1);
 assert.equal(s.action('training-next').ok,false,'second lesson waits for the real first defense');
 assert.equal(s.run.world.wrecks.length,0);assert.equal(Object.keys(s.run.weapons).length,1);
 s.action('start-wave');for(let i=0;i<20;i++)s.step(.1,{});assert.ok(s.run.world.enemies.some(e=>e.kind==='enemy'&&e.alive),'training spawns actual attacking enemies');
 s.action('training-exit');assert.equal(s.run.id,old.id);assert.equal(JSON.stringify(s.profile),profile);
});
test('the first layout survives hangar changes until a result, then retry preserves the new layout',()=>{
 const s=create();const seed=s.run.seed;
 s.step(.05,{x:1,fire:true,aimX:15,aimY:13.3});
 const events=s.exportJournal().events;assert.equal(events.filter(e=>e.type==='first-movement').length,1);assert.equal(events.filter(e=>e.type==='first-shot').length,1);
 const enter=arenaId=>{
  s.action('hangar');
  assert.equal(s.action('start-run',{arenaId,vehicle:'tracks',weaponType:'cannon'}).ok,true);
 };
 for(const arena of ['courtyard','fork']){enter(arena);assert.equal(s.run.seed,seed);}
 const finish=()=>{s.action('start-wave');s.run.world.base.hp=0;s.step(.02,{});assert.equal(s.run.phase,'result');};
 finish();
 enter('courtyard');
 const next=s.run.seed;assert.notEqual(next,seed);
 finish();assert.ok(s.action('retry').ok);assert.equal(s.run.seed,next);
 s.action('hangar');assert.ok(s.action('start-run',{seed:696}).ok);
 assert.equal(s.run.seed,696,'explicit diagnostic keys stay reproducible');
});
test('second and sixth waves expose future paths before carrier death and defeat explains the breach',()=>{
 const s=create();s.run.wave=2;const view=s.view();assert.equal(view.futureAttack.wave,3);assert.ok(view.futurePaths.length);
 s.run.phase='battle';s.run.world.base.hp=0;s.run.baseLoss={wave:2,x:23,y:9,source:{ownerId:'enemy'}};s.step(.02,{});
 assert.ok(s.run.result.breach.description.includes('Штаб'));assert.equal(typeof s.run.result.lastPoint,'string');
 assert.doesNotMatch(s.run.result.breach.description,/восточн|западн|северн/,'no invented direction when the source has no entrance');
});
test('a passive first-wave defeat identifies the actual attacking gate on both maps',()=>{
 for(const arenaId of ['fork','courtyard'])for(const [seed,lane,label] of [[1,'west',/западн/],[1000,'west',/западн/]]){
  const s=create({arenaId,seed});
  assert.ok(s.action('start-wave').ok);
  for(let i=0;i<600&&!s.run.result;i++)s.step(.1);
  assert.equal(s.run.result?.outcome,'lost');
  const {breach}=s.run.result;
  const spawn=s.drainEvents().find(e=>e.type==='enemy-spawned'&&e.enemyId===breach.source.mountId);
  assert.equal(spawn.lane,lane);
  assert.match(breach.description,label,arenaId+' '+lane);
  assert.match(breach.description,/до начала волны/,'suggest an action available even before the first trophy');
  assert.equal(breach.lane,lane);
 }
});
test('the last shell keeps its original entrance after the shooter has disappeared',()=>{
 const s=create(),w=s.run.world;
 s.action('start-wave');
 w.queue=[{id:'flank',at:0,lane:'east',type:'light'},{id:'other',at:0,lane:'north',type:'light'}];
 s.step(.02);assert.equal(w.enemies.length,2);
 w.enemies=[];w.base.hp=1;
 w.projectiles=[{id:'last',x:w.base.x,y:w.base.y-2,dx:0,dy:1,speed:20,remaining:4,damage:9,excludeIds:[],
  source:{side:'enemy',ownerId:'flank',mountId:'flank',origin:{x:w.base.x,y:5}}}];
 s.step(.1);
 assert.match(s.run.result.breach.description,/восточн/);
 assert.equal(s.run.result.breach.y,5,'map marker stays at the actual firing position');
});
test('first shot records the actual intersected target instead of only a direction',()=>{
 const s=create();s.step(.02,{fire:true,aimX:15,aimY:13.3});const target=s.exportJournal().events.find(e=>e.type==='first-shot');assert.equal(target.targetKind,'target');assert.equal(target.targetId,'1:target');
 const empty=create();Object.assign(empty.run.world.player,{x:3,y:4,angle:-Math.PI/2});empty.step(.02,{fire:true,aimX:3,aimY:0});const miss=empty.exportJournal().events.find(e=>e.type==='first-shot');assert.equal(miss.targetKind,'empty');assert.equal(miss.targetId,null);
});
test('lost point location and voluntary dismantle remain distinguishable on result',()=>{
 const s=create();const r=s.run;r.phase='battle';r.world.base.hp=0;r.lastPointLoss={wave:1,pointId:'east',x:22,y:9};r.world.emplacements=[{id:'west',kind:'point',x:6,y:9,r:.45,hp:100}];s.step(.02,{});assert.ok(r.result.lastPoint.includes('утрачена'));assert.ok(r.result.lastPoint.includes('1'));
});

test('scouting during battle and pause skips hidden fire sectors but keeps the cannon sight in battle',t=>{
 const {createDiagnosticScene}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
 const s=create(createDiagnosticScene('fork-difficult-preparation',{core}));
 const prep=s.view();
 assert.deepEqual(prep.sectors.map(zone=>zone.points.length),[48,48]);
 const preview=s.preview({type:'repair',amount:5});
 assert.ok(preview.ok);
 assert.deepEqual(preview.sectors.filter(zone=>zone.id!=='player'),prep.sectors);

 assert.ok(s.action('start-wave').ok);
 const raycast=t.mock.method(s.simulation.geometry,'raycast');
 const battle=s.view();
 assert.equal(battle.futureAttack.wave,7);
 assert.equal(battle.futurePaths,prep.futurePaths);
 assert.ok(battle.aim);
 assert.equal(raycast.mock.callCount(),1);
 assert.deepEqual(battle.sectors,[]);

 assert.ok(s.action('pause').ok);
 raycast.mock.resetCalls();
 const paused=s.view();
 assert.equal(paused.aim,null);
 assert.equal(raycast.mock.callCount(),0);
 assert.deepEqual(paused.sectors,[]);
});

test('battle views retain scouting and defer route searches until preparation',()=>{
 const s=create({arenaId:'fork-large'}),r=s.run,w=r.world;
 Object.assign(r,{phase:'prep',wave:6,choices:{6:'raid'},upgradeChosen:true});
 const center={id:'barrier',kind:'barricade',x:30,y:10,r:.45,hp:190,sections:[]};
 w.emplacements=[center];
 const calls=[];
 s.simulation.geometry.previewPaths=(run,plan)=>{
  const path={wave:plan.wave,hp:run.world.emplacements[0].hp,wrecks:run.world.wrecks.length};
  calls.push(path);
  return [path];
 };
 const planned=s.view();
 assert.deepEqual(planned.paths,[{wave:6,hp:190,wrecks:0}]);
 assert.deepEqual(planned.futurePaths,[{wave:7,hp:190,wrecks:0}]);
 s.view();
 assert.equal(calls.length,2);

 assert.ok(s.action('start-wave').ok);
 for(let i=0;i<3;i++){
  center.hp-=10;
  w.wrecks.push({id:'wreck-'+i,kind:'wreck',type:'medium',x:10+i,y:10,r:.45,hp:45,expiresAfterWave:7});
  const battle=s.view();
  assert.equal(battle.attack.wave,6);
  assert.equal(battle.futureAttack.wave,7);
  assert.equal(calls.length,2);
  assert.equal(battle.paths,planned.paths);
  assert.equal(battle.futurePaths,planned.futurePaths);
 }
 w.queue=[];
 s.step(.02,{});
 assert.equal(s.run.phase,'prep');
 const after=s.view();
 assert.deepEqual(after.paths,[{wave:7,hp:160,wrecks:3}]);
 assert.deepEqual(after.futurePaths,[]);
 assert.equal(calls.length,3);
});
