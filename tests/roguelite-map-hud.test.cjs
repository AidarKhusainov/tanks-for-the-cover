'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {core,createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {createDiagnosticScene,DIAGNOSTIC_SCENES}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
const {shell,dockContent}=require('../experiments/tank-roguelite/src/ui/layout.js');
const {pathLayers,visibleSectors}=require('../experiments/tank-roguelite/src/ui/model.js');
const {renderObjectMenu}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {renderChoices}=require('../experiments/tank-roguelite/src/ui/choices.js');
const {ringPositions}=require('../experiments/tank-roguelite/src/ui/map.js');
const scene=kind=>createHeadlessSession(createDiagnosticScene('fork-'+kind,{core}));
const controls=s=>dockContent(s.view(),s.view().launch.step);
test('game starts on the map with one menu and no global health tracks',()=>{
  const html=shell();
  assert.doesNotMatch(html,/app-header|health-track|board-caption|data-action="hangar"/);
  assert.match(html,/data-action="pause-toggle"/);
  assert.match(controls(createHeadlessSession()),/data-action="start-wave"/);
});
test('battle keeps only the wave index and no advance forecast, even with a known next attack',()=>{
  const s=scene('difficult-preparation');
  assert.ok(s.action('start-wave').ok);
  const v=s.view();
  assert.ok(v.futureAttack);
  assert.deepEqual(pathLayers(v),[]);
  assert.deepEqual(visibleSectors(v),[]);
  assert.match(controls(s),/data-role="battle-wave"/);
  assert.doesNotMatch(controls(s),/Врагов|Разведка|Оборона|Сопровождение|data-action/);
});
test('HQ opens storage independently of its installed gun',()=>{
  const s=scene('finale'),html=renderObjectMenu(s.view(),'base');
  assert.match(html,/data-branch="storage"/);
  assert.match(html,/data-branch="equipment"/);
  assert.doesNotMatch(html,/резерв/i);
  const storage=renderObjectMenu(s.view(),'storage');
  assert.match(storage,/data-reserve=/);
  assert.match(storage,/Склад/);
});
test('survival starts immediately and counts down only in battle',()=>{
  const s=scene('survival');
  assert.match(controls(s),/1:30/);
  assert.doesNotMatch(controls(s),/data-scout/);
  assert.ok(s.action('start-wave').ok);
  assert.match(controls(s),/5\/15 · 1:30/);
  for(let i=0;i<10;i++)s.step(.1);
  assert.match(controls(s),/5\/15 · 1:29/);
});
test('radial buttons fit even at corners and leave the selected object uncovered',()=>{
  for(const [w,h] of [[1366,768],[640,560],[390,680],[568,310],[320,450]]){
    for(const x of [12,w/2,w-12])for(const y of [12,h/2,h-12]){
      const positions=ringPositions({x,y,r:28},{width:w,height:h},6,44);
      assert.equal(positions.length,6);
      positions.forEach((a,i)=>{
        assert.ok(a.x>=22&&a.x<=w-22&&a.y>=22&&a.y<=h-22);
        assert.ok(Math.hypot(a.x-x,a.y-y)>50);
        for(const b of positions.slice(0,i))assert.ok(Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))>=44);
      });
    }
  }
});

test('facilitator guidance uses the same storage and route terms as the game',()=>{
  for(const scene of DIAGNOSTIC_SCENES)
    assert.doesNotMatch(scene.description,/резерв|золотой маршрут/i);
});
test('HQ actions keep the nearby turret, wreck and player clear in portrait mode',()=>{
  const avoid=[{x:168,y:355,r:13},{x:142,y:430,r:12},{x:195,y:496,r:13}];
  const positions=ringPositions({x:195,y:422,r:17},{width:390,height:844},6,44,avoid);
  assert.equal(positions.length,6);
  for(const a of positions)for(const o of avoid)
    assert.ok(Math.max(Math.abs(o.x-a.x),Math.abs(o.y-a.y))>=22+o.r);
});

test('scrapping the last upgrade recipient points to undo and the same offers return',()=>{
  const s=scene('finale'),r=s.run;
  const apply=command=>assert.ok(s.action('workshop',{command}).ok);
  Object.assign(r,{wave:12,upgradeChosen:false,upgradeOffers:[{id:'range'},{id:'opening-shot'}]});
  r.weapons[r.world.player.weaponId].upgrades.push('opening-shot');
  for(const site of [r.world.base,...r.world.emplacements.filter(p=>p.kind==='point')])
    apply({type:'dismantle',pointId:site.id});
  for(const gun of Object.values(r.weapons).filter(g=>g.location.kind==='reserve'))
    apply({type:'scrap-weapon',weaponId:gun.id});
  assert.equal(s.view().launch.step,'upgrade');
  assert.ok(s.view().upgradeOffers.every(c=>!c.available));
  assert.match(controls(s),/Отмените разбор/);
  assert.match(renderChoices(s.view(),'upgrade'),/Нет подходящих орудий/);
  assert.ok(s.action('undo').ok);
  assert.ok(s.view().upgradeOffers.every(c=>c.available));
  assert.doesNotMatch(controls(s),/Отмените разбор/);
});
