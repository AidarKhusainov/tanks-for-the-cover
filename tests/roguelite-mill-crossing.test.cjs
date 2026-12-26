'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('./load-core.cjs');
const { enemy, makeRun } = require('./roguelite-battle-utils.cjs');
const { ARENAS } = require('../experiments/tank-roguelite/src/content/arenas.js');
const { ENEMIES } = require('../experiments/tank-roguelite/src/content/vehicles.js');
const { createSimulation } = require('../experiments/tank-roguelite/src/adapters/tank-core.js');
const { startSprint } = require('../experiments/tank-roguelite/src/domain/battle/tactics.js');
const { aimPreview, canReachTarget, fireWeapon, stepProjectiles } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const { createRun } = require('../experiments/tank-roguelite/src/domain/run/state.js');
const { planWave } = require('../experiments/tank-roguelite/src/domain/run/waves.js');

const frame = 1 / 60;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function scene(arena = ARENAS['mill-crossing']) {
  assert.ok(arena, 'the fourth arena is registered');
  const simulation = createSimulation(core, arena);
  const run = makeRun();
  Object.assign(run.world.base, arena.base);
  Object.assign(run.world.player, arena.playerStart);
  return { run, simulation, geometry: simulation.geometry, arena, player: run.world.player };
}

test('water blocks the entire swept hull without intercepting a projectile or aim preview', () => {
  const { run, geometry, player } = scene({
    width: 40, height: 24, walls: [], rough: [],
    base: { x: 32, y: 20, w: 2, h: 2 }, playerStart: { x: 10, y: 9.4 },
    water: [{ x: 0, y: 10, w: 18, h: 5 }, { x: 22, y: 10, w: 18, h: 5 }]
  });
  const target = enemy({ x: player.x, y: 15.6 });
  run.world.enemies = [target];
  player.angle = Math.PI / 2;

  assert.ok(geometry.positionFree(run, player, player.x, player.y));
  assert.equal(geometry.positionFree(run, player, player.x, 9.7), false, 'hull overhang reaches water');
  assert.equal(geometry.segmentFree(run, player, player, { x: player.x, y: 15.5 }), false, 'a swept hull cannot jump banks');
  geometry.move(run, player, 0, 5.8);
  assert.ok(player.y <= 10 - player.r + 1e-6, 'a large move stops before the water');

  assert.ok(geometry.visible(run, player, target));
  assert.ok(canReachTarget(run, player, target, geometry));
  assert.equal(aimPreview(run, player, geometry).kind, 'enemy');
  assert.ok(fireWeapon(run, player, target, geometry, () => {}));
  stepProjectiles(run, .5, geometry, () => {});
  assert.ok(target.hp < target.maxHp, 'the actual cannon shot reaches the opposite bank');
});

test('gate previews use physically clear routes and respect the full width of the bridge', () => {
  const { run, geometry, arena, player } = scene();
  assert.deepEqual([arena.width, arena.height], [64, 44]);
  const { bridge } = arena;
  assert.deepEqual([bridge.w, bridge.h], [4, 5]);
  const midstream = bridge.y + bridge.h / 2;
  for (const r of [player.r, ENEMIES.boss.r]) {
    const actor = { id: 'clearance', r };
    for (const [edge, inward] of [[bridge.x, 1], [bridge.x + bridge.w, -1]]) {
      assert.ok(geometry.positionFree(run, actor, edge + inward * (r + .02), midstream));
      assert.equal(geometry.positionFree(run, actor, edge + inward * (r - .02), midstream), false);
    }
  }
  for (const [lane, gate] of Object.entries(arena.gates)) {
    for (const type of ['medium', 'boss']) {
      const actor = { id: 'probe', type, r: ENEMIES[type].r, ...gate };
      const [preview] = geometry.previewPaths(run, { groups: [{ lane, types: [type] }] });
      const route = preview.points;
      assert.equal(preview.decision, 'advance', `${type} reaches HQ from ${lane}`);
      assert.ok(route.length);
      const legs = route.slice(1).map((to, index) => [route[index], to]);
      assert.ok(legs.every(([from, to]) => geometry.segmentFree(run, actor, from, to)), `${type} has physical clearance from ${lane}`);
      if (lane !== 'north') continue;
      for (const y of [bridge.y, bridge.y + bridge.h / 2, bridge.y + bridge.h]) {
        const leg = legs.find(([from, to]) => from.y !== to.y && Math.min(from.y, to.y) <= y && Math.max(from.y, to.y) >= y);
        assert.ok(leg, `north route crosses river at y=${y}`);
        const [from, to] = leg;
        const x = from.x + (to.x - from.x) * (y - from.y) / (to.y - from.y);
        assert.ok(x >= bridge.x + actor.r - .001 && x <= bridge.x + bridge.w - actor.r + .001, `${type} stays on bridge at y=${y}`);
      }
    }
  }
});

