'use strict';

const { BATTLE } = require('../../content/vehicles.js');
const { canReachTarget, weaponStats } = require('./weapons.js');
const { segmentDistance, mineReach, isMineHidden } = require('./defenses.js');
const { driveWithBarricades } = require('./barricade-movement.js');

const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const rank = {boss:4,heavy:3,medium:2,light:1};
const active = e => e.alive !== false && e.hp > 0;
const assault = e => e.type==='heavy' || e.type==='boss';

function assignRoles(world) {
  const combat=world.enemies.filter(e=>active(e) && rank[e.type]);
  const sapper=world.enemies.find(e=>e.type==='sapper' && active(e) && !e.entry &&
    e.fields?.some(id=>world.mines.some(m=>m.id===id && m.charges)));
  const strongest=group=>group.reduce((a,b)=>{
    if(!a || rank[a.type]<rank[b.type])return b;
    if(a.type===b.type && a.duty==='flank' && b.duty==='advance')return b;
    return a;
  },null);
  for(const unit of combat){
    const peers=combat.filter(e=>e.entryLane===unit.entryLane);
    // Keep a breakthrough vehicle as the formation anchor. During a call,
    // entry or recovery, delegate pressure to a mobile vehicle on this route.
    // Keep an earlier patrol on its mission when the close screen joins.
    // The patrol can still help if the actual guards have been destroyed.
    const anchor=strongest(peers);
    const screened=anchor.columnId && peers.some(e=>e!==anchor && e.columnId===anchor.id);
    const patrol=screened && unit.columnId!==anchor.id && !anchor.waitingLane;
    let lead=patrol?strongest(peers.filter(e=>e.columnId!==anchor.id)):anchor;
    const driver=strongest(peers.filter(e=>!e.radio && !e.entry && e.bossPhase!=='pause')) || lead;
    if(!patrol && unit.type==='medium' && !assault(lead)){
      const nearby=combat.filter(e=>assault(e) && distance(e,unit)<4);
      lead=nearby.find(e=>e.id===unit.leaderId) ||
        nearby.sort((a,b)=>distance(unit,a)-distance(unit,b))[0] || lead;
    }
    unit.leaderId=lead.id;
    const reinforcement=unit.duty==='flank' && unit.groupId==='escort' && combat.some(e=>e.type==='boss');
    // A runner in each pair keeps advancing even if an earlier patrol
    // has already supplied the lane's lead vehicle.
    const runner=unit.type==='light' && unit.duty==='advance';
    unit.onPoint=runner || (unit===driver && !reinforcement && (peers.length>1 || !!unit.groupId));
    unit.wing=peers.filter(e=>e.type===unit.type).indexOf(unit)%2 ? -1 : 1;
  }
  // Prefer one spare medium near the sapper and keep that assignment stable.
  const available=sapper && combat.filter(e=>!e.onPoint && !e.entry && !e.radio && !assault(e) &&
    e.entryLane===sapper.entryLane && distance(e,sapper)<=4);
  const helper=sapper && (available.find(e=>e.supportId===sapper.id) ||
    available.sort((a,b)=>rank[b.type]-rank[a.type] || distance(a,sapper)-distance(b,sapper))[0]);
  for(const unit of combat)unit.supportId=unit===helper?sapper.id:null;
}

const reaction=.35;
function recognised(world,unit,id){
  const memory=unit.contacts?.[id];
  return !!memory && world.time-memory.since+1e-8>=reaction && world.time-memory.at<=2;
}

