'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, enemy, makeGeometry, advance } = require('./roguelite-battle-utils.cjs');
const { weaponStats } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const { VEHICLES, ENEMIES } = require('../experiments/tank-roguelite/src/content/vehicles.js');

function duel(weaponType = 'flame', angle = 0) {
  const run = makeRun();
  run.wave = 2;
  run.vehicle = 'wheels';
  const player = run.world.player;
  Object.assign(player, { x: 8, y: 9, hp: VEHICLES.wheels.maxHp, maxHp: VEHICLES.wheels.maxHp, angle: Math.PI / 2 });
  run.weapons[player.weaponId].type = 'flame';
  const heavy = enemy({ x: 8, y: 12, type: 'heavy', weaponType, angle, cooldown: 0,
    hp: ENEMIES.heavy.maxHp, maxHp: ENEMIES.heavy.maxHp, attackedAt: 0,
    // These duels begin against a familiar shooter. A fresh contact is tested separately.
    contacts:{player:{id:'player',weapon:'flame',at:0,since:-.5}} });
  run.world.enemies = [heavy];
  return { run, heavy, player, geometry: makeGeometry(), input: { fire: true, aimX: heavy.x, aimY: heavy.y } };
}

test('the carrier has its own flame settings, including after a captured weapon changes hands', () => {
  const { run, heavy, player } = duel();
  const hostile = weaponStats(run, heavy);
  const own = weaponStats(run, player);
  assert.ok(hostile.damage < own.damage && hostile.cooldown > own.cooldown);
  assert.deepEqual([own.damage, own.cooldown, own.range], [10, .28, 3.8]);
  const trophy = { ...run.weapons[player.weaponId], id: 'trophy', source: { wave: 2, enemyId: heavy.id } };
  run.weapons[trophy.id] = trophy;
  for (const kind of ['player', 'base', 'point']) {
    assert.deepEqual(weaponStats(run, { kind, weaponId: trophy.id }), own);
  }
  assert.deepEqual(weaponStats(run, heavy), hostile);
});

for (const type of ['flame', 'cannon', 'tesla']) {
  test('heavy ' + type + ' must turn before returning fire and can still hit a stationary target', () => {
    const { run, heavy, player, geometry, input } = duel(type);
    const events = [];
    advance(run, .2, geometry, input, events);
    assert.ok(heavy.angle < 0 && heavy.angle > -.6);
    assert.equal(player.hp, 60);
    assert.equal(events.some(e => e.type === 'shot' && e.mountId === heavy.id), false);
    advance(run, 1, geometry, input, events);
    assert.ok(player.hp < 60);
    const shot = events.find(e => e.type === 'shot' && e.mountId === heavy.id);
    assert.ok(shot);
    if (type === 'flame') {
      // The leading edge of the cone can reach us before the barrel is centered.
      const angle = Math.atan2(shot.endY - shot.y, shot.endX - shot.x);
      assert.ok(angle > -Math.PI / 2 && angle <= -Math.PI / 3 + 1e-8);
    }
  });
}

test('a full-health wheel tank can beat a full-health flame heavy from the side without a respawn', () => {
  const { run, player, geometry, input } = duel();
  const events = [];
  advance(run, 3, geometry, input, events);
  assert.equal(run.stats.deaths, 0);
  assert.equal(run.stats.kills, 1);
  assert.ok(player.hp > 0 && player.hp < player.maxHp);
  assert.ok(events.some(e => e.type === 'enemy-killed' && e.source.mountId === player.id));
});

test('ignoring the facing of a ready heavy still costs a wheel tank the head-on exchange', () => {
  const { run, geometry, input } = duel('flame', -Math.PI / 2);
  advance(run, 3, geometry, input);
  assert.equal(run.stats.deaths, 1);
  assert.equal(run.stats.kills, 0);
});

test('a moving heavy gets a single turn per step, including the opportunistic shot', () => {
  const { run, heavy, geometry, player } = duel('cannon', Math.PI - .01);
  delete heavy.attackedAt;
  delete heavy.contacts;
  // From the other side of the -pi/pi boundary the short turn is positive.
  Object.assign(player, {x: 5, y: 11.6});
  const events = [];
  advance(run, 1 / 60, geometry, {}, events);
  assert.ok(heavy.angle > Math.PI && heavy.angle <= Math.PI - .01 + ENEMIES.heavy.turretTurnRate / 60 + 1e-8);
  assert.ok(heavy.x > 8);
  assert.equal(events.some(e => e.type === 'shot'), false);
});

test('the first flame encounter tells the player about the slow turret', () => {
  const {run, heavy} = duel();
  heavy.carrier = true;
  const {signalText} = require('../experiments/tank-roguelite/src/ui/signals.js');
  assert.match(signalText({run}).join(' '), /башн/iu);
});

for (const arenaId of ['fork', 'courtyard']) {
  test('wheels and flame clear three waves deathless on ' + arenaId + ' using only player commands', () => {
    const { runOpening } = require('../tools/roguelite-openings.cjs');
    const report = runOpening({ arenaId, seed: 1, vehicle: 'wheels', weaponType: 'flame' });
    assert.ok(report.passed, JSON.stringify(report));
    assert.equal(report.carrier.hull, true);
    assert.equal(report.defense, 'point');
    assert.equal(report.deaths, 0);
    assert.equal(report.trophies, 1);
    assert.deepEqual(report.waves.map(row => row.cleared), [true, true, true]);
  });
}

test('a flanking wheel tank gets time to answer the Tesla carrier without weakening the trophy', () => {
  const {run, heavy, player, geometry, input} = duel('tesla');
  run.wave = 4;
  const events = [];
  advance(run, 3, geometry, input, events);
  assert.equal(run.stats.deaths, 0);
  assert.equal(run.stats.kills, 1);
  assert.ok(player.hp > 0 && player.hp < player.maxHp);
  assert.ok(events.some(e => e.type === 'enemy-killed' && e.source.mountId === player.id));
  const trophy = { ...run.weapons[player.weaponId], id:'trophy', type:'tesla', source:{wave:4,enemyId:heavy.id} };
  run.weapons[trophy.id] = trophy;
  for (const kind of ['player', 'point', 'base']) {
    const stats = weaponStats(run, {kind, weaponId:trophy.id});
    assert.deepEqual([stats.damage, stats.cooldown, stats.capacity, stats.reload], [20, .45, 3, 1]);
  }
});
