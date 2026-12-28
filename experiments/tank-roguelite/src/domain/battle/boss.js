'use strict';

const { BATTLE, ENEMIES } = require('../../content/vehicles.js');
const { DEFENSES } = require('../../content/economy.js');
const { applyDamage, fireWeapon, weaponStats, canReachTarget } = require('./weapons.js');
const { layerDamage } = require('./barricades.js');
const { angleDifference, playerDamage } = require('./vehicles.js');
const { driveWithBarricades } = require('./barricade-movement.js');
const { baseAim, decisiveShot, decisiveHit, threateningPoint, blockingObject } = require('./targets.js');
const { observe, visibleMines } = require('./tactics.js');
const { stepMines, segmentDistance, mineReach, canStopBoss } = require('./defenses.js');

const spec = BATTLE.boss, vehicle = ENEMIES.boss;
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const bearing = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const point = (a,angle,d) => ({x:a.x+Math.cos(angle)*d,y:a.y+Math.sin(angle)*d});

function turn(actor,field,goal,step) {
  const delta = angleDifference(actor[field],goal);
  actor[field] += Math.max(-step,Math.min(step,delta));
  return Math.abs(delta) <= step + 1e-8;
}

function gap(at,o) {
  if (o.w) return Math.hypot(Math.max(0,Math.abs(at.x-o.x)-o.w/2),Math.max(0,Math.abs(at.y-o.y)-o.h/2));
  return distance(at,o)-o.r;
}

// Clip the entire segment with the same swept circle used for navigation.
// Sliding on a single axis would escape the telegraph at a corner.
function sweep(run,boss,to,geometry,ignore=[]) {
  const free = p => geometry.segmentFree(run,boss,boss,p,ignore);
  if (free(to)) return {end:to};
  let lo=0, hi=1;
  const at = f => ({x:boss.x+(to.x-boss.x)*f,y:boss.y+(to.y-boss.y)*f});
  for (let i=0;i<22;i++) {
    const mid=(lo+hi)/2;
    if (free(at(mid))) lo=mid; else hi=mid;
  }
  const end=at(lo), ahead=at(hi+.00001);
  const w=run.world;
  const hit=[w.player,w.base,...w.wrecks,...w.emplacements,...w.enemies].find(o=>
    o!==boss && o.hp>0 && o.alive!==false && !ignore.includes(o.id) &&
    gap(end,o)<=boss.r+.00002 && gap(ahead,o)<gap(end,o));
  return {end,hit:hit||{kind:'wall'}};
}

function openingBlocker(run,boss,geometry) {
  const {base,player}=run.world;
  // Forecast the static obstacle as in the gate preview. Allies still
  // collide during the actual drive and are shown in the live forecast.
  const ignored=[player.id,...run.world.enemies.map(e=>e.id)];
  const {hit,end}=sweep(run,boss,base,geometry,ignored);
  if (hit && ['barricade','wreck','point'].includes(hit.kind) && distance(boss,end)>=spec.runUp+.05)
    return {hit,end};
  return null;
}

function impactOnTank(boss,contact) {
  const d=distance(boss.chargeStart||boss,contact);
  return Math.floor(spec.tankDamage*Math.min(1,(d+1e-5)/spec.runUp));
}

function forecast(run,boss,geometry) {
  const {player,mines}=run.world;
  const current=sweep(run,boss,boss.chargeEnd,geometry);
  const mined=end=>mines.some(m=>canStopBoss(m,boss) &&
    segmentDistance(boss,end,m)<=mineReach(m,boss)+1e-8);
  const tankFirst=current.hit===player && !mined(current.end);
  const beyond=current.hit===player?sweep(run,boss,boss.chargeEnd,geometry,[player.id]):current;
  // Launch eligibility and contact damage are separate. A friendly hull
  // behind the player can still move away during the warning.
  const blockedByAlly=boss.bossPhase==='warning' && beyond.hit?.kind==='enemy';
  const tankDamage=playerDamage(run,tankFirst?impactOnTank(boss,current.end):spec.tankDamage);
  const lethalTank=tankFirst && player.hp<=tankDamage+1e-8;
  const {end,hit}=lethalTank?beyond:current;
  const full=point=>distance(boss.chargeStart,point)>=spec.runUp;
  return {kind:mined(end)?'mine':hit?.kind||'lane-end', end, lethalTank, tankDamage, blockedByAlly,
    baseBehind:tankFirst && beyond.hit===run.world.base && !mined(beyond.end) && full(beyond.end),
    damage:full(end)?layerDamage(hit,spec.structureDamage):0};
}

