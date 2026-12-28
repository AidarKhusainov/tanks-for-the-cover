'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {core,createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {createDiagnosticScene,DIAGNOSTIC_SCENES}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
const {shell,dockContent}=require('../experiments/tank-roguelite/src/ui/layout.js');
const {pathLayers,visibleSectors}=require('../experiments/tank-roguelite/src/ui/model.js');
const {renderObjectMenu}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {renderChoices}=require('../experiments/tank-roguelite/src/ui/choices.js');
const {battleStatus}=require('../experiments/tank-roguelite/src/ui/level.js');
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
test('ram countdown follows the live interception cost, HQ shield and mines',()=>{
  const s=scene('finale'),w=s.run.world,{x,y}=w.base;
  assert.ok(s.action('start-wave').ok);
  const boss=require('./roguelite-battle-utils.cjs').enemy({type:'boss',r:.7,x,y:y-4.4,
    bossPhase:'warning',phaseTime:1,chargeStart:{x,y:y-4.4},chargeEnd:{x,y},bodyAngle:Math.PI/2});
  Object.assign(w,{enemies:[boss],queue:[],emplacements:[],wrecks:[],mines:[]});
  const hud=()=>{s.step(1/60,{});return battleStatus(s.run);};
  assert.match(hud(),/Таран · 1,0 с.*Штаб не выдержит/);
  w.base.upgrades=['base-shield'];
  assert.match(hud(),/Щит штаба готов/);
  w.base.shieldCooldown=3;
  assert.match(hud(),/Штаб не выдержит/);
  Object.assign(w.player,{x,y:y-1.6,hp:55});
  assert.match(hud(),/Танк не остановит/);
  w.player.hp=56;
  assert.match(hud(),/Перехват −55 HP/);
  w.player.y=y-2.5;
  assert.match(hud(),/Перехват −27 HP/);
  w.mines.push({id:'m',kind:'mine',x,y:y-3,r:.85,charges:1,damage:70});
  assert.match(hud(),/Мина на пути/);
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
  assert.doesNotMatch(controls(s),/data-scout|опыта за танк/);
  s.run.mode='run';
  assert.match(controls(s),/1 очко опыта за танк/);
  assert.ok(s.action('start-wave').ok);
  assert.match(controls(s),/5\/15.*<time[^>]*>1:30<\/time>/s);
  for(let i=0;i<10;i++)s.step(.1);
  assert.match(controls(s),/5\/15.*<time[^>]*>1:29<\/time>/s);
});
test('facilitator guidance uses the same storage and route terms as the game',()=>{
  for(const scene of DIAGNOSTIC_SCENES)
    assert.doesNotMatch(scene.description,/резерв|золотой маршрут/i);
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
