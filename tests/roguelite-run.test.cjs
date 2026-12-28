'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCampaign,runDiagnostic}=require('../tools/roguelite-scenes.cjs');
for(const arenaId of ['fork','courtyard']) test(`ordinary starter cannon can win all fifteen waves with WASD on ${arenaId}`,()=>{
  // Use the same discrete movement commands as the browser controls.
  const result=runCampaign({arenaId,keyboard:true,maxBattleTime:1200});
  assert.equal(result.outcome,'won',JSON.stringify(result));assert.equal(result.wave,15);
  assert.equal(result.forcedChanges,0);assert.equal(result.startingWeapon,'cannon');assert.ok(result.baseHp>0);
  assert.equal(result.clearedWaves.length,15);
});
for(const weaponType of ['cannon','flame','tesla']) test(`diagnostic boss fight measures real ${weaponType} damage and a reachable win`,()=>{
  const result=runDiagnostic('boss',{weaponType});
  assert.equal(result.mode,'diagnostic');assert.equal(result.outcome,'won',JSON.stringify(result));
  assert.ok(result.weaponHits>0);assert.equal(result.forcedEnemyDeaths,0);
});

test('wheeled flame starter can save both courtyards through the boss with the original weapon', () => {
  const {fullyOpenProfile} = require('./roguelite-fixtures.cjs');
  const result = runCampaign({arenaId:'courtyard',vehicle:'wheels',weaponType:'flame',
    keyboard:true,profile:fullyOpenProfile()});
  assert.equal(result.outcome,'won',JSON.stringify(result.remaining));
  assert.equal(result.clearedWaves.length,15);
  assert.ok(result.baseHp>0 && result.waves.every(w=>w.weapon==='flame'));
  assert.ok(require('../tools/roguelite-campaigns.cjs').passed(result));
  const {finale,waves}=result;
  assert.equal(finale.weaponId,result.observed.weaponId);
  assert.equal(finale.weaponType,'flame');
  assert.ok(finale.spawnedAt>=waves[14].startedAt+1.999);
  assert.ok(Math.abs(finale.seconds-(result.battleTime-finale.spawnedAt))<.001);
  assert.ok(finale.charges>0 && finale.warnings>=finale.charges);
  assert.equal(waves.reduce((n,w)=>n+w.deaths,0),result.deaths);
  assert.ok(finale.deaths<=waves[14].deaths);
  assert.ok(finale.escortSpawned>0);
});

test('the bot interrupts a boss pause only for a reachable lethal escort',()=>{
  const {createPolicy}=require('../tools/roguelite-scenes.cjs');
  const {diagnosticSession,enemyFixture}=require('./roguelite-fixtures.cjs');
  const {weaponStats}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const session=diagnosticSession({weaponType:'tesla'}),{run}=session,{player}=run.world;
  const boss=enemyFixture({id:'boss',type:'boss',weaponType:'cannon',bossPhase:'pause',x:15,y:4});
  const escort=enemyFixture({id:'escort',type:'light',weaponType:'cannon',x:17,y:7});
  Object.assign(player,{x:15,y:7,angle:0,hp:1});
  run.world.enemies=[boss,escort];
  const input=()=>createPolicy(session).input();
  assert.deepEqual(input(),{x:0,y:0,aimX:escort.x,aimY:escort.y,fire:true});

  player.hp=8;
  run.upgrades.push('plating');
  player.angle=-Math.PI/2;
  assert.deepEqual(input(),{x:0,y:0,aimX:boss.x,aimY:boss.y,fire:true});
  run.upgrades.pop();

  player.hp=weaponStats(run,escort).damage+1;
  player.angle=-Math.PI/2;
  assert.deepEqual(input(),{x:0,y:0,aimX:boss.x,aimY:boss.y,fire:true});

  player.hp=1;
  // A long-range player weapon can reach a light tank that cannot yet shoot back.
  const gun=run.weapons[player.weaponId];
  gun.type='cannon';
  escort.x=21;
  assert.deepEqual(input(),{x:0,y:0,aimX:boss.x,aimY:boss.y,fire:true});

  player.angle=0;
  gun.type='tesla';
  Object.assign(escort,{type:'heavy',weaponType:'tesla',x:21.5});
  // The carrier can hit the tank, but our shorter pulse cannot reach the carrier.
  assert.equal(input().aimX,boss.x);
  escort.x=18.5; // Exactly on the friendly cone's boundary.
  assert.deepEqual(input(),{x:0,y:0,aimX:escort.x,aimY:escort.y,fire:true});
});

