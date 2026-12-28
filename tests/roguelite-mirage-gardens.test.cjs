'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {enemyFixture}=require('./roguelite-fixtures.cjs');
const {canReachTarget}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const {spatialSource}=require('../experiments/tank-roguelite/build.cjs');
const browser={};
new Function('globalThis',spatialSource())(browser);
const core=browser.TankCore;
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const {createGeometry}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
const {command}=require('../experiments/tank-roguelite/src/domain/run/workshop.js');
const arenaId='mirage-gardens';

function setup(){
  const arena=ARENAS[arenaId];
  assert.ok(arena,'Mirage Gardens is selectable');
  assert.deepEqual([arena.width,arena.height],[64,44]);
  const geometry=createGeometry(core,arena),run=createRun({id:1,arenaId});
  Object.assign(run,{phase:'prep',wave:7,scrap:4});
  function build(id,x,kind){
    const wreck={id,kind:'wreck',type:'medium',x,y:17.5,r:.45,hp:45,maxHp:45,expiresAfterWave:7};
    assert.ok(geometry.positionFree(run,wreck,x,wreck.y));
    run.world.wrecks.push(wreck);
    const result=command(run,{type:'build',kind,wreckId:id},geometry);
    assert.ok(result.ok,result.reason);
  }
  function passage(lane,type){
    const [route]=geometry.previewPaths(run,{groups:[{lane,types:[type]}]},{allTypes:true});
    assert.equal(route.decision,'advance');
    let from=arena.gates[lane];
    for(const to of route.points){
      if(from.y<17.5&&to.y>=17.5){
        const x=from.x+(to.x-from.x)*(17.5-from.y)/(to.y-from.y);
        return {x,delay:route.delay};
      }
      from=to;
    }
    assert.fail('route never crosses the ponds');
  }
  return {passage,build,geometry,run};
}

test('a centre barricade funnels northern scouts and the western column over the same mine',()=>{
  const {passage,build,run}=setup();
  assert.equal(passage('north','light').x,32);
  build('middle',32,'barricade');
  build('west',22.5,'mine');
  const [mine]=run.world.mines;
  for(const [lane,type] of [['north','light'],['west','medium']]){
    assert.ok(Math.abs(passage(lane,type).x-mine.x)<mine.r);
  }
  const medium=passage('north','medium'),heavy=passage('north','heavy');
  assert.ok(Math.abs(medium.x-32)<1.5 && medium.delay>3);
  assert.ok(Math.abs(heavy.x-32)<1.5 && heavy.delay===0);
});

test('a second barricade instead of a mine sends the northern scouts east',()=>{
  const {passage,build}=setup();
  build('middle',32,'barricade');
  assert.ok(passage('north','light').x<24);
  build('west',22.5,'barricade');
  const east=passage('north','light').x;
  assert.ok(east>41.5 && east<44.5);
});

test('the bank lets the player cover a crossing through water or retreat behind glass',()=>{
  const {geometry,run}=setup(),p=run.world.player;
  Object.assign(p,{x:27,y:20});
  assert.ok(geometry.positionFree(run,p,p.x,p.y));
  for(const x of [22.5,32]){
    const enemy=enemyFixture({x,y:17.5});
    run.world.enemies=[enemy];
    assert.ok(geometry.positionFree(run,enemy,x,enemy.y));
    assert.ok(canReachTarget(run,p,enemy,geometry));
    assert.ok(!geometry.segmentFree(run,p,p,enemy,[enemy.id]));
  }
  assert.ok(!geometry.visible(run,{x:17,y:22},{x:17,y:31}));
});

test('the northern forecast splits at the wreck, then regroups when the mine opens the west gap',()=>{
  const {createDiagnosticScene}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
  const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
  const session=createSession({core,...createDiagnosticScene('mirage-gardens-alleys',{core})});
  const north=view=>view.paths.filter(p=>p.lane==='north'&&p.count!==0);
  assert.equal(north(session.view()).length,2);
  const [breach,bypass]=north(session.view());
  assert.equal(breach.targetId,'middle');
  assert.equal(breach.decision,'breach');
  assert.equal(breach.count,1);
  assert.equal(bypass.count,4);
  assert.equal(bypass.points[1].x,42.25);
  const build=(wreckId,kind)=>({type:'build',wreckId,kind});
  assert.ok(session.action('workshop',{command:build('middle','barricade')}).ok);
  const mine=build('west','mine');
  const preview=north(session.preview(mine));
  assert.deepEqual(preview.map(route=>route.count),[2,3]);
  assert.equal(preview[1].points[1].x,23.25);
  assert.ok(session.action('workshop',{command:mine}).ok);
  assert.deepEqual(north(session.view()),preview);
});

test('the garden puzzle lets both columns trigger one mine in live wave six',()=>{
  const {createDiagnosticScene}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
  const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
  const session=createSession({core,...createDiagnosticScene('mirage-gardens-alleys',{core})});
  assert.equal(session.run.wave,6);
  for(const [wreckId,kind] of [['middle','barricade'],['west','mine']]){
    assert.ok(session.action('workshop',{command:{type:'build',wreckId,kind}}).ok);
  }
  assert.ok(session.action('start-wave').ok);
  const lanes=new Map(session.run.world.queue.map(unit=>[unit.id,unit.lane]));
  for(let tick=0;tick<200 && session.run.world.mines.length;tick++)session.step(.1,{});
  const hits=session.drainEvents().filter(e=>e.type==='mine-triggered');
  assert.equal(hits.length,3);
  assert.deepEqual(new Set(hits.map(e=>lanes.get(e.enemyId))),new Set(['north','west']));
});
