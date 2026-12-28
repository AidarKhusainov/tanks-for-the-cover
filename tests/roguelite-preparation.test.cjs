'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {core,createHeadlessSession,diagnosticSession,enemyFixture}=require('./roguelite-fixtures.cjs');
const {createDiagnosticScene}=require('../experiments/tank-roguelite/src/application/diagnostic-scene.js');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {renderObjectMenu,previewText}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {dockContent,receiptLine}=require('../experiments/tank-roguelite/src/ui/layout.js');
const {preparationStep,preparationNavigation}=require('../experiments/tank-roguelite/src/ui/model.js');
const scene=kind=>createHeadlessSession(createDiagnosticScene('fork-'+kind,{core}));
const plain=html=>html.replace(/<[^>]+>/g,'').replace(/\s+/g,' ');
const dock=s=>dockContent(s.view(),preparationStep(s.view()),'',false);
const apply=(s,command)=>assert.equal(s.action('workshop',{command}).ok,true);

test('barricade slowdown is reported per wave and the next wave resets the counters',()=>{
  const s=createHeadlessSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:2,scrap:1});
  r.world.wrecks=[{id:'hull',kind:'wreck',type:'medium',x:12,y:11,r:.45,hp:45}];
  apply(s,{type:'build',kind:'barricade',wreckId:'hull'});
  const [point]=r.world.emplacements;
  assert.ok(s.action('start-wave').ok);
  r.world.barricadeSlow={enemyIds:['one','two'],seconds:4.25};
  r.world.queue=[];
  s.step(.05,{});
  assert.equal(r.wave,3);
  assert.ok(r.world.emplacements.includes(point));
  assert.match(plain(receiptLine(s.view().receipt)),/Ежи замедлили 2 танка\. Всего 4,3 с/);
  assert.ok(s.action('start-wave').ok);
  assert.deepEqual(r.world.barricadeSlow,{enemyIds:[],seconds:0});
  r.world.base.hp=0;
  s.step(.05,{});
  assert.deepEqual(s.view().result.barricadeSlow,{enemies:0,seconds:0});
});

test('inspecting the map leaves a single upgrade requirement and no squad selection',()=>{
  const s=scene('second-scout'),nav=preparationNavigation();
  assert.equal(s.run.wave,9);
  assert.equal(nav.panel(s.view()),'');
  const carrier=s.view().attack.queue.find(e=>e.carrier);
  assert.equal(carrier.lane,'east');
  assert.equal(s.action('scout',{id:'raid'}).ok,false);
  Object.assign(s.run,{wave:8,upgradeChosen:false,upgradeOffers:[{id:'turret'}]});
  assert.equal(nav.panel(s.view()),'upgrade');
  nav.inspect();
  assert.equal(nav.panel(s.view()),'');
  assert.equal(s.action('start-wave').ok,false);
  assert.ok(s.action('upgrade',{id:'turret'}).ok);
  assert.equal(s.action('upgrade',{id:'turret'}).ok,false);
  nav.reset();
  assert.equal(nav.panel(s.view()),'');
  assert.equal(preparationStep(s.view()),'ready');
  assert.match(dock(s),/data-action="start-wave"/);
  assert.ok(s.action('start-wave').ok);
  assert.equal(s.run.world.duration,90);
});