function pauseBoss(boss, reason, emit) {
  boss.bossPhase='pause';
  boss.phaseTime=spec.pauseSeconds+(DEFENSES[reason]?.extraPause||0);
  boss.stopReason=reason;
  boss.gunLock=null;
  boss.driveSpeed=0;
  emit('boss-pause',{enemyId:boss.id,x:boss.x,y:boss.y,seconds:boss.phaseTime,reason});
}

function drive(run,boss,destination,dt,geometry,emit,reverse=false) {
  const from={x:boss.x,y:boss.y};
  const {end,hit}=sweep(run,boss,destination,geometry);
  Object.assign(boss,end);
  const travel=distance(from,end)*(reverse?-1:1);
  boss.trackDistance=(boss.trackDistance||0)+travel;
  boss.driveSpeed=travel/dt;
  if (stepMines(run,boss,from,geometry,emit)) {
    if (boss.alive) pauseBoss(boss,'mine',emit);
    return {interrupted:true};
  }
  return {hit};
}

// Do not announce a charge into a friendly hull, even on a fallback
// route that ignored moving vehicles. Show the lane to the screen first.
function yieldToAlly(run,boss,end,geometry) {
  const {hit}=sweep(run,boss,end,geometry,[run.world.player.id]);
  if(hit?.kind!=='enemy')return false;
  boss.waitingLane=end;
  boss.retry=.25;
  // Give the screen a stable line to clear. If the driver and its
  // guard sidestep together, they can block each other all the way to HQ.
  boss.waitingSince??=run.world.time;
  if(run.world.time-boss.waitingSince<.85)return true;
  const heading=bearing(boss,end);
  const cross=(hit.y-boss.y)*Math.cos(heading)-(hit.x-boss.x)*Math.sin(heading);
  const away=cross>=0?-1:1;
  for(const turn of [0,away*.85,away*1.35,-away*1.35]){
    const next=point(boss,heading+turn,1.25);
    if(geometry.segmentFree(run,boss,boss,next)){
      boss.waypoint=next;
      boss.waitingSince=null;
      break;
    }
  }
  return true;
}

function beginWarning(run,boss,end,intent,geometry,emit) {
  if(yieldToAlly(run,boss,end,geometry))return;
  boss.waitingLane=null;
  boss.waitingSince=null;
  boss.probed=true;
  boss.firedBeforeRam=intent==='decoy';
  boss.aimUntil=null;
  const phaseTime=spec.warningSeconds-(boss.stage-1)*.15;
  const a=bearing(boss,end);
  Object.assign(boss,{bossPhase:'warning',phaseTime,intent,chargeStart:{x:boss.x,y:boss.y},
    chargeEnd:end,chargeDirection:{x:Math.cos(a),y:Math.sin(a)},driveSpeed:0,chargeSpeed:0});
  boss.threat=forecast(run,boss,geometry);
  emit('boss-warning',{enemyId:boss.id,x:boss.x,y:boss.y,endX:end.x,endY:end.y,width:boss.r*2,seconds:phaseTime,intent});
}

