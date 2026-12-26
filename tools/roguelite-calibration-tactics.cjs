'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {diagnosticSession,createHeadlessSession,enemyFixture}=require('../tests/roguelite-fixtures.cjs');
const {createPolicy}=require('./roguelite-scenes.cjs');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {getUpgradeOffers}=require('../experiments/tank-roguelite/src/domain/run/upgrades.js');
const {createProfile}=require('../experiments/tank-roguelite/src/domain/profile.js');
const {createProfileStore}=require('../experiments/tank-roguelite/src/adapters/profile-store.js');
const {ECONOMY}=require('../experiments/tank-roguelite/src/content/economy.js');
const STEP=.1;
const copy=value=>JSON.parse(JSON.stringify(value));
const sha=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const round=n=>Math.round(n*1000)/1000;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function diagnostic(arenaId,wave=2) {
  const session=diagnosticSession({arenaId}),run=session.run;
  run.wave=wave;run.phase='battle';run.scrap=5;run.waveDamage=0;
  run.world.enemies=[];run.world.queue=[];run.world.wrecks=[];run.world.emplacements=[];run.world.projectiles=[];run.world.effects=[];
  session.drainEvents();return session;
}
function restore(snapshot) {
  if(snapshot.mode!=='diagnostic')throw new Error('Only diagnostic state may be restored directly');
  const session=diagnosticSession({arenaId:snapshot.arenaId});session.run=copy(snapshot);session.drainEvents();return session;
}
function validPositions(session) {
  const run=session.run,geometry=session.simulation.geometry;
  return [run.world.player,...run.world.enemies,...run.world.emplacements].filter(o=>o.hp>0).every(o=>geometry.positionFree(run,o,o.x,o.y));
}
function fight(session,input,{seconds=240,wallMilliseconds=240000}={}) {
  const events=[],started=Date.now(),time=session.run.time,wave=session.run.wave;
  let timedOut=null;
  for(let i=0;session.run.phase==='battle'&&!session.run.result;i++) {
    if(i*STEP>=seconds){timedOut='simulation-time-limit';break;}
    if(Date.now()-started>=wallMilliseconds){timedOut='wall-time-limit';break;}
    session.step(STEP,input(session,i));events.push(...session.drainEvents());
  }
  return {events,outcome:session.run.result?.outcome??(session.run.wave>wave?'cleared':'incomplete'),timeout:timedOut,battleSeconds:round(session.run.time-time)};
}
function move(session,target,seconds=20) {
  const policy=createPolicy(session),before=session.run.preparationTime;
  for(let i=0;i<seconds/STEP&&distance(session.run.world.player,target)>.4;i++)session.step(STEP,{...policy.moveToward(target),aimX:target.x,aimY:target.y});
  const events=session.drainEvents();
  return {preparationSeconds:round(session.run.preparationTime-before),reached:distance(session.run.world.player,target)<=.4,events};
}
function metrics(session,events,battle) {
  const run=session.run,damageByMount={},killsByMount={};
  for(const event of events) {
    if(event.type==='weapon-hit'&&event.ownerId==='player'&&event.targetKind==='enemy')damageByMount[event.mountId]=(damageByMount[event.mountId]||0)+event.damage;
    if(event.type==='enemy-killed'&&event.source?.ownerId==='player')killsByMount[event.source.mountId]=(killsByMount[event.source.mountId]||0)+1;
  }
  const sum=(type,field)=>round(events.filter(e=>e.type===type).reduce((n,e)=>n+(e[field]||0),0));
  return {outcome:battle.outcome,timeout:battle.timeout,battleSeconds:battle.battleSeconds,baseHp:round(run.world.base.hp),hqDamage:sum('base-damaged','amount'),scrap:run.scrap,repairAvailable:run.repairAvailable,repairAdded:sum('wave-settled','repair'),freeConnections:run.freeConnections,playerDeaths:events.filter(e=>e.type==='player-death').length,carrierDeaths:events.filter(e=>e.type==='enemy-killed'&&e.carrier).length,trophyCount:Object.values(run.weapons).filter(w=>w.source).length,trophiesEarned:events.filter(e=>e.type==='trophy-secured').length,wreckCount:run.world.wrecks.length,pointLosses:events.filter(e=>e.type==='point-destroyed').length,lightIncome:sum('scrap-earned','amount'),waveIncome:sum('wave-settled','scrap'),workshopCost:sum('workshop-applied','cost'),workshopRefund:sum('workshop-applied','refund'),damageByMount:Object.fromEntries(Object.entries(damageByMount).map(([id,value])=>[id,round(value)])),killsByMount,...(battle.timeout?{stalledWorld:{player:{x:round(run.world.player.x),y:round(run.world.player.y)},enemies:run.world.enemies.map(e=>({id:e.id,type:e.type,weaponType:e.weaponType,x:round(e.x),y:round(e.y),hp:e.hp,baseDistance:round(distance(e,run.world.base))})),queued:run.world.queue.length,shots:events.filter(e=>e.type==='shot').length}}:{})};
}
function killedCarrier(events) {
  const event=events.find(e=>e.type==='enemy-killed'&&e.carrier);
  return event?{x:round(event.x),y:round(event.y),time:round(event.time),inGate:event.inGate,mountId:event.source?.mountId,weaponId:event.source?.weaponId}:null;
}

