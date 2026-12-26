'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, enemy, makeGeometry, advance } = require('./roguelite-battle-utils.cjs');
const { stepBattle } = require('../experiments/tank-roguelite/src/domain/battle/simulation.js');

function scene() {
  const run = makeRun(); run.wave = 15; run.world.player.x = 20; run.world.player.y = 20;
  run.world.enemies = [enemy({ id: 'boss', type: 'boss', x: 4, y: 12, r: .85, hp: 600, maxHp: 600, cooldown: 0 })];
  return run;
}

test('boss warns, keeps its marked direction and pauses at the end of the lane', () => {
  const run = scene(), events = []; const geometry = makeGeometry();
  advance(run, .2, geometry, {}, events);
  const warning = events.find(e => e.type === 'boss-warning'); assert.ok(warning);
  run.world.player.x = 4; run.world.player.y = 20;
  advance(run, 2.5, geometry, {}, events);
  assert.ok(events.some(e => e.type === 'boss-charge')); assert.ok(events.some(e => e.type === 'boss-pause'));
  assert.ok(Math.abs(run.world.enemies[0].y - 12) < .001);
  assert.ok(run.world.enemies[0].x <= warning.endX + .02);
});

test('a surviving tank stops one charge after one hit; a mine interrupts before contact', () => {
  const run = scene(), events = []; run.world.enemies[0].firedBeforeRam = true; run.world.player.x = 7; run.world.player.y = 12;
  advance(run, 2, makeGeometry(), {}, events);
  assert.ok(run.world.player.hp > 0 && run.world.player.hp < 90);
  assert.equal(events.filter(e => e.type === 'weapon-hit' && e.targetId === 'player').length, 1);
  assert.ok(run.world.enemies[0].x < 7);
  const mined = scene(), mineEvents = []; mined.world.mines.push({ id: 'm', kind: 'mine', x: 6, y: 12, r: .4, charges: 1, damage: 30 });
  advance(mined, 2, makeGeometry(), {}, mineEvents);
  assert.equal(mined.world.enemies[0].hp, 570);
  assert.ok(mineEvents.some(e => e.type === 'boss-pause' && e.reason === 'mine'));
});

test('boss death ends before escort cleanup, while zero HQ wins simultaneous defeat', () => {
  const run = scene(); run.world.bossDefeated = true;
  run.world.enemies.push(enemy({ id: 'escort', x: 28, y: 12, cooldown: 0 }));
  let result = stepBattle(run, 1 / 60, {}, makeGeometry(), () => {});
  assert.equal(result.outcome, 'won'); assert.equal(run.world.projectiles.length, 0); assert.equal(run.world.enemies.length, 0);
  run.world.base.hp = 0; result = stepBattle(run, 1 / 60, {}, makeGeometry(), () => {});
  assert.equal(result.outcome, 'lost');
});

test('destroyed tank frees the marked charge path and a barricade absorbs one impact', () => {
  const run = scene(), events = []; run.world.enemies[0].firedBeforeRam = true; run.world.player.x = 7; run.world.player.y = 12; run.world.player.hp = 10;
  run.world.emplacements.push({ id: 'b', kind: 'barricade', side: 'player', x: 10, y: 12, r: .6, hp: 140, maxHp: 140 });
  advance(run, 2.5, makeGeometry(), {}, events);
  assert.equal(run.world.player.alive, false); assert.ok(run.world.enemies[0].x > 7);
  assert.equal(run.world.emplacements[0].hp, 50);
  assert.equal(events.filter(e => e.type === 'weapon-hit' && e.targetId === 'b').length, 1);
  assert.ok(events.some(e => e.type === 'boss-pause' && e.reason === 'barricade'));
});

test('a simultaneous final projectile collision gives HQ defeat priority over boss death', () => {
  const run = scene(); run.world.enemies[0].hp = 1; run.world.base.hp = 1;
  run.world.projectiles = [
    { id: 'p', x: 3, y: 12, dx: 1, dy: 0, speed: 100, remaining: 3, damage: 50, excludeIds: ['player'], source: { ownerId: 'player', mountId: 'player', weaponId: 'r1:starter', weaponType: 'cannon', side: 'player' } },
    { id: 'e', x: 28, y: 12, dx: 1, dy: 0, speed: 100, remaining: 3, damage: 50, excludeIds: ['escort'], source: { ownerId: 'escort', mountId: 'escort', weaponId: null, weaponType: 'cannon', side: 'enemy' } }
  ];
  const result = stepBattle(run, 1 / 60, {}, makeGeometry(), () => {});
  assert.equal(run.world.bossDefeated, true); assert.equal(result.outcome, 'lost');
});

test('a blocked route follows its first safe corner before charging an obstacle', () => {
  const run = scene(), events = [];
  run.world.emplacements.push({ id: 'barrier', kind: 'barricade', side: 'player', x: 10, y: 12, r: .6, hp: 140 });
  const geometry = makeGeometry({ path: (_run, actor, target) => target.id === 'base' ? null : [{ x: actor.x, y: actor.y }, { x: 4, y: 15 }, { x: 8.5, y: 15 }] });
  // A real corner blocks the direct ram, otherwise the boss takes it.
  geometry.arena.walls.push({x:7,y:12.8,w:1,h:.4});
  advance(run, .1, geometry, {}, events);
  const warning = events.find(e => e.type === 'boss-warning');
  assert.ok(warning); assert.equal(warning.endX, 4); assert.equal(warning.endY, 15);
});

