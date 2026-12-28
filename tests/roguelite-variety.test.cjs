'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
const {awardExperience,selectUpgrade}=require('../experiments/tank-roguelite/src/domain/run/experience.js');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');

function draft(seed,id=1){
  const r=createRun({id,seed});
  r.phase='battle';
  const draws=[];
  for(let n=0;n<6;n++){
    r.xp=r.nextLevel-5;
    awardExperience(r,{enemyType:'light'});
    draws.push(r.levelOffers.map(c=>c.id));
    assert.ok(selectUpgrade(r,r.levelOffers[2]).ok);
  }
  return draws;
}
test('nearby keys offer all four chassis parts, and passing a card rotates the offer',()=>{
  const first=new Set();
  for(let seed=1;seed<=64;seed++)first.add(draft(seed)[0][0]);
  assert.equal(first.size,4);
  for(let seed=1;seed<=64;seed++){
    const draws=draft(seed);
    assert.deepEqual(draws,draft(seed,2));
    for(const slot of [0,1]){
      assert.equal(new Set(draws.slice(0,4).map(cards=>cards[slot])).size,4);
      for(let i=1;i<draws.length;i++)assert.notEqual(draws[i][slot],draws[i-1][slot]);
    }
  }
});

test('each survival column uses one new gate and maintains its own cadence',()=>{
  for(const [wave,gap] of [[8,1.4],[10,1.2],[12,1.1]]){
    const plan=planWave({wave,seed:9,id:1});
    const third=plan.queue.slice(12,18);
    assert.equal(new Set(third.map(q=>q.lane)).size,1);
    assert.notEqual(third[0].lane,plan.queue[11].lane);
    assert.ok(Math.abs(third[1].at-third[0].at-gap)<1e-8);
    assert.equal(third[1].duty,'advance');
    assert.match(plan.warning,/меньше трёх/);
    assert.match(plan.warning,/других ворот/);
  }
});

const {diagnosticSession,enemyFixture}=require('./roguelite-fixtures.cjs');
const {dockContent}=require('../experiments/tank-roguelite/src/ui/layout.js');
const {renderObjectMenu}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {signalText}=require('../experiments/tank-roguelite/src/ui/signals.js');
const {stepEmplacements}=require('../experiments/tank-roguelite/src/domain/battle/emplacements.js');
const {placeCard}=require('../experiments/tank-roguelite/src/ui/map.js');
const {createFrameClock,needsFrame}=require('../experiments/tank-roguelite/src/main.js');

test('the last offer cannot sell a repair crew that would only heal after winning',()=>{
  for(let seed=1;seed<=100;seed++){
    const r=createRun({seed,id:1});
    Object.assign(r,{phase:'battle',wave:14,xp:45});
    awardExperience(r,{enemyType:'light'});
    assert.ok(!r.levelOffers.some(c=>c.id==='base-repair'));
  }
});

test('finale rescue quotes a sufficient small repair, both relevant plans and no post-victory installation',()=>{
  const s=diagnosticSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:15,scrap:10,repairAvailable:40,upgrades:['base-armor','base-shield','base-repair']});
  r.world.base.hp=74;
  const html=dockContent(s.view(),'ready','',false);
  assert.match(html,/Ремонт \+20 HP/);
  assert.doesNotMatch(html,/Ремонт \+40 HP/);
  const menu=renderObjectMenu(s.view(),'base');
  for(const part of ['base-armor','base-shield']){
    assert.ok(html.includes(part));
    assert.ok(menu.includes(part));
  }
  assert.ok(menu.includes('&quot;amount&quot;:20'));
  assert.ok(!menu.includes('base-repair'));
  assert.equal(s.preview({type:'install',pointId:'base',upgradeId:'base-repair'}).ok,false);
});

