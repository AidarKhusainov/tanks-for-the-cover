'use strict';

const { BLUEPRINTS } = require('../../content/economy.js');
const { weaponStats } = require('./weapons.js');
const { BARRICADE_SPEED, slowIntervals, circleInterval, slowsAt, isSlowedEnemy } = require('./barricades.js');

const EPS = 1e-8;

function zones(run, actor, end) {
  const intervals = [];
  if (actor.kind === 'player') return intervals;
  const dx = end.x - actor.x, dy = end.y - actor.y;
  const wire = isSlowedEnemy(actor);
  for (const point of run.world.emplacements) {
    if (point.hp <= 0) continue;
    const barrier = point.kind === 'barricade';
    if (wire && barrier && point.sections?.length) {
      for (const [a,b] of slowIntervals(point.sections, actor.r, actor, end))
        intervals.push([a,b,BARRICADE_SPEED,point.id]);
    }
    const id = barrier ? 'barrier-slow' : 'point-slow';
    if (!point.upgrades?.includes(id)) continue;
    const spec = BLUEPRINTS[id];
    const radius = spec.radius ?? weaponStats(run,point)?.range;
    if (!radius) continue;
    const interval = circleInterval(actor,dx,dy,dx*dx+dy*dy,point.x,point.y,radius);
    if (interval) intervals.push([...interval,spec.speed,barrier ? point.id : null]);
  }
  return intervals;
}

// Split at wire and radius boundaries. Both the preview and the simulation
// count only the strongest effect on each piece, even across a waypoint.
function travel(intervals, length, budget = Infinity) {
  const cuts = [0,1,...intervals.flatMap(([a,b]) => [a,b])].sort((a,b) => a-b);
  let fraction = 0, wire = 0, spent = 0;
  for (const endFraction of cuts) {
    if (endFraction <= fraction) continue;
    let speed = 1;
    for (const [a,b,factor] of intervals) {
      if (a <= fraction && b >= endFraction) speed = Math.min(speed,factor);
    }
    const needed = (endFraction - fraction) * length / speed;
    const cost = Math.min(needed,budget-spent);
    spent += cost;
    if (speed === BARRICADE_SPEED) wire += cost;
    if (cost < needed) {
      fraction += cost * speed / length;
      break;
    }
    fraction = endFraction;
  }
  return {fraction,wire,spent};
}

function measureTravel(run, actor, points, barricadeIds) {
  if (!points) return null;
  const from = {...actor};
  let weighted = 0, extra = 0;
  for (const end of points) {
    const length = Math.hypot(end.x-from.x,end.y-from.y);
    if (length <= EPS) continue;
    const intervals = zones(run,from,end);
    for (const [,,,id] of intervals) if (id) barricadeIds.add(id);
    const {spent} = travel(intervals,length);
    weighted += spent;
    extra += spent - length;
    from.x = end.x;
    from.y = end.y;
  }
  return {weighted,extra};
}

function driveWithBarricades(run, actor, end, budget, dt, move) {
  if (!run.world.emplacements.length || budget <= EPS) return move(end);
  const length = Math.hypot(end.x-actor.x,end.y-actor.y);
  if (length <= EPS) return move(end);
  const intervals = zones(run,actor,end);
  if (!intervals.length) return move(end);
  const {fraction,wire,spent} = travel(intervals,length,budget);
  const result = move({x:actor.x+(end.x-actor.x)*fraction,y:actor.y+(end.y-actor.y)*fraction});
  if (isSlowedEnemy(actor)) {
    const rest = slowsAt(run,actor) ? Math.max(0,budget-spent) : 0;
    actor.barricadeStepSeconds = dt * Math.min(1,(wire+rest)/budget);
  }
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

module.exports = { driveWithBarricades, recordBarricadeSlowdown, measureTravel };
