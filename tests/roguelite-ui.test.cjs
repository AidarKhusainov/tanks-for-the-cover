'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = name => {
  try { return require(path.join('..', 'experiments/tank-roguelite/src/ui', name)); }
  catch (error) { if (error.code === 'MODULE_NOT_FOUND') return {}; throw error; }
};
const input = load('input.js');
const model = load('model.js');

// Aiming must stay at the same world location after a resize or letterboxing.
test('canvas coordinates respect the arena aspect ratio and letterboxing', () => {
  assert.equal(typeof input.worldPoint, 'function');
  const arena = {width:32,height:24};
  assert.deepEqual(input.worldPoint(400,350,{left:100,top:50,width:600,height:600},arena), {x:16,y:12});
  assert.deepEqual(input.worldPoint(100,125,{left:100,top:50,width:600,height:600},arena), {x:0,y:0});
  assert.deepEqual(input.worldPoint(1000,1000,{left:100,top:50,width:600,height:600},arena), {x:32,y:24});
});

test('diagonal movement is normalized and opposite keys cancel', () => {
  assert.equal(typeof input.movement, 'function');
  const diagonal = input.movement(new Set(['KeyW','KeyD']));
  assert.ok(Math.abs(Math.hypot(diagonal.x,diagonal.y)-1)<1e-10);
  assert.ok(diagonal.x>0 && diagonal.y<0);
  assert.deepEqual(input.movement(new Set(['KeyW','ArrowDown'])), {x:0,y:0});
});

class Events {
  constructor(){this.listeners=new Map();this.hidden=false;}
  addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
  removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
  emit(type,detail={}){for(const fn of this.listeners.get(type)||[])fn({preventDefault(){},target:{tagName:'CANVAS'},...detail});}
}

test('held input clears on blur and menu controls do not move the tank', () => {
  assert.equal(typeof input.createInput, 'function');
  const win=new Events(), doc=new Events(), canvas=new Events();
  doc.defaultView=win;canvas.ownerDocument=doc;canvas.getBoundingClientRect=()=>({left:0,top:0,width:320,height:240});
  let active=true, pauses=0;
  const controls=input.createInput({canvas,arena:()=>({width:32,height:24}),active:()=>active,onPause:()=>pauses++});
  doc.emit('keydown',{code:'KeyW'});canvas.emit('pointerdown',{button:0,clientX:160,clientY:120});
  assert.deepEqual(controls.getInput(),{x:0,y:-1,aimX:16,aimY:12,fire:true});
  win.emit('blur');assert.equal(controls.getInput().fire,false);assert.equal(controls.getInput().y,0);
  doc.emit('keydown',{code:'KeyD',target:{tagName:'SELECT'}});assert.equal(controls.getInput().x,0);
  const task={tagName:'SUMMARY',dataset:{lesson:'goal'}};
  doc.emit('keydown',{code:'KeyD',target:task});assert.equal(controls.getInput().x,1);
  doc.emit('keyup',{code:'KeyD',target:task});assert.equal(controls.getInput().x,0);
  doc.emit('keydown',{code:'Space',target:task});assert.equal(controls.getInput().fire,false);
  active=false;doc.emit('keydown',{code:'KeyW'});assert.equal(controls.getInput().y,0);
  doc.emit('keydown',{code:'Escape'});assert.equal(pauses,1);
  controls.destroy();active=true;doc.emit('keydown',{code:'KeyW'});assert.equal(controls.getInput().y,0);
});

test('headquarters health distinguishes repair from permanent loss', () => {
  assert.equal(typeof model.healthSegments, 'function');
  assert.deepEqual(model.healthSegments({hp:110,maxHp:170},40),{current:110,repair:40,lost:20,max:170,repairMax:150});
  assert.equal(model.healthSegments({hp:165,maxHp:170},40).repair,5);
});

