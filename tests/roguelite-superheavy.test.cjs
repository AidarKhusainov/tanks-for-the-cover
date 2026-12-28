'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnosticSession } = require('./roguelite-fixtures.cjs');
const { enemy } = require('./roguelite-battle-utils.cjs');
const { angleDifference } = require('../experiments/tank-roguelite/src/domain/battle/vehicles.js');
const { BATTLE, ENEMIES } = require('../experiments/tank-roguelite/src/content/vehicles.js');
const { signalText } = require('../experiments/tank-roguelite/src/ui/signals.js');
const { dockContent } = require('../experiments/tank-roguelite/src/ui/layout.js');

function finale(arenaId = 'fork') {
  const s = diagnosticSession({ arenaId });
  Object.assign(s.run, { wave: 15, phase: 'battle' });
  Object.assign(s.run.world, { enemies: [], queue: [{ id: 'B', at: 0, lane: 'north', type: 'boss' }] });
  return s;
}

for (const arenaId of ['fork', 'courtyard']) {
  test(arenaId + ' enters facing south, turns continuously and drives along its hull axis', () => {
    const s = finale(arenaId), w = s.run.world;
    w.emplacements.push({ id: 'north', kind: 'point', x: w.base.x, y: 4.355, r: .45, hp: 133 });
    Object.assign(w.player, { x: w.base.x - 2, y: 7 });
    s.step(1/60, {});
    const b = w.enemies[0];
    assert.ok(Math.abs(b.bodyAngle - Math.PI / 2) < .1 && Math.abs(b.angle - Math.PI / 2) < .1);
    assert.ok(b.r / w.player.r >= 1.5 && b.r / w.player.r <= 1.6);
    let turning = 0, aiming = 0, moving = 0;
    for (let i=0; i<900 && !s.run.result; i++) {
      const {x,y,angle,bodyAngle} = b;
      s.step(1/60,{});
      const turn = Math.abs(angleDifference(bodyAngle,b.bodyAngle));
      const aim = Math.abs(angleDifference(angle,b.angle));
      assert.ok(turn < .1 && aim < .1);
      if (turn > .001) turning++;
      if (aim > .001) aiming++;
      if (Math.hypot(b.x-x,b.y-y) > .0001) {
        const axis = b.bodyAngle + (b.driveSpeed < 0 ? Math.PI : 0);
        assert.ok(Math.abs(angleDifference(axis,Math.atan2(b.y-y,b.x-x))) < .01);
        moving++;
      }
      assert.ok(s.simulation.geometry.positionFree(s.run,b,b.x,b.y));
    }
    assert.ok(turning > 10 && aiming > 10 && moving > 40);
    assert.ok(s.drainEvents().some(e=>e.type==='shot' && e.mountId==='B'));
  });

  test(arenaId + ' requires a new run-up for every full ram, including a second assault', () => {
    const s = finale(arenaId), w = s.run.world, hits = [];
    let start;
    for (let i=0; i<60*90 && !s.run.result; i++) {
      s.step(1/60,{});
      for (const e of s.drainEvents()) {
        if (e.type==='boss-warning') start=e;
        if (e.type==='weapon-hit' && e.targetKind==='base' && e.weaponType==='charge') {
          const boss = w.enemies[0];
          hits.push(Math.hypot(start.x-boss.x,start.y-boss.y));
        }
      }
    }
    assert.equal(s.run.result?.outcome,'lost');
    assert.ok(hits.length>=2 && hits.every(d=>d>=1.5),JSON.stringify(hits));
  });
}

// Reduced final collision, not a reconstruction of the player's frame inputs.
function imminent(hp) {
  const s = finale(), w = s.run.world;
  w.queue=[];w.base.hp=hp;
  const {x,y:baseY,h}=w.base, r=ENEMIES.boss.r, y=baseY-h/2-r-.015;
  const b=enemy({id:'B',type:'boss',x,y,r,hp:44,maxHp:ENEMIES.boss.maxHp,
    bossPhase:'charge',chargeStart:{x,y:baseY-5.25},chargeEnd:{x,y:baseY},chargeDirection:{x:0,y:1},
    angle:Math.PI/2,bodyAngle:Math.PI/2});
  w.enemies=[b];
  s.run.weapons.t={id:'t',type:'tesla',upgrades:[],location:{kind:'point',id:'north'}};
  w.emplacements.push({id:'north',kind:'point',side:'player',x,y:baseY-5.645,r:.45,hp:133,
    weaponId:'t',upgrades:['point-optics'],targetId:'B',retargetTime:0,cooldown:.249,angle:Math.PI/2});
  return s;
}