test('blocked start gives a remedy, warns before overflow and clears on undo',()=>{
  const s=scene('difficult-preparation'),r=s.run;
  const id=r.world.emplacements[0].id;
  assert.match(plain(renderObjectMenu(s.view(),id)),/3\/2.*старт/i);
  assert.doesNotMatch(plain(renderObjectMenu(s.view(),id)),/для новой турели нужен тяжёлый корпус/i);
  apply(s,{type:'dismantle',pointId:id});
  assert.equal(s.action('start-wave').reason,'reserve-overflow');
  assert.doesNotMatch(dock(s),/data-action="start-wave"/);
  assert.match(dock(s),/data-action="open-storage"/);
  assert.match(plain(dock(s)),/Освободить место · 3\/2/);
  assert.doesNotMatch(plain(dock(s)),/пуст.*разбер.*обмен/i);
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
    assert.match(copy,/Стартовое → Штаб/i);
    assert.match(copy,/Трофей волны 2 · Улучшенный насос → Танк/i);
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
  Object.assign(r,{wave:12,upgradeChosen:false,upgradeOffers:[{id:'range'},{id:'opening-shot'}]});
  r.weapons[id].upgrades=[];
  apply(s,{type:'repair',amount:20});
  assert.ok(s.action('upgrade',{id:'range',weaponId:id}).ok);
  assert.match(dock(s),/aria-label="Отменить ремонт штаба" aria-describedby="undo-effect"/);
  assert.match(plain(dock(s)),/отменить.*ремонт.*бонус.*ост/i);
  assert.equal(r.world.base.hp,94);
  assert.ok(s.action('undo').ok);
  assert.equal(r.world.base.hp,74);
  assert.equal(r.scrap,4);
  assert.equal(r.repairAvailable,20);
  assert.deepEqual(r.weapons[id].upgrades,['range']);
  assert.equal(preparationStep(s.view()),'ready');
  r.wave=15;
  assert.match(plain(dock(s)),/ремонт \+20/i);
  r.repairAvailable=0;
  r.world.base.hp=90;
  assert.match(plain(dock(s)),/не выдержит.*1 HP/i);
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
  const bar=dock(s);
  assert.match(plain(bar),/Итоги 3-й/);
  assert.match(plain(bar),/Начать волну\s*4\/15/);
  assert.match(report,/За волну\+2.*За лёгкие танки\+3/);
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

test('wave four keeps a clear northern route from preview to launch on both maps',()=>{
  for(const arenaId of ['fork','courtyard'])for(const seed of [1,2]){
    const s=createHeadlessSession({arenaId}),r=s.run;
    Object.assign(r,{phase:'prep',wave:4,seed,upgradeChosen:true});
    r.world.enemies=[];
    assert.equal(s.view().paths[0].decision,'advance');
    const {paths,attack}=s.view();
    assert.equal(attack.groups.length,2);
    assert.deepEqual(r.world.wrecks,[]);
    assert.ok(s.action('start-wave').ok);
    assert.deepEqual(r.world.wrecks,[]);
    assert.deepEqual(r.world.queue,attack.queue);
    assert.deepEqual(s.view().paths,paths);
  }
});

test('the fourth wave only breaches a surviving hull or a barricade built on it',()=>{
  for(const barricade of [false,true]){
    const s=createHeadlessSession(),r=s.run;
    r.wave=3;
    assert.ok(s.action('start-wave').ok);
    const {base,player}=r.world;
    const target=enemyFixture({id:'last-medium',type:'medium',carrier:false,weaponType:'cannon',x:base.x,y:base.y-6});
    r.world.queue=[];
    r.world.enemies=[target];
    Object.assign(player,{x:target.x+3,y:target.y,angle:Math.PI});
    s.step(.2,{fire:true,aimX:target.x,aimY:target.y});
    const wreck=s.drainEvents().find(e=>e.type==='enemy-killed').wreck;
    assert.equal(r.wave,4);
    Object.assign(player,s.view().arena.playerStart);
    assert.equal(r.upgradeChosen,true);assert.equal(r.xp,5);
    const north=view=>view.paths.find(p=>p.lane==='north');
    assert.equal(north(s.view()).targetId,wreck.id);
    const scrap={type:'scrap-wreck',wreckId:wreck.id};
    assert.equal(north(s.preview(scrap)).decision,'advance');
    apply(s,scrap);
    assert.equal(north(s.view()).decision,'advance');
    assert.ok(s.action('undo').ok);
    if(barricade)apply(s,{type:'build',kind:'barricade',wreckId:wreck.id});
    const obstacle=barricade?r.world.emplacements[0]:wreck;
    // Three blows against a new barricade are slower than a clear side lane.
    assert.equal(north(s.view()).targetId,barricade?null:obstacle.id);
    assert.ok(s.action('start-wave').ok);
    assert.deepEqual(r.world.wrecks,barricade?[]:[wreck]);
    for(let i=0;i<100;i++)s.step(.1);
    const events=s.drainEvents();
    if(barricade){
      assert.ok(!events.some(e=>e.type==='breach-warning'&&e.targetId===obstacle.id));
      assert.ok(r.world.enemies.some(e=>e.type==='heavy'&&Math.abs(e.x-base.x)>.45));
      continue;
    }
    assert.ok(events.some(e=>e.type==='breach-warning'&&e.targetId===obstacle.id));
    assert.ok(events.some(e=>e.type==='weapon-hit'&&e.weaponType==='breach'&&e.targetId===obstacle.id));
  }
});

test('an open road stays clear in wave four workshop and upgrade fire sectors',()=>{
  const s=createHeadlessSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:4,freeConnections:1,upgradeChosen:false,upgradeOffers:[{id:'range'}]});
  r.world.enemies=[];
  const gun=createWeapon(r,'cannon',{kind:'reserve'});
  const mount={type:'swap',weaponId:gun.id,target:{kind:'base'}};
  const reachesNorth=sector=>assert.ok(Math.abs(sector.points[sector.points.length*3/4].y-(sector.y-sector.range))<1e-6);
  reachesNorth(s.preview(mount).sectors.find(o=>o.id==='base'));
  apply(s,mount);
  reachesNorth(s.view().sectors.find(o=>o.id==='base'));
  const {contours}=s.preview({type:'upgrade',id:'range',weaponId:gun.id});
  assert.equal(contours.length,2);
  contours.forEach(reachesNorth);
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
  assert.match(html,/первое.*бесплатн/i);
  assert.match(html,/запас ремонта.*10 HP/i);
  assert.doesNotMatch(html,/HP за лом|За волну\+2/i);
  assert.doesNotMatch(html,/можно оплатить ремонт/i);
});

test('a direct ram forecast separates installed shields from survival after a paid repair',()=>{
  const s=scene('finale'),r=s.run;
  const risk=()=>plain(dock(s).match(/<div class="risk .*?(?=<div class="wave-key")/s)[0]);
  assert.match(risk(),/Ремонт \+20 HP.*После тарана 4 HP.*К ремонту/);
  const link=dock(s).match(/<button [^>]*data-action="defend"[^>]*>.*?<\/button>/s)[0];
  assert.match(link,/К ремонту/);
  assert.doesNotMatch(link,/class="amount/);
  assert.match(risk(),/с разгона.*больше 55 HP/i);
  assert.doesNotMatch(risk(),/Останется 0 лома|Щит установлен/i);
  assert.equal(r.scrap,4);
  assert.equal(r.world.base.hp,74);
  r.upgrades.push('base-shield');
  r.world.base.upgrades=['base-shield'];
  assert.match(risk(),/Щит установлен.*первый удар.*не хватит 17 HP/i);
  assert.doesNotMatch(risk(),/Без щита · Таран|штаб падёт/i);
});
