'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {shell}=require('../experiments/tank-roguelite/src/ui/layout.js');
const makeGuide=store=>require('../experiments/tank-roguelite/src/ui/onboarding.js').createGuide(store);
const map=()=>require('../experiments/tank-roguelite/src/ui/map.js');
function prep(wave=2){
  const s=createHeadlessSession();
  Object.assign(s.run,{phase:'prep',wave,scrap:8});
  return s;
}
test('the field owns the actions, inventory, guide and popup, without a sidebar',()=>{
  const html=shell();assert.doesNotMatch(html,/sidebar/);
  for(const name of ['targets','popup','guide','dock','sheet'])assert.match(html,new RegExp('data-role="'+name+'"'));
});
test('all map objects are addressable by stable id in preparation and none in combat',()=>{
  const s=prep(),w=s.run.world;
  w.wrecks.push({id:'m',type:'medium',x:3,y:9,hp:3},{id:'h',type:'heavy',x:24,y:12,hp:4});
  w.mines.push({id:'mine',x:2,y:9,charges:2});
  w.emplacements.push({id:'wall',kind:'barricade',x:4,y:12,hp:4},{id:'gun',kind:'point',x:7,y:5,hp:8});
  const list=()=>map().objectsFor(s.view());
  assert.deepEqual(list().map(o=>o.id).sort(),['h','m','mine','wall','gun','player','base','gate:east','gate:north','gate:west'].sort());
  assert.ok(list().every(o=>o.label&&Number.isFinite(o.x)&&Number.isFinite(o.y)));
  s.run.paused=true;assert.deepEqual(list(),[]);
  s.run.paused=false;s.run.phase='battle';assert.deepEqual(list(),[]);
});
test('object card stays on screen and leaves the target visible at corners, edges and centre',()=>{
  for(const [width,height] of [[704,500],[1200,820],[416,340]]){
    for(const a of [0,.5,1])for(const b of [0,.5,1]){
      const x=width*a,y=height*b,w=270,h=200;
      const pos=map().placeCard({x,y,r:20},{width,height},{width:w,height:h});
      assert.ok(pos.x>=0&&pos.y>=0&&pos.x+w<=width&&pos.y+h<=height);
      if(width>=700)assert.ok(pos.x>x+19||pos.x+w<x-19||pos.y>y+19||pos.y+h<y-19);
    }
  }
});
test('first deployment follows real movement, actual hit and gate, never blocks battle',()=>{
  const g=makeGuide(),s=createHeadlessSession();
  assert.equal(g.show(s.view()).id,'move');
  s.step(.08,{y:-1});assert.equal(g.show(s.view()).id,'aim');
  s.step(.22,{fire:true,aimX:15,aimY:13.3});assert.equal(g.show(s.view()).id,'defend');
  s.action('start-wave');assert.equal(g.show(s.view()),null);
  s.action('pause');assert.equal(g.show(s.view()),null);
});
test('guidance waits for a real surviving hull, repair, and first reserve trophy even with no heavy body',()=>{
  const g=makeGuide(),s=prep(),w=s.run.world;
  assert.equal(g.show(s.view()),null);
  w.wrecks=[{id:'m',type:'medium',x:3,y:9,hp:1}];
  assert.equal(g.show(s.view()).target,'m');
  g.dismiss();assert.equal(g.show(s.view()),null);
  w.wrecks=[];s.run.wave=3;
  const gun=createWeapon(s.run,'flame',{kind:'reserve'},{wave:2,runId:s.run.id,enemyId:'x'});
  assert.equal(g.show(s.view()).target,'base');
  assert.match(g.show(s.view()).title,/Огнемёт на складе/);
  g.dismiss();w.base.hp=100;s.run.repairAvailable=30;
  assert.equal(g.show(s.view()).target,'base');
  g.dismiss();s.run.wave=15;
  assert.equal(g.show(s.view()).id,'boss');
});
test('the guided run is skippable and repeatable, without sharing profile data with diagnostics',()=>{
  const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};
  const s=createHeadlessSession(),g=makeGuide(storage);
  assert.ok(g.show(s.view()));g.skip();assert.equal(g.show(s.view()),null);
  assert.equal(makeGuide(storage).show(s.view()),null);
  g.restart();assert.ok(g.show(s.view()));s.action('start-wave');g.show(s.view());
  assert.equal(makeGuide(storage).show(s.view()),null);
  s.run.mode='diagnostic';g.restart();assert.equal(g.show(s.view()),null);
  assert.equal(mem.size,1);
});
test('broken storage cannot prevent hints and disabled hints persist for a retry in memory',()=>{
  const g=makeGuide({getItem(){throw Error()},setItem(){throw Error()}}),s=createHeadlessSession();
  assert.ok(g.show(s.view()));s.action('start-wave');g.show(s.view());
  s.run.phase='deployment';s.run.id++;
  assert.equal(g.show(s.view()),null);g.restart();assert.ok(g.show(s.view()));
});
test('an active carrier is marked on its sprite and adds no HUD text',()=>{
  const s=prep(),r=s.run;r.phase='battle';
  r.world.enemies=[{type:'heavy',weaponType:'flame',carrier:true}];
  const html=require('../experiments/tank-roguelite/src/ui/layout.js').dockContent(s.view(),'','',false);
  assert.match(html,/data-role="battle-wave"/);
  assert.doesNotMatch(html,/носитель|золотой|голубой/i);
  const {tank}=require('../experiments/tank-roguelite/src/ui/sprites.js');
  const paint=carrier=>{
    const strokes=[],labels=[];
    const c={save(){},restore(){},translate(){},rotate(){},scale(){},fillRect(){},beginPath(){},arc(){},fill(){},
      stroke(){strokes.push(this.strokeStyle);},fillText(value){labels.push(value);}};
    tank(c,{...r.world.enemies[0],x:7,y:8,side:'enemy',alive:true,hp:100,maxHp:100,carrier},r);
    assert.deepEqual(labels,[]);
    return strokes;
  };
  assert.deepEqual(paint(true),[...paint(false),'#ffe075']);
});
test('Esc closes the current tip until an actual new event instead of opening another bubble',()=>{
  const s=createHeadlessSession(),g=makeGuide();
  assert.equal(g.show(s.view()).id,'move');
  g.dismiss();assert.equal(g.show(s.view()),null);
  s.step(.08,{y:-1});
  assert.equal(g.show(s.view()).id,'aim');
  g.dismiss();assert.equal(g.show(s.view()),null);
});
