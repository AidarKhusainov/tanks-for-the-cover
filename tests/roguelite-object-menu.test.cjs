'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {renderObjectMenu,previewText}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const commands=html=>[...html.matchAll(/data-command="([^"]+)"/g)].map(m=>JSON.parse(m[1].replaceAll('&quot;','"')));
const text=html=>html.replace(/<[^>]+>/g,' ');

function setup(){
  const s=createHeadlessSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:3,scrap:9,freeConnections:1});
  const body=(id,type,x)=>({id,type,x,y:10,r:.45,hp:40,expiresAfterWave:4});
  r.world.wrecks=[body('box','medium',5),body('hull','heavy',9)];
  const weapon=(type,wave)=>createWeapon(r,type,{kind:'reserve'},{runId:r.id,wave,enemyId:'agent'+wave});
  return {s,r,weapon,menu:(id,gun)=>renderObjectMenu(s.view(),id,gun?.id)};
}

test('gate shows the actual lane, selected scouting branch, carrier and boss',()=>{
  const {menu,r}=setup();
  Object.assign(r,{wave:4,choices:{4:'tesla'}});
  assert.match(text(menu('gate:west')),/Тесла/);
  assert.doesNotMatch(text(menu('gate:north')),/Тесла/);
  assert.match(text(menu('gate:east')),/нет|не будет/);
  r.wave=8;
  assert.match(text(menu('gate:north')),/сверхтяж/i);
  r.phase='battle';
  assert.equal(menu('gate:north'),'');
  assert.equal(menu('hull'),'');
});

test('each converted medium wreck has a distinct menu with a working removal action',()=>{
  for(const kind of ['mine','barricade']){
    const {s,r,menu}=setup();
    const action=commands(menu('box')).find(c=>c.kind===kind);
    assert.ok(s.action('workshop',{command:action}).ok);
    assert.equal(menu('box'),'');
    const object=[...r.world.emplacements,...r.world.mines][0];
    const html=menu(object.id);
    assert.match(text(html),kind==='mine'?/3.*70|70.*3/:/190/);
    assert.match(text(html),/1,2 с/);
    const remove={type:'dismantle',pointId:object.id};
    assert.deepEqual(commands(html),kind==='mine'?[remove]:[{type:'fortify',pointId:object.id},remove]);
    assert.ok(s.action('workshop',{command:remove}).ok);
    assert.equal(menu(object.id),'');
  }
});

test('a turret requires a spare and a free site, and obeys the actual selected weapon',()=>{
  const {r,s,weapon,menu}=setup();
  assert.deepEqual(commands(menu('hull')).map(c=>c.type),['scrap-wreck']);
  const old=weapon('flame',2),next=weapon('flame',6);
  const html=menu('hull',next);
  assert.match(html,/data-role="weapon-select"/);
  assert.match(text(html),/волны 2/);assert.match(text(html),/волны 6/);
  assert.doesNotMatch(text(html),/agent|weapon:|hull/);
  const build=commands(html).find(c=>c.type==='build');
  assert.deepEqual(build,{type:'build',kind:'point',wreckId:'hull',weaponId:next.id});
  const preview=s.preview(build);
  assert.match(previewText(preview,build,r),/бесплатн/i);
  assert.equal(r.freeConnections,1);
  assert.ok(s.action('workshop',{command:build}).ok);
  assert.equal(r.world.emplacements[0].weaponId,next.id);
  assert.match(text(menu('base',old)),/4 .*лом/);
  assert.ok(s.action('undo').ok);
  r.world.emplacements=[{id:'one',kind:'point',hp:12},{id:'two',kind:'point',hp:29}];
  assert.deepEqual(commands(menu('hull',old)).map(c=>c.type),['scrap-wreck']);
  assert.match(text(menu('hull',old)),/две турели/);
});

test('mounted weapons can trade but cannot move directly to an empty socket',()=>{
  const {r,s,menu}=setup();
  const point=createWeapon(r,'tesla',{kind:'point',id:'p'});
  r.world.emplacements=[{id:'p',kind:'point',weaponId:point.id,hp:90,maxHp:100,x:4,y:9,r:.45}];
  assert.deepEqual(commands(menu('base',point)),[{type:'fortify',pointId:'base'}]);
  const swap=commands(menu('player',point)).find(c=>c.type==='swap');
  assert.equal(swap.weaponId,point.id);
  assert.ok(s.action('workshop',{command:swap}).ok);
  assert.equal(r.world.player.weaponId,point.id);
  assert.match(text(menu('player')),/Тесла/);
});

