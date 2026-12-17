'use strict';

const {createHeadlessSession, fullyOpenProfile} = require('../tests/roguelite-fixtures.cjs');
const {createProfileStore} = require('../experiments/tank-roguelite/src/adapters/profile-store.js');
const {planWave} = require('../experiments/tank-roguelite/src/domain/run/waves.js');
const {createPolicy,keyboardInput}=require('./roguelite-scenes.cjs');
const {movement} = require('../experiments/tank-roguelite/src/ui/input.js');

// A playable route through the first three waves. Only hangar, workshop and
// player inputs may change the session. Re-evaluate the cursor every 100 ms.
function runOpening({arenaId, seed, vehicle, weaponType}) {
  const store = createProfileStore(null);
  store.save(fullyOpenProfile());
  const session = createHeadlessSession({arenaId, seed, store});
  function action(type, payload) {
    const result = session.action(type, payload);
    if (!result.ok) throw new Error(type + ': ' + result.reason);
  }
  action('hangar');
  action('start-run', {arenaId, seed, vehicle, weaponType});
  const world = () => session.run.world;
  const player = () => world().player;
  const lane = planWave({...session.run,wave:2}).queue[0].lane;
  const report = {arenaId, seed, lane, vehicle, weaponType, waves: [], trophies: 0};
  const starter = player().weaponId;
  const flame = weaponType === 'flame';
  const geometry = session.simulation.geometry;
  const {base} = geometry.arena;
  const policy=createPolicy(session);
  const keys = Object.fromEntries(['', 'W', 'A', 'S', 'D', 'WA', 'WD', 'SA', 'SD'].map(k => [k, movement(new Set(k ? [...k].map(ch=>'Key'+ch) : []))]));
  function step(key = '', target, fire = false, dt = .1) {
    session.step(dt, {...(typeof key==='string'?keys[key]:key), aimX: target?.x, aimY: target?.y, fire});
    for (const e of session.drainEvents()) {
      if (e.type === 'trophy-secured') report.trophies++;
      if (e.type === 'weapon-hit' && e.targetId === 'player') report.waves.at(-1).minHp -= e.damage;
      if (e.type === 'enemy-killed' && e.carrier) {
        report.carrier = {playerHp: player().hp, byPlayer: e.source.mountId === player().id, hull: !!e.wreck};
      }
    }
  }
  function drive(axis, goal) {
    const dir = Math.sign(goal - player()[axis]);
    const key = axis === 'x' ? (dir > 0 ? 'D' : 'A') : (dir > 0 ? 'S' : 'W');
    for (let i = 0; i < 180 && dir * (goal - player()[axis]) > .065; i++) step(key, null, false, .05);
    step();
    if (Math.abs(player()[axis] - goal) > .35) throw new Error('Blocked staging route: ' + axis + '=' + goal);
  }
  // With two live approaches, leave a shell's path instead of trying to
  // face both guns. Only issue a legal direction with room for the hull.
  function avoid(input){
    const p=player();
    for(const shot of world().projectiles){
      if(shot.source.side!=='enemy')continue;
      const dx=p.x-shot.x,dy=p.y-shot.y;
      const along=dx*shot.dx+dy*shot.dy, across=dy*shot.dx-dx*shot.dy;
      if(along<0 || along>Math.min(shot.remaining,shot.speed*.6) || Math.abs(across)>p.r+.15)continue;
      const sign=across>=0?1:-1;
      const lateral={x:-sign*shot.dy,y:sign*shot.dx};
      return keyboardInput(session,{...input,...lateral});
    }
    return keyboardInput(session,input);
  }
  function travel(goal) {
    for(let i=0;i<180 && Math.hypot(player().x-goal.x,player().y-goal.y)>.3;i++){
      const move=policy.moveToward(goal);
      if(!move.x&&!move.y)break;
      step(keyboardInput(session,move));
    }
    step();
  }
  function prepare(wave, gate, west) {
    if (wave === 1) {
      // Clear the practice target, leave the starting niche and use the cross street.
      const target = world().enemies.find(e => e.kind === 'target');
      for (let i = 0; i < 5; i++) step('', target, true);
      // Wave one now starts due north. Go round HQ before turning
      // back towards the gate, staying on the carrier's side for wave two.
      drive('y',base.y+1.6);
      drive('x',gate.x+(lane==='west'?-2:2));
      drive('y',gate.y+1.6);
    } else {
      const gun = Object.values(session.run.weapons).find(g => g.location.kind === 'reserve');
      const hull = world().wrecks.find(o => o.type === 'heavy');
      for (const wreck of world().wrecks) {
        if (wreck !== hull) action('workshop', {command: {type: 'scrap-wreck', wreckId: wreck.id}});
      }
      if (wave === 2) {
        // Cross above the buildings, then head down the long street.
        drive('y',gate.y-8);
        drive('x',flame ? gate.x + (west ? -.8 : .8) : gate.x);
        drive('y',gate.y-(flame?1.5:4));
      } else {
        if (!gun) throw new Error('Second-wave trophy missing');
        action('workshop', {command: hull ?
          {type: 'build', kind: 'point', wreckId: hull.id, weaponId: gun.id} :
          {type: 'swap', target: {kind: 'base'}, weaponId: gun.id}});
        report.defense = hull ? 'point' : 'base';
        // A gun on the carrier's road cannot cover the north. Stop
        // the northern pair first, then return to the side street.
        const north=geometry.spawn('north');
        travel({id:'north',x:north.x+(west?-2:2),y:north.y+2});
      }
    }
    for (let i = 0; i < 12; i++) step('', gate);
  }
  for (let wave = 1; wave <= 3; wave++) {
    const [first] = planWave(session.run).queue;
    const west = first.lane === 'west', gate = geometry.spawn(first.lane);
    const inward = west ? 'D' : 'A';
    prepare(wave, gate, west);
    if (player().weaponId !== starter || session.run.vehicle !== vehicle ||
        session.run.weapons[starter].type !== weaponType) throw new Error('Loadout changed');
    const row = {wave, minHp: player().hp, cleared: false};
    report.waves.push(row);
    action('start-wave');
    for (let tick = 0; tick < 450 && session.run.phase === 'battle' && !session.run.stats.deaths; tick++) {
      const target = world().enemies[0];
      if(wave===3 && [...world().queue,...world().enemies].some(e=>(e.entryLane || e.lane)==='north')){
        const north=world().enemies.find(e=>e.entryLane==='north');
        // The slow Tesla cannot afford a wasted pulse while the
        // target is still outside the visible edge.
        const inSight=north && geometry.onBoard(north.x,north.y) && geometry.visible(session.run,player(),north);
        step(avoid(keys['']),north?{x:north.x,y:Math.max(0,north.y)}:geometry.spawn('north'),flame?!!north:!!inSight);
        continue;
      }
      if(wave===3 || (wave===2 && target && target.entryLane!==lane)){
        const input=avoid(policy.input());
        // Keep moving across the medium's firing line while burning it.
        if (flame && wave===3 && input.fire && !input.x && !input.y) {
          const dx=input.aimX-player().x, dy=input.aimY-player().y;
          const sign=player().y<base.y?1:-1;
          const dir=keyboardInput(session,{x:-dy*sign,y:dx*sign});
          const next={...player(),x:player().x+dir.x*.5,y:player().y+dir.y*.5};
          const enemy=world().enemies.find(e=>e.x===input.aimX && e.y===input.aimY);
          const clear=enemy && geometry.visible(session.run,next,enemy);
          step(clear?dir:'',{x:input.aimX,y:input.aimY},true);
          continue;
        }

        step(input,{x:input.aimX,y:input.aimY},input.fire);
        continue;
      }
      let key = '', fire = !!target;
      if (wave === 2) {
        // Let the carrier leave the gate, then circle its slow turret.
        if (target?.carrier && weaponType === 'tesla') {
          // Follow a carrier that is about to leave Tesla range behind a wreck.
          const gap=Math.hypot(target.x-player().x,target.y-player().y);
          if(gap>5.8)key=inward;
          else if(gap<4)key='W';
          const aim = Math.atan2(target.y - player().y, target.x - player().x) - player().angle;
          fire = Math.abs(Math.atan2(Math.sin(aim), Math.cos(aim))) < .12;
        } else if (target?.carrier && flame) {
          // Circle the slow turret after the screen dies. Delay the last
          // pulse until a chassis can survive, even after an early flank.
          fire = target.hp > 13 || !geometry.inGate(target.x,target.y);
          if (!target.entry) {
            const p=player(), sign=west?-1:1;
            const angle=Math.atan2(p.y-target.y,p.x-target.x);
            const correction=2-Math.hypot(p.y-target.y,p.x-target.x);
            const dx=-Math.sin(angle)*sign+correction*Math.cos(angle);
            const dy=Math.cos(angle)*sign+correction*Math.sin(angle);
            key=(dy>.5?'S':dy<-.5?'W':'')+(dx>.5?'D':dx<-.5?'A':'');
          }
        }
      }
      step(wave===2 && !target?.carrier ? avoid(keys[key]) : key, target || gate, fire);
    }
    row.cleared = session.run.phase === 'prep' && session.run.wave === wave + 1;
    row.baseHp = world().base.hp;
    if (!row.cleared) break;
  }
  report.baseHp = world().base.hp;
  report.deaths = session.run.stats.deaths;
  report.passed = report.deaths === 0 && report.baseHp > 0 && report.trophies === 1 &&
    !!report.carrier?.byPlayer && report.waves.length === 3 && report.waves.every(w => w.cleared && w.minHp > 0);
  return report;
}

function runOpeningMatrix() {
  const results = [];
  // The carrier changes sides between the two runs; the first pair stays north.
  for (const [seed, lane] of [[1, 'east'], [696, 'west']]) {
    for (const arenaId of ['fork', 'courtyard']) {
      for (const vehicle of ['tracks', 'wheels']) {
        for (const weaponType of ['cannon', 'tesla', 'flame']) {
          const result = runOpening({arenaId, seed, vehicle, weaponType});
          if (result.lane !== lane) throw new Error('Seed ' + seed + ' no longer exercises ' + lane);
          results.push(result);
        }
      }
    }
  }
  return results;
}

if (require.main === module) {
  const results = runOpeningMatrix();
  console.table(results.map(r => ({
    arena: r.arenaId, gate: r.lane, vehicle: r.vehicle, weapon: r.weaponType,
    minHpByWave: r.waves.map(w => w.minHp).join(' / '), afterHeavy: r.carrier?.playerHp,
    hq: r.baseHp, deaths: r.deaths, passed: r.passed
  })));
  if (results.some(r => !r.passed)) process.exitCode = 1;
}

module.exports = {runOpening, runOpeningMatrix};
