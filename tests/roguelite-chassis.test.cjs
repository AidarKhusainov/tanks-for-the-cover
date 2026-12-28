'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('./load-core.cjs');
const { makeGeometry } = require('./roguelite-battle-utils.cjs');
const { createGeometry, createSimulation } = require('../experiments/tank-roguelite/src/adapters/tank-core.js');
const { ARENAS } = require('../experiments/tank-roguelite/src/content/arenas.js');
const { createRun } = require('../experiments/tank-roguelite/src/domain/run/state.js');
const { updatePlayer, killPlayer, vehicleStats } = require('../experiments/tank-roguelite/src/domain/battle/vehicles.js');
const { createProfile, canEquip, applyProfileEvents } = require('../experiments/tank-roguelite/src/domain/profile.js');
const { createProfileStore } = require('../experiments/tank-roguelite/src/adapters/profile-store.js');
const { renderHangar } = require('../experiments/tank-roguelite/src/ui/hangar.js');
const { workshopModel, reasonLabel } = require('../experiments/tank-roguelite/src/ui/model.js');
const { badge, icon } = require('../experiments/tank-roguelite/src/ui/art.js');

const start = (vehicle, options) => createRun({id:'r1', vehicle, ...options});
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-7, a+' != '+b);
function steer(run, seconds, input, geometry=makeGeometry(), fps=60) {
  for(let frame=0; frame<Math.round(fps*seconds); frame++) {
    run.world.time+=1/fps;
    updatePlayer(run,1/fps,input,geometry,()=>{});
  }
  return run.world.player;
}

test('starter loadouts on an existing v2 profile respect both trophy locks and retain records', () => {
  const profile = createProfile();
  for(const vehicle of ['hover','spider']) {
    assert.equal(canEquip(profile,vehicle,'mg'),true);
    assert.equal(canEquip(profile,vehicle,'tesla'),false);
    const run=start(vehicle);
    applyProfileEvents(profile,[{type:'run-result',runId:run.id,mode:'run',confirmed:true,outcome:'lost'}],run);
  }
  assert.equal(canEquip(profile,'spider','cannon','flame'),false);
  assert.equal(canEquip(profile,'spider','mg','mg'),true);
  assert.equal(canEquip(profile,'tracks','mg','flame'),true);
  const storage=new Map();
  const store=()=>createProfileStore({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)});
  assert.equal(store().save(profile).ok,true);
  const after=store().load();
  assert.deepEqual(after,profile);
  assert.deepEqual(Object.keys(after.records),['fork:hover:MM','fork:spider:MM']);
});

test('hangar shows two independent sets of guns only for spider, each with the same locks', () => {
  const view={profile:createProfile(),arenas:Object.values(ARENAS),run:start('tracks')};
  const first=renderHangar(view,{});
  assert.match(first,/name="vehicle" value="hover">/);
  assert.match(first,/name="vehicle" value="spider">/);
  assert.match(first,/name="hangar-weapon" value="mg">/);
  assert.doesNotMatch(first,/hangar-secondary/);
  const html=renderHangar(view,{vehicle:'spider',weaponType:'mg',secondaryWeaponType:'mg'});
  for(const name of ['hangar-weapon','hangar-secondary']) {
    assert.match(html,new RegExp('name="'+name+'" value="mg" checked'));
    assert.match(html,new RegExp('name="'+name+'" value="tesla" disabled'));
  }
  assert.match(html,/воздушн/i);
  assert.match(html,/Пулемёт/);
  assert.match(html,/Паук/);
  for(const id of ['hover','spider','mg']) {
    assert.doesNotMatch(icon(id),/undefined/);
    assert.match(badge(id),/badge/);
  }
});