function charge(run,boss,dt,geometry,emit) {
  const end=boss.chargeEnd, d=distance(boss,end);
  // Accelerate out of the wind-up, brake before the fixed endpoint.
  const speed=Math.min(spec.chargeSpeed,(boss.chargeSpeed??spec.chargeSpeed)+dt*50,Math.sqrt(100*d));
  boss.chargeSpeed=speed;
  const to=d<=speed*dt?end:point(boss,bearing(boss,end),speed*dt);
  const source={ownerId:boss.id,mountId:boss.id,weaponId:null,weaponType:'charge',side:'enemy'};
  let result=drive(run,boss,to,dt,geometry,emit);
  if (result.interrupted) return;
  if (result.hit===run.world.player) {
    applyDamage(run,result.hit,impactOnTank(boss,boss),source,geometry,emit);
    if (result.hit.alive) return pauseBoss(boss,'player',emit);
    result=drive(run,boss,to,dt,geometry,emit);
    if (result.interrupted) return;
  }
  if (result.hit) {
    const hit=result.hit;
    if (distance(boss.chargeStart||boss,boss)>=spec.runUp && hit.kind!=='enemy')
      applyDamage(run,hit,spec.structureDamage,source,geometry,emit);
    pauseBoss(boss,hit.kind,emit);
  } else if (to===end) pauseBoss(boss,'lane-end',emit);
}

// Compare the final shot and ram once the player has spent a distraction.
// Estimate time to contact, including hull rotation and acceleration.
function finishingRam(run,boss,geometry) {
  const {base,time}=run.world;
  if(boss.bossPhase!=='move' || boss.gunLock || time<boss.nextRam ||
      gap(boss,base)-boss.r<spec.runUp || gap(boss,base)-boss.r>spec.chargeLength)return;
  const {hit,end}=sweep(run,boss,base,geometry);
  const travel=distance(boss,end);
  if(hit!==base || travel<spec.runUp || travel>=spec.chargeLength-.05)return;
  if(visibleMines(run,boss,geometry).some(m=>canStopBoss(m,boss) &&
      segmentDistance(boss,end,m)<=mineReach(m,boss)))return;
  const turn=Math.abs(angleDifference(boss.bodyAngle,bearing(boss,base)))/spec.turnRate;
  const windup=Math.max(turn,spec.warningSeconds-(boss.stage-1)*.15);
  const arrival=windup+travel/spec.chargeSpeed+spec.chargeSpeed/(2*50);
  if(decisiveHit(run,boss,geometry,spec.structureDamage,arrival,arrival))return arrival;
}

