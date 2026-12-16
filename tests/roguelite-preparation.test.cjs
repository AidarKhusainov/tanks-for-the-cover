'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {core,createHeadlessSession,diagnosticSession}=require('./roguelite-fixtures.cjs');
const {createDiagnosticScene}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {renderObjectMenu,previewText}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {dockContent,receiptLine}=require('../experiments/tank-roguelite/src/ui/layout.js');
const {preparationStep,preparationNavigation}=require('../experiments/tank-roguelite/src/ui/model.js');
const scene=kind=>createHeadlessSession(createDiagnosticScene('fork-'+kind,{core}));
const plain=html=>html.replace(/<[^>]+>/g,'').replace(/\s+/g,' ');
const dock=s=>dockContent(s.view(),preparationStep(s.view()),'',false);
const apply=(s,command)=>assert.equal(s.action('workshop',{command}).ok,true);

test('Esc closes repeated scouting without overriding actual readiness or spending a second bonus',()=>{
  const s=scene('second-scout'),nav=preparationNavigation();
  assert.equal(nav.panel(s.view()),'scout');
  assert.match(plain(dock(s)),/основная атака/i);
  assert.match(plain(renderObjectMenu(s.view(),'gate:west')),/отряд/i);
  assert.ok(s.action('scout',{id:'raid'}).ok);
  assert.equal(nav.panel(s.view()),'upgrade');
  nav.inspect();
  assert.match(plain(dock(s)),/бесплатн.*бонус/i);
  assert.ok(s.action('upgrade',{id:'retarget'}).ok);
  nav.scout();
  assert.equal(nav.panel(s.view()),'scout');
  nav.inspect();
  assert.equal(nav.panel(s.view()),'');
  assert.equal(preparationStep(s.view()),'ready');
  assert.match(dock(s),/data-action="start-wave"/);
  assert.equal(s.run.choices[6],'raid');
  assert.ok(s.action('start-wave').ok);
  assert.ok(s.run.world.queue.some(e=>e.groupId==='scout-raid'));
});

test('blocked start gives a remedy, warns before overflow and clears on undo',()=>{
  const s=scene('difficult-preparation'),r=s.run;
  s.action('scout',{id:'carrier'});
  const id=r.world.emplacements[0].id;
  assert.match(plain(renderObjectMenu(s.view(),id)),/3\/2.*старт/i);
  assert.match(plain(renderObjectMenu(s.view(),id)),/для новой турели нужен тяжёлый корпус/i);
  apply(s,{type:'dismantle',pointId:id});
  assert.equal(s.action('start-wave').reason,'reserve-overflow');
  assert.doesNotMatch(dock(s),/data-action="start-wave"/);
  assert.match(dock(s),/data-action="open-storage"/);
  assert.match(plain(dock(s)),/Склад 3\/2/);
  assert.match(plain(dock(s)),/пуст.*разбер.*обмен/i);
  assert.ok(s.action('undo').ok);
  assert.equal(preparationStep(s.view()),'ready');
  r.world.player.weaponId=null;
  assert.equal(s.action('start-wave').reason,'tank-weapon-required');
  assert.doesNotMatch(dock(s),/data-action="start-wave"/);
  assert.match(dock(s),/data-action="equip-tank"/);
  assert.match(plain(dock(s)),/орудие на танк/i);
});

test('same-name swap shows both individual moves without hover and carries its upgrade',()=>{
  const s=diagnosticSession({weaponType:'flame'}),r=s.run;
  Object.assign(r,{phase:'prep',wave:4,freeConnections:1});
  const first=r.world.player.weaponId;
  const trophy=createWeapon(r,'flame',{kind:'reserve'},{wave:2,runId:r.id,enemyId:'carrier'});
  apply(s,{type:'swap',target:{kind:'base'},weaponId:trophy.id});
  r.weapons[trophy.id].upgrades.push('range');
  const cmd={type:'swap',weaponId:first,target:{kind:'base'}};
  for(const copy of [plain(renderObjectMenu(s.view(),'base',first)),previewText(s.preview(cmd),cmd,r)]){
    assert.match(copy,/Стартовый огнемёт.*→ штаб/i);
    assert.match(copy,/Трофейный огнемёт.*дальн.*→ танк/i);
  }
  apply(s,cmd);
  assert.equal(r.world.player.weaponId,trophy.id);
  assert.deepEqual(r.weapons[trophy.id].upgrades,['range']);
  assert.ok(s.action('undo').ok);
  assert.equal(r.world.base.weaponId,trophy.id);
  assert.deepEqual(r.weapons[trophy.id].upgrades,['range']);
});

test('undo after repair then bonus names repair and leaves the bonus on its recipient',()=>{
  const s=scene('finale'),r=s.run,id=r.world.player.weaponId;
  assert.match(plain(dock(s)),/17 HP.*ремонт \+20.*−4/i);
  apply(s,{type:'repair',amount:20});
  assert.ok(s.action('upgrade',{id:'range',weaponId:id}).ok);
  assert.match(dock(s),/aria-label="Отменить ремонт штаба" aria-describedby="undo-effect"/);
  assert.match(plain(dock(s)),/отменить.*ремонт.*бонус.*ост/i);
  assert.match(plain(dock(s)),/останется 4 HP/i);
  assert.ok(s.action('undo').ok);
  assert.equal(r.world.base.hp,74);
  assert.equal(r.scrap,4);
  assert.equal(r.repairAvailable,20);
  assert.deepEqual(r.weapons[id].upgrades,['range']);
  assert.equal(preparationStep(s.view()),'ready');
  r.repairAvailable=0;
  r.world.base.hp=90;
  assert.match(plain(dock(s)),/штаб падёт.*1 HP/i);
  r.world.base.hp=91;
  assert.match(plain(dock(s)),/останется 1 HP/i);
});

