'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {planWave}=require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
const {renderObjectMenu,barricadePreview,previewText}=require('../experiments/tank-roguelite/src/ui/workshop.js');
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

test('deployment shares a selectable, timed queue and one trial button between tank and gate',()=>{
  const {menu,r}=setup();
  Object.assign(r,{phase:'deployment',wave:1});
  const tank=menu('player'),west=menu('gate:west');
  assert.match(tank,/Гусеничный танк/);
  assert.match(tank,/90 \/ 90 HP/);
  for(const html of [tank,west]){
    assert.equal((html.match(/data-trial-index=/g)||[]).length,4);
    assert.equal((html.match(/data-trial-fire/g)||[]).length,1);
    assert.match(html,/Урон 24.*Дальность 8 клеток.*Перезарядка 0,42 с/);
    assert.doesNotMatch(html,/object-facts|data-branch="equipment"/);
  }
  assert.match(west,/Западные ворота/);
  const rows=[...west.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map(m=>text(m[1]).trim().replace(/\s+/g,' '));
  assert.deepEqual(rows,['0,5 с Лёгкий танк','1,5 с Средний танк','4,5 с Лёгкий танк','5,5 с Лёгкий танк']);
  assert.doesNotMatch(text(tank+west),/·|→|Одиночный выстрел|Затор|прикрыти/);
  r.vehicle='wheels';
  assert.match(menu('player'),/Колёсный танк/);
});

test('HQ shows current HP, two quoted repairs, armor and the non-repairable share together',()=>{
  const {menu,r}=setup();
  Object.assign(r,{scrap:10,repairAvailable:40});
  r.world.base.hp=110;
  const html=menu('base');
  assert.match(html,/110 \/ 170 HP/);
  assert.match(html,/data-health-actions/);
  assert.doesNotMatch(html,/data-branch="repair"/);
  assert.match(html,/20 HP/);
  const actions=commands(html).filter(c=>c.type==='repair'||c.type==='fortify');
  assert.deepEqual(actions,[{type:'repair',amount:10},{type:'repair',amount:40},{type:'fortify',pointId:'base'}]);
  assert.deepEqual([r.scrap,r.repairAvailable,r.world.base.hp],[10,40,110]);
});

test('HQ keeps the repair and armor slots through spending, completion and undo',()=>{
  const {s,menu,r}=setup();
  Object.assign(r,{scrap:18,repairAvailable:40});
  r.world.base.hp=110;
  const check=()=>{
    const html=menu('base');
    assert.match(html,/class="repair-options"/);
    assert.match(html,/class="armor-option"/);
    return html;
  };
  const repair={type:'repair',amount:40},armor={type:'fortify',pointId:'base'};
  check();
  assert.ok(s.action('workshop',{command:repair}).ok);
  assert.match(text(check()),/Ремонт завершён/);
  assert.ok(s.action('workshop',{command:armor}).ok);
  const complete=check();
  assert.match(text(complete),/Ремонт завершён.*Укреплено/s);
  assert.ok(!commands(complete).some(c=>c.type==='repair'||c.type==='fortify'));
  assert.ok(s.action('undo').ok);
  assert.ok(s.action('undo').ok);
  r.scrap=10;
  assert.ok(s.action('workshop',{command:armor}).ok);
  assert.match(text(check()),/Для ремонта нужен лом/);
  assert.ok(s.action('undo').ok);
  assert.ok(s.action('workshop',{command:repair}).ok);
  assert.match(check(),/disabled/);
});

test('two trophy guns retain origin and individual bonuses in both preview and selected command',()=>{
  const {menu,r,weapon}=setup(),first=weapon('flame',2),second=weapon('flame',6);
  first.upgrades.push('range');
  const html=menu('base',second);
  const options=[...html.matchAll(/<button [^>]*data-pick-weapon="([^"]+)"[^>]*>(.*?)<\/button>/gs)];
  assert.equal(options.length,2);
  for(const [i,gun] of [first,second].entries()){
    const [button,id,label]=options[i];
    assert.equal(id,gun.id);
    assert.match(button,new RegExp('aria-pressed="'+(i===1)+'"'));
    const preview=JSON.parse(button.match(/data-preview-command="([^"]+)"/)[1].replaceAll('&quot;','"'));
    assert.deepEqual(preview,{type:'swap',weaponId:gun.id,target:{kind:'base'}});
    assert.match(text(label),new RegExp('волны '+gun.source.wave,'i'));
    assert.match(text(label),i?/3,8 клетки/:/4,75 клетки/);
  }
  assert.deepEqual(commands(html).filter(c=>c.type==='swap'),[{type:'swap',weaponId:second.id,target:{kind:'base'}}]);
  assert.equal(r.world.base.weaponId??null,null);
});

test('gate shows the actual lane, seeded formation, carrier and boss',()=>{
  const {menu,r}=setup();
  r.wave=4;
  assert.match(text(menu('gate:north')),/Тесла/);
  assert.doesNotMatch(text(menu('gate:east')),/Тесла/);
  assert.match(text(menu('gate:west')),/нет|не будет/);
  r.wave=15;
  assert.match(text(menu('gate:east')),/сверхтяж/i);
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
    const brief=text(html.replace(/<details>.*?<\/details>/gs,''));
    assert.doesNotMatch(brief,/Сверхтяж|сапёр|1,2 с/);
    assert.match(brief,/Без возврата лома и корпуса/);
    if(kind==='mine')assert.match(html,/<details><summary>Радиусы и особые цели.*Сплошной круг.*Сверхтяж.*сапёр/is);
    r.wave=15;
    assert.match(text(menu(object.id).split('<details>')[0]),/1,2 с/);
    const remove={type:'dismantle',pointId:object.id};
    assert.deepEqual(commands(html),kind==='mine'?[remove]:[{type:'fortify',pointId:object.id},remove]);
    assert.ok(s.action('workshop',{command:remove}).ok);
    assert.equal(menu(object.id),'');
  }
});

