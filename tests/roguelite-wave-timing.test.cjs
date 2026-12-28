'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {diagnosticSession}=require('./roguelite-fixtures.cjs');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const plan=(wave,seed=1)=>planWave({id:2,wave,seed});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
function scene(wave,seed=1,arenaId='fork'){
  const s=diagnosticSession({arenaId}), r=s.run,w=r.world;
  Object.assign(r,{seed,wave,phase:'prep',upgradeChosen:true});
  const view={attack:planWave(r)};
  assert.ok(s.action('start-wave').ok);
  function until(time,after=()=>{}){
    while(w.waveTime<time-1e-8 && r.phase==='battle'){
      s.step(Math.min(.1,time-w.waveTime));after(w);
    }
  }
  return {s,w,r,view,until,entries:()=>s.exportJournal().events.filter(e=>e.type==='enemy-spawned')};
}
const timetable=[
  [1,'wL0.5 wM1.5 wL4.5 wL5.5'],
  [2,'eL0.5 eM1.6 eF2.7 eL3.8'],
  [3,'eL0.5 eM1.8 eL3.1 wL4.5 wM5.8'],
  [4,'nL0.5 nM1.7 nT2.9 eL4 eM5.2 eL6.4'],
  [5,'nL0.5 nM1.8 nH3.1 wL5.5 wL6.8 wL8.1'],
  [6,'nL0.5 nM1.7 nH2.9 wL3.5 wM4.7 nL7.5 nL8.7'],
  [7,'nL0.5 nM1.6 nH2.7 wL3 wM4.1 wM5.2 eL5.5 eM6.6'],
  [9,'eL0.5 eM1.7 eT2.9 wL4.5 wM5.7 wL6.9 eL9 eL10.2'],
  [10,'eL0.5 eM1.7 eH2.9 wL4.5 wM5.7 wL6.9 nL8.5 nM9.7'],
  [11,'eL0.5 eM1.6 eH2.7 nL3.5 nM4.6 nH5.7 wL6.5 wM7.6 eL9.5 eM10.6'],
  [13,'wL0.5 wM1.6 wH2.7 eL4.5 eM5.6 eH6.7 nL8.5 nM9.6 nL10.7'],
  [14,'wL0.5 wL1.6 wH2.7 eL5.5 eL6.6 eH7.7 nL10.5 nL11.6 nH12.7 wM16 eM18 nM20'],
  [15,'eL0.5 wL1.5 eM1.6 wM2.7 eL3.6 eM4.5 eB5.5']
];
for(const [wave,expected] of timetable)test('authored schedule '+wave,()=>{
  const units=plan(wave).queue.filter(q=>!q.escort);
  assert.equal(units.map(q=>q.lane[0]+(q.carrier?q.weaponType:q.type)[0].toUpperCase()+q.at).join(' '),expected);
  for(const arena of ['fork','courtyard']){
    const {w,until,entries}=scene(wave,1,arena);
    until(units.at(-1).at+.15,world=>{
      world.base.hp=world.base.maxHp;
      world.enemies=world.enemies.filter(e=>world.waveTime-e.enteredAt<3);
    });
    const spawns=entries();
    assert.equal(spawns.length,units.length,arena);
    for(const [i,q] of units.entries()){
      assert.equal(spawns[i].enemyId,q.id);
      close(spawns[i].waveTime,q.at);
      assert.equal(spawns[i].lane,q.lane);
      if(q.miniHp)assert.equal(spawns[i].miniHp,q.miniHp);
    }
    assert.ok(w.enemies.every(e=>e.hp>0));
  }
});

