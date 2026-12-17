'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {makeRun,enemy,makeGeometry}=require('./roguelite-battle-utils.cjs');
const {drawWorld}=require('../experiments/tank-roguelite/src/ui/board.js');
const {targetMarkup,objectsFor,nearbyMines}=require('../experiments/tank-roguelite/src/ui/map.js');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const {ENEMIES,BATTLE}=require('../experiments/tank-roguelite/src/content/vehicles.js');
const {DEFENSES}=require('../experiments/tank-roguelite/src/content/economy.js');
const {stepMines}=require('../experiments/tank-roguelite/src/domain/battle/defenses.js');

function field(x=10,y=10){
  return {id:'field',kind:'mine',x,y,...DEFENSES.mine};
}

test('swept mine contact counts the tangent once and ignores near misses',()=>{
  for(const type of ['medium','boss']){
    const run=makeRun(),mine=field(),events=[];
    run.world.mines.push(mine);
    const actor=enemy({type,r:ENEMIES[type].r,hp:500,maxHp:500});
    const edge=mine.y+(mine.r+actor.r);
    const enter=(x,y)=>{
      const previous={x:actor.x,y:actor.y};
      Object.assign(actor,{x,y});
      return stepMines(run,actor,previous,makeGeometry(),type=>events.push(type));
    };
    actor.x=7;actor.y=edge+1e-5;
    assert.equal(enter(13,edge+1e-5),false);
    assert.equal(enter(13,edge),false);
    assert.equal(enter(10,edge),true);
    assert.equal(enter(10,edge),false);
    assert.equal(enter(7,edge),false);
    assert.equal(enter(13,edge),type!=='boss','same field interrupts the boss only once');
    assert.equal(mine.charges,1);
    assert.equal(actor.hp,500-2*DEFENSES.mine.damage);
    assert.equal(events.filter(type=>type==='mine-triggered').length,2);
    assert.deepEqual(run.world.effects.map(fx=>fx.kind),['mine','mine']);
  }
});

test('mine markers and detonation stay beneath wrecks, fortifications, tanks and the boss',()=>{
  const run=makeRun(),w=run.world;
  w.mines.push(field());
  w.wrecks.push({id:'hull',x:10,y:10,r:.45,hp:50,maxHp:50});
  w.emplacements.push({id:'bar',kind:'barricade',x:10,y:10,r:.45,hp:50,maxHp:50});
  w.effects.push({kind:'mine',x:10,y:10,ttl:.16});
  w.enemies.push(enemy({x:10,y:10}),enemy({type:'boss',x:10,y:10,r:ENEMIES.boss.r}));
  Object.assign(w.player,{x:10,y:10});
  const colors=[];
  const c=new Proxy({fillRect(){colors.push(this.fillStyle);},fill(){colors.push(this.fillStyle);}},
    {get(target,k){return target[k]??(()=>{});}});
  drawWorld(c,run);
  const firstWreck=colors.indexOf('#302d32');
  assert.ok(firstWreck>=0);
  assert.equal(colors.filter(value=>value==='#ea6c28').length,3);
  assert.ok(colors.includes('#ffdb69'));
  for(const color of ['#ea6c28','#ffdb69'])assert.ok(colors.lastIndexOf(color)<firstWreck);
  assert.ok(!colors.includes('#314654'));
});

test('map hit order matches the ground layer when a new wreck or player covers the mine',()=>{
  const run=makeRun(),w=run.world;
  run.phase='prep';
  w.mines.push(field());
  w.wrecks.push({id:'hull',type:'medium',x:10,y:10,r:.45,hp:50,maxHp:50});
  Object.assign(w.player,{x:10,y:10});
  const items=objectsFor({run,arena:ARENAS.fork}),markup=targetMarkup(items,ARENAS.fork);
  for(const id of ['player','hull']){
    assert.ok(markup.indexOf('data-object="field"')<markup.indexOf('data-object="'+id+'"'));
    assert.match(nearbyMines(items,id),/data-object="field"/);
  }
  assert.equal(nearbyMines(items,'base'),'');
  assert.equal(nearbyMines(items,'field'),'');
  assert.match(markup,/Мины.*3 из 3/);
});

test('the boss draws the hull and turret independently, with working tracks, recoil and braking',()=>{
  const {tank}=require('../experiments/tank-roguelite/src/ui/sprites.js');
  const run=makeRun();run.world.time=5;
  const boss=enemy({type:'boss',r:ENEMIES.boss.r,bodyAngle:1.13,angle:2.55,trackDistance:0,driveSpeed:2});
  function frame(overrides){
    const ops=[];
    const c=new Proxy({},{get(target,k){return (...args)=>ops.push([k,...args]);}});
    tank(c,{...boss,...overrides},run);
    return ops;
  }
  const moving=frame({});
  for(const a of [boss.bodyAngle,boss.angle])assert.ok(moving.some(([key,v])=>key==='rotate'&&v===a));
  for(const change of [{trackDistance:.09},{lastFiredAt:4.96},{bossPhase:'warning'},{bossPhase:'pause',driveSpeed:0}]){
    assert.notDeepEqual(frame(change),moving);
  }
  const tracks=bodyAngle=>frame({bodyAngle,driveSpeed:0}).filter(([op])=>op==='fillRect');
  assert.notDeepEqual(tracks(0),tracks(.2));
  const stopped={bossPhase:'pause',driveSpeed:0,phaseTime:BATTLE.boss.pauseSeconds};
  assert.notDeepEqual(frame(stopped),frame({...stopped,phaseTime:.15}));
});