test('a stock Tesla turret 3.945 cells from the impact cannot finish the boss during its pause',()=>{
  const s=imminent(91);
  s.run.world.emplacements[0].upgrades=[];
  for(let i=0;i<60;i++)s.step(1/60,{});
  assert.equal(s.run.result,null);
  assert.equal(s.run.world.base.hp,1);
  assert.equal(s.run.world.enemies[0].hp,36);
  assert.ok(!s.drainEvents().some(e=>e.type==='shot'&&e.mountId==='north'));
});

test('74 and 90 fall, 91 and a +20 repair survive until Tesla with optics and the HQ finish the boss at 30/60/144 Hz',()=>{
  for (const hz of [30,60,144]) for (const hp of [74,90,91,94]) for(const bossHp of [40,44]) {
    const s=imminent(hp);
    s.run.world.enemies[0].hp=bossHp;
    for(let i=0;i<hz && !s.run.result;i++)s.step(1/hz,{});
    assert.equal(s.run.result.outcome,hp>90?'won':'lost');
    assert.equal(s.run.world.base.hp,Math.max(0,hp-90));
    if(hp>90){
      // Tesla deals 20 × 2 during the pause. An extra 4 HP needs two MG hits.
      const hits=s.drainEvents().filter(e=>e.type==='weapon-hit'&&e.targetId==='B');
      assert.deepEqual(hits.map(e=>[e.mountId,e.damage]),bossHp===40?[['north',40]]:[['north',40],['base',2],['base',2]]);
      assert.ok(Math.abs(s.run.time-(bossHp===40 ? .25 : .5))<.04);
    }
    else assert.match(s.run.result.breach.description,/таран.*90.*55/i);
  }
});

test('preparation and live warnings distinguish lethal HQ, interception, dead tank and a mine',()=>{
  const s=imminent(74),w=s.run.world,b=w.enemies[0];
  Object.assign(s.run,{phase:'prep',repairAvailable:20,scrap:4});
  assert.match(dockContent(s.view(),'ready','',false),/90.*ремонт/is);
  s.run.phase='battle';
  const {x,y}=w.base;
  Object.assign(b,{bossPhase:'warning',phaseTime:1,x,y:y-4.4,chargeStart:{x,y:y-4.4}});
  const message=()=>{s.step(1/60,{});return signalText(s.view()).join(' ');};
  assert.match(message(),/штаб.*падёт.*55/i);
  Object.assign(w.player,{x,y:y-1.6,hp:55});
  assert.match(message(),/танк.*погибнет.*штаб.*падёт/i);
  w.player.hp=56;
  assert.match(message(),/перехват.*1 HP.*без перехвата штаб падёт/i);
  w.player.alive=false;w.player.hp=0;w.player.respawn=3;
  assert.doesNotMatch(message(),/перехват/i);
  w.mines.push({id:'cover',kind:'mine',x,y:y-3,r:.85,charges:1,damage:70});
  assert.match(message(),/мина/i);
  assert.doesNotMatch(message(),/падёт/);
});

test('moving armour uses the firing bearing, the rear is open and recovery exposes all sides',()=>{
  const {applyDamage}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const s=imminent(170),b=s.run.world.enemies[0];
  Object.assign(b,{hp:b.maxHp,bodyAngle:0});
  const hit=a=>applyDamage(s.run,b,10,{side:'player',weaponType:'cannon',mountId:'player',
    origin:{x:b.x+Math.cos(a),y:b.y+Math.sin(a)}},s.simulation.geometry,()=>{});
  assert.deepEqual([hit(0),hit(Math.PI/2),hit(Math.PI)],[10*BATTLE.boss.frontalDamage,10*BATTLE.boss.sideDamage,10]);
  assert.equal(b.plates.right,BATTLE.boss.plateHp-10*(1-BATTLE.boss.sideDamage));
  b.bossPhase='pause';
  assert.deepEqual([hit(0),hit(Math.PI/2),hit(Math.PI)],[20,20,20]);
});

test('defence in a straight entrance can absorb a full opening ram on either map',()=>{
  for (const map of ['fork','courtyard']) {
    const s=finale(map),w=s.run.world;
    w.emplacements.push({id:'cover',kind:'barricade',x:w.base.x,y:4.8,r:.45,hp:190,side:'player'});
    for(let i=0;i<45;i++)s.step(.1,{});
    assert.equal(w.emplacements[0].hp,100);
    assert.ok(s.drainEvents().some(e=>e.type==='boss-pause' && e.reason==='barricade'));
  }
});