test('matching guns are separate weapons, including in the workshop', () => {
  const run=start('spider',{weaponType:'cannon',secondaryWeaponType:'cannon'}),p=run.world.player;
  assert.equal(p.hp,60);
  assert.equal(run.world.base.builtin,true);
  assert.notEqual(p.weaponId,p.secondaryWeaponId);
  assert.equal(run.weapons[p.secondaryWeaponId].type,'cannon');
  assert.deepEqual(run.weapons[p.secondaryWeaponId].location,{kind:'secondary'});
  assert.deepEqual(workshopModel(run).mounts.map(m=>m.kind),['tank','secondary','base']);
  assert.equal(workshopModel(run).mounts[1].weapon,run.weapons[p.secondaryWeaponId]);
  assert.equal(reasonLabel('upgrade-not-offered'),'Выберите один из предложенных вариантов.');
  assert.equal(start('spider').weapons['r1:weapon:1'].type,'mg');
  assert.equal(Object.keys(start('hover',{secondaryWeaponType:'cannon'}).weapons).length,1);
});

test('hovercraft coasts 1.47 cells, carries momentum through a turn and has no mud penalty', () => {
  const distances=[];
  for(const surface of ['rough','road']) for(const fps of [30,60,144]) {
    const run=start('hover'),geometry=makeGeometry({surfaceAt:()=>surface});
    const p=steer(run,1,{x:1},geometry,fps);
    assert.equal(p.maxHp,58);
    near(p.speed,4.6);
    const x=p.x;
    steer(run,1,{},geometry,fps);
    near(p.speed,0);
    near(p.x-x,4.6**2/(2*7.2));
    distances.push(p.x);
  }
  for(const x of distances)near(x,distances[0]);
  const run=start('hover'),p=steer(run,1,{x:1}),{x,y}=p;
  steer(run,.2,{y:1});
  assert.ok(p.x>x+.5&&p.y>y&&p.y<y+.5);
  assert.ok(p.speed<4.6);
});

test('only hovercraft can cross open water and solid walls still stop it', () => {
  const arenaId='mill-crossing',geometry=createGeometry(core,ARENAS[arenaId]);
  for(const vehicle of ['hover','spider','wheels','tracks']) {
    const run=start(vehicle,{arenaId}),p=run.world.player;
    Object.assign(p,{x:7,y:8});
    const enemy={id:'enemy',kind:'enemy',r:p.r,x:6,y:8};
    const canCross=vehicle==='hover';
    assert.equal(geometry.positionFree(run,p,7,12),canCross);
    assert.equal(geometry.segmentFree(run,p,p,{x:7,y:16}),canCross);
    assert.equal(geometry.positionFree(run,enemy,6,12),false);
    geometry.move(run,enemy,0,8);
    assert.ok(enemy.y<10);
    geometry.move(run,p,0,8);
    assert.equal(p.y>=16,canCross);
    assert.equal(geometry.positionFree(run,p,17,6),false);
  }
  const run=start('hover',{arenaId}),p=run.world.player;
  Object.assign(p,{x:14,y:6});
  steer(run,1,{x:1},geometry);
  assert.ok(p.x<=16-p.r+1e-5);
  near(p.speed,0);
  steer(run,.2,{x:-1},geometry);
  assert.ok(p.x<15.5);
});

test('drive, plating and either guided weapon change player stats once and survive death', () => {
  const run=start('spider'),p=run.world.player;
  assert.equal(steer(run,1,{x:1}).speed,3.1);
  run.upgrades.push('drive','plating');
  const turn=vehicleStats(run).turretTurnRate;
  run.weapons[p.secondaryWeaponId].upgrades.push('guidance');
  near(vehicleStats(run).turretTurnRate,turn*1.5);
  run.weapons[p.weaponId].upgrades.push('guidance');
  near(vehicleStats(run).turretTurnRate,turn*1.5);
  near(steer(run,1,{x:1}).speed,3.1*1.12);
  p.secondaryCooldown=1;
  killPlayer(run,()=>{});
  steer(run,4,{});
  assert.equal(p.secondaryCooldown,0);
  assert.equal(p.maxHp,60);
  assert.equal(p.hp,p.maxHp);
});

test('repair restores one hit point a second during battle after three seconds out of fire', () => {
  const run=start('tracks'),p=run.world.player;
  p.hp=80;
  run.upgrades.push('regen');
  steer(run,5,{});
  assert.equal(p.hp,80);
  run.phase='battle';
  p.lastAttackSource={at:run.world.time};
  steer(run,3,{});
  assert.equal(p.hp,80);
  steer(run,1,{});
  assert.equal(p.hp,81);
  steer(run,30,{});
  assert.equal(p.hp,p.maxHp);
});