test('blocked east preserves actual intervals, west remains independent, only the close guard covers the boss',()=>{
  const {w,s,until,entries}=scene(15),g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.x>28 && w.waveTime<4.99) && free(r,a,...rest);
  until(11);
  const gates=entries();
  assert.deepEqual(gates.map(e=>e.lane),['west','west','east','east','east','east','east']);
  for(const [i,t] of [1.5,2.7,5,6.1,8.1,9,10].entries())close(gates[i].waveTime,t);
  assert.deepEqual(gates.filter(e=>e.columnId===gates[6].enemyId).map(e=>e.enemyType),['light','medium','boss']);
  close(w.queue[0].at,15);
});
test('boss must wait for west too, even with its own gate free',()=>{
  const {w,s,until,entries}=scene(15),g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.x<2 && w.waveTime<6.99) && free(r,a,...rest);
  until(8);assert.ok(!entries().some(e=>e.enemyType==='boss'));
  until(10);assert.equal(entries()[6].enemyType,'boss');
  assert.ok(entries()[6].waveTime>entries()[5].waveTime);
});
test('first timed wave sends the entire refill from one other gate and alternates roles',()=>{
  const {w,s,until,entries}=scene(5,2);
  const clear=()=>{w.enemies=[];};
  until(8.4,clear);
  assert.equal(w.refill,null);
  until(8.5,clear);
  assert.deepEqual(w.refill.lanes,['east']);
  close(w.refill.readyAt,10.5);
  until(10.4,clear);assert.equal(entries().length,6);
  until(18.6,clear);
  assert.equal(entries().length,12);
  for(const [i,e] of entries().slice(6,12).entries()){
    close(e.waveTime,[10.5,12.1,13.7,15.3,16.9,18.5][i]);
    assert.equal(e.lane,'east');
    assert.equal(e.duty,i%2?'advance':'flank');
  }
  assert.deepEqual(w.refill.lanes,['north']);
  assert.equal(s.exportJournal().events.filter(e=>e.type==='reserve-ready').length,2);
});
test('three attackers delay the next group indefinitely, two trigger a single warning, six is the live cap',()=>{
  const {w,s,until,entries}=scene(8);
  w.base.builtin=false;
  const hold=()=>{w.base.hp=w.base.maxHp;};
  until(7.6,hold);
  assert.equal(w.enemies.length,6);
  w.enemies.splice(0,3);
  until(16,hold);
  assert.equal(w.enemies.length,3);
  assert.equal(w.refill,null);
  assert.equal(entries().length,6);
  w.enemies.shift();
  until(16.1,hold);
  close(w.refill.readyAt,18+1/60);
  const g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.y<2 && w.waveTime<18.99) && free(r,a,...rest);
  until(19.3,hold);assert.equal(entries().length,7);
  close(entries()[6].waveTime,19);
  assert.equal(s.exportJournal().events.filter(e=>e.type==='reserve-ready').length,1);
  until(25,hold);
  assert.equal(w.enemies.length,6);
  assert.equal(entries().length,10);
  close(entries()[7].waveTime,20.4);
  w.enemies.shift();
  until(25.1,hold);
  assert.equal(entries().length,11);
  assert.equal(w.enemies.length,6);
});
test('the third heavy delays every medium on wave fourteen, even across gates',()=>{
  const {w,s,until,entries}=scene(14);
  const g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.type==='heavy' && a.y<2 && w.waveTime<16.99) && free(r,a,...rest);
  until(23.1,()=>{
    w.base.hp=w.base.maxHp;
    w.enemies=w.enemies.filter(e=>w.waveTime-e.enteredAt<3||e.type==='heavy');
  });
  const tail=entries().slice(8);
  assert.deepEqual(tail.map(e=>e.enemyType),['heavy','medium','medium','medium']);
  for(const [i,e] of tail.entries())close(e.waveTime,17+i*2);
});
test('living vanguard caps support, only successful entries advance the two alternating cycles',()=>{
  for(const seed of [1,42]){
    const {w,until,entries,view}=scene(15,seed);
    until(12);assert.equal(entries().length,7);assert.equal(w.queue.length,1);
    const clear=()=>{w.enemies=w.enemies.filter(e=>e.type==='boss');w.base.hp=w.base.maxHp;};
    clear();until(39,clear);
    const helpers=entries().slice(7);
    assert.deepEqual(helpers.map(e=>e.enemyType),['light','light','medium','light','light','medium']);
    const cycle=view.attack.groups.find(g=>g.whileBossAlive);
    for(const [i,h] of helpers.entries()){
      assert.equal(h.lane,i%2?cycle.otherLane:cycle.lane);
      close(h.waveTime,12+1/60+i*5);
    }
  }
});

