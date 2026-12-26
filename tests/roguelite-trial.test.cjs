'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {drawBoard}=require('../experiments/tank-roguelite/src/ui/board.js');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const {canReachTarget}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');

function render(view,trial){
  const labels=[];
  const c=new Proxy({measureText:t=>({width:t.length*.2}),fillText:t=>labels.push(t)},{
    get:(o,k)=>k==='canvas'?null:o[k]||(()=>{})
  });
  const canvas={ownerDocument:{defaultView:{devicePixelRatio:1}},getContext:()=>c,
    getBoundingClientRect:()=>({width:320,height:235})};
  drawBoard(canvas,view,{trial});
  return labels;
}

test('the selected tank replaces the training target only during a trial, without spending a shot',()=>{
  const session=createHeadlessSession(),view=session.view(),entry=view.attack.queue[1];
  const before=structuredClone(view.run);
  assert.ok(render(view).includes('Мишень'));
  const labels=render(view,{entry,aiming:true,elapsed:.6});
  assert.ok(labels.includes('−24'),'damage is printed on impact');
  assert.ok(!labels.includes('Мишень'));
  assert.deepEqual(view.run,before);
  assert.ok(render(view).includes('Мишень'));
  session.action('start-wave');
  assert.ok(!render(session.view(),{entry,aiming:true,elapsed:.6}).includes('−24'));
});

test('trials on every map place a visible, reachable ghost outside the panel and keep clear of water',()=>{
  const {trialFrame}=require('../experiments/tank-roguelite/src/ui/trial.js');
  for(const arenaId of Object.keys(ARENAS)){
    const session=createHeadlessSession({arenaId});
    const {run,arena,attack}=session.view();
    run.phase='prep';run.world.enemies=[];
    for(const type of ['cannon','flame','tesla']){
      run.weapons[run.world.player.weaponId].type=type;
      const view=session.view(),entry=attack.queue[1];
      const bounds={x:0,y:0,w:arena.width,h:arena.height*.45};
      const trial={entry,aiming:true,elapsed:null,bounds};
      const {scene,target,sector}=trialFrame(view,trial);
      assert.equal(target.type,entry.type);
      assert.ok(target.y-target.r>bounds.h);
      assert.ok(session.simulation.geometry.positionFree(run,target,target.x,target.y));
      const world={...scene.world,enemies:[target]};
      assert.ok(canReachTarget({...scene,world},world.player,target,session.simulation.geometry));
      assert.ok(sector.points.length>=32);
      assert.ok(!trialFrame(view,{...trial,aiming:false}).sector);
    }
  }
});

test('trial projectiles and instant weapons use their own timing, upgrades and frontal armour',()=>{
  const {trialFrame}=require('../experiments/tank-roguelite/src/ui/trial.js');
  const session=createHeadlessSession(),view=session.view(),gun=view.run.weapons[view.run.world.player.weaponId];
  const entry={...view.attack.queue[0],type:'heavy',weaponType:'flame',carrier:true,miniHp:235};
  const shot=(elapsed,options={})=>trialFrame(view,{entry,elapsed,...options});
  gun.upgrades=['opening-shot','range'];
  assert.equal(shot(.025).scene.world.projectiles.length,1);
  assert.equal(shot(.025).damage,0);
  assert.equal(shot(.6).target.maxHp,235);
  assert.equal(shot(.6).target.carrier,true);
  assert.equal(shot(.6).sector.range,10);
  assert.ok(Math.abs(shot(.6).damage-38.4)<1e-8);
  assert.equal(shot(.6,{rest:.5}).damage,24);
  gun.upgrades=[];
  assert.ok(Math.abs(shot(.6,{entry:{...entry,type:'boss'}}).damage-2.4)<1e-8);
  for(const [type,damage] of [['tesla',20],['flame',10]]){
    gun.type=type;
    assert.equal(shot(.05).damage,damage);
    assert.ok(shot(.05).scene.world.effects.some(f=>f.kind===type));
  }
  view.run.world.player.weaponId=null;
  assert.equal(shot(.5).aim,null);
  assert.equal(shot(.5).damage,0);
});

test('reusing a trial line never carries a projectile into the next selection or an empty weapon slot',()=>{
  const {trialFrame}=require('../experiments/tank-roguelite/src/ui/trial.js');
  const view=createHeadlessSession().view(),entry=view.attack.queue[0];
  const frame=trialFrame(view,{entry,elapsed:null});
  assert.equal(trialFrame(view,{entry,frame,elapsed:.01,reduced:true}).damage,24);
  assert.equal(trialFrame(view,{entry,frame,elapsed:.01}).scene.world.projectiles.length,1);
  assert.equal(frame.scene.world.projectiles.length,0);
  view.run.world.player.weaponId=null;
  assert.equal(trialFrame(view,{entry,frame,elapsed:null}).aim,null);
});
