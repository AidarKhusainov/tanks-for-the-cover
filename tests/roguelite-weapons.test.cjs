'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, enemy, makeGeometry } = require('./roguelite-battle-utils.cjs');
const { fireWeapon, stepProjectiles } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');

function fire(run, target, events = []) {
  return fireWeapon(run, run.world.player, target, makeGeometry(), (type, detail) => events.push({ type, ...detail }));
}

test('twin bullets leave one brief mark where they meet the wall without dealing damage', () => {
  const run = makeRun(), geometry = makeGeometry();
  geometry.arena.walls.push({ x: 5.5, y: 4, w: 1, h: 2 });
  Object.assign(run.weapons['r1:starter'], { type: 'mg', upgrades: ['twin'] });
  fire(run, { x: 6, y: 5 });
  stepProjectiles(run, .05, geometry, assert.fail);
  assert.equal(run.world.effects.length, 0);
  stepProjectiles(run, .1, geometry, assert.fail);
  assert.equal(run.world.projectiles.length, 0);
  assert.equal(run.world.effects.length, 1);
  const mark = run.world.effects[0];
  assert.equal(mark.kind, 'wall-chip');
  assert.ok(Math.hypot(mark.x - 5, mark.y - 4.25) < 1e-8);
  assert.ok(mark.ttl > 0 && mark.ttl <= .2);
});

test('cannon is consumed by its first victim before the new corpse exists', () => {
  const run = makeRun(), events = []; run.world.enemies = [enemy({ hp: 1 })];
  fire(run, { x: 15, y: 2 }, events); stepProjectiles(run, .3, makeGeometry(), (type, d) => events.push({ type, ...d }));
  assert.equal(run.world.projectiles.length, 0); assert.equal(run.world.wrecks.length, 1);
  assert.equal(run.world.wrecks[0].hp, run.world.wrecks[0].maxHp);
  assert.equal(events.filter(e => e.type === 'enemy-killed').length, 1);
  assert.equal(events.find(e => e.type === 'weapon-hit').weaponId, 'r1:starter');
  assert.deepEqual(run.world.effects.map(fx => fx.kind), ['hit']);
});

test('carrier killed in a gate reports its weapon once without a corpse', () => {
  const run = makeRun(), events = []; run.world.player.x = 4;
  run.world.enemies = [enemy({ x: 1, hp: 1, type: 'heavy', carrier: true, weaponType: 'tesla' })];
  fire(run, { x: 0, y: 2 }, events); stepProjectiles(run, .3, makeGeometry(), (type, d) => events.push({ type, ...d }));
  const kills = events.filter(e => e.type === 'enemy-killed');
  assert.equal(kills.length, 1); assert.equal(kills[0].weaponType, 'tesla'); assert.equal(kills[0].inGate, true);
  assert.equal(kills[0].wreck, null); assert.equal(run.world.wrecks.length, 0);
});

test('flame uses one visibility snapshot so the front death does not shield this pulse', () => {
  const run = makeRun(); run.weapons['r1:starter'].type = 'flame';
  run.world.enemies = [enemy({ id: 'a', x: 3.2, y: 1.8, hp: 1 }), enemy({ id: 'b', x: 4, y: 2.8 })];
  fire(run, { x: 9, y: 2 });
  assert.equal(run.world.enemies.find(e => e.id === 'a').alive, false);
  assert.ok(run.world.enemies.find(e => e.id === 'b').hp < 80);
});

test('Tesla can clear a corpse without enemies and does not jump from it', () => {
  const run = makeRun(); run.weapons['r1:starter'].type = 'tesla';
  run.world.wrecks = [{ id: 'w1', kind: 'wreck', type: 'medium', x: 4, y: 2, r: .45, hp: 60, maxHp: 60 }];
  run.world.enemies = [enemy({ x: 5, y: 3 })]; fire(run, { x: 4, y: 2 });
  assert.ok(run.world.wrecks[0].hp < 60); assert.equal(run.world.enemies[0].hp, 80);
});

test('upgraded Tesla jumps only to new visible enemies and allied tanks shield a shot', () => {
  const run = makeRun(), geometry = makeGeometry(); run.weapons['r1:starter'].type = 'tesla';
  run.world.enemies = [enemy({ id: 'a', x: 4 }), enemy({ id: 'b', x: 5, y: 2.8 }), enemy({ id: 'c', x: 6, y: 3.8 })];
  run.weapons['r1:starter'].upgrades.push('chain');
  const hits = []; fire(run, { x: 5, y: 2 }, hits);
  assert.equal(new Set(hits.filter(e => e.type === 'weapon-hit').map(e => e.targetId)).size, 3);
  const point = { id: 'p', kind: 'point', side: 'player', x: 1, y: 2, r: .45, hp: 100, weaponId: 'point-gun', cooldown: 0 };
  run.weapons['point-gun'] = { id: 'point-gun', type: 'cannon', source: null, upgrades: [], location: { kind: 'point', id: 'p' } };
  run.world.emplacements.push(point); const before = run.world.enemies[0].hp;
  fireWeapon(run, point, run.world.enemies[0], geometry, () => {}); stepProjectiles(run, .3, geometry, () => {});
  assert.equal(run.world.enemies[0].hp, before); assert.equal(run.world.player.hp, 90);
});

