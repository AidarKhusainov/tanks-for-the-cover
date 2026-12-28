'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {diagnosticSession} = require('./roguelite-fixtures.cjs');
const {makeRun, makeGeometry, enemy, advance} = require('./roguelite-battle-utils.cjs');
const {planWave} = require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {fireWeapon} = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const {signalText} = require('../experiments/tank-roguelite/src/ui/signals.js');

function wave(n, seed=1, arenaId='fork') {
  const s=diagnosticSession({arenaId}), r=s.run;
  Object.assign(r,{seed,wave:n,phase:'battle',choices:{}});
  Object.assign(r.world,{enemies:[],queue:planWave(r).queue});
  return s;
}

test('live vanguard precedes every heavy at the actual gate, including both carrier types and the boss',()=>{
  const gates=new Set();
  for(const arena of ['fork','courtyard']){
    const s=diagnosticSession({arenaId:arena});
    for(const seed of [1,2,7,10,42,696]) for(const n of [2,4,6,7,9,15]){
      const {run:r}=s, w=r.world;
      Object.assign(r,{seed,wave:n,phase:'battle',choices:{}});
      Object.assign(w,{enemies:[],projectiles:[],waveTime:0,queue:planWave(r).queue});
      const planned=w.queue.filter(q=>['boss','heavy'].includes(q.type));
      for(let i=0;i<85 && w.queue.some(q=>planned.includes(q));i++) s.step(.1);
      for(const item of planned){
        gates.add(item.lane);
        const lead=w.enemies.find(e=>e.id===item.id);
        assert.ok(lead,arena+' wave '+n);
        const guard=w.enemies.findLast(e=>e.columnId===item.id && e.enteredAt<lead.enteredAt && e.alive);
        assert.ok(guard,arena+' wave '+n+' '+item.id);
        assert.equal(guard.leaderId,lead.id);
        assert.ok(lead.enteredAt-guard.enteredAt<1.6);
        assert.ok(Math.hypot(guard.x-lead.x,guard.y-lead.y)>=guard.r+lead.r-1e-6);
      }
    }
  }
  assert.equal(gates.size,3);
});

test('a delayed gate cannot release a burst or count a dead vanguard as live cover',()=>{
  for(const lost of [false,true]){
    const s=wave(15), w=s.run.world, g=s.simulation.geometry, free=g.positionFree;
    g.positionFree=(...args)=>w.waveTime>=6 && free(...args);
    for(let i=0;i<59;i++)s.step(.1);
    assert.equal(w.enemies.length,0);
    s.step(.2);
    assert.equal(w.enemies.length,2);
    assert.deepEqual(w.enemies.map(e=>e.entryLane),['east','west']);
    for(let i=0;i<40;i++)s.step(.1);
    const guards=w.enemies.filter(e=>e.columnId);
    assert.equal(guards.length,2);
    if(lost)for(const e of guards)e.alive=false;
    for(let i=0;i<10;i++)s.step(.1);
    assert.equal(w.enemies.some(e=>e.type==='boss'),!lost);
    for(let i=0;i<10;i++)s.step(.1);
    const b=w.enemies.find(e=>e.type==='boss');
    assert.ok(b);
    assert.equal(w.enemies.length,lost?5:7);
    assert.equal(w.queue.length,1);
    assert.ok(Math.abs(w.queue[0].at-b.enteredAt-5)<1e-6);
  }
});

test('the breach preview follows a heavy behind a screen',()=>{
  const s=wave(4),w=s.run.world;
  w.wrecks=[{id:'gate-block',kind:'wreck',r:.75,x:15,y:6.8,hp:50}];
  const path=s.simulation.geometry.previewPaths(s.run,planWave(s.run)).find(p=>p.lane==='north');
  assert.deepEqual(w.queue.filter(e=>e.lane==='north').map(e=>e.type),['light','medium','heavy']);
  assert.equal(path.targetId,'gate-block');
  assert.equal(path.decision,'breach');
});

