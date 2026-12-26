const {ECONOMY,DEFENSES,ARMOR,BLUEPRINTS}=require('../../content/economy.js');
const {UPGRADE_EFFECTS}=require('../../content/weapons.js');
const {FINAL_WAVE}=require('../../content/waves.js');
const {ARENAS}=require('../../content/arenas.js');
const {buildSections}=require('../battle/barricades.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const preparationFields=['scrap','repairAvailable','freeConnections','world','weapons','pendingWeapons'];
function snapshot(run) {
  const result={}; for(const key of preparationFields) result[key]=clone(run[key]); return result;
}
function reserveWeapons(run) {
  return Object.values(run.weapons).filter(w=>w.location.kind==='reserve' && !run.pendingWeapons.includes(w.id));
}
function slot(location) {return location.kind==='secondary'?'secondaryWeaponId':'weaponId';}
function mount(run,location) {
  if(location.kind==='secondary' && run.vehicle==='spider') return run.world.player;
  if(location.kind==='tank') return run.world.player;
  if(location.kind==='base') return run.world.base;
  if(location.kind==='point') return run.world.emplacements.find(p=>p.id===location.id && p.kind==='point' && p.hp>0);
  return null;
}
function availableWeapon(run,id) {
  const gun=run.weapons[id]; return gun && !run.pendingWeapons.includes(id)?gun:null;
}
function connectionCost(run) {return run.freeConnections>0?0:ECONOMY.connection;}
function spendConnection(run) {if(run.freeConnections>0) run.freeConnections-=1;}
function armorOffer(object) {
  const armor=object.kind==='base'?ARMOR.base:ARMOR.field;
  return {cost:armor.cost,hp:armor.hp*barricadeMultiplier(object.upgrades)};
}
function barricadeMultiplier(upgrades) {
  return (upgrades?.includes('barricade')?UPGRADE_EFFECTS.barricade:1)*(upgrades?.includes('barrier-armor')?2:1);
}
function fail(reason) {return {ok:false,cost:0,refund:0,events:[],reason};}
function apply(run,action,geometry) {
  let cost=0,refund=0,barricadeDetails;
  if(action.type==='swap') {
    const gun=availableWeapon(run,action.weaponId);
    if(!gun) return fail('weapon-unavailable');
    const target=action.target;
    if(!target || !['tank','secondary','base','point'].includes(target.kind)) return fail('invalid-target');
    const destination=mount(run,target),to=slot(target),from=slot(gun.location);
    if(!destination) return fail('mount-unavailable');
    if(destination[to]===gun.id) return fail('already-installed');
    const old=destination[to]?run.weapons[destination[to]]:null;
    const source=mount(run,gun.location);
    if(!old && gun.location.kind!=='reserve') return fail('empty-mount-requires-reserve');
    if(gun.location.kind!=='reserve' && (!source || source[from]!==gun.id)) return fail('weapon-unavailable');
    if(!old && target.kind==='base') cost=connectionCost(run);
    if(run.scrap<cost) return {...fail('insufficient-scrap'),required:cost};
    const previous={...gun.location};
    if(old) old.location=previous;
    if(source) source[from]=old?old.id:null;
    destination[to]=gun.id;
    gun.location={...target};
    if(!old && target.kind==='base') spendConnection(run);
  } else if(action.type==='build') {
    const body=run.world.wrecks.find(w=>w.id===action.wreckId && w.hp>0);
    if(!body) return fail('wreck-unavailable');
    if(!['point','barricade','mine'].includes(action.kind)) return fail('invalid-building');
    if(action.kind==='point' && body.type!=='heavy') return fail('heavy-chassis-required');
    if(action.kind!=='point' && body.type!=='medium') return fail('medium-chassis-required');
    let gun=null;
    if(action.kind==='point') {
      if(run.world.emplacements.filter(p=>p.kind==='point' && p.hp>0).length>=2) return fail('point-capacity');
      if(action.weaponId!=null) {
        gun=availableWeapon(run,action.weaponId);
        if(!gun || gun.location.kind!=='reserve') return fail('reserve-weapon-required');
      }
      cost=connectionCost(run);
    } else cost=ECONOMY[action.kind];
    if(run.scrap<cost) return {...fail('insufficient-scrap'),required:cost};
    const radius=action.kind==='mine'?DEFENSES.mine.r:body.r;
    const proposal={kind:action.kind,wreckId:body.id,weaponId:gun?.id,x:body.x,y:body.y,r:radius};
    const barricade=action.kind==='barricade';
    if(!geometry || (!barricade && !geometry.canBuild(run,proposal))) return {...fail('last-exit-blocked'),required:cost};
    const orientation=action.orientation??0,distribution=action.distribution??'split';
    if(barricade && (![0,90].includes(orientation) || !['split','negative','positive'].includes(distribution)))
      return fail('invalid-barricade-layout');
    const legacyBlocked=barricade && !geometry.barricadeAccess && geometry.canBuild && !geometry.canBuild(run,proposal);
    const id=`${run.id}:${action.kind}:${body.id}`;
    if(action.kind==='mine') {
      const upgrades=run.upgrades.filter(id=>id==='mine-extra'||id==='mine-camo');
      const charges=DEFENSES.mine.charges+(upgrades.includes('mine-extra')?1:0);
      run.world.mines.push({id,kind:'mine',side:'player',x:body.x,y:body.y,r:radius,charges,maxCharges:charges,upgrades,damage:DEFENSES.mine.damage});
    } else {
      const upgrades=barricade?run.upgrades.filter(id=>['barricade','barrier-armor','barrier-slow'].includes(id)):[];
      const hp=DEFENSES[action.kind].hp*barricadeMultiplier(upgrades);
      const point={id,kind:action.kind,side:'player',x:body.x,y:body.y,r:body.r,hp,maxHp:hp,cooldown:0,upgrades};
      if(barricade) {
        point.orientation=orientation;
        point.distribution=distribution;
        point.sections=buildSections(geometry.arena??ARENAS[run.arenaId],body,point);
      } else {
        point.builtin=true;
        point.weaponId=gun?.id??null;
        if(gun) gun.location={kind:'point',id};
        spendConnection(run);
      }
      run.world.emplacements.push(point);
    }
    run.world.wrecks=run.world.wrecks.filter(w=>w.id!==body.id);
    if(barricade) {
      const access=geometry.barricadeAccess?.(run)??[];
      const blocked=legacyBlocked || access.some(route=>!route.points.length);
      const warning=geometry.bridgeBlocked?.(run,id)?'bridge-blocked':blocked?'last-exit-blocked':null;
      barricadeDetails={access,warning};
    }
  } else if(['skip-carriers','fortify','install','unmount'].includes(action.type)) {
    const object=action.pointId==='base'?run.world.base:run.world.emplacements.find(p=>p.id===action.pointId);
    if(!object||object.hp<=0) return fail('building-unavailable');
    if(action.type==='install') {
      const id=action.upgradeId,offer=BLUEPRINTS[id];
      if(typeof id!=='string' || !offer?.cost || !id.startsWith(object.kind+'-') || !run.upgrades.includes(id)) return fail('blueprint-required');
      if(id==='base-repair'&&run.wave===FINAL_WAVE)return fail('repair-unavailable');
      if(object.upgrades?.includes(id)) return fail('already-installed');
      cost=offer.cost;
      if(run.scrap<cost) return {...fail('insufficient-scrap'),required:cost};
      (object.upgrades??=[]).push(id);
      if(offer.hp) {object.hp+=offer.hp;object.maxHp+=offer.hp;}
    } else if(action.type==='unmount') {
      const weapon=availableWeapon(run,object.weaponId);
      if(!weapon || !object.builtin) return fail('mount-unavailable');
      weapon.location={kind:'reserve'};
      object.weaponId=null;
    } else if(action.type==='skip-carriers') {
      if((!object.weaponId&&!object.builtin)||typeof action.enabled!=='boolean') return fail('mount-unavailable');
      object.skipCarriers=action.enabled;
    } else {
      if(object.fortified) return fail('already-fortified');
      const offer=armorOffer(object);
      cost=offer.cost;
      if(run.scrap<cost) return {...fail('insufficient-scrap'),required:cost};
      object.fortified=true;
      object.maxHp+=offer.hp;
      object.hp+=offer.hp;
    }
  } else if(action.type==='dismantle') {
    if(action.pointId==='base') {
      const id=run.world.base.weaponId;
      if(!id || !run.weapons[id]) return fail('mount-unavailable');
      run.weapons[id].location={kind:'reserve'};run.world.base.weaponId=null;
      delete run.world.base.skipCarriers;
    } else {
      const point=run.world.emplacements.find(p=>p.id===action.pointId && p.hp>0);
      const mine=run.world.mines.find(p=>p.id===action.pointId);
      if(!point && !mine) return fail('building-unavailable');
      if(point?.weaponId && run.weapons[point.weaponId]) run.weapons[point.weaponId].location={kind:'reserve'};
      run.world.emplacements=run.world.emplacements.filter(p=>p.id!==action.pointId);
      run.world.mines=run.world.mines.filter(p=>p.id!==action.pointId);
    }
  } else if(action.type==='scrap-wreck') {
    const body=run.world.wrecks.find(w=>w.id===action.wreckId && w.hp>0);
    if(!body || !ECONOMY.scrapWreck[body.type]) return fail('wreck-unavailable');
    refund=ECONOMY.scrapWreck[body.type];run.world.wrecks=run.world.wrecks.filter(w=>w.id!==body.id);
  } else if(action.type==='scrap-weapon') {
    const gun=availableWeapon(run,action.weaponId);
    if(!gun || gun.location.kind!=='reserve') return fail('reserve-weapon-required');
    refund=ECONOMY.scrapWeapon;delete run.weapons[gun.id];
  } else if(action.type==='repair') {
    if(!Number.isInteger(action.amount) || action.amount<=0) return fail('invalid-repair');
    if(action.amount>run.repairAvailable || action.amount>run.world.base.maxHp-run.world.base.hp) return fail('repair-unavailable');
    cost=Math.ceil(action.amount/ECONOMY.repairHpPerScrap);
    if(run.scrap<cost) return {...fail('insufficient-scrap'),required:cost};
    run.world.base.hp+=action.amount;run.repairAvailable-=action.amount;
  } else return fail('unknown-command');
  run.scrap+=refund-cost;
  return {ok:true,cost,refund,events:[{type:'workshop-applied',action:clone(action),cost,refund}],reason:null,...barricadeDetails};
}
function command(run,action,geometry,{preview=false}={}) {
  if(run.phase!=='prep') return {...fail('preparation-only'),state:preview?clone(run):run};
  const draft=clone(run);
  const result=apply(draft,action||{},geometry);
  if(!result.ok) return {...result,state:preview?draft:run};
  if(preview) return {...result,state:draft,events:[]};
  draft.history.push({...snapshot(run),action:clone(action)});
  Object.assign(run,draft);
  return {...result,state:run};
}
function undo(run) {
  if(run.phase!=='prep') return {...fail('preparation-only'),state:run};
  if(!run.history.length) return {...fail('nothing-to-undo'),state:run};
  const upgrades=Object.fromEntries(Object.values(run.weapons).map(w=>[w.id,[...w.upgrades]]));
  const previous=run.history.pop();
  for(const key of preparationFields) run[key]=previous[key];
  for(const weapon of Object.values(run.weapons)) weapon.upgrades=[...new Set([...weapon.upgrades,...(upgrades[weapon.id]||[])])];
  if(run.upgrades.includes('barricade')) {
    for(const point of run.world.emplacements) {
      if(point.kind==='barricade' && !point.upgrades.includes('barricade')) {
        point.maxHp*=UPGRADE_EFFECTS.barricade;point.hp*=UPGRADE_EFFECTS.barricade;point.upgrades.push('barricade');
      }
    }
  }
  return {ok:true,state:run,cost:0,refund:0,events:[{type:'workshop-undone'}],reason:null};
}
function canStart(run) {
  if(!['deployment','prep'].includes(run.phase)) return {ok:false,reason:'preparation-only'};
  const gun=run.weapons[run.world.player.weaponId];
  if(!gun || gun.location.kind!=='tank') return {ok:false,reason:'tank-weapon-required'};
  if(run.vehicle==='spider' && run.weapons[run.world.player.secondaryWeaponId]?.location.kind!=='secondary') return {ok:false,reason:'tank-weapon-required'};
  if(reserveWeapons(run).length>2) return {ok:false,reason:'reserve-overflow'};
  if(run.upgradeOffers.length && !run.upgradeChosen) return {ok:false,reason:'upgrade-choice-required'};
  return {ok:true,reason:null};
}
module.exports={command,undo,canStart,armorOffer,connectionCost};
