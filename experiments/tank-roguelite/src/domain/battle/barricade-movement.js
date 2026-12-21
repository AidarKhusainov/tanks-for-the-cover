'use strict';

const { BARRICADE_SPEED, activeSections, slowIntervals, slowFraction, slowsAt, isSlowedEnemy } = require('./barricades.js');

const EPS = 1e-8;

// Integrate across the boundaries crossed in this step. The budget is the
// distance available at free speed, including any fraction left at a waypoint.
function limitTravel(sections, actor, end, budget) {
  const length = Math.hypot(end.x - actor.x, end.y - actor.y);
  if (!length) return end;
  let previous = 0;
  for (const [start, finish] of slowIntervals(sections, actor.r, actor, end)) {
    const dry = (start - previous) * length;
    if (budget <= dry) return position(previous + budget / length);
    budget -= dry;
    const wet = (finish - start) * length / BARRICADE_SPEED;
    if (budget <= wet) return position(start + budget * BARRICADE_SPEED / length);
    budget -= wet;
    previous = finish;
  }
  return position(Math.min(1, previous + budget / length));

  function position(fraction) {
    return { x: actor.x + (end.x - actor.x) * fraction, y: actor.y + (end.y - actor.y) * fraction };
  }
}

function driveWithBarricades(run, actor, end, budget, dt, move) {
  const sections = isSlowedEnemy(actor) && activeSections(run);
  if (!sections?.length || budget <= EPS) return move(end);

  const from = { x: actor.x, y: actor.y };
  const result = move(limitTravel(sections, actor, end, budget));
  const distance = Math.hypot(actor.x - from.x, actor.y - from.y);
  const wet = distance * slowFraction(sections, actor.r, from, actor) / BARRICADE_SPEED;
  const dry = distance - wet * BARRICADE_SPEED;
  const rest = slowsAt(run, actor) ? Math.max(0, budget - dry - wet) : 0;
  actor.barricadeStepSeconds = dt * Math.min(1, (wet + rest) / budget);
  return result;
}

function recordBarricadeSlowdown(run, actor, dt) {
  if (!isSlowedEnemy(actor)) return;
  const elapsed = actor.barricadeStepSeconds ?? (slowsAt(run, actor) ? dt : 0);
  delete actor.barricadeStepSeconds;
  if (elapsed <= EPS) return;
  const stats = run.world.barricadeSlow ??= { enemyIds: [], seconds: 0 };
  if (!stats.enemyIds.includes(actor.id)) stats.enemyIds.push(actor.id);
  stats.seconds += elapsed;
}

module.exports = { driveWithBarricades, recordBarricadeSlowdown };
