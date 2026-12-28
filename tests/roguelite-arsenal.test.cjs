'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeRun, makeGeometry, enemy, advance } = require('./roguelite-battle-utils.cjs');
const { fireWeapon, weaponStats, stepProjectiles, applyDamage, aimPreview } = require('../experiments/tank-roguelite/src/domain/battle/weapons.js');

function setup(type, upgrades = []) {
  const run = makeRun(), player = run.world.player, geometry = makeGeometry();
  const gun = run.weapons[player.weaponId];
  Object.assign(gun, { type, upgrades });
  const victim = enemy({ x: 5, hp: 200, maxHp: 200, speed: 0 });
  run.world.enemies.push(victim);
  const events = [], emit = (type, detail) => events.push({type, ...detail});
  const fire = () => fireWeapon(run, player, victim, geometry, emit);
  const wait = (seconds, input) => advance(run, seconds, geometry, input, events);
  return { run, player, gun, geometry, victim, events, emit, fire, wait };
}

test('MG tracks visible targets without input, stops at cover and does not turn the cursor', () => {
  const { run, player, victim, geometry, wait, events } = setup('mg');
  player.angle = Math.PI;
  geometry.arena.walls.push({ id: 'wall', x: 3.5, y: 2, w: .4, h: 1 });
  wait(.2);
  assert.equal(run.stats.shots, 0);
  geometry.arena.walls = [];
  wait(.5);
  assert.equal(events.filter(e => e.type === 'shot').length, 5);
  assert.ok(victim.hp < 200);
  assert.equal(player.angle, Math.PI);
  assert.equal(aimPreview(run, player, geometry).kind, 'enemy');
  victim.x = 10;
  wait(.2);
  assert.equal(run.stats.shots, 5);
});

test('the two barrels share the manual aim but fire and reload independently', () => {
  const { run, player, victim, events, wait } = setup('cannon');
  run.weapons.second = { id: 'second', type: 'tesla', upgrades: [] };
  player.secondaryWeaponId = 'second';
  wait(1.4, {fire: true, aimX: victim.x, aimY: victim.y});
  const shots = events.filter(e => e.type === 'shot');
  assert.equal(shots.filter(e => e.weaponId === player.weaponId).length, 4);
  assert.equal(shots.filter(e => e.weaponId === 'second').length, 3);
  assert.equal(run.weapons.second.charges, 0);
  assert.ok(player.secondaryCooldown > player.cooldown);
  assert.equal(player.angle, player.secondaryAngle);
  assert.ok(shots.every(e => e.mountId === player.id));
});

test('MG twin launches two projectiles, cooling accelerates both and piercing cancels heavy armour', () => {
  function volley(upgrades, type) {
    const { run, player, geometry, victim, fire, emit } = setup('mg', upgrades);
    victim.type = type;
    assert.ok(fire());
    const count = run.world.projectiles.length;
    stepProjectiles(run, .25, geometry, emit);
    return {count, damage: 200 - victim.hp, cooldown: player.cooldown};
  }
  const light = volley([], 'light'), heavy = volley([], 'heavy');
  const pair = volley(['twin', 'cooling'], 'light'), pierced = volley(['piercing'], 'heavy');
  assert.equal(light.count, 1);
  assert.equal(heavy.damage, light.damage / 2);
  assert.ok(pierced.damage > light.damage);
  assert.equal(pair.count, 2);
  assert.ok(pair.damage > light.damage && pair.cooldown < light.cooldown);
});

test('cumulative shells hit only medium and heavy tanks harder, loader and range follow the weapon', () => {
  for (const type of ['light', 'medium', 'heavy', 'sapper']) {
    const {run, player, victim, fire, geometry, emit} = setup('cannon', ['cumulative', 'loader', 'range']);
    victim.type = type; victim.x = 11;
    assert.equal(weaponStats(run, player).range, 10);
    fire(); stepProjectiles(run, .6, geometry, emit);
    assert.ok(player.cooldown < .42);
    assert.equal(200 - victim.hp, type === 'medium' || type === 'heavy' ? 33 : 24);
  }
});