test('boss clock starts on actual spawn, separating charges, shots and deaths from earlier waves',()=>{
  const {finaleMetrics}=require('../tools/roguelite-scenes.cjs');
  const run={time:120,world:{player:{weaponId:'trophy'}},weapons:{trophy:{type:'tesla'}}};
  const events=[
    {type:'player-death',battleTime:99},
    {type:'enemy-spawned',enemyType:'boss',enemyId:'b',battleTime:104.5,wave:15},
    {type:'boss-warning',enemyId:'b'},{type:'boss-warning',enemyId:'b'},{type:'boss-charge',enemyId:'b'},
    {type:'enemy-spawned',enemyType:'medium',enemyId:'m',wave:15},
    {type:'enemy-spawned',enemyType:'sapper',enemyId:'s',wave:15},
    {type:'enemy-killed',enemyType:'sapper',enemyId:'s',wave:15},
    {type:'boss-plate-broken',enemyId:'b',plate:'right',wave:15},
    {type:'shot',mountId:'b'},{type:'shot',mountId:'m'},
    {type:'weapon-hit',mountId:'b',weaponType:'charge',targetKind:'player'},
    {type:'weapon-hit',mountId:'b',weaponType:'cannon',targetKind:'player'},
    {type:'player-death',battleTime:116}
  ];
  assert.equal(finaleMetrics(run,[]),null);
  const metrics=finaleMetrics(run,events);
  assert.equal(metrics.seconds,15.5);
  assert.equal(metrics.warnings,2);
  assert.equal(metrics.charges,1);
  assert.equal(metrics.turretShots,1);
  assert.equal(metrics.tankContacts,1);
  assert.equal(metrics.deaths,1);
  assert.equal(metrics.escortSpawned,1);
  assert.equal(metrics.escortKilled,0);
  assert.deepEqual(metrics.brokenPlates,['right']);
  assert.equal(metrics.weaponId,'trophy');
});

test('a legal trophy switch in preparation fifteen cannot pass as a fixed-gun run',()=>{
  const {passed,passedWithSwap}=require('../tools/roguelite-campaigns.cjs');
  const {fullyOpenProfile}=require('./roguelite-fixtures.cjs');
  const result=runCampaign({keyboard:true,profile:fullyOpenProfile(),swapForFinale:true});
  assert.ok(result.waves.slice(0,14).every(w=>w.weaponId===result.observed.weaponId));
  assert.notEqual(result.finale.weaponId,result.observed.weaponId);
  assert.ok(result.actions.some(a=>a.wave===15&&a.command?.target?.kind==='tank'&&a.command.weaponId===result.finale.weaponId));
  assert.ok(!passed(result));
  assert.ok(passedWithSwap(result));
  assert.ok(!passedWithSwap({...result,actions:[]}));
  assert.ok(!passedWithSwap({...result,bossDamage:0}));
});