function compareChassisLoss(arenaId) {
  const source=diagnostic(arenaId),run=source.run,gate=source.simulation.geometry.spawn('west');
  Object.assign(run.world.player,{x:3,y:gate.y-3.5,angle:Math.PI/2});
  run.world.enemies=[enemyFixture({id:'cal:first-carrier',x:3,y:gate.y-2.3,hp:24,speed:0,cooldown:100})];
  const common=copy(run),variants=[];
  for(const name of ['retained','gate-loss']) {
    const session=restore(common),enemy=session.run.world.enemies[0];
    if(name==='gate-loss')Object.assign(enemy,gate);
    const positionsValid=validPositions(session);
    const battle=fight(session,()=>({fire:true,aimX:enemy.x,aimY:enemy.y}),{seconds:5});
    const gun=Object.values(session.run.weapons).find(w=>w.source),body=session.run.world.wrecks.find(w=>w.type==='heavy');
    const field=session.preview({type:'build',kind:'point',wreckId:body?.id||'cal:first-carrier:wreck',weaponId:gun?.id});
    const base=session.preview({type:'swap',weaponId:gun?.id,target:{kind:'base'}});
    variants.push({name,change:name==='gate-loss'?{path:'world.enemies[0].position',value:gate}:null,positionsValid,metrics:metrics(session,battle.events,battle),death:killedCarrier(battle.events),fieldAvailable:field.ok,fieldReason:field.reason,baseAvailable:base.ok,baseConnectionCost:base.cost});
  }
  return {id:`${arenaId}:first-chassis-loss`,arenaId,seed:1,mode:'diagnostic',commonStateSha256:sha(common),factor:'Only the weakened carrier position changes: one real final cannon hit inside or outside the gate.',initialCarrierHp:24,variants};
}

function pointSeed(arenaId,{cannon=false,wave=3}={}) {
  const session=diagnostic(arenaId,wave),run=session.run;
  run.phase='prep';run.scrap=12;run.freeConnections=1;
  run.world.wrecks=[{id:'cal:first-foundation',kind:'wreck',type:'heavy',x:7,y:8.3,r:.45,hp:75,maxHp:75,expiresAfterWave:wave+2}];
  const flame=createWeapon(run,'flame',{kind:'reserve'},{runId:run.id,wave:2,enemyId:'cal:first-carrier'});
  const starter=run.world.player.weaponId;
  if(cannon)session.action('workshop',{command:{type:'swap',weaponId:flame.id,target:{kind:'tank'}}});
  const built=session.action('workshop',{command:{type:'build',kind:'point',wreckId:'cal:first-foundation',weaponId:cannon?starter:flame.id}});
  if(!built.ok)throw new Error('Cannot build diagnostic point: '+built.reason);
  run.carrierClaimed=true;
  session.drainEvents();return session;
}
function comparePointLoss(arenaId) {
  const source=pointSeed(arenaId),run=source.run,point=run.world.emplacements[0],gunId=point.weaponId;
  run.phase='battle';Object.assign(run.world.player,{x:point.x+6,y:point.y-1.7,angle:Math.PI/2});
  // This comparison starts with the heavy already facing the point in both variants.
  run.world.enemies=[enemyFixture({id:'cal:point-attacker',type:'heavy',carrier:false,weaponType:'cannon',x:point.x+4.5,y:point.y,angle:Math.PI,hp:112,maxHp:125,speed:0,cooldown:.1,lastAttackSource:{ownerId:'player',mountId:point.id,weaponId:gunId,side:'player',weaponType:'flame',at:run.world.time},
    contacts:{[point.id]:{id:point.id,weapon:'flame',at:run.world.time,since:run.world.time-.5}}})];
  const common=copy(run),variants=[];
  for(const hp of [100,1]) {
    const session=restore(common);session.run.world.emplacements[0].hp=hp;
    const positionsValid=validPositions(session);
    const policy=createPolicy(session),start=session.run.time;
    const battle=fight(session,s=>s.run.time-start<1.5?{}:policy.input(),{seconds:30});
    const original=session.run.weapons[gunId];
    const replacement=session.preview({type:'swap',weaponId:gunId,target:{kind:'base'}}),loss=battle.events.find(e=>e.type==='point-destroyed');
    variants.push({name:hp===100?'intact':'point-loss',change:{path:'world.emplacements[0].hp',value:hp},positionsValid,metrics:metrics(session,battle.events,battle),sameWeaponId:original?.id===gunId,weaponLocation:original?.location,originalPointRemaining:session.run.world.emplacements.some(p=>p.id===point.id),replacementBaseConnection:{available:replacement.ok,cost:replacement.ok?replacement.cost:null,reason:replacement.reason},lossAt:loss?round(loss.time):null});
  }
  return {id:`${arenaId}:first-point-loss`,arenaId,seed:1,mode:'diagnostic',commonStateSha256:sha(common),factor:'Only pre-existing point HP changes; the same real heavy shots hit it before identical delayed player input.',playerFireDelay:1.5,variants};
}

