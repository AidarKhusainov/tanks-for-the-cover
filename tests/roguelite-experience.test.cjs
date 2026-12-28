'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('./load-core.cjs');
const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
function kill({timer=true,last=false,seed=1,scrap=8,miniBoss=false}={}){
 const s=createSession({core,seed}),r=s.run,w=r.world;
 r.scrap=scrap;
 s.action('start-wave');
 r.xp=49;
 w.duration=timer?90:0;
 w.queue=last?[]:[{at:6,type:'light',lane:'west',id:'later'}];
 w.enemies=[{id:'hit',kind:'enemy',side:'enemy',lane:'west',type:'light',entry:{axis:'y',end:w.base.y,sign:1,lip:w.base.y},angle:0,x:w.base.x,y:w.base.y-2,r:.4,alive:true,hp:1,maxHp:20}];
 if(miniBoss)Object.assign(w.enemies[0],{type:'heavy',miniBoss:true,weaponType:'cannon'});
 w.projectiles=[{id:'test',x:w.base.x,y:w.base.y-1.5,dx:0,dy:-1,speed:20,remaining:3,damage:9,excludeIds:['base'],
  source:{side:'player',ownerId:'player',mountId:'base',weaponType:'cannon',weaponId:w.player.weaponId,origin:{x:w.base.x,y:w.base.y}}}];
 s.step(.2);
 return s;
}
test('timed ally kill freezes the whole simulation until one free upgrade is selected',()=>{
 const s=kill(),r=s.run;
 assert.equal(r.xp,50);assert.equal(r.paused,true);assert.ok(r.world.waveTime<.2);
 assert.deepEqual(r.levelOffers.map(c=>c.kind),['vehicle','weapon','blueprint']);
 const before=JSON.stringify(r),card=r.levelOffers[1];
 for(const action of ['resume','hangar','start-wave','undo','workshop'])assert.equal(s.action(action).ok,false);
 assert.equal(s.action('level-upgrade',{id:'other'}).ok,false);
 s.step(.2,{fire:true});assert.equal(JSON.stringify(r),before);
 assert.ok(s.action('level-upgrade',card).ok);assert.equal(card.cost,0);assert.equal(r.scrap,8);
 assert.deepEqual(r.weapons[r.world.player.weaponId].upgrades,[card.id]);
 assert.equal(r.levelOffers,null);assert.equal(r.paused,false);
 assert.equal(s.action('level-upgrade',card).ok,false);assert.equal(s.exportJournal().events.filter(e=>e.type==='level-upgrade').length,1);
 const elapsed=r.time;s.step(.2);assert.ok(r.time>elapsed);
});
test('every level option is usable with no scrap and only the selected target is upgraded',()=>{
 for(const index of [0,1,2]){
  const s=kill({scrap:0}),r=s.run;
  assert.deepEqual(r.levelOffers.map(c=>c.cost),[0,0,0]);
  const card=r.levelOffers[index],gun=r.weapons[r.world.player.weaponId];
  assert.ok(s.action('level-upgrade',card).ok);
  assert.equal(r.scrap,0);
  assert.deepEqual(gun.upgrades,card.kind==='weapon'?[card.id]:[]);
  assert.deepEqual(r.upgrades,card.kind==='weapon'?[]:[card.id]);
  assert.ok(!r.world.base.upgrades?.length);
  assert.equal(r.nextLevel,160);
  assert.equal(r.paused,false);
  assert.equal(s.exportJournal().events.find(e=>e.type==='level-upgrade').cost,0);
  assert.equal(s.action('level-upgrade',card).ok,false);
 }
});
test('the last kill keeps XP and the choice across settlement. No second offer at prep 4',()=>{
 const s=kill({timer:false,last:true}),r=s.run;
 assert.equal(r.xp,54);assert.equal(r.phase,'prep');assert.equal(r.scrap,11);
 const chosen=r.levelOffers[0];
 assert.ok(s.action('level-upgrade',chosen).ok);
 assert.equal(s.view().receipt.spent,0);assert.equal(r.scrap,11);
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
  assert.ok(run.levelOffers.every(c=>c.cost===0));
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
 assert.ok(selectUpgrade(r,{...card,cost:999}).ok);
 assert.equal(card.cost,0);assert.equal(r.scrap,8);
 assert.deepEqual(r.weapons[p.secondaryWeaponId].upgrades,[card.id]);
});
test('free level-up is separate from wave receipts, installation history and next attempt',()=>{
 const s=kill({timer:false}),r=s.run;
 const card=r.levelOffers[0];s.action('level-upgrade',card);
 r.world.queue=[];r.world.projectiles=[];s.step(.1);
 assert.equal(s.view().receipt.scrap,3);assert.equal(s.view().receipt.spent,0);
 assert.equal(s.action('undo').ok,false);
 assert.equal(r.scrap,11);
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

const {battleStatus,levelPanel}=require('../experiments/tank-roguelite/src/ui/level.js');
const plain=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
test('a level choice confirms the trophy from this wave during battle and after settlement only',()=>{
 for(const last of [false,true]){
  const r=kill({timer:false,last,miniBoss:true}).run;
  const text=plain(levelPanel(r));
  assert.match(text,/Трофей волны — «Пушка»/);
  assert.match(text,last?/Волна отбита/:/Бой продолжится сразу/);
  if(!last)assert.doesNotMatch(text,/на складе/i);
  r.wave++;
  assert.doesNotMatch(plain(levelPanel(r)),/Трофей/);
 }
});
test('experience stays relative to the current level during both preparation and battle',()=>{
 const r=kill({timer:false,last:true}).run;
 const prep=plain(battleStatus(r));
 assert.match(prep,/Ур\. 2 Опыт 4\s*\/\s*110/);
 assert.doesNotMatch(prep,/Лом/);
 r.phase='battle';r.world.duration=90;
 const combat=plain(battleStatus(r));
 assert.match(combat,/Ур\. 2 Опыт 4\s*\/\s*110/);
 assert.match(combat,/Лом 11/);
 assert.doesNotMatch(combat,/1 опыт за танк/);
});
test('level cards identify both shields, distinguish an immediate upgrade from a later installation and announce resumption once',()=>{
 const r=kill({seed:2}).run;
 assert.equal(r.levelOffers[0].id,'shield');
 assert.equal(r.levelOffers[2].id,'base-shield');
 const text=plain(levelPanel(r));
 assert.match(text,/Щит танка.*Улучшить танк.*Чертёж щита штаба.*Установка.*8.*Изучить/i);
 assert.equal(text.match(/Бой продолжится сразу/g)?.length,1);
 assert.doesNotMatch(text,/Останется|Действует сразу/);
 r.scrap=1;
 assert.equal(plain(levelPanel(r)),text);
 assert.doesNotMatch(levelPanel(r),/ disabled|Не хватает|Установить за/);
 const waiting=kill({timer:false,last:true,seed:1}).run;
 assert.match(plain(levelPanel(waiting)),/Только для новых полей/);
 assert.doesNotMatch(plain(levelPanel(waiting)),/Бой продолжится/);
});
test('level four offers all three choices with four or zero scrap. Only the repair crew installation costs nine',()=>{
 for(const scrap of [0,4]){
  const {run:r}=createSession({core,seed:41});
  Object.assign(r,{phase:'battle',vehicle:'hover',wave:7,level:3,xp:269,nextLevel:270,scrap});
  awardExperience(r,{enemyType:'light'});
  assert.deepEqual(r.levelOffers.map(c=>c.id),['drive','loader','base-repair']);
  const text=plain(levelPanel(r));
  assert.match(text,/Скорость движения \+12%.*Улучшить танк/);
  assert.match(text,/0,42 → 0,35 с.*Улучшить орудие/);
  assert.match(text,/Ремонтная бригада.*70%.*Установка.*9.*Изучить/);
  assert.doesNotMatch(levelPanel(r),/ disabled|Не хватает|Установить за/);
  for(const choice of r.levelOffers){
   const copy=structuredClone(r);
   assert.ok(selectUpgrade(copy,choice).ok);
   assert.equal(copy.scrap,scrap);
  }
  assert.ok(selectUpgrade(r,r.levelOffers[2]).ok);
  assert.ok(r.upgrades.includes('base-repair'));
  assert.ok(!r.world.base.upgrades?.includes('base-repair'));
  const {command,undo}=require('../experiments/tank-roguelite/src/domain/run/workshop.js');
  r.phase='prep';
  const install={type:'install',pointId:'base',upgradeId:'base-repair'};
  assert.equal(command(r,install).reason,'insufficient-scrap');
  assert.equal(r.scrap,scrap);
  r.scrap=9;
  assert.equal(command(r,install).cost,9);
  assert.equal(r.scrap,0);
  assert.ok(undo(r).ok);
  assert.equal(r.scrap,9);
  assert.ok(r.upgrades.includes('base-repair'));
  assert.ok(!r.world.base.upgrades?.includes('base-repair'));
 }
});
