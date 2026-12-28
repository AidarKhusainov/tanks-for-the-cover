'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHeadlessSession,diagnosticSession,enemyFixture,fullyOpenProfile}=require('../tests/roguelite-fixtures.cjs');
const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const {canStart}=require('../experiments/tank-roguelite/src/domain/run/workshop.js');
const {createProfileStore}=require('../experiments/tank-roguelite/src/adapters/profile-store.js');
const {playerDamage}=require('../experiments/tank-roguelite/src/domain/battle/vehicles.js');
const {weaponStats,canReachTarget}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const {BATTLE,VEHICLES}=require('../experiments/tank-roguelite/src/content/vehicles.js');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const round=n=>Math.round(n*1000)/1000;
const {movement}=require('../experiments/tank-roguelite/src/ui/input.js');
const STEP=.1;
const FIRE_RANGE_MARGIN=.3;
function segmentDistance(point,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y,denominator=dx*dx+dy*dy;
  const t=denominator?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/denominator)):0;
  return distance(point,{x:a.x+dx*t,y:a.y+dy*t});
}

// In the second yard a building occupies the nominal interception post.
// Hold a clear shot at the gate or take a designated post with room for
// the whole player hull. The gate was already approached before this step.
function interceptionPost(session,gate,swapForFinale) {
  const {run,simulation:{geometry}}=session,{base,player}=run.world;
  const sign=Math.sign(gate.x-base.x);
  const post={x:swapForFinale?gate.x:base.x+5*sign,y:gate.y};
  const free=p=>geometry.positionFree(run,player,p.x,p.y);
  if(free(post))return post;
  const covers=distance(player,gate)<=weaponStats(run,player).range && geometry.visible(run,player,gate);
  if(covers)return null;
  return geometry.arena.intercepts.filter(free)
    .sort((a,b)=>distance(a,gate)-distance(b,gate))[0] || null;
}

function planMatrix() {
  const matrix=[];
  for(const arenaId of Object.keys(ARENAS)) for(const seed of [1,2,9,30]) {
    function plans() {
      const run=createRun({id:'matrix',arenaId,seed,vehicle:'tracks',weaponType:'cannon'});
      return Array.from({length:15},(_,i)=>{run.wave=i+1;return planWave(run);});
    }
    const waves=plans(),ids=waves.flatMap(w=>w.queue.map(e=>e.id));
    matrix.push({arenaId,seed,branches:waves[0].branches,waves,reproduced:JSON.stringify(waves)===JSON.stringify(plans()),uniqueIds:new Set(ids).size===ids.length,bossCount:waves.flatMap(w=>w.queue).filter(e=>e.type==='boss').length});
  }
  return matrix;
}