// One clock per observed source. Two shooters cannot reset each other's
// reaction delays. A contact never gives the gun coordinates behind cover.
function observe(run,unit,geometry) {
  const {time,player,base,emplacements,projectiles,enemies}=run.world;
  const contacts=unit.contacts??={};
  for(const id of Object.keys(contacts))if(time-contacts[id].at>2)delete contacts[id];
  const protectedUnits=enemies.filter(e=>active(e) && (e===unit || e.id===unit.supportId ||
    (e.id===unit.leaderId && distance(unit,e)<=4)));
  function notice(id,weapon,at,victim){
    if(!id || weapon==='mine' || time-at>2 || contacts[id]?.at>=at)return;
    contacts[id]={id,weapon,at,victim,since:contacts[id]?.since??time};
  }
  for(const ally of protectedUnits){
    const hits=ally.recentHits ? Object.values(ally.recentHits) : [ally.lastAttackSource];
    for(const hit of hits)if(hit)notice(hit.mountId,hit.weaponType,hit.at??time,ally.id);
  }
  for(const p of projectiles){
    if(p.source.side!=='player' || distance(p,unit)>8 || !geometry.visible(run,unit,p,{excludeIds:p.excludeIds}))continue;
    const end={x:p.x+p.dx*p.remaining,y:p.y+p.dy*p.remaining};
    const victim=protectedUnits.find(e=>segmentDistance(p,end,e)<e.r+.2);
    if(victim)notice(p.source.mountId,p.source.weaponType,time,victim.id);
  }
  const sources=[player,base,...emplacements];
  for(const point of emplacements){
    if(point.kind==='point' && time-point.lastFiredAt<=.1 && distance(unit,point)<=10 &&
        geometry.visible(run,unit,point))notice(point.id,run.weapons[point.weaponId]?.type,point.lastFiredAt);
  }
  const known=Object.values(contacts).filter(m=>recognised(run.world,unit,m.id));
  known.sort((a,b)=>Number(b.victim===unit.supportId)-Number(a.victim===unit.supportId) || b.at-a.at);
  unit.contact=null;
  for(const memory of known){
    const source=sources.find(s=>s.id===memory.id && active(s));
    if(!source || distance(unit,source)>10 || !geometry.visible(run,unit,source))continue;
    unit.contact=memory;
    return source;
  }
  return null;
}

function offset(from, to, along, lateral) {
  const d=distance(from,to)||1, x=(to.x-from.x)/d, y=(to.y-from.y)/d;
  return {x:from.x+x*along-y*lateral,y:from.y+y*along+x*lateral};
}

function visibleMines(run,actor,geometry) {
  return run.world.mines.filter(m=>m.charges && !isMineHidden(m) && distance(actor,m)<=BATTLE.sapper.sight &&
    geometry.visible(run,actor,m));
}

function safe(run,actor,to,geometry,mines) {
  return geometry.segmentFree(run,actor,actor,to) &&
    !mines.some(m=>segmentDistance(actor,to,m)<=mineReach(m,actor));
}

