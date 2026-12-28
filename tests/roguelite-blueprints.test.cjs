'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {makeRun,death,wreck,geometry}=require('./roguelite-c-fixtures.cjs');
const {BLUEPRINTS}=require('../experiments/tank-roguelite/src/content/economy.js');
const {command,undo,canStart}=require('../experiments/tank-roguelite/src/domain/run/workshop.js');
const {createWeapon,handleEquipmentEvent}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {settleWave}=require('../experiments/tank-roguelite/src/domain/run/settlement.js');
const {isMineHidden}=require('../experiments/tank-roguelite/src/domain/battle/defenses.js');

function build(run,kind,id='w'){
  run.world.wrecks.push(wreck(id,kind==='point'?'heavy':'medium'));
  return command(run,{type:'build',kind,wreckId:id},geometry);
}

test('paid blueprints are installed on the selected building once and undo keeps the unlock',()=>{
  const run=makeRun(),action={type:'install',pointId:'base',upgradeId:'base-armor'};
  run.scrap=20;
  run.world.base.hp=125;
  assert.equal(command(run,action,geometry).reason,'blueprint-required');
  run.upgrades=['base-armor','point-optics','mine-extra'];
  for(const upgradeId of ['mine-extra','point-optics','base-fake'])
    assert.equal(command(run,{...action,upgradeId},geometry).ok,false);
  run.scrap=0;
  assert.equal(command(run,action,geometry).reason,'insufficient-scrap');
  run.scrap=20;
  const before=JSON.stringify(run);
  const preview=command(run,action,geometry,{preview:true});
  assert.equal(preview.cost,BLUEPRINTS['base-armor'].cost);
  assert.equal(preview.state.world.base.maxHp,205);
  assert.equal(JSON.stringify(run),before);
  assert.ok(command(run,action,geometry).ok);
  assert.equal(run.world.base.hp,160);
  assert.deepEqual(run.world.base.upgrades,['base-armor']);
  assert.equal(command(run,action,geometry).ok,false);
  undo(run);
  assert.equal(JSON.stringify(run),before);
});

test('a heavy hull takes one connection even with only a built-in gun, which never enters inventory',()=>{
  const run=makeRun();
  run.freeConnections=1;
  assert.ok(build(run,'point').ok);
  const point=run.world.emplacements[0],pointId=point.id;
  assert.ok(point.builtin&&!point.weaponId);
  assert.equal(run.freeConnections,0);
  assert.equal(Object.keys(run.weapons).length,1);
  assert.ok(command(run,{type:'skip-carriers',pointId,enabled:true},geometry).ok);
  run.upgrades=['point-optics'];
  run.scrap=4;
  assert.ok(command(run,{type:'install',pointId,upgradeId:'point-optics'},geometry).ok);
  const gun=createWeapon(run,'flame',{kind:'reserve'});
  assert.ok(command(run,{type:'swap',target:{kind:'point',id:pointId},weaponId:gun.id},geometry).ok);
  assert.equal(run.world.emplacements[0].weaponId,gun.id);
  assert.ok(command(run,{type:'unmount',pointId},geometry).ok);
  assert.equal(run.weapons[gun.id].location.kind,'reserve');
  assert.equal(run.world.emplacements[0].weaponId,null);
  assert.deepEqual(run.world.emplacements[0].upgrades,['point-optics']);
  assert.equal(command(run,{type:'unmount',pointId},geometry).ok,false);
  assert.ok(undo(run).ok);
  assert.equal(run.world.emplacements[0].weaponId,gun.id);
});

test('the Spider swaps individual barrels with storage and each other, keeping two guns',()=>{
  const run=makeRun();
  run.vehicle='spider';
  assert.equal(canStart(run).ok,false);
  const gun=createWeapon(run,'cannon',{kind:'secondary'});
  run.world.player.secondaryWeaponId=gun.id;
  assert.ok(canStart(run).ok);
  const spare=createWeapon(run,'flame',{kind:'reserve'});
  const swap=(weaponId,kind)=>command(run,{type:'swap',weaponId,target:{kind}},geometry);
  assert.ok(swap(spare.id,'secondary').ok);
  assert.equal(run.weapons[gun.id].location.kind,'reserve');
  assert.ok(swap(spare.id,'tank').ok);
  assert.equal(run.world.player.weaponId,spare.id);
  assert.equal(run.world.player.secondaryWeaponId,'r:starter');
  assert.equal(run.weapons['r:starter'].location.kind,'secondary');
  assert.equal(swap('r:starter','base').ok,false);
  const regular=makeRun();
  assert.equal(command(regular,{type:'swap',weaponId:'r:starter',target:{kind:'secondary'}},geometry).ok,false);
});

