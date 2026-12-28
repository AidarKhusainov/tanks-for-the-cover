'use strict';

const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');
const assert = require('node:assert/strict');
const {fit} = require('./commander-training.cjs');
const {fixture, play, benchmark} = require('./commander-arena.cjs');
const {predict} = require('../experiments/tank-roguelite/src/domain/battle/commander-model.js');

const styles = ['intercept','west','east','north','home','engineer','feint'];
const {max, min} = Math;
const sum = a => a.reduce((s,v) => s+v, 0);
const modes = ['stock','rule','masked','model'];
function scenarios(arenas, seeds, waves, defenders) {
  const scenes = [];
  for (const arenaId of arenas) for (const seed of seeds)
    for (const wave of waves) for (const style of defenders)
      scenes.push({arenaId, seed, wave, style});
  return scenes;
}

// Disjoint keys and an unseen ambush bot. Never use the test set to fit weights.
const train = scenarios(['fork'], [1,2,5,9,14,19,26,30], [3,4,6,9], styles);
const improve = scenarios(['fork'], [3,7,10,15,24,33], [6,7,9,11], styles);
// Model a switch between waves without disclosing either bot identity.
const shifts = {west:'engineer', east:'north', north:'east', engineer:'intercept',
  home:'west', intercept:'feint', feint:'home'};
const adapt = train.map(spec => ({...spec, previous:shifts[spec.style]}));
const validation = scenarios(['fork'], [31,32,34], [3,4,6,9], styles);
const initialTest = [
  // Unseen wave rosters (including lane order, carriers and X slots).
  ...scenarios(['fork','courtyard'], [84,85,87], [3,6], [...styles,'ambush']),
  ...scenarios(['fork','courtyard'], [81,85,87], [9], [...styles,'ambush']),
  // All six wave-4 gate orders occurred in training. Change the arena.
  ...scenarios(['courtyard'], [81,95,103], [4], [...styles,'ambush']),
  ...scenarios(['fork-large','mill-crossing','mirage-gardens'], [106], [4,9], ['intercept','engineer','ambush'])
];

// The first test motivated a training change. Reserve new rosters, a new
// defender (sortie) and different seeds for the final transfer check.
const test = [
  ...[[3,[130]], [6,[121,152]], [7,[122]], [9,[125,128,134,135,139,143]], [11,[120,121]]]
    .flatMap(([wave,seeds]) => scenarios(['fork','courtyard'],seeds,[wave],[...styles,'ambush','sortie'])),
  ...scenarios(['fork-large','mill-crossing','mirage-gardens'],[122],[6,7],['intercept','engineer','sortie'])
];

function policy(weights, masked = false) {
  return x => {
    const scores = predict(masked ? [...x.slice(0,14),0,0,0,0] : x, weights);
    return scores.indexOf(max(...scores));
  };
}

// Draw attention on the defended flank. Bypass it with the other column.
// If the defender only covers HQ, keep all columns moving forward.
function rule(x) {
  const attention = lane => sum(x.slice(lane,lane+3).map((v,i) =>
    v * (x[10+i] + x[14+i] * .5)));
  const a = attention(0), b = attention(3);
  return a === b ? 3 : a > b ? 2 : 1;
}

function prepare(spec, choose) {
  const previous = play(fixture({...spec, wave:spec.wave-1, style:spec.previous ?? spec.style}), choose);
  assert.notEqual(previous.outcome, 'timeout');
  const memory = previous.outcome === 'cleared' ? previous.memory : undefined;
  return fixture({...spec, memory});
}

function explore(spec, weights) {
  const choose = weights ? policy(weights) : () => 0;
  const scene = prepare(spec, choose);
  const baseline = play(scene, choose);
  const rows = [];
  let plays = 2;
  const reward = result => result.outcome === 'timeout' ? -170 : result.damage;
  for (const [index,{x,action}] of baseline.log.entries()) {
    // No light or guard in either column can take an order.
    if (!x.slice(6,10).some(Boolean)) continue;
    const returns = [];
    const two = x.slice(3,6).some(Boolean);
    for (const alternative of two ? [0,1,2,3] : [0,1]) {
      if ((two ? action : action & 1) === alternative) {
        returns.push(reward(baseline));
        continue;
      }
      const result = play(scene, (input, t) => {
        if (t !== index) return choose(input);
        assert.deepEqual(input, x);
        return alternative;
      });
      plays++;
      returns.push(reward(result));
    }
    if (!two) returns.push(...returns);
    rows.push({x,returns});
  }
  return {plays, rows};
}

