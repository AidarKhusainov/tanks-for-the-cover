'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('./load-core.cjs');
const {createGeometry}=require('../experiments/tank-roguelite/src/adapters/tank-core.js');
const {followPath,cachedPath}=require('../experiments/tank-roguelite/src/domain/battle/targets.js');
const {makeRun,enemy,makeGeometry,advance}=require('./roguelite-battle-utils.cjs');
const {BATTLE}=require('../experiments/tank-roguelite/src/content/vehicles.js');
const {diagnosticSession,enemyFixture}=require('./roguelite-fixtures.cjs');

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function routeLength(from,route){return route.reduce((n,p,i)=>n+distance(i?route[i-1]:from,p),0);}
function transformPoint(point,turns,mirror=false){
  let {x,y}=point;
  if(mirror)x=30-x;
  for(let i=0;i<turns;i++)[x,y]=[30-y,x];
  return{x,y};
}
function transformWall(wall,turns,mirror){
  const a=transformPoint(wall,turns,mirror),b=transformPoint({x:wall.x+wall.w,y:wall.y+wall.h},turns,mirror);
  return{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)};
}
function scene({turns=0,mirror=false,r=.45,objects=[]}={}){
  const run=makeRun(),actor=enemy({id:'traveller',...transformPoint({x:1.5,y:10.5},turns,mirror),r,speed:1.05});
  const goal={id:'goal',...transformPoint({x:15,y:11},turns,mirror)};
  run.world.player.alive=false;run.world.enemies=[actor];
  run.world.wrecks=objects.filter(o=>o.kind==='wreck');
  run.world.emplacements=objects.filter(o=>o.kind!=='wreck');
  const arena={width:30,height:30,walls:[transformWall({x:5,y:8.8,w:.7,h:4},turns,mirror)],
    base:{x:28,y:28,w:1,h:1},gates:{},rough:[]};
  const geometry=createGeometry(core,arena);
  return{run,actor,goal,geometry};
}
function traverse({run,actor,goal,geometry},seconds){
  let minimumClearance=true;
  for(let i=0;i<Math.ceil(seconds*60);i++){
    const from={x:actor.x,y:actor.y};
    const route=cachedPath(run,actor,goal,geometry);
    assert.ok(route,'the planner must retain a route');
    followPath(run,actor,route,1/60,geometry,actor.speed);
    minimumClearance&&=geometry.positionFree(run,actor,actor.x,actor.y);
    assert.ok(geometry.segmentFree(run,actor,from,actor),'executed motion must keep the entire hull clear');
    run.world.time+=1/60;
  }
  assert.ok(minimumClearance,'the hull may never overlap a wall or object');
}

for(const turns of [0,1,2,3])for(const mirror of [false,true])for(const r of [.15,.35,.45,.65]){
  test(`route follower clears a wall corner without a delay (turn=${turns}, mirror=${mirror}, radius=${r})`,()=>{
    const s=scene({turns,mirror,r}),route=s.geometry.path(s.run,s.actor,s.goal);
    assert.ok(route?.length>2,'the scene requires a corner');
    const budget=routeLength(s.actor,route)/s.actor.speed+.4;
    traverse(s,budget);
    assert.ok(distance(s.actor,s.goal)<.08,'cornering must finish near the ordinary travel-time budget');
  });
}

test('route following clears circular wrecks and barricades after object changes',()=>{
  const s=scene();s.geometry.arena.walls.length=0;
  // Use two different circular obstacle kinds through the live adapter.
  s.run.world.wrecks=[{id:'wreck',kind:'wreck',x:7,y:10.5,r:1.2,hp:45}];
  s.run.world.emplacements=[{id:'barrier',kind:'barricade',x:10,y:11.5,r:.85,hp:190}];
  const initial=s.geometry.path(s.run,s.actor,s.goal);
  assert.ok(initial?.length>2);
  traverse(s,2);
  s.run.world.wrecks[0].hp=0;
  s.run.world.emplacements.push({id:'new-barrier',kind:'barricade',x:9,y:9.5,r:.7,hp:190},
    {id:'small-barrier',kind:'barricade',x:12,y:10.4,r:.15,hp:45});
  const route=s.geometry.path(s.run,s.actor,s.goal);
  traverse(s,routeLength(s.actor,route)/s.actor.speed+.4);
  assert.ok(distance(s.actor,s.goal)<.08,'changing objects must replan and complete the route');
});