test('headquarters and an automatic machine gun cover hull edges within bullet range',()=>{
  for(const arenaId of ['fork','courtyard','fork-large','mill-crossing']){
    const s=diagnosticSession({arenaId,weaponType:'mg'}),r=s.run,w=r.world,b=w.base;
    w.enemies=[enemyFixture({x:b.x,y:b.y-6.39,type:'medium',carrier:false})];
    stepEmplacements(r,.25,s.simulation.geometry,()=>{});
    assert.equal(w.projectiles[0]?.source.mountId,'base',arenaId);
    w.enemies[0].y=b.y-6.5;
    stepEmplacements(r,.25,s.simulation.geometry,()=>{});
    assert.equal(b.targetId,null);
    Object.assign(r,{phase:'battle'});
    Object.assign(w.player,{x:b.x,y:b.y-3});
    w.enemies[0].y=b.y-8.85;
    s.step(1/60);
    assert.equal(r.stats.shots,1,arenaId);
  }
});

test('stun suspends boss and breach countdowns, preserving a real damage window',()=>{
  const s=diagnosticSession(),r=s.run,w=r.world;
  r.phase='battle';
  const boss=enemyFixture({type:'boss',bossPhase:'warning',stun:1.6,phaseTime:.7,threat:{kind:'player'}});
  w.enemies=[boss];
  const text=()=>signalText(s.view()).join(' ');
  assert.match(text(),/оглушён.*1,6/i);
  assert.doesNotMatch(text(),/Перехват|через 0,7/);
  boss.bossPhase='pause';
  assert.match(text(),/×2/);
  boss.stun=0;boss.bossPhase='warning';
  assert.match(text(),/Перехват/);
});

test('guide placement keeps an adjacent player clickable',()=>{
  const player={x:520,y:350,r:28};
  const card=placeCard({x:400,y:350,r:38},{width:1200,height:720},{width:254,height:166},[player]);
  assert.ok(card.x>548||card.x+254<492||card.y>378||card.y+166<322);
});

test('a paused field requests frames only for animated water',()=>{
  const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
  const view={run:{paused:true},arena:ARENAS.fork};
  assert.equal(needsFrame(view,false),false);
  view.arena=ARENAS['mirage-gardens'];
  assert.equal(needsFrame(view,false),true);
  assert.equal(needsFrame(view,true),false);
  view.run.paused=false;
  assert.equal(needsFrame(view,true),true);
});

test('browser clock consumes exactly 600 ticks at any steady frame rate without losing taps',()=>{
  for(const fps of [30,60,61,75,90,144]){
    const clock=createFrameClock(),s=diagnosticSession({weaponType:'mg'});
    let reads=0;
    const frame=t=>clock.advance(t,dt=>{reads++;s.step(dt,{fire:true,aimX:1,aimY:1});});
    frame(0);assert.equal(reads,0);
    for(let i=1;i<=10*fps;i++)frame(i*1000/fps);
    assert.equal(s.run.stats.shots,100,'Hz '+fps);
    clock.reset();
    const time=s.run.world.time;
    frame(20000);
    assert.equal(s.run.world.time,time);
  }
});

test('victory preserves actual HQ health, with no repairs after the last impact',()=>{
  const {settleWave}=require('../experiments/tank-roguelite/src/domain/run/settlement.js');
  const run=createRun({id:1});
  Object.assign(run,{wave:15,waveDamage:50});
  Object.assign(run.world.base,{hp:120,upgrades:['base-repair']});
  settleWave(run,'won');
  assert.equal(run.world.base.hp,120);
});

test('both Spider slots show real trajectories, individual reloads and trials',()=>{
  const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
  const {trialFrame}=require('../experiments/tank-roguelite/src/ui/trial.js');
  const {renderGunline}=require('../experiments/tank-roguelite/src/ui/gunline.js');
  const {loadout}=require('../experiments/tank-roguelite/src/ui/level.js');
  const s=createHeadlessSession();
  s.action('hangar');
  assert.ok(s.action('start-run',{vehicle:'spider',weaponType:'cannon',secondaryWeaponType:'mg'}).ok);
  const p=s.run.world.player;
  p.secondaryCooldown=.05;
  s.run.weapons[p.secondaryWeaponId].upgrades=['piercing'];
  s.run.upgrades=['shield','base-shield'];
  const v=s.view(),entry=v.attack.queue[0];
  assert.equal(v.aim.ready,1);
  assert.equal(v.secondaryAim.ready,.5);
  assert.match(renderGunline(v,'west'),/data-trial-slot="secondary"/);
  assert.match(renderGunline(v,'west'),/60 \/ 60 HP/);
  const copy=structuredClone(s.run);
  assert.equal(trialFrame(v,{entry,elapsed:.5,secondary:true}).damage,4.4);
  assert.deepEqual(s.run,copy);
  assert.match(loadout(s.run),/II.*Бронебойные патроны/);
  assert.match(loadout(s.run),/Щит танка.*Чертежи.*Щит штаба/);
});

