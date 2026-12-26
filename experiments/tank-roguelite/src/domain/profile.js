function createProfile() {return {version:2,vehicles:['tracks'],weapons:['cannon'],records:{},mastery:[]};}
// Standard equipment is available even on profiles saved before it existed.
function vehicleAvailable(profile,id) {
  return id==='spider'||id==='hover'||profile.vehicles.includes(id);
}
function weaponAvailable(profile,type) {
  return type==='mg'||profile.weapons.includes(type);
}
function canEquip(profile,vehicle,weaponType,secondaryWeaponType='mg') {
  return vehicleAvailable(profile,vehicle)&&weaponAvailable(profile,weaponType)&&
    (vehicle!=='spider'||weaponAvailable(profile,secondaryWeaponType));
}
function installation(run,event) {
  if(event.mountId==='player'||event.mountId==='tank'||event.mountId==='secondary') return 'tank';
  if(event.mountId==='base') return 'base';
  if(run.world.emplacements.some(p=>p.kind==='point'&&p.id===event.mountId) || /^point:|:point:/.test(event.mountId||'')) return 'point';
  return null;
}
function better(record,previous) {
  if(!previous) return true;
  if(record.won!==previous.won) return record.won;
  if(record.wave!==previous.wave) return record.wave>previous.wave;
  return record.won&&record.battleTime<previous.battleTime;
}
function applyProfileEvents(profile,events,run) {
  const changes=[];
  if(run.mode!=='run') return {profile,events:changes};
  function unlock(collection,id,kind) {
    if(!profile[collection].includes(id)) {
      profile[collection].push(id);
      changes.push({type:'profile-unlocked',kind,id});
    }
  }
  for(const event of events) {
    if(event.mode!=='run'||event.confirmed!==true||event.runId!==run.id) continue;
    if(event.type==='wave-cleared'||(event.type==='base-damaged'&&run.world.base.hp<=0)||(event.type==='run-result'&&event.outcome==='lost')) unlock('vehicles','wheels','vehicle');
    if(event.type==='weapon-hit'&&event.targetKind==='enemy'&&event.damage>0) {
      const gun=run.weapons[event.weaponId];
      const place=installation(run,event);
      if(gun&&place&&event.weaponType===gun.type) {
        if(gun.source?.runId===run.id&&!weaponAvailable(profile,gun.type)) unlock('weapons',gun.type,'weapon');
        if(!run.stats.weaponUsage) run.stats.weaponUsage={};
        const usage=run.stats.weaponUsage[gun.id]||(run.stats.weaponUsage[gun.id]=[]);
        if(!usage.includes(place)) usage.push(place);
        if(usage.includes('tank')&&usage.includes('point')) unlock('mastery','gun-tank-and-point','mastery');
      }
    }
    if(event.type==='run-result'&&['won','lost'].includes(event.outcome)) {
      const vehicle=event.vehicle??run.vehicle;
      if(event.outcome==='won'&&vehicle==='wheels') unlock('mastery','victory-wheels','mastery');
      const route=[5,10].map(n=>run.choices[n]==='timer'?'T':'M').join('');
      const key=`${event.arenaId??run.arenaId}:${vehicle}:${route}`;
      const record={wave:event.wave??run.wave,won:event.outcome==='won',kills:event.kills??run.stats.kills,battleTime:event.battleTime??run.time};
      if(better(record,profile.records[key])) {
        profile.records[key]=record;
        changes.push({type:'record-improved',key,record:{...record}});
      }
    }
  }
  return {profile,events:changes};
}
module.exports={createProfile,applyProfileEvents,canEquip,weaponAvailable,vehicleAvailable};
