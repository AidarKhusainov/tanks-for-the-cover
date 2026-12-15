'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {offerUpgrades}=require('../experiments/tank-roguelite/src/domain/run/upgrades.js');
const {renderChoices}=require('../experiments/tank-roguelite/src/ui/choices.js');
function fixture(order=['range','opening-shot']){
  const session=createHeadlessSession(),{run}=session;
  Object.assign(run,{phase:'prep',wave:4,upgradeChosen:false,scrap:20});
  const {world}=run;
  world.enemies=[];
  const point={id:'first',kind:'point',x:7,y:6.8,r:.45,hp:90,maxHp:100,upgrades:[]};
  world.emplacements.push(point,{id:'bar',kind:'barricade',x:10,y:12,r:.45,hp:30,maxHp:190,upgrades:[]});
  point.weaponId=createWeapon(run,'flame',{kind:'point',id:point.id}).id;
  world.base.weaponId=createWeapon(run,'tesla',{kind:'base'}).id;
  const first=createWeapon(run,'flame',{kind:'reserve'}),second=createWeapon(run,'flame',{kind:'reserve'});
  const pending=createWeapon(run,'flame',{kind:'reserve'});
  run.pendingWeapons.push(pending.id);
  offerUpgrades(run,order,session.simulation.geometry);
  session.drainEvents();
  return {session,run,first,second,pending,point};
}

test('the upgrade dock leaves the recipient open until a specific object is chosen',()=>{
  const {session}=fixture();
  const html=renderChoices(session.view(),'upgrade');
  assert.doesNotMatch(html,/<select|data-recipient|data-weapon=/);
  assert.match(html,/data-upgrade="range"/);
  assert.match(html,/data-upgrade="opening-shot"/);
  assert.doesNotMatch(html,/Применить/);
});

test('preview uses the chosen mount and real occlusion, with no writes or journal events',()=>{
  const {session,run,point,second}=fixture();
  const before=JSON.stringify(run);
  for(const mount of [run.world.player,run.world.base,point]){
    const preview=session.preview({type:'upgrade',id:'range',weaponId:mount.weaponId});
    assert.ok(preview.ok,preview.reason);
    const [old,next]=preview.contours;
    assert.equal(old.id,mount.id);
    assert.equal(next.id,mount.id);
    assert.equal(next.range,old.range*1.25);
    assert.ok(next.points.some(p=>Math.hypot(p.x-next.x,p.y-next.y)<next.range-.1));
    for(const [index,p] of old.points.entries()){
      const q=next.points[index];
      const distance=p=>Math.hypot(p.x-mount.x,p.y-mount.y);
      assert.ok(Math.abs(distance(p)-Math.min(old.range,distance(q)))<1e-6);
    }
  }
  const reserve=session.preview({type:'upgrade',id:'range',weaponId:second.id});
  assert.equal(reserve.ok,true);
  assert.deepEqual(reserve.contours,[]);
  assert.equal(JSON.stringify(run),before);
  assert.deepEqual(session.drainEvents(),[]);
});

test('multiple identical guns retain separate targets and the bonus follows exactly one through swap and undo',()=>{
  const {session,run,first,second,pending,point}=fixture();
  first.upgrades.push('range');
  const {upgradeTargets}=require('../experiments/tank-roguelite/src/ui/upgrades.js');
  const targets=upgradeTargets(run,'range');
  assert.deepEqual(targets.map(t=>t.weaponId),[run.world.player.weaponId,run.world.base.weaponId,point.weaponId,first.id,second.id]);
  assert.equal(targets.find(t=>t.weaponId===first.id).disabled,true);
  assert.equal(targets.find(t=>t.weaponId===second.id).label,'Резерв 2');
  for(const weaponId of [pending.id,first.id,'removed']){
    assert.equal(session.preview({type:'upgrade',id:'range',weaponId}).ok,false);
    assert.equal(session.action('upgrade',{id:'range',weaponId}).ok,false);
  }
  assert.equal(session.action('upgrade',{id:'range',weaponId:second.id}).ok,true);
  assert.equal(session.action('upgrade',{id:'opening-shot',weaponId:first.id}).ok,false);
  assert.equal(session.action('workshop',{command:{type:'swap',weaponId:second.id,target:{kind:'point',id:point.id}}}).ok,true);
  assert.deepEqual(run.weapons[second.id].upgrades,['range']);
  assert.deepEqual(run.weapons[point.weaponId].upgrades,[]);
  assert.equal(session.action('undo').ok,true);
  assert.deepEqual(run.weapons[second.id].upgrades,['range']);
  assert.equal(run.weapons[second.id].location.kind,'reserve');
  assert.deepEqual(session.drainEvents().filter(e=>e.type==='upgrade-chosen').map(e=>e.weaponId),[second.id]);
});

test('each offer shows the correct change and single or global bonuses do not need a weapon',()=>{
  const {upgradeTargets,effectSummary}=require('../experiments/tank-roguelite/src/ui/upgrades.js');
  for(const [id,change,size] of [
    ['acceleration','9 → 16,2',1],['turret','3,2 → 5,44',1],
    ['range','3,8 → 4,75',5],['opening-shot','13 → 20,8',5],
    ['retarget','220 → 88',2],['barricade','190 → 285',1]
  ]){
    const {session,run,point}=fixture([id]);
    const weaponId=size===5?point.weaponId:undefined;
    const targets=upgradeTargets(run,id);
    assert.equal(targets.length,size);
    const preview=session.preview({type:'upgrade',id,weaponId});
    assert.ok(preview.ok,preview.reason);
    assert.ok(effectSummary(run,id,weaponId).includes(change),id);
    if(id==='barricade')assert.equal(preview.state.world.emplacements[1].hp,45);
    if(!weaponId)assert.equal(session.action('upgrade',{id}).ok,true);
  }
});

test('confirmation and labels avoid close targets at all four edges',()=>{
  const {placeNear}=require('../experiments/tank-roguelite/src/ui/upgrades.js');
  const area={width:720,height:515};
  for(const x of [18,350,702])for(const y of [18,250,497]){
    const anchor={x,y};
    const busy=[0,x<360?36:-36].map(offset=>({x:x-18+offset,y:y-18,width:36,height:36}));
    for(const size of [{width:90,height:25},{width:90,height:25},{width:330,height:64}]){
      const rect=placeNear(anchor,area,size,busy);
      assert.ok(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=area.width&&rect.y+rect.height<=area.height);
      assert.ok(busy.every(b=>rect.x>=b.x+b.width||rect.y>=b.y+b.height||rect.x+rect.width<=b.x||rect.y+rect.height<=b.y));
      busy.push(rect);
    }
  }
  assert.equal(placeNear({x:0,y:0},area,area,[]),null);
});

test('preview never silently upgrades a missing selection or a gun scrapped during inspection',()=>{
  const {session,run,first}=fixture();
  const command={type:'upgrade',id:'range',weaponId:first.id};
  assert.equal(session.preview({type:'upgrade',id:'range'}).ok,false);
  assert.equal(session.preview(command).ok,true);
  assert.equal(session.action('workshop',{command:{type:'scrap-weapon',weaponId:first.id}}).ok,true);
  assert.equal(session.preview(command).ok,false);
  assert.equal(session.action('upgrade',command).ok,false);
  assert.equal(run.upgradeChosen,false);
  assert.equal(session.action('undo').ok,true);
  assert.equal(session.preview(command).ok,true);
});
