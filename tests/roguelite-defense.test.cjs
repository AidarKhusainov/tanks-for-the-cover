'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, enemy, makeGeometry, advance } = require('./roguelite-battle-utils.cjs');

test('last light clears a blocking corpse after a visible delay', () => {
  const run = makeRun(), events = []; run.world.player.alive = false; run.world.player.respawn = 100;
  run.world.enemies = [enemy({ type: 'light', x: 2, y: 12, cooldown: 0 })];
  run.world.wrecks.push({ id: 'block', kind: 'wreck', type: 'medium', x: 4, y: 12, r: .7, hp: 30, maxHp: 30 });
  const geometry = makeGeometry(); advance(run, 1, geometry, {}, events);
  assert.equal(run.world.wrecks[0].hp, 30);
  advance(run, 7, geometry, {}, events);
  assert.equal(run.world.wrecks.length, 0); assert.ok(events.some(e => e.type === 'group-stuck'));
});

test('mines allow traversal and consume one charge per entering enemy', () => {
  const run = makeRun(); run.world.player.alive = false; run.world.player.respawn = 100;
  run.world.enemies = [enemy({ id: 'a', x: 3, y: 12, hp: 200, maxHp: 200 })];
  run.world.mines.push({ id: 'm', kind: 'mine', x: 4, y: 12, r: .6, damage: 25, charges: 2 });
  advance(run, 3, makeGeometry());
  assert.equal(run.world.mines[0].charges, 1); assert.equal(run.world.enemies[0].hp, 175);
  assert.ok(run.world.enemies[0].x > 4.5);
});

test('heavy breach warning is cancelled when its target vanishes', () => {
  const run = makeRun(), events = []; run.world.player.alive = false; run.world.player.respawn = 100;
  run.world.enemies = [enemy({ type: 'heavy', x: 2.5, y: 12, cooldown: 0 })];
  run.world.emplacements.push({ id: 'b', kind: 'barricade', side: 'player', x: 3.6, y: 12, r: .6, hp: 100, maxHp: 100 });
  advance(run, 3, makeGeometry(), {}, events);
  assert.ok(events.some(e => e.type === 'breach-warning'));
  run.world.emplacements = []; advance(run, 2, makeGeometry(), {}, events);
  assert.ok(run.world.enemies[0].x > 3.6); assert.equal(run.world.base.hp, 170);
});

test('queued enemies spawn once, wait for an occupied gate, and clear waits for the last projectile', () => {
  const { stepBattle } = require('../experiments/tank-roguelite/src/domain/battle/simulation.js');
  const run = makeRun(), events = [];
  run.world.queue = [{ id: 'from-plan', at: .1, lane: 'west', type: 'light', weaponType: 'cannon', carrier: false }];
  let free = false;
  const geometry = makeGeometry({ positionFree: () => free });
  advance(run, .2, geometry, {}, events); assert.equal(run.world.enemies.length, 0); assert.equal(run.world.queue.length, 1);
  free = true; advance(run, .2, geometry, {}, events);
  assert.equal(events.filter(e => e.type === 'enemy-spawned').length, 1); assert.equal(run.world.enemies[0].id, 'from-plan');
  run.world.enemies = []; run.world.projectiles = [{ id: 'last', x: 10, y: 2, dx: 1, dy: 0, speed: 1, remaining: 1, damage: 1, excludeIds: [], source: { side: 'enemy' } }];
  assert.equal(stepBattle(run, 1 / 60, {}, geometry, () => {}).outcome, null);
  advance(run, 2, geometry);
  assert.equal(stepBattle(run, 1 / 60, {}, geometry, () => {}).outcome, 'cleared');
  assert.equal(run.phase, 'battle');
});

test('the last Tesla carrier clears a line of corpses without a live target to chain to', () => {
  const run = makeRun(), events = []; run.world.player.alive = false; run.world.player.respawn = 100;
  run.world.enemies = [enemy({ type: 'heavy', weaponType: 'tesla', carrier: true, x: 2, y: 12, cooldown: 0 })];
  run.world.wrecks = [4, 5.2].map((x, i) => ({ id: `block-${i}`, kind: 'wreck', type: 'medium', x, y: 12, r: .5, hp: 20, maxHp: 20 }));
  advance(run, 10, makeGeometry(), {}, events);
  assert.equal(run.world.wrecks.length, 0); assert.ok(run.world.enemies[0].x > 5.2);
});