function createPolicy(session,{intercept=true,circleBehind=false}={}) {
  let route=[],routeTarget='',routeUntil=-1,previousTargets=new Map();
  function movement(target) {
    const run=session.run,player=run.world.player,geometry=session.simulation.geometry;
    const key=`${target.id||'position'}:${Math.round(target.x)}:${Math.round(target.y)}:${run.world.wrecks.length}:${run.world.emplacements.length}`;
    if(routeTarget!==key || run.world.time>=routeUntil || !route.length) {
      route=geometry.path(run,player,target)||[];routeTarget=key;routeUntil=run.world.time+.45;
    }
    while(route.length&&distance(player,route[0])<.17) route.shift();
    if(!route.length) return {x:0,y:0};
    const next=route[0],d=distance(player,next);
    return {x:(next.x-player.x)/d,y:(next.y-player.y)/d};
  }
  function aim(target,move=true) {
    const run=session.run,player=run.world.player,geometry=session.simulation.geometry,spec=weaponStats(run,player);
    const visible=geometry.visible(run,player,target),inRange=distance(player,target)<=spec.range-.15;
    let position=target;
    if(target.kind==='enemy'&&spec.speed) {
      const old=previousTargets.get(target.id);
      if(old&&run.world.time>old.time) {
        const dt=run.world.time-old.time,vx=(target.x-old.x)/dt,vy=(target.y-old.y)/dt,flight=distance(player,target)/spec.speed;
        if(Math.hypot(vx,vy)<4) position={x:target.x+vx*flight,y:target.y+vy*flight};
      }
      previousTargets.set(target.id,{x:target.x,y:target.y,time:run.world.time});
    }
    const desired=Math.atan2(position.y-player.y,position.x-player.x),error=Math.abs(Math.atan2(Math.sin(desired-player.angle),Math.cos(desired-player.angle)));
    return {...(move&&(!visible||!inRange)?movement(target):{x:0,y:0}),aimX:position.x,aimY:position.y,fire:visible&&distance(player,target)<=spec.range+FIRE_RANGE_MARGIN&&error<.16};
  }
  function duel(boss,targets,gun) {
    const {run,simulation}=session,{player,base}=run.world,geometry=simulation.geometry;
    // Face the gate until the boss centre enters the field. An off-map point
    // is not a valid mouse target for starting the flank.
    if(boss.entry && !geometry.onBoard(boss.x,boss.y)){
      const gate=geometry.spawn(boss.entryLane);
      return {aimX:gate.x,aimY:gate.y};
    }
    // Surviving the next shot takes priority over the boss's open armour.
    if(boss.bossPhase==='pause') {
      const lethalEscort=targets.find(e=>e!==boss && playerDamage(run,weaponStats(run,e)?.damage)>=player.hp-1e-8 &&
        distance(player,e)<=gun.range+FIRE_RANGE_MARGIN && geometry.visible(run,player,e) &&
        canReachTarget(run,player,e,geometry) && canReachTarget(run,e,player,geometry));
      if(lethalEscort)return aim(lethalEscort,false);
    }
    const marked=['warning','charge'].includes(boss.bossPhase);
    // The opening now has two fronts. A gunner already firing on HQ
    // remains an immediate threat even after the boss arrives.
    const gunner=targets.find(e=>e.type==='medium' && e.intent==='assault' &&
      distance(e,base)<7 && geometry.visible(run,e,base));
    if(gunner && !marked && boss.bossPhase!=='pause')return aim(gunner);
    const escort=targets.find(e=>e!==boss&&distance(e,base)<15&&distance(e,player)<gun.range&&geometry.visible(run,player,e));
    const target=escort&&boss.bossPhase!=='pause'?escort:boss;
    const input=aim(target,false);
    // Let a pulse land on the open armour when a charge is about to stop.
    if(target===boss&&gun.id==='tesla'&&boss.bossPhase==='charge'&&distance(boss,boss.threat.end)<2.4)input.fire=false;
    // Let the player take a threatening charge if they would survive it.
    // Follow the marked segment towards its start, then hold during the rush.
    // A damaged hull can still meet the boss at the start of the strip.
    // Once the rush is under way, only trust the live contact prediction.
    const shortRunUp=player.hp<=playerDamage(run,BATTLE.boss.tankDamage)+1e-8;
    const earlyBlock=(shortRunUp || gun.id==='tesla') && boss.bossPhase==='warning' &&
      distance(player,boss)<player.r+boss.r+boss.phaseTime*VEHICLES[run.vehicle].speed.road;
    if(intercept&&marked&&(!shortRunUp||earlyBlock||boss.threat.kind==='player'&&!boss.threat.lethalTank)&&
       (boss.threat.kind==='base'||boss.threat.kind==='player'&&segmentDistance(base,boss,boss.chargeEnd)<2.4)) {
      if(boss.threat.kind==='player' && (boss.bossPhase==='charge'||distance(player,boss)<=boss.r+player.r+.45))return input;
      const dir=boss.chargeDirection;
      const progress=(player.x-boss.x)*dir.x+(player.y-boss.y)*dir.y;
      const along=earlyBlock||boss.threat.kind==='player' ? player.r+boss.r+.1 : Math.min(distance(boss,boss.threat.end),Math.max(1.5,progress));
      const spot={id:'intercept',x:boss.x+dir.x*along,y:boss.y+dir.y*along};
      // Static pathfinding ignores moving hulls. If a lethal ram is
      // imminent and the boss itself blocks our intercept, go around it
      // on the nearer side instead of alternating left and right.
      if(base.hp<=BATTLE.boss.structureDamage && progress<0 &&
          segmentDistance(boss,player,spot)<boss.r+player.r) {
        const lateral={x:-dir.y,y:dir.x};
        const side=(player.x-boss.x)*lateral.x+(player.y-boss.y)*lateral.y<0?-1:1;
        const clearance=(boss.r+player.r+.45)*side;
        const via={id:'pass',x:boss.x+clearance*lateral.x,y:boss.y+clearance*lateral.y};
        return {...input,x:via.x-player.x,y:via.y-player.y};
      }
      const drive=geometry.segmentFree(run,player,player,spot)?
        {x:spot.x-player.x,y:spot.y-player.y}:movement(spot);
      return {...input,...drive};
    }
    // Cross the marked sightline or lane. In the isolated duel also keep
    // circling past the side armour into the open rear arc.
    const facing=marked?boss.chargeDirection:{x:Math.cos(boss.bodyAngle),y:Math.sin(boss.bodyAngle)};
    const lane=marked&&segmentDistance(player,boss,boss.chargeEnd)<player.r+boss.r+.4;
    const lock=boss.gunLock;
    const dx=player.x-boss.x,dy=player.y-boss.y;
    const flank=boss.bossPhase!=='pause'&&(dx*facing.x+dy*facing.y)>(circleBehind ? -.55 : .25)*distance(boss,player);
    if(lock||lane||flank) {
      const angle=lock?Math.atan2(boss.gunLock.y-boss.y,boss.gunLock.x-boss.x):Math.atan2(facing.y,facing.x);
      const lateral={x:-Math.sin(angle),y:Math.cos(angle)};
      const sign=dx*lateral.x+dy*lateral.y>=0?1:-1;
      const spots=directions.map(dir=>({dir,x:player.x+dir.x*.65,y:player.y+dir.y*.65}));
      const score=spot=>{
        const side=sign*((spot.x-boss.x)*lateral.x+(spot.y-boss.y)*lateral.y);
        const range=distance(spot,boss);
        const rear=(boss.x-spot.x)*facing.x+(boss.y-spot.y)*facing.y;
        const rangeWeight=lock||lane ? .3 : circleBehind ? 1.7 : 1.3;
        return side+(circleBehind&&!lock&&!lane ? rear : 0)-Math.max(0,range-gun.range*.6)*rangeWeight;
      };
      spots.sort((a,b)=>score(b)-score(a));
      for(const spot of spots) {
        if(geometry.segmentFree(run,player,player,spot))return {...input,...spot.dir};
      }
    }
    if(!geometry.visible(run,player,boss)||distance(player,boss)>gun.range-.3)return {...input,...movement(boss)};
    return input;
  }
  return {
    input() {
      const run=session.run,player=run.world.player,geometry=session.simulation.geometry;
      if(!player.alive) return {};
      const targets=run.world.enemies.filter(e=>e.alive&&e.hp>0&&e.kind==='enemy');
      const gun=weaponStats(run,player);
      function score(enemy) {
        const visible=geometry.visible(run,player,enemy);
        // Finish a burning carrier in reach before crossing the map.
        const finish=gun.id==='flame'&&enemy.hp<=gun.damage&&visible&&distance(player,enemy)<=gun.range;
        return (enemy.type==='boss'?-30:0)+(enemy.type==='light'?4:0)+distance(enemy,run.world.base)*.8+
          distance(player,enemy)*.35-(visible?3:0)-(finish?6:0);
      }
      targets.sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id));
      const target=targets[0];
      if(target) {
        if(target.type==='boss')return duel(target,targets,gun);
        const input=aim(target);
        if((input.x||input.y)||input.fire||geometry.visible(run,player,target)) return input;
        const obstacle=run.world.wrecks.filter(w=>w.hp>0&&geometry.visible(run,player,w)).sort((a,b)=>distance(player,a)-distance(player,b))[0];
        if(obstacle) return aim(obstacle);
        return input;
      }
      const next=run.world.queue[0];
      if(!next) return {};
      const gate=geometry.spawn(next.lane),goal={id:`gate:${next.lane}`,...gate};
      return distance(player,goal)<5.5&&geometry.visible(run,player,goal)?{aimX:gate.x,aimY:gate.y}: {...movement(goal),aimX:gate.x,aimY:gate.y};
    },
    moveToward:movement,
    prepare() {
      const actions=[];prepare(session,actions);return actions;
    }
  };
}