test('mine alert only highlights visible fields at risk on the same incoming route',()=>{
  const {r,menu}=setup();
  const mine=(id,x,y)=>({id,x,y,r:.85,charges:3,damage:70});
  const first=mine('a',15,5),second=mine('b',15,6);
  r.world.mines=[first];
  r.wave=6;
  const brief=()=>text(menu('a').split('<details>')[0]);
  assert.doesNotMatch(brief(),/сапёр/i);
  r.world.mines.push(second);
  assert.match(brief(),/сапёр/i);
  second.upgrades=['mine-camo'];
  assert.doesNotMatch(brief(),/сапёр/i);
  second.upgrades=[];second.x=4;
  assert.doesNotMatch(brief(),/сапёр/i);
  second.x=15;second.charges=1;
  assert.doesNotMatch(brief(),/сапёр/i);
  second.charges=3;r.wave=5;
  assert.doesNotMatch(brief(),/сапёр/i);
});

test('the built-in gun is a selection and only the common build command spends a connection',()=>{
  const {r,s,weapon,menu}=setup();
  const gun=weapon('flame',2),base={type:'build',kind:'point',wreckId:'hull'};
  for(const [id,build] of [['builtin',base],[gun.id,{...base,weaponId:gun.id}]]){
    const html=menu('hull',{id});
    const pick=html.match(new RegExp('<button [^>]*data-pick-weapon="'+id+'"[^>]*>'))?.[0];
    assert.ok(pick);
    assert.match(pick,/aria-pressed="true"/);
    assert.doesNotMatch(pick,/data-command=/);
    assert.match(html,/Первое подключение бесплатно/);
    assert.equal((html.match(/data-equip-apply/g)||[]).length,1);
    assert.deepEqual(commands(html).filter(c=>c.kind==='point'),[build]);
    assert.equal(r.freeConnections,1);
    assert.ok(s.action('workshop',{command:build}).ok);
    assert.equal(r.freeConnections,0);
    assert.equal(r.world.emplacements[0].weaponId,build.weaponId??null);
    assert.equal(r.scrap,9);
    assert.ok(s.action('undo').ok);
  }
  r.freeConnections=0;
  const paid=menu('hull',{id:'builtin'});
  assert.doesNotMatch(paid,/бесплатно/);
  assert.equal(s.preview(commands(paid)[0]).cost,4);
});