test('workshop presentation keeps distinct instances and exposes overflow', () => {
  assert.equal(typeof model.workshopModel, 'function');
  const run={scrap:8,freeConnections:1,repairAvailable:40,world:{base:{hp:110,maxHp:170},player:{weaponId:'a'},emplacements:[{id:'p1',kind:'point',weaponId:'b'}],wrecks:[{id:'h',type:'heavy'},{id:'m',type:'medium'}]},weapons:{a:{id:'a',type:'cannon',location:{kind:'tank'}},b:{id:'b',type:'flame',upgrades:['range'],location:{kind:'point',id:'p1'}},c:{id:'c',type:'flame',location:{kind:'reserve'}},d:{id:'d',type:'tesla',location:{kind:'reserve'}},e:{id:'e',type:'flame',location:{kind:'reserve'}}}};
  const view=model.workshopModel(run);
  assert.equal(view.reserve.length,3);assert.equal(view.overflow,1);
  assert.equal(view.mounts.find(m=>m.id==='p1').weapon.id,'b');
  assert.deepEqual(view.wrecks.find(w=>w.id==='h').actions,['point','scrap-wreck']);
  assert.deepEqual(view.wrecks.find(w=>w.id==='m').actions,['barricade','mine','scrap-wreck']);
});

test('result suggests wheels only when newly unlocked and retains the layout', () => {
  assert.equal(typeof model.resultModel, 'function');
  const view={run:{id:4,seed:'layout-2',vehicle:'tracks',wave:2,time:91,stats:{kills:7},result:{outcome:'lost',unlocks:['wheels']}},profile:{vehicles:['tracks','wheels']}};
  view.result={outcome:'lost',wave:2,battleTime:91,kills:7,unlocks:['wheels']};
  const result=model.resultModel(view);
  assert.equal(result.retryVehicle,'wheels');assert.equal(result.retryLabel,'Повторить те же волны');
  assert.equal(result.kills,7);assert.equal(result.time,'1:31');assert.equal(result.seed,'layout-2');
});

test('domain refusals are understandable and preview separates salvage from spending', () => {
  assert.equal(typeof model.reasonLabel,'function');
  assert.equal(model.reasonLabel('empty-mount-requires-reserve'),'На свободное место подходит только орудие со склада.');
  const {previewText}=require('../experiments/tank-roguelite/src/ui/workshop.js');
  const text=previewText({ok:true,cost:0,refund:4,state:{scrap:10}},{type:'scrap-wreck'},{scrap:6});
  assert.match(text,/Получите: 4/);assert.match(text,/Остаток: 10/);
});

test('each forecast appears only during its own preparation', () => {
  assert.equal(typeof model.pathLayers,'function');
  const current=[{lane:'west',points:[{x:1,y:2},{x:3,y:2}]}];
  const future=[{lane:'east',points:[{x:9,y:2},{x:3,y:2}]}];
  const view={run:{phase:'battle',wave:2},paths:current,futurePaths:future,futureAttack:{wave:3,groups:[{lane:'east'},{lane:'west'}]}};
  assert.deepEqual(model.pathLayers(view),[]);
  for(const [wave,paths] of [[2,current],[3,future]]){
    const layers=model.pathLayers({...view,run:{phase:'prep',wave},paths});
    assert.equal(layers.length,1);
    assert.equal(layers[0].label,'Атака '+wave);
    assert.equal(layers[0].paths,paths);
  }
  assert.deepEqual(model.pathLayers({...view,run:{phase:'result',wave:2}}),[]);
});

test('future warning names the mapped lanes from the next wave plan', () => {
  const {signalText}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const view={run:{phase:'battle',wave:6,world:{player:{respawn:0},enemies:[],wrecks:[],emplacements:[]}},futureAttack:{wave:7,groups:[{lane:'east'},{lane:'north'},{lane:'east'}]}};
  const text=signalText(view).join(' ');
  assert.match(text,/волна 7.*восток, север/);
  assert.doesNotMatch(text,/запад/);
});

test('defeat explains the breach and last point without trophy filler', () => {
  const {renderResult}=require('../experiments/tank-roguelite/src/ui/result.js');
  const view={run:{id:5,seed:1,vehicle:'tracks'},arena:{name:'Два двора'},profile:{vehicles:['tracks']},result:{outcome:'lost',wave:7,battleTime:120,kills:18,unlocks:[],highlight:'Первый огнемёт удержал улицу.',breach:{description:'Прорыв с востока у штаба.'},lastPoint:'Восточная точка была разрушена.'}};
  const html=renderResult(view);
  assert.match(html,/Прорыв с востока у штаба\./);
  assert.match(html,/Восточная точка была разрушена\./);
  assert.doesNotMatch(html,/Первый огнемёт удержал улицу/);
});

