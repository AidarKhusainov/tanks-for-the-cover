'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createHeadlessSession } = require('../tests/roguelite-fixtures.cjs');
const { build } = require('../experiments/tank-roguelite/build.cjs');
const { createWeapon } = require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const { planWave } = require('../experiments/tank-roguelite/src/domain/run/waves.js');
const { ECONOMY } = require('../experiments/tank-roguelite/src/content/economy.js');
const { BATTLE, ENEMIES } = require('../experiments/tank-roguelite/src/content/vehicles.js');
const { weaponStats } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const { createPolicy, finaleMetrics } = require('./roguelite-scenes.cjs');

const STEP = .1;
const BOSS_STEP = 1 / 60;
const SEED = 1;
const ARENAS = ['fork', 'courtyard'];
const CHASSIS = ['tracks', 'wheels'];
const BRANCHES = planWave({id:1,wave:1,seed:SEED}).branches;
const OUTPUT = path.resolve(__dirname, '../experiments/tank-roguelite/verification/calibration-finale.json');
const BUILD = path.resolve(__dirname, '../experiments/tank-roguelite/tanks-roguelite.html');
const round = value => Math.round(value * 100) / 100;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function act(session, type, payload) {
  const result = session.action(type, payload);
  if (!result.ok) throw new Error(`${type}: ${result.reason}`);
  return result;
}

function createDiagnostic(arenaId, vehicle, weaponType) {
  const session = createHeadlessSession({ arenaId, seed: SEED });
  act(session, 'hangar');
  act(session, 'start-run', { arenaId, seed: SEED, vehicle, weaponType, mode: 'diagnostic' });
  session.drainEvents();
  return session;
}

function buildDefense(session, position, kind, index, weaponId) {
  const { run } = session;
  const body = {
    id: `${run.id}:calibration-foundation:${index}`, kind: 'wreck',
    type: kind === 'point' ? 'heavy' : 'medium', ...position,
    r: .45, hp: 45, maxHp: 45, expiresAfterWave: run.wave
  };
  run.world.wrecks.push(body);
  return act(session, 'workshop', { command: { type: 'build', wreckId: body.id, kind, weaponId } });
}

function placePlayer(session, position) {
  const { run, simulation } = session;
  const player = run.world.player;
  if (!simulation.geometry.positionFree(run, player, position.x, position.y)) {
    throw new Error(`Occupied player checkpoint at ${JSON.stringify(position)} on ${run.arenaId}`);
  }
  Object.assign(player, position);
}

function count(events, type, predicate = () => true) {
  return events.filter(event => event.type === type && predicate(event)).length;
}

function eventTime(event, from = 0) {
  return event ? round(event.battleTime - from) : null;
}

function metrics(run, events) {
  const playerCannon = event => event.mountId === 'player' && event.weaponType === 'cannon';
  const killed = events.filter(event => event.type === 'enemy-killed');
  const spawned = events.filter(event => event.type === 'enemy-spawned');
  const cannonShots = count(events, 'shot', playerCannon);
  const cannonDamageContacts = count(events, 'weapon-hit', playerCannon);
  const firstThreatByWave = events.filter(event => event.type === 'wave-start').map(start => {
    const threat = events.find(event => event.type === 'shot' && event.side === 'enemy' && event.wave === start.wave);
    return { wave: start.wave, seconds: eventTime(threat, start.battleTime) };
  });
  return {
    outcome: run.result?.outcome ?? 'incomplete',
    wave: run.wave,
    finale: finaleMetrics(run, events),
    battleSeconds: round(run.time),
    preparationSeconds: round(run.preparationTime),
    noContactMovementSeconds: round(run.noContactTime ?? 0),
    stalledGroupWarnings: count(events, 'group-stuck'),
    finalHqHp: round(run.world.base.hp),
    hqDamage: round(events.filter(event => event.type === 'base-damaged').reduce((sum, event) => sum + event.amount, 0)),
    pointLosses: count(events, 'point-destroyed'),
    playerDeaths: count(events, 'player-death'),
    firstPlayerHitSeconds: eventTime(events.find(event => event.type === 'weapon-hit' && event.mountId === 'player' && event.targetKind === 'enemy')),
    waveStartToFirstEnemyShotSeconds: firstThreatByWave,
    spawnToFirstThreatSeconds: Object.fromEntries(['medium', 'heavy'].map(type => {
      const pairs = spawned.filter(event => event.enemyType === type).flatMap(spawn => {
        const shot = events.find(event => event.type === 'shot' && event.mountId === spawn.enemyId);
        return shot ? [eventTime(shot, spawn.battleTime)] : [];
      });
      return [type, pairs];
    })),
    playerCannon: { shots: cannonShots, damageContacts: cannonDamageContacts, shotsWithoutDamageContact: cannonShots - cannonDamageContacts },
    interceptedBeforeFiring: killed.filter(death => !events.some(event => event.type === 'shot' && event.mountId === death.enemyId)).length,
    kills: killed.length
  };
}

