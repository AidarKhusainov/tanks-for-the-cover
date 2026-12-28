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
const plan=(seed,wave)=>planWave({id:1,seed,wave});

test('gate, help and tutorial identify the actual boss and repeating escort before launch',()=>{
  const s=diagnosticSession(),r=s.run;
  Object.assign(r,{mode:'run',phase:'prep',wave:15,upgradeChosen:true});
  const lanes=new Set();
  for(let seed=1;seed<25;seed++){
    r.seed=seed;
    const view=s.view(),boss=view.attack.groups.find(g=>g.id==='boss'),escort=view.attack.groups.find(g=>g.whileBossAlive);
    lanes.add(escort.lane);assert.ok(['east','west'].includes(boss.lane));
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
    const interval=new RegExp('не чаще раза в '+escort.interval+' с','i');
    assert.match(renderObjectMenu(view,'gate:'+escort.lane),interval);
    assert.match(attackSummary(view.attack),interval);
    assert.doesNotMatch(attackSummary(view.attack),/\d+ враг/);
    assert.equal(view.paths[0].lane,boss.lane);
    assert.deepEqual(view.paths.map(p=>p.lane).sort(),['east','north','west']);
    const second=renderObjectMenu(view,boss.lane==='east'?'gate:west':'gate:east');
    assert.match(second.replace(/<[^>]+>/g,' ').replace(/\s+/g,' '),/1,5 с Лёгкий танк 2,7 с Средний танк.*Поддержка/);
  }
  assert.deepEqual(lanes,new Set(['north','west','east']));
});

test('the boss and smaller tanks can round opposite sides of the same wall without a breach',()=>{
  const s=diagnosticSession();
  Object.assign(s.run,{wave:15,seed:2,phase:'prep'});
  s.run.world.wrecks=[{id:'wreck',kind:'wreck',x:5.35,y:7.2,r:.45,hp:45}];
  const west=s.view().paths.filter(p=>p.lane==='west'&&p.count!==0);
  assert.deepEqual(west.map(p=>[p.type,p.count,p.points[1].y]),[['boss',1,13.75],['light',4,8.25]]);
  assert.ok(west.every(p=>p.decision==='advance'));
});

test('blocked entrances delay the first and following escorts without a backlog',()=>{
  const {stepBattle}=require('../experiments/tank-roguelite/src/domain/battle/simulation.js');
  const r=makeRun(),w=r.world,events=[];
  r.wave=15;w.queue=plan(1,15).queue;w.waveTime=0;
  const geom=makeGeometry({positionFree:(_run,e)=>e.type==='boss'?w.waveTime>=12:events.length!==8||w.waveTime>=25});
  const until=t=>{while(w.waveTime<t-1e-8){
    stepBattle(r,1/60,{},geom,(type,e)=>{if(type==='enemy-spawned')events.push([e.enemyType,w.waveTime]);});
    w.enemies=w.enemies.filter(e=>e.type==='boss');
    w.base.hp=w.base.maxHp;
  }};
  until(11.9);assert.equal(events.length,6);assert.ok(events.every(e=>e[0]!=='boss'));
  until(12.1);assert.equal(events[6][0],'boss');
  until(24.9);assert.equal(events.length,8);
  assert.ok(Math.abs(events[7][1]-events[6][1]-5)<1/60);
  until(25.3);assert.equal(events.length,9);
  until(events[8][1]+5.05);assert.equal(events.length,10);
  assert.ok(Math.abs(events[9][1]-events[8][1]-5)<1/60);
});

test('preview anchors the first two approaches and never reacts to remaining HP',()=>{
  for(let seed=1;seed<=96;seed++){
    const expected=['west','east'];
    for(let wave=1;wave<=15;wave++){
      const preview=plan(seed,wave);
      if(wave<=2)assert.equal(preview.queue[0].lane,expected[wave-1]);
      assert.deepEqual(planWave({id:1,seed,wave,
        world:{player:{hp:1},base:{hp:1},emplacements:[{kind:'point'}]}}),preview);
    }
  }
});

test('sixth and seventh waves create overlapping threats at two and three distinct gates',()=>{
  for(let seed=1;seed<=64;seed++)for(const wave of [6,7]){
    const {queue}=plan(seed,wave);
    const lanes=[...new Set(queue.map(e=>e.lane))];
    assert.deepEqual(lanes.map(lane=>queue.find(e=>e.lane===lane).at),wave===6?[.5,3.5]:[.5,3,5.5]);
    assert.equal(queue.filter(e=>e.type==='heavy').length,1);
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

for(const weaponType of ['tesla','cannon'])test(`a fortified ${weaponType} HQ and five fields cannot win the introductory finale with an idle tank`,()=>{
  const s=diagnosticSession(),r=s.run,w=r.world;
  Object.assign(r,{phase:'prep',wave:15,upgradeChosen:true,upgrades:['turret','retarget']});
  const gun=createWeapon(r,weaponType,{kind:'base'});
  gun.upgrades.push('opening-shot');
  Object.assign(w.base,{hp:175,maxHp:215,fortified:true,weaponId:gun.id});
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
  // The six vehicles can consume charges and call the sapper before
  // the boss reaches these fields. Every spent charge must be accounted for.
  const spent=events.filter(e=>e.type==='sapper-cleared'||e.type==='mine-triggered');
  assert.ok(spent.length>0);
  assert.equal(13-w.mines.reduce((n,m)=>n+m.charges,0),spent.length);
  const charged=events.some(e=>e.type==='boss-charge'&&e.enemyId===boss.enemyId);
  if(weaponType==='tesla'){
    // The short cone leaves the escort free to fire before the first ram.
    assert.ok(events.some(e=>e.type==='base-damaged'&&e.source.mountId.includes(':main:')));
    assert.equal(charged,false);
    assert.equal(pauses.length,1);
  }else{
    // The longer line of fire buys time to reach a second field and charge.
    assert.ok(charged);
    assert.equal(pauses.length,2);
  }
  assert.equal(pauses.length,new Set(hits.map(e=>e.mineId)).size);
});

test('escort repeats while the boss lives, even after its first cycle, and ends with the boss',()=>{
  const s=diagnosticSession(), r=s.run,w=r.world;
  Object.assign(r,{phase:'prep',wave:15,upgradeChosen:true});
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
    assert.equal(e.lane,i%2?group.otherLane:group.lane);
    assert.equal(e.enemyType,group.types[i%group.types.length]);
    assert.ok(Math.abs(e.battleTime-entered-group.firstDelay-i*group.interval)<dt);
  }
  w.bossDefeated=true;s.step(dt,{});
  assert.equal(r.result.outcome,'won');assert.equal(w.queue.length,0);
});
