'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');

function preparation(arenaId='fork',position={x:12,y:11}) {
  const session=createHeadlessSession({arenaId});
  Object.assign(session.run,{scrap:1,phase:'prep'});
  const hull={id:'donor',kind:'wreck',type:'medium',...position,r:.45,hp:45,maxHp:45};
  session.run.world.wrecks=[hull];
  session.run.world.enemies=[];
  return {session,hull,build:{type:'build',kind:'barricade',wreckId:hull.id}};
}

test('one scrap buys a 190 HP center on the donor and undo restores the entire preparation',()=>{
  for(const [arenaId,position] of [['fork',{x:12,y:11}],['courtyard',{x:12,y:11}],['fork-large',{x:24,y:22}]]) {
    const {session,hull,build}=preparation(arenaId,position);
    const before=JSON.parse(JSON.stringify(session.run));
    const preview=session.preview(build);
    assert.equal(preview.ok,true,arenaId);
    assert.equal(preview.cost,1);
    assert.deepEqual(session.run,before);
    const paid=session.action('workshop',{command:build});
    assert.equal(paid.ok,true);
    const [center]=session.run.world.emplacements;
    assert.deepEqual([center.x,center.y,center.r,center.hp],[hull.x,hull.y,hull.r,190]);
    assert.equal(session.run.scrap,0);
    assert.equal(session.run.world.wrecks.length,0);
    const [left,right]=center.sections;
    assert.ok(Math.abs(right.x+right.w-left.x-2.7)<1e-9);
    assert.ok([left,right].every(section=>Math.abs(section.h-1.8)<1e-9));
    const remove={type:'dismantle',pointId:center.id};
    assert.equal(session.action('workshop',{command:remove}).ok,true);
    assert.equal(session.run.world.emplacements.length,0);
    assert.equal(session.run.scrap,0);
    assert.equal(session.action('undo').ok,true);
    assert.deepEqual(session.run.world.emplacements,[center]);
    assert.equal(session.action('undo').ok,true);
    assert.deepEqual(session.run,before);
  }
});

test('wall and field edges clip oriented sections at the first solid boundary',()=>{
  const {session,hull,build}=preparation('fork',{x:10.5,y:6.96});
  const command={...build,orientation:90,distribution:'negative'};
  assert.equal(session.action('workshop',{command}).ok,true);
  const [center]=session.run.world.emplacements;
  assert.equal(center.orientation,90);
  assert.equal(center.distribution,'negative');
  assert.equal(center.sections.length,1);
  const [section]=center.sections;
  assert.ok(Math.abs(section.x-(hull.x-.9))<1e-9);
  assert.ok(Math.abs(section.y-6.5)<1e-9);
  assert.ok(Math.abs(section.y+section.h-(hull.y-hull.r))<1e-9);

  const edge=preparation('fork',{x:.95,y:6.9});
  const result=edge.session.action('workshop',{command:{...edge.build,distribution:'negative'}});
  assert.equal(result.ok,true);
  assert.equal(edge.session.run.world.emplacements[0].sections.length,1);
  assert.equal(edge.session.run.world.emplacements[0].sections[0].x,0);
});

test('blocked niche warns before purchase while purchase and wave launch remain available',()=>{
  const {session,build}=preparation('fork',{x:15.27,y:14.55});
  session.run.world.emplacements.push(...[13.67,16.87].map((x,index)=>({
    id:`wall-${index}`,kind:'point',x,y:14.55,r:.45,hp:100,maxHp:100,side:'player',upgrades:[]
  })));
  const preview=session.preview(build);
  assert.equal(preview.ok,true);
  assert.equal(preview.warning,'last-exit-blocked');
  assert.deepEqual(preview.access.map(({kind,points})=>[kind,points.length]),[['current',0],['niche',0]]);
  assert.equal(session.action('workshop',{command:build}).warning,'last-exit-blocked');
  assert.equal(session.action('start-wave').ok,true);
});

test('a blockade around the current position warns separately from an open niche',()=>{
  const {session,build}=preparation('fork',{x:13.32,y:11});
  const {world}=session.run;
  Object.assign(world.player,{x:12,y:11});
  for(let i=1;i<6;i++) {
    const angle=i*Math.PI/3;
    world.emplacements.push({id:`wall-${i}`,kind:'point',x:12+1.32*Math.cos(angle),y:11+1.32*Math.sin(angle),
      r:.45,hp:100,maxHp:100,side:'player',upgrades:[]});
  }
  const preview=session.preview(build);
  assert.equal(preview.ok,true);
  assert.equal(preview.warning,'last-exit-blocked');
  assert.equal(preview.access.find(route=>route.kind==='current').points.length,0);
  assert.ok(preview.access.find(route=>route.kind==='niche').points.length>1);
});