function stageForWave(session, policy) {
  const { run, simulation } = session;
  const next = planWave(run).queue[0];
  const spot = { id: `stage:${next.lane}`, ...simulation.geometry.spawn(next.lane) };
  for (let frame = 0; frame < 200; frame++) {
    const player = run.world.player;
    if (player.alive && distance(player, spot) < 5.5 && simulation.geometry.visible(run, player, spot)) break;
    session.step(STEP, { ...policy.moveToward(spot), aimX: spot.x, aimY: spot.y });
  }
}

function playWaves(session, { lateCheckpoint, tactic = 'engage', stopAfterWave = 15 } = {}) {
  const policy = createPolicy(session);
  const events = [];
  const waves = [];
  const run = session.run;
  const deadline = Date.now() + 600000;
  let reason = null;
  let retreatSeconds = null;
  while (!run.result && !reason && run.wave <= stopAfterWave) {
    if (Date.now() >= deadline) { reason = 'wall-time-limit'; break; }
    if (run.phase === 'prep' || run.phase === 'deployment') {
      const wave = { wave: run.wave, start: run.time, hqBeforePreparation: run.world.base.hp };
      policy.prepare();
      if (!(lateCheckpoint && run.wave === 5)) stageForWave(session, policy);
      const response = session.action('start-wave');
      if (!response.ok) { reason = response.reason; break; }
      if (lateCheckpoint && run.wave === 5) run.world.player.hp = lateCheckpoint.playerHp;
      wave.hqAtWaveStart = run.world.base.hp;
      waves.push(wave);
    }
    const wave = waves.at(-1);
    const needIntervention = lateCheckpoint && run.wave === 5 && !run.stats.deaths && run.time - wave.start < 15;
    let input;
    if (needIntervention && tactic === 'deliberate-loss') input = {};
    if (needIntervention && tactic === 'engage') {
      const { player, enemies } = run.world;
      const threat = enemies.find(enemy => enemy.type === 'medium' &&
        player.hp <= ENEMIES.medium.damage && distance(player, enemy) < ENEMIES.medium.range + .6);
      // When one hit would end the duel, keep firing while leaving its range.
      if (threat) input = { ...policy.input(), x: player.x - threat.x, y: player.y - threat.y };
    }
    if (needIntervention && ['retreat', 'immediate-return'].includes(tactic) && retreatSeconds === null) {
      const niche = { ...session.simulation.geometry.arena.playerStart, id: 'retreat-to-niche' };
      if (distance(run.world.player, niche) < .7) retreatSeconds = round(run.time - wave.start);
      else input = policy.moveToward(niche);
    }
    if (needIntervention && tactic === 'retreat' && retreatSeconds !== null && run.time - wave.start < retreatSeconds + 2) {
      input = { ...policy.input(), x: 0, y: 0 };
    }
    session.step(STEP, input ?? policy.input());
    const batch = session.drainEvents();
    events.push(...batch);
    if (batch.some(event => event.type === 'wave-cleared')) {
      wave.battleSeconds = round(run.time - wave.start);
      wave.finalHqHp = round(run.world.base.hp);
    }
    if (run.time - wave.start > 240 || run.time > 1200) reason = 'battle-time-limit';
  }
  if (waves.length && !('battleSeconds' in waves.at(-1))) {
    waves.at(-1).battleSeconds = round(run.time - waves.at(-1).start);
    waves.at(-1).finalHqHp = round(run.world.base.hp);
  }
  return { reason, waves, events, retreatSeconds };
}

