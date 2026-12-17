'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, enemy, makeGeometry, advance } = require('./roguelite-battle-utils.cjs');
const { fireWeapon } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');

function scene(type, x = 6, y = 12) {
  const run = makeRun(), geometry = makeGeometry(), actor = enemy({ type, x, y, cooldown: 0 });
  Object.assign(run.world.player, { x: 2, y: 12 });
  run.world.enemies = [actor];
  return { run, actor, geometry, player: run.world.player, base: run.world.base };
}

test('light closes while firing, breaks off at three seconds and returns towards HQ', () => {
  const { run, actor, player, geometry } = scene('light');
  advance(run, 1.5, geometry);
  assert.ok(player.hp < 90);
  assert.ok(Math.abs(actor.x - 4) < .02, 'two-unit stand-off');
  advance(run, 2.2, geometry);
  assert.ok(actor.x > 4.9 && actor.x < 5.4, 'moves towards HQ during reacquisition delay');
});

test('light follows only the last sighting for 0.8 seconds and never tracks through cover', () => {
  const { run, actor, player, geometry } = scene('light', 8);
  advance(run, .2, geometry);
  geometry.arena.walls.push({ x: 4, y: 12, w: .4, h: 8 });
  player.y = 14;
  const before = actor.x;
  advance(run, .5, geometry);
  assert.ok(actor.x < before - .6);
  assert.equal(actor.y, 12);
  advance(run, 1.2, geometry);
  assert.ok(actor.x > before);
});

test('light ignores a distant hidden player until first actual sighting', () => {
  const { run, actor, geometry } = scene('light', 10);
  advance(run, .5, geometry);
  assert.ok(actor.x > 10.7);
});

for (const type of ['medium', 'heavy']) {
  test(type + ' answers the attacking player without pursuit or resetting reload, then resumes HQ fire', () => {
    const { run, actor, player, base, geometry } = scene(type, 25);
    Object.assign(player, { x: 25, y: 15, angle: -Math.PI / 2 });
    actor.angle = Math.PI / 2;
    actor.cooldown = .4; // First available shot is after the reaction window.
    fireWeapon(run, player, actor, geometry, () => {});
    advance(run, .3, geometry);
    assert.equal(player.hp,90);
    advance(run, .55, geometry);
    assert.ok(actor.hp < 80);
    assert.ok(player.hp < 90);
    assert.equal(base.hp, 170);
    assert.equal(actor.y, 12);
    player.angle = 0;
    advance(run, 1.3, geometry);
    assert.equal(base.hp, 170);
    advance(run, 1, geometry);
    assert.ok(base.hp < 170);
  });

  test(type + ' attacks a silent field gun covering the direct approach', () => {
    const { run, actor, geometry } = scene(type);
    const point = { id: 'p', kind: 'point', side: 'player', x: 10, y: 12, r: .45, hp: 100 };
    run.world.emplacements.push(point);
    actor.angle = 0;
    geometry.path = () => [{ x: 7, y: 11 }, { x: 11, y: 11 }];
    advance(run, .4, geometry);
    assert.ok(point.hp < 100);
    assert.equal(actor.x, 6);
  });
}

test('only heavy responds to aim alone near HQ and gives a lethal shot priority', () => {
  for (const [type, hp, expected] of [['medium', 170, 'base'], ['heavy', 170, 'player'], ['heavy', 10, 'base']]) {
    const { run, actor, player, base, geometry } = scene(type, 25);
    Object.assign(player, { x: 25, y: 15, angle: -Math.PI / 2 });
    base.hp = hp;
    actor.angle = Math.PI / 4;
    actor.cooldown = .4;
    advance(run, 1.4, geometry);
    assert.equal(player.hp < 90, expected === 'player', type + '/' + hp);
    assert.equal(base.hp < hp, expected === 'base');
  }
});

test('a medium finds an exposed HQ corner when the center line is blocked', () => {
  const { run, actor, geometry, base } = scene('medium', 25);
  geometry.arena.walls.push({ x: 27.5, y: 12, w: .25, h: .5 });
  advance(run, .4, geometry);
  assert.ok(base.hp < 170);
  assert.equal(actor.x, 25);
});

test('rear gunner moves clear of the lead tank to open a second line of fire', () => {
  const { run, actor, geometry } = scene('medium', 24);
  run.world.enemies.unshift(enemy({ id: 'lead', x: 26, y: 12, cooldown: 0 }));
  const events = [];
  advance(run, 3, geometry, {}, events);
  assert.ok(Math.abs(actor.y - 12) > .5);
  for (const id of ['lead', actor.id]) assert.ok(events.some(e => e.type === 'weapon-hit' && e.mountId === id && e.targetId === 'base'));
});