// Step out of the leader's barrel or charge path, even if the threat remains.
// A guard can screen a shot with its real hull, never with a damage modifier.
function formationMove(run,unit,lead,threat,geometry) {
  const sapper=run.world.enemies.find(e=>e.id===unit.supportId && active(e));
  if(!lead || unit===lead || (!sapper && (!assault(lead) || lead.entry || distance(lead,unit)>4)))return null;
  const {base}=run.world;
  const barricade=lead.barricadeLane && run.world.emplacements.find(point=>point.id===lead.barricadeLane && point.hp>0);
  const lane=lead.sprint?.end || lead.waitingLane || (['warning','charge'].includes(lead.bossPhase) && lead.chargeEnd) || barricade;
  const reach=weaponStats(run,lead).range;
  const target=lane || (distance(lead,base)<=reach+1 && geometry.visible(run,lead,base,{excludeIds:[unit.id]}) && base) ||
    (threat && (distance(lead,threat)<=reach || sprintEnd(run,lead,threat,geometry,[unit.id])) && threat);
  const spacing=unit.r+lead.r+.18;
  if(barricade && unit.barricadeYield?.id===barricade.id &&
      segmentDistance(lead,target,unit.barricadeYield.pos)>=spacing &&
      (distance(unit,unit.barricadeYield.pos)<.06 || safe(run,unit,unit.barricadeYield.pos,geometry,visibleMines(run,unit,geometry)))) {
    return {pos:unit.barricadeYield.pos,intent:'clear'};
  }
  if(target && segmentDistance(lead,target,unit)<spacing){
    const across=offset(lead,target,0,1);
    const side=(unit.x-lead.x)*(across.x-lead.x)+(unit.y-lead.y)*(across.y-lead.y)>=0?1:-1;
    for(const sign of [side,-side]){
      const pos=offset(unit,{x:unit.x+target.x-lead.x,y:unit.y+target.y-lead.y},0,(barricade?spacing+.08:.85)*sign);
      if(safe(run,unit,pos,geometry,visibleMines(run,unit,geometry))){
        if(barricade) unit.barricadeYield={id:barricade.id,pos};
        return {pos,intent:'clear'};
      }
    }
  }
  // A committed ram or sprint takes priority over stepping into a line of fire.
  if(lane || unit.onPoint)return null;
  if(sapper && threat && unit.contact.victim===sapper.id){
    if(unit.contact.weapon==='cannon' && distance(sapper,threat)>2 &&
        geometry.visible(run,sapper,threat,{excludeIds:[unit.id]})){
      const pos=offset(sapper,threat,1.55,0);
      if(safe(run,unit,pos,geometry,visibleMines(run,unit,geometry)))return {pos,intent:'screen'};
    }
    // Suppress without bunching up on the roller or following a retreating player.
    if(canReachTarget(run,unit,threat,geometry))return {pos:unit,intent:'support'};
  }
  if(!assault(lead) || unit.type!=='medium')return null;
  if(threat && ['flame','tesla'].includes(unit.contact.weapon) && distance(lead,unit)<3.2){
    // Leave the line on the side we already occupy, within support distance.
    const away=offset(lead,unit,3.3,0);
    const pos=offset(away,base,.65,0);
    if(distance(pos,lead)>distance(unit,lead) && safe(run,unit,pos,geometry,visibleMines(run,unit,geometry)))
      return {pos,intent:'spread'};
  }
  if(target) return null;
  if(threat && unit.contact.weapon==='cannon' && distance(lead,threat)>2 &&
      geometry.visible(run,lead,threat,{excludeIds:[unit.id]})){
    const pos=offset(lead,threat,1.65,0);
    if(safe(run,unit,pos,geometry,visibleMines(run,unit,geometry)))return {pos,intent:'screen'};
  }
  if(distance(unit,lead)>2.35 && distance(unit,base)<distance(lead,base)){
    const pos=offset(lead,base,1.8,unit.wing);
    if(safe(run,unit,pos,geometry,visibleMines(run,unit,geometry)))return {pos,intent:'guard'};
  }
  return null;
}

// Bound local detours. Prefer breaking line of sight against a cannon and
// increasing separation against a cone/chain. Always retain forward progress.
function approach(run,unit,next,threat,geometry) {
  const {time,enemies}=run.world;
  if(!next || unit.stuckTime>.5) return null;
  if(unit.decisionUntil>time) {
    const pos=unit.detour;
    return pos && distance(unit,pos)>.08 && geometry.segmentFree(run,unit,unit,pos) ? pos : null;
  }
  unit.detour=null;
  const mines=visibleMines(run,unit,geometry);
  const risk=pos=>mines.some(m=>segmentDistance(unit,pos,m)<=mineReach(m,unit));
  const danger=risk(offset(unit,next,Math.min(distance(unit,next),2),0));
  if(!danger && !threat)return null;
  // Give an already moving hull a chance to dodge a visible round before
  // committing to a slower change of route. Mines take precedence.
  if(!danger && unit.contact.weapon==='cannon' &&
      (time-unit.contact.since<.45 || run.world.projectiles.some(p=>p.source.mountId===threat.id &&
        geometry.visible(run,unit,p,{excludeIds:p.excludeIds}))))return null;
  unit.decisionUntil=time+.7;
  const weapon=threat && unit.contact.weapon;
  const peers=enemies.filter(e=>e!==unit && active(e) && distance(e,unit)<4);
  function score(pos) {
    if(risk(pos))return -100;
    if(!threat)return 0;
    const d=distance(threat,pos);
    if(weapon==='tesla'||weapon==='flame'){
      const gap=Math.min(3.3,...peers.map(e=>distance(pos,e)));
      return gap+(weapon==='flame'?Math.min(d,4):0);
    }
    const cover=geometry.visible(run,threat,pos,{excludeIds:[unit.id]})?0:4;
    return cover+Math.min(1.3,segmentDistance(threat,unit,pos));
  }
  let best=danger?-100:score(offset(unit,next,1,0))+.12;
  for(const side of [unit.wing,-unit.wing])for(const shift of [1,1.65]){
    const pos=offset(unit,next,1.25,side*shift);
    if(!geometry.segmentFree(run,unit,unit,pos))continue;
    const value=score(pos);
    if(value>best){best=value;unit.detour=pos;}
  }
  return unit.detour;
}

