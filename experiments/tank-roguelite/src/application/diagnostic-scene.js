'use strict';
const {ARENAS}=require('../content/arenas.js');
const {createRun}=require('../domain/run/state.js');
const {createWeapon}=require('../domain/run/equipment.js');
const {command}=require('../domain/run/workshop.js');
const {offerUpgrades}=require('../domain/run/upgrades.js');
const {upgradeOrder}=require('../domain/run/waves.js');
const {createGeometry}=require('../adapters/tank-core.js');
const {createProfileStore}=require('../adapters/profile-store.js');
const DIAGNOSTIC_SCENES=Object.values(ARENAS).flatMap(arena=>[
 {id:`${arena.id}-difficult-preparation`,arenaId:arena.id,kind:'difficult-preparation',seed:1,title:`${arena.name} · сложная подготовка`,description:'Штаб повреждён. Доступно 35 HP ремонта. На карте стоит турель, на складе два орудия. Проверьте демонтаж, переполнение, траты и отмену перед продолжением.'},
 {id:`${arena.id}-second-scout`,arenaId:arena.id,kind:'second-scout',seed:1,title:`${arena.name} · второй носитель с востока`,description:'Перед шестой волной выберите дополнительный отряд и бонус. Проверьте маршруты на карте и наметьте место для новой турели.'},
 {id:`${arena.id}-second-scout-opposite`,arenaId:arena.id,kind:'second-scout',seed:696,title:`${arena.name} · второй носитель с запада`,description:'Та же арена и та же позиция турели. Подходы противника поменялись местами. Состав и время групп, оснащение, здоровье, лом и пара улучшений сохранены.'},
 {id:`${arena.id}-finale`,arenaId:arena.id,kind:'finale',seed:17,title:`${arena.name} · таран и 74 HP`,description:'Финальная подготовка. Сравните дальность орудий на карте и на складе. Проверьте ремонт, мины и перехват на восьмой волне с сопровождением.'},
 {id:`${arena.id}-open-hangar`,arenaId:arena.id,kind:'open-hangar',seed:1,title:`${arena.name} · открытый ангар`,description:'Все стартовые платформы и стволы доступны в отдельном профиле в памяти. Можно проверить новый замысел после знакомства с игрой. Обычный сохранённый профиль не читается.'}
]);
DIAGNOSTIC_SCENES.push({
 id:'mill-crossing-bridge',arenaId:'mill-crossing',kind:'bridge',seed:1,title:'Мельничная переправа · перекрытие моста',
 description:'На мосту стоят две баррикады. Разберите их, чтобы сравнить варианты секций у среднего корпуса, или достройте третий центр и запустите северную колонну четвёртой волны.'
});
function validateDiagnosticRun(run,geometry){
 if(run.mode!=='diagnostic'||!Number.isSafeInteger(run.id)||run.id<1||!Object.hasOwn(ARENAS,run.arenaId))throw new Error('Invalid diagnostic run identity');
 if(!['deployment','prep'].includes(run.phase)||!Number.isInteger(run.wave)||run.wave<1||run.wave>8)throw new Error('Invalid diagnostic start phase');
 for(const field of ['enemies','wrecks','emplacements','mines','projectiles','effects','queue'])if(!Array.isArray(run.world[field]))throw new Error('Missing world array: '+field);
 if(run.world.enemies.length||run.world.queue.length||run.world.projectiles.length||run.world.effects.length)throw new Error('Diagnostic scene must start outside combat');
 for(const value of [run.scrap,run.repairAvailable,run.world.base.hp,run.world.player.hp])if(!Number.isFinite(value)||value<0)throw new Error('Invalid diagnostic resource');
 const mounts=[run.world.player,run.world.base,...run.world.emplacements.filter(point=>point.kind==='point')],mounted=new Set();
 for(const mount of mounts){
  if(!mount.weaponId)continue;
  const weapon=run.weapons[mount.weaponId];
  if(!weapon||mounted.has(weapon.id))throw new Error('Missing or duplicated mounted weapon');
  const expected=mount.id==='player'?'tank':mount.id==='base'?'base':'point';
  if(weapon.location.kind!==expected||(expected==='point'&&weapon.location.id!==mount.id))throw new Error('Weapon mount does not match canonical location');
  mounted.add(weapon.id);
 }
 for(const weapon of Object.values(run.weapons))if(weapon.location.kind!=='reserve'&&!mounted.has(weapon.id))throw new Error('Orphaned mounted weapon');
 for(const object of [run.world.player,...run.world.wrecks,...run.world.emplacements,...run.world.mines]){
  if(![object.x,object.y,object.r].every(Number.isFinite)||object.r<=0)throw new Error('Invalid diagnostic object geometry');
  if(!geometry.positionFree(run,object,object.x,object.y,{ignoreActors:true}))throw new Error('Diagnostic object overlaps an obstacle: '+object.id);
 }
 if(!geometry.returnPosition(run))throw new Error('Diagnostic return niche is blocked');
 return run;
}
function createDiagnosticScene(sceneId,{core}={}){
 const scene=DIAGNOSTIC_SCENES.find(item=>item.id===sceneId);
 if(!scene)throw new Error('Unknown playtest scene: '+sceneId);
 const arena=ARENAS[scene.arenaId];
 const run=createRun({id:1,mode:'diagnostic',seed:scene.seed,arenaId:scene.arenaId,vehicle:'tracks',weaponType:'cannon'}),geometry=createGeometry(core,arena);
 // Other arenas share positions authored on the original 30 × 22 board.
 const mill=arena.id==='mill-crossing';
 const place=(x,y)=>mill?{x,y}:{x:x*arena.width/30,y:y*arena.height/22};
 if(scene.kind==='finale'){
  run.phase='prep';run.wave=8;run.choices={4:'tesla',6:'carrier'};
  run.world.base.hp=74;run.repairAvailable=20;run.scrap=14;run.carrierClaimed=true;
  const trophy=(type,wave)=>createWeapon(run,type,{kind:'reserve'},{runId:run.id,wave,enemyId:'playtest:carrier-'+wave});
  const tesla=trophy('tesla',4),flame=trophy('flame',2);
  trophy('flame',6);
  const bodies=mill?[['point','heavy',25.8,17.2],['mine','medium',30,27.85],['spare','medium',22,25]]:
   [['point','heavy',13,6],['mine','medium',15,7],['spare','medium',11,11.5]];
  for(const [id,type,x,y] of bodies){
   const hp=type==='heavy'?75:45;
   run.world.wrecks.push({id,kind:'wreck',type,...place(x,y),r:.45,hp,maxHp:hp,expiresAfterWave:8});
  }
  for(const action of [{type:'build',kind:'point',wreckId:'point',weaponId:tesla.id},
    {type:'swap',target:{kind:'base'},weaponId:flame.id},{type:'build',kind:'mine',wreckId:'mine'}]){
   const result=command(run,action,geometry);
   if(!result.ok)throw new Error('Final preparation: '+result.reason);
  }
  run.history=[];run.upgradeChosen=false;
  offerUpgrades(run,upgradeOrder(run),geometry);
 }else if(scene.kind==='bridge'){
  run.phase='prep';run.wave=4;run.scrap=6;run.choices={4:'tesla'};
  for(const [id,x] of [['west',26.55],['middle',27.75],['test',28.75]]){
   run.world.wrecks.push({id,kind:'wreck',type:'medium',x,y:12.5,r:.45,hp:45,maxHp:45,expiresAfterWave:4});
   if(id==='test')continue;
   const built=command(run,{type:'build',kind:'barricade',wreckId:id},geometry);
   if(!built.ok)throw new Error('Bridge preparation: '+built.reason);
  }
  run.history=[];
 }else if(scene.kind!=='open-hangar'){
  run.phase='prep';run.wave=6;run.scrap=13;run.repairAvailable=35;run.world.base.hp=100;
  const foundation={id:'playtest:foundation',kind:'wreck',type:'heavy',...(mill?{x:21.75,y:27.85}:place(8,7.8)),r:.45,hp:75,maxHp:75,expiresAfterWave:8};
  run.world.wrecks.push(foundation);
  const gun=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:2,enemyId:'playtest:first-carrier'});
  const built=command(run,{type:'build',kind:'point',wreckId:foundation.id,weaponId:gun.id},geometry);
  if(!built.ok)throw new Error('Cannot build diagnostic point: '+built.reason);
  run.world.emplacements[0].hp=42;run.carrierClaimed=true;
  createWeapon(run,'tesla',{kind:'reserve'},{runId:run.id,wave:4,enemyId:'playtest:tesla-carrier'});
  if(scene.kind==='difficult-preparation')createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:5,enemyId:'playtest:overflow-example'});
  run.history=[];
  if(scene.kind==='second-scout'){
   run.upgradeChosen=false;run.upgradeOffers=[];
   offerUpgrades(run,upgradeOrder(run),geometry);
  }
 }
 validateDiagnosticRun(run,geometry);
 const store=createProfileStore(null);
 store.save({version:1,vehicles:['tracks','wheels'],weapons:['cannon','flame','tesla'],records:{},mastery:[]});
 store.status.message='Профиль сцены хранится только до её перезапуска. Обычные сохранения не читаются.';
 return {initialRun:run,store,sceneId:scene.id};
}
module.exports={DIAGNOSTIC_SCENES,createDiagnosticScene,validateDiagnosticRun};
