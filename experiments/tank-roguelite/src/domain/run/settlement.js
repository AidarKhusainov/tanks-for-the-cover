const {ECONOMY}=require('../../content/economy.js');
function handleEconomyEvent(run,event) {
  if(event.confirmed===false || (event.runId && event.runId!==run.id)) return {ok:false,events:[],reason:'irrelevant-event'};
  if(event.type==='enemy-killed') {
    const key=`${run.id}:${event.wave??run.wave}:${event.enemyId}:economy`;
    if(run.processedDeaths.includes(key)) return {ok:false,events:[],reason:'already-processed'};
    run.processedDeaths.push(key);
    if(event.enemyType==='light'&&!run.world.duration) {
      run.scrap+=ECONOMY.lightKill;
      return {ok:true,events:[{type:'scrap-earned',amount:ECONOMY.lightKill,reason:'light-kill'}]};
    }
  } else if(event.type==='base-damaged') {
    if(Number.isFinite(event.amount) && event.amount>0) run.waveDamage+=event.amount;
  } else if(event.type==='point-destroyed') {
    if(run.weapons[event.weaponId] && !run.pendingWeapons.includes(event.weaponId)) run.pendingWeapons.push(event.weaponId);
  }
  return {ok:true,events:[]};
}
function settleWave(run,outcome) {
  const key=`${run.id}:${run.wave}`;
  if(run.settledWaves.includes(key)) return {ok:false,events:[],reason:'already-settled'};
  if(outcome==='lost' || run.world.base.hp<=0) return {ok:false,events:[],reason:'headquarters-lost'};
  if(outcome!=='cleared' && outcome!=='won') return {ok:false,events:[],reason:'battle-incomplete'};
  if(outcome==='cleared' && (run.world.queue.length || run.world.enemies.some(e=>e.alive && e.hp>0) || run.world.projectiles.length)) return {ok:false,events:[],reason:'battle-incomplete'};
  run.settledWaves.push(key);
  run.world.wrecks=run.world.wrecks.filter(w=>w.hp>0 && w.expiresAfterWave>run.wave);
  if(run.world.duration) {
    const fresh=run.world.wrecks.filter(w=>w.type==='medium'&&w.createdWave===run.wave);
    // Reverse before stable sorting so later wrecks win ties.
    const excess=new Set(fresh.reverse().sort((a,b)=>b.hp-a.hp).slice(3));
    run.world.wrecks=run.world.wrecks.filter(w=>!excess.has(w));
  }
  const recovered=[];
  for(const id of run.pendingWeapons) {
    const weapon=run.weapons[id];
    if(weapon) {weapon.location={kind:'reserve'};recovered.push(id);}
  }
  run.pendingWeapons=[];
  run.world.emplacements=run.world.emplacements.filter(p=>p.hp>0);
  const base=run.world.base,crew=base.upgrades?.includes('base-repair');
  const missing=Math.max(0,base.maxHp-base.hp-run.repairAvailable);
  const repair=crew?0:Math.min(missing,Math.floor(run.waveDamage*2/3));
  const autoRepair=crew&&outcome!=='won'?Math.min(missing,Math.floor(run.waveDamage*7/10)):0;
  base.hp+=autoRepair;
  run.repairAvailable+=repair;
  const payout=run.world.duration?6:ECONOMY.wave;
  run.scrap+=payout;run.world.duration=0;run.world.refill=null;
  if(run.world.player.alive) run.world.player.hp=run.world.player.maxHp;
  return {ok:true,events:[{type:'wave-settled',wave:run.wave,scrap:payout,repair,autoRepair,recovered},{type:'wave-cleared',wave:run.wave}]};
}
module.exports={handleEconomyEvent,settleWave};
