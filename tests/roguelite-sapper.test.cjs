'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {diagnosticSession}=require('./roguelite-fixtures.cjs');
const {DEFENSES}=require('../experiments/tank-roguelite/src/content/economy.js');
const {BATTLE,ENEMIES}=require('../experiments/tank-roguelite/src/content/vehicles.js');
const {applyDamage}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const {stepSapper,callForSapper}=require('../experiments/tank-roguelite/src/domain/battle/sapper.js');
const {signalText,drawBattleSignals}=require('../experiments/tank-roguelite/src/ui/signals.js');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');

function scene(wave=6){
  const s=diagnosticSession(),r=s.run,w=r.world;
  Object.assign(r,{wave,phase:'battle'});
  w.enemies=[];
  w.queue=[{id:'front',lane:'east',at:0,type:'medium'},{id:'rear',lane:'east',at:6,type:'medium'},
    {id:'later',lane:'north',at:28,type:'light'}];
  w.mines=[25.24,24,22.72].map((x,i)=>({id:'m'+i,kind:'mine',side:'player',...DEFENSES.mine,x,y:10.45}));
  const events=[];
  function advance(seconds){
    for(let i=0;i<Math.round(60*seconds)&&!r.result;i++)s.step(1/60);
    events.push(...s.drainEvents());
  }
  return {s,r,w,advance,of:type=>events.filter(e=>e.type===type)};
}

test('a visible concentration draws one unarmed sapper from the caller gate, charging HP for each clearance',()=>{
  const {w,advance,of}=scene();
  advance(21);
  const calls=of('sapper-call'),arrivals=of('enemy-spawned').filter(e=>e.enemyType==='sapper');
  assert.equal(calls.length,1);
  assert.equal(calls[0].enemyId,'front');
  assert.equal(arrivals.length,1);
  const unit=arrivals[0];
  assert.equal(unit.lane,'east');
  assert.ok(unit.battleTime-calls[0].battleTime>=BATTLE.sapper.call+BATTLE.sapper.delay-.02);
  assert.ok(ENEMIES.sapper.speed<ENEMIES.heavy.speed);
  assert.equal(of('shot').filter(e=>e.mountId===unit.enemyId).length,0);
  const cleared=of('sapper-cleared'),hits=of('weapon-hit').filter(e=>e.targetId===unit.enemyId);
  assert.ok(cleared.length>=2);
  assert.equal(hits.length,cleared.length);
  assert.ok(hits.every(hit=>hit.damage<=BATTLE.sapper.cost));
  assert.equal(cleared.length+of('mine-triggered').length+w.mines.reduce((n,m)=>n+m.charges,0),9);
  assert.ok(cleared.slice(1).every((e,i)=>e.battleTime-cleared[i].battleTime>=BATTLE.sapper.cycle-.02));
});

test('destroying the caller cancels a visible call and prevents a replacement on that lane',()=>{
  const {s,r,w,advance,of}=scene();
  advance(.8);
  assert.equal(of('sapper-call').length,1);
  const view={run:r,arena:ARENAS[r.arenaId]},labels=[];
  const ctx=new Proxy({measureText:()=>({width:4}),fillText:(...args)=>labels.push(args)},
    {get:(target,key)=>target[key]||(()=>{})});
  drawBattleSignals(ctx,view);
  assert.ok(labels.some(([label,x])=>/Вызов сапёра через \d,\d с/.test(label)&&x<view.arena.width-2));
  assert.match(signalText(view).join(' '),/Сорвите вызов/);
  const front=w.enemies.find(e=>e.id==='front');
  applyDamage(r,front,999,{side:'player',mountId:'player',weaponType:'cannon'},s.simulation.geometry,()=>{});
  advance(.1);
  drawBattleSignals(ctx,view);
  assert.ok(labels.some(([label])=>label==='Вызов сорван'));
  advance(15);
  assert.equal(of('sapper-cancelled').length,1);
  assert.equal(of('sapper-call').length,1);
  assert.equal(of('enemy-spawned').some(e=>e.enemyType==='sapper'),false);
});

test('calls expire without spawning if the reported mines disappear during the warning',()=>{
  const {w,advance,of}=scene();
  advance(1);
  assert.equal(of('sapper-call').length,1);
  w.mines=[];
  advance(5);
  assert.equal(of('sapper-cancelled').length,1);
  assert.equal(of('enemy-spawned').some(e=>e.enemyType==='sapper'),false);
});