test('the map exposes targeting rules and one-time armor for the selected weapon site',()=>{
  const {r,s,weapon,menu}=setup();
  const gun=weapon('flame',2);
  const build=commands(menu('hull',gun)).find(c=>c.type==='build');
  assert.ok(s.action('workshop',{command:build}).ok);
  const id=r.world.emplacements[0].id,html=menu(id);
  assert.match(text(html),/Пропускать носителей/);
  assert.match(text(html),/90 HP.*6 ед/);
  assert.match(text(menu('base')),/45 HP.*10 ед/);
  assert.ok(!commands(menu('player')).some(c=>['fortify','skip-carriers'].includes(c.type)));
  const mode=commands(html).find(c=>c.type==='skip-carriers');
  assert.deepEqual(mode,{type:'skip-carriers',pointId:id,enabled:true});
  assert.match(previewText(s.preview(mode),mode,r),/носител/);
  assert.ok(!r.world.emplacements[0].skipCarriers);
  assert.ok(s.action('workshop',{command:mode}).ok);
  assert.equal(commands(menu(id)).find(c=>c.type==='skip-carriers').enabled,false);
  assert.match(text(menu(id)),/Стрелять по всем/);
  const {objectsFor}=require('../experiments/tank-roguelite/src/ui/map.js');
  const label=()=>objectsFor(s.view()).find(o=>o.id===id).label;
  assert.match(label(),/пропускает носителей/);
  const fortify=commands(menu(id)).find(c=>c.type==='fortify');
  assert.match(previewText(s.preview(fortify),fortify,r),/190 HP/);
  assert.ok(s.action('workshop',{command:fortify}).ok);
  assert.ok(!commands(menu(id)).some(c=>c.type==='fortify'));
  assert.match(text(menu(id)),/Укреплено/);
  assert.match(label(),/броня/);
  assert.equal(r.scrap,3);
});

test('reserve overflow leaves salvage available, and an exchange never claims to free a slot',()=>{
  const {s,r,weapon,menu}=setup();
  weapon('flame',2);weapon('flame',6);const third=weapon('tesla',4);
  const html=menu('reserve',third);
  assert.match(text(html),/переполнен/i);
  const actions=commands(html);
  const swap=actions.find(c=>c.target?.kind==='tank');
  assert.match(previewText(s.preview(swap),swap,r),/→ склад\nОбмен не освободит место на складе/i);
  const sell=actions.find(c=>c.type==='scrap-weapon');
  assert.ok(s.action('workshop',{command:sell}).ok);
  assert.equal(menu('reserve',third),'');
});

test('without scrap the menu explains unavailable construction and exact affordable repairs',()=>{
  const {r,menu,weapon}=setup();
  r.freeConnections=0;r.scrap=0;weapon('flame',2);
  assert.match(menu('hull'),/disabled/);
  assert.match(text(menu('hull')),/не хватает|нужно/i);
  r.world.base.hp=150;r.repairAvailable=12;
  assert.match(text(menu('base')),/лом/);
  assert.ok(!commands(menu('base')).some(c=>c.type==='repair'));
  r.scrap=1;
  assert.deepEqual(commands(menu('base')).filter(c=>c.type==='repair'),[{type:'repair',amount:5}]);
});

test('dismantling a loaded HQ warns about overflow and reconnection without spending in preview',()=>{
  const {s,r,menu,weapon}=setup();
  const installed=weapon('flame',2);
  assert.ok(s.action('workshop',{command:{type:'swap',weaponId:installed.id,target:{kind:'base'}}}).ok);
  weapon('tesla',4);weapon('flame',6);
  const takeOff=commands(menu('base')).find(c=>c.type==='dismantle');
  const message=previewText(s.preview(takeOff),takeOff,r);
  assert.match(message,/4 ед. лома/);
  assert.match(message,/3\/2/);
  assert.equal(r.world.base.weaponId,installed.id);
  assert.equal(r.scrap,9);
});

test('hovered repairs and construction cannot spend the last scrap until committed',()=>{
  const {s,r,menu}=setup();
  r.scrap=2;
  const action=commands(menu('box')).find(c=>c.kind==='mine');
  assert.match(previewText(s.preview(action),action,r),/Остаток: 0/);
  assert.equal(r.scrap,2);
  r.scrap=1;
  assert.match(text(menu('box')),/не хватает|нужно/i);
  assert.match(previewText(s.preview(action),action,r),/не хватает/i);
  r.world.base.hp=151;r.repairAvailable=5;
  const repair=commands(menu('base')).find(c=>c.type==='repair');
  assert.match(previewText(s.preview(repair),repair,r),/5 HP/);
  assert.equal(r.world.base.hp,151);
  assert.equal(r.scrap,1);
});
