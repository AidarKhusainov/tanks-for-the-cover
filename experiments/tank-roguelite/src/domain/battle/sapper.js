'use strict';
const { BATTLE } = require('../../content/vehicles.js');
const { cachedPath, followPath, canFinishHQ } = require('./targets.js');
const { applyDamage } = require('./weapons.js');
const { mineReach, segmentDistance, isMineHidden } = require('./defenses.js');

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const spec=BATTLE.sapper;

// Only report fields that the caller can see on the approach to HQ. Moving
// vehicles are transient, but walls, wrecks and buildings can hide a field.
function spottedFields(run, actor, geometry) {
  const {mines,base,player,enemies}=run.world;
  const nearby=mines.filter(m=>m.charges>0 && !isMineHidden(m) && distance(actor,m)<=spec.sight);
  if (nearby.length<spec.fields) return [];
  const path=geometry.path(run,actor,base);
  if (!path) return [];
  const excludeIds=[player.id,...enemies.map(e=>e.id)];
  const fields=nearby.filter(m=>path.some((p,i)=>i>0 && segmentDistance(path[i-1],p,m)<=mineReach(m,actor))
    && geometry.visible(run,actor,m,{excludeIds}));
  if (fields.length<spec.fields || fields.reduce((n,m)=>n+m.charges,0)<spec.charges) return [];
  return fields.sort((a,b)=>distance(actor,a)-distance(actor,b)).map(m=>m.id);
}

function callForSapper(run, actor, dt, geometry, emit) {
  const w=run.world,lane=actor.entryLane;
  if (!lane || run.wave<spec.firstWave || actor.type==='boss' || actor.type==='sapper') return false;
  if (actor.radio) {
    actor.radio.left-=dt;
    return true;
  }
  if (actor.called || w.mines.length<spec.fields || w.waveTime<actor.scanAt) return false;
  const calls=w.sapperCalls??=[];
  if (calls.length>=spec.perWave || calls.filter(l=>l===lane).length>=spec.perLane) return false;
  actor.scanAt=w.waveTime+.25;
  const fields=spottedFields(run,actor,geometry);
  if (!fields.length || canFinishHQ(run,actor,geometry)) return false;
  // A cancelled attempt uses the slot too, so another tank cannot immediately re-call.
  calls.push(lane);
  actor.radio={left:spec.call,fields};
  actor.called=true;
  actor.driveSpeed=0;
  emit('sapper-call',{enemyId:actor.id,lane,seconds:spec.call,fields});
  return true;
}

// Resolve after projectile hits. A hit on the last tick can still cancel the call.
function resolveCalls(run,emit) {
  const w=run.world;
  for (const actor of w.enemies) {
    if (!actor.radio) continue;
    const {left,fields}=actor.radio,lane=actor.entryLane;
    const cancelled=!actor.alive || w.bossDefeated || w.base.hp<=0 ||
      !w.mines.some(m=>m.charges>0 && fields.includes(m.id));
    if (!cancelled && left>1e-8) continue;
    delete actor.radio;
    if (cancelled) {
      w.effects.push({kind:'sapper-cancelled',x:actor.x,y:actor.y,ttl:1});
      emit('sapper-cancelled',{enemyId:actor.id,lane});
      continue;
    }
    const id=actor.id+':sapper';
    w.queue.push({id,lane,type:'sapper',fields,at:w.waveTime+spec.delay});
    emit('sapper-called',{enemyId:actor.id,sapperId:id,lane,seconds:spec.delay});
  }
}

function leave(actor,emit) {
  actor.alive=false;
  emit('sapper-left',{enemyId:actor.id,lane:actor.entryLane});
}

function stepSapper(run,actor,dt,geometry,emit) {
  const w=run.world;
  const fields=actor.fields.map(id=>w.mines.find(m=>m.id===id && m.charges>0)).filter(Boolean);
  // Only reprioritise reported fields, and finish a charge already in progress.
  const lead=w.enemies.find(e=>e.alive && e.entryLane===actor.entryLane && e.onPoint);
  const route=lead && fields.length>1 ? cachedPath(run,lead,w.base,geometry) : null;
  const onRoute=mine=>route?.some((p,i)=>segmentDistance(i?route[i-1]:lead,p,mine)<=mineReach(mine,lead));
  const mine=(actor.work && fields.find(m=>m.id===actor.fieldId)) || fields.find(onRoute) || fields[0];
  if (!mine) return leave(actor,emit);
  if (actor.fieldId!==mine.id) {
    actor.fieldId=mine.id;
    actor.work=0;
    actor.progressPoint=null;
  }
  // Aim slightly inside the field so a path ending next to a wreck still
  // brings the extended roller within reach.
  if (distance(actor,mine)>mineReach(mine,actor)+.15) {
    const path=cachedPath(run,actor,{...mine,r:mine.r-.1},geometry);
    const moved=followPath(run,actor,path,dt,geometry,actor.speed);
    actor.driveSpeed=moved?actor.speed:0;
    // Tiny collision corrections are not progress through a crowded gate.
    if (!actor.progressPoint || distance(actor,actor.progressPoint)>=.05) {
      actor.progressPoint={x:actor.x,y:actor.y};
      actor.stalled=0;
    } else actor.stalled+=dt;
    if (actor.stalled>3) leave(actor,emit);
    return;
  }
  actor.driveSpeed=0;
  actor.bodyAngle=Math.atan2(mine.y-actor.y,mine.x-actor.x);
  actor.work+=dt;
  if (actor.work+1e-8<spec.cycle) return;
  actor.work=0;
  mine.charges--;
  if (!mine.charges) w.mines=w.mines.filter(m=>m!==mine);
  w.effects.push({kind:'mine',x:mine.x,y:mine.y,ttl:.3});
  emit('sapper-cleared',{enemyId:actor.id,mineId:mine.id,charges:mine.charges,x:mine.x,y:mine.y});
  applyDamage(run,actor,spec.cost,{ownerId:'player',mountId:mine.id,weaponId:null,weaponType:'mine',side:'player'},geometry,emit);
}

// A reserve only waits on reports from its own road. Check the lead
// vehicle's approach against the known fields, never against hidden mines.
function reportedMines(run,item) {
  const w=run.world;
  const caller=w.enemies.find(e=>e.entryLane===item.lane && e.radio && e.alive);
  const sapper=w.enemies.find(e=>e.entryLane===item.lane && e.type==='sapper' && e.alive && e.hp>0)
    || w.queue.find(q=>q.lane===item.lane && q.type==='sapper');
  const reported=caller?.radio.fields || sapper?.fields;
  return reported ? w.mines.filter(m=>m.charges && reported.includes(m.id)) : [];
}

function clearPassage(run,lead,lip,fields,geometry) {
  if(!geometry.segmentFree(run,lead,lip,lead))return false;
  const route=geometry.path(run,lead,run.world.base);
  if(!route)return false;
  const points=[lip,lead,...route];
  return !fields.some(m=>points.some((p,i)=>i>0 &&
    segmentDistance(points[i-1],p,m)<=mineReach(m,lead)+1e-8));
}

function releaseSupport(world,emit) {
  if (world.enemies.some(e=>e.type!=='sapper') || world.queue.some(q=>q.type!=='sapper')) return;
  for (const actor of world.enemies) leave(actor,emit);
  world.enemies=[];
  world.queue=[];
}

module.exports={spottedFields,callForSapper,resolveCalls,stepSapper,releaseSupport,reportedMines,clearPassage};
