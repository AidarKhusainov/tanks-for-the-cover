'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const core=require('./load-core.cjs');
test('two arenas provide real radius-aware access, a protected return and useful intercepts',()=>{
 const p='../experiments/tank-roguelite/src/content/arenas.js';
 assert.ok(fs.existsSync(require('node:path').join(__dirname,p)),'arena data exist');
 const {ARENAS}=require(p);const {createGeometry}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
 assert.equal(Object.keys(ARENAS).length,2);
 for(const arena of Object.values(ARENAS)){
  const g=createGeometry(core,arena);
  const run={world:{base:{id:'base',kind:'base',side:'player',hp:170,...arena.base},player:{id:'player',kind:'player',side:'player',alive:true,hp:80,r:.45,...arena.playerStart},enemies:[],wrecks:[],emplacements:[],mines:[]}};
  assert.ok(g.returnPosition(run));
  assert.ok(g.canBuild(run,{kind:'barricade',x:3,y:3,r:.45}));
  for(const [lane,spawn] of Object.entries(arena.gates))for(const r of [.45,.85]){
   const route=g.path(run,{id:'probe',r,...spawn},run.world.base);
   assert.ok(route?.length,`${arena.id} ${lane} r=${r} reaches HQ`);
  }
 }
});
test('heavy route preview uses the same breach target as battle',()=>{
 const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');const {createGeometry}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
 const arena=ARENAS.fork,g=createGeometry(core,arena);
 const world={base:{id:'base',kind:'base',hp:170,side:'player',...arena.base},player:{id:'player',kind:'player',hp:90,alive:true,r:.45,...arena.playerStart},enemies:[],wrecks:[{id:'block',kind:'wreck',type:'medium',x:14,y:5.8,r:.75,hp:50}],emplacements:[],mines:[]};
 const preview=g.previewPaths({world},{groups:[{lane:'north',types:['heavy']}]})[0];assert.equal(preview.decision,'breach');assert.equal(preview.targetId,'block');
});