test('an off-bridge sprint or boss charge stops on the same bank as the movement forecast', () => {
  const { run, simulation, geometry, arena, player } = scene();
  const x = arena.bridge.x - 3, y = arena.bridge.y - 1.5;
  Object.assign(player, { x, y: arena.bridge.y + arena.bridge.h + 1 });
  const unit = enemy({ id: 'flamer', x, y, weaponType: 'flame', speed: 1.05 });
  run.world.enemies = [unit];
  const sprintStart = [];
  assert.equal(startSprint(run, unit, player, geometry, type => sprintStart.push(type)), false);
  assert.deepEqual(sprintStart, [], 'an obstructed dash is never telegraphed');
  unit.sprint = { start: { x, y }, end: { x, y: player.y }, left: 0 };
  for (let i = 0; i < 60 && unit.sprint; i++) simulation.step(run, frame, {});
  assert.equal(unit.sprint, null);
  assert.ok(unit.y > y && unit.y <= arena.bridge.y - unit.r + 1e-6);

  run.wave = 15;
  const boss = enemy({
    id: 'boss', type: 'boss', x, y, r: ENEMIES.boss.r, hp: ENEMIES.boss.maxHp,
    maxHp: ENEMIES.boss.maxHp, bodyAngle: Math.PI / 2, bossPhase: 'warning', phaseTime: .3,
    chargeStart: { x, y }, chargeEnd: { x, y: player.y },
    chargeDirection: { x: 0, y: 1 }, chargeSpeed: 0
  });
  run.world.enemies = [boss];
  const preview = simulation.forecast(run, frame, {}).state.world.enemies[0].threat;
  assert.ok(preview.end.y > y && preview.end.y <= arena.bridge.y - boss.r + 1e-6);
  assert.equal(boss.y, y, 'forecast preserves the live attempt');
  const hp = player.hp;
  let paused = false;
  for (let i = 0; i < 100 && !paused; i++) {
    simulation.step(run, frame, {}, type => { if (type === 'boss-pause') paused = true; });
  }
  assert.ok(paused);
  assert.ok(Math.abs(boss.y - preview.end.y) < .0001, 'the actual ram stops at the forecast endpoint');
  assert.equal(player.hp, hp, 'the ram cannot damage the player across the river');
});

function driveWaypoints({ run, simulation, player }, goals) {
  let seconds = 0;
  for (const [x, y] of goals) {
    const goal = { x, y };
    for (; distance(player, goal) > .025 && seconds < 30; seconds += frame) {
      const scale = Math.max(distance(player, goal), .085);
      simulation.step(run, frame, { x: (x - player.x) / scale, y: (y - player.y) / scale });
    }
    assert.ok(distance(player, goal) <= .025, `${run.vehicle} reaches ${x},${y}`);
  }
  return seconds;
}

