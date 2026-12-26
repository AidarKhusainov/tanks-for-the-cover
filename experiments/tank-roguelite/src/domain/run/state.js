'use strict';
const {ARENAS}=require('../../content/arenas.js');
const {VEHICLES}=require('../../content/vehicles.js');
const {createWeapon}=require('./equipment.js');
function createRun({id,mode='run',seed=1,arenaId='fork',vehicle='tracks',weaponType='cannon',secondaryWeaponType='mg'}){
 const arena=ARENAS[arenaId],spec=VEHICLES[vehicle];
 if(!arena||!spec)throw new Error('Неизвестная арена или платформа');
 const run={id,mode,seed:Number(seed)>>>0,arenaId,phase:'deployment',paused:false,wave:1,time:0,preparationTime:0,vehicle,
 xp:0,level:1,nextLevel:50,levelOffers:null,scrap:0,repairAvailable:0,waveDamage:0,freeConnections:0,carrierClaimed:false,weapons:{},pendingWeapons:[],processedDeaths:[],settledWaves:[],choices:{},upgradeOffers:[],upgradeChosen:true,upgrades:[],history:[],stats:{kills:0,deaths:0,shots:0,weaponUsage:{}},result:null,
 world:{player:{id:'player',kind:'player',side:'player',...arena.playerStart,r:spec.r,hp:spec.maxHp,maxHp:spec.maxHp,alive:true,angle:-Math.PI/2,bodyAngle:-Math.PI/2,speed:0,cooldown:0,respawn:0,weaponId:null,upgrades:[]},
 base:{id:'base',kind:'base',side:'player',...arena.base,hp:170,maxHp:170,builtin:true,weaponId:null,cooldown:0},enemies:[],wrecks:[],emplacements:[],mines:[],projectiles:[],effects:[],queue:[],time:0}};
 run.world.player.weaponId=createWeapon(run,weaponType,{kind:'tank'}).id;
 const player=run.world.player;
 if(vehicle==='spider'){
  player.secondaryWeaponId=createWeapon(run,secondaryWeaponType,{kind:'secondary'}).id;
  player.secondaryCooldown=0;
  player.secondaryAngle=player.angle;
 }
 if(vehicle==='hover')Object.assign(player,{vx:0,vy:0});
 return run;
}
module.exports={createRun};
