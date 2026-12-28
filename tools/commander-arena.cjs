'use strict';

const assert = require('node:assert/strict');
const {compileFunction} = require('node:vm');
const {spatialSource} = require('../experiments/tank-roguelite/build.cjs');
const {createPolicy} = require('./roguelite-scenes.cjs');
const {createRun} = require('../experiments/tank-roguelite/src/domain/run/state.js');
const {createSession} = require('../experiments/tank-roguelite/src/application/session.js');
const {createCommander} = require('../experiments/tank-roguelite/src/domain/battle/commander.js');

// Use the same Geometry as the HTML in this worker's JS realm. Crossing
// vm.createContext's proxy in every raycast dwarfs the cost of inference.
const core = compileFunction('const globalThis = {};\n' + spatialSource() +
  '\nreturn globalThis.TankCore;')();

function fixture({arenaId, seed, wave, style, memory}) {
  const run = createRun({id:1, mode:'diagnostic', arenaId, seed});
  Object.assign(run, {wave, phase:'prep'});
  if (memory) run.commander = structuredClone(memory);
  const session = createSession({core, initialRun:run});
  const {geometry} = session.simulation;
  const {base,player} = session.run.world;
  const home = {x:base.x + 2.5, y:base.y - .5};
  const west = {x:base.x - 5, y:base.y - .5};
  const east = {x:base.x + 9, y:base.y - .5};
  const north = {x:base.x, y:base.y - 5};
  const spot = {intercept:east, west, east, north, home, engineer:home, feint:west, ambush:north, sortie:home}[style];
  assert.ok(spot, style);
  // Check the hull on each arena. Keep the same legal fallback for all arms.
  const anchor = [spot,home,west,north].find(p => geometry.positionFree(session.run, player, p.x, p.y));
  assert.ok(anchor);
  Object.assign(player, anchor);
  let spent = 0;
  if (style === 'engineer') {
    const s = session.run;
    s.scrap = 3;
    const body = {id:'foundation', kind:'wreck', type:'medium', x:base.x, y:base.y - 4, r:.45, hp:40, maxHp:40};
    assert.ok(geometry.positionFree(s, body, body.x, body.y));
    s.world.wrecks.push(body);
    const result = session.action('workshop', {command:{type:'build', kind:'mine', wreckId:body.id}});
    assert.ok(result.ok, result.reason);
    spent = result.cost;
  }
  assert.ok(session.action('start-wave').ok);
  return {run:session.run, style, anchor, spent};
}

function defender(session, style, anchor) {
  const policy = createPolicy(session);
  return () => {
    const {player, waveTime:t} = session.run.world;
    const input = policy.input();
    if (!player.alive || style === 'intercept') return input;
    // Stay near the assigned post until a sortie or until the final sweep.
    // The held-out ambush patrol does the opposite of the training feint.
    if (style === 'ambush' && t < 5) return input;
    if (style === 'sortie' && t >= 4 && t < 8) return input;
    const hold = {home:12, engineer:10, feint:8, ambush:11, sortie:12}[style] ?? 3;
    if (t >= hold) return input;
    const distance = Math.hypot(player.x - anchor.x, player.y - anchor.y);
    if (distance < 1.6) return input;
    return {...input, ...policy.moveToward(anchor)};
  };
}

// The attacker can choose from exactly the information gated by createCommander.
// The diagnostic defender is deliberately stronger (createPolicy knows the queue).
function play(scene, choose) {
  const {run:initialRun,style,anchor,spent} = scene;
  const session = createSession({core,initialRun});
  const log = [];
  let fault;
  if (choose) {
    session.simulation.geometry.commander = createCommander(x => {
      let action;
      // The production controller contains prediction faults. In a study a
      // missing decision is an invalid comparison and must abort the replay.
      try {
        action = choose(x, log.length);
        assert.ok(Number.isInteger(action) && action >= 0 && action < 4);
      } catch (error) {
        fault = error;
        throw error;
      }
      log.push({x:x.slice(),action});
      return [0,1,2,3].map(i => Number(i === action));
    });
  }
  const input = defender(session, style, anchor);
  const run = session.run;
  const limit = Math.max(90, run.world.duration + 1);
  while (run.phase === 'battle' && run.time < limit) session.step(.1, input());
  if (fault) throw fault;
  if (choose) assert.ok(log.length);
  const events = session.drainEvents();
  const hp = run.world.base.hp;
  const timeout = run.phase === 'battle';
  return {
    log, memory:run.commander, hp, damage:initialRun.world.base.hp - hp,
    deaths:run.stats.deaths, spent, seconds:+run.time.toFixed(3),
    stuck:events.filter(e => e.type === 'group-stuck').length,
    outcome:timeout ? 'timeout' : run.result?.outcome || 'cleared'
  };
}

// Time an actual decision, including a fresh visibility sample, observation,
// model validation and role selection. Hold the field still between samples.
function benchmark() {
  const scene = fixture({arenaId:'fork',seed:1,wave:9,style:'intercept'});
  const session = createSession({core,initialRun:scene.run});
  const input = defender(session, scene.style, scene.anchor);
  const geometry = session.simulation.geometry;
  const command = geometry.commander = createCommander();
  for (let i=0; i<60; i++) session.step(.1, input());
  const {run} = session;
  const state = run.commander;
  const n = state.samples.length;
  function measure(rounds) {
    const start = performance.now();
    for (let i=0; i<rounds; i++) {
      state.samples.length = n;
      state.nextSample = state.nextOrder = 0;
      command(run, geometry);
    }
    assert.ok(state.scores);
    return (performance.now() - start) * 1000 / rounds;
  }
  measure(2000);
  return {units:run.world.enemies.length, microseconds:measure(20000)};
}

module.exports = { fixture, play, benchmark };
