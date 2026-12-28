'use strict';
const {UPGRADES}=require('../content/waves.js');
const {BATTLE}=require('../content/vehicles.js');
const {playerDamage}=require('../domain/battle/vehicles.js');
const {ARENAS}=require('../content/arenas.js');
const {createRun}=require('../domain/run/state.js');
const {planWave,upgradeOrder,automaticSeed}=require('../domain/run/waves.js');
const {handleEquipmentEvent}=require('../domain/run/equipment.js');
const {handleEconomyEvent,settleWave}=require('../domain/run/settlement.js');
const workshop=require('../domain/run/workshop.js');
const {offerUpgrades,getUpgradeOffers,chooseUpgrade,weaponEffect}=require('../domain/run/upgrades.js');
const {awardExperience,selectUpgrade}=require('../domain/run/experience.js');
const {createProfile,applyProfileEvents,canEquip}=require('../domain/profile.js');
const {createProfileStore}=require('../adapters/profile-store.js');
const {createSimulation}=require('../adapters/tank-core.js');
const {createJournal}=require('./journal.js');
const {weaponStats,aimPreview}=require('../domain/battle/weapons.js');
const followingAttack=run=>[2,6,14].includes(run.wave)?planWave({...run,wave:run.wave+1}):null;

function barricadeSummary(run,opening){
 const slow=run.world.barricadeSlow;
 if(!opening?.barricade && !slow?.enemyIds.length)return null;
 return {enemies:slow?.enemyIds.length||0,seconds:slow?.seconds||0};
}

function barricadeForecast(paths,before,id){
 return paths.flatMap(path=>{
  const previous=before.find(old=>old.lane===path.lane&&old.type===path.type);
  const comparable=Number.isFinite(path.hqSeconds)&&Number.isFinite(previous?.hqSeconds);
  const delay=comparable?Math.max(0,path.hqSeconds-previous.hqSeconds):null;
  const decision=path.points.length?path.decision:'blocked';
  const previousDecision=previous?.points.length?previous.decision:'blocked';
  const replanned=!!previous&&(previousDecision!==decision||previous.targetId!==path.targetId);
  if(!(path.barricadeIds?.includes(id)||path.targetId===id||replanned||delay>.05))return [];
  return [{lane:path.lane,type:path.type,decision,replanned,delay}];
 });
}

