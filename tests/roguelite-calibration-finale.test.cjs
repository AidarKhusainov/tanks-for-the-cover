'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {bossScene}=require('../tools/roguelite-calibration-finale.cjs');
const {BATTLE}=require('../experiments/tank-roguelite/src/content/vehicles.js');

test('a bare HQ with 91 HP survives one charge and the gun finishes the last HP',()=>{
  for(const hqHp of [74,90,91]) {
    const result=bossScene({arenaId:'fork',defense:'none',tactic:'observe-route',hqHp});
    assert.equal(result.outcome,'lost');
    assert.equal(result.chargeContactsWithHq,1);
    assert.deepEqual(result.hqHits.map(h=>h.weapon),hqHp>90?['charge','cannon']:['charge']);
    assert.equal(result.hqHits[0].damage,Math.min(90,hqHp));
    assert.equal(result.hqRunUps.length,result.chargeContactsWithHq);
    for(const runUp of result.hqRunUps)assert.ok(runUp>=BATTLE.boss.runUp-1e-5,`Run-up ${runUp} for ${hqHp} HP`);
  }
});

test('a northern boss cannot loop between a flank and a near miss beside the two barricades',()=>{
  const result=bossScene({arenaId:'fork',defense:'barricade',tactic:'observe-route'});
  assert.equal(result.reason,null);
  assert.equal(result.outcome,'lost');
  assert.ok(result.chargeContactsWithHq>=2);
});