function prepare(session,actions,finalMines=false) {
  let run=session.run;
  const act=(type,payload)=>{const response=session.action(type,payload);if(response.ok)actions.push({wave:run.wave,type,...payload,cost:response.cost??0});return response;};
  if(run.phase==='prep') {
    if(run.upgradeOffers.length&&!run.upgradeChosen) {
      const priorities=['range','opening-shot','turret','acceleration','retarget','barricade'];
      const card=priorities.map(id=>run.upgradeOffers.find(c=>c.id===id)).find(Boolean);
      if(card) {
        const receiver=Object.values(run.weapons).find(w=>w.location.kind==='tank'&&!w.upgrades.includes(card.id))||run.weapons[card.weaponId];
        act('upgrade',{id:card.id,...(['range','opening-shot'].includes(card.id)?{weaponId:receiver?.id}:{})});
      }
    }
    const reserve=()=>Object.values(session.run.weapons).filter(w=>w.location.kind==='reserve'&&!session.run.pendingWeapons.includes(w.id));
    // Keep the original gun on the player's tank for every wave. Use trophies
    // on the map, so a good result cannot depend on a late loadout change.
    // Recover a remote turret for the last defence if HQ is still unarmed.
    if(run.wave===15 && !run.world.base.weaponId && !reserve().length){
      const remote=run.world.emplacements.find(e=>e.kind==='point' && distance(e,run.world.base)>8);
      if(remote)act('workshop',{command:{type:'dismantle',pointId:remote.id}});
      run=session.run;
    }
    // Cover the approach from HQ. A short Tesla cone cannot answer ranged attackers.
    const cannon=reserve().find(w=>w.type==='cannon');
    if(cannon&&run.weapons[run.world.base.weaponId]?.type!=='cannon') act('workshop',{command:{type:'swap',weaponId:cannon.id,target:{kind:'base'}}});
    run=session.run;
    for(const gun of reserve()) {
      const bodies=run.world.wrecks.filter(w=>w.type==='heavy'&&w.hp>0).sort((a,b)=>distance(a,run.world.base)-distance(b,run.world.base));
      let installed=false;
      for(const body of bodies) {
        const response=act('workshop',{command:{type:'build',kind:'point',wreckId:body.id,weaponId:gun.id}});
        if(response.ok){installed=true;break;}
      }
      if(!installed&&!session.run.world.base.weaponId) act('workshop',{command:{type:'swap',weaponId:gun.id,target:{kind:'base'}}});
      run=session.run;
    }
    if(run.wave>=4&&!run.world.base.fortified)act('workshop',{command:{type:'fortify',pointId:'base'}});
    for(const body of [...run.world.wrecks]) {
      if(body.type==='medium'&&run.wave>=4&&session.run.scrap>=3+Math.ceil(session.run.repairAvailable/5)&&session.run.world.mines.length<5) {
        const north=body.y<run.world.base.y&&Math.abs(body.x-run.world.base.x)<1.5;
        // Leave the road open to close in with the short flame cone.
        const needsAccess=run.weapons[run.world.player.weaponId].type==='flame';
        const kind=north&&!needsAccess&&!(finalMines&&run.wave===15)?'barricade':'mine';
        const command={type:'build',kind,wreckId:body.id};
        // Keep the sections along the northern approach for this interception plan.
        if(kind==='barricade')command.orientation=90;
        if(act('workshop',{command}).ok) continue;
      }
      act('workshop',{command:{type:'scrap-wreck',wreckId:body.id}});
    }
    run=session.run;
    const repair=Math.min(run.repairAvailable,Math.floor(run.scrap)*5,Math.floor(run.world.base.maxHp-run.world.base.hp));
    if(repair>0) act('workshop',{command:{type:'repair',amount:repair}});
    if(run.wave>=4&&!run.world.base.fortified)act('workshop',{command:{type:'fortify',pointId:'base'}});
    for(const upgradeId of session.run.upgrades.filter(id=>id.startsWith('base-'))){
      if(!session.run.world.base.upgrades?.includes(upgradeId))act('workshop',{command:{type:'install',pointId:'base',upgradeId}});
    }
    while(reserve().length>2) {
      if(!act('workshop',{command:{type:'scrap-weapon',weaponId:reserve().at(-1).id}}).ok)break;
    }
  }
}