function createSession({core,store=createProfileStore(null),seed=1,arenaId='fork',sessionId='local-session',clock=()=>0,buildId='source',initialRun,sceneId}={}){
 const journal=createJournal(sessionId,clock,buildId);let serial=0,pending=[],notice='',screen=null,previousTraining=null,trainingStep=0,pausedBeforeHangar=false,hidden=false,pathKey='',cachedPaths=[],cachedFuturePaths=[];
 // Keep a receipt per run. Training can suspend a preparation and later restore it.
 const receipts=new WeakMap();
 let opening,frameStart;
 const unlocksAtStart=new Map();
 // Keep the actual entry lane until the last projectile has landed, even after its shooter is gone.
 const attackLanes=new Map();
 const session={profile:store.load()||createProfile(),run:null,simulation:null};
 function publish(type,detail={}){
  const run=session.run;
  // The simulation splits a frame into smaller steps. Preserve their times,
  // including follow-up journal events emitted during the same callback.
  const battleTime=frameStart==null?run.time:frameStart+run.world.waveTime;
  const event=journal.record({...detail,type,runId:run.id,mode:run.mode,wave:run.wave,arenaId:run.arenaId,seed:run.seed,branches:{...run.choices},phase:run.phase,preparationTime:run.preparationTime,battleTime,hidden,confirmed:true},battleTime+run.preparationTime);
  pending.push(event);
  if(type==='wave-start'||type==='run-start')attackLanes.clear();
  if(type==='enemy-killed'&&opening&&event.inGate&&['medium','heavy'].includes(event.enemyType))opening.atGate++;
  if(type==='enemy-spawned')attackLanes.set(event.enemyId,event.lane);
  if(type==='record-improved')run.result.recordImproved=true;
  if(type==='profile-unlocked')notice=event.kind==='vehicle'?'Открыты колёса: быстрее на дороге, меньше прочность.':event.kind==='weapon'?`${event.id==='flame'?'Огнемёт':'Тесла'} попал по противнику — чертёж открыт.`:'Цель мастерства выполнена.';
  if(type==='shot'&&event.mountId==='player'&&!run.firstShot){
   run.firstShot=true;
   const hit=session.simulation.geometry.raycast(run,run.world.player,{x:event.endX,y:event.endY},{excludeIds:['player']});
   publish('first-shot',{targetX:event.endX,targetY:event.endY,targetId:hit?.object.id??null,targetKind:hit?.kind??'empty'});
  }
  if(type==='point-destroyed')run.lastPointLoss={wave:run.wave,pointId:event.pointId,x:event.x,y:event.y};
  const equipment=handleEquipmentEvent(run,event),economy=handleEconomyEvent(run,event);
  const extra=[...equipment.events,...economy.events];
  if(type==='enemy-killed'&&economy.ok){
   const before=run.level;
   awardExperience(run,event);
   if(run.level!==before)extra.push({type:'level-reached',level:run.level,xp:run.xp,choices:run.levelOffers.map(c=>c.id)});
  }
  const before=JSON.stringify(session.profile);const applied=applyProfileEvents(session.profile,[event],run);session.profile=applied.profile;
  if(JSON.stringify(session.profile)!==before)store.save(session.profile);
  for(const item of [...extra,...(applied.events||[])])publish(item.type,item);
  return event;
 }
 function openRun(run,startingWeapon,scene){
  session.run=run;opening=null;run.choices=planWave(run).branches;
  session.simulation=createSimulation(core,ARENAS[run.arenaId]);
  unlocksAtStart.set(run.id,[...session.profile.vehicles,...session.profile.weapons,...session.profile.mastery]);
  screen=null;notice='';pathKey='';
  publish('run-start',{vehicle:run.vehicle,weaponType:startingWeapon,...(scene?{sceneId:scene}:{})});
  return{ok:true};
 }
 function begin(options={}){
  const mode=options.mode||(initialRun?'diagnostic':'run');
  const vehicle=options.vehicle||'tracks',weaponType=options.weaponType||'cannon';
  const secondaryWeaponType=options.secondaryWeaponType||'mg';
  if(mode==='run'&&!canEquip(session.profile,vehicle,weaponType,secondaryWeaponType))return{ok:false,reason:'Сначала откройте эту сборку в забеге'};
  const run=createRun({id:++serial,mode,seed:options.seed??seed,arenaId:options.arenaId||arenaId,vehicle,weaponType,secondaryWeaponType});
  run.world.enemies.push({id:`${run.id}:target`,kind:'target',side:'enemy',...ARENAS[run.arenaId].target,r:.45,hp:24,maxHp:24,alive:true});
  return openRun(run,weaponType);
 }
 function finish(outcome){
  const run=session.run;if(run.result)return;
  run.phase='result';run.levelOffers=null;run.paused=false;run.history=[];run.world.queue=[];
  const trophy=Object.keys(run.stats.weaponUsage||{}).map(id=>run.weapons[id]).find(gun=>gun?.source);
  const highlight=trophy?`Трофей ${trophy.type==='flame'?'«Огнемёт»':trophy.type==='cannon'?'«Пушка»':'«Тесла»'} попал по противнику с вашей установки.`:'Штаб защищала ваша машина. В следующем забеге можно попробовать другую позицию.';
  const loss=run.baseLoss;
  const lane=attackLanes.get(loss?.source?.mountId)??null;
  const gateName={west:'западных',east:'восточных',north:'северных'};
  const advice=loss?.source?.weaponType==='charge'
   ?`Таран нанёс ${loss.damage} урона. У штаба было ${Math.ceil(loss.hpBefore)} HP. Рывок остановит танк с запасом больше ${String(playerDamage(run,BATTLE.boss.tankDamage)).replace('.',',')} HP. Каждое минное поле останавливает босса один раз.`
   :gateName[lane]
   ?`Противник вышел из ${gateName[lane]} ворот. При повторе займите позицию у этих ворот до начала волны.`
   :'До начала волны проверьте пути противников на карте и выберите место для перехвата.';
  const breach=outcome==='lost'?{...loss,lane,description:`Штаб потерян на волне ${run.wave}. ${advice}`}:null;
  const points=run.world.emplacements.filter(p=>p.kind==='point'&&p.hp>0).length;
  const lastPoint=run.lastPointLoss?`Точка уничтожена на волне ${run.lastPointLoss.wave}; её позиция утрачена. Сохранилось точек: ${points}.`:points?`Сохранилось огневых точек: ${points}.`:'К концу боя полевых точек не осталось.';
  run.result={outcome,wave:run.wave,battleTime:run.time,kills:run.stats.kills,unlocks:[],breach,lastPoint,highlight,
   barricadeSlow:barricadeSummary(run,opening)};
  publish('run-result',{...run.result,vehicle:run.vehicle});
  const before=unlocksAtStart.get(run.id)||[];
  run.result.mastery=session.profile.mastery.filter(x=>!before.includes(x));
  run.result.unlocks=[...session.profile.vehicles,...session.profile.weapons].filter(x=>!before.includes(x));
 }
 function launchStatus(run){
  if(!['deployment','prep'].includes(run.phase)||run.paused)return{ok:false,step:'blocked',reason:'Бой уже идёт или включена пауза'};
  if(run.mode==='training'){
   if(run.trainingComplete)return{ok:false,step:'training-exit',reason:'Учебная миссия пройдена. Вернитесь к своему забегу.'};
   if(trainingStep===1&&run.trainingStageCleared)return{ok:false,step:'training-next',reason:'Перейдите ко второму учебному эпизоду'};
  }
  if(!run.upgradeChosen)return{ok:false,step:'upgrade',reason:'Выберите бесплатный бонус'};
  const result=workshop.canStart(run);
  return {...result,step:result.ok?'ready':result.reason==='reserve-overflow'?'overflow':'weapon'};
 }
 function completeWave(outcome){
  const run=session.run;if(outcome==='lost'||run.world.base.hp<=0){finish('lost');return;}
  const dead=!run.world.player.alive,playerHp=run.world.player.hp;
  const result=settleWave(run,outcome);if(!result.ok)return;
  for(const event of result.events)publish(event.type,event);
  if(outcome==='won'){finish('won');return;}
  run.wave++;run.phase='prep';run.history=[];run.world.napalm=[];run.world.effects=[];run.world.projectiles=[];
  if(dead){const spot=session.simulation.geometry.returnPosition(run);if(spot){Object.assign(run.world.player,spot,{alive:true,hp:run.world.player.maxHp,respawn:0});publish('player-return',{reason:'wave-transition'});}}
  else run.world.player.hp=run.world.player.maxHp;
  const settlement=result.events.find(e=>e.type==='wave-settled');
  if(opening){
   const {world}=run;
   const lost=opening.sites.filter(site=>!world.emplacements.some(p=>p.id===site.id));
   receipts.set(run,{
    wave:settlement.wave,scrap:run.scrap-opening.scrap+opening.spent,spent:opening.spent,payout:settlement.scrap,repair:settlement.repair,
    damage:opening.base-world.base.hp+(settlement.autoRepair||0),autoRepair:settlement.autoRepair||0,healed:world.player.hp-playerHp,revived:dead&&world.player.alive,
    deaths:run.stats.deaths-opening.deaths,kills:run.stats.kills-opening.kills,
    guns:settlement.recovered.map(id=>{
     const gun=run.weapons[id];
     return {type:gun.type,wave:gun.source?.wave,returned:opening.sites.some(p=>p.weaponId===id)};
    }),
    turrets:lost.filter(p=>p.kind==='point').length,barricades:lost.filter(p=>p.kind==='barricade').length,
    free:run.freeConnections-opening.free,fields:opening.fields-world.mines.length,
    wrecks:world.wrecks.length,atGate:opening.atGate,barricadeSlow:barricadeSummary(run,opening)
   });
   opening=null;
  }
  run.upgradeOffers=[];run.upgradeChosen=run.mode!=='diagnostic'||!UPGRADES.includes(run.wave);
  if(run.mode==='training'){
   run.upgradeChosen=true;
   if(trainingStep===1)run.trainingStageCleared=true;
   if(trainingStep===2&&run.wave===4)run.trainingComplete=true;
   publish('training-defense-complete',{step:trainingStep,complete:!!run.trainingComplete});
  }
  if(!run.upgradeChosen)run.upgradeOffers=offerUpgrades(run,upgradeOrder(run),session.simulation.geometry);
  publish('preparation-start');pathKey='';
 }
 session.action=(type,payload={})=>{
  const run=session.run;
  if(type==='level-upgrade'){
   const result=selectUpgrade(run,payload);
   if(result.ok){
    const {level,id,weaponId,cost}=result.card;
    // A kill on the last tick may already have moved the wave into preparation.
    const wave=opening||receipts.get(run);
    if(wave)wave.spent+=cost;
    publish('level-upgrade',{level,id,weaponId,cost});
   }
   return result;
  }
  if(run.levelOffers)return {ok:false,reason:'Выберите улучшение'};
  if(type==='pause'||type==='resume'){run.paused=type==='pause';publish(run.paused?'pause':'resume');return{ok:true};}
  if(type==='hangar'){if(!screen)pausedBeforeHangar=run.paused;screen='hangar';run.paused=true;return{ok:true};}
  if(type==='close-hangar'){screen=null;run.paused=pausedBeforeHangar;return{ok:true};}
  if(type==='start-run'){
   if(screen!=='hangar'&&run.phase!=='result')return{ok:false,reason:'Забег уже начат'};
   return begin({...payload,seed:payload.seed??automaticSeed(session.profile,()=>(Math.imul(run.seed,1664525)+1013904223)>>>0)});
  }
  if(type==='retry'){
   if(run.phase!=='result')return{ok:false,reason:'Дождитесь результата забега'};
   const settings={seed:run.seed,arenaId:run.arenaId,vehicle:payload.vehicle||run.vehicle,weaponType:payload.weaponType||run.weapons[run.world.player.weaponId].type};
   settings.secondaryWeaponType=run.weapons[run.world.player.secondaryWeaponId]?.type||'mg';
   const available=type=>type==='mg'||session.profile.weapons.includes(type);
   if(!available(settings.weaponType))settings.weaponType='cannon';
   if(!available(settings.secondaryWeaponType))settings.secondaryWeaponType='mg';
   publish('retry',{vehicle:settings.vehicle});return begin(settings);
  }
  if(type==='training'){
   if(run.phase==='battle'||run.mode==='training')return{ok:false,reason:'Учебная миссия доступна перед боем обычного забега'};
   if(screen==='hangar')run.paused=pausedBeforeHangar;
   previousTraining=run;trainingStep=1;begin({mode:'training',seed:1,arenaId:run.arenaId});
   return{ok:true};
  }
  if(type==='training-exit'){
   if(run.mode!=='training')return{ok:false,reason:'Учебная миссия не запущена'};
   publish('training-exit');if(previousTraining){session.run=previousTraining;session.simulation=createSimulation(core,ARENAS[previousTraining.arenaId]);previousTraining=null;}else begin();trainingStep=0;screen=null;notice='';pathKey='';return{ok:true};
  }
  if(type==='training-next'){
   if(run.mode!=='training'||trainingStep!==1||!run.trainingStageCleared)return{ok:false,reason:'Сначала отразите первую учебную атаку'};
   trainingStep=2;publish('training-episode',{step:trainingStep});
   return{ok:true};
  }
  if(type==='start-wave'){
   const allowed=launchStatus(run);if(!allowed.ok)return allowed;
   opening={scrap:run.scrap,spent:0,base:run.world.base.hp,kills:run.stats.kills,deaths:run.stats.deaths,
    sites:run.world.emplacements.map(({id,kind,weaponId})=>({id,kind,weaponId})),
    barricade:run.world.emplacements.some(p=>p.kind==='barricade'&&p.hp>0&&Array.isArray(p.sections)),
    fields:run.world.mines.length,free:run.freeConnections,atGate:0};
   if(run.phase==='deployment'){
    run.world.projectiles=[];run.world.effects=[];run.world.player.cooldown=0;
   }
   const plan=planWave(run);
   refreshPaths(run,plan,followingAttack(run));
   run.world.napalm=[];
   run.world.player.secondaryCooldown=0;
   for(const weapon of Object.values(run.weapons))delete weapon.charges;
   run.world.duration=plan.duration;run.world.refill=null;run.world.bossMines=[];
   run.world.queue=plan.queue.map(e=>({...e}));run.world.waveTime=0;run.world.sapperCalls=[];run.world.enemies=run.world.enemies.filter(e=>e.kind!=='target');run.waveDamage=0;run.phase='battle';run.history=[];
   run.world.barricadeSlow={enemyIds:[],seconds:0};
   publish('wave-start',{plan});return{ok:true};
  }
  if(type==='workshop'){
   const before=payload.command.type==='dismantle'?run.world.emplacements.find(p=>p.id===payload.command.pointId&&p.kind==='point'):null;
   const result=workshop.command(run,payload.command,session.simulation.geometry);if(result.ok){if(receipts.has(run))receipts.set(result.state,receipts.get(run));session.run=result.state;for(const e of result.events||[])publish(e.type,e);if(before)publish('point-dismantled',{pointId:before.id,x:before.x,y:before.y});pathKey='';}return result;
  }
  if(type==='undo'){
   const result=workshop.undo(run);if(result.ok){if(receipts.has(run))receipts.set(result.state,receipts.get(run));session.run=result.state;publish('preparation-undone');pathKey='';}return result;
  }
  if(type==='upgrade'){
   if(run.phase!=='prep'||run.paused)return{ok:false,reason:'Модернизация доступна в подготовке'};
   const result=chooseUpgrade(run,payload.id,payload.weaponId);if(result.ok){
    run.upgradeChosen=true;
    const chosen=result.events.find(e=>e.type==='upgrade-chosen');
    run.chosenUpgrade={wave:run.wave,id:chosen.id,weaponId:chosen.weaponId};
    for(const e of result.events)publish(e.type,e);
   }return result;
  }
  return{ok:false,reason:'Неизвестное действие'};
 };
 session.step=(dt,input={})=>{
  const run=session.run;if(run.paused||hidden||screen||run.result||!Number.isFinite(dt)||dt<=0)return;
  dt=Math.min(dt,.25);
  const battle=run.phase==='battle';
  if(battle&&run.world.duration)dt=Math.min(dt,Math.max(0,run.world.duration-run.world.waveTime));
  const before=run.world.waveTime||0;
  if(!battle)run.preparationTime+=dt;
  const position={x:run.world.player.x,y:run.world.player.y};
  if(battle)frameStart=run.time-before;
  let result;
  try {
   result=session.simulation.step(run,dt,input,publish);
   if(battle){
    // A terminal substep can leave part of a browser frame unused.
    const after=run.world.waveTime||0;
    dt=after-before;
    run.time=frameStart+after;
   }
  }
  finally {frameStart=null;}
  if(run.phase==='deployment')run.world.enemies=run.world.enemies.filter(e=>e.alive);
  if(!run.firstMovement&&Math.hypot(run.world.player.x-position.x,run.world.player.y-position.y)>1e-5){run.firstMovement=true;publish('first-movement');}
  const moved=Math.hypot(run.world.player.x-position.x,run.world.player.y-position.y)>1e-5;
  const player=run.world.player,spec=weaponStats(run,player);
  const contact=run.world.enemies.some(enemy=>enemy.alive&&enemy.hp>0&&Math.hypot(enemy.x-player.x,enemy.y-player.y)<spec.range+2&&session.simulation.geometry.visible(run,player,enemy));
  const travelling=battle&&moved&&!input.fire&&!contact;
  if(travelling)run.noContactTime=(run.noContactTime||0)+dt;
  if(travelling!==!!run.travelling){run.travelling=travelling;publish(travelling?'travel-start':'travel-end',{noContactTime:run.noContactTime||0});}
  if(battle&&result.outcome)completeWave(result.outcome);
 };
 session.preview=command=>{
  const copy=JSON.parse(JSON.stringify(session.run));
  if(command?.type==='upgrade'){
   const {id,weaponId}=command;
   if(weaponEffect(id)&&!weaponId)return{ok:false,reason:'weapon-unavailable'};
   const result=chooseUpgrade(copy,id,weaponId);
   if(!result.ok)return result;
   // The reserve has no position. Never borrow the tank's sector for an unmounted gun.
   const contours=id==='range'?[...sectors(session.run,false,weaponId),...sectors(copy,false,weaponId)]:[];
   return{ok:true,state:copy,events:[],contours};
  }
  const geometry=session.simulation.geometry;
  const isBarricade=command?.type==='build'&&command.kind==='barricade';
  let result=workshop.command(copy,command,geometry,{preview:true});
  const unaffordable=isBarricade&&result.reason==='insufficient-scrap';
  if(unaffordable)result=workshop.command({...copy,scrap:result.required},command,geometry,{preview:true});
  if(!result.ok)return {...result,paths:[],sectors:[]};
  const {state}=result;
  const plan=planWave(state);
  if(!isBarricade)return {...result,paths:geometry.previewPaths(state,plan),sectors:sectors(state)};
  const options={allTypes:true};
  const paths=geometry.previewPaths(state,plan,options);
  const before=geometry.previewPaths(copy,plan,options);
  const point=state.world.emplacements.at(-1);
  return {...result,paths,unaffordable,sectors:sectors(state),
   barricadeForecast:barricadeForecast(paths,before,point.id)};
 };
 function sectors(run,stationary=false,weaponId){
  const geometry=session.simulation.geometry;
  const rays=weaponId?360:48;
  const player=run.world.player,mobile=[player];
  if(player.secondaryWeaponId)mobile.push({...player,id:'secondary',weaponId:player.secondaryWeaponId});
  return[...(stationary?[]:mobile),run.world.base,...run.world.emplacements].filter(mount=>mount.hp>0&&(mount.builtin||mount.weaponId)&&(!weaponId||mount.weaponId===weaponId)).map(mount=>{
   const spec=weaponStats(run,mount),points=[];
   const excludeIds=[mount.id==='secondary'?player.id:mount.id];
   for(let i=0;i<rays;i++){const angle=i*2*Math.PI/rays;const end={x:mount.x+Math.cos(angle)*spec.range,y:mount.y+Math.sin(angle)*spec.range};const hit=geometry.raycast(run,mount,end,{excludeIds});const t=hit?hit.t:1;points.push({x:mount.x+(end.x-mount.x)*t,y:mount.y+(end.y-mount.y)*t});}
   return{id:mount.id,x:mount.x,y:mount.y,range:spec.range,points};
  });
 }
 function refreshPaths(run,attack,futureAttack){
  const key=JSON.stringify([run.id,run.seed,run.wave,run.choices,!!attack,run.world.wrecks.map(w=>[w.id,w.x,w.y,w.r,w.hp]),run.world.emplacements.map(p=>[p.id,p.x,p.y,p.r,p.hp,p.sections,p.upgrades,p.weaponId,run.weapons[p.weaponId]?.upgrades])]);
  if(key!==pathKey){
   cachedPaths=attack?session.simulation.geometry.previewPaths(run,attack):[];
   cachedFuturePaths=futureAttack?session.simulation.geometry.previewPaths(run,futureAttack):[];
   pathKey=key;
  }
 }
 session.view=()=>{
  const run=session.run,attack=run.trainingComplete?null:planWave(run),futureAttack=followingAttack(run); // Same seed throughout preparation.
  // During battle expose the launch plans. Live hull changes refresh them in preparation.
  if(['prep','deployment'].includes(run.phase))refreshPaths(run,attack,futureAttack);
  const player=run.world.player;
  const aim=player.alive&&!screen&&!run.paused&&['deployment','battle'].includes(run.phase)
   ?aimPreview(run,player,session.simulation.geometry):null;
  const secondaryAim=aim&&player.secondaryWeaponId?aimPreview(run,player,session.simulation.geometry,true):null;
  const chosenUpgrade=run.chosenUpgrade?.wave===run.wave?run.chosenUpgrade:null;
  const {raycast,positionFree}=session.simulation.geometry;
  return{run,aim,secondaryAim,chosenUpgrade,trialGeometry:{raycast,positionFree},launch:launchStatus(run),receipt:run.phase==='prep'?receipts.get(run):null,
   quote:action=>workshop.command(run,action,session.simulation.geometry,{preview:true}),arena:ARENAS[run.arenaId],arenas:Object.values(ARENAS),profile:session.profile,profileStatus:store.status,attack,futureAttack,futurePaths:cachedFuturePaths,paths:cachedPaths,sectors:run.phase==='prep'?sectors(run,true):[],scoutChoices:[],upgradeOffers:getUpgradeOffers(run),result:run.result,notice,screen,sessionId,
   tutorial:run.mode==='training'?{step:trainingStep,title:run.trainingComplete?'Тренировка завершена':trainingStep===1?'Эпизод 1: движение и защита штаба':'Эпизод 2: выберите место корпуса',text:run.trainingComplete?'Три учебные волны отбиты. Награды и потери останутся в тренировке.':trainingStep===1?(run.trainingStageCleared?'Первая атака отбита. Переходите к выбору места для трофея.':'Выезжайте из ниши и защитите штаб от настоящей колонны. Противники двигаются и стреляют.'):(run.wave===2?'С востока идут лёгкий, средний и тяж с огнемётом. Замыкает колонну ещё один лёгкий танк. Подбейте тяжа за воротами, чтобы сохранить корпус.':'По желанию установите трофей на тяжёлый корпус, штаб или танк. Можно начать бой и без обмена.'),canStart:['deployment','prep'].includes(run.phase)&&!run.trainingComplete&&!(trainingStep===1&&run.trainingStageCleared),canContinue:trainingStep===1&&!!run.trainingStageCleared,complete:!!run.trainingComplete}:run.phase==='deployment'?{step:0,title:'Первый выезд',text:'WASD — движение. Мышь — прицел. ЛКМ или пробел — огонь. Спокойно попробуйте управление и начните волну.',canContinue:false}:null};
 };
 session.drainEvents=()=>{const events=pending;pending=[];return events;};
 session.exportJournal=()=>journal.export({run:session.run,profile:session.profile,screen});
 session.markObservation=(kind,detail)=>journal.markObservation(kind,{runId:session.run.id,mode:session.run.mode,...detail});
 session.setHidden=value=>{hidden=!!value;publish(hidden?'hidden':'visible');};
 session.setNotice=value=>{notice=value;};
 if(initialRun){
  if(initialRun.mode!=='diagnostic'||!Number.isSafeInteger(initialRun.id)||initialRun.id<1||!Object.hasOwn(ARENAS,initialRun.arenaId)){
   throw new Error('Для запуска сцены требуется подготовленное диагностическое состояние');
  }
  const run=structuredClone(initialRun);
  serial=run.id;
  openRun(run,run.weapons[run.world.player.weaponId].type,sceneId);
 }else begin({seed,arenaId});
 return session;
}
module.exports={createSession};