function scene(...units) {
  const r=makeRun(), g=makeGeometry(), w=r.world, events=[];
  w.enemies=units.map((unit,i)=>enemy({id:'u'+i,groupId:'one',entryLane:'west',x:10,y:12,angle:0,bodyAngle:0,cooldown:0,...unit}));
  return {r,g,w,events,step:t=>advance(r,t,g,{},events)};
}
test('light flankers split, one attacker maintains the advance, then survivors take over',()=>{
  const {w,step}=scene({type:'light',y:11},{type:'light',y:13},{type:'medium',x:9});
  Object.assign(w.player,{x:6,y:12});
  step(.8);
  const [a,b,c]=w.enemies;
  assert.ok(a.y<11 && b.y>13);
  assert.ok(c.x>9);
  c.alive=false;
  step(.2);
  assert.ok(!a.pressure || !b.pressure);
  w.player.alive=false;w.player.respawn=4;
  const previous=a.x+b.x;
  step(1);
  assert.ok(a.x+b.x>previous+1);
});

test('a medium screens a threatened heavy, answers its attacker and clears the firing lane',()=>{
  const {w,step,events}=scene({type:'medium',x:12,y:12.8},{type:'heavy'});
  const [guard,heavy]=w.enemies;
  Object.assign(w.player,{x:17,y:12});
  heavy.lastAttackSource={mountId:'player',weaponType:'cannon',at:0,side:'player'};
  step(1.3);
  assert.equal(guard.leaderId,heavy.id);
  assert.ok(Math.abs(guard.y-12)<.45);
  assert.ok(events.some(e=>e.mountId===guard.id && e.targetId==='player'));
  w.base.x=16; w.player.y=20;
  step(1.5);
  assert.ok(Math.abs(guard.y-12)>.45);
  assert.ok(w.base.hp<170);
});

test('a flame carrier signals a delayed fixed sprint, cannot ram or run through mines',()=>{
  const {w,r,step,events}=scene({type:'heavy',weaponType:'flame',carrier:true});
  const h=w.enemies[0];
  Object.assign(w.player,{x:17,y:12});
  h.lastAttackSource={mountId:'player',weaponType:'cannon',at:0,side:'player'};
  step(.25);
  assert.ok(!h.sprint);
  step(.3);
  assert.ok(h.sprint);
  assert.ok(signalText({run:r}).some(t=>t.includes('РАЗГОН')));
  const {x,y}=h, end={...h.sprint.end};
  w.player.y+=3;
  w.mines.push({id:'m',kind:'mine',x:x+2,y,r:.3,charges:1,damage:12});
  step(2);
  assert.ok(h.x>x+3 && h.x<=end.x+.5);
  assert.ok(Math.abs(h.y-y)<.05);
  assert.equal(h.hp,68);
  assert.equal(w.player.hp,90);
  assert.equal(events.filter(e=>e.type==='sprint-warning').length,1);
});

test('no sprint into an occupied corridor or towards an unseen shooter',()=>{
  for(const kind of ['wall','ally']){
    const {w,g,step,events}=scene({type:'heavy',weaponType:'flame',carrier:true});
    const h=w.enemies[0];
    Object.assign(w.player,{x:17,y:12});
    h.lastAttackSource={mountId:'player',weaponType:'cannon',at:0,side:'player'};
    if(kind==='wall')g.arena.walls.push({x:13,y:12,w:1,h:2});
    else w.enemies.push(enemy({id:'other',type:'medium',x:12,y:12,speed:0}));
    step(1.5);
    assert.ok(!events.some(e=>e.type==='sprint-warning'));
  }
});

test('a Tesla carrier uses the nearest legal chain to finish HQ through a field gun',()=>{
  const {w,step}=scene({type:'heavy',weaponType:'tesla',carrier:true,x:22});
  w.base.hp=18;
  w.emplacements.push({id:'gun',side:'player',kind:'point',x:27,y:12,hp:100,r:.45});
  Object.assign(w.player,{x:22,y:15});
  w.enemies[0].attackedAt=0;
  step(.25);
  assert.equal(w.base.hp,0);
  assert.equal(w.player.hp,90);
});