function evaluate(spec, weights) {
  const scene = prepare(spec, () => 0);
  const arms = {};
  for (const [i,choose] of [null,rule,policy(weights,true),policy(weights)].entries()) {
    const {log,memory,...metrics} = play(scene, choose);
    arms[modes[i]] = {...metrics, orders:log.map(d => d.action).join('')};
  }
  // On identical current fields, transplant only memories of a previous
  // defense at a different post. Lost warm-ups leave no usable history.
  const other = {west:'home',home:'east',east:'west',feint:'home',engineer:'west',north:'home',
    intercept:'west',ambush:'east',sortie:'feint'}[spec.style];
  if (scene.run.commander && !spec.previous && spec.arenaId === 'fork') {
    const alternate = prepare({...spec, style:other}, () => 0);
    if (alternate.run.commander) {
      scene.run.commander = alternate.run.commander;
      const {log,memory,...metrics} = play(scene, policy(weights));
      arms.switched = {...metrics, from:other, orders:log.map(d => d.action).join('')};
    }
  }
  return {spec,history:!!scene.run.commander,...arms};
}

function summary(results) {
  const report = {};
  for (const mode of modes) {
    const runs = results.map(r => r[mode]);
    const total = field => sum(runs.map(r => r[field]));
    const delta = results.map(r => r.model.damage - r[mode].damage);
    report[mode] = {
      n:runs.length, damage:total('damage'), hp:total('hp'), deaths:total('deaths'),
      spent:total('spent'), seconds:+total('seconds').toFixed(2), stuck:total('stuck'),
      cleared:runs.filter(r => r.outcome === 'cleared').length,
      lost:runs.filter(r => r.outcome === 'lost').length,
      timeout:runs.filter(r => r.outcome === 'timeout').length,
      more:delta.filter(d => d>0).length, less:delta.filter(d => d<0).length,
      orders:[0,1,2,3].map(a => sum(runs.map(r => r.orders.split(String(a)).length-1)))
    };
  }
  const paired = results.filter(r => r.switched);
  if (paired.length) report.switched = {
    n:paired.length,
    differentOrders:paired.filter(r => r.model.orders !== r.switched.orders).length,
    moreDamage:paired.filter(r => r.model.damage < r.switched.damage).length,
    lessDamage:paired.filter(r => r.model.damage > r.switched.damage).length,
    delta:sum(paired.map(r => r.switched.damage - r.model.damage))
  };
  return report;
}

// Give each worker a stable slice. Restore scenario order before gradient updates.
async function simulate(scenes, stage, weights) {
  const count = Number(process.env.COMMANDER_JOBS || 4);
  assert.ok(Number.isInteger(count) && count >= 1 && count <= 8);
  const batches = Array.from({length:count}, (_,i) =>
    scenes.filter((s,k) => k % count === i));
  const output = Array(scenes.length);
  await Promise.all(batches.map((batch,i) => new Promise((resolve,reject) => {
    const worker = new Worker(__filename,{workerData:{batch,stage,weights}});
    let k = i;
    worker.on('message', item => { output[k] = item; k += count; });
    worker.on('error', reject);
    worker.on('exit', code => code ? reject(new Error('Worker exited '+code)) : resolve());
  })));
  assert.equal(output.filter(Boolean).length, scenes.length);
  return output;
}

async function learn(scenes, previous, replay = []) {
  const results = await simulate(scenes,'explore',previous);
  const rows = results.flatMap(r => r.rows);
  console.error({battles:sum(results.map(r => r.plays)), states:rows.length,
    informative:rows.filter(({returns:r}) => max(...r) > min(...r)).length});
  // Keep the first rollouts during policy improvement to retain coverage
  // of behavior that the new commander no longer encounters as frequently.
  const pool = [...replay,...rows];
  // Expose an additional copy of every third example without its history,
  // keeping its observed returns so missing history is not a novel input.
  if (scenes === adapt) {
    const masked = pool.filter((row,i) => i%3 === 0)
      .map(({x,returns}) => ({x:[...x.slice(0,14),0,0,0,0],returns}));
    pool.push(...masked);
  }
  return {weights:fit(pool, previous), rows};
}

async function main() {
  const command = process.argv[2];
  if (command === 'train' || command === 'initial') {
    const warm = await learn(train);
    const initial = await learn(improve, warm.weights, warm.rows);
    if (command === 'initial') {
      const results = await simulate(initialTest,'evaluate',initial.weights);
      console.error(summary(results));
      console.log(JSON.stringify(results));
      return;
    }
    const {weights:model} = await learn(adapt, initial.weights, [...warm.rows,...initial.rows]);
    const check = [...validation,...validation.map(spec => ({...spec,previous:shifts[spec.style]}))];
    console.error('validation', summary(await simulate(check,'evaluate',model)));
    console.log("'use strict';\nmodule.exports = " + JSON.stringify(model) + ";");
  } else if (command === 'test') {
    const weights = require('../experiments/tank-roguelite/src/domain/battle/commander-weights.js');
    const results = await simulate(test,'evaluate',weights);
    console.error(summary(results));
    console.log(JSON.stringify(results));
  } else if (command === 'bench') {
    console.log(benchmark());
  } else throw new Error('Usage: node tools/commander-study.cjs train|initial|test|bench');
}

if (!isMainThread) {
  const {batch,stage,weights} = workerData;
  for (const spec of batch)
    parentPort.postMessage(stage === 'explore' ? explore(spec,weights) : evaluate(spec,weights));
} else if (require.main === module) {
  main().catch(error => {console.error(error); process.exitCode = 1;});
}

module.exports = {summary};
