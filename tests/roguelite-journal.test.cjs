'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('journal preserves session numbering, mode and repeatable nondestructive exports',()=>{
 const p='../experiments/tank-roguelite/src/application/journal.js';assert.ok(fs.existsSync(path.join(__dirname,p)),'session journal exists');const {createJournal}=require(p);
 const j=createJournal('session-A');j.record({type:'run-start',runId:1,mode:'run',wave:1,seed:1,arenaId:'fork'},0);
 j.record({type:'run-start',runId:2,mode:'training',wave:1,seed:1,arenaId:'courtyard'},1);
 j.record({type:'hidden',runId:2,mode:'training',wave:1},2);j.markObservation('host-prompt',{text:'Названо место',runId:2});
 const a=j.export(),b=j.export();assert.deepEqual(a,b);assert.equal(a.sessionId,'session-A');assert.deepEqual(a.events.map(e=>e.sequence),[1,2,3,4]);assert.equal(a.events[1].mode,'training');assert.equal(a.events[3].type,'observation');
});
test('wall session time measures deployment, pauses and hidden tabs separately from simulation',()=>{
 const {createJournal}=require('../experiments/tank-roguelite/src/application/journal.js');let now=10;
 const j=createJournal('timed',()=>now);j.record({type:'run-start'},0);now=25;j.record({type:'first-movement',battleTime:0,preparationTime:2},2);now=40;j.record({type:'pause'},3);now=70;j.record({type:'resume'},3);
 const events=j.export().events;assert.equal(events[1].sessionTime,15);assert.equal(events[3].sessionTime-events[2].sessionTime,30);assert.equal(events[1].battleTime,0);
});
test('export identifies the exact application build used by a session',()=>{
 const {createJournal}=require('../experiments/tank-roguelite/src/application/journal.js');const j=createJournal('build-session',()=>0,'build-abc');assert.equal(j.export().buildId,'build-abc');
});