test('only an explicitly equipped HQ or point gets a built-in MG and optics stack with weapon range', () => {
  const {run, player, gun} = setup('mg', ['range']);
  const {base} = run.world;
  assert.equal(weaponStats(run, base), null);
  base.builtin = true;
  const builtin = weaponStats(run, base);
  assert.ok(builtin.damage < weaponStats(run, player).damage && builtin.cooldown > weaponStats(run, player).cooldown);
  assert.equal(weaponStats(run, {kind:'player', builtin:true}), null);
  base.upgrades = ['base-optics'];
  assert.equal(weaponStats(run, base).range, builtin.range * 1.15);
  base.weaponId = gun.id;
  assert.equal(weaponStats(run, base).range, weaponStats(run, player).range * 1.15);
});

test('each flame victim burns on whole seconds, further pulses refresh duration without stacking or delaying a tick', () => {
  const {run, victim, fire, wait, events} = setup('flame');
  const rear = enemy({id:'rear', x:5.7, speed:0});
  run.world.enemies.push(rear);
  fire(); wait(.5); fire();
  const hp = victim.hp;
  wait(.45);
  assert.equal(victim.hp, hp);
  run.paused = true;
  wait(5);
  assert.equal(victim.hp, hp);
  run.paused = false;
  wait(.05);
  assert.equal(victim.hp, hp - 20);
  wait(3);
  assert.equal(victim.hp, hp - 60);
  assert.equal(events.filter(e => e.type === 'weapon-hit' && e.damage === 20).length, 3);
  assert.equal(rear.hp, 80);
});

test('sticky flame gives five ticks and mini-boss kills keep the original source', () => {
  const {player, victim, fire, wait, events} = setup('flame', ['sticky']);
  victim.miniBoss = true;
  victim.hp = 60;
  fire();
  wait(4);
  assert.equal(victim.hp, 10);
  wait(1);
  const kill = events.find(e => e.type === 'enemy-killed');
  assert.equal(kill.miniBoss, true);
  assert.equal(kill.source.weaponId, player.weaponId);
  assert.equal(events.filter(e => e.type === 'enemy-killed').length, 1);
});

test('napalm burns a new entrant once and expires after three seconds, without travelling through walls', () => {
  const {run, victim, geometry, fire, wait} = setup('flame', ['napalm']);
  geometry.arena.walls.push({id:'wall', x:4, y:2, w:.3, h:4});
  fire(); wait(.5);
  assert.equal(victim.hp, 200);
  assert.ok(!victim.burn);
  victim.x = 3.3;
  wait(1.2);
  assert.equal(victim.hp, 180);
  wait(1.3);
  assert.equal(run.world.napalm.length, 0);
  assert.equal(victim.hp, 180);
});

test('Tesla pierces a column, stuns each victim on its third hit for two seconds and reloads on empty', () => {
  const {run, player, victim, gun, geometry, fire, wait} = setup('tesla');
  player.x = 3.5; // the second tank is on the new range boundary
  const rear = enemy({id:'also', x:7, speed:0, hp:200, maxHp:200});
  const side = enemy({id:'side', x:5, y:3.5, speed:0});
  run.world.enemies.push(rear, side);
  fire(); wait(.45); fire(); wait(.45); fire();
  assert.equal(gun.charges, 0);
  assert.equal(rear.hp, victim.hp);
  assert.equal(side.hp, 80);
  assert.equal(victim.stun, 2);
  assert.equal(rear.stun, 2);
  assert.equal(aimPreview(run, player, geometry).ready, 0);
  victim.speed = 1;
  wait(.9);
  assert.equal(fire(), false);
  wait(.1);
  assert.equal(gun.charges, 3);
  assert.equal(victim.x, 5);
  wait(1.1);
  assert.ok(!victim.stun && victim.x !== 5);
});

test('Tesla charge upgrades trade ammunition for power, and a secondary arc hits once for 20%', () => {
  const {run, player, victim, fire} = setup('tesla', ['battery', 'capacitor', 'chain', 'overcharge']);
  const spec = weaponStats(run, player);
  assert.equal(spec.capacity, 4);
  assert.equal(spec.reload, .7);
  assert.equal(spec.damage, 28);
  const side = enemy({id:'side', x:5, y:3.5});
  run.world.enemies.push(side);
  fire();
  assert.ok(Math.abs((200 - victim.hp) * .2 - (80 - side.hp)) < 1e-8);
  assert.ok(!side.stun);
});