test('a mine beyond a solid wall cannot claim to have interrupted a charge', () => {
  const run = scene(), events = [], boss = run.world.enemies[0];
  boss.bossPhase = 'charge'; boss.chargeDirection = { x: 1, y: 0 }; boss.chargeEnd = { x: 14, y: 12 };
  run.world.mines.push({ id: 'm', kind: 'mine', x: 5.35, y: 12, r: .4, charges: 1, damage: 30 });
  const geometry = makeGeometry({ segmentFree: () => false });
  advance(run, 1 / 60, geometry, {}, events);
  assert.equal(run.world.mines[0].charges, 1);
  assert.ok(events.some(e => e.type === 'boss-pause' && e.reason === 'wall'));
});

for (const arenaId of ['fork', 'courtyard']) {
  test(`real ${arenaId} arena keeps the western charge on the warned segment and stops inside it`, () => {
    const { diagnosticSession } = require('./roguelite-fixtures.cjs');
    const { BATTLE } = require('../experiments/tank-roguelite/src/content/vehicles.js');
    const session = diagnosticSession({ arenaId });
    const { run } = session;
    run.wave = 15;
    run.phase = 'battle';
    run.world.enemies = [];
    // Stay out of the player's decoy range to measure the HQ charge.
    Object.assign(run.world.player, { x: 15, y: 16.5 });
    run.world.queue = [{ id: 'real-boss', at: .1, lane: 'west', type: 'boss', weaponType: 'cannon' }];
    const step = 1 / 60;
    let warning, pause, moves = 0;
    const tolerance = 1e-5;
    for (let frame = 0; frame < 360 && !pause; frame++) {
      const actor = run.world.enemies[0];
      const before = actor?.bossPhase === 'charge' ? { x: actor.x, y: actor.y } : null;
      session.step(step, {});
      for (const event of session.drainEvents()) {
        if (event.type === 'boss-warning') warning = event;
        if (event.type === 'boss-pause') pause = event;
      }
      if (!before) continue;
      const { x, y, endX, endY } = warning;
      const length = Math.hypot(endX - x, endY - y);
      const dx = (endX - x) / length;
      const dy = (endY - y) / length;
      const travelled = (actor.x - x) * dx + (actor.y - y) * dy;
      const sideways = (actor.y - y) * dx - (actor.x - x) * dy;
      const stepDistance = Math.hypot(actor.x - before.x, actor.y - before.y);
      assert.ok(Math.abs(sideways) < tolerance, `boss left the marked line by ${sideways}`);
      assert.ok(travelled <= length + tolerance, `boss passed the marked endpoint by ${travelled - length}`);
      assert.ok(stepDistance <= BATTLE.boss.chargeSpeed * step + tolerance);
      if (stepDistance > tolerance) moves++;
    }
    assert.ok(warning && pause && moves > 0);
    assert.ok(['wall', 'lane-end'].includes(pause.reason));
  });
}

test('the marked recovery window doubles weapon hits only on the stopped boss', () => {
  const {applyDamage} = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const {signalText} = require('../experiments/tank-roguelite/src/ui/signals.js');
  const run = scene(), boss = run.world.enemies[0], geometry = makeGeometry();
  const attack = {side: 'player', mountId: 'player', weaponType: 'flame'};
  const hit = (target, source) => applyDamage(run, target, 10, source, geometry, () => {});
  for (const phase of ['move', 'warning', 'charge', 'pause']) {
    boss.bossPhase = phase;
    boss.phaseTime = 2.4;
    assert.equal(hit(boss, attack), phase === 'pause' ? 20 : 10);
    assert.equal(signalText({run}).some(text => text.includes('×2')), phase === 'pause');
  }
  assert.equal(hit(boss, {...attack, mountId: 'turret', weaponType: 'tesla'}), 20);
  assert.equal(hit(boss, {...attack, weaponType: 'mine'}), 10);
  assert.equal(hit(enemy({bossPhase: 'pause'}), attack), 10);
});

test('camouflaged mines surprise the boss but the player still sees where its ram will stop',()=>{
  const {visibleMines}=require('../experiments/tank-roguelite/src/domain/battle/tactics.js');
  const run=scene(),geometry=makeGeometry(),boss=run.world.enemies[0];
  const mine={id:'m',kind:'mine',x:6,y:12,r:.4,charges:3,maxCharges:3,damage:30,upgrades:['mine-camo']};
  run.world.mines.push(mine);
  assert.deepEqual(visibleMines(run,boss,geometry),[]);
  advance(run,.2,geometry);
  assert.equal(boss.threat.kind,'mine');
  advance(run,1.8,geometry);
  assert.equal(mine.charges,2);
  assert.equal(boss.stopReason,'mine');
  mine.charges=1;
  assert.deepEqual(visibleMines(run,boss,geometry),[mine]);
});

test('soft ground affects ordinary boss movement without changing the telegraphed ram',()=>{
  const {stepBoss}=require('../experiments/tank-roguelite/src/domain/battle/boss.js');
  function distance(phase,slow){
    const run=scene(),boss=run.world.enemies[0],end={x:8,y:12};
    Object.assign(boss,{bossPhase:phase,cooldown:10,bodyAngle:0,waypoint:end,chargeEnd:end,chargeStart:{x:4,y:12}});
    run.world.emplacements=[{id:'turret',kind:'point',builtin:true,hp:100,r:.45,x:4,y:14,upgrades:slow?['point-slow']:[]}];
    stepBoss(run,boss,.05,makeGeometry(),()=>{});
    return boss.x-4;
  }
  const normal=distance('move',false);
  assert.ok(normal>0);
  assert.ok(Math.abs(distance('move',true)-normal*.8)<1e-8);
  assert.equal(distance('charge',true),distance('charge',false));
});