test('defeat names the gate only when known, without duplicate titles or generic advice',()=>{
  const {renderResult}=load('result.js');
  const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
  const s=createHeadlessSession();
  s.run.wave=3;
  assert.ok(s.action('start-wave').ok);
  s.run.world.base.hp=0;
  s.step(.1);
  const view=s.view();
  const visible=()=>renderResult(view).replace(/<[^>]+>/g,' ');
  assert.match(visible(),/Штаб потерян.*3\/15/);
  assert.equal(visible().match(/3\/15/g)?.length,1);
  assert.match(visible(),/Повторить те же волны/);
  assert.match(visible(),/В ангар/);
  assert.equal(visible().match(/Штаб потерян/g)?.length,1);
  assert.doesNotMatch(visible(),/Штаб не выдержал|другую позицию|из .* ворот|·/);
  view.result.barricadeSlow={enemies:0,seconds:0};
  assert.match(visible(),/Ежи не задержали врагов/);
  Object.assign(view.result.breach,{lane:'west',x:4,y:7});
  assert.match(visible(),/из западных ворот/);
  Object.assign(view.result.breach,{source:{weaponType:'cannon'},damage:14,hpBefore:4});
  assert.match(visible(),/из западных ворот.*14.*4 HP/);
  assert.match(renderResult(view),/data-action="breach"/);
  assert.ok(renderResult(view).indexOf('data-action="breach"')<renderResult(view).indexOf('data-action="retry"'));
  Object.assign(view.result.breach,{source:{weaponType:'charge'},damage:90,hpBefore:74});
  assert.match(visible(),/Таран.*90.*74/);
  assert.doesNotMatch(visible(),/из западных ворот/);
});

test('results show only earned records and achievements despite a trophy hit on every run',()=>{
  const {renderResult}=load('result.js');
  const {createHeadlessSession,enemyFixture}=require('./roguelite-fixtures.cjs');
  const s=createHeadlessSession();
  s.profile.vehicles.push('wheels');
  s.action('hangar');
  assert.ok(s.action('start-run',{vehicle:'wheels'}).ok);
  for(const first of [true,false]){
    const r=s.run,w=r.world;
    r.wave=15;
    r.weapons[w.player.weaponId].source={wave:1,runId:r.id};
    assert.ok(s.action('start-wave').ok);
    w.queue=[];
    w.enemies=[enemyFixture({id:'bb',x:20,y:11,r:.7,type:'boss',hp:1,maxHp:1800,weaponType:'cannon',carrier:false,bossPhase:'pause',phaseTime:2})];
    w.projectiles=[{id:'last',x:19.2,y:11,dx:1,dy:0,speed:20,remaining:4,damage:9,excludeIds:[],
      source:{side:'player',weaponType:'cannon',mountId:'player',weaponId:w.player.weaponId,origin:{x:18,y:11}}}];
    s.step(.1);
    assert.equal(r.result.outcome,'won');
    assert.ok(r.stats.weaponUsage[w.player.weaponId]);
    const html=renderResult(s.view());
    assert.equal(html.includes('Личный рекорд'),first);
    assert.equal(html.includes('Победа на колёсах'),first);
    assert.doesNotMatch(html,/поразила цель|Все 15 волн отбиты/);
    assert.equal(html.match(/15\/15/g)?.length,1);
    if(first)assert.ok(s.action('retry').ok);
  }
});
test('hangar exposes every starting weapon, its lock and the chosen loadout',()=>{
  const {renderHangar}=load('hangar.js');
  const {createHeadlessSession,fullyOpenProfile}=require('./roguelite-fixtures.cjs');
  const view=createHeadlessSession().view();
  const first=renderHangar(view,{});
  assert.equal((first.match(/name="hangar-weapon"/g)||[]).length,4);
  assert.match(first,/name="hangar-weapon" value="cannon" checked/);
  assert.match(first,/name="hangar-weapon" value="tesla" disabled/);
  const chosen=renderHangar({...view,profile:fullyOpenProfile()},{arenaId:'mill-crossing',vehicle:'wheels',weaponType:'tesla'});
  assert.match(chosen,/name="hangar-weapon" value="tesla" checked/);
  assert.match(chosen,/name="vehicle" value="wheels" checked/);
  assert.match(chosen,/64 × 44/);
  assert.doesNotMatch(chosen,/·|→|undefined/);
  const spider=renderHangar(view,{vehicle:'spider',weaponType:'cannon',secondaryWeaponType:'mg'});
  const footer=spider.split('class="hangar-loadout"').at(-1);
  assert.match(footer,/name="hangar-weapon" value="cannon" checked/);
  assert.match(footer,/name="hangar-secondary" value="mg" checked/);
  assert.equal((spider.match(/class="gun-grid"/g)||[]).length,2);
  assert.match(first.split('class="hangar-loadout"').at(-1),/Стартовое орудие.*name="hangar-weapon"/s);
  assert.match(footer,/Паук.*Башня I.*Пушка.*Башня II.*Пулемёт/s);
  assert.match(spider,/Автоогонь.*отпу/);
  assert.doesNotMatch(spider,/бронебойные патроны/);
});

