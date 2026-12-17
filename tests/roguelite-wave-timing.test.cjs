'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {diagnosticSession}=require('./roguelite-fixtures.cjs');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {renderObjectMenu}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const plan=(wave,choice,seed=1)=>planWave({id:2,wave,choices:{[wave]:choice},seed});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
function scene(wave,choice,arenaId='fork',seed=1){
  const s=diagnosticSession({arenaId}), r=s.run,w=r.world;
  Object.assign(r,{seed,wave,phase:'prep',upgradeChosen:true,choices:{[wave]:choice}});
  const view=s.view();view.run={...r};
  assert.ok(s.action('start-wave').ok);
  function until(time,after=()=>{}){
    while(w.waveTime<time-1e-8 && r.phase==='battle'){
      s.step(Math.min(.1,time-w.waveTime));after(w);
    }
  }
  return {s,w,r,view,until,entries:()=>s.exportJournal().events.filter(e=>e.type==='enemy-spawned')};
}
const timetable=[
  [1,null,'nL0.5 nM1.5 nL4.5 nL5.5'],
  [2,null,'eL0.5 eM1.3 eF1.9 wL3.8'],
  [3,null,'wL0.5 wM1.6 nM3.7 nL4.8 wM6'],
  [4,'tesla','eL0.5 eT1.3 nM4.5 nH5.1'],
  [4,'scrap','eL0.5 eL1.5 eL3.2 eL4.2 nM4.5 nH5.1 eL6'],
  [5,null,'eL0.5 eM1.5 eM4.5 eL5.6'],
  [6,'carrier','eM0.5 wL1.4 eM5.8 eF6.4 nL6.6 nM7.6'],
  [6,'raid','eM0.5 wL1.4 eL5.8 nL6.6 eL6.8 nM7.6 eL8.2 eL9.2'],
  [7,null,'wM0.5 wH1.1 eL2.1 eM3.1 wL4.1 wM5.1 nL5.2 nM6.2'],
  [8,null,'eL0.5 wL1.5 eM1.6 wM2.7 eL3.6 eM4.5 eB5.5']
];
for(const [wave,choice,expected] of timetable)test('authored schedule '+wave+' '+(choice||''),()=>{
  const units=plan(wave,choice).queue.filter(q=>!q.escort);
  assert.equal(units.map(q=>q.lane[0]+(q.carrier?q.weaponType:q.type)[0].toUpperCase()+Number(q.at.toFixed(2))).join(' '),expected);
  for(const arena of ['fork','courtyard']){
    const {w,until,entries}=scene(wave,choice,arena);
    until(units.at(-1).at+.15,world=>{
      if(wave===5 && world.waveTime>=1.55 && world.waveTime<2)world.enemies=[];
    });
    const spawns=entries();
    assert.equal(spawns.length,units.length,arena);
    for(const [i,q] of units.entries()){
      assert.equal(spawns[i].enemyId,q.id);
      close(spawns[i].waveTime,q.at);
      assert.equal(spawns[i].lane,q.lane);
    }
    assert.ok(w.enemies.every(e=>e.hp>0));
  }
});