test('the HQ and player shields absorb one shot independently and recharge only during battle', () => {
  const {run, player, geometry, emit, wait} = setup('cannon');
  const {base} = run.world;
  run.upgrades.push('shield');
  base.upgrades = ['base-shield'];
  const hit = (who, weaponType) => applyDamage(run, who, 5, {side:'enemy', weaponType}, geometry, emit);
  assert.equal(hit(player, 'charge'), 5);
  assert.equal(hit(player, 'boss-mine'), 5);
  assert.equal(hit(base, 'tesla'), 0);
  assert.equal(hit(player, 'cannon'), 0);
  assert.equal(hit(player, 'flame'), 5);
  run.phase = 'prep';
  wait(3);
  run.phase = 'battle';
  wait(9);
  assert.equal(hit(base, 'cannon'), 5);
  wait(1);
  assert.equal(hit(player, 'cannon'), 0);
  assert.equal(hit(base, 'cannon'), 0);
});

test('a continuous upgraded Tesla stream delays a boss charge but cannot keep the boss stunned', () => {
  const {run, player, victim: boss, wait, events} = setup('tesla', ['battery', 'capacitor']);
  run.wave = 15;
  Object.assign(player, { x:7.4, y:12, angle:Math.PI });
  Object.assign(boss, { type:'boss', x:4, y:12, bodyAngle:0, angle:0, r:.7,
    hp:1800, maxHp:1800, cooldown:1, firedBeforeRam:true });
  const input = { fire:true, aimX:4, aimY:12 };
  wait(1, input);
  assert.ok(boss.stun > 1.8);
  assert.equal(boss.bossPhase, 'warning');
  wait(5.2, input);
  assert.ok(events.some(e => e.type === 'boss-charge'));
  assert.ok(events.some(e => e.type === 'weapon-hit' && e.weaponType === 'charge' && e.targetId === 'player'));
});

test('training can burn enemies but enemy carriers still use their original flame and chain attacks', () => {
  const {run, player, victim, geometry, fire, wait, emit} = setup('flame');
  run.phase = 'deployment';
  run.mode = 'training';
  fire();
  wait(1);
  assert.equal(victim.hp, 170);
  run.phase = 'battle';
  Object.assign(victim, {weaponType:'flame', cooldown:0});
  fireWeapon(run, victim, player, geometry, emit);
  assert.equal(player.hp, 81);
  assert.ok(!player.burn);
  Object.assign(victim, {weaponType:'tesla', cooldown:0});
  const point = {kind:'point', side:'player', id:'second', x:2, y:4, r:.45, hp:50};
  run.world.emplacements.push(point);
  fireWeapon(run, victim, player, geometry, emit);
  assert.equal(player.hp, 59);
  assert.equal(point.hp, 50 - 22 * .85);
  assert.equal(victim.cooldown, 1.15);
});

test('a second MG independently tracks an enemy, then joins the primary barrel on manual fire', () => {
  const {run, player, victim, wait, events} = setup('cannon');
  run.weapons.second = { id:'second', type:'mg', upgrades:[] };
  player.secondaryWeaponId = 'second';
  victim.x = 2;
  victim.y = 5;
  wait(.2);
  assert.ok(events.some(e => e.type === 'shot' && e.weaponId === 'second'));
  assert.equal(player.angle, 0);
  assert.equal(player.secondaryAngle, Math.PI / 2);
  wait(.1, {fire:true, aimX:10, aimY:2});
  assert.equal(player.secondaryAngle, player.angle);
  assert.ok(events.some(e => e.type === 'shot' && e.weaponId === player.weaponId));
});