test('preparation movement uses the same field input while paused and menu screens block it', () => {
  assert.equal(typeof model.fieldInputActive,'function');
  const win=new Events(),doc=new Events(),canvas=new Events();
  doc.defaultView=win;canvas.ownerDocument=doc;canvas.getBoundingClientRect=()=>({left:0,top:0,width:280,height:200});
  const view={run:{phase:'prep',paused:false},screen:null};
  const controls=input.createInput({canvas,arena:()=>({width:28,height:20}),active:()=>model.fieldInputActive(view),onPause:()=>{}});
  doc.emit('keydown',{code:'KeyD'});
  assert.equal(controls.getInput().x,1);
  view.run.paused=true;assert.equal(controls.getInput().x,0);
  view.run.paused=false;view.screen='hangar';assert.equal(controls.getInput().x,0);
  view.screen=null;controls.clear();
  doc.emit('keydown',{code:'KeyD',target:{tagName:'BUTTON'}});assert.equal(controls.getInput().x,0);
  doc.emit('keydown',{code:'KeyW'});assert.equal(controls.getInput().y,-1);
  controls.destroy();
});

test('heavy breach warning follows the actual target and its remaining warning time', () => {
  const {breachWarnings,signalText}=require('../experiments/tank-roguelite/src/ui/signals.js');
  assert.equal(typeof breachWarnings,'function');
  const view={run:{phase:'battle',wave:4,world:{player:{respawn:0},enemies:[{id:'heavy-1',type:'heavy',x:3,y:4,breach:{targetId:'wall-1',time:.6}}],wrecks:[],emplacements:[{id:'wall-1',kind:'barricade',x:5,y:7,r:.5,hp:80}]}}};
  const warnings=breachWarnings(view);
  assert.equal(warnings.length,1);
  assert.equal(warnings[0].targetId,'wall-1');assert.equal(warnings[0].targetX,5);assert.equal(warnings[0].targetY,7);
  assert.equal(warnings[0].seconds,.6);assert.ok(Math.abs(warnings[0].progress-1/3)<1e-8);
  assert.match(signalText(view).join(' '),/ПРОЛОМ.*0,6 с.*преград/);
  view.run.world.emplacements[0].hp=0;assert.deepEqual(breachWarnings(view),[]);
});

test('stationary sectors appear only while preparing and previewing construction', () => {
  assert.equal(typeof model.visibleSectors,'function');
  const sectors=[{id:'point-1',points:[{x:3,y:4},{x:5,y:6}]}];
  const view={run:{phase:'battle',wave:6},sectors,futureAttack:{wave:7}};
  assert.deepEqual(model.visibleSectors(view,null),[]);
  assert.equal(model.visibleSectors({...view,run:{phase:'prep',wave:6}},null),sectors);
  assert.deepEqual(model.visibleSectors({...view,futureAttack:null},null),[]);
  const preview={ok:true,sectors:[{id:'new-point',points:[]}]};
  assert.equal(model.visibleSectors({...view,run:{phase:'prep',wave:6}},preview),preview.sectors);
  assert.deepEqual(model.visibleSectors({...view,run:{phase:'result',wave:6}},null),[]);
});