test('the overall composition counter crosses batch boundaries on every mixed timer',()=>{
  for(const [wave,seed,cycle,period] of [[8,1,10,1.4],[10,9,9,1.2],[12,1,7,1.1]]){
    const {w,until,entries}=scene(wave,seed);
    until(2.5+10*period,()=>{w.enemies=[];});
    const actual=entries();
    assert.equal(actual.length,12);
    for(const [i,e] of actual.entries()){
      close(e.waveTime,.5+period*i+(i>=6?2-period:0));
      assert.equal(e.enemyType,(i+1)%cycle===0?'medium':'light');
      assert.equal(e.duty,i%2||(i+1)%cycle===0?'advance':'flank');
    }
  }
});

const {stepBoss}=require('../experiments/tank-roguelite/src/domain/battle/boss.js');
const {makeRun,makeGeometry,enemy}=require('./roguelite-battle-utils.cjs');
function bossScene(hp){
  const run=makeRun(),w=run.world,g=makeGeometry(),events=[];
  const boss=enemy({id:'B',x:23,y:12,hp,maxHp:1800,type:'boss',r:.7,angle:0,bodyAngle:0,cooldown:0,bossPhase:'move'});
  w.enemies=[boss];
  function step(n=1){
    for(let i=0;i<n;i++){
      w.time+=1/60;
      boss.cooldown=Math.max(0,boss.cooldown-1/60);
      stepBoss(run,boss,1/60,g,(type,e)=>events.push({type,...e,at:w.time}));
    }
  }
  return {boss,w,step,events};
}
test('a friendly hull in the approach cannot be the target of an opening charge',()=>{
  const {w,boss,events,step}=bossScene(1500);
  boss.cooldown=3;
  w.enemies.push(enemy({id:'G',x:26,y:12}));
  step();
  assert.ok(!events.some(e=>e.type==='boss-warning'));
});
test('second stage locks on the blocking player before a separate ram, third takes the shortest open run',()=>{
  const {w,boss,events,step}=bossScene(1200);
  Object.assign(w.player,{x:26,y:12,hp:60});
  boss.angle=.28;
  step();
  assert.ok(!events.some(e=>e.type==='boss-warning'));
  step(15);
  assert.equal(events.find(e=>e.type==='boss-aim')?.targetId,'player');
  w.player.y=15;
  step(65);
  const shot=events.find(e=>e.type==='shot'),ram=events.find(e=>e.type==='boss-warning');
  assert.ok(shot && ram.at>shot.at+.4);close(ram.seconds,1.4);
  boss.hp=600;
  step(5);assert.equal(boss.bossPhase,'warning');
  assert.equal(events.filter(e=>e.type==='boss-warning').length,1);
  const last=bossScene(600);
  last.boss.cooldown=2;
  last.step();close(last.events.find(e=>e.type==='boss-warning').seconds,1.25);
});