test('a flame cone covers two targets even when aiming at either centre would miss the other',()=>{
  const {w,step}=scene({type:'heavy',weaponType:'flame',carrier:true,x:27,y:12,angle:0});
  Object.assign(w.player,{x:29,y:14.1});
  step(.35);
  assert.ok(w.base.hp<170 && w.player.hp<90);
});

test('a clear incoming allied hit makes the next HQ shot decisive, a blocked shell does not',()=>{
  for(const blocked of [true,false]){
    const {r,w,g,step}=scene({type:'light',x:25,y:12},{type:'medium',x:27,y:9,cooldown:0});
    w.base.hp=23;
    Object.assign(w.player,{x:25,y:15});
    fireWeapon(r,w.enemies[1],w.base,g,()=>{});
    if(blocked)w.wrecks.push({id:'shield',kind:'wreck',x:28,y:10,hp:40,r:.5});
    step(.3);
    assert.equal(w.base.hp===0,!blocked);
  }
});

test('a blocked player leaves a lethal HQ shot that stays locked through a phase change and reappearance',()=>{
  const {w,step,events}=scene({type:'boss',x:24,r:.7,hp:1201,maxHp:1800,bossPhase:'move',firedBeforeRam:true});
  const b=w.enemies[0];
  w.base.hp=14;
  Object.assign(w.player,{x:24,y:16});
  w.wrecks.push({id:'cover',kind:'wreck',x:24,y:14,r:.5,hp:45});
  step(.1);
  assert.equal(b.gunLock?.kind,'base');
  w.wrecks=[];
  b.hp=599;
  step(1);
  assert.equal(w.base.hp,0);
  assert.equal(events.filter(e=>e.type==='boss-warning').length,0);
});

test('a moving ally can cut off a warned sprint without being hit or pushed',()=>{
  const {w,step,events}=scene({type:'heavy',weaponType:'flame',carrier:true});
  const h=w.enemies[0];
  Object.assign(w.player,{x:17,y:12});
  h.lastAttackSource={mountId:'player',weaponType:'cannon',at:0,side:'player'};
  step(.5);
  assert.ok(h.sprint);
  const x=h.x;
  w.enemies.push(enemy({id:'cut',type:'medium',x:x+2,y:h.y,speed:0}));
  step(1.2);
  assert.ok(!h.sprint && h.x<=x+1.1+1e-6);
  assert.equal(w.enemies[1].hp,80);
  assert.equal(events.filter(e=>e.type==='sprint-warning').length,1);
});

test('a live heavy formation reacts to the observed weapon, giving Tesla and flame room',()=>{
  for(const weaponType of ['tesla','flame']){
    const {w,step}=scene({type:'medium',x:11},{type:'heavy',x:10,y:12.5});
    Object.assign(w.player,{x:16,y:14});
    const [guard,h]=w.enemies;
    h.lastAttackSource={mountId:'player',weaponType,at:0,side:'player'};
    const gap=()=>Math.hypot(guard.x-h.x,guard.y-h.y);
    step(.25);
    const before=gap();
    step(1.25);
    assert.ok(gap()>before+.5,weaponType);
  }
});

test('a sapper puts a reported field on the active breakthrough ahead of a side field',()=>{
  const {w,r,g,step,events}=scene({type:'heavy',x:9,speed:0},{type:'sapper',x:10,speed:.7,fields:['side','main'],weaponType:null});
  r.wave=6;
  w.mines=['side','main'].map((id,i)=>({id,kind:'mine',x:i?12.4:10,y:i?12:14,r:.85,charges:3,damage:70}));
  step(3);
  assert.equal(events.find(e=>e.type==='sapper-cleared')?.mineId,'main');
});

test('a surviving light continues the assault when the defender tries to lure it away',()=>{
  const {w,step}=scene({type:'light',x:20});
  Object.assign(w.player,{x:16,y:12});
  step(1);
  assert.ok(w.enemies[0].x>21);
});

