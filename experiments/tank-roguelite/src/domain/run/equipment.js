function createWeapon(run,type,location,source=null) {
  let id;
  if(source) id=`${source.runId}:weapon:${source.wave}:${source.enemyId}`;
  else if(location.kind==='tank' && !run.weapons[`${run.id}:starter`]) id=`${run.id}:starter`;
  else { let n=1; do { id=`${run.id}:weapon:${n++}`; } while(run.weapons[id]); }
  if(run.weapons[id]) return run.weapons[id];
  const weapon={id,type,source:source?{...source}:null,upgrades:[],location:{...location}};
  run.weapons[id]=weapon;
  return weapon;
}
function dropsTrophy({miniBoss,carrier,weaponType}) {
  return !!miniBoss || (!!carrier && weaponType!=='cannon');
}
function handleEquipmentEvent(run,event) {
  if(event.type!=='enemy-killed' || event.confirmed===false || (event.runId && event.runId!==run.id)) return {ok:false,events:[],reason:'irrelevant-event'};
  const wave=event.wave??run.wave;
  const key=`${run.id}:${wave}:${event.enemyId}:equipment`;
  if(run.processedDeaths.includes(key)) return {ok:false,events:[],reason:'already-processed'};
  run.processedDeaths.push(key);
  if(event.wreck) {
    const body=run.world.wrecks.find(w=>w.id===event.wreck.id);
    if(body) body.expiresAfterWave=wave+(body.type==='heavy'?2:1);
  }
  if(!dropsTrophy(event)) return {ok:true,events:[]};
  const weapon=createWeapon(run,event.miniBoss?'cannon':event.weaponType,{kind:'reserve'},{runId:run.id,wave,enemyId:event.enemyId});
  if(!run.pendingWeapons.includes(weapon.id)) run.pendingWeapons.push(weapon.id);
  if(!run.carrierClaimed) {run.carrierClaimed=true;run.freeConnections+=1;}
  return {ok:true,events:[{type:'trophy-secured',weaponId:weapon.id,weaponType:weapon.type,x:event.x,y:event.y}]};
}
module.exports={createWeapon,dropsTrophy,handleEquipmentEvent};