const directions=['W','A','S','D','WA','WD','SA','SD'].map(keys=>
  movement(new Set([...keys].map(key=>'Key'+key))));

// Restrict the path follower to actual WASD combinations. If the nearest
// direction clips a corner, take the next free direction for this step.
function keyboardInput(session,input) {
  if(!input.x&&!input.y)return input;
  const {run,simulation}=session,p=run.world.player;
  const score=d=>d.x*input.x+d.y*input.y;
  const next=directions.slice().sort((a,b)=>score(b)-score(a)).find(d=>
    simulation.geometry.segmentFree(run,p,p,{x:p.x+d.x*.35,y:p.y+d.y*.35}));
  return {...input,...(next||{x:0,y:0})};
}

// Use the spawn event, not the scheduled gate time or the beginning of wave 15.
// The last step of a lost or unfinished battle also counts as active play.
function finaleMetrics(run,events) {
  const index=events.findIndex(e=>e.type==='enemy-spawned'&&e.enemyType==='boss');
  if(index<0)return null;
  const {enemyId,battleTime}=events[index],battle=events.slice(index);
  const weaponId=run.world.player.weaponId;
  const rams=battle.filter(e=>e.type==='weapon-hit'&&e.mountId===enemyId&&e.weaponType==='charge');
  return {
    spawnedAt:round(battleTime),seconds:round(run.time-battleTime),weaponId,weaponType:run.weapons[weaponId].type,
    deaths:battle.filter(e=>e.type==='player-death').length,
    warnings:battle.filter(e=>e.type==='boss-warning'&&e.enemyId===enemyId).length,
    charges:battle.filter(e=>e.type==='boss-charge'&&e.enemyId===enemyId).length,
    turretShots:battle.filter(e=>e.type==='shot'&&e.mountId===enemyId).length,
    tankContacts:rams.filter(e=>e.targetKind==='player').length,
    hqContacts:rams.filter(e=>e.targetKind==='base').length,
    brokenPlates:battle.filter(e=>e.type==='boss-plate-broken'&&e.enemyId===enemyId).map(e=>e.plate),
    escortSpawned:events.filter(e=>e.wave===15).filter(e=>e.type==='enemy-spawned'&&e.enemyId!==enemyId&&e.enemyType!=='sapper').length,
    escortKilled:events.filter(e=>e.wave===15).filter(e=>e.type==='enemy-killed'&&e.enemyId!==enemyId&&e.enemyType!=='sapper').length
  };
}