test('an almost aligned boss uses the faster lethal cannon instead of marking a new ram',()=>{
  const {w,step,events}=scene({type:'boss',x:24,r:.7,hp:1200,maxHp:1800,bossPhase:'move',angle:.25});
  w.base.hp=14;
  step(1.2);
  assert.equal(w.base.hp,0);
  assert.ok(!events.some(e=>e.type==='boss-warning'));
});

test('the boss compares impact times for HQ shots only while its gun is free to target HQ',()=>{
  for(const visible of [false,true])for(const hp of [14,90]){
    const {w,step,events}=scene({type:'boss',x:24,r:.7,hp:1800,maxHp:1800,bossPhase:'move',firedBeforeRam:true,angle:Math.PI/2});
    Object.assign(w.player,{x:24,y:visible?16:21});
    w.base.hp=hp;
    step(2.4);
    const first=events.find(e=>e.type==='boss-warning'||e.type==='boss-aim');
    assert.equal(first?.intent||first?.targetId,!visible&&hp===14?'base':'ram');
    assert.equal(w.base.hp,0);
  }
});

test('the medium still screens its flame carrier beyond sprint range or during cooldown',()=>{
  for(const x of [17,19.8]){
    const {w,step}=scene({type:'medium',x:12,y:12.8},{type:'heavy',weaponType:'flame',sprintReady:x===17?8:0});
    const [guard,heavy]=w.enemies;
    Object.assign(w.player,{x,y:12});
    heavy.lastAttackSource={mountId:'player',weaponType:'cannon',at:0,side:'player'};
    step(1.3);
    assert.ok(Math.abs(guard.y-12)<.45);
    assert.equal(guard.intent,'screen');
  }
});

test('after a long blockage even the rear of a column leaves the gate one at a time',()=>{
  for(const n of [1,7]){
    const s=wave(n),w=s.run.world,g=s.simulation.geometry,free=g.positionFree;
    const lane=w.queue[0].lane;
    const expected=w.queue.filter(q=>q.lane===lane),order=expected.map(q=>q.id);
    g.positionFree=(...args)=>w.waveTime>=9 && free(...args);
    for(let i=0;i<145;i++)s.step(.1);
    const group=w.enemies.filter(e=>e.entryLane===lane);
    assert.deepEqual(group.map(e=>e.id),order);
    for(let i=1;i<group.length;i++)assert.ok(group[i].enteredAt-group[i-1].enteredAt>=expected[i].gap-1e-8);
  }
});

test('a visible mine just beyond the next step leaves time for a clear bypass',()=>{
  for(const type of ['light','medium']){
    const {w,step}=scene({type,hp:type==='light'?30:65});
    const unit=w.enemies[0];
    w.mines.push({id:'m',kind:'mine',x:13.8,y:12,r:.85,charges:3,damage:70});
    step(6);
    assert.ok(unit.alive && unit.x>14,type);
    assert.equal(w.mines[0].charges,3);
  }
});

test('forecasting an incoming shell uses remaining boss armour without spending the live plate',()=>{
  for(const hp of [14,90]){
    const {w,r,g,step,events}=scene({type:'boss',x:24,r:.7,hp:20,maxHp:1800,bossPhase:'move',firedBeforeRam:true,
      angle:Math.PI/2,bodyAngle:Math.PI/2,plates:{front:420,left:170,right:170}});
    const boss=w.enemies[0];
    Object.assign(w.player,{x:24,y:16});
    w.base.hp=hp;
    fireWeapon(r,w.player,boss,g,()=>{});
    // The shell keeps its original bearing. Move the shooter out of sight so
    // that choosing between a lethal HQ shot and a ram is still meaningful.
    w.player.y=21;
    step(.05);
    assert.equal(boss.plates.front,420);
    assert.equal(boss.plateHitAt,undefined);
    step(2.35);
    const first=events.find(e=>e.type==='boss-warning'||e.type==='boss-aim');
    assert.equal(first?.intent||first?.targetId,hp===14?'base':'ram');
    assert.ok(Math.abs(boss.hp-17.6)<1e-6);
    assert.equal(w.base.hp,0);
  }
});