test('small alternating movement signals a stall once and rearms only after an escape',()=>{
  const run=makeRun(),actor=enemy({x:4,y:12,speed:1.05}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  const geometry=makeGeometry(),move=geometry.move;
  let calls=0,anchor=actor.x;
  geometry.move=(state,tank)=>{tank.x=anchor+(++calls%2?.02:-.02);};
  advance(run,3,geometry,{},events);
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===actor.id).length,1,
    'oscillating by a few hundredths is not useful progress and must not repeat the warning');
  assert.ok(actor.stuckTime>=2.5,'clearance must become eligible despite nonzero movement');
  geometry.move=move;
  const before=actor.x;advance(run,1,geometry,{},events);
  assert.ok(actor.x>before+.7,'the unit must be able to resume advancing');
  assert.ok(actor.stuckTime<BATTLE.stuckWarningSeconds,'real forward travel clears the stall');
  anchor=actor.x;geometry.move=(state,tank)=>{tank.x=anchor+(++calls%2?.02:-.02);};
  advance(run,2,geometry,{},events);
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===actor.id).length,2,
    'a later independent stall can be signaled after genuine progress');
});


test('the last medium from the recorded third wave clears the wall without player fire',()=>{
  const session=diagnosticSession({arenaId:'fork'}),run=session.run;
  run.phase='battle';run.wave=3;run.world.queue=[];
  Object.assign(run.world.player,{x:12.489,y:9.264});
  run.world.wrecks=[
    {id:'west-wreck',kind:'wreck',x:4.4499547176752845,y:8.02492316770001,r:.45,hp:20},
    {id:'north-wreck',kind:'wreck',x:14.133001874499776,y:4.850386938802014,r:.45,hp:45}
  ];
  const actor=enemyFixture({id:'last-medium',type:'medium',weaponType:'cannon',x:1.5,y:10.5,r:.45,
    hp:65,maxHp:65,speed:1.05,cooldown:100,bodyAngle:0,groupId:'reserve',duty:'advance',entryLane:'west',carrier:false});
  run.world.enemies=[actor];
  for(let i=0;i<8*60;i++)session.step(1/60,{});
  assert.ok(actor.x>7,'the ordinary enemy update must finish rounding the corner');
  const events=session.drainEvents();
  assert.equal(events.filter(e=>e.type==='shot'&&e.side==='player').length,0);
  assert.equal(events.filter(e=>e.type==='group-stuck').length,0);
});

test('replanning a different route does not turn small oscillation into progress',()=>{
  const run=makeRun(),actor=enemy({x:4,y:12,speed:1.05}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  let replans=0,moves=0;
  const geometry=makeGeometry({
    path(state,tank){
      replans++;
      return[{x:tank.x,y:tank.y},{x:12,y:replans%2?18:12},{x:29,y:12}];
    },
    move(state,tank){tank.x=4+(++moves%2?.02:-.02);}
  });
  advance(run,3,geometry,{},events);
  assert.ok(replans>=4,'this must exercise repeated changes in route length and topology');
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===actor.id).length,1);
  assert.ok(actor.stuckTime>=BATTLE.clearanceDelay,'a new path is not physical progress');
});

test('a long detour that initially increases distance to HQ does not count as a stall',()=>{
  const run=makeRun(),actor=enemy({x:8,y:12,speed:1.05}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  const geometry=makeGeometry({path(state,tank){
    const corners=tank.y<19.94?[{x:8,y:20},{x:25,y:20},{x:28,y:12}]:
      tank.x<24.94?[{x:25,y:20},{x:28,y:12}]:[{x:28,y:12}];
    return[{x:tank.x,y:tank.y},...corners];
  }});
  const initial=distance(actor,run.world.base);
  advance(run,5,geometry,{},events);
  assert.ok(distance(actor,run.world.base)>initial,'this leg genuinely moves away from HQ');
  assert.ok(actor.y>17,'the unit must advance along its detour');
  assert.equal(events.filter(e=>e.type==='group-stuck').length,0);
});

test('a stationary unit already assaulting HQ does not signal a navigation stall',()=>{
  const run=makeRun(),actor=enemy({type:'heavy',x:25,y:12,speed:.78,cooldown:100}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  advance(run,3,makeGeometry(),{},events);
  assert.equal(actor.x,25);assert.equal(actor.intent,'assault');
  assert.equal(events.filter(e=>e.type==='group-stuck').length,0);
});

test('a medium holding a screen position is not treated as a blocked marching unit',()=>{
  const run=makeRun(),events=[];run.world.time=1;
  Object.assign(run.world.player,{x:20,y:12});
  const lead=enemy({id:'leader',type:'heavy',x:12,y:12,speed:0,entryLane:'west',groupId:'column',duty:'breakthrough',
    lastAttackSource:{mountId:'player',weaponType:'cannon',at:1}});
  const guard=enemy({id:'guard',x:13.65,y:12,speed:1.05,entryLane:'west',groupId:'column',duty:'screen',
    contacts:{player:{id:'player',weapon:'cannon',at:1,since:0,victim:lead.id}}});
  run.world.enemies=[lead,guard];
  advance(run,1.8,makeGeometry(),{},events);
  assert.equal(guard.intent,'screen','this is intentional formation holding');
  assert.ok(distance(guard,{x:13.65,y:12})<.06);
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===guard.id).length,0);
});

