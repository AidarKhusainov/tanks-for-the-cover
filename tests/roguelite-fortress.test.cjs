'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {BATTLE}=require('../experiments/tank-roguelite/src/content/vehicles.js');
const {applyDamage}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const {stepBattle}=require('../experiments/tank-roguelite/src/domain/battle/simulation.js');
const {makeRun,makeGeometry}=require('./roguelite-battle-utils.cjs');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');

const spec=BATTLE.boss;
test('fortress settings and forecast match the tested formations',()=>{
  assert.deepEqual([scene().b.maxHp,spec.frontPlateHp,spec.plateHp,spec.frontalDamage,spec.sideDamage,spec.pauseMultiplier],[1800,430,180,.1,.2,2]);
  const orders=new Set();
  for(let seed=1;seed<=64;seed++){
    const {groups}=planWave({id:1,wave:15,seed,choices:{}});
    const boss=groups.find(g=>g.id==='boss'),escort=groups.find(g=>g.whileBossAlive);
    assert.notEqual(escort.lane,boss.lane);
    assert.equal(escort.firstDelay,5);
    assert.equal(escort.interval,5);
    assert.deepEqual(escort.types,['light','light','medium']);
    orders.add(escort.lane+'/'+escort.otherLane);
  }
  assert.deepEqual(orders,new Set(['north/west','west/north','north/east','east/north']));
});
function scene(){
  const r=makeRun(),w=r.world,g=makeGeometry(),events=[];
  const emit=(type,e)=>events.push({type,...e});
  r.wave=15;w.waveTime=0;
  w.queue=[{id:'heavy',type:'boss',at:0,lane:'east'}];
  stepBattle(r,1/60,{},g,emit);
  const b=w.enemies[0];
  Object.assign(b,{bodyAngle:0,angle:Math.PI,bossPhase:'warning'});
  function hit(angle,damage,weaponType='cannon',mountId='player'){
    const origin={x:b.x+Math.cos(angle)*3,y:b.y+Math.sin(angle)*3};
    return applyDamage(r,b,damage,{side:'player',weaponType,mountId,origin},g,emit);
  }
  return {r,w,g,b,events,hit};
}
test('each flank has its own persistent plate in hull coordinates, with overflow into HP',()=>{
  const {b,events,hit}=scene(),start=b.hp;
  assert.ok(spec.plateHp>0&&spec.frontalDamage<.4);
  assert.deepEqual(b.plates,{front:spec.frontPlateHp,left:spec.plateHp,right:spec.plateHp});
  const first=hit(-Math.PI/2,20);
  assert.equal(first,20*spec.sideDamage);
  assert.equal(b.plates.left,spec.plateHp-(20-first));
  const remaining=b.plates.left,amount=spec.plateHp*3;
  assert.equal(hit(-Math.PI/2,amount),amount-remaining);
  assert.equal(b.hp,start-first-amount+remaining);
  assert.equal(b.plates.left,0);
  assert.equal(b.plates.right,spec.plateHp);
  b.bodyAngle=Math.PI;
  assert.equal(hit(Math.PI/2,20),20);
  assert.equal(hit(-Math.PI/2,20,'tesla','base'),first);
  assert.equal(b.plates.right,spec.plateHp-(20-first));
  assert.deepEqual(events.filter(e=>e.type==='boss-plate-broken').map(e=>e.plate),['left']);
  const {signalText,drawBattleSignals}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const world={time:1/60,enemies:[b],player:{},base:{hp:170},mines:[],wrecks:[],emplacements:[],effects:[],queue:[]};
  const view={arena:{width:30},run:{phase:'battle',world}};
  const labels=[],ctx=new Proxy({measureText:()=>({width:4}),fillText:label=>labels.push(label)},
    {get:(target,key)=>target[key]||(()=>{})});
  drawBattleSignals(ctx,view);
  assert.ok(labels.includes('Левый борт открыт'));
  world.time=2;labels.length=0;
  drawBattleSignals(ctx,view);
  assert.ok(!labels.includes('Левый борт открыт'));
  b.bossPhase='move';
  assert.match(signalText(view).join(' '),/Левый борт открыт/);
  assert.equal(events.filter(e=>e.type==='weapon-hit').reduce((n,e)=>n+e.damage,0),start-b.hp);
});
test('front plate absorbs 90% until it breaks, follows the hull and stays open',()=>{
  const {b,w,r,events,hit}=scene();
  assert.equal(hit(0,100),10);
  assert.equal(b.plates.front,spec.frontPlateHp-90);
  b.bodyAngle=Math.PI;
  assert.equal(hit(0,100),100);
  const remaining=b.plates.front;
  assert.equal(hit(Math.PI,remaining+100),100);
  assert.equal(hit(Math.PI,20),20);
  assert.deepEqual(b.plates,{front:0,left:spec.plateHp,right:spec.plateHp});
  const {signalText,drawBattleSignals}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const view={arena:{width:30},run:r},labels=[];
  const ctx=new Proxy({measureText:()=>({width:4}),fillText:label=>labels.push(label)},
    {get:(target,key)=>target[key]||(()=>{})});
  drawBattleSignals(ctx,view);
  assert.ok(labels.includes('Лоб открыт'));
  b.bossPhase='move';
  assert.match(signalText(view).join(' '),/Лоб открыт/);
  w.time+=2;
  hit(Math.PI/2,2*spec.plateHp);
  labels.length=0;
  drawBattleSignals(ctx,view);
  assert.ok(labels.includes('Левый борт открыт'));
  hit(-Math.PI/2,2*spec.plateHp);
  assert.match(signalText(view).join(' '),/Вся броня разбита/);
  assert.deepEqual(events.filter(e=>e.type==='boss-plate-broken').map(e=>e.plate),['front','left','right']);
});
test('with the stock cannon the front breaks in 20 direct hits and a flank in 10',()=>{
  const {WEAPONS}=require('../experiments/tank-roguelite/src/content/weapons.js');
  for(const [angle,plate,count] of [[0,'front',20],[Math.PI/2,'right',10],[-Math.PI/2,'left',10]]){
    const {b,hit}=scene(),start=b.plates[plate];
    for(let i=1;i<count;i++)hit(angle,WEAPONS.cannon.damage);
    assert.ok(b.plates[plate]>0);
    hit(angle,WEAPONS.cannon.damage);
    assert.equal(b.plates[plate],0);
    assert.ok(Math.abs(b.maxHp-b.hp+start-count*WEAPONS.cannon.damage)<1e-8);
  }
});
test('the prow shows its own integrity and disappears after a front break',()=>{
  const {superheavy}=require('../experiments/tank-roguelite/src/ui/superheavy.js');
  const {b,hit}=scene();
  function bars(){
    const widths=[];
    const ctx={save(){},restore(){},translate(){},rotate(){},scale(){},
      fillRect(x,y,w,h){if(y===13&&h===1.5)widths.push(w);}};
    superheavy(ctx,b,1);
    return widths.sort((a,b)=>a-b);
  }
  assert.deepEqual(bars(),[18,18,18]);
  hit(0,spec.frontPlateHp/1.8);
  assert.deepEqual(bars(),[9,18,18]);
  hit(0,spec.frontPlateHp);
  assert.deepEqual(bars(),[18,18]);
});
test('rear, mines and recovery cannot wear or regenerate any plate',()=>{
  const {b,hit}=scene();
  hit(Math.PI/2,20,'flame','point');
  assert.equal(b.plates.right,spec.plateHp-16);
  assert.equal(hit(0,20),20*spec.frontalDamage);
  const plates={...b.plates};
  assert.equal(hit(Math.PI,20),20);
  assert.equal(hit(Math.PI/2,70,'mine'),70);
  b.bossPhase='pause';
  assert.equal(hit(Math.PI/2,20),20*spec.pauseMultiplier);
  assert.equal(hit(0,20),20*spec.pauseMultiplier);
  assert.equal(hit(0,70,'mine'),70);
  assert.deepEqual(b.plates,plates);
  assert.equal(scene().b.plates.right,spec.plateHp);
});
test('fractional armour damage cannot leave a defeated boss alive for one extra hit',()=>{
  const {b,hit,events}=scene();
  b.plates.right=120;
  for(let i=0;i<80;i++)hit(Math.PI/2,24);
  assert.equal(b.hp,0);
  assert.equal(events.filter(e=>e.type==='enemy-killed').length,1);
});
test('the first escort has its own lead time measured from actual arrival',()=>{
  const r=makeRun(),w=r.world,g=makeGeometry(),spawn=[];
  r.wave=15;w.waveTime=10;
  w.queue=[{id:'heavy',type:'boss',at:2,lane:'east'},
    {id:'escort:0',groupId:'escort',type:'light',at:4,lane:'north',
      escort:{firstDelay:2,interval:4,index:0,types:['light','medium']}}];
  for(let i=0;i<380;i++){
    stepBattle(r,1/60,{},g,(type,e)=>{if(type==='enemy-spawned')spawn.push([e.enemyType,w.waveTime]);});
    w.enemies=w.enemies.filter(e=>e.type==='boss');w.base.hp=w.base.maxHp;
  }
  assert.deepEqual(spawn.map(e=>e[0]),['boss','light','medium']);
  assert.ok(Math.abs(spawn[1][1]-spawn[0][1]-2)<1e-6);
  assert.ok(Math.abs(spawn[2][1]-spawn[1][1]-4)<1e-6);
});