test('weapon upgrade card names its exact recipient and current installation', () => {
  const {renderChoices}=require('../experiments/tank-roguelite/src/ui/choices.js');
  const view={run:{wave:4,choices:{},upgradeChosen:false,weapons:{'run:weapon:2':{id:'run:weapon:2',type:'flame',location:{kind:'point',id:'point-1'}}}},scoutChoices:[],upgradeOffers:[{id:'range',title:'Дальний огонь',description:'Дальность +25%',targetLabel:'Орудие',connectionCost:0,weaponId:'run:weapon:2',available:true,disabledReason:null}]};
  const html=renderChoices(view);
  assert.match(html,/Огнемёт/);assert.match(html,/weapon:2/);assert.match(html,/Турель/);
  assert.match(html,/data-weapon="run:weapon:2"/);
});

test('training controls follow the real battle and completion stages', () => {
  const {renderOnboarding}=require('../experiments/tank-roguelite/src/ui/onboarding.js');
  const view={run:{mode:'training',phase:'deployment'},tutorial:{step:1,title:'Первый бой',text:'Защитите штаб.',canStart:true,canContinue:false,complete:false}};
  let html=renderOnboarding(view);
  assert.match(html,/data-action="start-wave"/);assert.doesNotMatch(html,/data-action="training-next"/);
  assert.match(html,/data-action="training-exit"/);
  view.run.phase='prep';view.tutorial={step:1,title:'Первый бой пройден',text:'Продолжите.',canStart:false,canContinue:true,complete:false};
  html=renderOnboarding(view);assert.match(html,/data-action="training-next"/);assert.doesNotMatch(html,/data-action="start-wave"/);
  view.tutorial={step:2,title:'Проверка точки',text:'Отразите третью волну.',canStart:true,canContinue:false,complete:false};
  html=renderOnboarding(view);assert.match(html,/data-action="start-wave"/);assert.doesNotMatch(html,/data-action="training-next"/);
  view.tutorial={step:2,title:'Готово',text:'Учебные бои завершены.',canStart:false,canContinue:false,complete:true};
  html=renderOnboarding(view);assert.match(html,/data-action="training-exit"/);assert.doesNotMatch(html,/data-action="start-wave"|data-action="training-next"/);
});

test('a lost training battle can return to the saved normal run', () => {
  const {renderResult}=require('../experiments/tank-roguelite/src/ui/result.js');
  const view={run:{id:3,mode:'training',seed:1,vehicle:'tracks'},arena:{name:'Два двора'},profile:{vehicles:['tracks']},result:{outcome:'lost',wave:2,battleTime:70,kills:5,unlocks:[],highlight:'',breach:{description:'Учебный штаб потерян.'},lastPoint:''}};
  assert.match(renderResult(view),/data-action="training-exit"/);
});

test('a removed upgrade recipient renders a disabled card without a stale weapon command', () => {
  const {renderChoices}=require('../experiments/tank-roguelite/src/ui/choices.js');
  const view={run:{wave:4,choices:{},upgradeChosen:false,weapons:{flame:{id:'flame',type:'flame',location:{kind:'tank'}}}},scoutChoices:[],upgradeOffers:[{id:'opening-shot',title:'Первый удар',description:'Сильнее первый выстрел.',targetLabel:'Орудие',connectionCost:0,weaponId:'removed-starter',available:true,disabledReason:null}]};
  const html=renderChoices(view);
  assert.match(html,/Орудие недоступно/);
  assert.match(html,/data-upgrade="opening-shot" disabled/);
  assert.doesNotMatch(html,/data-weapon="removed-starter"/);
});

test('a derived weapon offer without eligible instances stays visibly unavailable', () => {
  const {renderChoices}=require('../experiments/tank-roguelite/src/ui/choices.js');
  const view={run:{wave:4,choices:{},upgradeChosen:false,weapons:{}},scoutChoices:[],upgradeOffers:[{id:'range',title:'Дальний огонь',description:'Дальность +25%',targetLabel:'Орудие',connectionCost:0,weaponId:null,available:false,disabledReason:'weapon-unavailable'}]};
  const html=renderChoices(view);
  assert.match(html,/data-upgrade="range" disabled/);
  assert.match(html,/<small>Нет подходящих орудий<\/small>/);
  assert.doesNotMatch(html,/Выберите другой экземпляр/);
  assert.doesNotMatch(html,/data-weapon=/);
});