test('the first light can flank once its partner takes point, the second gate stays committed',()=>{
  const {w,until,entries}=scene(5,20);
  until(3);
  const [first,second]=w.enemies;
  assert.equal(first.onPoint,false);
  assert.equal(second.onPoint,true);
  assert.notEqual(first.wing,second.wing);
  assert.deepEqual(entries().map(e=>e.duty),['flank','advance']);
  second.alive=false;
  until(3.1);assert.equal(first.onPoint,true);
  const secondWave=scene(3);
  secondWave.until(5.2);
  const west=secondWave.w.enemies.find(e=>e.entryLane==='west');
  assert.ok(west.onPoint && !west.pressure);
});
test('a late arrival in the marked strip blocks the charge without granting a free stun',()=>{
  const {boss,w,step,events}=bossScene(1500);
  boss.cooldown=3;
  step();assert.equal(boss.bossPhase,'warning');
  w.enemies.push(enemy({id:'friend',x:26,y:12}));
  step(100);
  assert.equal(boss.bossPhase,'move');
  assert.ok(events.every(e=>!['boss-charge','boss-pause'].includes(e.type)));
});
test('a mine can interrupt the real boss after its six guards are intercepted',()=>{
  const {w,s,until,entries}=scene(15);
  w.mines.push({id:'last',kind:'mine',x:23,y:10.7,r:.85,charges:3,damage:70});
  until(16,world=>{world.enemies=world.enemies.filter(e=>e.type==='boss');});
  const boss=entries().find(e=>e.enemyType==='boss');
  const events=s.exportJournal().events;
  assert.ok(events.some(e=>e.type==='mine-triggered'&&e.enemyId===boss.enemyId));
  assert.equal(events.filter(e=>e.type==='boss-pause'&&e.reason==='mine').length,1);
});

test('the intact screen clears a charge lane before the unopposed attack ends',()=>{
  for(const arena of ['fork','courtyard']){
    const {s,w,r,until}=scene(15,1,arena);
    until(20);
    const events=s.exportJournal().events;
    const warning=events.find(e=>e.type==='boss-warning');
    assert.ok(warning,arena);
    assert.ok(events.some(e=>e.type==='boss-charge' && e.battleTime>=warning.battleTime+1.55-1e-8),arena);
    assert.equal(r.result?.outcome,'lost');
    assert.equal(w.base.hp,0);
  }
});

for(const wave of [5,8]){
 test('timed wave '+wave+' keeps each pair on task while earlier attackers are alive',()=>{
  const {w,s,entries}=scene(wave,wave===5?20:2);
  const gate=w.queue[0].lane,point=s.simulation.geometry.spawn(gate);
  point.x+=gate==='north'?2:gate==='west'?4:-4;
  point.y+=gate==='north'?4:2;
  const at=w.queue[5].at+.25;
  const orders=['flank','advance','flank','advance','flank','advance'];
  Object.assign(w.player,point);
  let chased=false;
  while (w.waveTime<at-1e-8 && s.run.phase==='battle'){
    s.step(.05);
    for(const light of w.enemies.filter(e=>e.type==='light' && e.entryLane===gate)){
      if(light.duty==='advance')assert.ok(!light.pressure && light.intent!=='press',light.id);
      if(light.duty==='flank' && light.pressure)chased=true;
    }
  }
  assert.ok(chased,'the player can still draw the flanker away');
  assert.deepEqual(entries().filter(e=>e.enemyType==='light' && e.lane===gate).map(e=>e.duty),orders);
 });
}

test('a dodged shell cannot be fired into a friend beyond the locked position',()=>{
  for (const dodge of [true,false]){
    const s=diagnosticSession({arenaId:'fork'}),run=s.run,w=run.world,g=s.simulation.geometry,events=[];
    const boss=enemy({id:'B',x:22,y:11,hp:1200,maxHp:1800,type:'boss',r:.7,
      angle:Math.PI,bodyAngle:Math.PI,cooldown:0,bossPhase:'move'});
    Object.assign(w.player,{x:19,y:11});
    w.enemies=[boss,enemy({id:'G',x:17.5,y:11})];
    const step=()=>{w.time+=1/60;stepBoss(run,boss,1/60,g,type=>events.push(type));};
    step();assert.ok(events.includes('boss-aim'));
    if(dodge)w.player.y=14;
    for(let i=0;i<40;i++)step();
    assert.equal(events.includes('shot'),!dodge);
    assert.equal(w.projectiles.length,dodge?0:1);
  }
});

