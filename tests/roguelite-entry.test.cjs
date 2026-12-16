'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {diagnosticSession} = require('./roguelite-fixtures.cjs');
const {createWeapon} = require('../experiments/tank-roguelite/src/domain/run/equipment.js');

function scene(lane, type, arenaId='fork') {
  const s = diagnosticSession({arenaId});
  s.run.phase = 'battle';
  s.run.world.enemies = [];
  s.run.world.queue = [{id:'lead',at:.25,lane,type,carrier:type==='heavy',weaponType:type==='heavy'?'flame':'cannon'}];
  return s;
}

for(const arena of ['fork','courtyard']) for(const [lane,type,axis,sign] of [
  ['west','light','x',1], ['east','medium','x',-1], ['east','heavy','x',-1], ['north','boss','y',1]
]){
  test(`${arena} ${lane} ${type}: continuous physical entry at the scheduled time`,()=>{
    for(const hz of [30,60,144]){
      const s=scene(lane,type,arena), w=s.run.world, g=s.simulation.geometry;
      const depth=o=>sign>0 ? o[axis] : g.arena.width-o[axis];
      s.step(.24);
      assert.equal(w.enemies.length,0);
      s.step(.01);
      const e=w.enemies[0];
      assert.ok(depth(e)<0 && depth(e)+e.r>=0,'the nose crosses the edge first');
      assert.ok(Math.abs((axis==='x'?Math.cos:Math.sin)(e.bodyAngle)-sign)<1e-6);
      const before=JSON.stringify(w);
      s.action('pause');s.step(.2);s.action('resume');
      assert.equal(JSON.stringify(w),before);
      for(let i=0;i<hz && depth(e)<1.45;i++){
        const d=depth(e);
        s.step(1/hz);
        assert.ok(depth(e)>d && depth(e)-d<=5/hz,'no stops or jumps');
        assert.ok(g.positionFree(s.run,e,e.x,e.y));
      }
      assert.ok(depth(e)>=1.45);
      assert.equal(s.drainEvents().filter(ev=>ev.type==='enemy-spawned').length,1);
    }
  });
}

test('a visible entering carrier can be hit and drops exactly one trophy without a chassis',()=>{
  const s=scene('west','heavy'),w=s.run.world;
  Object.assign(w.player,{x:2.8,y:10.5,angle:Math.PI});
  s.step(.25);
  const carrier=w.enemies[0];
  carrier.hp=24;
  s.step(.17,{aimX:0,aimY:10.5,fire:true});
  const events=s.drainEvents(),kill=events.find(e=>e.type==='enemy-killed');
  assert.ok(kill && kill.x<.5 && kill.inGate && !kill.wreck);
  assert.equal(events.filter(e=>e.type==='trophy-secured').length,1);
  assert.equal(w.wrecks.length,0);
});

test('east entrance: small shifts of the recovered hull do not leave a stationary enemy at spawn',()=>{
  for(const offset of [0,.07]){
    const s=scene('east','medium'),r=s.run,w=r.world;
    const gun=createWeapon(r,'flame',{kind:'point',id:'east'});
    const point={id:'east',kind:'point',side:'player',weaponId:gun.id,x:24.763-offset,y:10.57,
      hp:100,maxHp:100,r:.45,cooldown:0};
    w.emplacements.push(point);
    for(let i=0;i<60 && r.phase==='battle';i++)s.step(.1);
    assert.ok(point.hp>0 && w.enemies.length===0,'close placements must both cover the entrance');
  }
});


test('two arrivals cannot overlap at the edge, including while the first hull is only partly visible',()=>{
  const s=scene('west','light'), w=s.run.world;
  w.queue.push({...w.queue[0],id:'rear'});
  s.step(.25);
  assert.equal(w.enemies.length,1);
  assert.equal(w.queue.length,1);
  for(let i=0;i<120;i++){
    s.step(1/60);
    if(w.enemies.length===2){
      const [a,b]=w.enemies;
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.r+b.r-1e-6);
    }
  }
  assert.deepEqual(s.drainEvents().filter(e=>e.type==='enemy-spawned').map(e=>e.enemyId),['lead','rear']);
});

