'use strict';
const {WAVES,ALTERNATE_WAVES,SCOUTING,ALTERNATE_SCOUTING}=require('../../content/waves.js');
function random(seed){let n=Number(seed)>>>0;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}

// One permutation per wave keeps simultaneous groups apart. Both the tutorial
// and its mirrored playtest use authored entrances for repeatable comparisons.
const orders=[
 ['west','east','north'],['west','north','east'],
 ['east','west','north'],['east','north','west'],
 ['north','east','west'],['north','west','east']
];
function layout(seed){
 const rng=random(seed);
 rng(); // Preserve existing formation and scouting draws after the old east/west flip.
 const pattern={
  firstScout:rng()>.5,
  splitPatrol:rng()<.5,
  westEscort:rng()<.5,
  westFirst:rng()>.5,
  secondScout:rng()>.5
 };
 pattern.lanes=WAVES.map(()=>{
  const [west,east,north]=orders[seed===1?0:seed===696?2:Math.floor(rng()*orders.length)];
  return {west,east,north};
 });
 return pattern;
}
function place(group,lanes){
 return {...group,lane:lanes[group.lane],types:group.types.slice()};
}
function formations(wave,pattern){
 const alternate={5:pattern.splitPatrol,7:pattern.westFirst,8:pattern.westEscort};
 const groups=alternate[wave]?ALTERNATE_WAVES[wave]:WAVES[wave-1];
 const placed=groups.map(g=>place(g,pattern.lanes[wave-1]));
 const escort=placed.find(g=>g.whileBossAlive);
 if(escort){
  const boss=placed.find(g=>g.id==='boss');
  // Move the first escort to the boss gate. The loop continues with the next unit.
  const first=escort.types.shift();
  escort.types.push(first);
  escort.firstDelay=escort.start-boss.start;
  placed.push({id:'vanguard',lane:boss.lane,start:boss.start-.6,interval:0,types:[first]});
 }
 return placed;
}
function scoutChoices(run,pattern=layout(run.seed)){
 const alternate=run.wave===4?pattern.firstScout:pattern.secondScout;
 const cards=(alternate?ALTERNATE_SCOUTING:SCOUTING)[run.wave]||[];
 return cards.map(group=>{
  const card=place(group,pattern.lanes[run.wave-1]);
  return {...card,gate:card.lane,composition:card.types.map(type=>type.replace(':',' / ')).join(', ')};
 });
}
function upgradeOrder(run){const order=['turret','acceleration','range','opening-shot','retarget','barricade'],rng=random(run.seed);for(let i=order.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]];}return order;}
function warning(wave,pattern){
 const side={west:'запад',east:'восток',north:'север'};
 if(wave===2){
  const [main,small]=formations(3,pattern);
  return `Третья волна: основной отряд — ${side[main.lane]}, малый — ${side[small.lane]}`;
 }
 if(wave===6){
  const [first,second,third]=formations(7,pattern).map(g=>side[g.lane]);
  return `Седьмая волна: ${first}, затем ${second} и ${third}`;
 }
 if(wave===8){
  const [boss,escort]=formations(8,pattern);
  const first=escort.firstDelay===escort.interval?'':` через ${escort.firstDelay} с после выхода босса, затем`;
  return `Авангард и Сверхтяж — ${side[boss.lane]}. Сопровождение — ${side[escort.lane]},${first} каждые ${escort.interval} с, пока жив сверхтяж.`;
 }
 return '';
}
function planWave(run){
 if(!Number.isInteger(run.wave)||run.wave<1||run.wave>8)throw new RangeError('Волна должна быть от 1 до 8');
 const pattern=layout(run.seed),groups=formations(run.wave,pattern);
 const selected=scoutChoices(run,pattern).find(g=>g.id===run.choices[run.wave]);
 if(selected)groups.push({...selected,id:'scout-'+selected.id});
 // A repeating group only needs one pending spawn, including when a gate is blocked.
 const queue=groups.flatMap(g=>(g.whileBossAlive?g.types.slice(0,1):g.types).map((entry,i)=>{const [type,weaponType='cannon']=entry.split(':');return{
  id:`${run.id}:${run.wave}:${g.id}:${i}`,groupId:g.id,at:g.start+(g.offsets?.[i]??i*g.interval),lane:g.lane,type,weaponType,carrier:entry.includes(':'),
  ...(g.whileBossAlive?{escort:{firstDelay:g.firstDelay,interval:g.interval,types:g.types,index:0}}:{})
 };})).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 // The lane connects the split rosters of waves 2 and 8. Track actual
 // departures separately from the immutable scheduled times in the journal.
 const lastByLane=new Map();
 for(const item of queue){
  const previous=lastByLane.get(item.lane);
  if(previous)item.after=previous.id;
  lastByLane.set(item.lane,item);
  if(item.type==='heavy'||item.type==='boss'){
   for(const guard of queue){
    if(guard.lane===item.lane && guard.at<=item.at)guard.columnId=item.id;
   }
  }
 }
 return{wave:run.wave,groups,queue,warning:warning(run.wave,pattern)};
}
module.exports={planWave,scoutChoices,upgradeOrder,random};