for(const cooldown of [0,.4])test(`two mediums caught in one cone maintain pressure on HQ (reload ${cooldown})`,()=>{
  const {w,r,g,events}=scene(...[11,13].map(y=>({type:'medium',x:25,y,hp:65,maxHp:65,cooldown})));
  Object.assign(w.player,{x:22,y:12});
  r.weapons[w.player.weaponId].type='flame';
  advance(r,1.3,g,{fire:true,aimX:25,aimY:12},events);
  assert.ok(w.base.hp<170,'at least one gun must keep hitting HQ');
  if(cooldown)assert.ok(events.some(e=>e.type==='weapon-hit' && e.targetId==='player'));
});

test('the mobile wing takes over HQ pressure during a sapper call',()=>{
  const {w,step}=scene({type:'heavy',radio:{left:2,fields:['mine']}},{type:'medium',x:25,y:13});
  w.time=.5;
  w.enemies[1].lastAttackSource={mountId:'player',weaponType:'flame',at:.4};
  w.enemies[1].attackedAt=.4;
  Object.assign(w.player,{x:25,y:16});
  w.mines.push({id:'mine',x:12,y:12,r:.85,charges:3});
  const wing=w.enemies[1];
  step(.5);
  assert.equal(wing.onPoint,true);
  assert.ok(w.base.hp<170);
});

test('return fire waits for recognition, including a shot on the move and repeated hits',()=>{
  for(const type of ['medium','heavy']){
    const {w,r,g,events}=scene({type,angle:Math.PI/2});
    const unit=w.enemies[0];
    Object.assign(w.player,{x:10,y:15,angle:-Math.PI/2});
    r.weapons[w.player.weaponId].type='flame';
    const input={fire:true,aimX:10,aimY:12};
    advance(r,.3,g,input,events);
    assert.ok(!events.some(e=>e.type==='shot' && e.mountId===unit.id),type);
    assert.ok(unit.x>10);
    advance(r,1.1,g,input,events);
    assert.ok(w.player.hp<90,type);
  }
});

test('a noticed shell cannot trigger instant retaliation, even when the shooter is aligned',()=>{
  for(const type of ['medium','heavy']){
    const {w,r,g,step,events}=scene({type,angle:Math.PI/2});
    Object.assign(w.player,{x:10,y:16});
    fireWeapon(r,w.player,w.enemies[0],g,()=>{});
    step(.3);
    assert.equal(events.filter(e=>e.type==='shot').length,0,type);
    step(1.25);
    assert.ok(w.player.hp<90,type);
  }
});

test('a fresh side turret hit has a reaction delay and cannot draw fire through cover',()=>{
  for(const hidden of [false,true]){
    const {w,g,step,events}=scene({type:'medium',angle:Math.PI/2});
    const turret={kind:'point',side:'player',id:'post',hp:100,r:.45,x:10,y:16,lastFiredAt:0};
    w.emplacements.push(turret);
    w.enemies[0].lastAttackSource={mountId:turret.id,weaponType:'cannon',at:0};
    step(.3);
    assert.equal(events.filter(e=>e.type==='shot').length,0);
    if(hidden)g.arena.walls.push({x:10,y:14,w:4,h:.5});
    step(.6);
    assert.equal(turret.hp<100,!hidden);
  }
});

function supportedSapper(){
  const s=scene({type:'heavy',x:13,y:10},{type:'medium',x:10.85,y:13.6},
    {type:'sapper',x:10,y:12,r:.45,hp:135,maxHp:135,fields:['mine'],speed:.7,weaponType:null});
  const {w,r}=s;
  r.wave=6;
  w.sapperCalls=['west'];
  w.mines.push({id:'mine',kind:'mine',x:11.35,y:12,r:.85,charges:3,damage:70});
  Object.assign(w.player,{x:10,y:18});
  const [lead,guard,sapper]=w.enemies;
  sapper.lastAttackSource={mountId:'player',weaponType:'cannon',at:0};
  return {...s,lead,guard,sapper};
}

