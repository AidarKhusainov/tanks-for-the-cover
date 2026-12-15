const {command}=require('./workshop.js');
const {UPGRADE_EFFECTS}=require('../../content/weapons.js');
const descriptions={
  turret:{title:'Быстрая башня',description:'Башня поворачивается на 70% быстрее.',targetLabel:'Ваш танк'},
  acceleration:{title:'Быстрый старт',description:'Ускорение танка увеличится на 80%.',targetLabel:'Ваш танк'},
  range:{title:'Дальний огонь',description:'Дальность орудия увеличится на 25%.',targetLabel:'Орудие'},
  'opening-shot':{title:'Первый удар',description:'После 2 секунд без огня первый выстрел наносит на 60% больше урона.',targetLabel:'Орудие'},
  retarget:{title:'Перенос огня',description:'Турели и штаб тратят на смену цели на 60% меньше времени.',targetLabel:'Турели и штаб'},
  barricade:{title:'Усиленная баррикада',description:'Все баррикады получат на 50% больше прочности.',targetLabel:'Баррикады'}
};
const weaponEffect=id=>id==='range'||id==='opening-shot';
function weaponsFor(run,id) {
  return Object.values(run.weapons).filter(w=>!run.pendingWeapons?.includes(w.id) && !w.upgrades?.includes(id));
}
function compatible(run,id,geometry) {
  if(!descriptions[id]) return null;
  if(weaponEffect(id)) {
    const weapons=weaponsFor(run,id);
    if(!weapons.length) return null;
    const gun=weapons.find(w=>w.location.kind!=='reserve')||weapons[0];
    return {active:gun.location.kind!=='reserve',connectionCost:0,weaponId:gun.id};
  }
  if(run.upgrades.includes(id)) return null;
  if(id==='turret'||id==='acceleration') return {active:true,connectionCost:0};
  if(id==='retarget') {
    if(run.world.base.weaponId || run.world.emplacements.some(p=>p.kind==='point'&&p.hp>0&&p.weaponId)) return {active:true,connectionCost:0};
    if(!geometry) return null;
    const reserve=Object.values(run.weapons).filter(w=>w.location.kind==='reserve'&&!run.pendingWeapons.includes(w.id));
    for(const gun of reserve) {
      const base=command(run,{type:'swap',weaponId:gun.id,target:{kind:'base'}},geometry,{preview:true});
      if(base.ok) return {active:false,connectionCost:base.cost};
      for(const body of run.world.wrecks) {
        const point=command(run,{type:'build',kind:'point',weaponId:gun.id,wreckId:body.id},geometry,{preview:true});
        if(point.ok) return {active:false,connectionCost:point.cost};
      }
    }
    return null;
  }
  if(run.world.emplacements.some(p=>p.kind==='barricade'&&p.hp>0)) return {active:true,connectionCost:0};
  if(!geometry) return null;
  for(const body of run.world.wrecks) {
    const built=command(run,{type:'build',kind:'barricade',wreckId:body.id},geometry,{preview:true});
    if(built.ok) return {active:false,connectionCost:built.cost};
  }
  return null;
}
function offerUpgrades(run,order,geometry) {
  if(run.upgradeOffers.length) return run.upgradeOffers;
  if(run.phase!=='prep' || run.upgradeChosen) return [];
  const ids=[...new Set([...(order||[]),...Object.keys(descriptions)])];
  const available=ids.map(id=>({id,availability:compatible(run,id,geometry)})).filter(c=>c.availability);
  const selected=available.slice(0,2);
  if(selected.length && !selected.some(c=>c.availability.active)) {
    const active=available.find(c=>c.availability.active);
    if(active) selected[selected.length-1]=active;
  }
  run.upgradeOffers=selected.map(({id,availability})=>({id,...descriptions[id],connectionCost:availability.connectionCost,...(availability.weaponId?{weaponId:availability.weaponId}:{})}));
  return run.upgradeOffers;
}
function getUpgradeOffers(run) {
  return run.upgradeOffers.map(card=>{
    if(!weaponEffect(card.id))return {...card,available:true,disabledReason:null};
    const weapons=weaponsFor(run,card.id);
    const recipient=weapons.find(w=>w.id===card.weaponId)||weapons.find(w=>w.location.kind==='tank')||weapons[0];
    return {...card,weaponId:recipient?.id??null,available:!!recipient,disabledReason:recipient?null:'weapon-unavailable'};
  });
}
function chooseUpgrade(run,id,weaponId) {
  if(run.phase!=='prep') return {ok:false,events:[],reason:'preparation-only'};
  if(run.upgradeChosen) return {ok:false,events:[],reason:'upgrade-already-chosen'};
  const card=getUpgradeOffers(run).find(c=>c.id===id);
  if(!card) return {ok:false,events:[],reason:'upgrade-not-offered'};
  if(!card.available)return {ok:false,events:[],reason:card.disabledReason};
  let recipient=null;
  if(weaponEffect(id)) {
    recipient=weaponsFor(run,id).find(w=>w.id===(weaponId??card.weaponId));
    if(!recipient) return {ok:false,events:[],reason:'weapon-unavailable'};
    recipient.upgrades.push(id);
  } else {
    if(run.upgrades.includes(id)) return {ok:false,events:[],reason:'upgrade-already-owned'};
    run.upgrades.push(id);
    if(id==='barricade') {
      for(const point of run.world.emplacements) {
        if(point.kind==='barricade'&&point.hp>0&&!point.upgrades.includes(id)) {
          point.maxHp*=UPGRADE_EFFECTS.barricade;point.hp*=UPGRADE_EFFECTS.barricade;point.upgrades.push(id);
        }
      }
    }
  }
  run.upgradeChosen=true;
  return {ok:true,events:[{type:'upgrade-chosen',id,weaponId:recipient?.id??null}],reason:null};
}
module.exports={offerUpgrades,getUpgradeOffers,chooseUpgrade,weaponEffect,weaponsFor};