test('campaign verification rejects a different weapon, missing boss hit or unchecked wave',()=>{
  const {passed,summarize}=require('../tools/roguelite-campaigns.cjs');
  const clearedWaves=Array.from({length:15},(_,i)=>i+1);
  const observed={vehicle:'wheels',arenaId:'courtyard',seed:1000,weaponType:'tesla',weaponId:'1:starter',branches:{5:'mini',10:'timer'}};
  const proof={observed,startingVehicle:'wheels',arenaId:'courtyard',seed:1000,branches:{5:'mini',10:'timer'},mode:'run',outcome:'won',baseHp:3,bossDefeated:true,bossDamage:32,keyboard:true,
    forcedChanges:0,startingWeapon:'tesla',deaths:0,clearedWaves,
    finale:{weaponType:'tesla',weaponId:'1:starter',seconds:31.2},
    waves:clearedWaves.map(wave=>({wave,weapon:'tesla',weaponId:'1:starter',samples:10,empty:wave<=2?4:0,multiple:2}))};
  assert.ok(passed(proof));
  assert.deepEqual(summarize([proof]),{campaigns:1,victories:1,deathless:1,emptyFirstTwoPercent:40,emptyPercent:5.3,multiplePercent:20});
  for(const delta of [{vehicle:'tracks'},{seed:1},{arenaId:'fork'},{weaponId:'other'},{weaponType:'cannon'},{branches:{5:'timer',10:'timer'}}]) {
    assert.equal(passed({...proof,observed:{...observed,...delta}}),false);
  }
  for(const delta of [{bossDamage:0},{bossDefeated:false},{baseHp:0},{outcome:'lost'},{keyboard:false},
    {finale:null},{finale:{...proof.finale,weaponId:'trophy'}},{finale:{...proof.finale,seconds:0}},
    {clearedWaves:clearedWaves.slice(0,14)},{waves:proof.waves.map(w=>w.wave===15?{...w,weaponId:'trophy'}:w)}]) {
    assert.equal(passed({...proof,...delta}),false);
  }
});

test('a locked build stays in the campaign report as a failed start without timing samples',()=>{
  const {summarize}=require('../tools/roguelite-campaigns.cjs');
  const rejected=runCampaign({keyboard:true,vehicle:'wheels'});
  assert.equal(rejected.outcome,'rejected');
  assert.deepEqual(summarize([rejected]),{campaigns:1,victories:0,deathless:0,
    emptyFirstTwoPercent:null,emptyPercent:null,multiplePercent:null});
});

test('loadout totals keep defeats and distinguish a new trophy ID of the same type',()=>{
  const {summarizeLoadouts}=require('../tools/roguelite-campaigns.cjs');
  const trial={startingVehicle:'wheels',startingWeapon:'flame',observed:{weaponId:'a'},
    outcome:'won',deaths:1,waves:[{wave:1,deaths:0},{wave:2,deaths:1},{wave:3,deaths:0}],
    finale:{weaponType:'flame',weaponId:'a',deaths:0,seconds:20,charges:4,turretShots:3}};
  const rows=summarizeLoadouts([trial,{...trial,outcome:'lost',deaths:2,
    finale:{...trial.finale,weaponId:'b',seconds:33,charges:5,deaths:1}}]);
  const flame=rows.find(r=>r.vehicle==='wheels'&&r.weaponType==='flame');
  assert.equal(flame.swapped,1);
  assert.equal(flame.won,1);
  assert.equal(flame.lost,1);
  assert.equal(flame.deaths,3);
  assert.equal(flame.finaleDeaths,1);
  assert.equal(flame.seconds.median,26.5);
  assert.equal(flame.charges.median,4.5);
});

test('the diagnostic intercept uses an accessible post when the road passes a building',()=>{
  const {interceptionPost}=require('../tools/roguelite-scenes.cjs');
  const {diagnosticSession}=require('./roguelite-fixtures.cjs');
  for(const weaponType of ['flame','cannon']){
    const s=diagnosticSession({arenaId:'courtyard',weaponType}),g=s.simulation.geometry;
    const {player,base}=s.run.world,gate=g.spawn('east');
    Object.assign(player,{x:gate.x-5,y:gate.y-2.5});
    assert.ok(!g.positionFree(s.run,player,base.x+5,gate.y));
    const post=interceptionPost(s,gate,false);
    if(weaponType==='cannon')assert.equal(post,null,'stay on the clear firing line');
    else{
      assert.ok(g.arena.intercepts.includes(post));
      assert.ok(g.positionFree(s.run,player,post.x,post.y));
      assert.ok(g.path(s.run,player,post));
    }
  }
});