test('a mini-boss drops one cannon, and ordinary heavy tanks still yield none',()=>{
  const run=makeRun();
  const mini=death({miniBoss:true,carrier:false,weaponType:'cannon'});
  assert.equal(handleEquipmentEvent(run,mini).events[0].weaponType,'cannon');
  assert.equal(handleEquipmentEvent(run,mini).ok,false);
  handleEquipmentEvent(run,{...mini,miniBoss:false,enemyId:'ordinary'});
  assert.equal(run.pendingWeapons.length,1);
});

test('the repair crew restores only 70% of wave damage, retaining past credit without another payment',()=>{
  const run=makeRun();
  run.world.base.upgrades=['base-repair'];
  run.world.base.hp=100;
  run.waveDamage=40;
  run.repairAvailable=20;
  const settlement=settleWave(run,'cleared').events[0];
  assert.equal(run.world.base.hp,128);
  assert.equal(settlement.autoRepair,28);
  assert.equal(settlement.repair,0);
  assert.equal(run.repairAvailable,20);
  assert.equal(settleWave(run,'cleared').ok,false);
  assert.equal(run.world.base.hp,128);
});

test('only newly built mines and barricades inherit unlocked improvements without a surcharge',()=>{
  const run=makeRun();
  run.scrap=8;
  assert.ok(build(run,'mine','old').ok);
  assert.ok(build(run,'barricade','oldb').ok);
  run.upgrades=['mine-extra','mine-camo','barrier-armor','barrier-slow'];
  assert.ok(build(run,'mine','new').ok);
  assert.ok(build(run,'barricade','newb').ok);
  assert.equal(run.scrap,0);
  const [old,fresh]=run.world.mines;
  assert.equal(old.charges,3);
  assert.equal(fresh.charges,4);
  assert.equal(fresh.maxCharges,4);
  assert.equal(isMineHidden(old),false);
  for(let n=4;n>0;n--) {
    fresh.charges=n;
    assert.equal(isMineHidden(fresh),n>1);
  }
  const [board,fortified]=run.world.emplacements;
  assert.equal(board.hp,190);
  assert.equal(fortified.hp,380);
  assert.ok(fortified.upgrades.includes('barrier-slow'));
});

test('building slowdowns choose the strongest effect once, including on barbed wire',()=>{
  const {driveWithBarricades}=require('../experiments/tank-roguelite/src/domain/battle/barricade-movement.js');
  const run=makeRun();
  const turret={id:'p',kind:'point',hp:100,x:2,y:2,weaponId:'r:starter',upgrades:['point-slow']};
  const wall={id:'b',kind:'barricade',hp:80,x:2,y:1,upgrades:['barrier-slow']};
  run.world.emplacements=[turret,{...turret,id:'q'}];
  const drive=(kind='enemy',type='medium')=>{
    const actor={kind,type,x:1,y:1,r:.3};
    driveWithBarricades(run,actor,{x:2,y:1},1,1,pos=>Object.assign(actor,pos));
    return actor.x;
  };
  assert.equal(drive(),1.8);
  run.world.emplacements.push(wall);
  assert.equal(drive(),1.7);
  wall.sections=[{x:0,y:0,w:4,h:4}];
  assert.equal(drive(),1.4);
  assert.equal(drive('player'),2);
  wall.hp=0;
  turret.hp=0;
  run.world.emplacements[1].x=200;
  assert.equal(drive(),2);
});

test('built-in machine guns acquire targets and optics or guidance speed up only their own mount',()=>{
  const {stepEmplacements}=require('../experiments/tank-roguelite/src/domain/battle/emplacements.js');
  const {retargetSeconds}=require('../experiments/tank-roguelite/src/content/vehicles.js').BATTLE;
  const run=makeRun();
  run.world.enemies=[{id:'e',x:7,y:7,alive:true,hp:20,type:'medium',kind:'enemy',r:.4}];
  const base=run.world.base;
  base.builtin=true;
  const delay=()=>{
    base.targetId=null;
    stepEmplacements(run,.01,{raycast:()=>({object:run.world.enemies[0]})},()=>{});
    assert.equal(base.targetId,'e');
    return base.retargetTime+.01;
  };
  assert.equal(delay(),retargetSeconds);
  base.upgrades=['base-optics'];
  assert.ok(delay()<retargetSeconds);
  base.upgrades=[];
  base.weaponId=createWeapon(run,'cannon',{kind:'base'}).id;
  run.weapons[base.weaponId].upgrades=['guidance'];
  assert.ok(delay()<retargetSeconds);
});