// The turret marks a fixed point before firing. Moving across the sightline
// after lock-on can make it miss. Recovery and charging interrupt a lock.
function aimGun(run,boss,dt,geometry,emit) {
  const {player,base}=run.world;
  const disabled=['pause','charge','warning'].includes(boss.bossPhase);
  const visible=player.alive && canReachTarget(run,boss,player,geometry);
  const siege=boss.siegeTarget && [base,...run.world.emplacements,...run.world.wrecks]
    .find(o=>o.id===boss.siegeTarget && canReachTarget(run,boss,o,geometry));
  const aim=baseAim(run,boss,geometry,vehicle);
  const gun=weaponStats(run,boss);
  const finish=!visible && decisiveShot(run,boss,aim,geometry,gun);
  // Only the first distraction can redirect the hull or hold it for a turn.
  // Subsequent shots still prefer a visible player as the hull advances.
  const bait=!disabled&&visible&&!boss.firedBeforeRam&&!boss.gunLock;
  if(bait && boss.bossPhase==='move' && boss.cooldown>0 && !(boss.retry>0) &&
     !(run.world.time<boss.nextRam) && distance(boss,player)>=spec.runUp+boss.r+player.r){
    const end=point(boss,bearing(boss,player),Math.min(spec.chargeLength,distance(boss,player)));
    boss.waypoint=null;
    beginWarning(run,boss,end,'decoy',geometry,emit);
    return true;
  }
  const ram=!bait&&finishingRam(run,boss,geometry);
  if(ram){
    const turnTime=aim && Math.abs(angleDifference(boss.angle,bearing(boss,aim)))/vehicle.turretTurnRate;
    const shot=finish?Math.max(boss.cooldown,turnTime)+spec.lockSeconds+gap(boss,base)/gun.speed:Infinity;
    if(ram<=shot){
      boss.waypoint=null;
      const end=point(boss,bearing(boss,base),Math.min(spec.chargeLength,distance(boss,base)));
      beginWarning(run,boss,end,'ram',geometry,emit);
      return true;
    }
  }
  observe(run,boss,geometry);
  const turret=threateningPoint(run,boss,geometry);
  const direct=aim && {...aim,id:base.id,kind:'base'};
  // Limit tracking time: circling the turret cannot freeze the hull.
  if(bait && boss.cooldown<=0)boss.aimUntil??=run.world.time+Math.PI/vehicle.turretTurnRate;
  const suppress=bait&&boss.cooldown<=0&&run.world.time<=boss.aimUntil;
  // In the last third take the open line instead of starting another
  // non-lethal lock. There is no new wind-up during committed actions.
  if(!suppress && boss.stage===3 && !disabled && !boss.gunLock && !finish && boss.bossPhase==='move' &&
     !(run.world.time<boss.nextRam) && !(boss.retry>0)){
    const lane=sweep(run,boss,base,geometry,[player.id]);
    const d=distance(boss,lane.end);
    if(lane.hit===base && d>=spec.runUp && d<spec.chargeLength-.05){
      boss.waypoint=null;
      beginWarning(run,boss,point(boss,bearing(boss,base),Math.min(spec.chargeLength,distance(boss,base))),'ram',geometry,emit);
      return true;
    }
  }
  const target=visible?player:finish?direct:siege || turret || direct;
  if (disabled) boss.gunLock=null;
  const sight=boss.gunLock||target||base;
  const aligned=turn(boss,'angle',bearing(boss,sight),vehicle.turretTurnRate*dt);
  if (!aligned || disabled || boss.cooldown>0) {
    return !disabled && (finish || suppress) && !boss.gunLock;
  }
  if (!boss.gunLock && target) {
    boss.gunLock={x:target.x,y:target.y,time:spec.lockSeconds,kind:target.kind};
    emit('boss-aim',{enemyId:boss.id,targetId:target.id,x:target.x,y:target.y,seconds:spec.lockSeconds});
  } else if (boss.gunLock) {
    boss.gunLock.time-=dt;
    if (boss.gunLock.time<=1e-8) {
      const end=point(boss,bearing(boss,boss.gunLock),gun.range);
      if(geometry.raycast(run,boss,end)?.kind==='enemy'){
        boss.gunLock=null;
        return;
      }
      fireWeapon(run,boss,boss.gunLock,geometry,emit);
      if(boss.gunLock.kind==='player')boss.firedBeforeRam=true;
      boss.cooldown-=.35*(boss.stage-1);
      boss.nextRam=run.world.time+.45;
      boss.gunLock=null;
    }
  }
}

function retreat(run,boss,geometry) {
  const {base}=run.world;
  const away=bearing(base,boss);
  const sign=boss.flank||1;
  for (const length of [4.6,3,1.8]) {
    for (const offset of [.72,-.72,.35,-.35,0,1.3,-1.3]) {
      const end=point(boss,away+offset*sign,length);
      if (geometry.segmentFree(run,boss,boss,end)) {
        boss.flank=-sign;
        return end;
      }
    }
  }
  return null;
}

function steer(run,boss,dt,geometry,emit) {
  const reverse=boss.bossPhase==='maneuver';
  const end=boss.waypoint;
  if (!turn(boss,'bodyAngle',bearing(boss,end)+(reverse?Math.PI:0),spec.turnRate*dt)) return;
  const d=distance(boss,end);
  const budget=vehicle.speed*(1+.15*(boss.stage-1))*dt;
  const destination=point(boss,bearing(boss,end),Math.min(d,budget));
  const result=driveWithBarricades(run,boss,destination,budget,dt,
    to=>drive(run,boss,to,dt,geometry,emit,reverse));
  if (result.interrupted) { boss.waypoint=null; return; }
  if (distance(boss,end)<1e-8 || result.hit) {
    boss.waypoint=null;
    boss.bossPhase='move';
    if (result.hit) boss.stopReason=result.hit.kind;
  }
}