test('an off-board hull is neither an area target nor a Tesla relay until it reaches the gate', () => {
  for (const type of ['tesla', 'flame']) {
    const {run, player, victim, geometry, fire} = setup(type, type === 'tesla' ? ['chain'] : []);
    geometry.onBoard = (x, y) => x >= 0 && y >= 0;
    Object.assign(victim, { x:-.6, entry:{axis:'x', sign:1} });
    player.angle = Math.PI;
    assert.notEqual(aimPreview(run, player, geometry).kind, 'enemy');
    fire();
    assert.equal(victim.hp, 200);
    assert.ok(!victim.burn);
    if (type === 'tesla') {
      const relay = enemy({id:'relay', x:.9, y:2});
      run.world.enemies.push(relay);
      player.cooldown = 0;
      fire();
      assert.equal(relay.hp, 60);
      assert.equal(victim.hp, 200);
    }
  }
});
test('HQ shield absorbs a ram and cannot absorb the shell that follows it',()=>{
  const {run,geometry,emit}=setup('cannon'),base=run.world.base;
  base.upgrades=['base-shield'];
  const attack=weaponType=>applyDamage(run,base,90,{side:'enemy',weaponType},geometry,emit);
  assert.equal(attack('charge'),0);
  assert.equal(base.hp,170);assert.equal(base.shieldCooldown,10);
  assert.equal(attack('cannon'),90);assert.equal(base.hp,80);
});
test('two stock Tesla batteries stop a fresh heavy but still need a finishing shot',()=>{
  const {run, player, victim, wait} = setup('tesla');
  const {ENEMIES}=require('../experiments/tank-roguelite/src/content/vehicles.js');
  Object.assign(victim,{type:'heavy',hp:ENEMIES.heavy.maxHp,maxHp:ENEMIES.heavy.maxHp});
  run.vehicle='spider';
  run.weapons.second={id:'second',type:'tesla',upgrades:[]};
  player.secondaryWeaponId='second';
  wait(1,{fire:true,aimX:victim.x,aimY:victim.y});
  assert.equal(victim.hp,5);
  assert.ok(victim.stun>1.8);
  wait(1,{fire:true,aimX:victim.x,aimY:victim.y});
  assert.equal(victim.hp,0);
});
test('boss shot warnings distinguish the two shields and hide a false lethal HQ warning',()=>{
  const {signalText,drawBattleSignals}=require('../experiments/tank-roguelite/src/ui/signals.js');
  const {run,player,victim}=setup('cannon'),{base}=run.world;
  run.upgrades.push('shield');base.upgrades=['base-shield'];base.hp=player.hp=10;
  const view={run,arena:{width:32,height:16}};
  victim.type='boss';victim.gunLock={behind:'base',intercept:true,end:{x:base.x,y:base.y}};
  const labels=[];
  const ctx=new Proxy({measureText:t=>({width:t.length*.2}),fillText:t=>labels.push(t)},{get:(o,k)=>o[k]||(()=>{})});
  for(const intercept of [true,false]){
    victim.gunLock.intercept=intercept;
    assert.doesNotMatch(signalText(view).join(' '),/погибнет|падёт|потеряет/);
    drawBattleSignals(ctx,view);
    assert.ok(!labels.some(l=>l.includes('штаб падёт')||l.includes('под ударом')));
  }
  victim.gunLock.intercept=true;base.shieldCooldown=4;
  assert.match(signalText(view)[0],/Щит танка/i);
  assert.match(signalText(view)[0],/без прикрытия/i);
  drawBattleSignals(ctx,view);
  assert.ok(labels.some(l=>l.includes('штаб падёт')));
  player.shieldCooldown=5;
  assert.match(signalText(view)[0],/погибнет/);
});

test('all friendly Tesla mounts reach 3.5 cells, short of flame, while carriers keep their long pulse', () => {
  const { run, player, victim, gun, geometry, fire } = setup('tesla');
  const { WEAPONS } = require('../experiments/tank-roguelite/src/content/weapons.js');
  assert.equal(WEAPONS.flame.range, 3.8);
  assert.equal(weaponStats(run, player).range, 3.5);
  gun.source = {wave:4, enemyId:'carrier'};
  for (const kind of ['base','point','player']) {
    assert.equal(weaponStats(run,{kind,weaponId:gun.id}).range, 3.5);
  }
  Object.assign(victim,{type:'heavy',weaponType:'tesla',carrier:true,x:player.x+3.501});
  assert.equal(weaponStats(run,victim).range,6.5);
  assert.notEqual(aimPreview(run,player,geometry).kind,'enemy');
  fire();
  assert.equal(victim.hp,200);
  player.cooldown=0;
  victim.x=player.x+3.5;
  assert.equal(aimPreview(run,player,geometry).kind,'enemy');
  fire();
  assert.equal(victim.hp,180);
});
