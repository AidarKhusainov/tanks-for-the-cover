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
test('timed ally kill freezes the whole simulation until one affordable card is selected',()=>{
 const s=kill(),r=s.run;
 assert.equal(r.xp,50);assert.equal(r.paused,true);assert.ok(r.world.waveTime<.2);
 assert.deepEqual(r.levelOffers.map(c=>c.kind),['vehicle','weapon','blueprint']);
 const before=JSON.stringify(r),card=r.levelOffers[1];
 for(const action of ['resume','hangar','start-wave','undo','workshop'])assert.equal(s.action(action).ok,false);
 assert.equal(s.action('level-upgrade',{id:'other'}).ok,false);
 s.step(.2,{fire:true});assert.equal(JSON.stringify(r),before);
 assert.ok(s.action('level-upgrade',{...card,cost:0}).ok);assert.equal(card.cost,4);assert.equal(r.scrap,4);
 assert.deepEqual(r.weapons[r.world.player.weaponId].upgrades,[card.id]);
 assert.equal(r.levelOffers,null);assert.equal(r.paused,false);
 assert.equal(s.action('level-upgrade',card).ok,false);assert.equal(r.scrap,4);
 const purchases=s.exportJournal().events.filter(e=>e.type==='level-upgrade');
 assert.deepEqual(purchases.map(e=>[e.id,e.weaponId,e.cost]),[[card.id,card.weaponId,4]]);
 const elapsed=r.time;s.step(.2);assert.ok(r.time>elapsed);
});
test('a forged price cannot bypass insufficient scrap or resume play. A free blueprint always works',()=>{
 const s=kill({scrap:0,seed:2}),r=s.run;
 const [vehicle,weapon,plan]=r.levelOffers;
 assert.equal(plan.installation,8);
 const before=structuredClone(r);
 for(const card of [vehicle,weapon]){
  assert.equal(s.action('level-upgrade',{...card,cost:0}).reason,'Недостаточно лома');
  assert.deepEqual(r,before);
 }
 assert.ok(!s.exportJournal().events.some(e=>e.type==='level-upgrade'));
 assert.ok(s.action('level-upgrade',plan).ok);
 assert.equal(r.scrap,0);assert.equal(r.paused,false);
 assert.deepEqual(r.upgrades,['base-shield']);
 assert.ok(!r.world.base.upgrades?.length);
});
test('each exact balance buys only the chosen upgrade and records the catalogue price',()=>{
 for(const index of [0,1,2]){
  const prices=[6,4,0];
  const s=kill({scrap:prices[index]}),r=s.run;
  assert.deepEqual(r.levelOffers.map(c=>c.cost),prices);
  const card=r.levelOffers[index],gun=r.weapons[r.world.player.weaponId];
  assert.ok(s.action('level-upgrade',card).ok);
  assert.equal(r.scrap,0);
  assert.deepEqual(gun.upgrades,card.kind==='weapon'?[card.id]:[]);
  assert.deepEqual(r.upgrades,card.kind==='weapon'?[]:[card.id]);
  assert.ok(!r.world.base.upgrades?.length);
  assert.equal(r.nextLevel,160);
  assert.equal(r.paused,false);
  assert.equal(s.exportJournal().events.find(e=>e.type==='level-upgrade').cost,prices[index]);
  assert.equal(s.action('level-upgrade',card).ok,false);
 }
});
test('the last kill keeps XP and the choice across settlement. No second offer at prep 4',()=>{
 const s=kill({timer:false,last:true}),r=s.run;
 assert.equal(r.xp,54);assert.equal(r.phase,'prep');assert.equal(r.scrap,11);
 const chosen=r.levelOffers[0];
 assert.ok(s.action('level-upgrade',chosen).ok);
 assert.equal(s.view().receipt.spent,6);assert.equal(r.scrap,5);
 assert.equal(s.action('level-upgrade',chosen).ok,false);
 assert.equal(s.view().receipt.spent,6);
 assert.equal(s.exportJournal().events.find(e=>e.type==='level-upgrade').cost,6);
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
  assert.ok(run.levelOffers.some(c=>c.kind==='blueprint'&&c.cost===0));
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
 assert.ok(card.cost>0);assert.equal(r.scrap,8-card.cost);
 assert.deepEqual(r.weapons[p.secondaryWeaponId].upgrades,[card.id]);
});
test('paid level-up is separate from wave income, installation history and next attempt',()=>{
 const s=kill({timer:false}),r=s.run;
 const card=r.levelOffers[0];s.action('level-upgrade',card);
 r.world.queue=[];r.world.projectiles=[];s.step(.1);
 assert.equal(s.view().receipt.scrap,3);assert.equal(s.view().receipt.spent,6);
 const {receiptLine}=require('../experiments/tank-roguelite/src/ui/layout.js');
 assert.match(plain(receiptLine(s.view().receipt)),/Получено лома \+3 .*Улучшения за уровень −6 .*За лёгкие танки \+1/);
 assert.equal(s.action('undo').ok,false);
 assert.equal(r.scrap,5);
 s.action('start-wave');r.world.base.hp=0;s.step(.01);
 assert.ok(s.action('retry').ok);
 assert.equal(s.run.xp,0);assert.equal(s.run.level,1);assert.deepEqual(s.run.upgrades,[]);
});
test('a last kill can fund a level purchase, and workshop undo never refunds it or loses the upgrade',()=>{
 const s=kill({timer:false,last:true,scrap:2}),r=s.run;
 const [tank,gun]=r.levelOffers;
 assert.equal(r.scrap,5);
 assert.equal(s.action('level-upgrade',tank).ok,false);
 assert.ok(s.action('level-upgrade',gun).ok);
 assert.equal(r.scrap,1);
 r.repairAvailable=5;r.world.base.hp-=5;
 assert.ok(s.action('workshop',{command:{type:'repair',amount:5}}).ok);
 assert.equal(r.scrap,0);
 assert.ok(s.action('undo').ok);
 assert.equal(r.scrap,1);
 assert.deepEqual(r.weapons[gun.weaponId].upgrades,[gun.id]);
 assert.equal(s.view().receipt.spent,4);
 assert.equal(s.action('undo').ok,false);
 assert.equal(r.scrap,1);
});
test('a free blueprint remains available through the maximum XP of every campaign route',()=>{
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 const routes=new Set();
 for(const seed of [0,2,9,30]){
  const r=createRun({seed,id:1});
  r.phase='battle';
  for(r.wave=1;r.wave<15;r.wave++){
   const plan=planWave(r);
   routes.add(JSON.stringify(plan.branches));
   r.world.duration=plan.duration;
   for(const enemy of plan.queue){
    awardExperience(r,{enemyType:enemy.type,miniBoss:!!enemy.miniHp});
    if(!r.levelOffers)continue;
    assert.equal(r.levelOffers.length,3);
    const free=r.levelOffers.find(c=>c.kind==='blueprint'&&c.cost===0);
    assert.ok(free);
    assert.ok(selectUpgrade(r,free).ok);
    assert.equal(r.scrap,0);
   }
  }
  assert.ok(r.level>=7);
 }
 assert.equal(routes.size,4);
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
 assert.match(text,/Лом 8.*Останется 2.*Улучшить танк.*−6/);
 assert.doesNotMatch(text,/Не хватает|Действует сразу/);
 r.scrap=1;
 const poor=levelPanel(r);
 assert.match(plain(poor),/Лом 1.*Не хватает 5.*−6.*Не хватает 4.*−5.*Изучить бесплатно/);
 assert.match(poor,/data-kind="vehicle" disabled/);
 assert.match(poor,/data-kind="weapon" disabled/);
 assert.doesNotMatch(poor,/data-kind="blueprint" disabled/);
 const waiting=kill({timer:false,last:true,seed:1}).run;
 assert.match(plain(levelPanel(waiting)),/Только для новых полей/);
 assert.doesNotMatch(plain(levelPanel(waiting)),/Бой продолжится/);
});
test('level four shows both prices and keeps the repair crew blueprint free with four or zero scrap',()=>{
 for(const scrap of [0,4]){
  const {run:r}=createSession({core,seed:41});
  Object.assign(r,{phase:'battle',vehicle:'hover',wave:7,level:3,xp:269,nextLevel:270,scrap});
  awardExperience(r,{enemyType:'light'});
  assert.deepEqual(r.levelOffers.map(c=>c.id),['drive','loader','base-repair']);
  const text=plain(levelPanel(r));
  assert.match(text,/Скорость движения \+12%.*Улучшить танк/);
  assert.match(text,/0,42 → 0,35 с.*Улучшить орудие/);
  assert.match(text,/Ремонтная бригада.*70%.*Установка.*9.*Изучить/);
  assert.match(text,/Улучшить танк.*−3.*Улучшить орудие.*−5/);
  assert.equal(levelPanel(r).match(/ disabled/g)?.length,scrap?1:2);
  if(scrap)assert.match(text,/Останется 1.*Не хватает 1/);
  else assert.match(text,/Не хватает 3.*Не хватает 5/);
  for(const choice of r.levelOffers){
   const copy=structuredClone(r);
   const canBuy=choice.cost<=scrap;
   assert.equal(selectUpgrade(copy,choice).ok,canBuy);
   assert.equal(copy.scrap,canBuy?scrap-choice.cost:scrap);
   assert.equal(copy.paused,!canBuy);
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

test('every chassis and weapon part has its original price in the level offer',()=>{
 const expected={regen:4,plating:4,shield:6,drive:3,range:4,twin:6,piercing:5,cooling:4,cumulative:5,loader:5,
  guidance:3,sticky:4,napalm:5,battery:4,capacitor:4,chain:5,overcharge:5};
 const seen=new Set();
 for(const weaponType of ['mg','cannon','flame','tesla'])for(let seed=0;seed<32;seed++){
  const r=createRun({seed,id:1,weaponType});
  Object.assign(r,{phase:'battle',xp:49,scrap:6});
  awardExperience(r,{enemyType:'light'});
  for(const card of r.levelOffers){
   if(card.kind==='blueprint'){assert.equal(card.cost,0);continue;}
   assert.equal(card.cost,expected[card.id]);
   seen.add(card.id);
  }
 }
 assert.deepEqual(seen,new Set(Object.keys(expected)));
});
test('help separates immediate purchases, free blueprint research and paid installation',()=>{
 const {helpPanel}=require('../experiments/tank-roguelite/src/ui/layout.js');
 const text=plain(helpPanel(createSession({core}).view(),true));
 assert.doesNotMatch(text,/одно бесплатное улучшение/);
 assert.match(text,/уровень.*лом.*сразу.*Чертёж.*бесплатно.*штаб.*турел.*лом/i);
});