test('one escort physically shields a working sapper, while the column advances',()=>{
  const {w,r,g,guard,sapper,lead,step,events}=supportedSapper();
  step(.25);
  assert.notEqual(guard.intent,'screen');
  step(1.05);
  assert.equal(guard.supportId,sapper.id);
  assert.ok(lead.x>13.5);
  assert.equal(w.mines[0].charges,2);
  assert.ok(events.some(e=>e.type==='weapon-hit' && e.mountId===guard.id && e.targetId==='player'));
  fireWeapon(r,w.player,sapper,g,()=>{});
  step(.28);
  assert.ok(guard.hp<80,'a real hull intercepts the shell');
  assert.equal(sapper.hp,90);
  sapper.alive=false;
  step(.1);
  assert.ok(!guard.supportId);
  assert.notEqual(guard.intent,'screen');
});

test('a sapper guard leaves a hidden shooter alone and does not replace the only attacker',()=>{
  const {w,guard,lead,step,g}=supportedSapper();
  g.arena.walls.push({x:10,y:16,w:6,h:.5});
  step(.65);
  assert.equal(w.player.hp,90);
  assert.notEqual(guard.intent,'screen');
  lead.alive=false;
  g.arena.walls=[];
  step(.2);
  assert.ok(guard.onPoint && !guard.supportId);
  const x=guard.x;
  step(.6);
  assert.ok(guard.x>x);
});

test('a real vanguard cannot hide the barricade announced for the boss opening ram',()=>{
  for(const arena of ['fork','courtyard']){
    const s=wave(15,1,arena), w=s.run.world;
    const block={id:'defence',kind:'barricade',x:24,y:10.67,r:.45,hp:190,side:'player'};
    w.emplacements.push(block);
    assert.equal(s.simulation.geometry.previewPaths(s.run,planWave(s.run)).find(p=>p.type==='boss').targetId,block.id);
    for(let i=0;i<900 && block.hp>100;i++)s.step(1/60);
    assert.equal(s.drainEvents().find(e=>e.type==='boss-warning')?.intent,'breach',arena);
    assert.ok(block.hp<=100,arena);
  }
});


test('a carrier with room to bypass a visible mine does not sprint into it',()=>{
  const {w,step,events}=scene({type:'heavy',weaponType:'flame',carrier:true,hp:65});
  const h=w.enemies[0];
  Object.assign(w.player,{x:17,y:12});
  h.lastAttackSource={mountId:'player',weaponType:'cannon',at:0,side:'player'};
  w.mines.push({id:'m',kind:'mine',x:13,y:12,r:.85,charges:3,damage:70});
  step(.55);
  assert.ok(!events.some(e=>e.type==='sprint-warning'));
  step(6);
  assert.ok(h.hp>0 && h.x>13);
  assert.equal(w.mines[0].charges,3);
});

test('the opening breach cannot extend beyond the normal charge length',()=>{
  const s=wave(15,6),w=s.run.world;
  w.emplacements.push({id:'defence',kind:'barricade',x:18,y:10.5+10.5/27,r:.45,hp:190,side:'player'});
  for(let i=0;i<900;i++){
    s.step(1/60);
    for(const e of w.enemies)if(e.type!=='boss')e.alive=false;
  }
  const attacks=s.drainEvents().filter(e=>e.type==='boss-warning');
  assert.ok(attacks.length);
  for(const a of attacks)assert.ok(Math.hypot(a.x-a.endX,a.y-a.endY)<=8+1e-6);
});

test('unengaged trophy carriers use a reachable passing shot without chasing the tank',()=>{
  for(const weaponType of ['flame','tesla']){
    const {w,step}=scene({type:'heavy',weaponType,carrier:true,hp:125});
    Object.assign(w.player,{x:12,y:14,angle:Math.PI/2});
    step(2);
    assert.ok(w.player.hp<90 && w.enemies[0].x>11,weaponType);
  }
});

