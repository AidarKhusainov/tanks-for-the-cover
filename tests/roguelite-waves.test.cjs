'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('one seeded plan drives queues, both scouting forks and stable upgrade order',()=>{
 const p='../experiments/tank-roguelite/src/domain/run/waves.js';assert.ok(fs.existsSync(path.join(__dirname,p)),'wave planner exists');
 const {planWave,scoutChoices,upgradeOrder}=require(p);
 for(const arenaId of ['fork','courtyard'])for(const a of ['scrap','tesla'])for(const b of ['raid','carrier']){
  const run={id:1,seed:42,arenaId,wave:1,choices:{4:a,6:b}};
  for(let n=1;n<=8;n++){
   const plan=planWave({...run,wave:n});
   assert.deepEqual(plan,planWave({...run,wave:n}));
   assert.ok(plan.queue.length>0);assert.ok(plan.queue.every(e=>plan.groups.some(g=>g.id===e.groupId&&g.lane===e.lane)));
   if(n===2)assert.equal(plan.queue.filter(e=>e.carrier&&e.weaponType==='flame').length,1);
   if(n===4){assert.equal(plan.queue.filter(e=>e.id.includes('common')&&e.type==='heavy'&&!e.carrier).length,1);assert.equal(plan.queue.filter(e=>e.weaponType==='tesla').length,a==='tesla'?1:0);}
   if(n===6)assert.equal(plan.queue.filter(e=>e.carrier).length,b==='carrier'?1:0);
   if(n===8)assert.equal(plan.queue.filter(e=>e.type==='boss').length,1);
  }
  assert.equal(scoutChoices({...run,wave:4}).length,2);assert.equal(scoutChoices({...run,wave:6}).length,2);
  assert.equal(new Set(upgradeOrder(run)).size,6);
 }
});
test('scouting cards name the same mapped gates as the actual queue',()=>{
 const {scoutChoices,planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 for(const seed of [1,2,42,1000,1234567])for(const wave of [4,6]){
  const run={id:1,seed,arenaId:'courtyard',wave,choices:{}};
  for(const card of scoutChoices(run)){
   run.choices[wave]=card.id;const plan=planWave(run);
   assert.equal(plan.groups.find(g=>g.id==='scout-'+card.id).lane,card.lane);
  }
 }
});
test('early scouting announces the actual next-wave gates on swapped layouts',()=>{
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 const run={id:1,seed:1234567,arenaId:'fork',wave:2,choices:{}};
 const next=planWave({...run,wave:3});const main=next.groups.find(g=>g.id==='main');const lane={west:'запад',east:'восток',north:'север'};
 assert.ok(planWave(run).warning.includes('основной отряд — '+lane[main.lane]));
});

test('early reinforcements stay close, screening the first carrier',()=>{
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 for(const seed of [1,1000,42,1234567]){
  const queue=wave=>planWave({id:1,seed,wave,choices:{}}).queue;
  const first=queue(1),[light,medium,carrier]=queue(2),third=queue(3);
  assert.ok(first.at(-1).at<=7,'the fourth enemy arrives by second seven');
  assert.ok(carrier.carrier&&carrier.weaponType==='flame');
  assert.ok(light.at<medium.at && medium.at<carrier.at && carrier.at-light.at<1.5);
  assert.ok(medium.at-light.at<=2.5);
  assert.ok(third.find(e=>e.groupId==='small').at<third.find(e=>e.groupId==='reserve').at);
 }
});

test('only timing, reserve side and first support gate vary across ordinary keys',()=>{
 const {planWave,scoutChoices}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 const variants=new Set(),offers={4:new Set(),6:new Set()};
 const side={west:'запад',east:'восток',north:'север'};
 for(let seed=1;seed<=512;seed++){
  const run={id:1,seed,choices:{4:'tesla',6:'carrier'}};
  const wave=n=>planWave({...run,wave:n});
  const timing=wave(2).queue.at(-1).at,third=wave(3).queue.at(-1);
  const seventh=wave(7).queue.find(e=>e.groupId==='reserve');
  const support=wave(8).queue.at(-1);
  assert.ok([3.6,3.8,4.2].includes(timing));
  assert.ok(third.lane==='north'?third.at===8.5:third.lane==='west'&&third.at===6);
  assert.ok(['west','east'].includes(seventh.lane) && seventh.at===5.1);
  assert.ok(['west','north'].includes(support.lane));
  variants.add([timing,third.lane,seventh.lane,support.lane].join());
  const lanes=wave(7).groups.map(g=>side[g.lane]);
  assert.equal(new Set(lanes).size,3);
  assert.ok(wave(6).warning.includes(lanes[0]+', затем '+lanes[1]+' и '+lanes[2]));
  for(const n of [4,6]){
   const cards=scoutChoices({...run,wave:n});
   offers[n].add(cards.map(c=>c.types.join()).join('|'));
   for(const card of cards){
    const choices={[n]:card.id};
    const plan=planWave({...run,wave:n,choices});
    const group=plan.queue.filter(e=>e.groupId==='scout-'+card.id);
    assert.deepEqual(group.map(e=>e.type+(e.carrier?':'+e.weaponType:'')),card.types);
    assert.ok(group.every(e=>e.lane===card.gate));
    if(['scrap','raid'].includes(card.id)){
     const light=group.filter(e=>e.type==='light').length;
     assert.ok(card.reward.startsWith(String(light)+' '));
    }else assert.equal(group.filter(e=>e.carrier).length,1);
   }
  }
 }
 assert.equal(variants.size,24);
 assert.equal(offers[4].size,1);assert.equal(offers[6].size,1);
 const {upgradeOrder}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 assert.deepEqual(upgradeOrder({seed:42}),['barricade','opening-shot','retarget','range','turret','acceleration']);
});

test('paired openings and late playtest scenes change only the side of each scheduled enemy',()=>{
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 const opposite={west:'east',east:'west',north:'north'};
 for(const choice of ['raid','carrier'])for(const wave of [1,2,3,6,7]){
  const queue=seed=>planWave({id:1,seed,wave,choices:{6:choice}}).queue;
  assert.deepEqual(queue(696),queue(1).map(e=>({...e,lane:opposite[e.lane]})));
 }
});

test('the first scouting decision leaves time to respond to two separate heavies',()=>{
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 for(const seed of [1,1000]){
  const queue=planWave({id:1,seed,wave:4,choices:{4:'tesla'}}).queue;
  const [carrier,heavy]=queue.filter(e=>e.type==='heavy');
  assert.ok(carrier.carrier&&!heavy.carrier);
  assert.ok(heavy.at-carrier.at>=2,'the second heavy needs a separate approach window');
 }
});

test('fresh browser profiles share the introductory layout, returning players draw a new seed on page load',()=>{
 const {initialSeed}=require('../experiments/tank-roguelite/src/main.js');
 const {createProfile}=require('../experiments/tank-roguelite/src/domain/profile.js');
 const profile=createProfile();
 assert.equal(initialSeed(profile,()=>.75),1);
 profile.records['fork:tracks']={won:false,wave:1,kills:0,battleTime:10};
 assert.equal(initialSeed(profile,()=>.75),0xc0000000);
 assert.equal(initialSeed(profile,()=>.5),0x80000000);
 assert.notEqual(initialSeed(profile,()=>696/0x100000000),696,'never roll a mirrored test layout');
});

test('later patrols overlap on the larger field without adding enemies or rewards',()=>{
 const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
 for(const seed of [1,712,1000,2568115641]){
  const queue=wave=>planWave({id:1,seed,wave,choices:{}}).queue;
  for(const [wave,counts,limits] of [[5,[2,2,0],[.5]],[7,[3,4,1],[.5,2.1,5.2]]]){
   const units=queue(wave);
   assert.deepEqual(['light','medium','heavy'].map(t=>units.filter(e=>e.type===t).length),counts);
   assert.ok(units.every(e=>!e.carrier));
   const arrivals=[...new Set(units.map(e=>e.lane))].map(lane=>units.find(e=>e.lane===lane).at);
   assert.equal(arrivals.length,limits.length);
   assert.deepEqual(arrivals,limits);
  }
 }
});
