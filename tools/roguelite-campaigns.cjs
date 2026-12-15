'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { availableParallelism } = require('node:os');
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const { build } = require('../experiments/tank-roguelite/build.cjs');
const { runCampaign } = require('./roguelite-scenes.cjs');
const { fullyOpenProfile } = require('../tests/roguelite-fixtures.cjs');

const starters = ['tracks', 'wheels'].flatMap(vehicle =>
  ['cannon', 'tesla', 'flame'].map(weaponType => ({vehicle, weaponType})));
const routes = ['scrap', 'tesla'].flatMap(fourth =>
  ['raid', 'carrier'].map(sixth => ({4: fourth, 6: sixth})));

function completed(run) {
  const actual = run.observed;
  if (!actual || actual.vehicle !== run.startingVehicle || actual.weaponType !== run.startingWeapon ||
      actual.seed !== run.seed || actual.arenaId !== run.arenaId ||
      ![4,6].every(wave=>actual.branches[wave]===run.branches[wave])) return false;
  return run.mode === 'run' && run.outcome === 'won' && run.baseHp > 0 &&
    run.bossDefeated && run.bossDamage > 0 && run.keyboard && run.forcedChanges === 0 &&
    run.waves.length === 8 && run.clearedWaves.length === 8 &&
    Number.isFinite(run.finale?.seconds) && run.finale.seconds > 0 &&
    run.finale.weaponId === run.waves[7].weaponId && run.finale.weaponType === run.waves[7].weapon &&
    run.waves.every((wave, i) => wave.wave === i+1 && run.clearedWaves[i] === i+1);
}

function originalWeapon(run,wave) {
  return wave.weapon === run.startingWeapon && wave.weaponId === run.observed.weaponId;
}

function passed(run) {
  return completed(run) && run.waves.every(wave=>originalWeapon(run,wave));
}

function passedWithSwap(run) {
  if (!completed(run) || !run.waves.slice(0,7).every(wave=>originalWeapon(run,wave))) return false;
  const last = run.waves[7];
  return last.weaponId !== run.observed.weaponId && run.actions.some(({wave,command})=>wave===8 &&
      command?.type==='swap' && command.target?.kind==='tank' && command.weaponId===last.weaponId);
}

function play(options) {
  return runCampaign({...options, profile:fullyOpenProfile(), keyboard:true, maxWallMilliseconds:150000});
}

function batch(jobs) {
  return new Promise((resolve,reject) => {
    const results = [];
    const worker = new Worker(__filename, {workerData:jobs});
    worker.on('message', row => {
      results.push(row);
      const {arenaId,seed,startingVehicle,startingWeapon,branches,outcome,wave,baseHp,deaths} = row;
      console.log(seed,arenaId,startingVehicle,startingWeapon,branches[4],branches[6],outcome,wave,baseHp,deaths,
        row.finale && {weapon:row.finale.weaponType,seconds:row.finale.seconds,charges:row.finale.charges,shots:row.finale.turretShots});
    });
    worker.on('error',reject);
    worker.on('exit',code => {
      if(code || results.length !== jobs.length) reject(new Error('Campaign worker stopped before completing the matrix'));
      else resolve(results);
    });
  });
}

function summarize(runs,check=passed) {
  const waves = runs.flatMap(r=>r.waves??[]);
  const sum = (rows,key) => rows.reduce((total,row)=>total+row[key],0);
  const percent = (rows,key) => {
    const samples = sum(rows,'samples');
    return samples ? Math.round(1000*sum(rows,key)/samples)/10 : null;
  };
  return {
    campaigns:runs.length, victories:runs.filter(check).length,
    deathless:runs.filter(r=>check(r)&&r.deaths===0).length,
    emptyFirstTwoPercent:percent(waves.filter(w=>w.wave<=2),'empty'),
    emptyPercent:percent(waves,'empty'), multiplePercent:percent(waves,'multiple')
  };
}

function summarizeLoadouts(runs) {
  return starters.map(({vehicle,weaponType})=>{
    const rows=runs.filter(r=>r.startingVehicle===vehicle&&r.startingWeapon===weaponType);
    const battles=rows.map(r=>r.finale).filter(Boolean);
    function range(key) {
      const sorted=battles.map(b=>b[key]).sort((a,b)=>a-b);
      if(!sorted.length)return null;
      const middle=Math.floor(sorted.length/2);
      const median=sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
      return {min:sorted[0],median:Number(median.toFixed(3)),max:sorted.at(-1)};
    }
    return {vehicle,weaponType,won:rows.filter(r=>r.outcome==='won').length,
      lost:rows.filter(r=>r.outcome==='lost').length,finales:battles.length,
      swapped:rows.filter(r=>r.finale&&r.finale.weaponId!==r.observed.weaponId).length,
      deathlessWins:rows.filter(r=>r.outcome==='won'&&r.deaths===0).length,
      deaths:rows.reduce((n,r)=>n+(r.deaths??0),0),
      deathlessOpenings:rows.filter(r=>r.clearedWaves?.length>=3&&r.waves.slice(0,3).every(w=>w.deaths===0)).length,
      finaleDeaths:battles.reduce((n,b)=>n+b.deaths,0),
      seconds:range('seconds'),charges:range('charges'),turretShots:range('turretShots')};
  });
}

async function main(args) {
  const swapForFinale=args[0]==='--swap';
  const finalMines=args[0]==='--mines';
  if(swapForFinale||finalMines)args=args.slice(1);
  const seeds = args.length ? [...new Set(args.map(Number))] : [1,1000];
  if(seeds.some(n => !Number.isInteger(n) || n<0 || n>0xffffffff)) throw new Error('Expected unsigned 32-bit seeds');
  const html = build({write:false});
  const buildId = html.match(/name="roguelite-build" content="([^"]+)"/)[1];
  const jobs = seeds.flatMap(seed => ['fork','courtyard'].flatMap(arenaId =>
    starters.flatMap(loadout=>routes.map(branches=>({seed,arenaId,...loadout,branches,swapForFinale,finalMines})))));
  const concurrency = Math.min(6,availableParallelism());
  const batches = Array.from({length:concurrency},(_,i)=>jobs.filter((_,j)=>j%concurrency===i));
  const runs = (await Promise.all(batches.map(batch))).flat();
  if(html!==build({write:false}))throw new Error('Game sources changed during verification');
  const summary = summarize(runs,swapForFinale?passedWithSwap:passed);
  const byLoadout = summarizeLoadouts(runs);
  const name = 'campaigns'+(swapForFinale?'-swap':finalMines?'-mines':'')+(args.length===1?'-'+seeds[0]:'')+'.json';
  const file = path.resolve(__dirname,'../experiments/tank-roguelite/verification',name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({buildId,seeds,stepSeconds:.1,swapForFinale,finalMines,summary,byLoadout,runs},null,2)+'\n');
  console.table(byLoadout.map(({seconds,charges,turretShots,...row})=>({...row,medianSeconds:seconds?.median,medianCharges:charges?.median,medianShots:turretShots?.median})));
  console.log({file,buildId,...summary});
  if(summary.victories!==jobs.length) process.exitCode=1;
}

if(require.main===module && !isMainThread) {
  for(const options of workerData)parentPort.postMessage(play(options));
} else if(require.main===module) {
  main(process.argv.slice(2)).catch(error=>{console.error(error);process.exitCode=1;});
}

module.exports={passed,passedWithSwap,summarize,summarizeLoadouts};