function driveRoute(vehicle, [[x, y], ...goals]) {
  const crossing = scene();
  crossing.run.vehicle = vehicle;
  crossing.run.phase = 'prep';
  Object.assign(crossing.player, { x, y });
  return driveWaypoints(crossing, goals);
}

test('both chassis can leave the niche, cross north, and return south from the far bank', () => {
  for (const vehicle of ['tracks', 'wheels']) {
    const crossing = scene();
    const { run, simulation, arena, player } = crossing;
    run.vehicle = vehicle;
    run.phase = 'prep';
    const bridgeCenter = arena.bridge.x + arena.bridge.w / 2;
    const aroundHQ = [[arena.playerStart.x, arena.base.y + 3.8], [bridgeCenter, arena.base.y + 3.8]];
    const north = [bridgeCenter, arena.bridge.y - 2];
    driveWaypoints(crossing, [...aroundHQ, north]);
    assert.ok(player.y < arena.bridge.y);
    driveWaypoints(crossing, [aroundHQ[1], aroundHQ[0], [arena.playerStart.x, arena.playerStart.y]]);
    assert.ok(distance(player, arena.playerStart) < .025);

    Object.assign(player, { x: north[0], y: north[1], hp: 0, alive: false });
    simulation.step(run, frame, {});
    assert.ok(player.alive, 'preparation restores a vehicle in the protected niche');
    assert.deepEqual([player.x, player.y], [arena.playerStart.x, arena.playerStart.y]);
  }
});

test('timed driving favors the dry bypass on wheels and the floodplain cut on tracks', t => {
  const { arena } = scene();
  const [bypass, shortcut, flankRoad] = arena.testRoutes;
  assert.deepEqual(bypass[0], shortcut[0]);
  assert.deepEqual(bypass.at(-1), shortcut.at(-1));
  const wheelTimes = [bypass, shortcut, flankRoad].map(route => driveRoute('wheels', route));
  const trackTimes = [bypass, shortcut, flankRoad].map(route => driveRoute('tracks', route));
  const display = times => times.map(seconds => seconds.toFixed(2)).join(' / ');
  t.diagnostic(`Bypass / floodplain cut / flanks in seconds: wheels ${display(wheelTimes)}, tracks ${display(trackTimes)}`);
  assert.ok(wheelTimes[0] + .5 < wheelTimes[1], `wheel bypass / cut: ${wheelTimes.slice(0, 2).join(' / ')} s`);
  assert.ok(trackTimes[1] + .5 < trackTimes[0], `track bypass / cut: ${trackTimes.slice(0, 2).join(' / ')} s`);
  assert.ok(wheelTimes[2] + .5 < trackTimes[2], `flanks wheels / tracks: ${wheelTimes[2]} / ${trackTimes[2]} s`);
});

test('Mill Crossing keeps all 15 schedules, leading with west on the west/north pair', () => {
  assert.ok(ARENAS['mill-crossing']);
  for (const seed of [1, 2, 9, 30, 696, 12345]) for (let wave = 1; wave <= 15; wave++) {
    const previous = createRun({ id: 1, seed, arenaId: 'fork' });
    const crossing = createRun({ id: 1, seed, arenaId: 'mill-crossing' });
    previous.wave = crossing.wave = wave;
    const a=planWave(previous),b=planWave(crossing);
    const pair=planWave({...previous,wave:3}).groups.map(g=>g.lane);
    if(!pair.includes('east') && wave===2){
      assert.match(a.warning,/Основной отряд — север/);
      assert.match(b.warning,/Основной отряд — запад/);
      a.warning=b.warning;
    }
    if(!pair.includes('east') && wave===3){
      assert.deepEqual(pair,['north','west']);
      assert.deepEqual(b.groups.map(g=>g.lane),['west','north']);
      for(const row of [...a.groups,...a.queue])row.lane=row.lane==='west'?'north':'west';
    }
    assert.deepEqual(b,a,`seed ${seed}, wave ${wave}`);
  }
});