// Key 2 sends the next wave from the north and west on both test maps.
const PLACEMENT_SEED=2;
function firstCarrier(arenaId,tactic) {
  const session=diagnostic(arenaId),run=session.run;
  run.seed=PLACEMENT_SEED;
  run.choices=planWave(run).branches;
  const gate=session.simulation.geometry.spawn('west'),playerInitialAt={x:7,y:6.8};
  Object.assign(run.world.player,playerInitialAt,{angle:Math.atan2(gate.y-playerInitialAt.y,gate.x-playerInitialAt.x)});
  run.world.queue=[{at:.1,lane:'west',type:'heavy',weaponType:'flame',carrier:true,id:'cal:first-carrier'}];
  const commonStateSha256=sha(run),threshold=arenaId==='fork'?6.5:10.5;
  const policy=createPolicy(session);
  const battle=fight(session,s=>{
    const carrier=s.run.world.enemies.find(e=>e.carrier);
    const input=policy.input();
    if(carrier&&tactic!=='early'&&carrier.x<threshold)input.fire=false;
    return input;
  },{seconds:60});
  return {session,battle,commonStateSha256,threshold,playerInitialAt};
}
function stageNorth(session) {
  const plan=planWave(session.run);
  if(plan.wave!==3||!plan.queue.some(e=>e.lane==='north'))throw new Error('Expected a northern arrival on wave three');
  const gate=session.simulation.geometry.spawn('north');
  return move(session,{id:'north-intercept',x:gate.x,y:gate.y+4.5});
}
function compareFirstPlacements(arenaId) {
  const variants=[];
  for(const tactic of ['early','planned-fork']) {
    const seed=firstCarrier(arenaId,tactic),session=seed.session,snapshot=copy(session.run);
    const death=killedCarrier(seed.battle.events),gun=Object.values(snapshot.weapons).find(w=>w.source);
    const mounts=[];
    for(const placement of ['tank','base','point']) {
      const current=restore(snapshot),body=current.run.world.wrecks.find(w=>w.type==='heavy');
      const command=placement==='point'?{type:'build',kind:'point',wreckId:body?.id||'cal:first-carrier:wreck',weaponId:gun?.id}:{type:'swap',weaponId:gun?.id,target:{kind:placement}};
      const response=current.action('workshop',{command}),preparationEvents=current.drainEvents();
      if(!response.ok){mounts.push({placement,available:false,reason:response.reason});continue;}
      const flank=stageNorth(current);
      const start=current.action('start-wave');
      if(!start.ok){mounts.push({placement,available:false,reason:start.reason});continue;}
      const startTime=current.run.time,policy=createPolicy(current),battle=fight(current,()=>policy.input());
      const laneById=Object.fromEntries(battle.events.filter(e=>e.type==='enemy-spawned').map(e=>[e.enemyId,e.lane]));
      const firstNorth=battle.events.find(e=>e.type==='weapon-hit'&&e.ownerId==='player'&&laneById[e.targetId]==='north');
      mounts.push({placement,available:true,command,connectionCost:response.cost,remainingFreeConnections:current.run.freeConnections,flankPreparationSeconds:flank.preparationSeconds,flankReached:flank.reached,firstNorthHitAtBattleTime:firstNorth?round(firstNorth.battleTime):null,firstNorthHitInFollowupSeconds:firstNorth?round(firstNorth.battleTime-startTime):null,metrics:metrics(current,[...preparationEvents,...battle.events],battle)});
    }
    const firstHit=seed.battle.events.find(e=>e.type==='weapon-hit'&&e.ownerId==='player');
    variants.push({tactic,commonStateSha256:seed.commonStateSha256,playerInitialAt:seed.playerInitialAt,movementPolicy:'same active pursuit; only fire gate changes',fireCondition:tactic==='early'?'first available shot':`carrier.x >= ${seed.threshold}`,firstHitAt:firstHit?round(firstHit.battleTime):null,death,metrics:metrics(session,seed.battle.events,seed.battle),placementControlStateSha256:sha(snapshot),placements:mounts});
  }
  return {id:`${arenaId}:first-carrier-placement`,arenaId,seed:PLACEMENT_SEED,mode:'diagnostic',allInitialRunStatesEqual:new Set(variants.map(v=>v.commonStateSha256)).size===1,factor:'First compare only the player fire gate; within each resulting state change only the trophy mount via one workshop command. Same authored wave 3 tests the north approach.',variants,gap:'The isolated carrier scene omits the other wave-two enemies. This is a tactical control, not a fresh ordinary campaign.'};
}