function runCampaign({keyboard=false,secondaryWeaponType='mg',swapForFinale=false,finalMines=false,arenaId='fork',seed=1,vehicle='tracks',weaponType='cannon',profile,maxBattleTime=1200,maxWaveBattleTime=240,maxWallMilliseconds=600000,stopBeforeWave=16,onProgress,commander}={}) {
  const branches=planWave({id:1,seed,arenaId,wave:1}).branches;
  const started=Date.now(),store=createProfileStore(null);
  if(profile)store.save(JSON.parse(JSON.stringify(profile)));
  const session=createHeadlessSession({arenaId,seed,store}),actions=[];
  if(keyboard||vehicle!=='tracks'||weaponType!=='cannon') {
    session.action('hangar');
    const response=session.action('start-run',{arenaId,seed,vehicle,weaponType,secondaryWeaponType});
    if(!response.ok)return {arenaId,seed,branches,mode:'run',profileKind:profile?'supplied':'fresh',startingVehicle:vehicle,startingWeapon:weaponType,forcedChanges:0,outcome:'rejected',reason:response.reason,wave:1,battleTime:0};
    actions.push({wave:1,type:'start-run',vehicle,weaponType});
  }
  if(commander)session.simulation.geometry.commander=commander;
  const start=session.run;
  const starter=start.weapons[start.world.player.weaponId];
  const observed={vehicle:start.vehicle,arenaId:start.arenaId,seed:start.seed,weaponId:starter.id,weaponType:starter.type};
  const step=input=>session.step(STEP,keyboard?keyboardInput(session,input):input);
  const startingProfile={vehicles:[...session.profile.vehicles],weapons:[...session.profile.weapons]},policy=createPolicy(session),events=[],waves=[];
  session.drainEvents();
  let reason=null,frames=0;
  while(!session.run.result&&session.run.time<maxBattleTime&&frames<12000&&Date.now()-started<maxWallMilliseconds) {
    let run=session.run;
    if(run.levelOffers){
      const priority=['range','cumulative','loader','napalm','sticky','piercing','twin','chain','overcharge','base-repair','base-optics','shield','mine-extra','drive'];
      const choices=run.levelOffers.filter(c=>c.cost<=run.scrap);
      const card=priority.map(id=>choices.find(c=>c.id===id)).find(Boolean)||choices[0];
      const response=session.action('level-upgrade',card);
      if(!response.ok){reason=response.reason;break;}
      actions.push({wave:run.wave,type:'level-upgrade',level:card.level,id:card.id,weaponId:card.weaponId,cost:card.cost,xp:run.xp});
    }
    if(run.phase==='deployment'||run.phase==='prep') {
      if(run.wave>=stopBeforeWave) break;
      prepare(session,actions,finalMines);
      run=session.run;
      if(swapForFinale&&run.wave===15) {
        // Optional matched control. Only this final workshop action differs.
        // A second gun of the same type still has its own ID and upgrades.
        const trophies=Object.values(run.weapons).filter(w=>w.source);
        const trophy=trophies.find(w=>w.type!==weaponType)||trophies[0];
        const command={type:'swap',weaponId:trophy?.id,target:{kind:'tank'}};
        const swap=session.action('workshop',{command});
        if(!swap.ok){reason=swap.reason;break;}
        actions.push({wave:run.wave,type:'workshop',command,cost:swap.cost});
      }
      const plan=planWave(run);
      const next=plan.queue[0],goal={id:`stage:${next.lane}`,...session.simulation.geometry.spawn(next.lane)};
      for(let i=0;i<200&&Date.now()-started<maxWallMilliseconds;i++) {
        const player=session.run.world.player;
        if(player.alive&&distance(player,goal)<5.5&&session.simulation.geometry.visible(session.run,player,goal))break;
        step({...policy.moveToward(goal),aimX:goal.x,aimY:goal.y});
      }
      // The boss now arrives along a side street. Use its actual gate
      // for the original interception post five tiles out from HQ.
      if(run.wave===15){
        const boss=plan.queue.find(e=>e.type==='boss');
        const gate=session.simulation.geometry.spawn(boss.lane);
        const post=interceptionPost(session,gate,swapForFinale);
        for(let i=0;post && i<120 && distance(run.world.player,post)>.3;i++){
          const move=policy.moveToward(post);
          if(!move.x&&!move.y)break;
          step({...move,aimX:gate.x,aimY:gate.y});
        }
      }
      if(Date.now()-started>=maxWallMilliseconds){reason='wall-time-limit';break;}
      const response=session.action('start-wave');
      if(!response.ok){reason=response.reason;break;}
      waves.push({wave:run.wave,startedAt:round(run.time),baseHp:round(run.world.base.hp),scrap:run.scrap,player:{x:round(run.world.player.x),y:round(run.world.player.y)},weapon:run.weapons[run.world.player.weaponId].type,weaponId:run.world.player.weaponId,samples:0,empty:0,multiple:0});
    }
    const currentWave=waves.at(-1);
    if(currentWave&&session.run.time-currentWave.startedAt>maxWaveBattleTime){reason='wave-time-limit';break;}
    const count=session.run.world.enemies.length;
    currentWave.samples++;
    if(count===0)currentWave.empty++;
    if(count>=2)currentWave.multiple++;
    step(policy.input());frames++;
    const batch=session.drainEvents();events.push(...batch);
    for(const event of batch.filter(e=>e.type==='wave-cleared')) {
      const entry=waves.find(w=>w.wave===event.wave);
      if(entry){entry.endedAt=round(session.run.time);entry.finalBaseHp=round(session.run.world.base.hp);}
      if(onProgress)onProgress({arenaId,wave:event.wave,time:round(session.run.time),baseHp:round(session.run.world.base.hp)});
    }
  }
  events.push(...session.drainEvents());
  const run=session.run;
  if(!reason&&!run.result&&run.wave<stopBeforeWave) reason=Date.now()-started>=maxWallMilliseconds?'wall-time-limit':run.time>=maxBattleTime?'battle-time-limit':'frame-limit';
  observed.branches={...run.choices};
  for(const row of waves)row.deaths=events.filter(e=>e.type==='player-death'&&e.wave===row.wave).length;
  const bossId=events.find(e=>e.type==='enemy-spawned'&&e.enemyType==='boss')?.enemyId;
  const bossDefeated=!!bossId&&events.some(e=>e.type==='enemy-killed'&&e.enemyId===bossId);
  const bossDamage=round(events.reduce((hp,e)=>hp+(bossId&&e.type==='weapon-hit'&&e.targetId===bossId&&e.mountId===run.world.player.id?e.damage:0),0));
  const diagnostics=commander?{stuckWarnings:events.filter(e=>e.type==='group-stuck').length,damage:events.reduce((n,e)=>n+(e.type==='base-damaged'?e.amount:0),0)}:{};
  return {...diagnostics,arenaId,seed,branches,keyboard,observed,bossDefeated,bossDamage,finale:finaleMetrics(run,events),mode:run.mode,profileKind:profile?'supplied':'fresh',startingProfile,startingVehicle:vehicle,startingWeapon:weaponType,forcedChanges:0,outcome:run.result?.outcome??(run.wave>=stopBeforeWave?'checkpoint':'incomplete'),reason,wave:run.wave,battleTime:round(run.time),preparationTime:round(run.preparationTime),wallMilliseconds:Date.now()-started,baseHp:round(run.world.base.hp),scrap:run.scrap,kills:run.stats.kills,level:run.level,xp:run.xp,deaths:run.stats.deaths,shots:run.stats.shots,clearedWaves:events.filter(e=>e.type==='wave-cleared').map(e=>e.wave),trophyCount:events.filter(e=>e.type==='trophy-secured').length,pointHits:events.filter(e=>e.type==='weapon-hit'&&String(e.mountId).includes(':point:')&&e.targetKind==='enemy').length,unlockedWeapons:[...session.profile.weapons],mastery:[...session.profile.mastery],upgrades:[...run.upgrades],weaponUpgrades:Object.fromEntries(Object.values(run.weapons).map(w=>[w.id,[...w.upgrades]])),actions,waves,remaining:{player:{x:round(run.world.player.x),y:round(run.world.player.y),hp:run.world.player.hp,alive:run.world.player.alive},enemies:run.world.enemies.map(e=>({id:e.id,type:e.type,hp:round(e.hp),x:round(e.x),y:round(e.y),bossPhase:e.bossPhase})),queue:run.world.queue.length,projectiles:run.world.projectiles.length}};
}

