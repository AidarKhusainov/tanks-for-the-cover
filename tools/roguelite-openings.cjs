'use strict';

const {createHeadlessSession, fullyOpenProfile} = require('../tests/roguelite-fixtures.cjs');
const {createProfileStore} = require('../experiments/tank-roguelite/src/adapters/profile-store.js');
const {planWave} = require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {movement} = require('../experiments/tank-roguelite/src/ui/input.js');

// A playable route through the first three waves. Only hangar, workshop and
// player inputs may change the session. Re-evaluate the cursor every 100 ms.
function runOpening({arenaId, seed, vehicle, weaponType}) {
  const store = createProfileStore(null);
  store.save(fullyOpenProfile());
  const session = createHeadlessSession({arenaId, seed, store});
  function action(type, payload) {
    const result = session.action(type, payload);
    if (!result.ok) throw new Error(type + ': ' + result.reason);
  }
  action('hangar');
  action('start-run', {arenaId, seed, vehicle, weaponType});
  const world = () => session.run.world;
  const player = () => world().player;
  const lane = planWave(session.run).queue[0].lane;
  const report = {arenaId, seed, lane, vehicle, weaponType, waves: [], trophies: 0};
  const starter = player().weaponId;
  const flame = weaponType === 'flame';
  const geometry = session.simulation.geometry;
  const {base, gates} = geometry.arena;
  // Pass below the western fork and above the house on the eastern street.
  const westCrossing = gates.west.y + 3.1, eastCrossing = gates.east.y + 2.3;
  const keys = Object.fromEntries(['', 'W', 'A', 'S', 'D'].map(k => [k, movement(new Set(k ? ['Key' + k] : []))]));
  function step(key = '', target, fire = false, dt = .1) {
    session.step(dt, {...keys[key], aimX: target?.x, aimY: target?.y, fire});
    for (const e of session.drainEvents()) {
      if (e.type === 'trophy-secured') report.trophies++;
      if (e.type === 'weapon-hit' && e.targetId === 'player') report.waves.at(-1).minHp -= e.damage;
      if (e.type === 'enemy-killed' && e.carrier) {
        report.carrier = {playerHp: player().hp, byPlayer: e.source.mountId === player().id, hull: !!e.wreck};
      }
    }
  }
  function drive(axis, goal) {
    const dir = Math.sign(goal - player()[axis]);
    const key = axis === 'x' ? (dir > 0 ? 'D' : 'A') : (dir > 0 ? 'S' : 'W');
    for (let i = 0; i < 180 && dir * (goal - player()[axis]) > .065; i++) step(key, null, false, .05);
    step();
    if (Math.abs(player()[axis] - goal) > .35) throw new Error('Blocked staging route: ' + axis + '=' + goal);
  }
  function arrive(x, y) {
    drive('y', y);
    drive('x', x);
  }
  function prepare(wave, gate, west) {
    if (wave === 1) {
      // Clear the practice target, leave the starting niche and use the cross street.
      const target = world().enemies.find(e => e.kind === 'target');
      for (let i = 0; i < 5; i++) step('', target, true);
      arrive(gate.x, west ? westCrossing : eastCrossing);
      drive('y', gate.y - 2.1);
    } else {
      const gun = Object.values(session.run.weapons).find(g => g.location.kind === 'reserve');
      const hull = world().wrecks.find(o => o.type === 'heavy');
      for (const wreck of world().wrecks) {
        if (wreck !== hull) action('workshop', {command: {type: 'scrap-wreck', wreckId: wreck.id}});
      }
      if (wave === 2) {
        // Close-range tanks start at the inner corner. Ranged tanks use the open verge.
        arrive(flame ? gate.x + (west ? 1.45 : -1.45) : gate.x, gate.y - (flame ? 2.2 : 5.4));
      } else {
        if (!gun) throw new Error('Second-wave trophy missing');
        action('workshop', {command: hull ?
          {type: 'build', kind: 'point', wreckId: hull.id, weaponId: gun.id} :
          {type: 'swap', target: {kind: 'base'}, weaponId: gun.id}});
        report.defense = hull ? 'point' : 'base';
        // Let the recovered weapon cover the smaller group on the opposite side.
        if (west) {
          arrive(base.x - 4, eastCrossing);
          arrive(gate.x, westCrossing);
          drive('y', gate.y - 2.1);
        } else {
          arrive(base.x - 6, westCrossing);
          arrive(gate.x - .5, eastCrossing);
        }
      }
    }
    for (let i = 0; i < 12; i++) step('', gate);
  }
  for (let wave = 1; wave <= 3; wave++) {
    const [first, next] = planWave(session.run).queue;
    const west = first.lane === 'west', gate = geometry.spawn(first.lane);
    const outward = west ? 'A' : 'D', inward = west ? 'D' : 'A';
    prepare(wave, gate, west);
    if (player().weaponId !== starter || session.run.vehicle !== vehicle ||
        session.run.weapons[starter].type !== weaponType) throw new Error('Loadout changed');
    const row = {wave, minHp: player().hp, cleared: false};
    report.waves.push(row);
    action('start-wave');
    for (let tick = 0; tick < 450 && session.run.phase === 'battle' && !session.run.stats.deaths; tick++) {
      let target = world().enemies.find(e => wave !== 3 || (e.x < world().base.x) === west);
      let key = '', fire = !!target;
      if (wave === 2) {
        // Let the carrier leave the gate, then circle its slow turret.
        if (target?.carrier && weaponType === 'tesla') {
          // The carrier now drives in from the edge, off the old pre-aimed centre line.
          const aim = Math.atan2(target.y - player().y, target.x - player().x) - player().angle;
          fire = Math.abs(Math.atan2(Math.sin(aim), Math.cos(aim))) < .12;
        } else if (target?.carrier && flame) {
          const elapsed = tick - Math.round((first.at + 1.9) * 10);
          fire = elapsed >= 0;
          if (fire) key = elapsed < 7 ? outward : elapsed < 14 ? 'S' : elapsed < 19 ? inward : 'W';
        } else if (report.carrier && tick < Math.round((next.at - .3) * 10)) {
          // Stop moving before the next arrival to avoid dragging fire across the hull.
          if ((player().x - gate.x) * (west ? 1 : -1) > .5) key = outward;
          else if (player().y > gate.y - 2) key = 'W';
          else if (player().y < gate.y - 2.5) key = 'S';
        }
      }
      // Rejoin HQ after clearing the main entrance if the small group got past.
      if (wave === 3 && !world().queue.length && !target && world().enemies.length) {
        target = world().enemies[0];
        const p = player();
        fire = true;
        if (west && p.x < gate.x + 4.5 && p.y < westCrossing - .1) key = 'S';
        else if (Math.abs(p.x - world().base.x) > 3.5) key = inward;
        else if (Math.hypot(p.x - target.x, p.y - target.y) > 3.4 || !geometry.visible(session.run, p, target)) {
          key = Math.abs(p.y - target.y) > .4 ? (p.y < target.y ? 'S' : 'W') : inward;
        }
      }
      step(key, target || gate, fire);
    }
    row.cleared = session.run.phase === 'prep' && session.run.wave === wave + 1;
    row.baseHp = world().base.hp;
    if (!row.cleared) break;
  }
  report.baseHp = world().base.hp;
  report.deaths = session.run.stats.deaths;
  report.passed = report.deaths === 0 && report.baseHp > 0 && report.trophies === 1 &&
    !!report.carrier?.byPlayer && report.waves.length === 3 && report.waves.every(w => w.cleared && w.minHp > 0);
  return report;
}

function runOpeningMatrix() {
  const results = [];
  // The staged route needs the carrier to follow wave one, then the main
  // group to switch sides. Use the tutorial and its mirrored playtest.
  for (const [seed, lane] of [[1, 'west'], [696, 'east']]) {
    for (const arenaId of ['fork', 'courtyard']) {
      for (const vehicle of ['tracks', 'wheels']) {
        for (const weaponType of ['cannon', 'tesla', 'flame']) {
          const result = runOpening({arenaId, seed, vehicle, weaponType});
          if (result.lane !== lane) throw new Error('Seed ' + seed + ' no longer exercises ' + lane);
          results.push(result);
        }
      }
    }
  }
  return results;
}

if (require.main === module) {
  const results = runOpeningMatrix();
  console.table(results.map(r => ({
    arena: r.arenaId, gate: r.lane, vehicle: r.vehicle, weapon: r.weaponType,
    minHpByWave: r.waves.map(w => w.minHp).join(' / '), afterHeavy: r.carrier?.playerHp,
    hq: r.baseHp, deaths: r.deaths, passed: r.passed
  })));
  if (results.some(r => !r.passed)) process.exitCode = 1;
}

module.exports = {runOpening, runOpeningMatrix};
