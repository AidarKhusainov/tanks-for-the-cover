'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {diagnosticSession}=require('./roguelite-fixtures.cjs');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {stepMines}=require('../experiments/tank-roguelite/src/domain/battle/defenses.js');
const {stepBoss}=require('../experiments/tank-roguelite/src/domain/battle/boss.js');
const {createGuide}=require('../experiments/tank-roguelite/src/ui/onboarding.js');
const {renderObjectMenu}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {attackSummary}=require('../experiments/tank-roguelite/src/ui/choices.js');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {DEFENSES}=require('../experiments/tank-roguelite/src/content/economy.js');
const {makeRun,makeGeometry,enemy}=require('./roguelite-battle-utils.cjs');
const plan=(seed,wave,choice='carrier')=>planWave({id:1,seed,wave,choices:{4:'tesla',6:choice}});

test('gate, help and tutorial identify the actual boss and repeating escort before launch',()=>{
  const s=diagnosticSession(),r=s.run;
  Object.assign(r,{mode:'run',phase:'prep',wave:8,upgradeChosen:true});
  const lanes=new Set();
  for(let seed=1;seed<25;seed++){
    r.seed=seed;
    const view=s.view(),[boss,escort]=view.attack.groups;
    lanes.add(boss.lane);
    const tip=createGuide(null).show(view);
    assert.equal(tip.target,'gate:'+boss.lane);
    assert.match(tip.title,new RegExp({west:'запад',east:'восток',north:'север'}[boss.lane]));
    const bossMenu=renderObjectMenu(view,'gate:'+boss.lane);
    assert.match(bossMenu,/сверхтяж/i);
    assert.match(bossMenu,/пластин/i);
    assert.match(bossMenu,/лоб.*90%/i);
    assert.match(bossMenu,/борт.*80%/i);
    assert.match(bossMenu,/корма/i);
    assert.equal(escort.firstDelay,escort.start-boss.start);
    assert.match(renderObjectMenu(view,'gate:'+escort.lane),new RegExp('Через '+escort.firstDelay+' с'));
    const interval=new RegExp('каждые '+escort.interval+' с','i');
    assert.match(renderObjectMenu(view,'gate:'+escort.lane),interval);
    assert.match(attackSummary(view.attack),interval);
    assert.doesNotMatch(attackSummary(view.attack),/\d+ враг/);
    assert.equal(view.paths[0].lane,boss.lane);
    assert.equal(view.paths[1].lane,escort.lane);
  }
  assert.equal(lanes.size,3);
});

test('blocked entrances delay the first and following escorts without a backlog',()=>{
  const {stepBattle}=require('../experiments/tank-roguelite/src/domain/battle/simulation.js');
  const r=makeRun(),w=r.world,events=[];
  r.wave=8;w.queue=plan(1,8).queue;w.waveTime=10;
  const {firstDelay,interval}=plan(1,8).groups[1];
  const geom=makeGeometry({positionFree:(_run,e)=>e.type==='boss'?w.waveTime>=12:events.length!==2||w.waveTime>=25});
  const until=t=>{while(w.waveTime<t-1e-8){
    stepBattle(r,1/60,{},geom,(type,e)=>{if(type==='enemy-spawned')events.push([e.enemyType,w.waveTime]);});
    w.enemies=w.enemies.filter(e=>e.type==='boss');
    w.base.hp=w.base.maxHp;
  }};
  until(11.9);assert.equal(events.length,1);assert.notEqual(events.shift()[0],'boss');
  until(12.1);assert.equal(events.length,1);assert.equal(events[0][0],'boss');
  until(24.9);assert.equal(events.length,2);
  assert.ok(Math.abs(events[1][1]-events[0][1]-firstDelay)<1/60);
  until(25.3);assert.equal(events.length,3);
  until(events[2][1]+interval+.05);assert.equal(events.length,4);
  assert.ok(Math.abs(events[3][1]-events[2][1]-interval)<1/60);
});

test('each wave can change entrance independently, without rerolling its preview',()=>{
  const gates=['east','north','west'];
  for(let wave=1;wave<=8;wave++){
    const lanes=new Set(),pairs=new Set();
    for(let seed=1;seed<=96;seed++){
      const preview=plan(seed,wave);
      const lane=preview.groups[0].lane;
      lanes.add(lane);
      if(wave>1)pairs.add(plan(seed,wave-1).groups[0].lane+'-'+lane);
      assert.deepEqual(plan(seed,wave),preview);
      if(wave===8){
        assert.notEqual(lane,preview.groups[1].lane);
        assert.ok(preview.warning.includes({east:'восток',west:'запад',north:'север'}[lane]));
      }
    }
    assert.deepEqual([...lanes].sort(),gates,'wave '+wave);
    if(wave>1)assert.equal(pairs.size,9,'adjacent waves '+wave);
  }
  assert.deepEqual([1,2,3,4,5,6,7,8].map(n=>plan(1,n).groups[0].lane),
    ['west','west','east','north','east','east','north','north']);
});

