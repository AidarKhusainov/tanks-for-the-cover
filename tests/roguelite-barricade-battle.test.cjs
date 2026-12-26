'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('./load-core.cjs');
const {createGeometry}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
const {followPath,directBreachTarget}=require('../experiments/tank-roguelite/src/domain/battle/targets.js');
const {makeRun,enemy,advance}=require('./roguelite-battle-utils.cjs');
const {ENEMIES}=require('../experiments/tank-roguelite/src/content/vehicles.js');

function scene({walls=[],sections,center={x:5,y:4,r:.45},goalY=3.2,goalX=11}={}){
 const run=makeRun(),actor=enemy({x:1,y:3.2,speed:1,id:'first'});
 const base={...run.world.base,x:goalX,y:goalY,w:.8,h:.8};
 const centerPoint={id:'barrier',kind:'barricade',side:'player',hp:190,maxHp:190,...center,orientation:90,
  sections:sections??[{x:4.1,y:2.65,w:1.8,h:.9},{x:4.1,y:4.45,w:1.8,h:.9}]};
 run.world.player.alive=false;
 run.world.player.respawn=100;
 Object.assign(run.world,{base,enemies:[actor],emplacements:[centerPoint]});
 const arena={width:13,height:9,walls,base,rough:[],gates:{west:{x:1,y:3.2,w:2,h:3}}};
 return{run,actor,base,centerPoint,geometry:createGeometry(core,arena)};
}
const segmentTime=(points,speed)=>points.slice(1).reduce((sum,to,i)=>sum+Math.hypot(to.x-points[i].x,to.y-points[i].y)/speed,0);

test('wing contact slows forward movement and overlapping sections count only one tank-time',()=>{
 for(const type of ['light','medium','sapper','heavy','boss']){
  const {run,actor,base,geometry}=scene({sections:[{x:1.6,y:2.6,w:2,h:1.2},{x:1.6,y:2.6,w:2,h:1.2}]});
  Object.assign(actor,{type,x:2,y:3.2,fields:['mine'],speed:1});
  const dt=1/60,path=[{x:2.8,y:3.2}];
  for(let i=0;i<30;i++) followPath(run,actor,path,dt,geometry,1);
  assert.ok(Math.abs(actor.x-(['heavy','boss'].includes(type)?2.5:2.2))<1e-8,type);
  if(type==='medium'){
   Object.assign(actor,{x:2,weaponType:'cannon',cooldown:100});
   base.x=11;
   const walls=[{x:0,y:0,w:13,h:2.5},{x:0,y:3.9,w:13,h:5.1}];
   const g=createGeometry(core,{...geometry.arena,walls});
   advance(run,.5,g);
   assert.deepEqual(run.world.barricadeSlow.enemyIds,[actor.id]);
   assert.ok(Math.abs(run.world.barricadeSlow.seconds-.5)<1e-8);
  }
 }
});

test('dry path for light and time-weighted path for medium agree with preparation forecast',()=>{
 const {run,actor,base,centerPoint,geometry}=scene();
 const paths=geometry.previewPaths(run,{groups:[{lane:'west',types:['light','medium','heavy']}]});
 const light=paths.find(p=>p.type==='light'),medium=paths.find(p=>p.type==='medium');
 assert.ok(light&&medium);
 assert.equal(light.delay,0,'light should avoid the free-standing wire');
 for(const predicted of [light,medium]){
  Object.assign(actor,{type:predicted.type,speed:ENEMIES[predicted.type].speed});
  assert.deepEqual(geometry.path(run,actor,base),predicted.points);
  assert.ok(predicted.hqSeconds>=segmentTime(predicted.points,actor.speed)-1e-8);
 }
 if(medium.delay===0) assert.equal(medium.barricadeIds.includes(centerPoint.id),false);
});

test('a real narrow gap stays passable even when no grid cell centre fits at the pinch',()=>{
 const walls=[{x:0,y:0,w:13,h:2.08},{x:0,y:4.5,w:13,h:4.5}];
 const {run,actor,base,geometry}=scene({walls,center:{x:5,y:3.52,r:.45},goalY:3.1});
 const points=geometry.path(run,actor,base);
 assert.ok(points?.length);
 for(let i=1;i<points.length;i++) assert.ok(geometry.segmentFree(run,actor,points[i-1],points[i]));
});

