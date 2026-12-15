'use strict';
const {WAVES,ALTERNATE_WAVES,SCOUTING,ALTERNATE_SCOUTING}=require('../../content/waves.js');
function random(seed){let n=Number(seed)>>>0;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}

// Read every draw in the same order. Looking ahead and changing a scout choice
// never advance a shared generator or change another wave.
function layout(seed){
 const rng=random(seed);
 return {
  mirror:rng()>.5,
  firstScout:rng()>.5,
  splitPatrol:rng()<.5,
  westEscort:rng()<.5,
  westFirst:rng()>.5,
  secondScout:rng()>.5
 };
}
function place(group,pattern){
 const {lane}=group;
 const entrance=pattern.mirror&&lane!=='north'?(lane==='west'?'east':'west'):lane;
 return {...group,lane:entrance,types:group.types.slice()};
}
function formations(wave,pattern){
 const alternate={5:pattern.splitPatrol,7:pattern.westFirst,8:pattern.westEscort};
 const groups=alternate[wave]?ALTERNATE_WAVES[wave]:WAVES[wave-1];
 return groups.map(g=>place(g,pattern));
}
function scoutChoices(run,pattern=layout(run.seed)){
 const alternate=run.wave===4?pattern.firstScout:pattern.secondScout;
 const cards=(alternate?ALTERNATE_SCOUTING:SCOUTING)[run.wave]||[];
 return cards.map(group=>{
  const card=place(group,pattern);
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
 return wave===8?'Сверхтяж с севера. Натиск фиксируется после предупреждения':'';
}
function planWave(run){
 if(!Number.isInteger(run.wave)||run.wave<1||run.wave>8)throw new RangeError('Волна должна быть от 1 до 8');
 const pattern=layout(run.seed),groups=formations(run.wave,pattern);
 const selected=scoutChoices(run,pattern).find(g=>g.id===run.choices[run.wave]);
 if(selected)groups.push({...selected,id:'scout-'+selected.id});
 const queue=groups.flatMap(g=>g.types.map((entry,i)=>{const [type,weaponType='cannon']=entry.split(':');return{
  id:`${run.id}:${run.wave}:${g.id}:${i}`,groupId:g.id,at:g.start+i*g.interval,lane:g.lane,type,weaponType,carrier:entry.includes(':')
 };})).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 return{wave:run.wave,groups,queue,warning:warning(run.wave,pattern)};
}
module.exports={planWave,scoutChoices,upgradeOrder,random};
