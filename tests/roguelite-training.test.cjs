'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
const {createPolicy}=require('../tools/roguelite-scenes.cjs');
const core=require('./load-core.cjs');
test('two tutorial episodes run actual defense, carrier placement and a following attack without profile rewards',()=>{
 const s=createSession({core});const original=s.run,profile=JSON.stringify(s.profile);
 s.action('training');const policy=createPolicy(s);assert.equal(s.view().tutorial.canStart,true);s.action('start-wave');
 for(let tick=0;tick<2000&&!s.run.trainingComplete&&!s.run.result;tick++){
  if(s.run.phase==='prep'){
   if(s.view().tutorial.canContinue)s.action('training-next');
   policy.prepare();const result=s.action('start-wave');assert.equal(result.ok,true,result.reason);
  }
  s.step(.1,policy.input());
 }
 assert.equal(s.run.trainingComplete,true,'real tutorial waves are achievable');
 const finished=s.view();
 assert.equal(finished.attack,null,'there is no fourth training wave');
 assert.deepEqual(finished.paths,[]);
 assert.deepEqual(finished.scoutChoices,[]);
 const events=s.exportJournal().events.filter(e=>e.mode==='training');
 assert.ok(events.some(e=>e.type==='enemy-killed'&&e.carrier&&e.weaponType==='flame'));
 assert.ok(events.some(e=>e.type==='workshop-applied'),'actual earned trophy is used in preparation');
 assert.equal(events.filter(e=>e.type==='wave-cleared').length,3);
 assert.equal(JSON.stringify(s.profile),profile);
 s.action('training-exit');assert.equal(s.run,original);assert.equal(original.phase,'deployment');
});
