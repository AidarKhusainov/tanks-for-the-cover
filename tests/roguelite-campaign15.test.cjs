'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {diagnosticSession}=require('./roguelite-fixtures.cjs');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {applyDamage}=require('../experiments/tank-roguelite/src/domain/battle/weapons.js');
const {createProfileStore,PROFILE_KEY}=require('../experiments/tank-roguelite/src/adapters/profile-store.js');

test('campaign has 15 attacks, three guaranteed trophies and two independent timed forks',()=>{
 const plans=Array.from({length:15},(_,i)=>planWave({id:1,seed:2,wave:i+1,choices:{}}));
 assert.deepEqual(plans.filter(p=>p.queue.some(e=>e.carrier)).map(p=>p.wave),[2,4,9]);
 assert.deepEqual(plans.map(p=>p.queue.filter(e=>!e.escort).length),[4,4,5,6,101,7,8,60,8,8,10,96,9,12,7]);
 assert.deepEqual(plans[4].queue.slice(6,12).map(e=>[e.at,e.lane]),[[10.5,'east'],[11,'north'],[11.8,'east'],[12.3,'north'],[13.1,'east'],[13.6,'north']]);
 assert.equal(plans[12].queue[2].miniHp,600);
 assert.equal(plans[14].queue[6].type,'boss');
 assert.equal(planWave({id:1,seed:9,wave:10,choices:{}}).duration,105);
});

function start(wave) {
 const s=diagnosticSession();
 Object.assign(s.run,{phase:'prep',wave,seed:2});
 s.run.world.enemies=[];
 assert.ok(s.action('start-wave').ok);
 return s;
}
test('wave 8 waits for the clock, pays exactly 6 and transitions to preparation 9',()=>{
 const s=start(8),w=s.run.world;
 assert.equal(w.duration,90);
 w.waveTime=89.99;
 w.wrecks=[45,42,45,44,45,45].map((hp,i)=>({hp,id:String(i),type:'medium',createdWave:8,expiresAfterWave:9}));
 w.queue[0].at=90;
 s.step(.1);
 assert.deepEqual([s.run.wave,s.run.phase,s.run.scrap],[9,'prep',6]);
 assert.equal(s.drainEvents().filter(e=>e.type==='enemy-spawned').length,0);
 assert.deepEqual(w.wrecks.map(o=>o.id),['2','4','5']);
});
test('legacy progress survives v2 load, old records stay separate',()=>{
 const old='tanks-for-the-cover:roguelite:profile:v1';
 const data={[old]:JSON.stringify({version:1,weapons:['cannon','tesla'],vehicles:['tracks'],records:{'fork:tracks':{wave:8,won:true,kills:49,battleTime:99}},mastery:[]})};
 const store=createProfileStore({getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v;}});
 const prev=data[old],current=store.load();
 assert.equal(current.version,2);
 assert.deepEqual(current.records,{});
 assert.ok(current.weapons.includes('tesla'));
 store.save(current);
 assert.equal(data[old],prev);
 assert.notEqual(PROFILE_KEY,old);
});
test('boss deploys at most four delayed mines once through half health',()=>{
 const s=start(15),w=s.run.world;
 const boss={id:'boss',type:'boss',kind:'enemy',side:'enemy',x:8,y:10.5,r:.7,hp:905,maxHp:1800,alive:true};
 w.enemies=[boss];
 const hit=()=>applyDamage(s.run,boss,6,{side:'player',weaponType:'mine'},s.simulation.geometry,()=>{});
 hit();
 assert.ok(w.bossMines.length>0&&w.bossMines.length<=4);
 const markers=structuredClone(w.bossMines);
 assert.ok(markers.every(m=>m.armAt===w.time+2));
 hit();
 assert.deepEqual(w.bossMines,markers);
});
test('a respawn teleport does not traverse an armed boss mine',()=>{
 const s=start(15),w=s.run.world;
 Object.assign(w.player,{alive:false,hp:0,x:3,y:4,respawn:.01});
 w.bossMines=[{x:9,y:10.25,r:1,armAt:0,owner:'boss'}];
 s.step(1/60);
 assert.deepEqual([w.player.x,w.player.y,w.player.hp,w.bossMines.length],[15,16.5,90,1]);
});
test('mine contact only counts the live part of the activation step',()=>{
 for(const armAt of [0,1/60]){
  const s=start(15),w=s.run.world;
  Object.assign(w.player,{x:9.99,y:10.5,speed:3.8,angle:0,bodyAngle:0});
  w.bossMines=[{x:9,y:10.5,r:1,armAt,owner:'boss'}];
  s.step(1/60,{x:1});
  assert.ok(w.player.x>10);
  assert.equal(w.player.hp,armAt?90:70);
  assert.equal(w.bossMines.length,armAt?1:0);
 }
});
test('the result promises a replay of the seeded attack without a scouting choice',()=>{
 const {renderResult}=require('../experiments/tank-roguelite/src/ui/result.js');
 const s=start(15);
 s.run.world.base.hp=0;
 s.step(.1);
 const html=renderResult(s.view());
 assert.match(html,/состав и направления атак сохранятся/);
 assert.doesNotMatch(html,/разведки|ветки.*выбрать/i);
});
test('the killing substep sets the result, journal and record even inside a longer frame',()=>{
 const {createHeadlessSession,enemyFixture}=require('./roguelite-fixtures.cjs');
 for(const dt of [1/60,.1,.25]){
  const s=createHeadlessSession(),r=s.run,w=r.world;
  Object.assign(r,{wave:15,time:780});
  assert.ok(s.action('start-wave').ok);
  w.queue=[];
  w.enemies=[enemyFixture({id:'bb',x:20,y:11,r:.7,type:'boss',hp:1,maxHp:1800,weaponType:'cannon',carrier:false,bossPhase:'pause',phaseTime:2})];
  w.projectiles=[{id:'last',x:19.2,y:11,dx:1,dy:0,speed:20,remaining:4,damage:9,excludeIds:[],
    source:{side:'player',weaponType:'cannon',mountId:'player',weaponId:w.player.weaponId,origin:{x:18,y:11}}}];
  s.step(dt);
  const events=s.drainEvents(),time=events.find(e=>e.type==='enemy-killed').battleTime;
  assert.equal(time,780+1/60);
  assert.equal(r.result.outcome,'won');
  assert.equal(r.result.battleTime,time);
  assert.equal(events.find(e=>e.type==='run-result').battleTime,time);
  assert.equal(s.profile.records['fork:tracks:MM'].battleTime,time);
 }
});