function preparationScene(name,arenaId) {
  const session=diagnosticSession({arenaId}),run=session.run,profileBefore=JSON.stringify(session.profile),commands=[],variants=[];
  run.phase='prep';run.wave=6;run.scrap=13;run.repairAvailable=35;run.world.base.hp=100;
  run.world.enemies=[];
  run.world.wrecks=[{id:'diagnostic:used-foundation',kind:'wreck',type:'heavy',x:run.world.base.x-7,y:run.world.base.y-3.2,r:.45,hp:75,maxHp:75,expiresAfterWave:8}];
  const mounted=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:2,enemyId:'diagnostic:first-carrier'});
  session.action('workshop',{command:{type:'build',kind:'point',wreckId:'diagnostic:used-foundation',weaponId:mounted.id}});
  run.world.emplacements[0].hp=42;
  createWeapon(run,'tesla',{kind:'reserve'},{runId:run.id,wave:4,enemyId:'diagnostic:tesla-carrier'});
  const extra=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:5,enemyId:'diagnostic:second-carrier'});
  const clone=value=>JSON.parse(JSON.stringify(value));
  const issue=(type,payload={})=>{
    const result=session.action(type,payload);
    commands.push({type,payload:clone(payload),ok:result.ok,cost:result.cost??0,reason:result.reason??null,state:clone(session.run)});
    return result;
  };
  if(name==='difficult-preparation') {
    const initialState=clone(run);
    issue('workshop',{command:{type:'dismantle',pointId:run.world.emplacements[0].id}});
    const overflowAfterDismantle=canStart(run).reason==='reserve-overflow';
    issue('workshop',{command:{type:'scrap-weapon',weaponId:extra.id}});
    issue('workshop',{command:{type:'repair',amount:15}});
    issue('undo');issue('undo');issue('undo');
    return {name,arenaId,seed:1,mode:run.mode,initialState,commands,finalState:clone(run),checks:{overflowAfterDismantle,undoRestored:JSON.stringify(initialState)===JSON.stringify(run)},profileUnchanged:profileBefore===JSON.stringify(session.profile)};
  }
  Object.assign(run,{wave:9,seed:14,upgradeChosen:true,upgradeOffers:[]});
  const initialState=clone(run);
  for(const seed of [14,6]) {
    const plan=planWave({...run,seed});
    variants.push({seed,queue:plan.queue,groups:plan.groups,paths:session.simulation.geometry.previewPaths(run,plan)});
  }
  const lanes=variants.map(v=>v.queue.find(e=>e.carrier)?.lane);
  return {name,arenaId,seed:run.seed,mode:run.mode,initialState,commands,variants,finalState:clone(run),checks:{oppositeGates:lanes[0]==='east'&&lanes[1]==='west',unchanged:JSON.stringify(run)===JSON.stringify(initialState)},profileUnchanged:profileBefore===JSON.stringify(session.profile)};
}