test('blocking the edge forces a side entrance without bypassing the gate',()=>{
  const s=scene('west','medium'),w=s.run.world;
  Object.assign(w.player,{x:.45,y:10.5});
  for(let i=0;i<4;i++)s.step(.25);
  assert.equal(w.enemies.length,0);
  s.step(.25);
  const e=w.enemies[0];
  assert.ok(e && e.x<0 && Math.abs(e.y-10.5)>.9);
  for(let i=0;i<60;i++){
    s.step(1/60);
    assert.ok(Math.hypot(e.x-w.player.x,e.y-w.player.y)>=e.r+w.player.r-1e-6);
  }
  assert.ok(e.x>1);
});

test('the first diversion after entry is a turn, not an instant change of heading',()=>{
  const s=scene('west','light');
  s.step(.25);
  const e=s.run.world.enemies[0];
  for(let i=0;i<42;i++){
    const angle=e.bodyAngle;
    s.step(1/60);
    assert.ok(Math.abs(e.bodyAngle-angle)<=8/60+1e-6);
  }
  assert.ok(Math.abs(e.bodyAngle)>.1);
});

test('a mine at a side entrance interrupts the boss once, then the boss can finish entering',()=>{
  const s=scene('north','boss'),w=s.run.world;
  Object.assign(w.player,{x:15,y:.7});
  const field={id:'mine',kind:'mine',x:16.6,y:.7,r:.85,charges:3,damage:70};
  assert.ok(!s.simulation.geometry.inGate(field.x,field.y));
  w.mines.push(field);
  for(let i=0;i<5;i++)s.step(.25);
  const e=w.enemies[0];
  assert.equal(e.bossPhase,'pause');
  assert.equal(field.charges,2);
  assert.equal(e.hp,e.maxHp-70);
  for(let i=0;i<20;i++)s.step(.25);
  assert.equal(e.entry,undefined);
  assert.ok(e.y>=e.r && s.simulation.geometry.positionFree(s.run,e,e.x,e.y));
  assert.equal(s.drainEvents().filter(event=>event.type==='mine-triggered').length,1);
});

test('Tesla cannot graze a hidden part of the hull outside the board',()=>{
  const s=scene('west','light'), w=s.run.world;
  Object.assign(w.player,{x:2.6,y:10.9,angle:Math.PI});
  s.run.weapons[w.player.weaponId].type='tesla';
  s.step(.24);s.step(.01,{aimX:0,aimY:10.9,fire:true});
  assert.equal(w.enemies[0]?.hp,30);
  assert.notEqual(s.view().aim.kind,'enemy');
});

test('a shell that left the board before arrival cannot hit an incoming tank',()=>{
  const s=scene('west','light'), w=s.run.world;
  Object.assign(w.player,{x:2.6,y:10.5,angle:Math.PI});
  for(let i=1;i<=15;i++)s.step(1/60,{aimX:0,aimY:10.5,fire:i===6});
  assert.equal(w.enemies[0].hp,30);
  assert.equal(w.projectiles.length,0);
});

for (const [lane,type,player,wall] of [
  ['west','medium',[.45,11.22],[.45,8.95]],
  ['north','boss',[15.72,.7],[13.45,1.35]]
]) test(lane+' entrance uses a gap between a barricade and a player camping the edge',()=>{
  const s=scene(lane,type), w=s.run.world;
  Object.assign(w.player,{x:player[0],y:player[1]});
  w.emplacements.push({id:'cover',kind:'barricade',x:wall[0],y:wall[1],side:'player',r:.45,hp:190});
  for(let i=0;i<8;i++)s.step(.25);
  assert.ok(w.enemies.length===1 && !w.queue.length);
  const e=w.enemies[0];
  assert.ok(!e.entry && s.simulation.geometry.positionFree(s.run,e,e.x,e.y));
});

for(const [weapon,y] of [['tesla',10.5],['flame',10.9]]) test(weapon+' cannot hit before the nose moves onto the map',()=>{
  const s=scene('west','light'), w=s.run.world;
  Object.assign(w.player,{x:2.6,y,angle:Math.PI});
  s.run.weapons[w.player.weaponId].type=weapon;
  s.step(.24);s.step(.01,{aimX:0,aimY:y,fire:true});
  assert.equal(w.enemies[0]?.hp,30);
});
