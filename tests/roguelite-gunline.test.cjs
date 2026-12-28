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
  assert.equal(entries(html).length,6);
  assert.match(html,/меньше трёх/);
  const east=renderGunline(view,'east');
  assert.deepEqual(entries(east),[6,7,8,9,10,11]);
  assert.match(east,/не раньше чем через 10,5 с/);
  assert.match(east,/2 с/);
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
  assert.match(html,/data-trial-fire[^>]*Урон 10\. Дальность 4,75 клетки\. Перезарядка 0,28 с/);
  assert.match(html,/16 урона/);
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

const {renderObjectMenu}=require('../experiments/tank-roguelite/src/ui/workshop.js');
const {createWeapon,handleEquipmentEvent}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {tank}=require('../experiments/tank-roguelite/src/ui/sprites.js');

test('the portrait, practice target and live tank share a trophy diamond only for gun drops',()=>{
  const s=createHeadlessSession();
  function diamond(actor){
    let mark,angle=0;
    const c={save(){},restore(){},translate(){},scale(){},beginPath(){},arc(){},stroke(){},fill(){},
      rotate(a){angle+=a;},
      fillRect(x,y,w,h){
        if(x===y&&w===h&&w===-2*x&&Math.abs(angle-Math.PI/4)<1e-8)mark=this.fillStyle;
      }};
    tank(c,{...actor,x:3,y:4,alive:true,side:'enemy',hp:70,maxHp:125,angle:.73},s.run);
    return mark;
  }
  for(const [wave,expected] of [[2,'flame'],[4,'tesla'],[5,'cannon'],[6,undefined]]){
    Object.assign(s.run,{phase:'prep',wave,seed:1});
    const view=s.view(),entry=view.attack.queue.find(e=>e.type==='heavy');
    const {type,carrier,weaponType,miniHp}=entry,enemy={type,carrier,weaponType,miniBoss:!!miniHp};
    const {events}=handleEquipmentEvent(s.run,{type:'enemy-killed',enemyId:entry.id,carrier,weaponType,miniBoss:enemy.miniBoss});
    assert.equal(events[0]?.weaponType,expected);
    const portrait=renderGunline(view,entry.lane).split('data-trial-index="'+view.attack.queue.indexOf(entry)+'"')[1].split('</svg>')[0];
    const color=portrait.match(/transform="rotate\(45\)" fill="([^"]+)"/)?.[1];
    assert.equal(!!color,!!expected,'portrait, wave '+wave);
    assert.equal(diamond(entry),color,'practice, wave '+wave);
    assert.equal(diamond(enemy),color,'battle, wave '+wave);
  }
});

function workbench(){
  const s=createHeadlessSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:6,scrap:4});
  const add=(type,wave)=>createWeapon(r,type,{kind:'reserve'},{runId:r.id,wave,enemyId:'enemy'+wave});
  const equipment=(id,gun,page='equipment')=>{
    const html=renderObjectMenu(s.view(),id,gun.id);
    return html.split('data-page="'+page+'">')[1]?.split('</template>')[0]||'';
  };
  return {s,r,add,equipment};
}
const plain=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');

test('Tesla distinguishes shot interval, charges and battery reload. Escort help opens on the group',()=>{
  const {s,r}=workbench();
  const w=r.weapons[r.world.player.weaponId];
  w.type='tesla';
  for(const [mods,count] of [[[],'3 заряда'],[['battery','capacitor'],'5 зарядов']]){
    w.upgrades=mods;
    const info=plain(renderGunline(s.view()).split('<details>')[1]);
    assert.match(info,/Интервал выстрелов 0,45 с/);
    assert.ok(info.includes(count));
    assert.ok(info.includes('Зарядка батареи '+(mods.length?'0,7':'1')+' с'));
  }
  r.wave=15;
  const view=s.view(),escort=view.attack.groups.find(g=>g.whileBossAlive);
  const support=renderGunline(view,escort.lane).split('<details>')[1];
  assert.match(support,/лёгки.*средний/s);
  assert.doesNotMatch(support,/trial-loadout|trial-facts|Зарядка батареи/);
});