// A minimum firing distance is not a reason to stop in the flame cone.
// Reach the near side of the safe arc without backing through the column.
function flameFlank(run,unit,geometry) {
  const {origin,lastSeen}=unit.pressure;
  const mines=visibleMines(run,unit,geometry);
  for(const side of [unit.wing,-unit.wing]){
    for(const angle of [.85,1.2,.55]){
      const pos=offset(lastSeen,origin,4.1*Math.cos(angle),-side*4.1*Math.sin(angle));
      if(distance(origin,pos)<=4 && safe(run,unit,pos,geometry,mines))return pos;
    }
  }
  return null;
}

function sprintEnd(run,unit,threat,geometry,ignore=[]) {
  const {time,base}=run.world, s=BATTLE.sprint;
  if(unit.weaponType!=='flame' || !threat || time<unit.sprintReady || unit.speed===0) return false;
  const range=weaponStats(run,unit).range, gap=distance(unit,threat);
  if(gap<=range || gap>range+s.length || canReachTarget(run,unit,base,geometry))return false;
  const end=offset(unit,threat,Math.min(s.length,gap-1.6),0);
  if(distance(base,end)>distance(base,unit)+.5 || !geometry.segmentFree(run,unit,unit,end,ignore))return false;
  if(visibleMines(run,unit,geometry).some(m=>segmentDistance(unit,end,m)<=mineReach(m,unit)))return false;
  return end;
}

function startSprint(run,unit,threat,geometry,emit) {
  const end=sprintEnd(run,unit,threat,geometry), s=BATTLE.sprint;
  if(!end)return false;
  unit.sprint={start:{x:unit.x,y:unit.y},end,left:s.warning};
  unit.driveSpeed=0;
  unit.intent='sprint';
  emit('sprint-warning',{enemyId:unit.id,x:unit.x,y:unit.y,endX:end.x,endY:end.y,seconds:s.warning});
  return true;
}

function driveSprint(run,unit,dt,geometry) {
  const {end}=unit.sprint;
  unit.bodyAngle=Math.atan2(end.y-unit.y,end.x-unit.x);
  if(unit.sprint.left>0){
    unit.sprint.left=Math.max(0,unit.sprint.left-dt);
    return;
  }
  const travel=BATTLE.sprint.speed*dt, gap=distance(unit,end);
  const pos=offset(unit,end,Math.min(travel,gap),0);
  const free=driveWithBarricades(run,unit,pos,travel,dt,point=>{
    if(!geometry.segmentFree(run,unit,unit,point))return false;
    unit.trackDistance=(unit.trackDistance||0)+distance(unit,point);
    Object.assign(unit,point);
    return true;
  });
  unit.driveSpeed=free?BATTLE.sprint.speed:0;
  if(!free || distance(unit,end)<=1e-8){
    unit.sprint=null;
    unit.sprintReady=run.world.time+BATTLE.sprint.cooldown;
    unit.routeCache=null;
    unit.driveSpeed=0;
  }
}

module.exports={recognised,visibleMines,assignRoles,observe,formationMove,approach,flameFlank,startSprint,driveSprint,offset};
