'use strict';

// This module may change a reserve's assignment, never its speed, target,
// visibility, spawn, or route. The usual steering and gun rules execute next.
const LANES=['west','east','north'];
const SAMPLE=.2, DELAY=.4, RECENT=2, COMMIT=3, EPS=1e-8;
const empty=()=>[0,0,0,0];
const shares=counts=>{
  const total=counts.reduce((a,b)=>a+b,0);
  return counts.map(n=>n/(total||1));
};

function beginWave(wave,previous){
  const memory=[];
  if(previous){
    const counts=previous.counts.slice();
    for(const sighting of previous.samples||[]){
      if(previous.last-sighting.at+EPS>=DELAY)counts[sighting.sector]++;
    }
    for(const record of [...(previous.memory||[]),{wave:previous.wave,counts}]){
      if(record.wave<wave && record.wave>=wave-2)memory.push(record);
    }
  }
  return {wave,memory,counts:empty(),samples:[],nextSample:0,nextOrder:0,lanes:[],order:0};
}

// One report per observation period, however many vehicles share the view.
// Use the existing light pursuit range and fire geometry. Store no coordinates.
function sighting(run,geometry){
  const {player,base,enemies}=run.world;
  if(!player.alive || player.hp<=0)return null;
  const seesPlayer=enemies.some(e=>e.alive && e.hp>0 && !e.entry && !(e.stun>0) &&
    e.type!=='sapper' && Math.hypot(e.x-player.x,e.y-player.y)<=7 &&
    geometry.visible(run,e,player));
  if(!seesPlayer)return null;
  const dx=player.x-base.x,dy=player.y-base.y;
  if(Math.hypot(dx,dy)<=4)return 3;
  if(-dy>Math.abs(dx))return 2;
  return dx<0?0:1;
}

function track(state,time,run,geometry){
  state.last=time;
  while(state.samples.length && time-state.samples[0].at>RECENT+EPS){
    state.counts[state.samples.shift().sector]++;
  }
  if(time+EPS<state.nextSample)return;
  state.nextSample=time+SAMPLE;
  const sector=sighting(run,geometry);
  if(sector!==null)state.samples.push({at:time,sector});
}

function observe(state,time,units){
  const recent=empty(),history=state.counts.slice();
  for(const report of state.samples)if(time-report.at+EPS>=DELAY)recent[report.sector]++;
  for(const record of state.memory)record.counts.forEach((n,i)=>history[i]+=n);
  const [first,second]=state.lanes;
  const at=lane=>LANES.map(name=>Number(name===lane));
  const count=(lane,type)=>units.filter(e=>e.entryLane===lane && e.type===type).length;
  const guards=lane=>units.filter(e=>e.type==='medium' && e.entryLane===lane &&
    units.some(lead=>lead.id===e.leaderId && (lead.type==='heavy' || lead.type==='boss'))).length;
  return [
    ...at(first),...at(second),
    count(first,'light')/4,count(second,'light')/4,
    guards(first)/2,guards(second)/2,
    ...shares(recent),...shares(history)
  ];
}

function decide(state,time,world,predict){
  const units=world.enemies.filter(e=>e.alive && e.hp>0 && e.type!=='sapper' && LANES.includes(e.entryLane));
  if(!units.length)return;
  // Lock the actual lanes for the whole interval. A dead first group
  // cannot shift an order onto a new arrival from a different direction.
  state.lanes=[...new Set(units.map(e=>e.entryLane))].slice(0,2);
  state.features=observe(state,time,units);
  state.nextOrder=time+COMMIT;
  state.scores=null;
  state.order=0;
  try {
    const scores=predict(state.features);
    if(Array.isArray(scores) && scores.length===4 && [...scores].every(Number.isFinite)){
      state.scores=scores;
      state.order=scores.indexOf(Math.max(...scores));
    }
  } catch {
    // A broken model must leave the defender facing the ordinary formation.
  }
}

function createCommander(predict=features=>require('./commander-model.js').predict(features)){
  return function command(run,geometry){
    if(run.mode==='training')return;
    const world=run.world,time=world.waveTime;
    if(run.commander?.wave!==run.wave)run.commander=beginWave(run.wave,run.commander);
    const state=run.commander;
    track(state,time,run,geometry);
    if(time+EPS>=state.nextOrder)decide(state,time,world,predict);
    if(!state.order)return;
    for(const e of world.enemies){
      if(e.onPoint || e.supportId || (e.type!=='light' && e.type!=='medium'))continue;
      const lane=state.lanes.indexOf(e.entryLane);
      if(lane>=0 && (state.order & (1<<lane)))e.onPoint=true;
    }
  };
}

module.exports={createCommander};
