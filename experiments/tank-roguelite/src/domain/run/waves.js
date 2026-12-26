'use strict';
const {WAVES,TYPES,FINAL_WAVE}=require('../../content/waves.js');
const gates=['west','east','north'];
const sides={west:'запад',east:'восток',north:'север'};
function random(seed){let n=Number(seed)>>>0;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
function automaticSeed(profile,draw){return Object.keys(profile.records).length?draw():1;}
function shuffle(input,rng){
 const list=input.slice();
 for(let i=list.length-1;i>0;i--){
  const j=Math.floor(rng()*(i+1));
  [list[i],list[j]]=[list[j],list[i]];
 }
 return list;
}
function upgradeOrder(run){
 return shuffle(['turret','acceleration','range','opening-shot','retarget','barricade'],random(run.seed));
}

function mix32(state){
 let z=Math.imul(state^(state>>>15),1|state);
 z^=z+Math.imul(z^(z>>>7),61|z);
 return ((z^(z>>>14))>>>0)/4294967296;
}

// The schedule has its own stream, independent of upgrades and combat.
function layout(seed,arenaId){
 let state=seed>>>0;
 const roll=()=>mix32(state=(state+0x6D2B79F5)>>>0);
 const mix=list=>shuffle(list,roll);
 const branches={5:roll()<WAVES[5].chance?'mini':'timer',10:roll()<WAVES[10].chance?'mini':'timer'};
 const boss=roll()<.5?'west':'east',gun=roll()<.5?'F':'E';
 const slots=mix(['L','L','L','S','S']);
 const pairs=mix([['west','east'],['west','north'],['east','north']]);
 pairs.push(pairs[roll()<.5?0:1]);
 const lanes={1:['west'],2:['east'],3:mix(pairs[0]),4:mix(pairs[1])};
 const first=arenaId==='mill-crossing'?'west':'north';
 if(!lanes[3].includes('east')&&lanes[3][0]!==first)lanes[3].reverse();
 for(const wave of [5,6,7,8,9,10,11,12,13,14]){
  const spec=branches[wave]==='timer'?WAVES[wave].timer:WAVES[wave];
  if(!spec.duration){
   lanes[wave]=mix(wave===6?pairs[2]:wave===9?pairs[3]:gates);
   continue;
  }
  const roads=lanes[wave]=[];
  let resume;
  // Generate the maximum number of batches. The fifth wave's split
  // extension keeps the original nine draws for all subsequent waves.
  for(let t=5;t<spec.duration*10;){
   let block=mix(gates);
   while(block[0]===roads.at(-1))block=mix(gates);
   for(const lane of block){
    if(t>=spec.duration*10)break;
    t+=wave===5&&roads.length?51:5*spec.gap+20;
    roads.push(lane);
    if(wave===5&&roads.length===9)resume=state;
   }
  }
  if(resume!==undefined)state=resume;
 }
 lanes[15]=[boss,boss==='west'?'east':'west','north'];
 return {branches,lanes,slots,gun,escort:mix(lanes[15].slice(1))};
}

function timerGroups(wave,spec,roads){
 const groups=[];
 let start=5;
 for(const [pack,lane] of roads.entries()){
  // Keep the first two mixed columns readable. After that, alternate
  // approaches without adding units, changing the deadline or the next RNG draw.
  const split=wave===5?pack>0:pack>=2&&(wave===8?pack%2===0:pack%3!==1);
  const other=split&&gates.find(g=>g!==lane&&g!==roads[pack-1]);
  // The two trios still finish at the original column's sixth slot.
  const lag=wave===5?5:2;
  const gap=split?(wave===5?13:(5*spec.gap-lag)/2):spec.gap;
  for(let j=0;j<(split?2:1);j++){
   const at=start+j*lag;
   const types=[],positions=[];
   for(let i=j;i<6;i+=split?2:1){
    if(at+gap*types.length>=spec.duration*10)break;
    const position=pack*6+i+1;
    positions.push(position);
    types.push(spec.cycle&&position%spec.cycle===0?'medium':'light');
   }
   if(types.length)groups.push({id:'pack-'+pack+'-'+j,lane:j?other:lane,pack,positions,types,start:at/10,interval:gap/10});
  }
  start+=(wave===5&&split?31:5*spec.gap)+20;
 }
 return groups;
}

function fixedGroups(wave,spec,pattern){
 const lanes=pattern.lanes[wave];
 const groups=spec.packs.map(([gate,at,code,offsets],i)=>{
  const x=pattern.slots[[3,6,7,9,11].indexOf(wave)];
  const types=[...code].map(t=>TYPES[t==='X'?x:t==='K'?pattern.gun:t]);
  const id=code==='B'?'boss':['main','small','third'][i]||'group-'+i;
  return {id,lane:lanes[gate],types,start:at/10,interval:spec.gap/10,
   ...(offsets?{offsets:offsets.map(t=>t/10)}:{}),...(code.includes('M')?{miniHp:spec.miniHp}:{})};
 });
 if(wave===FINAL_WAVE)groups.push({id:'escort',lane:pattern.escort[0],otherLane:pattern.escort[1],start:10.5,
  types:['light','light','medium'],whileBossAlive:true,limit:2,interval:5,firstDelay:5});
 return groups;
}

function warning(wave,pattern,spec){
 const {lanes,escort}=pattern;
 const from=gate=>'с '+sides[gate]+'а';
 if(spec.duration){
  const ratio=spec.cycle?'Каждый '+spec.cycle+'-й танк средний, остальные лёгкие. После двух колонн ждите также атак с двух сторон.':'Только лёгкие танки. После первых шести пойдут две тройки с разных сторон.';
  return 'Защитите штаб '+spec.duration+' с и получите 6 ед. лома. Танки идут группами по шесть. '+ratio;
 }
 if(wave===2)return 'Третья волна. Основной отряд — '+sides[lanes[3][0]]+', малый — '+sides[lanes[3][1]]+'.';
 if(wave===6)return 'Порядок атаки в седьмой волне — '+lanes[7].map(g=>sides[g]).join(', ')+'.';
 if(wave===14)return 'За тремя колоннами пойдут средние танки. В финале ждите Сверхтяжа '+from(lanes[15][0])+'.';
 if(wave===FINAL_WAVE)return 'Сверхтяж выйдет '+from(lanes[15][0])+' после шести танков. Если в бою осталось меньше двух его танков, подкрепление пойдёт по очереди '+escort.map(from).join(' и ')+', не чаще раза в 5 с.';
 return spec.miniHp?'Уничтожьте весь отряд. У мини-босса '+spec.miniHp+' HP.':'';
}
function planWave(run){
 const {wave}=run;
 if(!Number.isInteger(wave)||wave<1||wave>FINAL_WAVE)throw new RangeError('Волна должна быть от 1 до '+FINAL_WAVE);
 const pattern=layout(run.seed,run.arenaId);
 const spec=pattern.branches[wave]==='timer'?WAVES[wave].timer:WAVES[wave];
 const groups=spec.duration?timerGroups(wave,spec,pattern.lanes[wave]):fixedGroups(wave,spec,pattern);
 const queue=[];
 for(const g of groups){
  for(const [i,entry] of g.types.entries()){
   const [type,weaponType='cannon']=entry.split(':');
   const at=Number((g.start+(g.offsets?.[i]??i*g.interval)).toFixed(2));
   const item={id:run.id+':'+wave+':'+g.id+':'+i,groupId:g.id,at,lane:g.lane,type,weaponType,carrier:entry.includes(':')};
   item.duty=type==='light'&&(!g.positions||g.positions[i]%2)?'flank':'advance';
   if(g.positions)item.pack=g.pack;
   if(g.miniHp&&type==='heavy')item.miniHp=g.miniHp;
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
 for(const [i,item] of queue.entries()){
  if(item.escort)continue;
  if(!lanes.has(item.lane))lanes.set(item.lane,[]);
  const lane=lanes.get(item.lane),previous=wave===14||spec.duration?queue[i-1]:lane.at(-1);
  if(previous){
   item.after=previous.id;
   item.gap=wave===14?(i<9?1.1:2):Number((item.at-previous.at).toFixed(2));
   if(spec.duration&&previous.pack!==item.pack)item.refill=true;
  }
  if(item.type==='heavy'||item.type==='boss'){
   item.columnId=item.id;
   item.duty='breakthrough';
   for(const guard of lane.slice(-2)){
    guard.columnId=item.id;
    if(guard.type==='medium')guard.duty='screen';
   }
  }
  lane.push(item);
 }
 return {wave,branches:pattern.branches,groups,queue,warning:warning(wave,pattern,spec),duration:spec.duration||0,miniHp:spec.miniHp||0};
}
module.exports={automaticSeed,planWave,upgradeOrder,random,mix32};