function compareStrategy(arenaId) {
  const first=firstCarrier(arenaId,'early'),source=first.session,gun=Object.values(source.run.weapons).find(w=>w.source),body=source.run.world.wrecks.find(w=>w.type==='heavy');
  const built=source.action('workshop',{command:{type:'build',kind:'point',wreckId:body?.id,weaponId:gun?.id}});
  if(!built.ok)return {id:`${arenaId}:strategy`,arenaId,mode:'diagnostic',error:'Cannot seed first point: '+built.reason};
  stageNorth(source);source.action('start-wave');
  const firstPolicy=createPolicy(source),third=fight(source,()=>firstPolicy.input());
  if(third.outcome!=='cleared')return {id:`${arenaId}:strategy`,arenaId,mode:'diagnostic',error:'Wave three seed did not clear',metrics:metrics(source,third.events,third)};
  if(!source.run.world.emplacements.some(p=>p.kind==='point'))return {id:`${arenaId}:strategy`,arenaId,mode:'diagnostic',error:'The first point did not survive the common wave-three seed'};
  const card=getUpgradeOffers(source.run).find(c=>c.id==='turret')||getUpgradeOffers(source.run).find(c=>c.available);
  if(card)source.action('upgrade',{id:card.id,weaponId:card.weaponId});
  source.drainEvents();
  const common=copy(source.run),variants=[];
  for(const name of ['mobile-only','defended-active','defended-no-input']) {
    const session=restore(common),commands=[];
    if(name==='mobile-only') {
      const point=session.run.world.emplacements.find(p=>p.kind==='point');
      if(point){const command={type:'dismantle',pointId:point.id};const result=session.action('workshop',{command});commands.push({command,ok:result.ok,cost:result.cost,refund:result.refund});}
    }
    const preparationEvents=session.drainEvents(),start=session.action('start-wave');
    if(!start.ok){variants.push({name,error:start.reason});continue;}
    const policy=createPolicy(session),battle=fight(session,()=>name==='defended-no-input'?{}:policy.input());
    const firstWaveMetrics=metrics(session,[...preparationEvents,...battle.events],battle);
    variants.push({name,commands,inputPolicy:name==='defended-no-input'?'none':'same active policy',metrics:firstWaveMetrics,continuation:continueStrategy(session,name)});
  }
  return {id:`${arenaId}:strategy-after-three`,arenaId,seed:common.seed,mode:'diagnostic',branches:planWave(common).branches,commonStateSha256:sha(common),startingWave:4,startingVehicle:'tracks',startingWeapon:'cannon',horizon:'Primary matched contrast is authored wave 4. Each policy then continues with legal preparation until the run result or a recorded timeout.',startingBaseHp:common.world.base.hp,startingScrap:common.scrap,startingPreparationSeconds:round(common.preparationTime),pairedFactors:[{a:'mobile-only',b:'defended-active',factor:'Keep versus voluntarily dismantle the same already-paid point; same active player policy for wave four.'},{a:'defended-active',b:'defended-no-input',factor:'Only player combat input is disabled; the point and every starting resource are identical.'}],variants,gap:'The mobile-only control retains the already-spent construction investment. It is not an optimized equal-budget build search. Continuations apply a standing mobile/no-defense versus normal defended preparation policy, so later adaptive purchases are reported as policy outcomes, not a pure one-field state effect or human inactivity.'};
}