test('both scouting options and seventh wave create overlapping threats at three gates',()=>{
  for(let seed=1;seed<=64;seed++)for(const wave of [6,7])for(const choice of ['raid','carrier']){
    const {groups,queue}=plan(seed,wave,choice);
    assert.deepEqual(groups.map(g=>g.lane).sort(),['east','north','west']);
    assert.ok(groups.every(g=>g.start<=4));
    assert.ok(queue.filter(e=>e.at<=6).length>=5);
  }
});

test('a field stops the boss once, still deals damage on re-entry and never promises another stop',()=>{
  const run=makeRun(), w=run.world, geom=makeGeometry();
  const b=enemy({id:'B',type:'boss',x:6,y:12,hp:1260,maxHp:1260,r:.7,angle:0,bodyAngle:0});
  w.enemies=[b]; w.mines=[{id:'one',kind:'mine',x:6,y:12,r:.85,charges:3,damage:70}];
  const check=()=>stepMines(run,b,{x:b.x,y:b.y},geom,()=>{});
  assert.equal(check(),true);
  b.x=3;check();
  Object.assign(b,{bossPhase:'warning',phaseTime:1,chargeStart:{x:3,y:12},chargeEnd:{x:11,y:12}});
  stepBoss(run,b,1/60,geom,()=>{});
  assert.notEqual(b.threat.kind,'mine');
  b.x=6;
  assert.equal(check(),false);
  assert.equal(b.hp,1120);
  assert.equal(w.mines[0].charges,1);
  w.mines.push({id:'two',kind:'mine',x:6,y:12,r:.85,charges:3,damage:70});
  assert.equal(check(),true);
  assert.equal(b.hp,1050);
});

test('a fortified Tesla HQ and five fields no longer win the introductory finale with an idle tank',()=>{
  const s=diagnosticSession(),r=s.run,w=r.world;
  Object.assign(r,{phase:'prep',wave:8,upgradeChosen:true,upgrades:['turret','retarget']});
  const tesla=createWeapon(r,'tesla',{kind:'base'});
  tesla.upgrades.push('opening-shot');
  Object.assign(w.base,{hp:175,maxHp:215,fortified:true,weaponId:tesla.id});
  // Rounded positions from a played fork finale, before the first shot.
  w.mines=[[9.41,9.11,3],[22.71,10.76,1],[15.89,3.75,3],[25.24,9.83,3],[24,10.69,3]]
    .map(([x,y,charges],i)=>({id:'mine-'+i,kind:'mine',side:'player',...DEFENSES.mine,x,y,charges}));
  assert.ok(s.action('start-wave').ok);
  for(let i=0;i<600&&!r.result;i++)s.step(.1);
  assert.equal(r.result?.outcome,'lost');
  const events=s.drainEvents();
  assert.equal(r.stats.shots,0);
  const boss=events.find(e=>e.type==='enemy-spawned'&&e.enemyType==='boss');
  const hits=events.filter(e=>e.type==='mine-triggered'&&e.enemyId===boss.enemyId);
  const pauses=events.filter(e=>e.type==='boss-pause'&&e.reason==='mine');
  assert.ok(pauses.length>0);
  assert.ok(events.some(e=>e.type==='base-damaged'&&e.source.mountId===boss.enemyId&&e.source.weaponType==='charge'));
  assert.equal(pauses.length,new Set(hits.map(e=>e.mineId)).size);
});

test('escort repeats while the boss lives, even after its first cycle, and ends with the boss',()=>{
  const s=diagnosticSession(), r=s.run,w=r.world;
  Object.assign(r,{phase:'prep',wave:8,upgradeChosen:true});
  const preview=s.view().attack;
  assert.ok(s.action('start-wave').ok);
  const escorts=[],dt=1/60;
  let entered;
  for(let frame=0;frame<60*40&&escorts.length<6;frame++){
    s.step(dt,{});
    for(const e of s.drainEvents().filter(e=>e.type==='enemy-spawned')){
      if(e.enemyType==='boss')entered=e.battleTime;
      else if(e.groupId==='escort')escorts.push(e);
    }
    // Keep the boss alive and the gate clear so only the spawn clock is measured.
    w.enemies=w.enemies.filter(e=>e.type==='boss');
    w.base.hp=w.base.maxHp;
  }
  assert.equal(escorts.length,6);
  assert.equal(new Set(escorts.map(e=>e.enemyId)).size,6);
  const group=preview.groups.find(g=>g.id==='escort');
  assert.ok(group.interval<=5);
  for(const [i,e] of escorts.entries()){
    assert.equal(e.lane,group.lane);
    assert.equal(e.enemyType,group.types[i%group.types.length]);
    assert.ok(Math.abs(e.battleTime-entered-group.firstDelay-i*group.interval)<dt);
  }
  w.bossDefeated=true;s.step(dt,{});
  assert.equal(r.result.outcome,'won');assert.equal(w.queue.length,0);
});