test('the third column in wave eight has one new telegraphed gate',()=>{
  const s=diagnosticSession(),r=s.run,w=r.world;
  Object.assign(r,{phase:'prep',wave:8});
  assert.ok(s.action('start-wave').ok);
  const expected=w.queue.slice(12,18);
  const signals=[];
  for(let i=0;i<260;i++){
    s.step(.1);
    w.enemies=[];
    signals.push(...s.drainEvents());
  }
  const warning=signals.filter(e=>e.type==='reserve-ready')[1];
  const spawns=signals.filter(e=>e.type==='enemy-spawned').slice(12,18);
  assert.deepEqual(warning.lanes,[expected[0].lane]);
  assert.notEqual(warning.lane,signals.find(e=>e.type==='reserve-ready').lane);
  assert.equal(spawns.length,6);
  for(const [i,e] of spawns.entries()){
    assert.equal(e.lane,expected[i].lane);
    assert.equal(e.lane,warning.lane);
    assert.ok(Math.abs(e.waveTime-expected[i].at)<1e-6);
    assert.ok(e.waveTime-warning.waveTime>=2-1e-6);
  }
});

test('player can see the next XP reward, automatic gun behaviour and the current boss opening',()=>{
  const {renderHangar}=require('../experiments/tank-roguelite/src/ui/hangar.js');
  const {battleStatus}=require('../experiments/tank-roguelite/src/ui/level.js');
  const s=diagnosticSession(),r=s.run;
  assert.match(renderHangar(s.view(),{}),/Автоогонь/);
  r.phase='battle';r.wave=8;r.world.duration=90;
  assert.equal(battleStatus(r),'','no experience in a diagnostic scene');
  r.mode='run';
  assert.match(battleStatus(r),/Опыт 0\s*\/\s*50/);
  r.mode='diagnostic';
  r.wave=15;r.world.duration=0;
  const boss=enemyFixture({type:'boss',hp:417,bossPhase:'pause',phaseTime:1.5});
  r.world.enemies=[boss];
  assert.match(battleStatus(r),/417.*×2/);
  boss.bossPhase='warning';boss.stun=1.4;
  assert.match(battleStatus(r),/Оглушён/);
  assert.doesNotMatch(battleStatus(r),/Таран/);
});

test('two light tanks wedged at the west fork can separate and resume their attack',()=>{
  const s=diagnosticSession(),r=s.run,w=r.world,g=s.simulation.geometry;
  Object.assign(r,{wave:8,phase:'battle'});
  w.enemies=[[4.52,9.03],[3.97,8.31]].map(([x,y],i)=>enemyFixture({
    id:'unit-'+i,type:'light',x,y,hp:30,maxHp:30,speed:1.65,cooldown:0,weaponType:'cannon',
    carrier:false,entryLane:'west',groupId:'pack-0-0',duty:i?'advance':'flank',stuckTime:0
  }));
  for(let i=0;i<120;i++){
    for(const e of w.enemies)assert.ok(g.positionFree(r,e,e.x,e.y));
    if(w.enemies.some(e=>e.x>7))return;
    s.step(.1,{});
  }
  assert.fail('the west column never cleared the bend');
});

test('Spider trades traverse for a second gun and can restore it with guidance',()=>{
  const {vehicleStats}=require('../experiments/tank-roguelite/src/domain/battle/vehicles.js');
  const spider=createRun({id:1,seed:1,vehicle:'spider',weaponType:'cannon',secondaryWeaponType:'cannon'});
  const tracks=createRun({id:1,seed:1,vehicle:'tracks'});
  const halfTurn=run=>Math.PI/vehicleStats(run).turretTurnRate;
  assert.ok(halfTurn(tracks)<1);
  assert.ok(halfTurn(spider)>1.4&&halfTurn(spider)<1.5);
  spider.weapons[spider.world.player.secondaryWeaponId].upgrades.push('guidance');
  assert.ok(halfTurn(spider)<1);
});
