'use strict';
const {WAVES,SCOUTING}=require('../../content/waves.js');
function random(seed){let n=Number(seed)>>>0;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}

// Separate draws from the upgrade deck. The paired test keys mirror only
// the two long streets; the short northern approach never swaps places.
const MIRROR_KEY=696;
function automaticSeed(profile,draw){
 if(!Object.keys(profile.records).length)return 1;
 const seed=draw();
 return seed===MIRROR_KEY?seed+1:seed;
}
function layout(seed){
 const rng=random(seed);
 rng(); // Mix adjacent keys before drawing the three-way timing variant.
 if(seed===1 || seed===MIRROR_KEY)return {mirror:seed===MIRROR_KEY,delay:3.8};
 return {delay:[3.6,3.8,4.2][Math.floor(rng()*3)],northReserve:rng()<.5,
  eastReserve:rng()<.5,westEscort:rng()<.5};
}
function place(group,pattern){
 const lane=id=>pattern.mirror?({west:'east',east:'west',north:'north'})[id]:id;
 return {...group,lane:lane(group.lane),types:group.types.slice(),
  ...(group.otherLane?{otherLane:lane(group.otherLane)}:{})};
}
function formations(wave,pattern){
 const groups=WAVES[wave-1].map(g=>place(g,pattern));
 const reserve=groups.find(g=>g.id==='reserve');
 if(wave===2)groups.find(g=>g.id==='diversion').start=pattern.delay;
 if(wave===3 && pattern.northReserve)Object.assign(reserve,{lane:'north',start:8.5});
 if(wave===7 && pattern.eastReserve)reserve.lane='east';
 if(wave===8 && pattern.westEscort)Object.assign(groups.find(g=>g.whileBossAlive),{lane:'west',otherLane:'north'});
 return groups;
}
function scoutChoices(run,pattern=layout(run.seed)){
 return (SCOUTING[run.wave]||[]).map(group=>{
  const card=place(group,pattern);
  return {...card,gate:card.lane,composition:card.types.map(type=>type.replace(':',' / ')).join(', ')};
 });
}
function upgradeOrder(run){const order=['turret','acceleration','range','opening-shot','retarget','barricade'],rng=random(run.seed);for(let i=order.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]];}return order;}
function warning(wave,pattern,groups){
 const side={west:'запад',east:'восток',north:'север'};
 if(wave===2){
  const [main,small,reserve]=formations(3,pattern);
  return `Третья волна: основной отряд — ${side[main.lane]}, малый — ${side[small.lane]}. Резерв — ${side[reserve.lane]}.`;
 }
 if(wave===5)return 'Второй заход через 2,5 с после зачистки и последних снарядов противника, в пределах 4,5–8 с.';
 if(wave===6){
  const [first,second,third,reserve]=formations(7,pattern).map(g=>side[g.lane]);
  return `Седьмая волна: ${first}, затем ${second} и ${third}. Резерв — ${reserve}.`;
 }
 if(wave===8){
  const boss=groups.find(g=>g.id==='boss'),escort=groups.find(g=>g.whileBossAlive);
  return `После шести машин Сверхтяж — ${side[boss.lane]}. Поддержка — ${side[escort.lane]} и ${side[escort.otherLane]} по очереди, не чаще раза в ${escort.interval} с, если осталось меньше двух бойцов.`;
 }
 return '';
}
function planWave(run){
 if(!Number.isInteger(run.wave)||run.wave<1||run.wave>8)throw new RangeError('Волна должна быть от 1 до 8');
 const pattern=layout(run.seed),groups=formations(run.wave,pattern);
 const selected=scoutChoices(run,pattern).find(g=>g.id===run.choices[run.wave]);
 if(selected)groups.push({...selected,id:'scout-'+selected.id});
 const queue=[];
 for(const g of groups){
  for(const [i,entry] of g.types.entries()){
   const [type,weaponType='cannon']=entry.split(':');
   const at=Number((g.start+(g.offsets?.[i]??i*(g.interval||0))).toFixed(2));
   const item={id:`${run.id}:${run.wave}:${g.id}:${i}`,groupId:g.id,at,lane:g.lane,type,weaponType,carrier:entry.includes(':')};
   // The author marks flankers in larger groups. In a mixed pair the
   // light normally distracts while the slower vehicle presses towards HQ.
   const flanker=type==='light' && (g.flankers?.includes(i)??true);
   item.duty=flanker?'flank':'advance';
   if(g.trigger && i===0)item.trigger=g.trigger;
   if(g.whileBossAlive){
    item.escort={firstDelay:g.firstDelay,interval:g.interval,types:g.types,lanes:[g.lane,g.otherLane],limit:g.limit,index:0};
    queue.push(item);
    break;
   }
   queue.push(item);
  }
 }
 queue.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 const lanes=new Map();
 for(const item of queue){
  if(item.escort)continue;
  if(!lanes.has(item.lane))lanes.set(item.lane,[]);
  const lane=lanes.get(item.lane),previous=lane.at(-1);
  if(previous){
   item.after=previous.id;
   // Event reserves use their own clock. They still cannot pass an
   // unentered predecessor or occupy an already reserved footprint.
   item.gap=item.trigger?0:item.at-previous.at;
  }
  if(item.type==='heavy'||item.type==='boss'){
   const {guards}=groups.find(g=>g.id===item.groupId);
   item.columnId=item.id;
   item.duty='breakthrough';
   for(const guard of lane.slice(-guards)){
    guard.columnId=item.id;
    if(guard.type==='medium')guard.duty='screen';
   }
  }
  lane.push(item);
 }
 return{wave:run.wave,groups,queue,warning:warning(run.wave,pattern,groups)};
}
module.exports={automaticSeed,planWave,scoutChoices,upgradeOrder,random};