test('a reloading boss marks a fixed player position once and caps its diversion at eight cells',()=>{
  const {w,boss,events,step}=bossScene(1200);
  Object.assign(w.player,{x:14.6,y:12,hp:60});
  boss.cooldown=.15;
  step();
  const warning=events.find(e=>e.type==='boss-warning');
  assert.equal(warning.intent,'decoy');
  close(warning.endX,15);
  w.player.y=16;
  step(25);
  close(boss.chargeEnd.y,12);
  assert.equal(events.filter(e=>e.type==='boss-warning').length,1);
  assert.equal(boss.firedBeforeRam,true);
});

test('warning text distinguishes an obstructed lane from a physical stop',()=>{
  const {signalText}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const {w,boss}=bossScene(1200);
  const text=()=>signalText({run:{phase:'battle',wave:15,world:w}}).join(' ');
  boss.gunLock={behind:'enemy',intercept:false};
  assert.match(text(),/перекрыт/i);
  boss.gunLock=null;boss.bossPhase='warning';boss.threat={kind:'enemy'};
  assert.match(text(),/отмен/i);
  boss.bossPhase='charge';assert.match(text(),/после остановки/i);
});

test('a late guard behind the player vetoes the warning even if the player could survive contact',()=>{
  const {signalText}=require('../experiments/tank-roguelite/src/ui/signals.js');
  for(const arenaId of ['fork','courtyard'])for(const hp of [10,60]){
    const s=diagnosticSession({arenaId}),r=s.run,w=r.world,g=s.simulation.geometry,events=[];
    const b=enemy({id:'B',x:15,y:3.8,hp:1800,maxHp:1800,type:'boss',r:.7,
      angle:Math.PI/2,bodyAngle:Math.PI/2,cooldown:3,bossPhase:'move',firedBeforeRam:true});
    Object.assign(w.player,{x:15,y:6.5,hp});
    w.enemies=[b];r.phase='battle';r.wave=15;
    const step=()=>{w.time+=1/60;stepBoss(r,b,1/60,g,type=>events.push(type));};
    step();assert.equal(b.bossPhase,'warning');
    assert.equal(b.threat.lethalTank,hp===10);
    w.enemies.push(enemy({id:'G',x:15,y:8.3}));
    step();
    assert.equal(b.threat.blockedByAlly,true);
    assert.equal(b.threat.tankDamage,55,'a moving guard may still clear the lane before launch');
    assert.match(signalText({run:r})[0],/отмен/i);
    assert.doesNotMatch(signalText({run:r})[0],/погибнет|перехват/i);
    w.enemies[1].x=18;
    step();
    assert.equal(b.threat.blockedByAlly,false);
    assert.match(signalText({run:r})[0],/погибнет|перехват/i);
    w.enemies[1].x=15;
    for(let i=0;i<96;i++)step();
    assert.equal(w.player.hp,hp);
    assert.ok(!events.includes('boss-charge'));
  }
});

test('the single reserve gate stays marked until its first vehicle actually enters',()=>{
  const {w,s,until,entries}=scene(8);
  const g=s.simulation.geometry, free=g.positionFree;
  const clear=()=>{w.enemies=[];};
  until(18.4,clear);
  assert.deepEqual(w.refill.lanes,['east']);
  close(w.refill.arrivals.east,18.5);
  g.positionFree=(r,a,...rest)=>!(a.x>28 && w.waveTime<20.99) && free(r,a,...rest);
  until(20.9,clear);
  assert.deepEqual(w.refill.lanes,['east']);
  close(w.refill.arrivals.east,18.5);
  assert.equal(entries().length,12);
  until(21.1,clear);
  assert.equal(w.refill,null);
  assert.equal(entries()[12].lane,'east');
  close(entries()[12].waveTime,21);
});