test('circling within a small area is not progress even with substantial travelled distance',()=>{
  const run=makeRun(),actor=enemy({x:4.15,y:12,speed:1.05}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  let angle=0,travelled=0;
  const geometry=makeGeometry({move(state,tank){
    const from={x:tank.x,y:tank.y};angle+=Math.PI/30;
    tank.x=4+.15*Math.cos(angle);tank.y=12+.15*Math.sin(angle);
    travelled+=distance(from,tank);
  }});
  advance(run,3,geometry,{},events);
  assert.ok(travelled>2.5,'the actor genuinely moved a long way around a tiny loop');
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===actor.id).length,1);
  assert.ok(actor.stuckTime>=BATTLE.clearanceDelay,'revisiting the same area is not advancement');
});

test('a light pursuing the player away from HQ makes legitimate navigation progress',()=>{
  const run=makeRun(),actor=enemy({type:'light',x:8.5,y:12,speed:1.65,cooldown:100}),events=[];
  Object.assign(run.world.player,{x:2,y:12});run.world.enemies=[actor];
  advance(run,2.1,makeGeometry(),{},events);
  assert.equal(actor.intent,'press');
  assert.ok(Math.abs(actor.x-(8.5-2.1*1.65))<1e-6,'the light must actually pursue the player');
  assert.equal(actor.pressure.blocked,0,'normal pursuit is not physically blocked');
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===actor.id).length,0,
    'pursuit is progress toward its own mission even when it moves away from HQ');
});

test('a medium clearing a fire lane and spreading from flames is making legitimate progress',()=>{
  const run=makeRun(),events=[];run.world.time=1;
  Object.assign(run.world.player,{x:14,y:10});
  const lead=enemy({id:'lead',type:'heavy',x:12,y:12,speed:0,entryLane:'west',groupId:'column',duty:'breakthrough',
    lastAttackSource:{mountId:'player',weaponType:'flame',at:1}});
  const guard=enemy({id:'guard',x:11,y:12,speed:1.05,entryLane:'west',groupId:'column',duty:'screen',
    contacts:{player:{id:'player',weapon:'flame',at:1,since:0,victim:lead.id}}});
  run.world.enemies=[lead,guard];
  advance(run,1.8,makeGeometry(),{},events);
  assert.equal(guard.intent,'spread');
  assert.ok(guard.x<9.6&&guard.y<11.5,'the guard must actually clear and spread from its leader');
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===guard.id).length,0,
    'formation movement away from HQ is useful progress');
});

test('replanning opposite legs cannot disguise back-and-forth motion in one small area',()=>{
  const run=makeRun(),actor=enemy({x:4,y:12,speed:1.05}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  let replans=0,travelled=0,minX=actor.x,maxX=actor.x;
  const geometry=makeGeometry({path(state,tank){
    replans++;
    return[{x:tank.x,y:tank.y},{x:tank.x<4.4?5:3.5,y:12},{x:29,y:12}];
  }}),move=geometry.move;
  geometry.move=(state,tank,dx,dy)=>{
    const from={x:tank.x,y:tank.y};move(state,tank,dx,dy);
    travelled+=distance(from,tank);minX=Math.min(minX,tank.x);maxX=Math.max(maxX,tank.x);
  };
  advance(run,6,geometry,{},events);
  assert.ok(replans>=8,'the route must have reversed repeatedly');
  assert.ok(travelled>5,'this is sustained actual movement rather than rounding noise');
  assert.ok(maxX-minX<.7,'the unit never escaped the same small area');
  assert.ok(events.some(e=>e.type==='group-stuck'&&e.enemyId===actor.id),
    'credit toward each newly reversed leg must not hide an endless oscillation');
  assert.ok(actor.stuckTime>=BATTLE.clearanceDelay);
});

test('progress observation preserves the final few hundredths of a pursuit approach',()=>{
  const run=makeRun(),actor=enemy({type:'light',x:4.04,y:12,speed:1.65,cooldown:100}),events=[];
  Object.assign(run.world.player,{x:2,y:12});run.world.enemies=[actor];
  advance(run,.1,makeGeometry(),{},events);
  assert.ok(Math.abs(actor.x-4)<1e-6,'the light must complete its approach to the intended standoff');
  assert.equal(actor.pressure.blocked,0,'a reachable short approach is not a physical blockage');
});

test('genuine movement clears a stalled route after the planner finds a path again',()=>{
  const run=makeRun(),actor=enemy({x:4,y:12,speed:1.05}),events=[];
  run.world.player.alive=false;run.world.enemies=[actor];
  const geometry=makeGeometry(),path=geometry.path;
  geometry.path=(state,...args)=>state.world.time<1?null:path(state,...args);
  advance(run,4,geometry,{},events);
  assert.ok(actor.x>6.8,'the unit must make real progress after a route becomes available');
  assert.ok(actor.stuckTime<BATTLE.stuckWarningSeconds,'continued movement must clear the old lack of a path');
  assert.equal(events.filter(e=>e.type==='group-stuck'&&e.enemyId===actor.id).length,0,
    'a brief missing route must not poison later genuine progress');
});
