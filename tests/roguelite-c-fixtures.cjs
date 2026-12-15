function makeRun() {
  return {id:'r', mode:'run', seed:1, arenaId:'fork', phase:'prep', paused:false, wave:1,
    time:0, preparationTime:0, vehicle:'tracks', scrap:0, repairAvailable:0, waveDamage:0,
    freeConnections:0, carrierClaimed:false, weapons:{'r:starter':{id:'r:starter',type:'cannon',source:null,upgrades:[],location:{kind:'tank'}}},
    pendingWeapons:[], processedDeaths:[], settledWaves:[], choices:{}, upgradeOffers:[], upgradeChosen:false,
    upgrades:[], history:[], stats:{kills:0,deaths:0,shots:0}, result:null,
    world:{player:{id:'player',kind:'player',side:'player',x:3,y:7,r:.45,hp:3,maxHp:3,alive:true,angle:0,bodyAngle:0,speed:0,cooldown:0,respawn:0,weaponId:'r:starter',upgrades:[]},
      base:{id:'base',kind:'base',side:'player',x:8,y:8,w:2,h:2,hp:170,maxHp:170,weaponId:null,cooldown:0},
      enemies:[],wrecks:[],emplacements:[],mines:[],projectiles:[],effects:[],queue:[],time:0}};
}
function death(overrides={}) {
  return {type:'enemy-killed',runId:'r',wave:1,mode:'run',confirmed:true,enemyId:'e1',enemyType:'heavy',carrier:true,weaponType:'flame',x:2,y:2,inGate:false,wreck:null,source:{ownerId:'player',mountId:'player',weaponId:'r:starter',side:'player'},...overrides};
}
function wreck(id='w', type='heavy') { return {id,kind:'wreck',type,x:4,y:4,r:.65,hp:4,maxHp:4,expiresAfterWave:type==='heavy'?3:2}; }
const geometry={canBuild:()=>true};
module.exports={makeRun,death,wreck,geometry};