test('moving enemies reuse routes and invalidate them when a new obstacle appears', () => {
  const run = makeRun(); run.world.player.alive = false; run.world.player.respawn = 100;
  run.world.enemies = [enemy({ x: 2, y: 12, speed: 1 })];
  const geometry = makeGeometry(), path = geometry.path; let searches = 0;
  geometry.path = (...args) => { searches++; return path(...args); };
  advance(run, 1, geometry); assert.ok(run.world.enemies[0].x > 2.8);
  assert.ok(searches <= 3, `expected cached route, got ${searches} searches`);
  run.world.wrecks.push({ id: 'new', kind: 'wreck', type: 'medium', x: 4.3, y: 12, r: .5, hp: 100, maxHp: 100 });
  const previous = searches; advance(run, .1, geometry);
  assert.ok(searches > previous);
});

test('a heavy announces a breach of a direct-route wreck even when a detour exists', () => {
  const run = makeRun(), events = []; run.world.player.alive = false; run.world.player.respawn = 100;
  run.world.enemies = [enemy({ type: 'heavy', x: 2, y: 12, cooldown: 0 })];
  run.world.wrecks = [{ id: 'authored', kind: 'wreck', type: 'medium', x: 4, y: 12, r: .75, hp: 100, maxHp: 100 }];
  const geometry = makeGeometry(), path = geometry.path;
  geometry.path = (state, actor, target, options) => target.id === 'base' ? [{ x: actor.x, y: actor.y }, { x: 2, y: 15 }, { x: 8, y: 15 }, { x: 28.5, y: 12 }] : path(state, actor, target, options);
  advance(run, 3, geometry, {}, events);
  assert.ok(events.some(e => e.type === 'breach-warning' && e.targetId === 'authored'));
  assert.ok(run.world.wrecks[0].hp < 100);
});

test('both paid defenses buy extra time after a boss charge', () => {
  const { BATTLE } = require('../experiments/tank-roguelite/src/content/vehicles.js');
  const { DEFENSES } = require('../experiments/tank-roguelite/src/content/economy.js');
  for (const kind of ['mine', 'barricade', 'point']) {
    const run = makeRun(), events = [];
    run.wave = 15;
    const boss = enemy({ id: 'boss', type: 'boss', x: 4, y: 12, r: .85, hp: 620, maxHp: 620 });
    run.world.enemies = [boss];
    const defense = { id: kind, kind, x: 7, y: 12, r: .45, side: 'player', ...DEFENSES[kind] };
    if (kind === 'mine') run.world.mines.push(defense);
    else run.world.emplacements.push(defense);
    advance(run, 2, makeGeometry(), {}, events);
    const pause = events.find(e => e.type === 'boss-pause');
    assert.equal(pause.reason, kind);
    assert.equal(pause.seconds, BATTLE.boss.pauseSeconds + (kind === 'point' ? 0 : 1.2));
    if (kind === 'mine') assert.equal(boss.hp, 550);
    if (kind === 'barricade') assert.ok(defense.hp > BATTLE.boss.structureDamage);
  }
});

test('the boss cannot walk through a mine while rounding a short corner before charging', () => {
  const { DEFENSES } = require('../experiments/tank-roguelite/src/content/economy.js');
  const run = makeRun(), events = [];
  run.wave = 15;
  const boss = enemy({ id: 'boss', type: 'boss', x: 4, y: 12, r: .85, hp: 620, maxHp: 620 });
  run.world.enemies = [boss];
  run.world.mines.push({ id: 'corner', kind: 'mine', x: 4, y: 13.9, ...DEFENSES.mine });
  const geometry = makeGeometry({path: () => [{ x: 4, y: 13.9 }, { x: 26, y: 13.9 }]});
  advance(run, .5, geometry, {}, events);
  assert.equal(boss.hp, 550);
  assert.equal(boss.bossPhase, 'pause');
  assert.equal(run.world.mines[0].charges, 2);
  assert.equal(events.filter(e => e.type === 'mine-triggered').length, 1);
  assert.ok(!events.some(e => e.type === 'boss-charge'));
});