test('withdrawing trophies restores auto-fire at both emplacements and puts only real weapons back in storage',()=>{
  const {stepEmplacements}=require('../experiments/tank-roguelite/src/domain/battle/emplacements.js');
  const run=makeRun();
  run.scrap=8;
  run.world.base.builtin=true;
  assert.ok(build(run,'point').ok);
  const pointId=run.world.emplacements[0].id;
  for(const target of [{kind:'base'},{kind:'point',id:pointId}]){
    const gun=createWeapon(run,'cannon',{kind:'reserve'});
    assert.ok(command(run,{type:'swap',target,weaponId:gun.id},geometry).ok);
  }
  run.world.enemies=[{id:'e',x:6,y:6,alive:true,hp:100,type:'medium',kind:'enemy',r:.4}];
  function shotTypes(){
    const events=[];
    run.world.base.cooldown=run.world.emplacements[0].cooldown=0;
    stepEmplacements(run,.25,{raycast:()=>({object:run.world.enemies[0]})},(type,data)=>{if(type==='shot')events.push(data);});
    return events.map(shot=>[shot.mountId,shot.weaponType,shot.weaponId]);
  }
  const shots=shotTypes();
  assert.deepEqual(shots.map(shot=>shot[1]),['cannon','cannon']);
  assert.ok(command(run,{type:'dismantle',pointId:'base'},geometry).ok);
  assert.ok(command(run,{type:'unmount',pointId},geometry).ok);
  const reserve=Object.values(run.weapons).filter(w=>w.location.kind==='reserve');
  assert.deepEqual(reserve.map(w=>w.id),shots.map(shot=>shot[2]));
  assert.deepEqual(shotTypes(),[['base','mg',null],[pointId,'mg',null]]);
});

test('a reinforced centre loses no more than one layer per hit, even after fortifying and undo',()=>{
  const {applyDamage}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const {renderObjectMenu,barricadePreview}=require('../experiments/tank-roguelite/src/ui/workshop.js');
  const run=makeRun();
  run.upgrades=['barrier-armor'];run.scrap=20;
  const built=build(run,'barricade');
  const wall=()=>run.world.emplacements[0],id=wall().id;
  const action={type:'fortify',pointId:id};
  const preview=()=>command(run,action,geometry,{preview:true});
  const menu=()=>renderObjectMenu({run,quote:preview},id);
  const hit=damage=>{
    run.phase='battle';
    const amount=applyDamage(run,wall(),damage,{side:'enemy',weaponType:'cannon'},geometry,()=>{});
    run.phase='prep';
    return amount;
  };
  assert.match(barricadePreview(built),/2 слоя по 190 HP/);
  assert.match(menu(),/2 слоя по 190 HP/);
  assert.equal(hit(180),180);
  assert.match(menu(),/Внешний слой 10 из 190 HP, внутренний 190 из 190 HP/);
  assert.equal(hit(30),10);
  assert.equal(wall().hp,190);
  assert.ok(wall().sections.length);
  assert.match(menu(),/Остался один слой/);
  assert.equal(preview().state.world.emplacements[0].maxHp,560);
  assert.ok(command(run,action,geometry).ok);
  assert.equal(wall().hp,370);
  assert.match(menu(),/Внешний слой 90 из 280 HP, внутренний 280 из 280 HP/);
  assert.ok(undo(run).ok);
  assert.equal(wall().hp,190);
  assert.ok(command(run,action,geometry).ok);
  assert.equal(hit(500),90);
  assert.equal(wall().hp,280);
  assert.match(menu(),/Остался один слой.*280 из 280 HP/);
  assert.equal(hit(500),280);
  assert.equal(wall(),undefined);
});

test('heavies account for lost damage at the layer boundary when comparing a breach to a detour',()=>{
  const {directBreachTarget}=require('../experiments/tank-roguelite/src/domain/battle/targets.js');
  const run=makeRun(),goal={x:10,y:0,w:2,h:2,id:'hq'};
  const wall={id:'w',kind:'barricade',x:5,y:0,r:.45,maxHp:380,hp:191,upgrades:[]};
  const heavy={id:'heavy',type:'heavy',r:.45,x:0,y:0};
  run.world.emplacements.push(wall);
  const route={
    raycast:()=>({kind:'barricade',object:wall}),
    path:(run,actor,to)=>[{x:to===goal?10.45:4,y:0}]
  };
  assert.equal(directBreachTarget(run,heavy,goal,route),wall);
  wall.upgrades.push('barrier-armor');
  assert.equal(directBreachTarget(run,heavy,goal,route),null);
  wall.hp=190;
  assert.equal(directBreachTarget(run,heavy,goal,route),wall);
});
