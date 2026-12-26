'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const core=require('./load-core.cjs');
test('five arenas provide real radius-aware access, a protected return and useful intercepts',()=>{
 const p='../experiments/tank-roguelite/src/content/arenas.js';
 assert.ok(fs.existsSync(require('node:path').join(__dirname,p)),'arena data exist');
 const {ARENAS}=require(p);const {createGeometry}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
 assert.equal(Object.keys(ARENAS).length,5);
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
 const world={base:{id:'base',kind:'base',hp:170,side:'player',...arena.base},player:{id:'player',kind:'player',hp:90,alive:true,r:.45,...arena.playerStart},enemies:[],wrecks:[{id:'block',kind:'wreck',type:'medium',x:arena.gates.north.x,y:arena.base.y-4.2,r:.75,hp:50}],emplacements:[],mines:[]};
 const preview=g.previewPaths({world},{groups:[{lane:'north',types:['heavy']}]})[0];assert.equal(preview.decision,'breach');assert.equal(preview.targetId,'block');
});

test('30 × 22 arenas keep the HQ central and the starting target clear of the return bay',()=>{
 const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
 for(const arenaId of ['fork','courtyard']){
  const s=createHeadlessSession({arenaId}),g=s.simulation.geometry,a=g.arena;
  const {base,player,enemies:[target]}=s.run.world;
  assert.deepEqual([a.width,a.height],[30,22]);
  assert.deepEqual([base.x,base.y],[a.width/2,a.height/2]);
  assert.equal(player.x,base.x);
  assert.equal(target.x,base.x);
  assert.ok(Math.abs(player.y-target.y-3.2)<1e-8);
  assert.equal(a.gates.north.x,base.x);
  assert.equal(a.gates.west.x,a.width-a.gates.east.x);
  assert.equal(a.gates.west.y,a.gates.east.y);
  assert.ok(g.positionFree(s.run,target,target.x,target.y));
  s.step(.22,{fire:true,aimX:target.x,aimY:target.y});
  assert.equal(s.run.world.enemies.length,0);
  assert.ok(g.segmentFree(s.run,player,player,target));
 }
});

test('both flanks allow manoeuvres with a second hull in the gap',()=>{
 const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
 for(const arenaId of ['fork','courtyard']){
  const s=createHeadlessSession({arenaId}),r=s.run,g=s.simulation.geometry;
  const p=r.world.player;
  r.world.enemies=[];
  // Two parallel tank paths between gate and divider, or bay and warehouse.
  const [x1,x2,from,to]=arenaId==='fork'?[3.1,4.35,8,13.4]:[18.6,19.65,14,18.3];
  r.world.emplacements=[{id:'other',kind:'point',r:p.r,x:x1,y:(from+to)/2,hp:100}];
  assert.ok(g.segmentFree(r,p,{x:x2,y:from},{x:x2,y:to}),arenaId);
  r.world.emplacements[0].x=x2;
  assert.ok(g.segmentFree(r,p,{x:x1,y:from},{x:x1,y:to}),arenaId);
 }
});


test('third arena enlarges the first layout to 60 × 44 while keeping combat units the same size',()=>{
 const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
 const first=ARENAS.fork,large=ARENAS['fork-large'];
 assert.ok(large,'third arena exists');
 assert.deepEqual(Object.keys(ARENAS),['fork','courtyard','fork-large','mill-crossing','mirage-gardens']);
 assert.deepEqual([large.width,large.height],[60,44]);
 assert.deepEqual(large.base,{x:30,y:22,w:2,h:2});
 assert.deepEqual(large.playerStart,{x:30,y:33});
 for(const field of ['walls','roads','rough']){
  assert.equal(large[field].length,first[field].length,field);
  large[field].forEach((rect,i)=>{
   for(const axis of ['x','y','w','h'])assert.equal(rect[axis],first[field][i][axis]*2,`${field} ${i} ${axis}`);
  });
 }
 for(const lane of ['west','east','north']){
  for(const axis of ['x','y','w','h'])assert.equal(large.gates[lane][axis],first.gates[lane][axis]*2,`${lane} ${axis}`);
 }
 for(const axis of ['x','y','w','h'])assert.equal(large.niche[axis],first.niche[axis]*2,`niche ${axis}`);
 assert.equal(large.landmarks.length,first.landmarks.length);
 assert.equal(large.intercepts.length,first.intercepts.length);
 for(const field of ['landmarks','intercepts'])large[field].forEach((point,i)=>{
  assert.equal(point.x,first[field][i].x*2);
  assert.equal(point.y,first[field][i].y*2);
 });
 assert.equal(large.terrainSeed,first.terrainSeed);
 assert.deepEqual([first.width,first.height],[30,22]);
});

test('large arena starts from the hangar and keeps the practice shot in reach for every weapon',()=>{
 const {diagnosticSession}=require('./roguelite-fixtures.cjs');
 const {renderHangar}=require('../experiments/tank-roguelite/src/ui/hangar.js');
 for(const weaponType of ['cannon','flame','tesla']){
  const s=diagnosticSession({arenaId:'fork-large',weaponType});
  assert.equal(s.run.arenaId,'fork-large');
  assert.equal(s.run.world.base.hp,170);
  assert.equal(s.run.world.player.maxHp,90);
  assert.equal(s.run.world.player.r,.45);
  const html=renderHangar(s.view(),{arenaId:'fork-large'});
  assert.equal((html.match(/name="arena"/g)||[]).length,5);
  assert.match(html,/value="fork-large" checked/);
  assert.match(html,/viewBox="0 0 60 44"/);
  assert.match(html,/Большая развилка[^]*?60 × 44/);
  assert.match(html,/вдвое шире/i);
  const p=s.run.world.player,target=s.run.world.enemies[0],g=s.simulation.geometry;
  assert.ok(g.positionFree(s.run,p,p.x,p.y));
  assert.ok(g.positionFree(s.run,target,target.x,target.y));
  assert.ok(g.visible(s.run,p,target));
  assert.ok(g.path(s.run,p,{x:g.arena.base.x,y:g.arena.base.y+2.5}),'return bay has an exit');
  const start={x:p.x,y:p.y};
  for(let frame=0;frame<4;frame++)s.step(.25,{fire:true,aimX:target.x,aimY:target.y});
  assert.equal(s.run.world.enemies.length,0,`${weaponType} reaches the practice target`);
  assert.deepEqual({x:p.x,y:p.y},start);
 }
});

test('large arena preserves the first arena wave composition and timing',()=>{
 const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 for(const seed of [1,2,9,30,696,12345])for(let wave=1;wave<=15;wave++){
  const first=createRun({id:1,seed,arenaId:'fork'}),large=createRun({id:1,seed,arenaId:'fork-large'});
  first.wave=large.wave=wave;
  assert.deepEqual(planWave(large),planWave(first),`seed ${seed} wave ${wave}`);
 }
});