// Prefer a real impact over a probe, flank or detour. The turret handles the player.
function plan(run,boss,geometry,emit) {
  const {base,player}=run.world;
  boss.waitingLane=null;
  const close=gap(boss,base)-boss.r<spec.runUp+.1;
  const direct=sweep(run,boss,base,geometry,[player.id]);
  const travel=distance(boss,direct.end);
  if(!close && travel>=spec.runUp && travel<spec.chargeLength-.05 &&
      ['base','barricade','wreck','point'].includes(direct.hit?.kind)){
    boss.stopReason=null;
    boss.siegeTarget=null;
    const goal=direct.hit===base?'ram':'breach';
    return beginWarning(run,boss,point(boss,bearing(boss,base),Math.min(spec.chargeLength,distance(boss,base))),goal,geometry,emit);
  }
  if (close && (boss.stage===3 || boss.intent==='corner' || boss.siegeTarget) &&
      canReachTarget(run,boss,base,geometry) && !canReachTarget(run,boss,player,geometry)) {
    // Only settle for a stationary siege if the gun can actually target HQ.
    // With the turret distracted, back out for another run-up if possible.
    boss.siegeTarget=base.id;
    boss.retry=.45;
    return;
  }
  const reset=close || (boss.stopReason && boss.intent==='advance' && boss.entryLane && distance(boss,base)<6) || ['base','barricade','wreck','point','player','wall','enemy'].includes(boss.stopReason);
  boss.stopReason=null;
  if (reset) {
    const end=retreat(run,boss,geometry);
    if (end) {
      boss.bossPhase='maneuver';boss.waypoint=end;
      return;
    }
  }
  // A direct blockade at the gate can absorb the probe instead of
  // funneling the boss through a narrow gap straight to HQ.
  if (boss.openingTarget) {
    const target=[...run.world.emplacements,...run.world.wrecks].find(o=>o.id===boss.openingTarget);
    boss.openingTarget=null;
    if (target) {
      const d=distance(boss,target), heading=bearing(boss,target);
      if(d-target.r-boss.r>spec.chargeLength-.1){
        // Move into reach instead of extending the telegraph or stopping just short.
        boss.waypoint=point(boss,heading,d-target.r-boss.r-spec.chargeLength+.25);
        boss.openingTarget=target.id;
        return;
      }
      return beginWarning(run,boss,point(boss,heading,Math.min(d,spec.chargeLength)),'breach',geometry,emit);
    }
  }
  let goal=base, path=geometry.path(run,boss,base);
  if (!path) {
    goal=(geometry.arena?.bridge && geometry.barricadeObstruction(run,boss,base)) ||
      blockingObject(run,boss,base,geometry) || base;
    if (goal!==base) path=geometry.path(run,boss,goal);
  }
  const points=(path||[]).filter(p=>distance(boss,p)>.02);
  const next=points[0], corner=points.length>1;
  if (corner && distance(boss,next)<spec.minimumLane) {
    boss.waypoint=next;
    return;
  }
  // With no space for a run-up the gun can still break a blockade.
  if (!path || gap(boss,goal)-boss.r<spec.runUp) {
    const blocker=blockingObject(run,boss,base,geometry);
    const target=[goal,blocker].find(o=>o && canReachTarget(run,boss,o,geometry));
    if (target) boss.siegeTarget=target.id;
    else if (next) boss.waypoint=next;
    else boss.stopReason='wall';
    boss.retry=.45;
    return;
  }
  boss.siegeTarget=null;
  const initial=boss.entryLane && !boss.probed && boss.stage===1;
  let target=corner?next:goal, intent=corner?'corner':'ram';
  // A clear path to an exposed edge need not be clear to the centre.
  if (!corner && next && sweep(run,boss,goal,geometry,[player.id]).hit?.id!==goal.id) {
    target=point(boss,bearing(boss,next),distance(boss,next)+.2);
  }
  let length=spec.chargeLength;
  if (initial) {
    length=4;
    intent='advance';
  }
  if (intent==='ram') {
    // Don't end a capped rush a few pixels short, retreat and repeat.
    // Close the excess at cruising speed before committing to this lane.
    const {hit,end}=sweep(run,boss,target,geometry,[player.id]);
    const d=distance(boss,end);
    if (hit && d>length-.1 && d<length+spec.runUp+.2) {
      boss.waypoint=point(boss,bearing(boss,target),d-length+.25);
      return;
    }
  }
  const end=point(boss,bearing(boss,target),Math.min(length,distance(boss,target)));
  beginWarning(run,boss,end,intent,geometry,emit);
}