test('a corner waypoint near the HQ does not send the boss back into the same turn',()=>{
  const s=finale('courtyard');
  s.run.world.emplacements.push({id:'cover',kind:'barricade',x:13.2623,y:9.3604,r:.45,hp:190,side:'player'});
  for(let i=0;i<360 && !s.run.result;i++)s.step(.25,{});
  assert.equal(s.run.result?.outcome,'lost');
  const events=s.drainEvents();
  assert.ok(events.some(e=>e.type==='boss-warning' && e.intent==='ram'));
  assert.ok(events.some(e=>e.type==='weapon-hit' && e.targetKind==='base'));
});

test('the gun can resolve a blocked last corner when even turning around leaves no run-up',()=>{
  const s=finale();
  for(const [x,y] of [[15.925,7.441],[18.655,9.135],[15.009,8.049]]){
    s.run.world.emplacements.push({id:String(x),x,y,r:.45,hp:190,kind:'barricade',side:'player'});
  }
  for(let i=0;i<360 && !s.run.result;i++)s.step(.25,{});
  assert.equal(s.run.result?.outcome,'lost');
  assert.ok(s.drainEvents().some(e=>e.type==='weapon-hit' && e.targetId==='base' && e.weaponType==='cannon'));
});

test('the tank cannot take full ram damage without a run-up, even if it camps at the nose',()=>{
  const s=finale(),w=s.run.world;
  Object.assign(w.player,{x:w.base.x,y:3.75});
  let predicted;
  for(let i=0;i<180;i++){
    s.step(1/60,{});
    const b=w.enemies[0];
    if(b.bossPhase==='warning')predicted=b.threat.tankDamage;
  }
  assert.equal(w.player.hp,90);
  assert.equal(predicted,0);
  assert.ok(s.drainEvents().some(e=>e.type==='boss-pause'&&e.reason==='player'));
});

test('gun sight warns when dodging would uncover a lethal line to HQ and respects cover',()=>{
  const s=finale(),w=s.run.world;
  const {x,y}=w.base;
  // Isolate the marked shot before a ram brings the far corners into view.
  w.queue=[];
  w.enemies=[enemy({id:'B',type:'boss',x,y:y-7,r:.7,hp:1800,maxHp:1800,
    angle:Math.PI/2,bodyAngle:Math.PI/2,cooldown:0,bossPhase:'move'})];
  Object.assign(w.player,{x,y:y-1.5});
  for(let i=0;i<360&&!w.enemies[0]?.gunLock;i++)s.step(1/60,{});
  // The barrel has already committed. A fresh lethal opportunity must not redirect it.
  w.base.hp=14;
  s.step(1/60,{});
  const b=w.enemies[0],message=()=>signalText(s.view()).join(' ');
  assert.ok(b.gunLock);
  assert.match(message(),/штаб падёт.*14/i);
  assert.ok(b.gunLock.end.y>=y-w.base.h/2);
  w.player.alive=false;w.player.hp=0;w.player.respawn=3;s.step(1/60,{});
  assert.match(message(),/штаб падёт/i);
  assert.doesNotMatch(message(),/перехват/i);
  w.wrecks.push({id:'hull',kind:'wreck',x,y:y-1.6,r:.45,hp:45});
  s.step(1/60,{});
  assert.doesNotMatch(message(),/штаб падёт/i);
  assert.ok(b.gunLock.end.y<y-2);
});

for(const arenaId of ['fork','courtyard']) {
  test(arenaId+' has a usable entrance behind three legal barricades',()=>{
    const s=finale(arenaId);
    Object.assign(s.run,{phase:'prep',scrap:30,upgradeChosen:true});
    const center=s.simulation.geometry.arena.gates.east.y;
    for(const y of [center-1.44,center,center+1.44]){
      const x=27.45;
      const wreck={kind:'wreck',id:'w'+y,type:'medium',r:.45,x,y,hp:45};
      assert.equal(s.simulation.geometry.inGate(x,wreck.y),false);
      assert.ok(s.simulation.geometry.positionFree(s.run,wreck,x,wreck.y));
      s.run.world.wrecks.push(wreck);
      s.action('workshop',{command:{type:'build',kind:'barricade',wreckId:wreck.id}});
    }
    const w=s.run.world;assert.equal(w.emplacements.length,3);
    s.action('start-wave');
    for(let i=0;i<100&&!w.enemies.some(e=>e.type==='boss');i++)s.step(.1,{});
    const boss=w.enemies.find(e=>e.type==='boss');
    assert.ok(boss,'boss must find a free position inside the gate');
    assert.ok(s.simulation.geometry.positionFree(s.run,boss,boss.x,boss.y));
    for(let i=0;i<900&&!s.run.result;i++)s.step(.1,{});
    assert.ok(s.run.result);
  });
}