test('a previously unseen long shot cannot cause an instant tactical dodge',()=>{
  const {w,r,g,step}=scene({type:'medium',x:9.5,y:12.32,bodyAngle:Math.PI/2});
  Object.assign(w.player,{x:2,y:12});
  fireWeapon(r,w.player,{x:10,y:12},g,()=>{});
  step(.2);
  assert.ok(!w.enemies[0].dodge);
});


test('journal records the actual entry inside a long browser frame',()=>{
  const s=wave(2);
  for(let i=0;i<14;i++)s.step(.2);
  const arrivals=s.drainEvents().filter(e=>e.type==='enemy-spawned');
  assert.equal(arrivals.length,3);
  for(const a of arrivals){
    const actor=s.run.world.enemies.find(e=>e.id===a.enemyId);
    assert.equal(a.waveTime,actor.enteredAt);
    assert.ok(Math.abs(a.battleTime-actor.enteredAt)<1e-6);
  }
});

test('the rendered gun lock warns when moving would expose a lethal shot on HQ',()=>{
  const {drawBattleSignals}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const {w,r,g}=scene({type:'boss',x:24,r:.7,hp:1800,maxHp:1800});
  w.base.hp=14;
  w.enemies[0].gunLock={intercept:true,behind:'base',end:{x:29,y:12}};
  const labels=[];
  const ctx=new Proxy({measureText:()=>({width:4}),fillText:text=>labels.push(text)},
    {get:(target,key)=>target[key]||(()=>{})});
  drawBattleSignals(ctx,{run:r,arena:g.arena});
  assert.ok(labels.some(label=>/штаб/i.test(label) && /14/.test(label)));
  labels.length=0;
  w.base.hp=15;
  drawBattleSignals(ctx,{run:r,arena:g.arena});
  assert.equal(labels.some(label=>/штаб/i.test(label)),false);
});

test('a player behind a wall cannot bias the choice between two Tesla paths',()=>{
  function aimingAt(y){
    const {r,w,g,step}=scene({type:'heavy',weaponType:'tesla',carrier:true});
    g.arena.walls.push({x:12,y:12,w:.5,h:1});
    Object.assign(w.player,{x:14,y});
    for(const row of [9,15])w.emplacements.push({id:'gun'+row,side:'player',kind:'point',x:14,y:row,hp:100,r:.45});
    assert.ok(!g.visible(r,w.enemies[0],w.player));
    step(.05);
    const heading=w.enemies[0].angle;
    step(.45);
    assert.ok(w.emplacements[0].hp<100);
    assert.equal(w.player.hp<90,y<12,'a real jump still reaches the nearest defender');
    return heading;
  }
  assert.equal(aimingAt(11.5),aimingAt(12.5));
});

test('simultaneous player and turret hits start independent reaction clocks',()=>{
  for(const type of ['light','medium','heavy']){
    const {w,r,g,events,step}=scene({type,hp:type==='heavy'?125:65,angle:Math.PI/2});
    const unit=w.enemies[0];
    Object.assign(w.player,{x:10,y:15,angle:-Math.PI/2});
    r.weapons[w.player.weaponId].type='flame';
    w.emplacements.push({id:'side',kind:'point',side:'player',r:.45,hp:100,x:8,y:12,targetId:unit.id,weaponId:'gun',retargetTime:0});
    r.weapons.gun={id:'gun',type:'flame',upgrades:[]};
    advance(r,.3,g,{fire:true,aimX:10,aimY:12},events);
    assert.ok(!events.some(e=>e.type==='shot' && e.mountId===unit.id),type);
    assert.ok(unit.contacts.player && unit.contacts.side);
    assert.equal(unit.contacts.player.since,unit.contacts.side.since);
    step(.9);
    assert.ok(events.some(e=>e.type==='shot' && e.mountId===unit.id),type);
  }
});

