'use strict';

const {random} = require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {linear} = require('../experiments/tank-roguelite/src/domain/battle/commander-model.js');

function init(draw) {
  const layer = (n,m) => Array.from({length:m}, () =>
    [...Array.from({length:n}, () => (draw() * 2 - 1) * Math.sqrt(6 / (n+m))), 0]);
  return {version:1, hidden:layer(18,16), output:layer(16,4)};
}

function trainExample({hidden, output}, {x, y}, rate) {
  const h = hidden.map(row => Math.tanh(linear(x, row)));
  const residual = output.map((row,i) => linear(h, row) - y[i]);
  const gradient = h.map((value,i) => (1 - value * value) *
    output.reduce((sum,row,j) => sum + residual[j] * row[i], 0));
  function step(layer, input, delta) {
    for (const [i,row] of layer.entries()) {
      for (let j = 0; j < input.length; j++) {
        row[j] -= rate * (delta[i] * input[j] + .001 * row[j]);
      }
      row[input.length] -= rate * delta[i];
    }
  }
  step(output, h, residual);
  step(hidden, x, gradient);
}

// A training row branches at a single decision. Learn relative value:
// previous damage and difficulty of the fixture cancel within each row.
// Ties carry no ranking signal. Bound the influence of outlier battles.
function fit(rows, previous) {
  const draw = random(previous ? 913 : 719);
  const weights = previous ? structuredClone(previous) : init(draw);
  const examples = [];
  for (const {x,returns} of rows) {
    const span = Math.max(...returns) - Math.min(...returns);
    if (!span) continue;
    const mean = returns.reduce((a,b) => a+b) / 4;
    const y = returns.map(v => (v - mean) / Math.max(9,span));
    examples.push({x,y});
    // Flipping the order of the two attack groups also flips the labels.
    if (x[3] || x[4] || x[5]) {
      examples.push({x:[...x.slice(3,6),...x.slice(0,3),x[7],x[6],x[9],x[8],...x.slice(10)],
        y:[y[0],y[2],y[1],y[3]]});
    }
  }
  if (!examples.length) throw new Error('No informative rollouts');
  const epochs = 48;
  for (let epoch=0; epoch<epochs; epoch++) {
    for (let i=examples.length-1; i>0; i--) {
      const j = Math.floor(draw() * (i + 1));
      [examples[i], examples[j]] = [examples[j], examples[i]];
    }
    const rate = (previous ? .008 : .025) * (1 - .95 * epoch / epochs);
    for (const row of examples) trainExample(weights, row, rate);
  }
  return JSON.parse(JSON.stringify(weights, (k,v) => typeof v === 'number' ? +v.toFixed(7) : v));
}

module.exports = { fit };
