'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {createHeadlessSession} = require('./roguelite-fixtures.cjs');
const {createPolicy} = require('../tools/roguelite-scenes.cjs');
const {createProfileStore} = require('../experiments/tank-roguelite/src/adapters/profile-store.js');
const {createRun} = require('../experiments/tank-roguelite/src/domain/run/state.js');

const step = .1;

function earnFirstTrophy(session, policy) {
  const geometry = session.simulation.geometry;
  const gate = {id: 'western-intercept', ...geometry.spawn('west')};
  for (const wave of [1, 2]) {
    for (let i = 0; i < 200; i++) {
      const {player} = session.run.world;
      if (Math.hypot(player.x - gate.x, player.y - gate.y) < 5.5 && geometry.visible(session.run, player, gate)) break;
      session.step(step, {...policy.moveToward(gate), aimX: gate.x, aimY: gate.y});
    }
    assert.equal(session.action('start-wave').ok, true);
    for (let i = 0; i < 600 && session.run.phase === 'battle'; i++) {
      const input=policy.input();
      const carrier=session.run.world.enemies.find(e=>e.carrier);
      if(carrier && carrier.hp<=24 && geometry.inGate(carrier.x,carrier.y))input.fire=false;
      session.step(step,input);
    }
    assert.equal(session.run.phase, 'prep');
    assert.equal(session.run.wave, wave + 1);
  }
  const trophy = Object.values(session.run.weapons).find(gun => gun.type === 'flame' && gun.source);
  const chassis = session.run.world.wrecks.find(wreck => wreck.type === 'heavy');
  assert.ok(trophy && chassis, 'the real fight must leave a trophy and a chassis');
  assert.deepEqual(session.profile.weapons, ['cannon']);
  return {trophy, chassis};
}

for (const mount of ['tank', 'base', 'point']) {
  test(`first real trophy hit from ${mount} immediately saves the blueprint`, () => {
    const values = new Map();
    const storage = {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value)
    };
    const session = createHeadlessSession({store: createProfileStore(storage)});
    const policy = createPolicy(session);
    const {trophy, chassis} = earnFirstTrophy(session, policy);
    const command = mount === 'point'
      ? {type: 'build', kind: 'point', wreckId: chassis.id, weaponId: trophy.id}
      : {type: 'swap', weaponId: trophy.id, target: {kind: mount}};
    assert.equal(session.action('workshop', {command}).ok, true);
    const mountId = mount === 'tank' ? 'player' : mount === 'base' ? 'base' : session.run.weapons[trophy.id].location.id;
    assert.equal(session.action('start-wave').ok, true);
    for (let i = 0; i < 600 && session.run.phase === 'battle'; i++) {
      session.step(step, mount === 'base' ? {} : policy.input());
      if (session.profile.weapons.includes('flame')) break;
    }
    // The third wave bypasses the eastern turret. The next actual
    // target on its road is the fourth wave's scouting detachment.
    if(mount==='point'){
      for(let i=0;i<600 && session.run.wave===3 && session.run.phase==='battle';i++)session.step(step,policy.input());
      assert.equal(session.run.wave,4);
      assert.ok(!session.profile.weapons.includes('flame'));
      policy.prepare({4:'scrap'});
      assert.ok(session.action('start-wave').ok);
      for(let i=0;i<600 && !session.profile.weapons.includes('flame') && session.run.phase==='battle';i++)session.step(step,{});
    }
    const hits = session.exportJournal().events;
    const hit = hits.find(event => event.type === 'weapon-hit' && event.weaponId === trophy.id && event.targetKind === 'enemy');
    const unlock = hits.find(event => event.type === 'profile-unlocked' && event.id === 'flame');
    assert.equal(hit?.mountId, mountId);
    assert.equal(unlock?.battleTime, hit.battleTime);
    assert.equal(unlock?.wave, mount==='point'?4:3);
    assert.equal(session.run.phase, 'battle');
    assert.deepEqual(createHeadlessSession({store: createProfileStore(storage)}).profile.weapons, ['cannon', 'flame']);
  });
}

test('opening a supplied scene and starting again from its hangar stays diagnostic', () => {
  const snapshot = createRun({id: 4, mode: 'diagnostic', arenaId: 'courtyard'});
  const session = createHeadlessSession({initialRun: snapshot, sceneId: 'controlled-scene'});
  assert.notEqual(session.run, snapshot);
  assert.equal(session.exportJournal().events[0].sceneId, 'controlled-scene');
  const initialProfile = structuredClone(session.profile);
  session.action('hangar');
  assert.equal(session.action('start-run', {arenaId: 'courtyard'}).ok, true);
  assert.equal(session.run.id, 5);
  assert.equal(session.run.mode, 'diagnostic');
  assert.equal(session.action('start-wave').ok, true);
  for (let i = 0; i < 600 && !session.run.result; i++) session.step(step, {});
  assert.equal(session.run.result?.outcome, 'lost');
  assert.deepEqual(session.profile, initialProfile);
});