function lateCampaign({ vehicle, hqHp, tactic, stopAfterWave }) {
  const arenaId = 'fork';
  const session = createDiagnostic(arenaId, vehicle, 'cannon');
  const { run } = session;
  run.phase = 'prep';
  run.wave = 5;
  run.scrap = 10;
  run.world.base.hp = hqHp;
  run.world.enemies = [];
  const hqGun = createWeapon(run, 'tesla', { kind: 'reserve' }, { runId: run.id, wave: 4, enemyId: 'earlier-carrier' });
  const pointGun = createWeapon(run, 'flame', { kind: 'reserve' }, { runId: run.id, wave: 2, enemyId: 'first-carrier' });
  act(session, 'workshop', { command: { type: 'swap', weaponId: hqGun.id, target: { kind: 'base' } } });
  const point = { x: run.world.base.x + .8, y: 4.8 };
  buildDefense(session, point, 'point', 1, pointGun.id);
  // The second group on wave five comes from the west on key 1.
  const flank = planWave(run).groups[1].lane;
  if (flank !== 'west') throw new Error('Wave five requires a western follow-up group');
  const gate = session.simulation.geometry.spawn(flank);
  // Keep the same checkpoint for every tactic on a given chassis.
  const playerStart = { x: gate.x + 2.5, y: gate.y + (vehicle === 'wheels' ? 1 : -1), angle: Math.PI };
  placePlayer(session, playerStart);
  const playerHp = 18;
  const { events, waves, reason, retreatSeconds } = playWaves(session, { lateCheckpoint: { playerHp }, tactic, stopAfterWave });
  const death = events.find(event => event.type === 'player-death');
  const returned = death && events.find(event => event.type === 'player-return' && event.sequence > death.sequence);
  const hitAfterReturn = returned && events.find(event => event.type === 'weapon-hit' && event.mountId === 'player' && event.targetKind === 'enemy' && event.sequence > returned.sequence);
  return {
    arenaId, vehicle, hqHp, playerHp, playerStart, point, tactic, reason, ...metrics(run, events), waves, retreatSeconds,
    waveFiveDeathObserved: death?.wave === 5,
    firstDeathSeconds: eventTime(death),
    returnAfterDeathSeconds: eventTime(returned, death?.battleTime),
    enemyHitAfterDeathSeconds: eventTime(hitAfterReturn, death?.battleTime)
  };
}

function speedCampaign(arenaId, slowerType) {
  const baseline = { medium: ENEMIES.medium.speed, heavy: ENEMIES.heavy.speed };
  try {
    if (slowerType) ENEMIES[slowerType].speed *= .75;
    const session = createDiagnostic(arenaId, 'tracks', 'cannon');
    const { events, reason } = playWaves(session);
    return { arenaId, slowerType, speed: { medium: ENEMIES.medium.speed, heavy: ENEMIES.heavy.speed }, reason, ...metrics(session.run, events) };
  } finally {
    ENEMIES.medium.speed = baseline.medium;
    ENEMIES.heavy.speed = baseline.heavy;
  }
}

function inputAgainstEscort(session, policy) {
  const { run, simulation } = session;
  const player = run.world.player;
  const escort = run.world.enemies.filter(enemy => enemy.type !== 'boss' && enemy.alive)
    .sort((a, b) => distance(a, run.world.base) - distance(b, run.world.base)).at(0);
  if (!escort || !player.alive) return policy.input();
  const canHit = simulation.geometry.visible(run, player, escort) && distance(player, escort) < weaponStats(run, player).range;
  return { ...(canHit ? { x: 0, y: 0 } : policy.moveToward(escort)), aimX: escort.x, aimY: escort.y, fire: canHit };
}