test('defeat marker preserves the lethal origin after the attacker has left the field', () => {
  assert.equal(typeof model.breachMarker,'function');
  const view={run:{phase:'result',world:{base:{x:14,y:10},enemies:[]}},result:{outcome:'lost',breach:{x:9,y:3,description:'Прорыв с севера.'}}};
  assert.deepEqual(model.breachMarker(view),{x:9,y:3,targetX:14,targetY:10,label:'Прорыв'});
  assert.equal(model.breachMarker({...view,run:{...view.run,phase:'battle'}}),null);
  assert.equal(model.breachMarker({...view,result:{outcome:'won',breach:null}}),null);
  assert.equal(model.breachMarker({...view,result:{outcome:'lost',breach:{description:'Источник неизвестен.'}}}),null);
});

function canvasRecorder(){
  const commands=[],ctx={measureText(text){return {width:text.length*.16};}};
  for(const name of ['save','restore','translate','rotate','scale','setTransform','fillRect','strokeRect','beginPath','closePath','moveTo','lineTo','stroke','fill','rect','clip','arc','setLineDash','fillText'])ctx[name]=(...args)=>{for(const value of args)if(typeof value==='number')assert.ok(Number.isFinite(value),`${name} receives finite coordinates`);commands.push([name,...args]);};
  const canvas={width:0,height:0,ownerDocument:{defaultView:{devicePixelRatio:2}},getBoundingClientRect:()=>({left:0,top:0,width:840,height:600}),getContext(type){assert.equal(type,'2d');return ctx;}};
  return {canvas,commands};
}
function renderFixture(mode,phase){
  const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
  const {createWeapon}=require('../experiments/tank-roguelite/src/domain/run/equipment.js');
  const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
  const run=createRun({id:91,mode,seed:1,arenaId:'fork',vehicle:mode==='training'?'wheels':'tracks',weaponType:'cannon'});
  run.phase=phase;
  const pointWeapon=createWeapon(run,'flame',{kind:'point',id:'point-1'}),baseWeapon=createWeapon(run,'tesla',{kind:'base'});
  run.world.base.weaponId=baseWeapon.id;
  run.world.wrecks=[{id:'heavy-body',kind:'wreck',type:'heavy',x:6,y:12,r:.45,hp:50,maxHp:75,expiresAfterWave:7}];
  run.world.emplacements=[{id:'point-1',kind:'point',side:'player',x:7,y:8,r:.45,hp:80,maxHp:100,weaponId:pointWeapon.id,angle:0},{id:'barrier-1',kind:'barricade',side:'player',x:10,y:12,r:.45,hp:90,maxHp:140}];
  run.world.mines=[{id:'mine-1',kind:'mine',x:20,y:9,r:.3,charges:3}];
  const path=[{lane:'west',points:[{x:1.5,y:9.5},{x:7,y:9.5}],decision:'open'}],sectors=[{id:'point-1',points:[{x:7,y:8},{x:10,y:8},{x:9,y:11}]}];
  const view={run,arena:ARENAS.fork,paths:path,sectors,futurePaths:[],futureAttack:null,result:null};
  if(phase==='deployment')run.world.enemies=[{id:'target',kind:'target',x:17,y:12,r:.4,hp:100,maxHp:100,alive:true}];
  if(phase==='battle'){
    run.wave=6;run.paused=mode==='training';
    run.world.enemies=[{id:'heavy',kind:'enemy',side:'enemy',type:'heavy',weaponType:'flame',carrier:true,x:10,y:11,r:.45,hp:70,maxHp:125,alive:true,angle:0,bodyAngle:0,breach:{targetId:'barrier-1',time:.6},stuckTime:4},{id:'boss',kind:'enemy',side:'enemy',type:'boss',weaponType:'cannon',x:14,y:4,r:.85,hp:600,maxHp:620,alive:true,angle:1.5,bodyAngle:1.5,bossPhase:'warning',chargeStart:{x:14,y:4},chargeEnd:{x:14,y:8}}];
    run.world.projectiles=[{x:9,y:9,source:{side:'player'}}];
    run.world.effects=[{kind:'flame',x:7,y:8,angle:0,range:3,coneAngle:.6,side:'player',ttl:.14},{kind:'tesla',x:14,y:10,endX:17,endY:10,side:'player',ttl:.2},{kind:'hit',x:9,y:8,side:'enemy',ttl:.1},{kind:'mine',x:20,y:9,ttl:.3}];
    view.futureAttack={wave:7,groups:[{lane:'east'}]};view.futurePaths=[{lane:'east',points:[{x:26,y:9.5},{x:20,y:9.5}],decision:'open'}];
  }
  return view;
}
for(const mode of ['run','training','diagnostic'])test(`Canvas integrates deployment, preparation, battle and both results in ${mode} mode`,()=>{
  const {drawBoard}=require('../experiments/tank-roguelite/src/ui/board.js');
  for(const phase of ['deployment','prep','battle','result']){
    const view=renderFixture(mode,phase),{canvas,commands}=canvasRecorder();
    const options={selectedId:'heavy-body',selectedWeapon:view.run.world.player.weaponId};
    if(phase==='prep')options.preview={ok:true,state:JSON.parse(JSON.stringify(view.run)),paths:view.paths,sectors:view.sectors};
    if(phase==='result'){view.run.world.enemies=[];view.result={outcome:'lost',breach:{x:9,y:3,description:'Прорыв с севера.'}};}
    assert.doesNotThrow(()=>drawBoard(canvas,view,options));
    const clip=commands.findIndex(([op])=>op==='clip');
    assert.deepEqual(commands[clip-1],['rect',0,0,view.arena.width,view.arena.height]);
    assert.equal(commands.at(-1)[0],'restore');
    assert.ok(commands.some(command=>command[0]==='fillRect'));
    if(phase==='result'){
      assert.ok(commands.some(command=>command[0]==='fillText'&&command[1]==='Прорыв'));
      assert.ok(commands.some(command=>command[0]==='lineTo'&&command[1]===view.arena.base.x&&command[2]===view.arena.base.y));
      view.result={outcome:'won',breach:null};const won=canvasRecorder();
      assert.doesNotThrow(()=>drawBoard(won.canvas,view,options));
      assert.ok(!won.commands.some(command=>command[0]==='fillText'&&command[1]==='Прорыв'));
    }
  }
});