function advanceBoss(run,boss,dt,geometry,emit) {
  const stage=boss.hp<=boss.maxHp/3?3:boss.hp<=boss.maxHp*2/3?2:1;
  if (boss.stage!==stage) {
    boss.stage=stage;
    emit('boss-stage',{enemyId:boss.id,stage,hp:boss.hp});
  }
  boss.driveSpeed=0;
  if (!boss.bossPhase) {
    boss.bossPhase='move';
    if (boss.entryLane) {
      const block=openingBlocker(run,boss,geometry);
      if (block) boss.openingTarget=block.hit.id;
      const length=block?Math.min(1.1,distance(boss,block.end)-spec.runUp-.04):1.1;
      const end=point(boss,boss.bodyAngle,length);
      if (geometry.segmentFree(run,boss,boss,end)) boss.waypoint=end;
    }
  }
  if (aimGun(run,boss,dt,geometry,emit)) return;
  if (boss.bossPhase==='charge') {
    charge(run,boss,dt,geometry,emit);
    if (boss.bossPhase==='charge') boss.threat=forecast(run,boss,geometry);
    return;
  }
  if (boss.bossPhase==='pause') {
    boss.phaseTime=Math.max(0,boss.phaseTime-dt);
    if (!boss.phaseTime) boss.bossPhase='move';
    return;
  }
  if (boss.bossPhase==='warning') {
    const aligned=turn(boss,'bodyAngle',bearing(boss,boss.chargeEnd),spec.turnRate*dt);
    boss.phaseTime=Math.max(0,boss.phaseTime-dt);
    boss.threat=forecast(run,boss,geometry);
    if (!boss.phaseTime && aligned) {
      if(yieldToAlly(run,boss,boss.chargeEnd,geometry)){
        boss.bossPhase='move';
        return;
      }
      boss.bossPhase='charge';boss.gunLock=null;
      emit('boss-charge',{enemyId:boss.id,x:boss.x,y:boss.y,endX:boss.chargeEnd.x,endY:boss.chargeEnd.y,width:boss.r*2,intent:boss.intent});
    }
    return;
  }
  // A locked shot and a ram always have separate warning windows. Let
  // a committed shell clear the lane before the next telegraph.
  if (boss.gunLock || run.world.time<boss.nextRam) return;
  if (boss.retry>0) {boss.retry-=dt;return;}
  if (!boss.waypoint) plan(run,boss,geometry,emit);
  if (boss.waypoint) steer(run,boss,dt,geometry,emit);
}

function stepBoss(run,boss,dt,geometry,emit) {
  advanceBoss(run,boss,dt,geometry,emit);
  const lock=boss.gunLock;
  if (!lock) return;
  // The barrel tracks a fixed point during the wind-up. The shell can
  // continue past that point if the player leaves the line of fire.
  const goal=point(boss,bearing(boss,lock),vehicle.range);
  const player=run.world.player;
  const hit=geometry.raycast(run,boss,goal);
  lock.intercept=hit?.object===player;
  const beyond=lock.intercept?geometry.raycast(run,boss,goal,{excludeIds:[player.id]}):hit;
  lock.behind=beyond?.kind;
  lock.end=point(boss,bearing(boss,lock),vehicle.range*(beyond?.t??1));
}

function stepBossMines(run,from,dt,geometry,emit) {
  const w=run.world,p=w.player;
  if(!w.bossMines?.length||!p.alive)return;
  w.bossMines=w.bossMines.filter(m=>{
    if(!p.alive||w.time+1e-8<m.armAt)return true;
    // Respawning is a teleport. Only sweep live movement since arming.
    const f=from?Math.min(1,Math.max(0,(w.time-m.armAt)/dt)):0;
    const start=f?{x:p.x+(from.x-p.x)*f,y:p.y+(from.y-p.y)*f}:p;
    if(segmentDistance(start,p,m)>m.r)return true;
    applyDamage(run,p,spec.mineDamage,{ownerId:m.owner,mountId:m.owner,side:'enemy',weaponType:'boss-mine'},geometry,emit);
    return false;
  });
}
module.exports={stepBoss,pauseBoss,openingBlocker,stepBossMines};