test('weapons and mines work through sections and the hard center blocks both sides',()=>{
  const {canReachTarget,applyDamage,fireWeapon,stepProjectiles}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const {activeSections}=require('../experiments/tank-roguelite/src/domain/battle/barricades.js');
  for(const type of ['cannon','flame','tesla']) {
    const {session,build}=preparation();
    const {run,simulation:{geometry}}=session;
    assert.ok(session.action('workshop',{command:build}).ok);
    run.world.wrecks.push({id:'mine-donor',kind:'wreck',type:'medium',x:13.18,y:11,r:.45,hp:45,maxHp:45});
    run.scrap=3;
    assert.ok(session.action('workshop',{command:{type:'build',kind:'mine',wreckId:'mine-donor'}}).ok);
    const [center]=run.world.emplacements;
    assert.equal(run.world.mines.length,1);
    assert.equal(activeSections(run).length,2);
    run.phase='battle';
    const {player}=run.world;
    Object.assign(player,{x:12,y:9.8,cooldown:0});
    run.weapons[player.weaponId].type=type;
    const enemy={id:'enemy',kind:'enemy',side:'enemy',type:'heavy',weaponType:type,x:12,y:12.2,r:.45,hp:125,alive:true};
    run.world.enemies.push(enemy);
    for(const [shooter,target] of [[player,enemy],[enemy,player]])assert.ok(!canReachTarget(run,shooter,target,geometry),type);
    player.x=13.18;
    enemy.x=13.18;
    for(const [shooter,target] of [[player,enemy],[enemy,player]])assert.ok(canReachTarget(run,shooter,target,geometry),type);
    assert.ok(fireWeapon(run,player,enemy,geometry,()=>{}),type);
    stepProjectiles(run,1,geometry,()=>{});
    assert.ok(enemy.hp<125,type);
    applyDamage(run,center,190,{side:'enemy',mountId:enemy.id,weaponType:'cannon'},geometry,()=>{});
    assert.deepEqual(activeSections(run),[]);
    assert.equal(run.world.mines.length,1);
  }
});

test('sections use actual tank radius, ignore heavies and merge contiguous contact',()=>{
  const {slowIntervals,slowsAt,activeSections}=require('../experiments/tank-roguelite/src/domain/battle/barricades.js');
  const sections=[{x:2,y:4,w:1,h:2},{x:3,y:4,w:1,h:2}];
  assert.deepEqual(slowIntervals(sections,.5,{x:0,y:5},{x:5,y:5}),[[.3,.9]]);
  assert.deepEqual(slowIntervals(sections,.5,{x:0,y:3.5},{x:5,y:3.5}),[]);
  assert.deepEqual(slowIntervals(sections,.5,{x:2.5,y:5},{x:2.5,y:5}),[[0,1]]);
  const center={kind:'barricade',hp:190,sections};
  const run={world:{emplacements:[center]}};
  const actor={kind:'enemy',x:1.7,y:3.7,r:.45};
  for(const type of ['light','medium','sapper'])assert.ok(slowsAt(run,{...actor,type}));
  for(const type of ['heavy','boss','tracks'])assert.ok(!slowsAt(run,{...actor,type}));
  assert.ok(!slowsAt(run,{...actor,x:1.65,y:3.65,type:'light'}));
  center.hp=0;
  assert.deepEqual(activeSections(run),[]);
  assert.ok(!slowsAt(run,{...actor,type:'light'}));
});

test('a pocket past the niche mouth does not count as a way out to the battlefield',()=>{
  const {session,build}=preparation('fork',{x:15,y:13.1});
  const {run}=session;
  const {world}=run;
  Object.assign(world.player,{x:18,y:12});
  world.emplacements=[13.4,16.6].map((x,i)=>({
    id:'niche-side-'+i,kind:'barricade',side:'player',x,y:13.55,r:.45,hp:190,sections:[]
  }));
  const geometry=session.simulation.geometry,spawn={...world.player,...geometry.arena.playerStart};
  assert.ok(geometry.path(run,spawn,world.base,{ignoreWrecks:true}));
  const preview=session.preview(build);
  assert.equal(preview.ok,true);
  assert.equal(preview.access.find(route=>route.kind==='niche').points.length,0,'the vehicle can reach a pocket just past the mouth, but the battlefield is cut off');
  assert.ok(preview.access.find(route=>route.kind==='current').points.length>1,'the current position has an independent route to HQ');
  assert.equal(preview.warning,'last-exit-blocked');
  assert.equal(session.action('workshop',{command:build}).warning,'last-exit-blocked');
  assert.equal(session.action('start-wave').ok,true);
});

test('niche access remains open on a genuinely passable narrow exit',()=>{
  const {session,build}=preparation('fork',{x:15,y:12.70});
  const {world}=session.run;
  Object.assign(world.player,{x:18,y:12});
  world.emplacements=[13.4,16.6].map((x,i)=>({
    id:'niche-side-'+i,kind:'barricade',side:'player',x,y:13.55,r:.45,hp:190,sections:[]
  }));
  const preview=session.preview(build);
  assert.equal(preview.ok,true);
  assert.ok(preview.access.find(route=>route.kind==='niche').points.length>1);
  assert.equal(preview.warning,null);
});

test('a separately sealed HQ does not make an open niche report a blocked exit',()=>{
  const {session,build}=preparation('fork',{x:19,y:11});
  const {run}=session,{world}=run;
  const existing=Array.from({length:8},(_,i)=>{
    const a=i*Math.PI/4;
    return {id:'hq-seal-'+i,kind:'barricade',side:'player',x:world.base.x+1.9*Math.cos(a),
      y:world.base.y+1.9*Math.sin(a),r:.45,hp:190,sections:[]};
  });
  world.emplacements=existing;
  Object.assign(world.player,{x:18,y:12});
  const preview=session.preview(build);
  assert.equal(preview.ok,true);
  assert.equal(preview.access.find(route=>route.kind==='current').points.length,0);
  assert.ok(preview.access.find(route=>route.kind==='niche').points.length>1);
});