test('a short click survives until one simulation frame and can be cancelled',()=>{
  const win=new Events(),doc=new Events(),canvas=new Events();
  doc.defaultView=win;canvas.ownerDocument=doc;
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:280,height:200});
  const controls=input.createInput({canvas,arena:()=>({width:28,height:20}),active:()=>true,onPause(){}});
  function tap(){
    canvas.emit('pointerdown',{button:0,clientX:140,clientY:120});
    win.emit('pointerup');
  }
  tap();assert.equal(controls.getInput().fire,true);
  assert.equal(controls.getInput().fire,false);
  tap();win.emit('blur');assert.equal(controls.getInput().fire,false);
  controls.destroy();
});
test('P can resume after the pause button takes focus',()=>{
  const win=new Events(),doc=new Events(),canvas=new Events();
  doc.defaultView=win;canvas.ownerDocument=doc;
  let toggled=false;
  const controls=input.createInput({canvas,arena:()=>({width:28,height:20}),active:()=>false,onPause(){toggled=true;}});
  doc.emit('keydown',{code:'KeyP',target:{tagName:'BUTTON'}});
  assert.equal(toggled,true);
  controls.destroy();
});
test('a second Enter after a keyboard purchase cannot start the wave when focus returns to the field',()=>{
  const win=new Events(),doc=new Events(),canvas=new Events();
  doc.defaultView=win;canvas.ownerDocument=doc;
  let starts=0;
  const controls=input.createInput({canvas,arena:()=>({width:30,height:22}),active:()=>true,onStart(){starts++;return true;}});
  const button={tagName:'BUTTON'};
  doc.activeElement=canvas;
  doc.emit('keydown',{code:'Enter',timeStamp:10});
  assert.equal(starts,1,'the initial field shortcut is available');
  controls.afterWorkshop({detail:0,timeStamp:1000});
  doc.emit('keydown',{code:'Enter',timeStamp:1133});
  doc.emit('keydown',{code:'NumpadEnter',timeStamp:1200});
  assert.equal(starts,1);
  doc.emit('keydown',{code:'Enter',timeStamp:1210,target:button,preventDefault:()=>assert.fail('explicit button activation must remain available')});
  doc.emit('keydown',{code:'NumpadEnter',timeStamp:1500,repeat:true});
  assert.equal(starts,1,'holding the purchase key never starts a wave');
  doc.emit('keydown',{code:'NumpadEnter',timeStamp:1510});
  assert.equal(starts,2);
  controls.afterWorkshop({detail:1,timeStamp:1600});
  doc.emit('keydown',{code:'Enter',timeStamp:1650});
  assert.equal(starts,3,'a pointer purchase does not delay keyboard input');
  controls.destroy();
});
test('movement works after leaving a map button focused, while a select keeps its arrow keys',()=>{
  const win=new Events(),doc=new Events(),canvas=new Events();
  doc.defaultView=win;canvas.ownerDocument=doc;
  const controls=input.createInput({canvas,arena:()=>({width:28,height:20}),active:()=>true,onPause(){}});
  doc.emit('keydown',{code:'KeyW',target:{tagName:'BUTTON',dataset:{object:'player'}}});
  doc.emit('keydown',{code:'ArrowRight',target:{tagName:'SELECT'}});
  const axes=controls.getInput();
  assert.equal(axes.y,-1);
  assert.equal(axes.x,0);
  controls.destroy();
});

