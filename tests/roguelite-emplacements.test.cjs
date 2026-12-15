'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, enemy, makeGeometry, advance } = require('./roguelite-battle-utils.cjs');
const { fireWeapon, applyDamage, stepProjectiles } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');

test('stationary weapon uses the same canonical range and projectile attribution after destruction', () => {
  const run = makeRun(), events = [], geometry = makeGeometry(); run.world.player.y = 5;
  const point = { id: 'p1', kind: 'point', side: 'player', x: 2, y: 2, r: .5, hp: 40, maxHp: 40, weaponId: 'loot', cooldown: 0, upgrades: [] };
  run.weapons.loot = { id: 'loot', type: 'cannon', source: { runId: 'r1', wave: 1, enemyId: 'carrier' }, upgrades: ['range'], location: { kind: 'point', id: 'p1' } };
  run.world.emplacements.push(point); run.world.enemies.push(enemy({ hp: 1 }));
  const emit = (type, d) => events.push({ type, ...d });
  fireWeapon(run, point, run.world.enemies[0], geometry, emit);
  applyDamage(run, point, 100, { ownerId: 'e', mountId: 'e', side: 'enemy', weaponId: null, weaponType: 'cannon' }, geometry, emit);
  applyDamage(run, point, 100, { side: 'enemy' }, geometry, emit);
  stepProjectiles(run, .3, geometry, emit);
  assert.equal(run.world.emplacements.length, 0);
  assert.equal(events.filter(e => e.type === 'point-destroyed').length, 1);
  assert.equal(events.find(e => e.type === 'enemy-killed').source.weaponId, 'loot');
  assert.equal(events.find(e => e.type === 'enemy-killed').source.mountId, 'p1');
});

test('base auto fires only after an enemy enters a visible sector', () => {
  const run = makeRun(); run.world.base.x = 2; run.world.base.y = 8; run.world.player.y = 20;
  run.world.base.weaponId = 'base-gun';
  run.weapons['base-gun'] = { id: 'base-gun', type: 'flame', source: null, upgrades: [], location: { kind: 'base' } };
  run.world.enemies = [enemy({ x: 4, y: 8, speed: 0, hp: 200, maxHp: 200 })];
  const geometry = makeGeometry(); geometry.arena.walls = [{ x: 3, y: 8, w: .2, h: 4 }];
  advance(run, 1, geometry); assert.equal(run.world.enemies[0].hp, 200);
  geometry.arena.walls = []; advance(run, 1, geometry);
  assert.ok(run.world.enemies[0].hp < 200);
});

test('retarget upgrade shortens the visible delay before a stationary first hit', () => {
  const results = [];
  for (const upgraded of [false, true]) {
    const run = makeRun(); run.world.player.y = 20; Object.assign(run.world.base, { x: 2, y: 8, weaponId: 'base-gun' });
    run.weapons['base-gun'] = { id: 'base-gun', type: 'flame', source: null, upgrades: [], location: { kind: 'base' } };
    run.world.enemies = [enemy({ x: 4, y: 8, speed: 0, hp: 200, maxHp: 200 })]; if (upgraded) run.upgrades.push('retarget');
    advance(run, .1, makeGeometry()); results.push(run.world.enemies[0].hp);
  }
  assert.equal(results[0], 200); assert.ok(results[1] < 200);
});

test('skip-carriers drops a locked carrier but continues firing at other targets', () => {
  const { stepEmplacements } = require('../experiments/tank-roguelite/src/domain/battle/emplacements.js');
  const run = makeRun(), geometry = makeGeometry();
  const point = { id: 'p', kind: 'point', side: 'player', x: 2, y: 8, r: .45, hp: 100, weaponId: 'p-gun', cooldown: 0, skipCarriers: true, targetId: 'carrier' };
  run.weapons['p-gun'] = { id: 'p-gun', type: 'cannon', upgrades: [] };
  run.world.emplacements.push(point);
  const carrier = enemy({ id: 'carrier', carrier: true, x: 4, y: 8 });
  run.world.enemies = [carrier];
  stepEmplacements(run, .3, geometry, () => {});
  assert.equal(point.targetId, null);
  assert.equal(run.world.projectiles.length, 0);
  const other = enemy({ id: 'other', x: 2, y: 5 });
  run.world.enemies.push(other);
  stepEmplacements(run, .3, geometry, () => {});
  assert.equal(point.targetId, other.id);
  stepProjectiles(run, .3, geometry, () => {});
  assert.ok(other.hp < other.maxHp);
  assert.equal(carrier.hp, carrier.maxHp);
});

for (const type of ['flame', 'tesla']) {
  test(type + ' avoids collateral damage to a carrier and can redirect to a safe target', () => {
    const { stepEmplacements } = require('../experiments/tank-roguelite/src/domain/battle/emplacements.js');
    const run = makeRun(), geometry = makeGeometry();
    Object.assign(run.world.base, { x: 2, y: 8, weaponId: 'base-gun', skipCarriers: true });
    run.weapons['base-gun'] = { id: 'base-gun', type, upgrades: [] };
    const close = enemy({ id: 'close', x: 4, y: 8 });
    const carrier = enemy({ id: 'carrier', carrier: true, x: 4.9, y: 8.6 });
    const safe = enemy({ id: 'safe', x: 2, y: 4.5 });
    run.world.enemies = [carrier, close, safe];
    stepEmplacements(run, .3, geometry, () => {});
    assert.equal(run.world.base.targetId, safe.id);
    assert.ok(safe.hp < safe.maxHp);
    assert.equal(carrier.hp, carrier.maxHp);
    run.world.enemies.pop();
    run.world.base.cooldown = 0;
    stepEmplacements(run, .3, geometry, () => {});
    assert.equal(run.world.base.targetId, null);
    assert.equal(run.world.base.cooldown, 0);
    run.world.base.skipCarriers = false;
    stepEmplacements(run, .3, geometry, () => {});
    assert.ok(carrier.hp < carrier.maxHp);
  });
}