function measureChargeMovement(trajectory, actor, previous, warning) {
  const { x, y, endX, endY } = warning;
  const length = Math.hypot(endX - x, endY - y);
  const dx = (endX - x) / length;
  const dy = (endY - y) / length;
  const progress = (actor.x - x) * dx + (actor.y - y) * dy;
  const sideways = (actor.y - y) * dx - (actor.x - x) * dy;
  const forward = (actor.x - previous.x) * dx + (actor.y - previous.y) * dy;
  trajectory.samples++;
  trajectory.maxSideways = Math.max(trajectory.maxSideways, Math.abs(sideways));
  trajectory.maxPastEndpoint = Math.max(trajectory.maxPastEndpoint, progress - length);
  trajectory.maxBeforeStart = Math.max(trajectory.maxBeforeStart, -progress);
  trajectory.maxBackward = Math.max(trajectory.maxBackward, -forward);
  trajectory.maxStepOverrun = Math.max(trajectory.maxStepOverrun, distance(previous, actor) - BATTLE.boss.chargeSpeed * BOSS_STEP);
}

function bossScene({ arenaId, weaponType = 'cannon', vehicle = 'tracks', defense = 'barricade', tactic = 'engage-boss', hqHp = 170, lane = 'north', withEscort = false }) {
  const session = createDiagnostic(arenaId, vehicle, weaponType);
  const { run } = session;
  run.wave = 15;
  run.phase = 'prep';
  run.scrap = 2 * (ECONOMY[defense] ?? 0);
  run.world.base.hp = hqHp;
  run.world.enemies = [];
  const plan = planWave(run);
  if (withEscort) lane = plan.queue.find(e=>e.type==='boss').lane;
  const north = session.simulation.geometry.spawn('north');
  const road = session.simulation.geometry.spawn(lane);
  const defenses = defense === 'none' ? [] : withEscort
    ? [3.3,5.7].map(offset=>({x:road.x+(lane==='east'?-offset:offset),y:road.y}))
    : [{ x: north.x, y: 4.8 }, { x: north.x, y: 7.2 }];
  for (const [i, position] of defenses.entries()) buildDefense(session, position, defense, i);
  // Keep the observer behind HQ for an isolated, uninterrupted ram.
  const playerStart = tactic === 'observe-route' && defense === 'none' && lane === 'north'
    ? session.simulation.geometry.arena.playerStart
    : tactic === 'hold-lane' || tactic === 'evade-lane' ? { x: north.x, y: run.world.base.y - 4.2 }
    : withEscort ? {x:run.world.base.x+4,y:road.y+2}
    : lane === 'north' ? { x: north.x - 2, y: 7 } : { x: 7, y: 7 };
  placePlayer(session, { ...playerStart, angle: -Math.PI * 3 / 4 });
  act(session, 'start-wave');
  const bossId = withEscort ? plan.queue.find(e=>e.type==='boss').id : `${run.id}:calibration-boss`;
  run.world.queue = withEscort ? plan.queue : [{ at: .1, lane, type: 'boss', weaponType: 'cannon', carrier: false, id: bossId }];
  const policy = createPolicy(session, { circleBehind: true, intercept: !['evade-lane', 'hold-lane'].includes(tactic) });
  const events = [];
  const trajectory = { samples: 0, maxSideways: 0, maxPastEndpoint: 0, maxBeforeStart: 0, maxBackward: 0, maxStepOverrun: 0 };
  const deadline = Date.now() + 12000;
  let furthestLateral = 0;
  let bossHp = ENEMIES.boss.maxHp;
  let reason = null;
  let latestWarning = null;
  const tankImpacts = [], hqRunUps = [];
  while (!run.result && !reason) {
    if (Date.now() >= deadline || run.time >= 60) { reason = Date.now() >= deadline ? 'wall-time-limit' : 'battle-time-limit'; break; }
    const player = run.world.player;
    const boss = run.world.enemies.find(enemy => enemy.id === bossId);
    let input;
    if (tactic === 'observe-route') input = {};
    else if (tactic === 'escort-first') input = inputAgainstEscort(session, policy);
    else input = policy.input();
    if (tactic === 'hold-lane' && boss && player.alive && tankImpacts.length < 2) {
      // Take two rams with one life, sidestepping the aimed shot between them.
      if (!tankImpacts.length) input = { ...input, x: 0, y: 0 };
      else if (boss.gunLock) input = { ...input, x: 1, y: 0 };
      else if (['warning', 'charge'].includes(boss.bossPhase)) {
        const intercept = { id: 'later-intercept', ...boss.chargeEnd };
        input = { ...input, ...policy.moveToward(intercept) };
      } else input = { ...input, x: 0, y: 0 };
    }
    for (let frame = 0; frame < 6 && !run.result; frame++) {
      const actor = run.world.enemies.find(enemy => enemy.id === bossId);
      const before = actor?.bossPhase === 'charge' ? { x: actor.x, y: actor.y } : null;
      session.step(BOSS_STEP, input);
      if (before) measureChargeMovement(trajectory, actor, before, latestWarning);
      const batch = session.drainEvents();
      for (const hit of batch.filter(event => event.type === 'weapon-hit' && event.mountId === bossId && event.weaponType === 'charge')) {
        if (hit.targetKind === 'base') hqRunUps.push(distance(actor, latestWarning));
        if (hit.targetKind === 'player') tankImpacts.push({
          time: round(hit.battleTime), x: hit.x, y: hit.y, damage: hit.damage, survived: player.alive
        });
      }
      latestWarning = batch.find(event => event.type === 'boss-warning') ?? latestWarning;
      events.push(...batch);
    }
    const stillAlive = run.world.enemies.find(enemy => enemy.id === bossId);
    if (stillAlive) {
      bossHp = stillAlive.hp;
      furthestLateral = Math.max(furthestLateral, Math.abs(stillAlive.y - session.simulation.geometry.arena.gates[lane].y));
    }
  }
  const warnings = events.filter(event => event.type === 'boss-warning');
  const charges = events.filter(event => event.type === 'boss-charge');
  const bossDeath = events.find(event => event.type === 'enemy-killed' && event.enemyId === bossId);
  const bossHits = events.filter(event => event.type === 'weapon-hit' && event.mountId === bossId);
  const rams = bossHits.filter(event => event.weaponType === 'charge');
  const pauseReasons = events.filter(event => event.type === 'boss-pause').map(event => event.reason);
  // An interrupted warning must never be matched with a later charge.
  const warningAndChargeAgree = charges.every(charge => {
    const warning = events.findLast(event => event.sequence < charge.sequence &&
      ['boss-warning', 'boss-charge', 'boss-pause'].includes(event.type));
    return warning?.type === 'boss-warning' &&
      ['x', 'y', 'endX', 'endY', 'width'].every(key => charge[key] === warning[key]);
  });
  return {
    arenaId, weaponType, vehicle, defense, tactic, hqHp, lane, withEscort, playerStart, defenses, reason, ...metrics(run, events),
    bossHp: bossDeath ? 0 : round(bossHp),
    firstWarningToDamageSeconds: eventTime(bossHits.find(event => event.sequence > warnings[0]?.sequence), warnings[0]?.battleTime),
    warningAndChargeAgree, hqRunUps,
    chargeMotion: Object.fromEntries(Object.entries(trajectory).map(([key, value]) => [key, Number(value.toFixed(7))])),
    hqHits: bossHits.filter(e=>e.targetKind==='base').map(e=>({weapon:e.weaponType,damage:e.damage,time:round(e.battleTime)})),
    warnings: warnings.length, charges: charges.length, pauseReasons, tankImpacts,
    chargeContactsWithPlayer: rams.filter(event => event.targetKind === 'player').length,
    chargeContactsWithHq: rams.filter(event => event.targetKind === 'base').length,
    mineTriggers: count(events, 'mine-triggered'),
    maxTransverseTravelForWestGate: lane === 'west' ? round(furthestLateral) : null,
    spawnedEscort: count(events, 'enemy-spawned', event => event.enemyType !== 'boss' && event.enemyType !== 'sapper'),
    killedEscort: count(events, 'enemy-killed', event => event.enemyType !== 'boss' && event.enemyType !== 'sapper')
  };
}