test('a fully sealed center is cleared by the heavy',()=>{
 const walls=[{x:0,y:0,w:13,h:2.35},{x:0,y:4.1,w:13,h:4.9}];
 const {run,actor,base,centerPoint,geometry}=scene({walls,center:{x:5,y:3.22,r:.45},goalX:12});
 Object.assign(actor,{x:2,type:'heavy',speed:ENEMIES.heavy.speed});
 assert.equal(geometry.path(run,actor,base),null);
 assert.equal(directBreachTarget(run,actor,base,geometry),centerPoint);
 const routes=geometry.previewPaths(run,{groups:[{lane:'west',types:['light','heavy']}]});
 assert.ok(routes.some(p=>p.type==='light'&&p.targetId===centerPoint.id&&p.decision==='clear-barricade'));
 advance(run,10,geometry);
 assert.ok(centerPoint.hp<=0,'the center should be broken by the heavy');
 assert.ok(actor.x>5,'the heavy advances after breaking the center');
});

test('forecasts that require clearing a center or wreck leave HQ time unknown',()=>{
 const walls=[{x:0,y:0,w:13,h:2.35},{x:0,y:4.1,w:13,h:4.9}];
 const {run,centerPoint,geometry}=scene({walls,center:{x:5,y:3.22,r:.45},goalX:12});
 const plan={groups:[{lane:'west',types:['light','heavy']}]};
 const light=p=>p.type==='light';
 let paths=geometry.previewPaths(run,plan,{allTypes:true});
 assert.equal(paths.find(light).decision,'clear-barricade');
 assert.equal(paths.find(light).hqSeconds,null);
 assert.equal(paths.find(p=>p.type==='heavy').hqSeconds,null);

 run.world.emplacements=[];
 run.world.wrecks=[{...centerPoint,id:'hull',kind:'wreck',type:'medium',hp:45}];
 paths=geometry.previewPaths(run,plan,{allTypes:true});
 assert.equal(paths.find(light).decision,'clear-wreck');
 assert.ok(paths.find(light).points.length>1);
 assert.equal(paths.find(light).hqSeconds,null);
});

test('with a side pocket the guard lets the heavy reach the barricade and advances after the breach',()=>{
 const walls=[{x:4.5,y:0,w:8.5,h:2.35},{x:4.5,y:4.1,w:8.5,h:4.9}];
 const {run,actor:heavy,centerPoint,geometry}=scene({walls,center:{x:5,y:3.22,r:.45},goalX:12});
 Object.assign(heavy,{x:2.7,type:'heavy',speed:ENEMIES.heavy.speed,groupId:'column',columnId:'first',entryLane:'west'});
 const guard=enemy({id:'guard',x:3.7,y:3.2,type:'medium',speed:ENEMIES.medium.speed,groupId:'column',columnId:'first',entryLane:'west'});
 run.world.enemies.unshift(guard);
 const events=[];
 advance(run,2,geometry,{},events);
 assert.ok(Math.abs(guard.y-3.2)>.9,'the guard must clear the heavy’s lane into the side pocket');
 advance(run,8,geometry,{},events);
 assert.ok(events.some(event=>event.type==='breach-warning'&&event.enemyId===heavy.id&&event.targetId===centerPoint.id));
 assert.ok(centerPoint.hp<=0&&heavy.x>5,'the heavy must advance after breaking the center');
});

test('the movement effect terminates after the last overlap and does not pause re-entry',()=>{
 const {run,actor,geometry}=scene({sections:[{x:2,y:2.6,w:.5,h:1.2},{x:2.5,y:2.6,w:.5,h:1.2}]});
 const route=[{x:4.2,y:3.2}];
 actor.x=1.5;actor.y=3.2;
 followPath(run,actor,route,1,geometry,2,.01);
 assert.ok(Math.abs(actor.x-2.33)<1e-8,'one continuous slow interval begins when the hull reaches the wire');
 followPath(run,actor,route,1.8,geometry,2,.01);
 assert.ok(Math.abs(actor.x-4.2)<1e-8,'remaining time after the wire is immediately spent at full speed');
});