function compareSecondCarrier(arenaId) {
  const source=pointSeed(arenaId,{cannon:true,wave:9}),run=source.run,point=run.world.emplacements[0];
  Object.assign(run.world.player,{x:point.x+5.8,y:point.y-1.3,angle:Math.PI});
  const common=copy(run),threshold=point.x+(arenaId==='fork'?2.5:3.5),planned={x:threshold,y:point.y},variants=[];
  const sector={pointId:point.id,range:8,plannedPositionInsideRange:distance(point,planned)<=8,lineVisible:source.simulation.geometry.visible(run,point,{id:'planned-position',...planned})};
  for(const name of ['point-dismantled','competing-point','point-fire-held']) {
    const session=restore(common),commands=[];
    if(name==='point-dismantled'){const command={type:'dismantle',pointId:point.id};const result=session.action('workshop',{command});commands.push({command,ok:result.ok,refund:result.refund});}
    if(name==='point-fire-held') {
      const command={type:'skip-carriers',pointId:point.id,enabled:true};
      const response=session.action('workshop',{command});
      commands.push({command,ok:response.ok});
    }
    const mounted=session.run.world.emplacements.find(p=>p.id===point.id);
    const initialPoint=mounted?{id:mounted.id,weaponId:mounted.weaponId,x:mounted.x,y:mounted.y,hp:mounted.hp,cooldown:mounted.cooldown}:null;
    session.run.phase='battle';session.run.world.queue=[{at:.1,lane:'west',type:'heavy',weaponType:'flame',carrier:true,id:'cal:second-carrier'}];session.drainEvents();
    const policy=createPolicy(session),positionsValid=validPositions(session);
    const battle=fight(session,s=>{
      const carrier=s.run.world.enemies.find(e=>e.carrier);
      const input=policy.input();if(carrier&&carrier.x<threshold)input.fire=false;return input;
    },{seconds:60});
    const death=killedCarrier(battle.events),firstPointHit=battle.events.find(e=>e.type==='weapon-hit'&&e.mountId===point.id&&e.targetKind==='enemy');
    const pointShots=battle.events.filter(e=>e.type==='shot'&&e.mountId===point.id).length;
    variants.push({name,commands,positionsValid,initialPoint,holdMethod:name==='point-fire-held'?{mode:'skip-carriers',productionFeature:true}:null,samePointAndWeapon:!initialPoint?null:initialPoint.id===point.id&&initialPoint.weaponId===point.weaponId&&initialPoint.x===point.x&&initialPoint.y===point.y&&initialPoint.hp===point.hp,playerFireCondition:`carrier.x >= ${threshold}`,movementPolicy:'same active pursuit',death,pointKilledBeforePlan:!!death&&death.x<threshold&&death.mountId===point.id,pointShots,fireHoldObserved:name==='point-fire-held'?pointShots===0:null,firstPointHitAt:firstPointHit?round(firstPointHit.time):null,independentFlameInstances:Object.values(session.run.weapons).filter(w=>w.type==='flame').map(w=>({id:w.id,sourceWave:w.source?.wave})),metrics:metrics(session,battle.events,battle)});
  }
  return {id:`${arenaId}:second-carrier-position`,arenaId,seed:1,mode:'diagnostic',commonStateSha256:sha(common),pairedFactors:[{a:'point-dismantled',b:'competing-point',factor:'Presence of the paid active first point.'},{a:'point-fire-held',b:'competing-point',factor:'Same physical point, gun, HP and location; only the skip-carriers command changes target selection.'}],plannedPosition:planned,pointSectorBefore:sector,variants,gap:'The first point uses the starter cannon and the tank uses the first flame trophy. The scene isolates the next flame carrier on wave nine. It excludes the other groups and does not assess human awareness of the visible sector.'};
}