function runFinaleCalibration() {
  const artifact = fs.readFileSync(BUILD, 'utf8');
  if (artifact !== build({ write: false })) throw new Error('Сначала пересоберите игру командой npm run build:roguelite');
  const artifactSha256 = createHash('sha256').update(artifact).digest('hex');
  const comparisons = {
    lateCampaign: CHASSIS.flatMap(vehicle => [170, 100].flatMap(hqHp =>
      ['engage', 'retreat', 'deliberate-loss'].map(tactic => lateCampaign({ vehicle, hqHp, tactic })))),
    // Keep the original movements as controls. Neither assumes survival at 18 HP.
    lateControls: CHASSIS.flatMap(vehicle => [170, 100].flatMap(hqHp =>
      ['stand-and-fire', 'immediate-return'].map(tactic => lateCampaign({ vehicle, hqHp, tactic })))),
    speed: ARENAS.flatMap(arenaId => [null, 'medium', 'heavy'].map(slowerType => speedCampaign(arenaId, slowerType))),
    bossReachability: ARENAS.flatMap(arenaId => CHASSIS.flatMap(vehicle =>
      ['cannon', 'flame', 'tesla'].map(weaponType => bossScene({ arenaId, vehicle, weaponType })))),
    bossDefenses: ['none', 'barricade', 'mine'].map(defense => bossScene({ arenaId: 'fork', defense })),
    bossBodyBlock: CHASSIS.flatMap(vehicle => ['evade-lane', 'hold-lane'].map(tactic => bossScene({ arenaId: 'fork', vehicle, defense: 'none', tactic }))),
    bossCornerRoute: ARENAS.map(arenaId => bossScene({ arenaId, defense: 'none', lane: 'west', tactic: 'observe-route' })),
    bossFlankRoute: ARENAS.map(arenaId => bossScene({ arenaId, defense: 'barricade', tactic: 'observe-route' })),
    bossHqThreshold: ARENAS.flatMap(arenaId => [74, 90, 91].map(hqHp =>
      bossScene({ arenaId, hqHp, defense: 'none', tactic: 'observe-route' }))),
    bossEscortGrid: ['none','barricade','mine'].flatMap(defense => ARENAS.flatMap(arenaId =>
      CHASSIS.flatMap(vehicle => ['cannon','tesla','flame'].map(weaponType =>
        bossScene({ arenaId, vehicle, weaponType, defense, withEscort:true, tactic:'escort-first' }))))),
    bossEscort: [170, 100, 74].flatMap(hqHp => ['engage-boss', 'escort-first'].map(tactic => bossScene({ arenaId: 'courtyard', hqHp, tactic, withEscort: true })))
  };
  const bossCases = [
    ...comparisons.bossReachability, ...comparisons.bossDefenses, ...comparisons.bossBodyBlock,
    ...comparisons.bossCornerRoute, ...comparisons.bossFlankRoute, ...comparisons.bossEscortGrid, ...comparisons.bossEscort, ...comparisons.bossHqThreshold
  ];
  return {
    formatVersion: 1,
    mode: 'diagnostic',
    reproduce: 'node tools/roguelite-calibration-finale.cjs',
    artifactSha256,
    seed: SEED,
    branches: BRANCHES,
    limits: { inputStepSeconds: STEP, bossTrajectorySampleSeconds: BOSS_STEP, maxCampaignSeconds: 1200, maxWaveSeconds: 240, maxBossSeconds: 60 },
    method: {
      lateCampaign: 'Wave 5 starts 2.5 cells east of the west gate centre, one cell north on tracks or south on wheels, with 18 player HP, Tesla at HQ (170 or 100 HP) and a northern flame point. Engage while backing away from a lethal medium, retreat and defend the niche for 2s, or hold without firing until death or 15s.',
      lateControls: 'Same start. Standard policy without backing away from a lethal medium, or immediate re-engagement upon reaching the niche.',
      speed: 'Full authored waves. Reduce only one enemy speed by 25% in the diagnostic process and restore it after the run. The browser build is unchanged.',
      boss: 'Full boss HP. Isolated duels use a rear attack, full campaigns use a lateral dodge. All duels use the same policy unless the named comparison changes one factor. Sample positions at every charge step including contact. The west gate tests routing.',
      metrics: 'First threat is the first enemy shot after spawning. Cannon shots without recorded damage include blocked shots and projectiles discarded on victory or defeat. An intercept is a kill before the actor fires. Automated controls do not establish human pacing.'
    },
    checks: {
      everyCaseReachedAnOutcome: Object.values(comparisons).flat().every(result => ['won', 'lost'].includes(result.outcome)),
      lateInterventionObserved: comparisons.lateCampaign.every(result => (result.tactic === 'deliberate-loss') === result.waveFiveDeathObserved &&
        (result.tactic !== 'retreat' || Number.isFinite(result.retreatSeconds))),
      lateControlsCompleted: comparisons.lateControls.every(result => result.waves[0].battleSeconds < 20 &&
        (result.tactic !== 'immediate-return' || Number.isFinite(result.retreatSeconds))),
      allTwelveBossMatchupsWon: comparisons.bossReachability.length === 12 && comparisons.bossReachability.every(result => result.outcome === 'won'),
      warningsMatchChargePaths: bossCases.every(result => result.charges > 0 && result.warningAndChargeAgree),
      measuredMotionMatchesWarning: bossCases.every(({ chargeMotion }) => chargeMotion.samples > 0 &&
        chargeMotion.maxSideways < 1e-5 && chargeMotion.maxPastEndpoint < 1e-5 && chargeMotion.maxBeforeStart < 1e-5 &&
        chargeMotion.maxBackward < 1e-5 && chargeMotion.maxStepOverrun < 1e-5),
      eachChassisHeldFirstChargeAndDiedOnSecond: comparisons.bossBodyBlock
        .filter(result => result.tactic === 'hold-lane')
        .every(result => result.chargeContactsWithPlayer === 2 && result.playerDeaths === 1 && result.pauseReasons.includes('player')
          && result.tankImpacts[0].survived && !result.tankImpacts[1].survived
          && distance(...result.tankImpacts) > 1),
      bossReachedHqAroundBothCorners: comparisons.bossCornerRoute.every(result =>
        result.maxTransverseTravelForWestGate > 1 && result.chargeContactsWithHq > 0),
      barricadeFlanksEndAtHq: comparisons.bossFlankRoute.every(result =>
        result.outcome === 'lost' && result.chargeContactsWithHq >= 2),
      hqLethalAt90: comparisons.bossHqThreshold.every(result =>
        result.outcome === 'lost' && result.hqHits.length === (result.hqHp > 90 ? 2 : 1) && result.hqHits[0].weapon==='charge'),
      everyHqHitHadARunUp: bossCases.every(result => result.chargeContactsWithHq === result.hqRunUps.length &&
        result.hqRunUps.every(cells => cells >= BATTLE.boss.runUp - 1e-5)),
      bossInterruptedByMines: comparisons.bossDefenses.find(result => result.defense === 'mine').pauseReasons.includes('mine'),
      escortPresentAtVictory: [170, 100].every(hqHp => comparisons.bossEscort.some(result =>
        result.hqHp === hqHp && result.outcome === 'won' && result.spawnedEscort > result.killedEscort))
    },
    comparisons
  };
}

if (require.main === module) {
  const report = runFinaleCalibration();
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, `${JSON.stringify(report, null, 2)}\n`);
  for (const [name, cases] of Object.entries(report.comparisons)) {
    console.log(JSON.stringify({ comparison: name, cases: cases.length, won: cases.filter(result => result.outcome === 'won').length, lost: cases.filter(result => result.outcome === 'lost').length, incomplete: cases.filter(result => result.outcome === 'incomplete').length }));
  }
  console.log(JSON.stringify({ checks: report.checks, report: OUTPUT }));
  if (!Object.values(report.checks).every(Boolean)) process.exitCode = 1;
}

module.exports = { runFinaleCalibration, bossScene, lateCampaign };