test('blocked east preserves actual intervals, west remains independent, only the close guard covers the boss',()=>{
  const {w,s,until,entries}=scene(8),g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.x>28 && w.waveTime<4.99) && free(r,a,...rest);
  until(11);
  const gates=entries();
  assert.deepEqual(gates.map(e=>e.lane),['west','west','east','east','east','east','east']);
  for(const [i,t] of [1.5,2.7,5,6.1,8.1,9,10].entries())close(gates[i].waveTime,t);
  assert.deepEqual(gates.filter(e=>e.columnId===gates[6].enemyId).map(e=>e.enemyType),['light','medium','boss']);
  close(w.queue[0].at,15);
});
test('boss must wait for west too, even with its own gate free',()=>{
  const {w,s,until,entries}=scene(8),g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.x<2 && w.waveTime<6.99) && free(r,a,...rest);
  until(8);assert.ok(!entries().some(e=>e.enemyType==='boss'));
  until(10);assert.equal(entries()[6].enemyType,'boss');
  assert.ok(entries()[6].waveTime>entries()[5].waveTime);
});
test('last shot keeps the break pending and its countdown appears before the next pair',()=>{
  const {s,w,until,entries,view}=scene(5);
  until(2);w.enemies=[];
  w.projectiles.push({x:10,y:15,dx:1,dy:0,speed:1,remaining:1,source:{side:'enemy'},excludeIds:[]});
  until(3);assert.equal(w.projectiles.length,0);
  until(5.45);assert.equal(entries().length,2);
  assert.ok(s.exportJournal().events.some(e=>e.type==='reserve-ready'&&e.waveTime<5));
  until(6.7);close(entries()[2].waveTime,5.5);close(entries()[3].waveTime,6.6);
  assert.match(renderObjectMenu(view,'gate:east'),/2,5/);
});
test('wave five times out with a living first wave, then waits for the physical gate and the full 1.1 s',()=>{
  const {s,w,until,entries}=scene(5),g=s.simulation.geometry,free=g.positionFree;
  g.positionFree=(r,a,...rest)=>!(a.x>29 && w.waveTime>4 && w.waveTime<9.99) && free(r,a,...rest);
  until(9.9);assert.equal(entries().length,2);
  until(11.2);close(entries()[2].waveTime,10);close(entries()[3].waveTime,11.1);
});
test('an earlier scout cannot replace the lost sixth-wave guard in the queue',()=>{
  const {w,until,entries}=scene(6,'carrier');
  until(6);w.enemies.find(e=>e.enteredAt>5).alive=false;
  until(7.2);assert.ok(!entries().some(e=>e.carrier));
  until(7.4);close(entries().find(e=>e.carrier).waveTime,7.25);
  assert.equal(entries()[0].columnId,undefined);
});
test('living vanguard caps support, only successful entries advance the two alternating cycles',()=>{
  for(const seed of [1,42]){
    const {w,until,entries,view}=scene(8,null,'fork',seed);
    until(12);assert.equal(entries().length,7);assert.equal(w.queue.length,1);
    const clear=()=>{w.enemies=w.enemies.filter(e=>e.type==='boss');w.base.hp=w.base.maxHp;};
    clear();until(39,clear);
    const helpers=entries().slice(7);
    assert.deepEqual(helpers.map(e=>e.enemyType),['light','light','medium','light','light','medium']);
    const first=view.attack.groups.find(g=>g.whileBossAlive).lane;
    for(const [i,h] of helpers.entries()){
      assert.equal(h.lane,i%2?first==='west'?'north':'west':first);
      close(h.waveTime,12+1/60+i*5);
    }
  }
});

