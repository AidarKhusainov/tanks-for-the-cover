'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {planWave,upgradeOrder}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
const plans=(seed,arenaId='fork')=>[null,...Array.from({length:15},(_,i)=>planWave({id:1,seed,arenaId,wave:i+1}))];
const directions={west:'запад',east:'восток',north:'север'};

test('one run key determines all fifteen queues, sorted slots and the upgrade order on every map',()=>{
 for(const arenaId of Object.keys(ARENAS))for(const seed of [1,2,9,30,42,696,0xffffffff]){
  const waves=plans(seed,arenaId);
  assert.deepEqual(waves,plans(seed,arenaId));
  for(const p of waves.slice(1)){
   assert.deepEqual(p.branches,waves[1].branches);
   assert.ok(p.queue.length);
   assert.ok(p.queue.every(e=>p.groups.some(g=>g.id===e.groupId&&g.lane===e.lane)));
   assert.ok(p.queue.every((q,i,a)=>i===0||q.at>=a[i-1].at));
   const other=planWave({id:1,seed,wave:p.wave,arenaId,choices:{4:'scrap',6:'raid'},world:{base:{hp:1}}});
   assert.deepEqual(other,p);
  }
 }
 assert.deepEqual(upgradeOrder({seed:42}),['barricade','opening-shot','retarget','range','turret','acceleration']);
 for(const wave of [0,16])assert.throws(()=>planWave({wave,seed:1}),RangeError);
});

test('three distinct early pairs, forecasts, both possible trophies and a balanced five-slot deck',()=>{
 const guns=new Set(),draws=new Set(),gates=new Set(),sides=new Set();
 for(let seed=1;seed<=128;seed++){
  const waves=plans(seed),lanes=i=>waves[i].groups.map(g=>g.lane);
  assert.deepEqual(lanes(1),['west','west']);
  assert.deepEqual(lanes(2),['east']);
  const pair=i=>[...new Set(lanes(i))].sort().join('/');
  assert.deepEqual([3,4,6].map(pair).sort(),['east/north','east/west','north/west']);
  assert.ok([pair(3),pair(4)].includes(pair(9)));
  gates.add(lanes(3).join('/'));
  const [a,b]=lanes(3).map(l=>directions[l]);
  assert.ok(waves[2].warning.includes('Основной отряд — '+a+', малый — '+b));
  assert.ok(waves[6].warning.includes(lanes(7).map(l=>directions[l]).join(', ')));
  for(const wave of waves.slice(1))assert.doesNotMatch(wave.warning,/·|→/);
  const boss=waves[15].queue.find(e=>e.type==='boss');
  assert.ok(waves[14].warning.includes(directions[boss.lane]));
  sides.add(boss.lane);
  const x=[[3,2],[6,6],[7,5],[9,7],[11,9]].map(([n,i])=>waves[n].queue[i].type);
  assert.equal(x.filter(t=>t==='light').length,3);
  assert.equal(x.filter(t=>t==='medium').length,2);
  draws.add(x.join('/'));
  const carriers=waves.slice(1).flatMap(p=>p.queue.filter(e=>e.carrier).map(e=>[p.wave,e.weaponType]));
  assert.deepEqual(carriers.map(c=>c[0]),[2,4,9]);
  assert.deepEqual(carriers.slice(0,2),[[2,'flame'],[4,'tesla']]);
  guns.add(carriers[2][1]);
 }
 assert.deepEqual(guns,new Set(['tesla','flame']));
 assert.deepEqual(sides,new Set(['west','east']));
 assert.equal(draws.size,10);
 assert.equal(gates.size,5);
});

test('the reference 2000 seeds independently determine the fifth and tenth branches',()=>{
 const counts={};
 for(let seed=1;seed<=2000;seed++){
  const {branches}=planWave({id:1,seed,wave:1});
  const route=[branches[5],branches[10]].join('-');
  counts[route]=(counts[route]||0)+1;
 }
 assert.deepEqual(counts,{'mini-mini':1139,'timer-mini':463,'mini-timer':279,'timer-timer':119});
});

test('all routes have the same base income and the timers truncate the final batch at the deadline',()=>{
 for(let seed=1;seed<=64;seed++){
  const waves=plans(seed),paid=waves.slice(1,15).map(p=>p.duration?6:2+p.queue.filter(e=>e.type==='light').length);
  assert.equal(paid.reduce((a,b)=>a+b),81);
  assert.deepEqual([paid[4],paid[9]],[6,6]);
  for(const [wave,count,duration,cycle] of [[5,54,90,0],[8,60,90,10],[10,79,105,9],[12,96,120,7]]){
   const p=waves[wave];
   if(!p.duration){
    assert.ok([5,10].includes(wave));
    assert.equal(p.queue[2].miniHp,wave===5?300:450);
    continue;
   }
   assert.equal(p.duration,duration);
   assert.equal(p.queue.length,count);
   const lanes=p.queue.filter((q,i)=>i%6===0).map(q=>q.lane);
   for(let i=0;i<lanes.length;i++){
    if(i%3===2)assert.equal(new Set(lanes.slice(i-2,i+1)).size,3);
    if(i)assert.notEqual(lanes[i-1],lanes[i]);
   }
   for(const [i,q] of p.queue.entries()){
    assert.ok(q.at<duration);
    assert.equal(q.pack,Math.floor(i/6));
    assert.equal(q.type,cycle&&(i+1)%cycle===0?'medium':'light');
    assert.equal(!!q.refill,i>0&&i%6===0);
    assert.equal(q.lane,lanes[q.pack]);
    assert.equal(q.groupId,p.groups[q.pack].id);
   }
  }
 }
});

test('fresh profiles share the opening while returning profiles can draw any seed',()=>{
 const {initialSeed}=require('../experiments/tank-roguelite/src/main.js');
 const {createProfile}=require('../experiments/tank-roguelite/src/domain/profile.js');
 const profile=createProfile();
 assert.equal(initialSeed(profile,()=>.75),1);
 profile.records['fork:tracks:MM']={won:false,wave:1,kills:0,battleTime:10};
 assert.equal(initialSeed(profile,()=>.75),0xc0000000);
 assert.equal(initialSeed(profile,()=>.5),0x80000000);
 assert.equal(initialSeed(profile,()=>696/0x100000000),696);
});

test('a timed fifth wave leaves the original draws for later attacks intact',()=>{
 const waves=plans(30);
 assert.deepEqual(waves[5].branches,{5:'timer',10:'timer'});
 const gates=waves.slice(6).map(p=>p.groups.map(g=>g.lane[0]+(g.otherLane?g.otherLane[0]:'')).join(''));
 assert.deepEqual(gates,['nen','new','newnwewnen','wew','wnewenenwnewen','newn','newenwnewnwenewn','nwe','nwenwe','wewne']);
});
