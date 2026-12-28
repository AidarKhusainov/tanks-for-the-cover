'use strict';

// One hidden layer. The last coefficient in each row is its bias.
// Only this forward pass and the checked-in parameters ship with the game.
function linear(input, row) {
  let sum = row[input.length];
  for (let i = 0; i < input.length; i++) sum += input[i] * row[i];
  return sum;
}

function valid(values, size) {
  if (!Array.isArray(values) || values.length !== size) return false;
  for (let i = 0; i < size; i++) if (!Number.isFinite(values[i])) return false;
  return true;
}

function predict(features, weights = require('./commander-weights.js')) {
  if (!valid(features, 18) || weights?.version !== 1) return null;
  const {hidden, output} = weights;
  if (!Array.isArray(hidden) || hidden.length !== 16 ||
      !Array.isArray(output) || output.length !== 4) return null;
  const state = [];
  for (const row of hidden) {
    if (!valid(row, 19)) return null;
    state.push(Math.tanh(linear(features, row)));
  }
  const scores = [];
  for (const row of output) {
    if (!valid(row, 17)) return null;
    scores.push(linear(state, row));
  }
  return valid(scores, 4) ? scores : null;
}

module.exports = { predict, linear };
