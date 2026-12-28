'use strict';

const {runCampaign}=require('./roguelite-scenes.cjs');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const {createCommander}=require('../experiments/tank-roguelite/src/domain/battle/commander.js');

const stock=process.argv[2]==='--stock';
const [arena,seedText='1',extra]=process.argv.slice(stock?3:2);
const seed=Number(seedText);
if((arena && !Object.hasOwn(ARENAS,arena)) || !Number.isInteger(seed) || seed<0 || seed>0xffffffff || extra){
  throw new Error('Usage: node tools/roguelite-commander-campaign.cjs [--stock] [arenaId] [seed]');
}

// Keep the same fresh profile, shop policy and WASD inputs as verify:roguelite.
// The defender bot knows the spawn queue. A win here is a reachability check.
for(const arenaId of arena?[arena]:Object.keys(ARENAS)){
  const policy=createCommander(),orders=[0,0,0,0];
  let failures=0;
  function commander(run,geometry){
    if(stock)return;
    const previous=run.commander?.nextOrder;
    policy(run,geometry);
    const state=run.commander;
    if(state.nextOrder!==previous && state.nextOrder>0){
      if(!state.scores)failures++;
      else orders[state.order]++;
    }
  }
  const result=runCampaign({arenaId,seed,keyboard:true,commander});
  const {outcome,wave,reason,baseHp,damage,deaths,battleTime,stuckWarnings,bossDefeated}=result;
  const spent=result.actions.reduce((sum,a)=>sum+(a.cost||0),0);
  console.log(JSON.stringify({arenaId,seed,stock,outcome,wave,reason,baseHp,damage,deaths,spent,battleTime,
    stuckWarnings,bossDefeated,orders,failures}));
  if(failures || (!stock && !orders.some(Boolean)) || outcome!=='won' || !bossDefeated)process.exitCode=1;
}