test('settlement freezes actual gains, returned gun, losses and tank healing separately from paid repair',()=>{
  const s=createHeadlessSession(),r=s.run;
  const old=createWeapon(r,'tesla',{kind:'point',id:'lost'},{wave:2,runId:r.id,enemyId:'old'});
  r.wave=3;
  r.world.emplacements.push({id:'lost',kind:'point',weaponId:old.id,hp:3,x:7,y:6,r:.45});
  s.action('start-wave');
  const fresh=createWeapon(r,'flame',{kind:'reserve'},{wave:3,runId:r.id,enemyId:'new'});
  r.pendingWeapons.push(old.id,fresh.id);
  r.world.emplacements=[];r.world.queue=[];r.scrap+=3;
  r.waveDamage=30;r.world.base.hp-=30;r.world.player.hp-=13;
  s.step(.05,{});
  assert.match(dock(s),/data-action="receipt"/);
  const report=plain(receiptLine(s.view().receipt));
  assert.match(report,/Волна 3 отбита/);
  assert.match(report,/\+5/);
  assert.match(report,/штаб.*−30 HP.*ремонт.*20 HP/i);
  assert.match(report,/танк.*\+13 HP/i);
  assert.match(report,/трофей.*огнемёт/i);
  assert.match(report,/вернул.*тесла/i);
  assert.equal(r.world.base.hp,140);
  apply(s,{type:'repair',amount:10});
  assert.match(plain(receiptLine(s.view().receipt)),/штаб.*−30 HP/i);
  assert.match(plain(receiptLine(s.view().receipt)),/\+5/);
});

test('training stops on its own episode boundary, never on a fourth-wave scouting choice',()=>{
  const s=createHeadlessSession();
  s.action('training');
  Object.assign(s.run,{phase:'prep',wave:4,trainingComplete:true});
  assert.equal(preparationStep(s.view()),'training-exit');
  assert.doesNotMatch(dock(s),/data-action="start-wave"|data-scout/);
  assert.match(dock(s),/data-action="training-exit"/);
});

test('wave four previews the same northern wreck and lanes as launch without offering it as a build site',()=>{
  const s=createHeadlessSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:4,seed:1,upgradeChosen:true});
  assert.equal(s.view().attack.groups.length,1);
  assert.ok(s.action('scout',{id:'tesla'}).ok);
  const view=s.view(),forecast=view.paths;
  assert.equal(view.attack.groups.length,2);
  assert.deepEqual(r.world.wrecks,[]);
  assert.ok(s.action('start-wave').ok);
  assert.equal(r.world.wrecks.length,1);
  assert.deepEqual(forecast,s.view().paths);
});

test('preview refuses a blocked exit for the same reason as the eventual command',()=>{
  const s=scene('finale');
  s.simulation.geometry.canBuild=()=>false;
  const command={type:'build',kind:'mine',wreckId:'spare'};
  const html=renderObjectMenu(s.view(),'spare');
  assert.match(plain(html),/перекроет последний выезд/i);
  assert.equal(s.preview(command).reason,'last-exit-blocked');
  assert.equal(s.action('workshop',{command}).reason,'last-exit-blocked');
  assert.equal(s.run.scrap,4);
});

test('final advice opens exactly the affordable operation which can save the HQ',()=>{
  const s=scene('finale'),r=s.run;
  const links=()=>[...dock(s).matchAll(/data-defense="([^"]+)"/g)].map(m=>JSON.parse(m[1].replaceAll('&quot;','"')));
  const repair={type:'repair',amount:20},armor={type:'fortify',pointId:'base'};
  assert.deepEqual(links(),[repair]);
  r.scrap=10;r.repairAvailable=10;
  assert.ok(renderObjectMenu(s.view(),'base').includes('&quot;repair&quot;'));
  assert.deepEqual(links(),[armor]);
  r.repairAvailable=20;
  assert.deepEqual(links(),[repair,armor]);
  for(const action of links()){
    assert.ok(renderObjectMenu(s.view(),'base').includes(JSON.stringify(action).replaceAll('"','&quot;')));
    assert.ok(s.preview(action).state.world.base.hp>90);
  }
  r.scrap=0;
  assert.deepEqual(links(),[]);
});

test('settled amounts are historical even after spending the free connection and the entire repair allowance',()=>{
  const s=createHeadlessSession(),r=s.run;
  s.action('start-wave');
  r.world.queue=[];r.waveDamage=15;r.world.base.hp-=15;r.freeConnections++;
  const gun=createWeapon(r,'flame',{kind:'reserve'},{wave:1,runId:r.id,enemyId:'new'});
  r.pendingWeapons.push(gun.id);
  s.step(.05,{});
  apply(s,{type:'swap',weaponId:gun.id,target:{kind:'base'}});
  apply(s,{type:'repair',amount:10});
  assert.equal(r.freeConnections,0);
  assert.equal(r.repairAvailable,0);
  assert.match(dock(s),/data-action="receipt"/);
  const html=plain(receiptLine(s.view().receipt));
  assert.match(html,/получено.*бесплатное подключение/i);
  assert.match(html,/добавлено.*платн.*ремонт.*10 HP/i);
  assert.doesNotMatch(html,/можно оплатить ремонт/i);
});