test('mine placement and inspection show both contact distances even before the final wave',()=>{
  const {drawBoard}=require('../experiments/tank-roguelite/src/ui/board.js');
  const {DEFENSES}=require('../experiments/tank-roguelite/src/content/economy.js');
  const {ENEMIES}=require('../experiments/tank-roguelite/src/content/vehicles.js');
  const view=renderFixture('run','prep');
  const body=view.run.world.wrecks[0];
  body.type='medium';
  const state=structuredClone(view.run);
  state.world.wrecks=[];
  const mine={id:'mine',kind:'mine',x:body.x,y:body.y,...DEFENSES.mine};
  state.world.mines.push(mine);
  for(const wave of [7,8]){
    view.run.wave=state.wave=wave;
    for(const action of ['place','inspect','hover-remove']){
      const {canvas,commands}=canvasRecorder();
      if(action==='place')drawBoard(canvas,view,{preview:{ok:true,state,paths:[],sectors:[]},command:{type:'build',kind:'mine',wreckId:body.id}});
      else if(action==='inspect')drawBoard(canvas,{...view,run:state},{selectedId:mine.id});
      else{
        const after=structuredClone(state);after.world.mines.pop();
        drawBoard(canvas,{...view,run:state},{selectedId:mine.id,preview:{ok:true,state:after,paths:[],sectors:[]},command:{type:'dismantle',pointId:mine.id}});
      }
      const hasRing=r=>commands.some(([op,x,y,radius])=>op==='arc'&&x===body.x&&y===body.y&&radius===mine.r+r);
      assert.ok(hasRing(ENEMIES.medium.r));
      assert.ok(hasRing(ENEMIES.boss.r));
    }
  }
});


test('painted gate footprints match the physical entry zones on every arena',()=>{
 const {ARENAS}=require('../experiments/tank-roguelite/src/content/arenas.js');
 const {createRun}=require('../experiments/tank-roguelite/src/domain/run/state.js');
 const {drawBoard}=require('../experiments/tank-roguelite/src/ui/board.js');
 for(const arena of Object.values(ARENAS)){
  const run=createRun({id:1,arenaId:arena.id}),{canvas,commands}=canvasRecorder();
  drawBoard(canvas,{run,arena,paths:[],sectors:[],futurePaths:[],futureAttack:null});
  for(const [lane,g] of Object.entries(arena.gates)){
   const start=commands.findIndex(([op,x,y])=>op==='translate'&&x===g.x&&y===g.y);
   assert.ok(start>=0,`${arena.id} ${lane} gate is painted`);
   const scale=commands[start+2];
   assert.equal(scale[0],'scale');
   const [w,h]=lane==='north'?[g.h,g.w]:[g.w,g.h];
   assert.deepEqual([scale[1]*2,scale[2]*3],[w,h],`${arena.id} ${lane} marking matches gate data`);
  }
 }
});
