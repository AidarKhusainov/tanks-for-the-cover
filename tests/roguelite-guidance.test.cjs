'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHeadlessSession} = require('./roguelite-fixtures.cjs');
const {createWeapon} = require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {renderOnboarding,createGuide} = require('../experiments/tank-roguelite/src/ui/onboarding.js');
const {renderObjectMenu} = require('../experiments/tank-roguelite/src/ui/workshop.js');
const {attackSummary} = require('../experiments/tank-roguelite/src/ui/choices.js');
const {preparationStep, preferredWeapon} = require('../experiments/tank-roguelite/src/ui/model.js');
const visible = html => html.replace(/<[^>]+>/g,' ');

function guideStorage(){
  const values=new Map();
  return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
}
test('an early defeat and reload keep unseen field lessons without replaying deployment',()=>{
  const storage=guideStorage(),s=createHeadlessSession(),guide=createGuide(storage);
  assert.equal(guide.show(s.view()).id,'move');
  s.action('start-wave');guide.show(s.view());
  s.run.world.base.hp=0;s.step(.1);
  assert.ok(s.action('retry').ok);assert.equal(guide.show(s.view()),null);
  const next=createHeadlessSession(),resumed=createGuide(storage);
  assert.equal(resumed.show(next.view()),null);
  for(const [g,session] of [[guide,s],[resumed,next]]){
    Object.assign(session.run,{phase:'prep',wave:2});
    session.run.world.wrecks=[{id:'body',type:'medium',x:7,y:8,hp:3}];
    assert.equal(g.show(session.view())?.id,'wreck');
  }
  resumed.dismiss('base');
  assert.equal(resumed.show(next.view())?.id,'wreck','another object does not complete this lesson');
  resumed.dismiss('body');
  const reloaded=createGuide(storage);
  assert.equal(reloaded.show(next.view()),null);
  next.run.wave=3;
  const trophy=createWeapon(next.run,'flame',{kind:'reserve'},{wave:2,runId:next.run.id,enemyId:'heavy'});
  const step=reloaded.show(next.view());
  assert.equal(step.target,'base');
  assert.match(step.title,/Огнемёт на складе/);
  reloaded.dismiss('base');
  assert.equal(createGuide(storage).show(next.view()),null);
});
test('the first medium wreck hint explains keeping cover and opening the menu',()=>{
  const s=createHeadlessSession();
  Object.assign(s.run,{phase:'prep',wave:2});
  s.run.world.wrecks=[{id:'body',type:'medium',x:7,y:8,hp:3}];
  const hint=createGuide().show(s.view());
  assert.equal(hint.target,'body');
  assert.match(hint.text,/служит укрытием/i);
  assert.match(hint.text,/нажмите.*меню/i);
});
test('restarting hints in the first battle preserves deployment lessons for the next run and reload',()=>{
  const storage=guideStorage(),s=createHeadlessSession(),guide=createGuide(storage);
  guide.skip();
  assert.ok(s.action('start-wave').ok);
  assert.equal(guide.show(s.view()),null);
  s.action('pause');guide.restart();s.action('resume');
  for(let i=0;i<3;i++)assert.equal(guide.show(s.view()),null);
  for(const id of ['move','aim','defend'])assert.equal(guide.seen(id),false,id);
  assert.equal(createGuide(storage).show(createHeadlessSession().view())?.id,'move');
  s.action('hangar');
  assert.ok(s.action('start-run').ok);
  assert.equal(guide.show(s.view())?.id,'move');
  assert.ok(s.action('start-wave').ok);
  guide.show(s.view());
  for(const id of ['move','aim','defend'])assert.equal(guide.seen(id),true,id);
});
test('restarting hints during the final battle keeps the boss lesson for the next preparation',()=>{
  const storage=guideStorage(),s=createHeadlessSession(),guide=createGuide(storage);
  Object.assign(s.run,{phase:'prep',wave:15});
  assert.equal(guide.show(s.view())?.id,'boss');
  assert.ok(s.action('start-wave').ok);
  guide.show(s.view());
  assert.ok(guide.seen('boss'));
  s.action('pause');guide.restart();s.action('resume');
  assert.equal(guide.show(s.view()),null);
  assert.equal(createGuide(storage).seen('boss'),false);
});
test('the book persists skip and restart, keeping progress on movement, upgrades and the boss',()=>{
  const storage=guideStorage(),s=createHeadlessSession(),g=createGuide(storage);
  g.skip();assert.equal(createGuide(storage).enabled,false);
  g.restart();assert.equal(createGuide(storage).show(s.view())?.id,'move');
  s.step(.08,{y:-1});assert.equal(g.show(s.view()).id,'aim');
  assert.equal(createGuide(storage).show(createHeadlessSession().view()),null);
  Object.assign(s.run,{phase:'prep',wave:4,upgradeChosen:false});
  g.show(s.view());assert.equal(g.seen('upgrade'),false);
  s.run.upgradeChosen=true;g.show(s.view());assert.equal(createGuide(storage).seen('upgrade'),true);
  s.run.wave=15;assert.match(g.show(s.view()).text,/двойной урон/);
  s.run.phase='battle';g.show(s.view());
  s.run.phase='prep';assert.equal(createGuide(storage).show(s.view()),null);
});
test('the book can replay a partial guide and explains fire discipline and the boss opening',()=>{
  const {helpPanel}=require('../experiments/tank-roguelite/src/ui/layout.js');
  const view=createHeadlessSession().view(),panel=helpPanel(view,true);
  assert.match(panel,/<h2 tabindex="-1"[^>]*>.*Как играть/);
  assert.match(panel,/<summary>.*Управление/);
  assert.ok(panel.indexOf('<summary>')<panel.indexOf('<button'));
  assert.match(panel,/data-action="enable-guide".*Показать подсказки заново/);
  assert.match(panel,/Тренировка на 3 волны/);
  assert.match(panel,/вернётесь к забегу/);
  assert.match(panel,/Назад к паузе/);
  assert.match(panel,/data-action="skip-guide"/);
  assert.match(panel,/<details>.*Сверхтяж/s);
  assert.doesNotMatch(visible(panel),/·|→/);
  assert.match(visible(panel),/светлый ромб на башне/i);
  assert.match(visible(panel),/пропускать носителей огнемёта и Теслы/i);
  assert.match(visible(panel),/до разгона.*меньше/i);
  assert.match(visible(panel),/орудий.*двойной урон/);
  assert.match(helpPanel(view,false),/data-action="enable-guide".*Включить подсказки/);
  view.run.phase='battle';
  assert.doesNotMatch(helpPanel(view,true),/data-action="training"/);
  view.run.mode='training';
  assert.doesNotMatch(helpPanel(view,true),/enable-guide|skip-guide/);
});
test('movement help shows keycaps without a second paragraph appearing on idle',()=>{
  const {guideCard}=require('../experiments/tank-roguelite/src/ui/onboarding.js');
  const lesson=createGuide().show(createHeadlessSession().view());
  const card=guideCard(lesson);
  assert.match(card,/<kbd>W<\/kbd>/);
  assert.doesNotMatch(card,/idle-tip|начать волну/i);
  assert.equal(card,guideCard({...lesson,idle:true}));
});
test('aiming shows a single gesture and keeps both explicit exits',()=>{
  const {guideCard}=require('../experiments/tank-roguelite/src/ui/onboarding.js');
  const s=createHeadlessSession(),guide=createGuide();
  assert.doesNotMatch(guideCard(guide.show(s.view())),/начать волну/i);
  s.step(.08,{y:-1});
  const aim=guideCard(guide.show(s.view()));
  assert.match(aim,/мышью.*ЛКМ.*пробел/);
  assert.doesNotMatch(aim,/Можно сразу|Esc/);
  for(const action of ['dismiss-guide','skip-guide'])assert.ok(aim.includes('data-action="'+action+'"'));
});
test('one machine gun hit clears the aiming lesson even if the target survives',()=>{
  const s=createHeadlessSession(),guide=createGuide();
  s.action('hangar');
  assert.ok(s.action('start-run',{weaponType:'mg'}).ok);
  s.step(.08,{y:-1});
  assert.equal(guide.show(s.view()).id,'aim');
  s.step(.22,{fire:true,aimX:15,aimY:13.3});
  const target=s.run.world.enemies.find(e=>e.kind==='target');
  assert.ok(target.alive&&target.hp<target.maxHp);
  const defend=guide.show(s.view());
  assert.equal(defend.id,'defend');
  assert.equal((defend.title+' '+defend.text).match(/штаб/gi)?.length,1);
  assert.match(defend.text,/Первая атака/);
  assert.match(renderOnboarding(s.view()),/Попадание/);
});
test('pause keeps the download and gives the journal a secondary action with its own icon',()=>{
  const {pausePanel}=require('../experiments/tank-roguelite/src/ui/layout.js');
  const {icon}=require('../experiments/tank-roguelite/src/ui/art.js');
  const html=pausePanel(createHeadlessSession().view());
  assert.match(html,/data-action="download"/);
  assert.match(html,/class="quiet[^"]*" data-action="export-journal"/);
  assert.doesNotMatch(icon('file'),/undefined/);
  assert.ok(html.includes(icon('file')));
  assert.ok(html.includes(icon('book')));
});
test('a tall field menu keeps a separate band for previews above or below the selected object',()=>{
  const {anchorAt}=require('../experiments/tank-roguelite/src/ui/map.js');
  for(const [width,height,space] of [[787,562,96],[510,365,120]]){
    const menu={offsetParent:{clientWidth:width,clientHeight:height},offsetWidth:295,
      offsetHeight:height-space-2,style:{setProperty(){}},dataset:{}};
    for(const y of [height/2-1,height/2+1]){
      const top=y>height/2?space:0,bottom=space-top;
      anchorAt(menu,width/2,y,30,{top,bottom});
      const start=parseFloat(menu.style.top);
      assert.ok(start>=top&&start+menu.offsetHeight<=height-bottom);
    }
  }
});
test('practice reports a hit, clears the target and preserves the option to start', () => {
  const s = createHeadlessSession();
  s.step(.22,{fire:true,aimX:15,aimY:13.3});
  assert.equal(s.run.world.enemies.length,0);
  assert.match(renderOnboarding(s.view()),/Попадание/);
  assert.equal(s.action('start-wave').ok,true);
});
test('a practice shot cannot spill over into the first attack', () => {
  const s = createHeadlessSession();
  s.step(.02,{fire:true,aimX:15,aimY:13.3});
  assert.equal(s.run.world.projectiles.length,1);
  s.action('start-wave');
  assert.equal(s.run.world.projectiles.length,0);
  assert.equal(s.run.world.player.cooldown,0);
});
test('closing the hangar returns to the previous pause state, including after a lesson', () => {
  const s = createHeadlessSession();
  s.action('hangar');s.action('training');s.action('training-exit');
  assert.equal(s.run.paused,false);
  s.action('pause');s.action('hangar');s.action('close-hangar');
  assert.equal(s.run.paused,true);
});
test('camping in the exact entrance cannot indefinitely stop a normal wave or boss', () => {
  for(const [wave,lane] of [[1,'west'],[15,'east']]){
    const s = createHeadlessSession(), r=s.run;
    r.wave=wave;
    Object.assign(r.world.player,s.simulation.geometry.spawn(lane));
    assert.ok(s.action('start-wave').ok);
    for(let i=0;i<40;i++)s.step(.25);
    const spawn=s.drainEvents().find(e=>e.type==='enemy-spawned'&&e.lane===lane&&(wave===1||e.enemyType==='boss'));
    assert.ok(spawn);
    assert.ok(s.simulation.geometry.inGate(spawn.x,spawn.y));
    assert.ok(Math.hypot(spawn.x-r.world.player.x,spawn.y-r.world.player.y)>=.45+(wave===15?.85:.45));
  }
});
test('workshop never offers to shred the only tank weapon, swap with itself or repair zero', () => {
  const s=createHeadlessSession();s.run.phase='prep';s.run.wave=2;
  const html=renderObjectMenu(s.view(),'player')+renderObjectMenu(s.view(),'base');
  assert.doesNotMatch(html,/scrap-weapon|&quot;swap&quot;|&quot;repair&quot;|Здесь/);
  assert.doesNotMatch(visible(html),/starter|weapon:/);
  assert.match(visible(html),/огнемёт/i);
});
test('first trophy is selected over an older reserve, showing free installation and useful repair', () => {
  const s=createHeadlessSession(), r=s.run;
  r.phase='prep';r.wave=5;r.freeConnections=1;r.world.base.hp=90;r.repairAvailable=35;r.scrap=3;
  createWeapon(r,'flame',{kind:'reserve'},{runId:r.id,wave:2,enemyId:'fire'});
  const recent=createWeapon(r,'tesla',{kind:'reserve'},{runId:r.id,wave:4,enemyId:'electric'});
  assert.equal(preferredWeapon(r),recent.id);
  const html=renderObjectMenu(s.view(),'base',recent.id);
  assert.match(visible(html),/Орудие штаба/i);
  assert.match(visible(html),/бесплатно/i);
  assert.match(html,/&quot;amount&quot;:15/);
  assert.doesNotMatch(html,/&quot;amount&quot;:35/);
});
test('next required step matches the start rules and only leads to workshop after choices', () => {
  const s=createHeadlessSession(),r=s.run;r.phase='prep';r.wave=4;r.upgradeChosen=false;
  assert.equal(s.action('scout',{id:'tesla'}).ok,false);
  assert.equal(preparationStep(s.view()),'upgrade');
  r.upgradeChosen=true;
  assert.equal(preparationStep(s.view()),'ready');
  for(let i=0;i<3;i++)createWeapon(r,'flame',{kind:'reserve'});
  assert.equal(preparationStep(s.view()),'overflow');
});
test('second wave names the actual entrance separately from the later warning', () => {
  const s=createHeadlessSession();s.run.wave=2;
  const html=visible(attackSummary(s.view().attack));
  assert.match(html,/восток.*Третья волна/i);
});
test('a structure just outside the gate leaves a path for the wider boss', () => {
  const s=createHeadlessSession(),r=s.run;r.wave=15;
  r.world.emplacements.push({id:'gate-wall',kind:'barricade',side:'player',hp:100,r:.45,x:27.4,y:10.5});
  assert.ok(s.action('start-wave').ok);
  for(let i=0;i<40;i++)s.step(.25);
  assert.ok(s.drainEvents().some(e=>e.type==='enemy-spawned'&&e.enemyType==='boss'));
});
test('flame uses a cone and center distance, not cannon edge targeting', () => {
  const s=createHeadlessSession(), r=s.run, p=r.world.player;
  r.weapons[p.weaponId].type='flame';
  r.world.enemies[0].y=p.y-4;
  assert.ok(s.view().aim.cone.length>=3);
  assert.notEqual(s.view().aim.kind,'target');
  s.step(.05,{fire:true});assert.equal(r.world.enemies[0].hp,24);
  r.world.enemies[0].y=p.y-3.2;
  assert.equal(s.view().aim.kind,'target');
});
test('a later choice reports the selected upgrade, not a pre-existing one', () => {
  const s=createHeadlessSession(),r=s.run;r.phase='prep';r.wave=6;r.upgradeChosen=false;
  r.upgradeOffers=[{id:'opening-shot',weaponId:r.world.player.weaponId},{id:'turret'}];
  r.weapons[r.world.player.weaponId].upgrades.push('opening-shot');
  createWeapon(r,'flame',{kind:'reserve'});
  s.action('upgrade',{id:'turret'});
  assert.equal(s.view().chosenUpgrade?.id,'turret');
  assert.equal(s.view().chosenUpgrade.weaponId,null);
});
test('starting wave four leaves a player on the northern approach free to move', () => {
  for(const arenaId of ['fork','courtyard']){
    const s=createHeadlessSession({arenaId}),r=s.run;
    r.phase='prep';r.wave=4;r.world.enemies=[];
    const p=r.world.player;
    Object.assign(p,{x:r.world.base.x,y:r.world.base.y-4.2});
    assert.ok(s.action('start-wave').ok);
    assert.ok(s.simulation.geometry.positionFree(r,p,p.x,p.y));
    assert.deepEqual(r.world.wrecks,[]);
    assert.equal(s.view().paths.find(path=>path.lane==='north').decision,'advance');
    s.step(.22,{x:1});
    assert.ok(p.x>r.world.base.x);
  }
});
test('each object shows its own actions, with no tabbed workshop',()=>{
  const s=createHeadlessSession(), r=s.run;r.phase='prep';r.wave=3;r.scrap=10;
  r.world.base.hp=100;r.repairAvailable=20;r.freeConnections=1;
  r.world.wrecks=[{id:'m',type:'medium',r:.45,x:7,y:12,hp:40,expiresAfterWave:3}];
  const gun=createWeapon(r,'flame',{kind:'reserve'});
  const equipment=renderObjectMenu(s.view(),'reserve',gun.id);
  assert.match(equipment,/на танк/i);
  assert.doesNotMatch(equipment,/data-tab|&quot;repair&quot;|&quot;mine&quot;/);
  const body=renderObjectMenu(s.view(),'m',gun.id);
  assert.match(body,/&quot;mine&quot;/);
  assert.doesNotMatch(body,/&quot;swap&quot;|&quot;repair&quot;/);
  assert.match(renderObjectMenu(s.view(),'base',gun.id),/&quot;repair&quot;/);
  assert.match(renderObjectMenu(s.view(),'player',gun.id),/&quot;swap&quot;/);
});
test('a turret swap names its destination and removal explains the cost',()=>{
  const s=createHeadlessSession(), r=s.run;r.phase='prep';r.wave=5;
  const gun=createWeapon(r,'flame',{kind:'point',id:'p1'});
  r.world.emplacements.push({id:'p1',kind:'point',weaponId:gun.id});
  const html=renderObjectMenu(s.view(),'p1',r.world.player.weaponId);
  assert.match(visible(html),/Турель 1/);
  assert.match(html,/&quot;target&quot;:{&quot;kind&quot;:&quot;point&quot;,&quot;id&quot;:&quot;p1&quot;}/);
  const {previewText}=require('../experiments/tank-roguelite/src/ui/workshop.js');
  const message=previewText({ok:true,state:r,refund:0},{type:'dismantle',pointId:'p1'},r);
  assert.match(message,/Без возврата лома/);
  assert.match(message,/вернётся на склад/);
});
test('coincident future paths never overpaint the planned attack',()=>{
  const {pathLayers}=require('../experiments/tank-roguelite/src/ui/model.js');
  const paths=[{lane:'west',points:[{x:1,y:2},{x:3,y:2}]}];
  const view={run:{phase:'battle',wave:2},paths,futurePaths:paths,futureAttack:{wave:3}};
  assert.deepEqual(pathLayers(view),[]);
  const layers=pathLayers({...view,run:{phase:'prep',wave:2}});
  assert.equal(layers.length,1);
  assert.equal(layers[0].paths,paths);
  assert.ok(layers[0].dash.every(n=>n>0));
});
test('the control strip only offers actions available on the current screen',()=>{
  const {controlHints}=require('../experiments/tank-roguelite/src/ui/layout.js');
  const view={run:{phase:'battle',paused:false}};
  assert.match(controlHints(view),/Пробел/);
  view.run.phase='prep';
  assert.match(controlHints(view),/движение/i);
  assert.doesNotMatch(controlHints(view),/Пробел|прицел/);
  view.run.paused=true;
  assert.match(controlHints(view),/Продолжить/);
  assert.match(controlHints(view,true),/Назад/);
  view.run.paused=false;view.run.phase='result';
  assert.doesNotMatch(controlHints(view),/Огонь|Движение|Пауза/);
});
