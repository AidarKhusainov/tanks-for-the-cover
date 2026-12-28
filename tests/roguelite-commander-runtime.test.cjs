'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {diagnosticSession}=require('./roguelite-fixtures.cjs');
const {makeRun, makeGeometry, enemy, advance}=require('./roguelite-battle-utils.cjs');
const {assignRoles}=require('../experiments/tank-roguelite/src/domain/battle/tactics.js');
const commander=()=>require('../experiments/tank-roguelite/src/domain/battle/commander.js');
const force=order=>()=>[0,1,2,3].map(i=>Number(i===order));

function pairedLanes(){
  const run=makeRun(), world=run.world;
  world.enemies=['west','east'].flatMap((entryLane,i)=>[
    enemy({id:'light'+i,entryLane,type:'light',duty:'flank',x:10+10*i,y:11}),
    enemy({id:'guard'+i,entryLane,type:'medium',duty:'screen',x:9+10*i,y:13}),
    enemy({id:'heavy'+i,entryLane,type:'heavy',duty:'breakthrough',x:8+10*i,y:12})
  ]);
  Object.assign(world.player,{x:6,y:12});
  const geometry=makeGeometry();
  return {run,world,geometry};
}

test('simulation calls the optional commander after assigning the usual roles',()=>{
  const {run,geometry}=pairedLanes();
  let calls=0;
  geometry.commander=(r,g)=>{
    assert.equal(r,run);
    assert.equal(g,geometry);
    assert.equal(r.world.enemies[1].leaderId,'heavy0');
    calls++;
  };
  advance(run,.1,geometry);
  assert.equal(calls,6);
});

test('orders split the lanes for three seconds without overriding the lead or sapper support',()=>{
  const {run,world,geometry}=pairedLanes();
  let choice=1;
  const command=commander().createCommander(features=>{
    assert.deepEqual(features.slice(0,10),[1,0,0,0,1,0,.25,.25,.5,.5]);
    return force(choice)();
  });
  function check(time,first,second){
    world.waveTime=time;
    assignRoles(world);
    command(run,geometry);
    assert.deepEqual(world.enemies.map(e=>e.onPoint),[first,first,true,second,second,true]);
  }
  check(0,true,false);
  choice=2;
  check(2.99,true,false);
  check(3,false,true);
  choice=3;
  check(6,true,true);
  choice=0;
  check(9,false,false);
  world.enemies[0].supportId='sapper';
  choice=3;
  world.waveTime=12;
  command(run,geometry);
  assert.equal(world.enemies[0].onPoint,false);
});

test('hidden positions, unobserved mines, future arrivals and player internals cannot change orders',()=>{
  function observe(x){
    const session=diagnosticSession(), {run,simulation}=session, world=run.world;
    world.enemies=[enemy({type:'light',entryLane:'west',x:3,y:10.5})];
    Object.assign(world.player,{x,y:10.5});
    assert.ok(!simulation.geometry.visible(run,world.enemies[0],world.player));
    run.seed=x;
    run.scrap=x;
    run.weapons[world.player.weaponId].charges=x;
    world.mines=[{x,y:9,charges:3,upgrades:['mine-camo']}];
    world.queue=[{type:'light',lane:x<8?'east':'north',at:x}];
    const command=commander().createCommander(f=>f.slice(10,14));
    for(let step=0;step<=30;step++){
      world.waveTime=step/5;
      assignRoles(world);
      command(run,simulation.geometry);
    }
    return run.commander;
  }
  const state=observe(7);
  assert.deepEqual(state,observe(9));
  assert.deepEqual(state.features.slice(10),Array(8).fill(0));
});

test('only delayed sightings feed the model, then sector memory expires after two waves',()=>{
  const {run,world,geometry}=pairedLanes();
  const command=commander().createCommander(force(0));
  function at(time,visible){
    world.waveTime=time;
    geometry.visible=()=>visible;
    assignRoles(world);
    command(run,geometry);
    return run.commander.features.slice(10);
  }
  const empty=Array(8).fill(0),past=[0,0,0,0,1,0,0,0];
  assert.deepEqual(at(0,false),empty);
  at(2.8,true);
  assert.deepEqual(at(3,false),empty);
  at(5.6,true);
  assert.deepEqual(at(6,false),[1,0,0,0,1,0,0,0]);
  assert.deepEqual(at(9,false),past);
  for(run.wave=2;run.wave<=4;run.wave++)assert.deepEqual(at(0,false),run.wave===4?empty:past);
});

test('invalid and failed inference restore stock decisions, including an active pursuit',()=>{
  function replay(predict){
    const {run,world,geometry}=pairedLanes();
    if(predict)geometry.commander=commander().createCommander(predict);
    advance(run,.8,geometry);
    assert.ok(world.enemies[0].pressure);
    return world;
  }
  const stock=replay();
  for(const fail of [()=>null,()=>[0,1],()=>[0,1,NaN,2],()=>{throw Error('weights');}]){
    assert.deepEqual(replay(fail),stock);
  }
});