test('final preparation only lists available defenses and sufficient repairs',()=>{
  const s=imminent(74);
  Object.assign(s.run,{phase:'prep',repairAvailable:20,scrap:0});
  const message=()=>dockContent(s.view(),'ready','',false);
  assert.doesNotMatch(message(),/мины|ремонт \+/i);
  assert.match(message(),/перехват/i);
  s.run.scrap=1;
  assert.match(message(),/17 HP.*перехват/is);
  s.run.scrap=4;
  assert.match(message(),/ремонт \+20/i);
});

test('the cannon never signals a shot it will cancel when the charge starts',()=>{
  const s=finale('courtyard'),w=s.run.world;
  Object.assign(w.player,{x:13.942,y:8.765});
  w.base.hp=74;
  let warnings=0;
  for(let i=0;i<1200&&!s.run.result;i++){
    s.step(1/60,{});
    const boss=w.enemies.find(e=>e.type==='boss');
    if(boss?.bossPhase!=='warning')continue;
    warnings++;
    if(boss.gunLock)assert.ok(boss.gunLock.time<=boss.phaseTime+1e-8);
    if(boss.threat.baseBehind)assert.doesNotMatch(signalText(s.view())[0],/сойдите/i);
  }
  assert.ok(warnings>60);
});

test('armor that only brings HQ to the lethal threshold is not presented as a rescue',()=>{
  const s=imminent(45);
  Object.assign(s.run,{phase:'prep',repairAvailable:20,scrap:10});
  const message=dockContent(s.view(),'ready','',false);
  assert.match(message,/46 HP.*перехват/is);
  assert.match(message,/броня \+45 HP \(таран останется смертельным\)/i);
  assert.doesNotMatch(message,/data-action="defend"[^>]*fortify/i);
});

test('plating changes both the ram forecast and the actual intercept at the same fractional threshold',()=>{
  const {battleStatus}=require('../experiments/tank-roguelite/src/ui/level.js');
  for(const hp of [46.75,47]){
    const s=imminent(74),w=s.run.world,b=w.enemies[0],{x,y}=w.base;
    s.run.upgrades.push('plating');
    w.emplacements=[];
    Object.assign(w.player,{x,y:y-1.6,hp});
    Object.assign(b,{bossPhase:'warning',phaseTime:.3,x,y:y-4.4,chargeStart:{x,y:y-4.4},hp:1800});
    s.step(1/60,{});
    assert.equal(b.threat.tankDamage,46.75);
    assert.equal(b.threat.lethalTank,hp===46.75);
    if(hp===47){
      assert.match(signalText(s.view()).join(' '),/46,75 HP.*0,25 HP/);
      assert.match(battleStatus(s.run),/46,75 HP/);
    }
    for(let i=0;i<80&&!s.run.result&&b.bossPhase!=='pause';i++)s.step(1/60,{});
    assert.equal(w.player.alive,hp===47);
    assert.equal(w.base.hp,hp===47?74:0);
    if(hp===47) assert.equal(w.player.hp,.25);
  }
});

test('a boss ram forecast caps damage at the last HP of the outer layer',()=>{
  const s=imminent(74),w=s.run.world,b=w.enemies[0],{x,y}=w.base;
  w.emplacements=[{id:'wall',kind:'barricade',side:'player',x,y:y-1.6,r:.45,hp:231.3,maxHp:380,upgrades:['barrier-armor']}];
  Object.assign(b,{bossPhase:'warning',phaseTime:.3,x,y:y-4.4,chargeStart:{x,y:y-4.4},hp:1800});
  s.step(1/60,{});
  assert.ok(Math.abs(b.threat.damage-41.3)<1e-8);
  assert.match(signalText(s.view()).join(' '),/Баррикада потеряет 41,3 HP/);
  for(let i=0;i<80&&b.bossPhase!=='pause';i++)s.step(1/60,{});
  assert.equal(w.emplacements[0].hp,190);
  assert.equal(w.base.hp,74);
});