test('the mine reserve waits only for its own road, and starts on clearance, exit or death',()=>{
  for(const end of ['passage','death','exit','other','timeout','cancel']){
    const {w,s,until,entries}=scene(6,'raid');
    const other=end==='other';
    w.mines=[1,2].map(i=>({id:'m'+i,x:other?2+i:28-i,y:other?9.25:9+i,r:.85,charges:3,damage:70}));
    until(2.2);
    const caller=w.enemies.find(e=>e.radio);
    assert.ok(caller,end);
    assert.equal(caller.entryLane,other?'west':'east');
    if(end==='cancel')caller.alive=false;
    until(5.5);
    const roller=w.enemies.find(e=>e.type==='sapper');
    if(!other && end!=='cancel'){
      assert.ok(roller,end);
      // Delay clearance past the deadline even on a side opening.
      if(end==='timeout')roller.work=-4;
      until(6.1);
      assert.ok(!entries().some(e=>e.groupId==='scout-raid'));
      if(end==='passage')w.mines.forEach(m=>{m.y=7;});
      if(end==='death')roller.alive=false;
      if(end==='exit')w.enemies=w.enemies.filter(e=>e!==roller);
    }
    until(13);
    const raid=entries().filter(e=>e.groupId==='scout-raid');
    const at=other||end==='cancel'?5.8:end==='timeout'?8.8:6.1+1/60;
    const ready=s.exportJournal().events.find(e=>e.type==='reserve-ready');
    close(ready.readyAt,at);
    assert.equal(raid.length,4);
    close(raid[0].waveTime,at);
    if(end==='timeout')assert.ok(raid[2].waveTime>raid[1].waveTime+1.4,'traffic delayed the next pair');
    for(const [i,d] of [1,1.4,1].entries())assert.ok(raid[i+1].waveTime-raid[i].waveTime>=d-1e-8);
    close(entries().find(e=>e.lane==='north').waveTime,6.6);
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

test('the first light can flank once its partner takes point, the west diversion stays committed',()=>{
  const {w,until,entries}=scene(4,'scrap');
  until(2.2);
  const [first,second]=w.enemies;
  assert.equal(first.onPoint,false);
  assert.equal(second.onPoint,true);
  assert.notEqual(first.wing,second.wing);
  assert.deepEqual(entries().map(e=>e.duty),['flank','advance']);
  second.alive=false;
  until(2.3);assert.equal(first.onPoint,true);
  const secondWave=scene(2);
  secondWave.until(4.5);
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
  const {w,s,until,entries}=scene(8);
  w.mines.push({id:'last',kind:'mine',x:23,y:10.7,r:.85,charges:3,damage:70});
  until(16,world=>{world.enemies=world.enemies.filter(e=>e.type==='boss');});
  const boss=entries().find(e=>e.enemyType==='boss');
  const events=s.exportJournal().events;
  assert.ok(events.some(e=>e.type==='mine-triggered'&&e.enemyId===boss.enemyId));
  assert.equal(events.filter(e=>e.type==='boss-pause'&&e.reason==='mine').length,1);
});

test('the intact screen clears a charge lane before the unopposed attack ends',()=>{
  for(const arena of ['fork','courtyard']){
    const {s,w,r,until}=scene(8,null,arena);
    until(20);
    const events=s.exportJournal().events;
    const warning=events.find(e=>e.type==='boss-warning');
    assert.ok(warning,arena);
    assert.ok(events.some(e=>e.type==='boss-charge' && e.battleTime>=warning.battleTime+1.55-1e-8),arena);
    assert.equal(r.result?.outcome,'lost');
    assert.equal(w.base.hp,0);
  }
});

for (const [wave,branch,gate,point,at,orders] of [
  [1,null,'north',{x:12,y:6},6.5,['flank','flank','advance']],
  [4,'scrap','east',{x:24,y:12},5,['flank','advance','flank','advance']],
  [6,'raid','east',{x:24,y:12},10,['flank','advance','advance','advance']]
]) test('wave '+wave+' keeps each pair on task while earlier attackers are alive',()=>{
  const {w,s,entries}=scene(wave,branch);
  Object.assign(w.player,point);
  let chased=false;
  while (w.waveTime<at-1e-8){
    s.step(.05);
    for(const light of w.enemies.filter(e=>e.type==='light' && e.entryLane===gate)){
      if(light.duty==='advance')assert.ok(!light.pressure && light.intent!=='press',light.id);
      if(light.duty==='flank' && light.pressure)chased=true;
    }
  }
  assert.ok(chased,'the player can still draw the flanker away');
  assert.deepEqual(entries().filter(e=>e.enemyType==='light' && e.lane===gate).map(e=>e.duty),orders);
});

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

test('the reserve uses the first clear side of a reported minefield on the actual road',()=>{
  for (const [seed,gate,edge] of [[1,'east',30],[696,'west',0]]){
    const {w,s,until,entries}=scene(6,'raid','fork',seed);
    w.mines=[1,2].map(i=>({id:'m'+i,x:Math.abs(edge-2-i),y:seed===1?11.5:9.25,r:.85,charges:3,damage:70}));
    until(3.4);
    assert.ok(s.exportJournal().events.some(e=>e.type==='sapper-called' && e.lane===gate));
    w.enemies=w.enemies.filter(e=>e.groupId!=='scout');
    until(5.85);
    const first=entries().find(e=>e.groupId==='scout-raid');
    assert.ok(first);close(first.waveTime,5.8);
    assert.ok(seed===1?first.y<10.5:first.y>10.5);
    assert.ok(w.enemies.some(e=>e.type==='sapper' && e.hp>0));
    until(6.9);
    const pair=entries().filter(e=>e.groupId==='scout-raid');
    assert.equal(pair.length,2);close(pair[1].waveTime,6.8);
    close(pair[1].y,first.y);
  }
});

test('the second stage finishes reloading for one shot before a new ram',()=>{
  const {w,boss,events,step}=bossScene(1200);
  Object.assign(w.player,{x:26,y:12,hp:60});
  boss.cooldown=.15;
  step(6);
  assert.ok(!events.some(e=>['boss-warning','boss-aim'].includes(e.type)));
  step(85);
  assert.deepEqual(events.filter(e=>['boss-aim','shot','boss-warning'].includes(e.type)).map(e=>e.type),
    ['boss-aim','shot','boss-warning']);
  assert.ok(boss.cooldown>0);
});

test('warning text distinguishes an obstructed lane from a physical stop',()=>{
  const {signalText}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const {w,boss}=bossScene(1200);
  const text=()=>signalText({run:{phase:'battle',wave:8,world:w}}).join(' ');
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
      angle:Math.PI/2,bodyAngle:Math.PI/2,cooldown:3,bossPhase:'move'});
    Object.assign(w.player,{x:15,y:6.5,hp});
    w.enemies=[b];r.phase='battle';r.wave=8;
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