for (const [type, offset] of [['light', 0], ['medium', .32]]) {
  test(type + ' avoids a predicted hit in open space and returns to its task', () => {
    const { run, player, actor, geometry } = scene(type, type === 'light' ? 8.95 : 9.5, 12 + offset);
    actor.bodyAngle = Math.PI / 2;
    // The tank has already seen a shot, so it can anticipate the next round.
    actor.contacts={player:{id:'player',weapon:'cannon',at:0,since:-.5}};
    fireWeapon(run, player, { x: 10, y: 12 }, geometry, () => {});
    advance(run, .4, geometry);
    assert.equal(actor.hp, 80);
    assert.ok(actor.y > 12.45);
    const x = actor.x;
    advance(run, 1.5, geometry);
    assert.ok(type === 'light' ? actor.x < x : actor.x > x);
  });
}

test('no dodge for a miss, intercepted shot, point-blank shot or a heavy', () => {
  for (const mode of ['miss', 'intercept', 'close', 'heavy', 'narrow']) {
    const { run, player, actor, geometry } = scene(mode === 'heavy' ? 'heavy' : 'light', mode === 'close' ? 4 : 9.5);
    actor.bodyAngle = Math.PI / 2;
    if (mode === 'intercept') geometry.arena.walls.push({ x: 5, y: 12, w: 1, h: 3 });
    if (mode === 'narrow') for (const y of [11, 13]) geometry.arena.walls.push({ x: 10, y, w: 6, h: .8 });
    fireWeapon(run, player, { x: 10, y: mode === 'miss' ? 13 : 12 }, geometry, () => {});
    advance(run, .4, geometry);
    assert.equal(actor.y, 12, mode);
    assert.equal(actor.hp, mode === 'intercept' || mode === 'miss' ? 80 : 56, mode);
  }
});

test('a heavy counterfires on the move to leave a gate free for the next arrival', () => {
  const { run, actor, player, geometry } = scene('heavy', 1);
  Object.assign(player, { x: 1, y: 15, angle: -Math.PI / 2 });
  for (let i = 0; i < 2; i++) {
    fireWeapon(run, player, actor, geometry, () => {});
    advance(run, .5, geometry);
  }
  assert.ok(player.hp < 90);
  assert.ok(actor.x > 1.5);
});

test('light advances between shots when HQ is its only target', () => {
  const { run, actor, geometry, base } = scene('light', 25);
  advance(run, 1.3, geometry);
  assert.ok(base.hp < 170);
  assert.ok(actor.x > 26.5);
});

test('a heavy clears its own radius past the gate before stopping under fire', () => {
  const { run, actor, player, geometry } = scene('heavy', 1);
  Object.assign(player, { x: 1, y: 15, angle: -Math.PI / 2 });
  for (let i = 0; i < 3; i++) {
    fireWeapon(run, player, actor, geometry, () => {});
    advance(run, .5, geometry);
  }
  assert.ok(actor.x > 1.5 + actor.r);
});

test('a short residual frame cannot multiply the number of forecast steps', () => {
  const { run, actor, player, geometry } = scene('light', 8);
  const { stepBattle } = require('../experiments/tank-roguelite/src/domain/battle/simulation.js');
  const move = geometry.move, check = geometry.segmentFree;
  let probes = 0;
  geometry.move = (...args) => { probes++; return move(...args); };
  geometry.segmentFree = (...args) => { probes++; return check(...args); };
  fireWeapon(run, player, actor, geometry, () => {});
  stepBattle(run, .0001, {}, geometry, () => {});
  assert.ok(probes < 160, 'expected a bounded forecast, got ' + probes + ' probes');
});

test('evasion caches the approach until steering back, even on a long shot', () => {
  const { run, actor, player, geometry } = scene('medium', 9.5, 12.32);
  actor.bodyAngle = Math.PI / 2;
  const path = geometry.path;
  actor.contacts={player:{id:'player',weapon:'cannon',at:0,since:-.5}};
  let searches = 0;
  geometry.path = (...args) => { searches++; return path(...args); };
  fireWeapon(run, player, { x: 10, y: 12 }, geometry, () => {});
  advance(run, .55, geometry);
  assert.ok(actor.y > 12.45);
  assert.ok(searches <= 3, 'expected a cached route, got ' + searches + ' searches');
});

test('a heavy remembers the turret that hit it even if the turret is not in its path', () => {
  const {run,actor,geometry}=scene('heavy',25);
  const point={id:'defender',kind:'point',side:'player',x:23,y:15,r:.45,hp:100};
  run.world.emplacements.push(point);
  actor.angle=Math.atan2(point.y-actor.y,point.x-actor.x);
  actor.lastAttackSource={mountId:point.id,side:'player',at:run.world.time};
  advance(run,.3,geometry);
  assert.equal(point.hp,100);
  advance(run,1.3,geometry);
  assert.ok(point.hp<100);
});