test('medium takes the quicker narrow path through wire that light chooses to bypass',()=>{
 const walls=[{x:1.75,y:1.2,w:8.3,h:1.28},{x:0,y:4.45,w:13,h:4.55}];
 const {run,geometry}=scene({walls,center:{x:5,y:3.95,r:.45},sections:[{x:4.325,y:2.65,w:1.35,h:.9}]});
 const [light,medium]=geometry.previewPaths(run,{groups:[{lane:'west',types:['light','medium']}]});
 assert.equal(light.delay,0);
 assert.ok(medium.delay>0);
 assert.deepEqual(medium.barricadeIds,['barrier']);
 const slowerDryTime=(light.hqSeconds-1.45/4)*ENEMIES.light.speed/ENEMIES.medium.speed+1.45/4;
 assert.ok(medium.hqSeconds<slowerDryTime);
});

test('the preview includes time in wire before the tank reaches the selected gate',()=>{
 const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
 const {buildSections}=require('../experiments/tank-roguelite/src/domain/battle/barricades.js');
 const arena=ARENAS.fork,geometry=createGeometry(core,arena);
 function enter(built){
  const run=makeRun();
  Object.assign(run.world.base,arena.base);
  Object.assign(run.world.player,{alive:false,respawn:100});
  run.world.queue=[{id:'entrant',lane:'north',at:0,type:'light'}];
  if(built){
   const point={id:'north-shoulder',kind:'barricade',hp:190,x:16.75,y:1.3,r:.45};
   point.sections=buildSections(arena,point,{orientation:0,distribution:'negative'});
   run.world.emplacements=[point];
  }
  const [preview]=geometry.previewPaths(run,{groups:[{lane:'north',types:['light']}]},{allTypes:true});
  let elapsed=0;
  do { advance(run,1/60,geometry); elapsed+=1/60; }
  while(run.world.enemies[0]?.entry && elapsed<3);
  assert.ok(run.world.enemies[0]?.y>=arena.gates.north.y-1e-8);
  return {preview,elapsed};
 }
 const ordinary=enter(false),expanded=enter(true);
 assert.equal(ordinary.preview.entryDelay,0);
 assert.deepEqual(expanded.preview.barricadeIds,['north-shoulder']);
 assert.ok(expanded.preview.entryDelay>.5);
 assert.ok(Math.abs(expanded.elapsed-ordinary.elapsed-expanded.preview.entryDelay)<=1/60);
});

test('two diagonal centers leave a passable gap for the actual hull width',()=>{
 const walls=[{x:0,y:0,w:13,h:2.5},{x:0,y:5.85,w:13,h:3.15}];
 const {run,actor,base,centerPoint,geometry}=scene({walls,center:{x:5,y:3.45,r:.45},goalY:3.615,goalX:12,sections:[]});
 run.world.emplacements.push({...centerPoint,id:'next-barrier',x:6.1,y:4.91});
 actor.y=4.745;
 const witness=[actor,{x:4.8,y:4.745},{x:6.3,y:3.615},{x:11,y:3.615}];
 assert.ok(witness.slice(1).every((to,i)=>geometry.segmentFree(run,actor,witness[i],to)));
 const path=geometry.path(run,actor,base);
 assert.ok(path?.length,'the exact hull fits through the diagonal pinch');
 assert.ok(path.slice(1).every((to,i)=>geometry.segmentFree(run,actor,path[i],to)));
 assert.equal(directBreachTarget(run,{...actor,type:'heavy'},base,geometry),null);
});