test('the next attempt starts with no memory, even after a suspended tutorial',()=>{
  const s=diagnosticSession();
  s.run.commander={wave:1,counts:[0,8,0,0]};
  s.run.wave=2;
  assert.ok(s.action('training').ok);
  s.simulation.geometry.commander=commander().createCommander(force(3));
  assert.ok(s.action('start-wave').ok);
  s.step(.1);
  assert.equal(s.run.commander,undefined);
  // Finish the tutorial attempt early without changing the suspended run.
  s.run.world.base.hp=0;
  s.step(.1);
  assert.ok(s.action('training-exit').ok);
  assert.deepEqual(s.run.commander.counts,[0,8,0,0]);
  assert.ok(s.action('start-wave').ok);
  s.simulation.geometry.commander=commander().createCommander(force(3));
  for(let i=0;i<6;i++)s.step(.1);
  assert.deepEqual(s.run.commander.features.slice(-4),[0,1,0,0]);
  s.run.world.base.hp=0;
  s.step(.1);
  assert.ok(s.action('retry').ok);
  assert.equal(s.run.commander,undefined);
  assert.ok(s.action('start-wave').ok);
  s.simulation.geometry.commander=commander().createCommander(force(3));
  for(let i=0;i<6;i++)s.step(.1);
  assert.deepEqual(s.run.commander.features.slice(-4),[0,0,0,0]);
});

test('changing the order replaces pursuit with a push for HQ while leaving the other lane in formation',()=>{
  function play(order){
    const {run,world,geometry}=pairedLanes();
    geometry.commander=commander().createCommander(force(order));
    advance(run,1,geometry);
    return world.enemies.map(e=>({x:e.x,y:e.y,intent:e.intent}));
  }
  const free=play(0),push=play(1);
  assert.equal(free[0].intent,'press');
  assert.notEqual(push[0].intent,'press');
  assert.deepEqual(free.slice(3),push.slice(3));
  assert.ok(Math.hypot(free[0].x-push[0].x,free[0].y-push[0].y)>3);
});

test('full-campaign harness uses the same commander after the hangar recreates the simulation',()=>{
  const {runCampaign}=require('../tools/roguelite-scenes.cjs');
  let decisions=0;
  const command=commander().createCommander(()=>{
    decisions++;
    return force(1)();
  });
  const result=runCampaign({keyboard:true,commander:command,stopBeforeWave:2});
  assert.equal(result.outcome,'checkpoint');
  assert.ok(decisions>0);
});

test('fork 122 wave 7: changing only history or only trained weights redirects the eastern light',()=>{
  const {fixture,play}=require('../tools/commander-arena.cjs');
  const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
  const {predict}=require('../experiments/tank-roguelite/src/domain/battle/commander-model.js');
  const weights=require('../experiments/tank-roguelite/src/domain/battle/commander-weights.js');
  const scenario={arenaId:'fork',seed:122};
  const field=fixture({...scenario,wave:7,style:'east'}).run;
  function history(style){
    const prior=play(fixture({...scenario,wave:6,style}),()=>0);
    assert.equal(prior.outcome,'cleared');
    return prior.memory;
  }
  function replay(memory,model){
    const s=createHeadlessSession({initialRun:{...field,commander:memory}});
    s.simulation.geometry.commander=commander().createCommander(model);
    // Hold position until just before the second decision, keeping inputs identical.
    for(let i=0;i<34;i++)s.step(.1);
    const {features,order,scores,nextOrder}=s.run.commander;
    assert.ok(scores);
    assert.ok(Math.abs(nextOrder-3.5)<1e-6);
    const {x,y,intent}=s.run.world.enemies.find(e=>e.type==='light' && e.entryLane==='east');
    return {features,order,x,y,intent};
  }
  const east=history('east');
  const pursuit=replay(east);
  const advance=replay(history('home'));
  assert.deepEqual(pursuit.features.slice(0,14),advance.features.slice(0,14));
  assert.notDeepEqual(pursuit.features.slice(14),advance.features.slice(14));

  // Remove the four history connections per neuron in a private copy only.
  const disconnected=structuredClone(weights);
  for(const row of disconnected.hidden)row.fill(0,14,18);
  const control=replay(east,f=>predict(f,disconnected));
  assert.deepEqual(control.features,pursuit.features);
  assert.equal(pursuit.order,2);
  assert.equal(pursuit.intent,'press');
  for(const push of [advance,control]){
    assert.equal(push.order,3);
    assert.equal(push.intent,'advance');
    assert.ok(Math.hypot(push.x-pursuit.x,push.y-pursuit.y)>2);
  }
});