test('HQ compares effective shots, range and reverse cooldown before charging for a trophy',()=>{
  const {r,add,equipment}=workbench(),gun=add('cannon',5);
  const before=structuredClone(r),html=equipment('base',gun),info=plain(html);
  assert.match(info,/Урон за выстрел 2 → 24/);
  assert.match(info,/По тяжёлым и боссу 1 → 24/);
  assert.match(info,/Дальность, кл\. 6 → 8/);
  assert.match(html,/class="better">24</);
  assert.match(html,/class="worse">0,42</);
  assert.match(info,/30 → 22/);
  assert.doesNotMatch(info,/Склад освободится|Останется|попаданий/);
  assert.deepEqual(r,before);
  gun.upgrades=['opening-shot'];
  r.world.base.upgrades=['base-optics'];
  assert.match(plain(equipment('base',gun)),/6,9 → 9,2 .*После паузы 2 с .*38,4/);
});

test('only truly identical guns match, including secondary effects, origins and both swap sites',()=>{
  const {r,add,equipment}=workbench(),gun=add('flame',5);
  const original=r.weapons[r.world.player.weaponId];
  original.type='flame';original.source={wave:2};
  const text=()=>plain(equipment('player',gun));
  assert.match(text(),/Характеристики совпадают/);
  assert.match(text(),/волны 2/);
  assert.match(text(),/волны 5/);
  gun.upgrades=['napalm'];
  assert.doesNotMatch(text(),/Характеристики совпадают/);
  assert.match(text(),/Напалм/);
  gun.upgrades=['sticky'];
  assert.match(text(),/Ожог, с 3 → 5/);
  gun.location={kind:'base'};r.world.base.weaponId=gun.id;
  assert.match(text(),/Штаб/);
  assert.match(text(),/Танк/);
});

test('overflow shows the actual slot count for salvage, an empty mount and a swap',()=>{
  const {s,add}=workbench();
  add('flame',2);add('cannon',5);const gun=add('tesla',4);
  const html=plain(renderObjectMenu(s.view(),'reserve',gun.id));
  assert.match(html,/Разобрать [^]*?2\/2/);
  assert.match(html,/Обмен не освободит место [^]*?3\/2 [^]*?На танк Пушка → склад/);
  assert.equal((html.match(/3\/2/g)||[]).length,1);
  assert.match(html,/На штаб [^]*?2\/2/);
  assert.doesNotMatch(html,/Склад переполнен/);
  assert.match(plain(renderObjectMenu(s.view(),'base')),/Освободите одно место/);
});

test('new turret compares the selected trophy with its stock gun before any purchase',()=>{
  const {r,add,equipment}=workbench();
  r.world.wrecks.push({id:'site',type:'heavy',x:9,y:10,hp:70,r:.45});
  const builtIn={id:'builtin'};
  const stock=()=>plain(equipment('site',builtIn));
  assert.match(stock(),/Урон 2 .*Дальность 5 клеток .*Перезарядка 0,25 с/);
  const gun=add('cannon',5);
  for(const free of [0,1]){
    r.freeConnections=free;
    const text=plain(equipment('site',gun));
    assert.match(text,/Урон за выстрел 2 → 24/);
    assert.match(text,/Дальность, кл\. 5 → 8/);
    assert.match(stock(),/Урон 2 /);
    assert.equal(r.freeConnections,free);
  }
});

test('swapping the two Spider cannons keeps the shared guidance bonus',()=>{
  const {r,add,equipment}=workbench(),p=r.world.player;
  r.vehicle='spider';
  const second=createWeapon(r,'cannon',{kind:'secondary'});
  p.secondaryWeaponId=second.id;
  const first=r.weapons[p.weaponId],reserve=add('cannon',5);
  first.upgrades=['guidance'];
  assert.match(plain(equipment('player',reserve)),/Быстрое наведение Да → Нет/);
  assert.doesNotMatch(plain(equipment('player',second)),/Быстрое наведение/);
  assert.doesNotMatch(plain(equipment('player',first,'secondary')),/Быстрое наведение/);
  assert.doesNotMatch(plain(equipment('player',reserve,'secondary')),/Быстрое наведение/);
});