function runDiagnostic(name,{arenaId='fork',weaponType='cannon'}={}) {
  if(name==='difficult-preparation'||name==='second-scout')return preparationScene(name,arenaId);
  const session=diagnosticSession({arenaId,weaponType}),run=session.run,events=[],setup={};
  const {west,north}=session.simulation.geometry.arena.gates;
  run.world.enemies=[];run.world.queue=[];run.world.effects=[];run.world.projectiles=[];
  if(name==='carrier-gate'||name==='destroyed-chassis') {
    run.wave=2;run.phase='battle';
    const target=name==='carrier-gate'?session.simulation.geometry.spawn('west'):{x:west.x+4.5,y:west.y-3.5};
    Object.assign(run.world.player,{x:target.x,y:target.y-3,angle:Math.PI/2});
    run.world.enemies=[enemyFixture({...target})];
    if(name==='destroyed-chassis') run.world.queue=[{at:100,lane:'east',type:'light',weaponType:'cannon',carrier:false,id:'diagnostic:later-enemy'}];
    setup.carrierHp=24;setup.carrierSpeed=0;
    for(let i=0;i<30;i++){session.step(STEP,{fire:true,aimX:target.x,aimY:target.y});events.push(...session.drainEvents());}
  } else if(name==='first-point') {
    run.wave=3;run.phase='prep';run.freeConnections=1;
    run.world.wrecks=[{id:'diagnostic:foundation',kind:'wreck',type:'heavy',x:west.x+1.5,y:west.y-2.7,r:.45,hp:75,maxHp:75,expiresAfterWave:5}];
    const gun=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:2,enemyId:'diagnostic:carrier'});
    const result=session.action('workshop',{command:{type:'build',kind:'point',wreckId:'diagnostic:foundation',weaponId:gun.id}});
    setup.built=result.ok;setup.installedWeaponId=gun.id;
    run.phase='battle';run.world.enemies=[enemyFixture({id:'diagnostic:point-target',carrier:false,type:'medium',weaponType:'cannon',x:west.x+.5,y:west.y-2.5,hp:65,maxHp:65})];
    for(let i=0;i<50&&!run.result;i++){session.step(STEP,{});events.push(...session.drainEvents());}
  } else if(name==='boss') {
    run.wave=15;run.phase='prep';run.scrap=4;
    run.world.wrecks=[4.8,7.2].map((y,i)=>({id:`diagnostic:barrier:${i}`,kind:'wreck',type:'medium',x:north.x,y,r:.45,hp:45,maxHp:45,expiresAfterWave:15}));
    for(const body of [...run.world.wrecks])session.action('workshop',{command:{type:'build',kind:'barricade',wreckId:body.id}});
    const playerStart={x:north.x-2,y:2};
    Object.assign(run.world.player,{...playerStart,angle:Math.atan2(north.y-playerStart.y,north.x-playerStart.x)});
    run.phase='battle';run.world.queue=[{at:.1,lane:'north',type:'boss',weaponType:'cannon',carrier:false,id:'diagnostic:boss'}];
    setup.barricades=run.world.emplacements.length;setup.barricadeHp=run.world.emplacements[0]?.hp;setup.bossHp=require('../experiments/tank-roguelite/src/content/vehicles.js').ENEMIES.boss.maxHp;setup.playerStart=playerStart;
    const policy=createPolicy(session);
    for(let i=0;i<1200&&!run.result;i++){session.step(STEP,policy.input());events.push(...session.drainEvents());}
  } else throw new Error('Unknown diagnostic scene: '+name);
  const death=events.find(e=>e.type==='enemy-killed'&&e.carrier),pointHit=events.find(e=>e.type==='weapon-hit'&&String(e.mountId).includes(':point:')&&e.targetKind==='enemy');
  return {name,arenaId,mode:run.mode,weaponType,setup,outcome:run.result?.outcome??run.phase,battleTime:round(run.time),baseHp:run.world.base.hp,forcedEnemyDeaths:0,trophyCount:Object.values(run.weapons).filter(w=>w.source).length,wreckCount:run.world.wrecks.length,carrierDeaths:events.filter(e=>e.type==='enemy-killed'&&e.carrier).length,inGate:death?.inGate??null,wreckHits:events.filter(e=>e.type==='weapon-hit'&&e.targetKind==='wreck').length,pointHits:events.filter(e=>e.type==='weapon-hit'&&String(e.mountId).includes(':point:')&&e.targetKind==='enemy').length,built:setup.built??null,installedWeaponId:setup.installedWeaponId??null,hitWeaponId:pointHit?.weaponId??null,weaponHits:events.filter(e=>e.type==='weapon-hit'&&e.targetKind==='enemy'&&e.weaponType===weaponType&&e.ownerId==='player').length,unlockedWeapons:[...session.profile.weapons],finale:finaleMetrics(run,events),bossSignals:events.filter(e=>['boss-warning','boss-charge','boss-pause'].includes(e.type)).map(e=>({type:e.type,time:round(e.time),reason:e.reason})),remainingEnemies:run.world.enemies.map(e=>({id:e.id,hp:e.hp,x:round(e.x),y:round(e.y),phase:e.bossPhase}))};
}

