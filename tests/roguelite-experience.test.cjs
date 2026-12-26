'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('./load-core.cjs');
const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
function kill({timer=true,last=false,seed=1,scrap=8}={}){
 const s=createSession({core,seed}),r=s.run,w=r.world;
 r.scrap=scrap;
 s.action('start-wave');
 r.xp=49;
 w.duration=timer?90:0;
 w.queue=last?[]:[{at:6,type:'light',lane:'west',id:'later'}];
 w.enemies=[{id:'hit',kind:'enemy',side:'enemy',lane:'west',type:'light',entry:{axis:'y',end:w.base.y,sign:1,lip:w.base.y},angle:0,x:w.base.x,y:w.base.y-2,r:.4,alive:true,hp:1,maxHp:20}];
 w.projectiles=[{id:'test',x:w.base.x,y:w.base.y-1.5,dx:0,dy:-1,speed:20,remaining:3,damage:9,excludeIds:['base'],
  source:{side:'player',ownerId:'player',mountId:'base',weaponType:'cannon',weaponId:w.player.weaponId,origin:{x:w.base.x,y:w.base.y}}}];
 s.step(.2);
 return s;
}
test('timed ally kill freezes the whole simulation until one affordable card is paid for',()=>{
 const s=kill(),r=s.run;
 assert.equal(r.xp,50);assert.equal(r.paused,true);assert.ok(r.world.waveTime<.2);
 assert.deepEqual(r.levelOffers.map(c=>c.kind),['vehicle','weapon','blueprint']);
 const before=JSON.stringify(r),card=r.levelOffers[1];
 for(const action of ['resume','hangar','start-wave','undo','workshop'])assert.equal(s.action(action).ok,false);
 assert.equal(s.action('level-upgrade',{id:'other'}).ok,false);
 s.step(.2,{fire:true});assert.equal(JSON.stringify(r),before);
 assert.ok(s.action('level-upgrade',card).ok);assert.equal(r.scrap,8-card.cost);
 assert.deepEqual(r.weapons[r.world.player.weaponId].upgrades,[card.id]);
 assert.equal(r.levelOffers,null);assert.equal(r.paused,false);
 assert.equal(s.action('level-upgrade',card).ok,false);assert.equal(s.exportJournal().events.filter(e=>e.type==='level-upgrade').length,1);
 const elapsed=r.time;s.step(.2);assert.ok(r.time>elapsed);
});
test('no scrap is never a dead end, blueprints are free and do not retrofit defenses',()=>{
 const s=kill({scrap:0}),r=s.run;
 const [vehicle,,blueprint]=r.levelOffers;
 assert.equal(s.action('level-upgrade',vehicle).ok,false);
 assert.ok(s.action('level-upgrade',blueprint).ok);
 assert.equal(r.scrap,0);assert.deepEqual(r.upgrades,[blueprint.id]);assert.ok(!r.world.base.upgrades?.length);
 assert.equal(r.nextLevel,160);
});
test('the last kill keeps XP and the choice across settlement. No second offer at prep 4',()=>{
 const s=kill({timer:false,last:true}),r=s.run;
 assert.equal(r.xp,54);assert.equal(r.phase,'prep');assert.equal(r.scrap,11);
 const chosen=r.levelOffers[0];
 assert.ok(s.action('level-upgrade',chosen).ok);
 assert.equal(s.view().receipt.spent,chosen.cost);
 assert.equal(s.view().receipt.scrap,3);
 for(let i=0;i<2;i++){assert.ok(s.action('start-wave').ok);r.world.queue=[];s.step(.1);}
 assert.equal(r.wave,4);assert.ok(r.upgradeChosen);assert.deepEqual(r.upgradeOffers,[]);
});
const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
const {awardExperience,selectUpgrade}=require('../experiments/tank-roguelite/src/domain/run/experience.js');
test('mini-boss XP, exclusions and deterministic alternatives after exhausting a chassis',()=>{
 const r=createRun({id:7});r.phase='battle';r.xp=10;
 awardExperience(r,{enemyType:'sapper'});assert.equal(r.xp,10);
 r.wave=15;awardExperience(r,{enemyType:'light'});assert.equal(r.xp,10);
 r.wave=5;r.upgrades=['plating','shield','drive','regen'];
 const copy=structuredClone(r);
 for(const run of [r,copy]){
  awardExperience(run,{enemyType:'heavy',miniBoss:true});
  assert.equal(run.xp,50);assert.equal(run.levelOffers.length,3);
  assert.equal(new Set(run.levelOffers.map(c=>c.id)).size,3);
  assert.ok(run.levelOffers.some(c=>c.cost===0));
  assert.ok(!run.levelOffers.some(c=>c.kind==='vehicle'));
 }
 assert.deepEqual(r.levelOffers,copy.levelOffers);
 for(const mode of ['training','diagnostic']){
  const other=createRun({id:8,mode});other.phase='battle';
  awardExperience(other,{enemyType:'heavy',miniBoss:true});assert.equal(other.xp,0);
 }
});
test('a second barrel with the same weapon gets its own upgrades. Stale choices cannot spend scrap',()=>{
 const r=createRun({id:1,vehicle:'spider',weaponType:'cannon',secondaryWeaponType:'cannon'});
 const p=r.world.player;
 r.phase='battle';r.scrap=8;r.xp=49;
 r.weapons[p.weaponId].upgrades=['range','cumulative','loader','guidance'];
 awardExperience(r,{enemyType:'medium'});
 const card=r.levelOffers[1];assert.equal(card.weaponId,p.secondaryWeaponId);
 assert.equal(selectUpgrade(r,{...card,level:1}).ok,false);
 assert.equal(selectUpgrade(r,{...card,weaponId:p.weaponId}).ok,false);
 assert.equal(r.scrap,8);
 assert.ok(selectUpgrade(r,{...card,cost:0}).ok);
 assert.equal(r.scrap,8-card.cost);
 assert.deepEqual(r.weapons[p.secondaryWeaponId].upgrades,[card.id]);
});
test('paid level-up is separate from wave receipts, installation history and next attempt',()=>{
 const s=kill({timer:false}),r=s.run;
 const card=r.levelOffers[0];s.action('level-upgrade',card);
 r.world.queue=[];r.world.projectiles=[];s.step(.1);
 assert.equal(s.view().receipt.scrap,3);assert.equal(s.view().receipt.spent,card.cost);
 assert.equal(s.action('undo').ok,false);
 assert.equal(r.scrap,11-card.cost);
 s.action('start-wave');r.world.base.hp=0;s.step(.01);
 assert.ok(s.action('retry').ok);
 assert.equal(s.run.xp,0);assert.equal(s.run.level,1);assert.deepEqual(s.run.upgrades,[]);
});
test('both barrels see the same unobstructed sector when swapped between spider slots',()=>{
 const s=createSession({core});
 s.action('hangar');s.action('start-run',{vehicle:'spider',weaponType:'mg',secondaryWeaponType:'mg'});
 const r=s.run;r.phase='prep';
 const preview=s.preview({type:'swap',target:{kind:'secondary'},weaponId:r.world.player.weaponId});
 assert.ok(preview.ok);
 const [primary,secondary]=preview.sectors;
 assert.ok(primary.points.some(p=>p.y!==primary.y));
 assert.deepEqual(secondary.points,primary.points);
});
test('holding a machine gun cannot keep an empty wave alive by replacing in-flight rounds',()=>{
 const s=createSession({core});s.action('hangar');s.action('start-run',{weaponType:'mg'});
 s.action('start-wave');
 const r=s.run,w=r.world,p=w.player;
 w.queue=[];w.enemies=[];
 w.projectiles=[{id:'last',x:p.x,y:p.y,dx:0,dy:-1,speed:30,remaining:5,damage:4,excludeIds:['player'],source:{side:'player',weaponType:'mg',mountId:'player'}}];
 s.step(.02,{fire:true});assert.equal(r.phase,'battle');
 for(let i=0;i<20&&r.phase==='battle';i++)s.step(.1,{fire:true,aimX:p.x,aimY:p.y-4});
 assert.equal(r.phase,'prep');assert.equal(w.projectiles.length,0);
});
test('Tesla on empty finishes reloading the new five-shot battery',()=>{
 const {createSimulation}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
 const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
 const sim=createSimulation(core,ARENAS.fork);
 const r=createRun({id:1,weaponType:'tesla',seed:10}),p=r.world.player,gun=r.weapons[p.weaponId];
 r.phase='battle';r.scrap=10;r.xp=49;
 r.world.queue=[{id:'late',type:'medium',at:10,lane:'west'}];
 p.cooldown=1;gun.charges=0;
 awardExperience(r,{enemyType:'light'});
 assert.ok(selectUpgrade(r,r.levelOffers.find(c=>c.id==='battery')).ok);
 sim.step(r,1,{});
 assert.equal(gun.charges,5);
});
test('a shared turret drive cannot be sold twice to the Spider',()=>{
 const r=createRun({id:1,vehicle:'spider',weaponType:'cannon',secondaryWeaponType:'flame'}),p=r.world.player;
 r.phase='battle';r.xp=49;
 r.weapons[p.weaponId].upgrades=['range','cumulative','loader','guidance'];
 r.weapons[p.secondaryWeaponId].upgrades=['range','sticky','napalm'];
 awardExperience(r,{enemyType:'medium'});
 assert.ok(!r.levelOffers.some(c=>c.id==='guidance'));
});