function prepositionAndStart(session,policy=createPolicy(session)) {
  const before=session.run.preparationTime;
  const next=planWave(session.run).queue[0],goal={id:`stage:${next.lane}`,...session.simulation.geometry.spawn(next.lane)};
  for(let i=0;i<200;i++) {
    const player=session.run.world.player;
    if(player.alive&&distance(player,goal)<5.5&&session.simulation.geometry.visible(session.run,player,goal))break;
    session.step(STEP,{...policy.moveToward(goal),aimX:goal.x,aimY:goal.y});
  }
  const response=session.action('start-wave');
  if(!response.ok)throw new Error('Normal start refused: '+response.reason);
  return {policy,preparationSeconds:round(session.run.preparationTime-before),events:session.drainEvents()};
}
function prepareNormalWave(session) {
  const policy=createPolicy(session);policy.prepare();return prepositionAndStart(session,policy);
}
function mobilePreparation(session) {
  const run=session.run,card=getUpgradeOffers(run).find(c=>c.available&&['range','opening-shot','turret','acceleration'].includes(c.id))||getUpgradeOffers(run).find(c=>c.available);
  if(!run.upgradeChosen&&card)session.action('upgrade',{id:card.id,weaponId:card.weaponId});
  for(const point of [...session.run.world.emplacements].filter(p=>p.kind==='point'))session.action('workshop',{command:{type:'dismantle',pointId:point.id}});
  if(session.run.world.base.weaponId)session.action('workshop',{command:{type:'dismantle',pointId:'base'}});
  for(const body of [...session.run.world.wrecks])session.action('workshop',{command:{type:'scrap-wreck',wreckId:body.id}});
  const reserve=()=>Object.values(session.run.weapons).filter(w=>w.location.kind==='reserve'&&!session.run.pendingWeapons.includes(w.id));
  while(reserve().length>2)session.action('workshop',{command:{type:'scrap-weapon',weaponId:reserve().at(-1).id}});
  const current=session.run,repair=Math.min(current.repairAvailable,Math.floor(current.scrap)*ECONOMY.repairHpPerScrap,Math.floor(current.world.base.maxHp-current.world.base.hp));
  if(repair>0)session.action('workshop',{command:{type:'repair',amount:repair}});
}
function continueStrategy(session,name) {
  const waves=[],started=session.run.time,startPrep=session.run.preparationTime;
  while(!session.run.result&&session.run.wave<=15) {
    if(session.run.phase!=='prep')return {outcome:'incomplete',reason:'Preparation was not reached',waves};
    if(name==='mobile-only')mobilePreparation(session);else createPolicy(session).prepare();
    const start=prepositionAndStart(session),wave=session.run.wave,battle=fight(session,()=>name==='defended-no-input'?{}:start.policy.input());
    waves.push({wave,preparationSeconds:start.preparationSeconds,metrics:metrics(session,[...start.events,...battle.events],battle)});
    if(battle.timeout||battle.outcome==='incomplete')return {outcome:'incomplete',reason:battle.timeout||'Wave incomplete',waves};
  }
  return {outcome:session.run.result?.outcome??'incomplete',wave:session.run.wave,additionalBattleSeconds:round(session.run.time-started),additionalPreparationSeconds:round(session.run.preparationTime-startPrep),baseHp:session.run.world.base.hp,waves};
}
function normalPrefix(arenaId,blueprintOpen) {
  const profile=createProfile();if(blueprintOpen)profile.weapons.push('tesla');
  const store=createProfileStore(null);store.save(profile);
  const session=createHeadlessSession({arenaId,seed:1,store}),prefix=[];session.drainEvents();
  while(session.run.wave<4&&!session.run.result) {
    const wave=prepareNormalWave(session);
    const battle=fight(session,()=>wave.policy.input());prefix.push({wave:session.run.wave-1,outcome:battle.outcome,battleSeconds:battle.battleSeconds,preparationSeconds:wave.preparationSeconds});
    if(battle.outcome!=='cleared')break;
  }
  return {session,initialProfile:profile,prefix};
}
function compareBlueprintEconomy(arenaId) {
  const variants=[];
  for(const blueprintOpen of [false,true]) {
    const {session,initialProfile,prefix}=normalPrefix(arenaId,blueprintOpen);
    if(session.run.wave!==4||session.run.result){variants.push({blueprintOpen,error:'Ordinary prefix did not reach preparation four',prefix});continue;}
    const control={stateSha256:sha(session.run),baseHp:session.run.world.base.hp,scrap:session.run.scrap,repairAvailable:session.run.repairAvailable,gearSha256:sha(session.run.weapons)};
    const start=prepareNormalWave(session);
    const commonAttack=planWave(session.run).queue;
    if(!commonAttack.some(e=>e.carrier&&e.weaponType==='tesla'))throw new Error('Missing wave-four Tesla carrier');
    const fourth=fight(session,()=>start.policy.input());
    const fourthMetrics=metrics(session,[...start.events,...fourth.events],fourth);
    const afterFourth={baseHp:session.run.world.base.hp,scrap:session.run.scrap,repairAvailable:session.run.repairAvailable,teslaBlueprint:session.profile.weapons.includes('tesla')};
    const events=[...start.events,...fourth.events],followups=[];
    if(fourth.outcome==='cleared') {
      for(let i=0;i<2&&session.run.wave<=6&&!session.run.result;i++) {
        const beforePrep={wave:session.run.wave,scrap:session.run.scrap,baseHp:session.run.world.base.hp,repairAvailable:session.run.repairAvailable};
        let blueprintProbe=null;
        if(i===1) {
          const tesla=Object.values(session.run.weapons).find(w=>w.type==='tesla'&&w.source);
          if(tesla){const command={type:'swap',weaponId:tesla.id,target:{kind:'tank'}};const result=session.action('workshop',{command});blueprintProbe={command,ok:result.ok,cost:result.cost,purpose:'Equip the acquired trophy through an ordinary action to observe its first enemy hit after the economy comparison.'};}
        }
        const next=prepareNormalWave(session);
        const afterPrep={scrap:session.run.scrap,baseHp:session.run.world.base.hp,repairAvailable:session.run.repairAvailable,teslaBlueprint:session.profile.weapons.includes('tesla')};
        const battle=fight(session,()=>next.policy.input());events.push(...next.events,...battle.events);
        followups.push({wave:beforePrep.wave,beforePrep,afterPrep,preparationSeconds:next.preparationSeconds,blueprintProbe,metrics:metrics(session,[...next.events,...battle.events],battle)});
        if(events.some(e=>e.type==='weapon-hit'&&e.side==='player'&&e.weaponType==='tesla'&&e.targetKind==='enemy')||battle.outcome!=='cleared')break;
      }
    }
    const firstTesla=events.find(e=>e.type==='weapon-hit'&&e.side==='player'&&e.weaponType==='tesla'&&e.targetKind==='enemy');
    const unlock=events.find(e=>e.type==='profile-unlocked'&&e.kind==='weapon'&&e.id==='tesla');
    const economyEvents=events.filter(e=>e.type==='workshop-applied').map(e=>({wave:e.wave,type:e.action.type,kind:e.action.kind??null,wreckId:e.action.wreckId??null,weaponId:e.action.weaponId??null,target:e.action.target?.kind??null,cost:e.cost,refund:e.refund}));
    variants.push({blueprintOpen,mode:session.run.mode,directStateEdits:0,initialProfile:{vehicles:initialProfile.vehicles,weapons:initialProfile.weapons},prefix,control,commonAttackSha256:sha(commonAttack),fourth:{preparationSeconds:start.preparationSeconds,metrics:fourthMetrics,teslaBlueprintBeforeTrophyHit:afterFourth.teslaBlueprint},followups,economyEvents,firstTeslaHit:firstTesla?{wave:firstTesla.wave,time:round(firstTesla.time),sequence:firstTesla.sequence,mountId:firstTesla.mountId,weaponId:firstTesla.weaponId}:null,blueprintUnlock:unlock?{wave:unlock.wave,time:round(unlock.time),sequence:unlock.sequence}:null,unlockFollowsFirstTrophyHit:blueprintOpen?null:!!firstTesla&&!!unlock&&unlock.sequence>firstTesla.sequence&&unlock.time===firstTesla.time,finalBlueprint:session.profile.weapons.includes('tesla')});
  }
  const controls=variants.filter(v=>v.control);
  return {id:`${arenaId}:tesla-blueprint`,arenaId,seed:1,mode:'run',factors:'Only the pre-existing Tesla blueprint changes. The seed, campaign and earned weapons are identical.',allInitialRunStatesEqual:new Set(controls.map(v=>v.control.stateSha256)).size===1,allCommonAttacksEqual:new Set(controls.map(v=>v.commonAttackSha256)).size===1,variants,gap:'These are scripted ordinary playthroughs with supplied closed/open profiles. They do not measure a person understanding the unlock or reward.'};
}
function runtimeFingerprint() {
  const root=path.resolve(__dirname,'../experiments/tank-roguelite/src'),files=[];
  function collect(directory) {
    for(const entry of fs.readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      const location=path.join(directory,entry.name);
      if(entry.isDirectory())collect(location);else if(entry.name.endsWith('.js'))files.push(location);
    }
  }
  collect(root);const hash=crypto.createHash('sha256');
  for(const file of files)hash.update(path.relative(root,file)+'\n').update(fs.readFileSync(file));
  return hash.digest('hex');
}
function runTacticsCalibration({only,onProgress=()=>{}}={}) {
  if(only&&!['early-placement','strategy','second-carrier','blueprint','losses'].includes(only))throw new Error('Unknown controlled comparison group: '+only);
  const source={runnerSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),policyHarnessSha256:crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'roguelite-scenes.cjs'))).digest('hex'),fixtureSha256:crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../tests/roguelite-fixtures.cjs'))).digest('hex'),rootHtmlSha256:crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../classic.html'))).digest('hex'),rogueliteRuntimeJsSha256:runtimeFingerprint()};
  const comparisons=[];
  function add(id,produce) {
    let row;
    try {row=produce();} catch(error) {row={id,arenaId:id.split(':')[0],seed:1,error:error.stack.split('\n').slice(0,3).join('\n')};}
    comparisons.push(row);onProgress({id:row.id,error:row.error??null});
  }
  for(const arenaId of ['fork','courtyard']) {
    if(!only||only==='early-placement')add(`${arenaId}:first-carrier-placement`,()=>compareFirstPlacements(arenaId));
    if(!only||only==='strategy')add(`${arenaId}:strategy-after-three`,()=>compareStrategy(arenaId));
    if(!only||only==='second-carrier')add(`${arenaId}:second-carrier-position`,()=>compareSecondCarrier(arenaId));
    if(!only||only==='blueprint')add(`${arenaId}:tesla-blueprint`,()=>compareBlueprintEconomy(arenaId));
    if(!only||only==='losses'){add(`${arenaId}:first-chassis-loss`,()=>compareChassisLoss(arenaId));add(`${arenaId}:first-point-loss`,()=>comparePointLoss(arenaId));}
  }
  const failures=[];
  for(const row of comparisons) {
    if(row.error)failures.push({id:row.id,reason:row.error});
    if(row.allInitialRunStatesEqual===false||row.allCommonAttacksEqual===false)failures.push({id:row.id,reason:'Control states or common attack differ'});
    for(const variant of row.variants||[]) {
      if(variant.error||variant.positionsValid===false||variant.metrics?.timeout)failures.push({id:row.id,variant:variant.name,reason:variant.error||variant.metrics?.timeout||'invalid initial placement'});
      if(variant.continuation?.reason)failures.push({id:row.id,variant:variant.name,reason:variant.continuation.reason});
      if(row.id.endsWith('first-chassis-loss')&&(variant.metrics.trophyCount!==1||variant.metrics.carrierDeaths!==1))failures.push({id:row.id,variant:variant.name,reason:'Carrier reward invariant failed'});
      if(row.id.endsWith('first-point-loss')&&variant.name==='point-loss'&&(!variant.sameWeaponId||variant.weaponLocation?.kind!=='reserve'))failures.push({id:row.id,reason:'Destroyed point did not return its canonical gun'});
      if(variant.unlockFollowsFirstTrophyHit===false)failures.push({id:row.id,variant:variant.blueprintOpen?'open':'closed',reason:'Tesla unlock not tied to first trophy hit'});
      if(variant.name==='point-fire-held'&&(!variant.samePointAndWeapon||!variant.fireHoldObserved||!variant.commands[0]?.ok||!(variant.death?.x>=row.plannedPosition.x)))failures.push({id:row.id,variant:variant.name,reason:'Carrier did not reach the planned position with the skip-carriers command'});
      for(const mount of variant.placements||[]) {
        if(mount.available && !(mount.firstNorthHitInFollowupSeconds>0))failures.push({id:row.id,tactic:variant.tactic,placement:mount.placement,reason:'No hit on the northern wave-three column'});
        if(mount.metrics?.timeout||mount.flankReached===false)failures.push({id:row.id,tactic:variant.tactic,placement:mount.placement,reason:mount.metrics?.timeout||'Other flank was not reached'});
        if(!mount.available&&variant.metrics?.outcome==='cleared'&&(mount.placement!=='point'||variant.metrics.wreckCount>0))failures.push({id:row.id,tactic:variant.tactic,placement:mount.placement,reason:mount.reason});
      }
    }
  }
  return {version:1,generatedAt:new Date().toISOString(),reproduce:'node tools/roguelite-calibration-tactics.cjs',simulationStep:STEP,eventTimeResolution:STEP,profilePolicy:'Diagnostic rows use an isolated ephemeral profile with progression disabled; ordinary blueprint rows explicitly supply the stated closed/open profile and use only normal actions/input.',source,comparisons,failures,evidenceGaps:['No human observation, retention, or 10–20-minute target is claimed.','Diagnostic comparisons label all directly supplied states; ordinary blueprint comparisons use only Session actions and input.','Movement to the other flank is measured as preparation time separately from active battle.','The strategy row isolates the marginal contribution of an already-paid point on authored wave four, then separately reports adaptive standing-policy continuations; it is not an optimized equal-budget build search.']};
}
if(require.main===module) {
  const args=process.argv.slice(2),only=args.includes('--only')?args[args.indexOf('--only')+1]:undefined;
  const output=args.includes('--out')?path.resolve(args[args.indexOf('--out')+1]):path.resolve(__dirname,'../experiments/tank-roguelite/verification/calibration-tactics.json');
  const report=runTacticsCalibration({only,onProgress:row=>process.stdout.write(JSON.stringify(row)+'\n')});
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  process.stdout.write(JSON.stringify({report:output,comparisons:report.comparisons.length,failures:report.failures},null,2)+'\n');
  if(report.failures.length)process.exitCode=1;
}

module.exports={runTacticsCalibration,compareChassisLoss,comparePointLoss};
