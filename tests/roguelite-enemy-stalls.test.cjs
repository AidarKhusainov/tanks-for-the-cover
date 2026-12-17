'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {makeRun,enemy,makeGeometry,advance}=require('./roguelite-battle-utils.cjs');
const {diagnosticSession,enemyFixture}=require('./roguelite-fixtures.cjs');

test('a flame carrier approaches the HQ center range before spending its pulses',()=>{
  const run=makeRun(),events=[];run.world.player.alive=false;run.world.player.respawn=100;
  run.world.enemies=[enemy({type:'heavy',weaponType:'flame',x:25.25,y:12,hp:125,maxHp:125,cooldown:0})];
  advance(run,4,makeGeometry(),{},events);
  assert.ok(run.world.base.hp<170,'an enemy that can walk closer must damage the HQ');
  assert.ok(events.some(e=>e.type==='base-damaged'));
});

for(const [weaponType,x] of [['cannon',23.5],['tesla',22.8]]) test(`${weaponType} retains a reachable HQ edge beyond its center range`,()=>{
  const run=makeRun(),events=[];run.world.player.alive=false;run.world.player.respawn=100;
  run.world.enemies=[enemy({type:'heavy',weaponType,x,y:12,angle:0,hp:125,maxHp:125,cooldown:0})];
  advance(run,.5,makeGeometry(),{},events);
  assert.ok(run.world.base.hp<170);assert.equal(run.world.enemies[0].x,x,'no needless approach when the projectile already reaches the perimeter');
});

function blocked() {
  const run=makeRun();Object.assign(run.world.player,{x:4.9,y:12});
  run.world.enemies=[enemy({type:'heavy',weaponType:'flame',x:4,y:12,hp:125,maxHp:125,cooldown:0})];
  return run;
}
test('a heavy signals the blockage and then attacks the nearby blocking hostile player',()=>{
  const run=blocked(),events=[],geometry=makeGeometry();
  advance(run,2.4,geometry,{},events);assert.equal(run.world.player.hp,90);
  advance(run,.4,geometry,{},events);
  assert.ok(events.some(e=>e.type==='group-stuck'));
  assert.ok(run.world.player.hp<90,'clearance delay must not become an infinite safe body block');
});
test('a blocked heavy does not attack a player through an intervening wall',()=>{
  const run=blocked(),geometry=makeGeometry();run.world.player.x=4.98;
  geometry.arena.walls.push({x:4.48,y:11,w:.04,h:2});
  advance(run,5,geometry);
  assert.equal(run.world.player.hp,90);
});
test('when the blocking player leaves the route the heavy resumes its HQ approach',()=>{
  const run=blocked(),geometry=makeGeometry();advance(run,2.8,geometry);
  assert.ok(run.world.player.hp<90);
  advance(run,1,geometry,{y:-1});
  const hp=run.world.player.hp,x=run.world.enemies[0].x;
  advance(run,1,geometry);
  assert.ok(run.world.enemies[0].x>x+.4);assert.equal(run.world.player.hp,hp,'no persistent aggro after the local blocker moves away');
});
test('an open lethal HQ shot keeps priority even after a previous stall',()=>{
  const run=makeRun();run.world.base.hp=10;
  Object.assign(run.world.player,{x:26,y:12.5});
  run.world.enemies=[enemy({type:'heavy',x:25,y:12,angle:0,hp:125,maxHp:125,cooldown:0,stuckTime:3})];
  advance(run,.3,makeGeometry());
  assert.equal(run.world.base.hp,0);assert.equal(run.world.player.hp,90);
});

test('the real courtyard flame carrier cannot camp outside HQ damage range',()=>{
  const session=diagnosticSession({arenaId:'courtyard'}),run=session.run,events=[];
  run.phase='battle';run.wave=2;run.world.queue=[];
  run.world.enemies=[enemyFixture({id:'courtyard-stall',x:10.460967033808648,y:12.529126261932591,hp:125,maxHp:125,speed:.78,cooldown:0})];
  for(let i=0;i<50&&!run.result;i++){session.step(.1,{});events.push(...session.drainEvents());}
  assert.ok(events.some(e=>e.type==='base-damaged'));assert.ok(run.world.base.hp<170);
});
test('the real fork carrier stops treating a player body as an invulnerable barrier',()=>{
  const session=diagnosticSession({arenaId:'fork'}),run=session.run,events=[];
  run.phase='battle';run.wave=6;run.world.queue=[];
  Object.assign(run.world.player,{x:6.14,y:8.232});
  run.world.enemies=[enemyFixture({id:'fork-stall',x:5.23,y:8.325,hp:125,maxHp:125,speed:.78,cooldown:0})];
  for(let i=0;i<40&&!run.result;i++){session.step(.1,{});events.push(...session.drainEvents());}
  assert.ok(events.some(e=>e.type==='group-stuck'));
  assert.ok(events.some(e=>e.type==='weapon-hit'&&e.targetId==='player'));
});

function sustainedFire(session,target,last) {
  const run=session.run,player=run.world.player;
  const {WEAPONS}=require('../experiments/tank-roguelite/src/content/weapons.js');
  run.phase='battle';
  run.world.enemies=[target];
  run.world.queue=[];
  const dodges=new Set(),events=[];
  for(let i=0;i<120&&run.phase==='battle';i++){
    // Stationary player leads a moving target, updating the aim every 100 ms.
    const flight=Math.hypot(target.x-player.x,target.y-player.y)/WEAPONS.cannon.speed;
    const aimX=target.x+(target.x-last.x)*flight/.1,aimY=target.y+(target.y-last.y)*flight/.1;
    last={x:target.x,y:target.y};
    session.step(.1,{aimX,aimY,fire:true});
    if(target.dodge)dodges.add(target.dodge.id);
    events.push(...session.drainEvents());
  }
  assert.ok(events.some(e=>e.type==='enemy-killed'&&e.enemyId===target.id&&e.source.mountId===player.id));
  assert.equal(run.phase,'prep','ordinary hits should let the wave finish');
  return dodges;
}

test('a lone light can dodge at range but cannot evade forever instead of closing',()=>{
  const session=diagnosticSession({arenaId:'courtyard'});
  Object.assign(session.run.world.player,{x:8.5,y:8,angle:Math.PI});
  const light=enemyFixture({id:'last-light',type:'light',x:1,y:8,bodyAngle:Math.PI/2,
    hp:30,maxHp:30,speed:1.65,cooldown:0,weaponType:'cannon',carrier:false});
  const dodges=sustainedFire(session,light,{x:light.x,y:light.y});
  assert.ok(dodges.size>=2,'the light can still evade successive shots');
  assert.ok(light.x>2,'the tank must make progress between dodges');
});

test('a medium exiting the east gate of the fork cannot chain dodges in place',()=>{
  const session=diagnosticSession({arenaId:'fork'});
  session.run.wave=5;
  Object.assign(session.run.world.player,{x:20.08,y:9.24,angle:.29});
  const medium=enemyFixture({id:'last-medium',type:'medium',x:27.54,y:10.52,bodyAngle:3.12,angle:Math.PI,
    hp:65,maxHp:65,speed:1.05,driveSpeed:1.05,cooldown:0,weaponType:'cannon',carrier:false});
  medium.contacts={player:{id:'player',weapon:'cannon',at:0,since:-.5}};
  const dodges=sustainedFire(session,medium,{x:medium.x+medium.speed*.1,y:medium.y});
  assert.ok(dodges.size>0,'a medium can still avoid a predicted hit');
});