test('heavy and preview choose the reachable center over one visible through a gap too narrow to drive',()=>{
 const walls=[{x:0,y:0,w:13,h:2.35},{x:0,y:4.1,w:13,h:4.9}];
 const {run,actor,base,centerPoint,geometry}=scene({walls,center:{x:4,y:2.81,r:.45},goalX:12,goalY:3.62,sections:[]});
 Object.assign(actor,{y:3.62,type:'heavy',speed:ENEMIES.heavy.speed});
 geometry.arena.gates.west.y=actor.y;
 const visible={...centerPoint,id:'back-barrier',x:7,y:3.62};
 run.world.emplacements.push(visible);
 assert.equal(geometry.raycast(run,actor,base).object,visible);
 assert.equal(geometry.path(run,actor,visible),null);
 assert.ok(geometry.path(run,actor,centerPoint));
 assert.equal(directBreachTarget(run,actor,base,geometry),centerPoint);
 const [preview]=geometry.previewPaths(run,{groups:[{lane:'west',types:['heavy']}]});
 assert.equal(preview.targetId,centerPoint.id);
 const events=[];
 advance(run,12,geometry,{},events);
 assert.equal(centerPoint.hp,0);
 assert.ok(events.some(event=>event.type==='breach-warning'&&event.targetId===centerPoint.id));
});

test('heavy goes around a wall before breaching a nearby barricade on the other side',()=>{
 const walls=[{x:0,y:3.56,w:6,h:.1},{x:0,y:5,w:13,h:4}];
 const {run,actor,base,centerPoint,geometry}=scene({walls,center:{x:3.3,y:4.12,r:.45},goalX:1.1,goalY:4.3,sections:[]});
 Object.assign(base,{w:.8,h:.7});
 Object.assign(actor,{x:3.3,y:3.1,type:'heavy',speed:ENEMIES.heavy.speed});
 const arena={...geometry.arena,base};
 const g=createGeometry(core,arena);
 assert.equal(g.raycast(run,actor,centerPoint).kind,'wall');
 assert.equal(g.barricadeObstruction(run,actor,base),centerPoint);
 assert.ok(g.path(run,actor,centerPoint).some(point=>point.x>6));
 const events=[];
 advance(run,2,g,{},events);
 assert.equal(centerPoint.hp,190,'breach cannot be initiated through the wall');
 assert.ok(!events.some(event=>event.type==='breach-warning'));
 let maxX=actor.x;
 for(let i=0;i<160&&centerPoint.hp===190;i++){
  advance(run,.1,g,{},events);
  maxX=Math.max(maxX,actor.x);
 }
 assert.ok(maxX>6,'the heavy rounds the far end of the wall');
 assert.ok(centerPoint.hp<190,'the center is damaged only after the corner');
});

test('route forecast integrates upgraded turret and barricade radii exactly once across entry and road',()=>{
 const {run,centerPoint,geometry}=scene({sections:[],center:{x:5,y:4.5,r:.45}});
 const turret={id:'turret',kind:'point',side:'player',hp:100,r:.45,x:5,y:5.2,builtin:true,upgrades:[]};
 const plan={groups:[{lane:'west',types:['medium']}]};
 run.world.emplacements=[turret];
 const baseline=geometry.previewPaths(run,plan,{allTypes:true})[0];
 turret.upgrades=['point-slow'];
 const forecast=geometry.previewPaths(run,plan)[0];
 const reach=Math.sqrt(5*5-2*2);
 const {entrySpeed}=require('../experiments/tank-roguelite/src/content/vehicles.js').BATTLE;
 const speed=ENEMIES.medium.speed;
 const entryDelay=(reach-4)*(1/.8-1)/entrySpeed;
 const delay=entryDelay+(reach+4)*(1/.8-1)/speed;
 assert.ok(Math.abs(forecast.entryDelay-entryDelay)<1e-6);
 assert.ok(Math.abs(forecast.delay-delay)<1e-6);
 assert.ok(Math.abs(forecast.hqSeconds-baseline.hqSeconds-delay)<1e-6);
 run.world.emplacements.push(centerPoint);
 centerPoint.upgrades=['barrier-slow'];
 const stacked=geometry.previewPaths(run,plan)[0];
 assert.deepEqual(stacked.barricadeIds,['barrier']);
 const added=2*Math.sqrt(2*2-1.3*1.3)*(1/.7-1/.8)/speed;
 assert.ok(Math.abs(stacked.delay-delay-added)<1e-6);
});