test('a turret needs a free site and can use its built-in gun or a selected trophy',()=>{
  const {r,s,weapon,menu}=setup();
  assert.deepEqual(commands(menu('hull')).map(c=>c.type),['build','scrap-wreck']);
  assert.match(text(menu('hull')),/пулемёт/i);
  const old=weapon('flame',2),next=weapon('flame',6);
  const html=menu('hull',next);
  assert.match(html,/data-pick-weapon=/);
  assert.match(html,/data-equip-apply/);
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
  assert.equal(commands(menu('base',point)).some(c=>c.type==='swap'),false);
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
  assert.match(html,/aria-pressed="false"[^>]*>.*?Пропускать носителей.*?Выкл\./s);
  assert.match(html,/title="[^"]*огнемёта и Теслы"/);
  assert.match(text(html),/90 HP.*6 ед/);
  assert.match(text(menu('base')),/45 HP.*10 ед/);
  assert.ok(!commands(menu('player')).some(c=>['fortify','skip-carriers'].includes(c.type)));
  const mode=commands(html).find(c=>c.type==='skip-carriers');
  assert.deepEqual(mode,{type:'skip-carriers',pointId:id,enabled:true});
  assert.match(previewText(s.preview(mode),mode,r),/носител/);
  assert.ok(!r.world.emplacements[0].skipCarriers);
  assert.ok(s.action('workshop',{command:mode}).ok);
  assert.equal(commands(menu(id)).find(c=>c.type==='skip-carriers').enabled,false);
  assert.match(menu(id),/aria-pressed="true"[^>]*>.*?Пропускать носителей.*?Вкл\./s);
  assert.doesNotMatch(text(menu(id)),/Стрелять по всем|Сейчас носители/);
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

test('turret dismantling gives a short command then warns about the real storage overflow',()=>{
  const {r,s,weapon,menu}=setup();
  const gun=weapon('flame',2);
  assert.ok(s.action('workshop',{command:commands(menu('hull',gun))[0]}).ok);
  const id=r.world.emplacements[0].id;
  assert.doesNotMatch(menu(id),/До старта освободите место/);
  weapon('tesla',3);weapon('mg',4);
  const html=menu(id);
  assert.match(html,/Демонтировать турель<\/span>\s*<\/button>.*Без возврата лома.*Огнемёт вернётся на склад \(3\/2\).*До старта освободите место/s);
  assert.doesNotMatch(html,/Повторная установка|Для новой турели/);
});

test('reserve overflow leaves salvage available, and an exchange never claims to free a slot',()=>{
  const {s,r,weapon,menu}=setup();
  weapon('flame',2);weapon('flame',6);const third=weapon('tesla',4);
  const html=menu('reserve',third);
  assert.match(text(html),/Обмен не освободит место.*На танк.*Пушка → склад.*На штаб.*Склад 2\/2/s);
  assert.doesNotMatch(text(html),/Переполнение/);
  const actions=commands(html);
  const swap=actions.find(c=>c.target?.kind==='tank');
  assert.match(previewText(s.preview(swap),swap,r),/Переполнение · 3\/2/i);
  const sell=actions.find(c=>c.type==='scrap-weapon');
  assert.ok(s.action('workshop',{command:sell}).ok);
  assert.equal(menu('reserve',third),'');
});

test('the same timing labels apply to Tesla in storage and when comparing a swap',()=>{
  const {menu,weapon}=setup();
  const tesla=weapon('tesla',5);
  for(const html of [menu('reserve',tesla),menu('player',tesla)]){
    const info=text(html);
    assert.match(info,/Интервал выстрелов.*0,45/s);
    assert.match(info,/Зарядка батареи.*1/s);
    assert.doesNotMatch(info,/Перезарядка батареи/);
  }
});

test('four stored guns show the remaining count after either action without repeating the warning',()=>{
  const {weapon,menu}=setup();
  const gun=weapon('flame',2);
  weapon('tesla',3);weapon('cannon',4);weapon('mg',5);
  const html=text(menu('reserve',gun));
  assert.equal((html.match(/Обмен не освободит место/g)||[]).length,1);
  assert.doesNotMatch(html,/Переполнение/);
  assert.match(html,/Разобрать.*Склад 3\/2.*На штаб.*Склад 3\/2/s);
});

test('Spider quick swaps share one overflow warning even when all three mounts are occupied',()=>{
  const {menu,weapon,r,s}=setup();
  const second=weapon('flame',4);
  second.location={kind:'secondary'};
  r.vehicle='spider';r.world.player.secondaryWeaponId=second.id;
  const base=weapon('tesla',2);
  assert.ok(s.action('workshop',{command:{type:'swap',weaponId:base.id,target:{kind:'base'}}}).ok);
  const third=weapon('tesla',5);weapon('mg',6);weapon('cannon',7);
  const html=menu('reserve',third);
  assert.equal((html.match(/Обмен не освободит место/g)||[]).length,1);
  assert.equal((html.match(/→ склад/g)||[]).length,3);
  assert.equal((html.match(/3\/2/g)||[]).length,1);
  assert.doesNotMatch(html,/Переполнение/);
  assert.match(html,/Склад 2\/2/);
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

test('paid actions show the quoted scrap balance before committing, including zero',()=>{
  const {r,s,menu}=setup();
  r.scrap=4;
  const button=(id,kind)=>menu(id).match(/<button\b[^>]*>.*?<\/button>/gs).find(html=>commands(html)[0]?.kind===kind);
  for(const kind of ['mine','barricade']){
    const html=button('box',kind);
    assert.ok(text(html).includes('4 → '+s.preview(commands(html)[0]).state.scrap));
  }
  assert.doesNotMatch(button('hull','point'),/→/);
  r.freeConnections=0;
  assert.match(text(button('hull','point')),/4 → 0/);
  assert.equal(r.scrap,4);
  r.scrap=2;
  assert.doesNotMatch(text(button('box','mine')),/→/);
});

test('hovered repairs and construction cannot spend the last scrap until committed',()=>{
  const {s,r,menu}=setup();
  r.scrap=3;
  const action=commands(menu('box')).find(c=>c.kind==='mine');
  assert.match(previewText(s.preview(action),action,r),/Остаток: 0/);
  assert.equal(r.scrap,3);
  r.scrap=2;
  assert.match(text(menu('box')),/не хватает|нужно/i);
  assert.match(previewText(s.preview(action),action,r),/не хватает/i);
  r.scrap=1;
  r.world.base.hp=151;r.repairAvailable=5;
  const repair=commands(menu('base')).find(c=>c.type==='repair');
  assert.match(previewText(s.preview(repair),repair,r),/5 HP/);
  assert.equal(r.world.base.hp,151);
  assert.equal(r.scrap,1);
});

test('barricade purchase offers orientation and section layout before spending anything',()=>{
  const {s,r,menu}=setup();
  const html=menu('box');
  assert.match(html,/data-branch="barricade"[^>]*>.*?Настроить баррикаду/s);
  const settings=html.split('data-branch="barricade"')[1].split('</button>')[0];
  assert.doesNotMatch(settings,/−1|class="cost"/);
  assert.match(settings,/Постройка.*1/s);
  assert.match(html,/Поставить мины.*−3/s);
  assert.match(html,/До конца 4-й волны/);
  assert.match(html,/data-role="barricade-orientation"/);
  assert.match(html,/data-role="barricade-distribution"/);
  assert.match(html,/data-barricade-forecast/);
  assert.deepEqual(commands(html).find(c=>c.kind==='barricade'),{
    type:'build',kind:'barricade',wreckId:'box',orientation:0,distribution:'split'
  });
  assert.equal(r.scrap,9);
  r.scrap=0;
  const action={type:'build',kind:'barricade',wreckId:'box',orientation:90,distribution:'negative'};
  const preview=s.preview(action);
  assert.ok(preview.ok&&preview.unaffordable);
  assert.match(previewText(preview,action,r),/190 HP.*Не хватает лома/s);
  assert.doesNotMatch(barricadePreview(preview),/Цена|путь .*открыт/i);
  assert.equal(s.action('workshop',{command:action}).reason,'insufficient-scrap');
  assert.equal(r.world.emplacements.length,0);
});

test('barricade forecast distinguishes a closed player passage from a bypassing attack',()=>{
  const {s,r}=setup();
  const action={type:'build',kind:'barricade',wreckId:'box'};
  const preview=s.preview(action);
  const text=previewText({...preview,access:[
    {kind:'current',points:[]},{kind:'niche',points:[{x:2,y:3},{x:3,y:3}]}
  ],warning:'last-exit-blocked',barricadeForecast:[]},action,r);
  assert.match(text,/Путь .* к штабу перекрыт/);
  assert.doesNotMatch(text,/Выезд из ниши открыт/);
  assert.match(text,/строить и начать волну/i);
  assert.match(text,/Следующая атака обойдёт/);
});

test('a bypass already caused by an existing barricade does not count for a new site',()=>{
  const {s,r}=setup();
  const placed={id:'older',kind:'barricade',hp:190,x:8,y:12,r:.45,sections:[]};
  r.world.emplacements.push(placed);
  s.simulation.geometry.previewPaths=()=>[{
    lane:'east',type:'medium',decision:'advance',targetId:null,
    points:[{x:26,y:12},{x:22,y:12}],hqSeconds:6,barricadeIds:[placed.id]
  }];
  const action={type:'build',kind:'barricade',wreckId:'box'};
  const preview=s.preview(action);
  assert.deepEqual(preview.barricadeForecast,[]);
  assert.match(previewText(preview,action,r),/Следующая атака обойдёт/);
});

test('the large fork preview compares only routes that reach HQ before and after the build',()=>{
  const s=createHeadlessSession({arenaId:'fork-large'}),r=s.run;
  Object.assign(r,{phase:'prep',wave:4,scrap:1,choices:{4:'scrap'}});
  r.world.wrecks=[{id:'donor',kind:'wreck',type:'medium',x:30,y:6,r:.45,hp:45,maxHp:45,expiresAfterWave:4}];
  r.world.enemies=[];
  const action={type:'build',kind:'barricade',wreckId:'donor'};
  const before=s.simulation.geometry.previewPaths(r,planWave(r),{allTypes:true});
  const preview=s.preview(action);
  const northHeavy=p=>p.lane==='north'&&p.type==='heavy';
  const northMedium=p=>p.lane==='north'&&p.type==='medium';

  assert.equal(before.find(northHeavy).decision,'breach');
  assert.equal(before.find(northHeavy).targetId,'donor');
  assert.equal(preview.paths.find(northHeavy).decision,'advance');
  assert.equal(preview.paths.find(northHeavy).targetId,null);
  assert.equal(preview.barricadeForecast.find(northHeavy).delay,null);
  assert.ok(preview.barricadeForecast.find(northMedium).delay>.05);
  const forecast=previewText(preview,action,r);
  assert.match(forecast,/Тяжёлый с севера обойдёт баррикаду/);
  assert.match(forecast,/Средний с севера задержится примерно на 0,7 с/);
  const [brief,details]=barricadePreview(preview).split('<details>');
  assert.match(brief,/Север · тяжёлый.*Объедет/s);
  assert.match(brief,/Север · средний.*0,7 с/s);
  assert.doesNotMatch(brief,/Цена|открыт/);
  assert.match(details,/Пунктир.*60%|60%.*Пунктир/s);
  assert.match(renderObjectMenu(s.view(),'donor'),/data-barricade-forecast.*Построить/s);
});

test('a boss aiming to ram the new center gets a qualitative forecast',()=>{
  const {s,r}=setup();
  r.wave=15;
  r.world.wrecks=[{id:'donor',kind:'wreck',type:'medium',x:22,y:10.7,r:.45,hp:45,maxHp:45}];
  const action={type:'build',kind:'barricade',wreckId:'donor'};
  const before=s.simulation.geometry.previewPaths(r,planWave(r),{allTypes:true});
  const preview=s.preview(action);
  const boss=p=>p.type==='boss';
  assert.equal(before.find(boss).decision,'breach');
  assert.equal(before.find(boss).targetId,'donor');
  assert.equal(before.find(boss).hqSeconds,null);
  assert.equal(preview.paths.find(boss).decision,'breach');
  assert.equal(preview.paths.find(boss).hqSeconds,null);
  assert.equal(preview.barricadeForecast.find(boss).delay,null);
  assert.match(previewText(preview,action,r),/Сверхтяж с востока пойдёт напролом\n/);
});

test('repairs use an inline forecast, keep a dedicated undo and do not take over the next undo',()=>{
  const {s,menu,r}=setup();
  Object.assign(r,{scrap:9,repairAvailable:35});
  r.world.base.hp=100;
  const html=()=>menu('base');
  assert.match(html(),/data-base-meter/);
  assert.doesNotMatch(html(),/apply-health|data-action="undo-health"/);
  assert.ok(s.action('workshop',{command:{type:'repair',amount:10}}).ok);
  assert.match(html(),/data-action="undo-health"/);
  assert.match(html(),/110 \/ 170 HP/);
  assert.deepEqual(commands(html()).filter(c=>c.type==='repair').map(c=>c.amount),[10,25]);
  assert.ok(s.action('workshop',{command:{type:'scrap-wreck',wreckId:'box'}}).ok);
  assert.doesNotMatch(html(),/data-action="undo-health"/);
  assert.ok(s.action('undo').ok);
  assert.match(html(),/data-action="undo-health"/);
  assert.ok(s.action('undo').ok);
  assert.equal(html().includes('undo-health'),false);
  assert.equal(s.run.scrap,9);
});
test('equipment from a gate belongs to the player, with no simulation changes on inspection',()=>{
  const {s,r,weapon,menu}=setup();
  const gun=weapon('tesla',2),before=JSON.stringify(r);
  const html=menu('gate:west',gun);
  assert.match(html,/data-branch="equipment"/);
  assert.match(html,/data-page="equipment"/);
  assert.deepEqual(commands(html).filter(c=>c.type==='swap'),[{type:'swap',weaponId:gun.id,target:{kind:'tank'}}]);
  assert.equal(JSON.stringify(s.run),before);
  const geo=s.view().trialGeometry;
  assert.equal(typeof geo.raycast,'function');
  assert.equal(typeof geo.positionFree,'function');
});

test('built-in defenses, installation prices, removable trophies and automatic upgrades are visible in the right menus',()=>{
  const {menu,r,s,weapon}=setup();
  r.world.base.builtin=true;
  r.upgrades=['base-shield','point-slow','mine-extra','mine-camo','barrier-armor'];
  assert.match(text(menu('base')),/Встроенный пулемёт/);
  assert.match(text(menu('base')),/Щит штаба.*8 ед/s);
  assert.match(text(menu('box')),/4 заряда/);
  const apply=cmd=>assert.ok(s.action('workshop',{command:cmd}).ok);
  apply(commands(menu('hull')).find(c=>c.kind==='point'));
  const id=r.world.emplacements[0].id;
  assert.match(text(menu(id)),/Встроенный пулемёт/);
  assert.match(text(menu(id)),/Зыбкая земля.*5 ед/s);
  const install=commands(menu(id)).find(c=>c.type==='install');
  assert.deepEqual(install,{type:'install',pointId:id,upgradeId:'point-slow'});
  apply(install);
  assert.ok(!commands(menu(id)).some(c=>c.type==='install'));
  const gun=weapon('tesla',2);
  gun.upgrades=['battery'];
  apply(commands(menu(id,gun)).find(c=>c.type==='swap'));
  const page=menu(id);
  assert.match(text(page),/Улучшенные батареи/);
  assert.doesNotMatch(text(page),/undefined/);
  apply(commands(page).find(c=>c.type==='unmount'));
  assert.match(text(menu(id)),/Встроенный пулемёт/);
  assert.equal(r.weapons[gun.id].location.kind,'reserve');
  apply(commands(menu('box')).find(c=>c.kind==='mine'));
  const field=menu(r.world.mines[0].id);
  assert.match(text(field),/4 из 4/);
  assert.match(text(field),/маскировк/i);
});

test('Spider can choose a reserve gun for either mount from the garage and player menus',()=>{
  const {menu,r,weapon}=setup();
  r.vehicle='spider';
  r.world.player.secondaryWeaponId=createWeapon(r,'cannon',{kind:'secondary'}).id;
  const spare=weapon('flame',2);
  for(const id of ['reserve','player']){
    const actions=commands(menu(id,spare)).filter(c=>c.type==='swap'&&c.weaponId===spare.id);
    for(const kind of ['tank','secondary'])assert.ok(actions.some(c=>c.target.kind===kind),id+' '+kind);
  }
});