test('level-up interrupts the current simulation step and freezes movement', () => {
  const run=start('tracks'),sim=createSimulation(core,ARENAS[run.arenaId]);
  run.phase='battle';
  run.world.queue=[{id:'first',type:'light',at:0,lane:'west'}];
  sim.step(run,.4,{x:1},type=>{if(type==='enemy-spawned')run.levelOffers=['drive'];});
  near(run.world.time,1/60);
  const copy=JSON.stringify(run);
  sim.step(run,.5,{x:1});
  assert.equal(JSON.stringify(run),copy);
});

test('sprite shows both aim directions, the automatic gun and distinct moving hulls', () => {
  const {tank, headquarters, minefields}=require('../experiments/tank-roguelite/src/ui/sprites.js');
  function render(draw) {
    const commands=[];
    const context=new Proxy({}, {get(obj,name) {
      return obj[name]??(name==='canvas'?null:(...args)=>commands.push([name,...args]));
    }});
    draw(context);
    return commands;
  }
  const run=start('spider',{weaponType:'mg',secondaryWeaponType:'cannon'}),p=run.world.player;
  Object.assign(p,{angle:0,autoAngle:.33,secondaryAngle:.72});
  const paint=()=>render(c=>tank(c,p,run));
  for (const angle of [.33,.72]) assert.ok(paint().some(([op,value])=>op==='rotate'&&value===angle));
  const standing=paint();
  p.trackDistance=.2;
  assert.notDeepEqual(paint(),standing);
  const h=start('hover'),q=h.world.player;
  const still=render(c=>tank(c,q,h));
  Object.assign(q,{vx:3,vy:0,speed:3});
  assert.notDeepEqual(render(c=>tank(c,q,h)),still);
  const base=run.world.base;
  base.angle=.61;
  assert.ok(render(c=>headquarters(c,base,run)).some(([op,value])=>op==='rotate'&&value===base.angle));
  const mine={x:1,y:2,charges:4,maxCharges:4};
  const charges=()=>render(c=>minefields(c,{mines:[mine],effects:[]}));
  const full=charges();
  mine.charges=3;
  assert.notDeepEqual(full,charges());
  const visible=charges();
  mine.upgrades=['mine-camo'];
  assert.notDeepEqual(visible,charges());
});

test('the second barrel follows the practice aim in preparation after automatic fire', () => {
  const run=start('spider'),p=run.world.player;
  run.phase='prep';
  p.autoAngle=1;
  p.secondaryAngle=1;
  updatePlayer(run,.1,{aimX:p.x+1,aimY:p.y},makeGeometry(),()=>{},{preparation:true});
  assert.equal(p.autoAngle,undefined);
  assert.equal(p.secondaryAngle,p.angle);
});

test('plating leaves current and maximum HP alone, then reduces incoming damage after the shield', () => {
  const { selectUpgrade } = require('../experiments/tank-roguelite/src/domain/run/experience.js');
  const { applyDamage } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const run=start('tracks'),p=run.world.player;
  const card={kind:'vehicle',id:'plating',level:1,cost:0};
  Object.assign(run,{phase:'battle',paused:true,levelOffers:[card],scrap:20});
  p.hp=80;
  assert.ok(selectUpgrade(run,card).ok);
  assert.deepEqual([p.hp,p.maxHp],[80,90]);
  run.upgrades.push('shield');
  const hit=(type,damage,target=p)=>applyDamage(run,target,damage,{side:'enemy',weaponType:type},makeGeometry(),()=>{});
  assert.equal(hit('cannon',14),0);
  near(hit('cannon',14),11.9);
  assert.equal(hit('boss-mine',20),17);
  assert.equal(hit('charge',55),46.75);
  near(p.hp,4.35);
  assert.equal(hit('cannon',14,run.world.base),14);
  hit('flame',9);
  assert.equal(p.alive,false);
  steer(run,4,{});
  assert.deepEqual([p.hp,p.maxHp],[90,90]);
  near(hit('charge',55),46.75);
});