test('no call for an early wave, isolated field, depleted group, distant lane or unseen fields',()=>{
  for(const kind of ['early','one','depleted','other','unseen','camouflaged']){
    const {w,advance,of}=scene(kind==='early'?4:6);
    if(kind==='one')w.mines.length=1;
    if(kind==='depleted')w.mines.forEach(m=>m.charges=1);
    if(kind==='other')w.mines.forEach(m=>m.x-=16);
    if(kind==='unseen')w.mines.forEach(m=>m.y+=5);
    if(kind==='camouflaged')w.mines.forEach(m=>m.upgrades=['mine-camo']);
    advance(3);
    assert.equal(of('sapper-call').length,0,kind);
  }
});

test('a support unit cannot keep a cleared wave alive',()=>{
  const {w,r,advance,of}=scene();
  advance(6);
  assert.ok(of('enemy-spawned').some(e=>e.enemyType==='sapper'));
  w.enemies=w.enemies.filter(e=>e.type==='sapper');
  w.queue=[];w.projectiles=[];
  advance(.1);
  assert.equal(r.phase,'prep');
  assert.equal(w.enemies.length,0);
});

test('the front roller reaches the field even when a wreck stops the hull just short',()=>{
  const {w,r}=scene(),mine=w.mines[0];
  const actor={...ENEMIES.sapper,id:'helper',type:'sapper',side:'enemy',alive:true,
    hp:ENEMIES.sapper.maxHp,fields:[mine.id],x:mine.x+mine.r+ENEMIES.sapper.r+.04,y:mine.y};
  w.enemies=[actor];
  const blocked={path:()=>null};
  stepSapper(r,actor,BATTLE.sapper.cycle,blocked,()=>{});
  assert.equal(mine.charges,DEFENSES.mine.charges-1);
  assert.equal(actor.hp,ENEMIES.sapper.maxHp-BATTLE.sapper.cost);
});

test('one slot for all gates, five charges in view, no call from the boss',()=>{
  const {w,r}=scene(),[near,far]=w.mines;
  const actor={id:'a',entryLane:'east',type:'medium',r:.45,x:28,y:10.45};
  const geo={path:(_,a,b)=>[a,b],visible:(_,a,m)=>m!==far};
  w.mines=[near,far];w.waveTime=1;
  const scan=a=>callForSapper(r,a,1/60,geo,()=>{});
  assert.equal(scan({...actor}),false);
  geo.visible=()=>true;
  near.charges=1;
  assert.equal(scan({...actor}),false);
  near.charges=2;
  assert.equal(scan({...actor,type:'boss'}),false);
  assert.equal(scan({...actor}),true);
  assert.equal(scan({...actor,id:'b',entryLane:'north'}),false);
  assert.deepEqual(w.sapperCalls,['east']);
});

test('sliding against a blocked entrance cannot keep a sapper in the way indefinitely',()=>{
  const {w,r}=scene(),mine=w.mines[0];
  const actor={...ENEMIES.sapper,id:'helper',kind:'enemy',type:'sapper',alive:true,
    hp:135,fields:[mine.id],x:mine.x+3,y:mine.y};
  const geometry={path:()=>[mine],move:(_,unit)=>{unit.x-=.00005;}};
  const events=[];
  for(let i=0;i<200&&actor.alive;i++)stepSapper(r,actor,1/60,geometry,type=>events.push(type));
  assert.deepEqual(events,['sapper-left']);
  assert.equal(actor.alive,false);
  assert.equal(mine.charges,3);
});

test('the third charge destroys a full sapper, earlier damage saves charges, no wreck',()=>{
  for(const [hp,expected] of [[135,3],[90,2],[20,1]]){
    const {w,r,s}=scene(),mine=w.mines[0],events=[];
    const actor={...ENEMIES.sapper,id:'helper',kind:'enemy',type:'sapper',side:'enemy',alive:true,
      hp,fields:[mine.id],x:mine.x+1,y:mine.y};
    w.enemies=[actor];
    for(let i=0;i<4&&actor.alive;i++)stepSapper(r,actor,BATTLE.sapper.cycle,s.simulation.geometry,type=>events.push(type));
    assert.equal(actor.alive,false);
    assert.equal(events.filter(type=>type==='sapper-cleared').length,expected);
    assert.equal(mine.charges,3-expected);
    assert.equal(w.wrecks.length,0);
    assert.equal(events.filter(type=>type==='enemy-killed').length,1);
  }
});
