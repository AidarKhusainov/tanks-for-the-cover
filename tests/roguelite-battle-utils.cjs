'use strict';

function makeRun() {
  return {
    id: 'r1', mode: 'run', phase: 'battle', paused: false, wave: 1, vehicle: 'tracks',
    time: 0, waveDamage: 0, upgrades: [], stats: { kills: 0, deaths: 0, shots: 0 },
    weapons: { 'r1:starter': { id: 'r1:starter', type: 'cannon', source: null, upgrades: [], location: { kind: 'tank' } } },
    world: {
      time: 0, player: { id: 'player', kind: 'player', side: 'player', x: 2, y: 2, r: .45, hp: 90, maxHp: 90, alive: true, angle: 0, bodyAngle: 0, speed: 0, cooldown: 0, respawn: 0, weaponId: 'r1:starter', upgrades: [] },
      base: { id: 'base', kind: 'base', side: 'player', x: 30, y: 12, w: 2, h: 2, hp: 170, maxHp: 170, weaponId: null, cooldown: 0 },
      enemies: [], wrecks: [], emplacements: [], mines: [], projectiles: [], effects: [], queue: []
    }
  };
}

function enemy(data = {}) {
  return { id: 'e1', kind: 'enemy', side: 'enemy', type: 'medium', weaponType: 'cannon', carrier: false, x: 6, y: 2, r: .45, hp: 80, maxHp: 80, angle: Math.PI, bodyAngle: Math.PI, cooldown: 100, alive: true, ...data };
}

function colliders(run) {
  return [run.world.base, run.world.player, ...run.world.enemies, ...run.world.wrecks, ...run.world.emplacements].filter(o => o.hp > 0 && o.alive !== false);
}

function intersect(from, to, o, pad = 0) {
  if (o.w) {
    let lo = 0, hi = 1;
    for (const [axis, size] of [['x', 'w'], ['y', 'h']]) {
      const d = to[axis] - from[axis], a = o[axis] - o[size] / 2 - pad, b = o[axis] + o[size] / 2 + pad;
      if (Math.abs(d) < 1e-10) { if (from[axis] < a || from[axis] > b) return null; continue; }
      const t1 = (a - from[axis]) / d, t2 = (b - from[axis]) / d;
      lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      if (lo > hi) return null;
    }
    return lo;
  }
  const dx = to.x - from.x, dy = to.y - from.y, ox = from.x - o.x, oy = from.y - o.y;
  const a = dx * dx + dy * dy, b = 2 * (ox * dx + oy * dy), c = ox * ox + oy * oy - (o.r + pad) ** 2;
  if (c < 0) return 0;
  if (!a || b * b - 4 * a * c < 0) return null;
  const t = (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

function makeGeometry(overrides = {}) {
  const arena = { id: 'test', width: 40, height: 24, walls: [], niche: { x: 2, y: 2, w: 2, h: 2 }, playerStart: { x: 2, y: 2 } };
  const geometry = {
    arena,
    surfaceAt: () => 'road', spawn: () => ({ x: 1, y: 12 }), inGate: (x) => x < 1.5,
    raycast(run, from, to, { excludeIds = [] } = {}) {
      let best = null;
      for (const object of [...arena.walls.map(w => ({ ...w, kind: 'wall' })), ...colliders(run)]) {
        if (object.id === from.id || excludeIds.includes(object.id)) continue;
        const t = intersect(from, to, object);
        if (t !== null && (!best || t < best.t)) best = { t, kind: object.kind, object };
      }
      return best;
    },
    visible(run, from, to, options) {
      const hit = geometry.raycast(run, from, to, options);
      return !hit || hit.object.id === to.id;
    },
    positionFree(run, actor, x, y, { ignoreWrecks = false, ignoreActors = false } = {}) {
      if (x < actor.r || y < actor.r || x > 40 - actor.r || y > 24 - actor.r) return false;
      return [...arena.walls, ...colliders(run)].every(o => {
        if (o.id === actor.id || (ignoreWrecks && o.kind === 'wreck') || (ignoreActors && ['player', 'enemy'].includes(o.kind))) return true;
        return intersect({ x, y }, { x, y }, o, actor.r - 1e-6) === null;
      });
    },
    segmentFree(run, actor, from, to) {
      return geometry.positionFree(run, actor, from.x, from.y) &&
        geometry.positionFree(run, actor, to.x, to.y) &&
        [...arena.walls, ...colliders(run)].every(object =>
          object.id === actor.id || intersect(from, to, object, actor.r - 1e-6) === null);
    },
    move(run, actor, dx, dy) {
      for (const [axis, value] of [['x', dx], ['y', dy]]) {
        const count = Math.max(1, Math.ceil(Math.abs(value) / .04));
        for (let i = 0; i < count; i++) {
          const x = actor.x + (axis === 'x' ? value / count : 0), y = actor.y + (axis === 'y' ? value / count : 0);
          if (geometry.positionFree(run, actor, x, y)) Object.assign(actor, { x, y });
        }
      }
    },
    path(run, actor, target, { ignoreWrecks = false } = {}) {
      const blockers = [...arena.walls, ...colliders(run)].filter(o => o.id !== actor.id && o.id !== target.id && o.kind !== 'player' && o.kind !== 'enemy' && !(ignoreWrecks && o.kind === 'wreck'));
      if (blockers.some(o => intersect(actor, target, o, actor.r) !== null)) return null;
      const dx = target.x - actor.x, dy = target.y - actor.y, d = Math.hypot(dx, dy), stop = (target.r || target.w / 2 || 0) + actor.r + .03;
      return [{ x: actor.x, y: actor.y }, { x: target.x - dx / d * stop, y: target.y - dy / d * stop }];
    },
    returnPosition(run) {
      return geometry.positionFree(run, run.world.player, 2, 2) ? { x: 2, y: 2 } : null;
    },
    ...overrides
  };
  return geometry;
}

function advance(run, seconds, geometry, input = {}, events = []) {
  const { stepBattle } = require('../experiments/tank-roguelite/src/domain/battle/simulation.js');
  let result;
  for (let i = 0; i < Math.round(seconds * 60); i++) result = stepBattle(run, 1 / 60, input, geometry, (type, detail) => events.push({ type, ...detail }));
  return result;
}

module.exports = { makeRun, enemy, makeGeometry, advance };