function saveReport(output,report) {
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
}
function diagnosticPassed(scene) {
  if(scene.checks)return Object.values(scene.checks).every(Boolean)&&scene.profileUnchanged;
  if(scene.name==='boss')return scene.outcome==='won'&&scene.weaponHits>0;
  if(scene.name==='first-point')return scene.built&&scene.pointHits>0&&scene.hitWeaponId===scene.installedWeaponId;
  return scene.trophyCount===1&&scene.wreckCount===0&&scene.carrierDeaths===1&&(scene.name==='carrier-gate'?scene.inGate:scene.wreckHits>=3);
}
function main(args) {
  const options={};
  for(let i=0;i<args.length;i+=2) {
    if(!['--scene','--out','--arena','--weapon'].includes(args[i])||!args[i+1])throw new Error('Expected --scene, --out, --arena or --weapon followed by its value');
    options[args[i].slice(2)]=args[i+1];
  }
  const directory=path.resolve(__dirname,'../experiments/tank-roguelite/verification');
  if(options.scene) {
    const scene=runDiagnostic(options.scene,{arenaId:options.arena||'fork',weaponType:options.weapon||'cannon'});
    const output=path.resolve(options.out||path.join(directory,`${options.scene}.json`));
    saveReport(output,scene);process.stdout.write(JSON.stringify({scene:options.scene,report:output,passed:diagnosticPassed(scene)})+'\n');
    if(!diagnosticPassed(scene))process.exitCode=1;
    return;
  }
  const matrix=planMatrix(),normalRuns=[],loadoutStarts=[];
  // Each arena must be winnable on the introductory seed. Verify all four
  // routes separately, without assuming one bot wins every layout.
  const badPlans=matrix.filter(p=>!p.reproduced||!p.uniqueIds||p.bossCount!==1||p.waves.length!==15);
  for(const entry of matrix.filter(p=>p.seed===1)) {
    const result=runCampaign({arenaId:entry.arenaId,seed:entry.seed,keyboard:true});normalRuns.push(result);
    process.stdout.write(JSON.stringify({type:'full-campaign',arenaId:entry.arenaId,seed:entry.seed,branches:result.branches,outcome:result.outcome,wave:result.wave,battleTime:result.battleTime,reason:result.reason})+'\n');
  }
  for(const arenaId of ['fork','courtyard'])for(const vehicle of ['tracks','wheels'])for(const weaponType of ['cannon','flame','tesla']) {
    const result=runCampaign({arenaId,vehicle,weaponType,profile:fullyOpenProfile(),stopBeforeWave:3,maxBattleTime:120,maxWallMilliseconds:15000});
    loadoutStarts.push(result);
    process.stdout.write(JSON.stringify({type:'supplied-profile-start',arenaId,vehicle,weaponType,outcome:result.outcome,wave:result.wave,battleTime:result.battleTime,trophies:result.trophyCount,reason:result.reason})+'\n');
  }
  const openings=require('./roguelite-openings.cjs').runOpeningMatrix();
  for(const result of openings)process.stdout.write(JSON.stringify({type:'deathless-opening',...result})+'\n');
  const diagnostics=['carrier-gate','destroyed-chassis','first-point'].map(name=>runDiagnostic(name)).concat(['cannon','flame','tesla'].map(weaponType=>runDiagnostic('boss',{weaponType})));
  const preparationScenes=['difficult-preparation','second-scout'].map(name=>runDiagnostic(name));
  for(const scene of preparationScenes)saveReport(path.join(directory,`${scene.name}.json`),scene);
  const report={generatedAt:new Date().toISOString(),policy:'session-input-v7',reproduce:'node tools/roguelite-scenes.cjs',limits:{maxCampaignBattleTime:1200,maxWaveBattleTime:240,maxCampaignWallMilliseconds:600000,maxLoadoutBattleTime:120,maxLoadoutWallMilliseconds:15000},normalRuns,loadoutStarts,openings,planMatrix:matrix,diagnostics,preparationScenes};
  const output=path.resolve(options.out||path.join(directory,'headless-matrix-report.json'));
  saveReport(output,report);
  const failures=[...badPlans,...openings.filter(r=>!r.passed),...normalRuns.filter(r=>r.outcome!=='won'),...loadoutStarts.filter(r=>r.outcome!=='checkpoint'||r.wave<3||r.trophyCount<1),...diagnostics.filter(d=>!diagnosticPassed(d)),...preparationScenes.filter(d=>!diagnosticPassed(d))];
  process.stdout.write(JSON.stringify({report:output,campaigns:normalRuns.length,loadoutStarts:loadoutStarts.length,deathlessOpenings:openings.length,diagnostics:diagnostics.length,preparationScenes:preparationScenes.length,failures:failures.map(r=>({arenaId:r.arenaId,seed:r.seed,branches:r.branches,lane:r.lane,deaths:r.deaths,vehicle:r.startingVehicle||r.vehicle,weaponType:r.startingWeapon||r.weaponType,name:r.name,outcome:r.outcome,wave:r.wave,reason:r.reason}))},null,2)+'\n');
  if(failures.length)process.exitCode=1;
}
module.exports={interceptionPost,planMatrix,runCampaign,runDiagnostic,createPolicy,keyboardInput,finaleMetrics};
if(require.main===module)main(process.argv.slice(2));
