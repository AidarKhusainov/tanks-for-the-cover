'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const modelPath = '../experiments/tank-roguelite/src/domain/battle/commander-model.js';
const weightsPath = '../experiments/tank-roguelite/src/domain/battle/commander-weights.js';

test('Commander learns opposite responses from paired rewards and reproduces the same weights', () => {
  const { fit } = require('../tools/commander-training.cjs');
  const { predict } = require(modelPath);
  const west = [1,0,0,0,1,0,.5,.5,0,0, 0,0,0,0, 1,0,0,0];
  const east = [1,0,0,0,1,0,.5,.5,0,0, 0,0,0,0, 0,1,0,0];
  const data = [{x:west, returns:[0,18,0,0]}, {x:east, returns:[0,0,18,0]}];
  const weights = fit(data);
  assert.deepEqual(weights, fit(data));
  for (const [i, features] of [west,east].entries()) {
    const scores = predict(features, weights);
    assert.equal(scores.indexOf(Math.max(...scores)), i + 1);
  }
});

test('Shipped policy is small, finite and fails closed for malformed parameters or observations', () => {
  const { predict } = require(modelPath);
  const weights = require(weightsPath);
  const input = Array(18).fill(0);
  const scores = predict(input);
  assert.ok(fs.statSync(require.resolve(weightsPath)).size <= 50 * 1024);
  assert.equal(scores.length, 4);
  assert.ok(scores.every(Number.isFinite));
  const pack = input.slice();
  pack[6] = 5 / 4;
  assert.ok(predict(pack).every(Number.isFinite));
  assert.equal(predict(input.slice(1)), null);
  assert.equal(predict([...input.slice(1), NaN]), null);
  assert.equal(predict(input, {...weights, version:0}), null);
  assert.equal(predict(input, {...weights, hidden:[]}), null);
  const corrupt = structuredClone(weights);
  corrupt.output[1][1] = Infinity;
  assert.equal(predict(input, corrupt), null);
});

test('Training replays a real wave reproducibly, branching from the same diagnostic state', () => {
  const { fixture, play } = require('../tools/commander-arena.cjs');
  const scene = fixture({arenaId:'fork', seed:1, wave:9, style:'intercept'});
  const before = structuredClone(scene);
  const a = play(scene, () => 0);
  const b = play(scene, () => 3);
  assert.deepEqual(play(scene, () => 0), a);
  assert.deepEqual(scene, before);
  assert.equal(a.outcome, 'cleared');
  assert.equal(a.damage, 18);
  assert.equal(a.seconds, 18.45);
  assert.equal(b.damage, 27);
  assert.equal(b.outcome, 'cleared');
  assert.ok(a.log.length > 1);
  assert.deepEqual(a.log[0].x, b.log[0].x);
  assert.notDeepEqual(a.log[0].action, b.log[0].action);
});
