'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {renderGunline}=require('../experiments/tank-roguelite/src/ui/gunline.js');

const entries=html=>[...html.matchAll(/data-trial-index="(\d+)"/g)].map(m=>Number(m[1]));

test('first deployment offers the four timed targets, including the pause, and the real tank gun',()=>{
  const s=createHeadlessSession(),view=s.view(),before=structuredClone(s.run);
  const html=renderGunline(view);
  assert.match(html,/Западные ворота/);
  assert.deepEqual(entries(html),[0,1,2,3]);
  assert.equal(html.match(/aria-pressed="true"/g).length,1);
  assert.match(html,/data-trial-index="0"[^>]*aria-pressed="true"/);
  assert.match(html,/data-trial-index="1"[^>]*Средний танк/);
  assert.match(html,/class="spaced"[^]*?data-trial-index="2"/);
  assert.deepEqual([...html.matchAll(/<time>(.+?)<\/time>/g)].map(m=>m[1]),['0,5 с','1,5 с','4,5 с','5,5 с']);
  assert.match(html,/data-trial-fire[^>]*Урон 24\. Дальность 8 клеток\. Перезарядка 0,42 с/);
  assert.match(html,/<details>[^]*Гусеничный танк[^]*Стартовая пушка/);
  assert.doesNotMatch(html,/data-branch="equipment"|data-trial-lane/);
  assert.deepEqual(s.run,before);
});

test('changing lanes preserves the source queue indices, carrier, and empty gate state',()=>{
  const s=createHeadlessSession();
  Object.assign(s.run,{phase:'prep',wave:4,seed:1});
  const view=s.view();
  const north=renderGunline(view,'north'),east=renderGunline(view,'east'),west=renderGunline(view,'west');
  assert.match(north,/Тесла/);
  assert.match(north,/data-trial-lane="east"/);
  assert.doesNotMatch(east,/Тесла/);
  assert.deepEqual(entries(east),[3,4,5]);
  assert.match(east,/data-trial-index="3"[^>]*aria-pressed="true"/);
  assert.deepEqual(entries(west),[]);
  assert.match(west,/data-trial-fire[^>]*disabled/);
  assert.match(west,/data-trial-lane="north"/);
});

test('timed wave exposes only the opening groups and no synthetic escort targets in the final wave',()=>{
  const s=createHeadlessSession();
  Object.assign(s.run,{phase:'prep',wave:5,seed:2});
  const view=s.view(),html=renderGunline(view,'west');
  assert.match(html,/90 с/);
  assert.equal(entries(html).length,9);
  assert.ok(entries(html).every(i=>view.attack.queue[i].pack<3));
  s.run.wave=15;
  const final=s.view(),escort=final.attack.groups.find(g=>g.whileBossAlive);
  for(const lane of [escort.lane,escort.otherLane]){
    const queue=renderGunline(final,lane);
    assert.match(queue,/Поддержка/);
    assert.ok(entries(queue).every(i=>!final.attack.queue[i].escort));
  }
});

test('installed upgrades affect displayed range and swapping remains possible without an installed gun',()=>{
  const s=createHeadlessSession(),run=s.run;
  Object.assign(run,{phase:'prep',wave:3});
  const player=run.world.player,weapon=run.weapons[player.weaponId];
  weapon.upgrades.push('range','opening-shot');
  weapon.type='flame';
  weapon.source={wave:2};
  const html=renderGunline(s.view(),null,true);
  assert.match(html,/Огнемёт/);
  assert.match(html,/<details>[^]*Огнемёт из волны 2/);
  assert.match(html,/data-trial-fire[^>]*Урон 13\. Дальность 4,75 клетки\. Перезарядка 0,28 с/);
  assert.match(html,/20,8 урона/);
  assert.match(html,/data-branch="equipment"/);
  player.weaponId=null;
  const empty=renderGunline(s.view(),null,true);
  assert.match(empty,/data-branch="equipment"/);
  assert.doesNotMatch(empty,/data-trial-fire/);
});

test('a carrier mini-boss exposes both HP and weapon type',()=>{
  const view=createHeadlessSession().view();
  Object.assign(view.attack.queue[1],{type:'heavy',miniHp:450,carrier:true,weaponType:'tesla'});
  const html=renderGunline(view,'west');
  assert.match(html,/aria-label="Мини-босс[^"]*Тесла[^"]*450 HP/);
});
