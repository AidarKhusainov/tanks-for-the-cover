'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, makeGeometry, advance } = require('./roguelite-battle-utils.cjs');
const { stepBattle } = require('../experiments/tank-roguelite/src/domain/battle/simulation.js');

test('wheels cross the same road sooner but tracks cross rough ground sooner', () => {
  const positions = {};
  for (const vehicle of ['tracks', 'wheels']) for (const surface of ['road', 'rough']) {
    const run = makeRun(); run.vehicle = vehicle;
    advance(run, 2, makeGeometry({ surfaceAt: () => surface }), { x: 1, aimX: 2, aimY: 20 });
    positions[`${vehicle}:${surface}`] = run.world.player.x;
  }
  assert.ok(positions['wheels:road'] > positions['tracks:road'] + 1);
  assert.ok(positions['tracks:rough'] > positions['wheels:rough'] + 1);
});

test('acceleration and turret upgrades change the first movement and turn', () => {
  const normal = makeRun(), improved = makeRun(); improved.upgrades = ['acceleration', 'turret'];
  for (const run of [normal, improved]) advance(run, .2, makeGeometry(), { x: 1, aimX: 2, aimY: 20 });
  assert.ok(improved.world.player.x > normal.world.player.x);
  assert.ok(improved.world.player.angle > normal.world.player.angle);
  assert.ok(normal.world.player.angle < Math.PI / 2);
});

test('respawn pauses, waits for a free niche and preserves its canonical weapon', () => {
  const run = makeRun(), events = []; run.world.player.alive = false; run.world.player.hp = 0; run.world.player.respawn = 4;
  run.weapons['r1:starter'].upgrades.push('range'); run.paused = true;
  advance(run, 5, makeGeometry(), {}, events);
  assert.equal(run.world.player.respawn, 4);
  run.paused = false;
  advance(run, 5, makeGeometry({ returnPosition: () => null }), {}, events);
  assert.equal(run.world.player.alive, false);
  stepBattle(run, 1 / 60, {}, makeGeometry(), (type, detail) => events.push({ type, ...detail }));
  assert.equal(run.world.player.alive, true);
  assert.equal(run.world.player.hp, run.world.player.maxHp);
  assert.equal(run.world.player.weaponId, 'r1:starter');
  assert.deepEqual(run.weapons['r1:starter'].upgrades, ['range']);
  assert.equal(events.filter(e => e.type === 'player-return').length, 1);
});

test('preparation restores a dead tank without firing or completing a wave', () => {
  const run = makeRun(), events = []; run.phase = 'prep'; run.world.player.alive = false; run.world.player.hp = 0; run.world.player.respawn = 4;
  run.world.enemies.push({ id: 'target', kind: 'target', side: 'enemy', x: 5, y: 2, r: .5, hp: 20, maxHp: 20, alive: true });
  let result;
  for (let i = 0; i < 30; i++) result = stepBattle(run, 1 / 60, { fire: true, aimX: 8, aimY: 2 }, makeGeometry(), (type, d) => events.push({ type, ...d }));
  assert.equal(run.world.player.alive, true); assert.equal(run.world.enemies[0].hp, 20);
  assert.equal(result.outcome, null); assert.equal(run.phase, 'prep');
  assert.equal(events.some(e => e.type === 'enemy-killed'), false);
  assert.equal(events.some(e => e.type === 'shot'), false);
});

test('deployment permits target practice but protects ordinary battle bodies', () => {
  const run = makeRun(), events = []; run.phase = 'deployment';
  run.world.enemies.push({ id: 'target', kind: 'target', side: 'enemy', x: 5, y: 2, r: .5, hp: 20, maxHp: 20, alive: true });
  advance(run, .5, makeGeometry(), { fire: true, aimX: 8, aimY: 2 }, events);
  assert.equal(run.world.enemies[0].hp, 0); assert.equal(run.world.enemies[0].alive, false);
  assert.ok(events.some(e => e.type === 'weapon-hit' && e.targetKind === 'target'));
  const { applyDamage } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const wreck = { id: 'w', kind: 'wreck', hp: 10, maxHp: 10, x: 6, y: 2, r: .5 };
  run.world.wrecks.push(wreck); applyDamage(run, wreck, 100, { side: 'player' }, makeGeometry(), () => {});
  assert.equal(wreck.hp, 10); assert.equal(run.phase, 'deployment');
});