test('a flanker caught in a flame cone makes room for the advancing driver',()=>{
  const {w,r,g,step,events}=scene({type:'light',hp:30,maxHp:30},{type:'medium',x:9,hp:65,maxHp:65});
  const [light,driver]=w.enemies;
  Object.assign(w.player,{x:13,y:12,angle:Math.PI});
  r.weapons[w.player.weaponId].type='flame';
  fireWeapon(r,w.player,light,g,()=>{});
  step(.5);
  const position={x:light.x,y:light.y};
  step(1.7);
  assert.ok(Math.hypot(light.x-w.player.x,light.y-w.player.y)>3.8);
  assert.ok(Math.abs(light.y-position.y)>1 && driver.x>10.25);
  assert.ok(!events.some(e=>e.type==='group-stuck'));
  step(1);
  assert.ok(!light.pressure);
});

test('a fresh sapper call cannot preempt a lethal attack through mines',()=>{
  for(const type of ['light','medium','heavy']){
    const {w,r,events,step}=scene({type,x:25,hp:65});
    r.wave=6;
    w.base.hp=9;
    w.mines=[26.7,28.5].map(x=>({id:'mine'+x,kind:'mine',x,y:12,r:.85,charges:3,damage:70}));
    step(.5);
    assert.equal(w.base.hp,0,type);
    assert.ok(!events.some(e=>e.type==='sapper-call'));
  }
});

test('a lone attacker on either arena takes the lethal shot before calling support',()=>{
  for(const arena of ['fork','courtyard'])for(const hp of [9,170]){
    const s=wave(6,1,arena), w=s.run.world;
    w.queue=[];
    w.enemies=[enemy({type:'medium',groupId:'pressure',entryLane:'north',x:15,y:6,angle:Math.PI/2,cooldown:0})];
    w.base.hp=hp;
    w.mines=[7.55,9.45].map(y=>({id:'mine'+y,kind:'mine',x:15,y,r:.85,charges:3,damage:70}));
    for(let i=0;i<5;i++)s.step(.1);
    const events=s.drainEvents();
    assert.equal(events.some(e=>e.type==='sapper-call'),hp>9,arena);
    assert.equal(w.base.hp,hp>9?hp:0);
  }
});

test('after a distraction a clear player shot still beats a lethal HQ shot; the marked point cannot follow a dodge',()=>{
  const {w,step,events}=scene({type:'boss',x:27.3,r:.7,hp:1201,maxHp:1800,bossPhase:'move',
    firedBeforeRam:true,angle:Math.PI/2});
  const b=w.enemies[0];
  w.base.hp=14;
  Object.assign(w.player,{x:27.3,y:16});
  step(.1);
  assert.equal(b.gunLock?.kind,'player');
  w.player.x=20;
  b.hp=599;
  step(.7);
  assert.deepEqual(events.filter(e=>e.type==='boss-aim').map(e=>e.targetId),['player']);
  assert.equal(events.filter(e=>e.type==='shot').length,1);
  assert.equal(w.base.hp,14);
  assert.equal(w.player.hp,90);
  assert.equal(events.filter(e=>e.type==='boss-warning').length,0);
});

test('the moving boss reacquires the player after reloading without a second diversion',()=>{
  const {w,step,events}=scene({type:'boss',x:8,r:.7,hp:1201,maxHp:1800,bossPhase:'move',
    waypoint:{x:20,y:12},angle:Math.PI/2});
  Object.assign(w.player,{x:8,y:16});
  step(5.5);
  assert.deepEqual(events.filter(e=>e.type==='boss-aim').map(e=>e.targetId),['player','player']);
  assert.equal(events.filter(e=>e.type==='shot').length,2);
  assert.equal(w.player.hp,62);
  assert.ok(w.enemies[0].x>12);
  assert.equal(events.filter(e=>e.type==='boss-warning').length,0);
});

test('a visible player cannot park the last-stage boss at the HQ when it has room for another run-up',()=>{
  const {w,step,events}=scene({type:'boss',x:28,r:.7,hp:500,maxHp:1800,bossPhase:'move',
    firedBeforeRam:true,angle:Math.PI/2});
  Object.assign(w.player,{x:28,y:16});
  step(9);
  assert.equal(events.find(e=>e.type==='boss-aim')?.targetId,'player');
  assert.ok(events.some(e=>e.type==='boss-warning' && e.intent==='ram'));
  assert.equal(w.base.hp,80);
});