test('a tank and then its wreck stop the flame cone, while mines never shield fire', () => {
  const run = makeRun(); run.weapons['r1:starter'].type = 'flame';
  run.world.enemies = [enemy({ id: 'front', x: 3.2, hp: 1 }), enemy({ id: 'rear', x: 4.5 })];
  run.world.mines.push({ id: 'mine', kind: 'mine', x: 2.7, y: 2, r: .4, charges: 1, damage: 10 });
  fire(run, { x: 7, y: 2 });
  const hp = run.world.enemies[1].hp; assert.equal(hp, 80);
  assert.equal(run.world.wrecks.length, 1);
  run.world.player.cooldown = 0; fire(run, { x: 7, y: 2 });
  assert.equal(run.world.enemies[1].hp, hp); assert.ok(run.world.wrecks[0].hp < 45);
});

test('opening shot follows the weapon and needs quiet time before repeating', () => {
  const run = makeRun(); const weapon = run.weapons['r1:starter']; weapon.type = 'tesla'; weapon.upgrades = ['opening-shot'];
  run.world.enemies = [enemy({ x:5, hp: 200, maxHp: 200 })];
  fire(run, { x: 6, y: 2 }); const first = 200 - run.world.enemies[0].hp;
  run.world.player.cooldown = 0; run.world.time = 1; fire(run, { x: 6, y: 2 }); const second = 200 - first - run.world.enemies[0].hp;
  assert.ok(first > second);
  run.world.player.cooldown = 0; run.world.time = 4; const before = run.world.enemies[0].hp; fire(run, { x: 6, y: 2 });
  assert.ok(Math.abs(before - run.world.enemies[0].hp - first) < 1e-8);
});

test('a later cannon in the same step collides with the corpse created by the first', () => {
  const run = makeRun(); run.world.enemies = [enemy({ hp: 1 })];
  fire(run, { x: 15, y: 2 }); run.world.player.cooldown = 0; fire(run, { x: 15, y: 2 });
  stepProjectiles(run, .3, makeGeometry(), () => {});
  assert.equal(run.world.wrecks[0].hp, 21); assert.equal(run.world.projectiles.length, 0);
});

test('HQ damage publishes the amount without applying the economy counter a second time', () => {
  const { applyDamage } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
  const run = makeRun(), events = [];
  applyDamage(run, run.world.base, 30, { side: 'enemy' }, makeGeometry(), (type, d) => events.push({ type, ...d }));
  assert.equal(run.world.base.hp, 140); assert.equal(run.waveDamage, 0);
  assert.equal(events.find(e => e.type === 'base-damaged').amount, 30);
});

test('a lethal HQ projectile preserves its launch position after the attacker has died', () => {
  const run = makeRun(), geometry = makeGeometry(); run.world.base.hp = 5;
  const attacker = enemy({ id: 'fallen', x: 27, y: 12, cooldown: 0 }); run.world.enemies.push(attacker);
  fireWeapon(run, attacker, run.world.base, geometry, () => {}); attacker.alive = false; attacker.hp = 0;
  stepProjectiles(run, .2, geometry, () => {});
  assert.equal(run.world.base.hp, 0); assert.ok(run.baseLoss); assert.equal(run.baseLoss.x, 27); assert.equal(run.baseLoss.y, 12);
  assert.equal(run.baseLoss.source.mountId, 'fallen');
});

test('canonical range upgrades affect tank, base and point equally', () => {
  for (const kind of ['tank', 'base', 'point']) {
    const run = makeRun(), geometry = makeGeometry(), gun = run.weapons['r1:starter'];
    let mount = run.world.player;
    if (kind === 'base') { mount = run.world.base; Object.assign(mount, { x: 2, y: 2, weaponId: gun.id }); run.world.player.y = 8; }
    if (kind === 'point') { mount = { id: 'point', kind: 'point', side: 'player', x: 2, y: 2, r: .5, hp: 100, maxHp: 100, cooldown: 0, weaponId: gun.id }; run.world.emplacements.push(mount); run.world.player.y = 8; }
    gun.location = { kind, ...(kind === 'point' ? { id: mount.id } : {}) }; run.world.enemies = [enemy({ x: 10.8, hp: 100 })];
    fireWeapon(run, mount, run.world.enemies[0], geometry, () => {}); stepProjectiles(run, 1, geometry, () => {});
    assert.equal(run.world.enemies[0].hp, 100, kind);
    assert.equal(run.world.effects.length, 0, kind);
    gun.upgrades.push('range'); mount.cooldown = 0;
    fireWeapon(run, mount, run.world.enemies[0], geometry, () => {}); stepProjectiles(run, 1, geometry, () => {});
    assert.equal(run.world.enemies[0].hp, 76, kind);
  }
});
