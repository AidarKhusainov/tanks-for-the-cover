'use strict';
const {directionLabel}=require('./model.js');
const {icon}=require('./art.js');
const {escape}=require('./dom.js');
const {DEFENSES}=require('../content/economy.js');
const status=o=>(o.skipCarriers?' · пропускает носителей':'')+(o.fortified?' · усиленная броня':'');

function objectsFor({run,arena,screen}){
  if(screen||run.paused||!['deployment','prep'].includes(run.phase))return [];
  const {world}=run;
  const gates=Object.entries(arena.gates).map(([lane,g])=>({
    ...g,id:'gate:'+lane,label:'Ворота · '+directionLabel(lane),kind:'gate'
  }));
  // Later buttons take pointer priority, just like the sprites on the canvas.
  const items=[...gates];
  if(run.phase==='prep'){
    world.mines.forEach((m,i)=>items.push({...m,kind:'mine',label:`Мины №${i+1} · ${m.charges} из ${DEFENSES.mine.charges}`}));
    for(const w of world.wrecks)items.push({...w,kind:'wreck',label:w.type==='heavy'?'Тяжёлый корпус':'Средний корпус',mark:'up'});
    for(const p of world.emplacements)items.push({...p,label:(p.kind==='point'?'Турель':'Баррикада')+status(p)});
  }
  return [...items,{...world.base,label:'Штаб'+status(world.base),mark:run.repairAvailable?'tool':''},
    {...world.player,label:'Ваш танк'}];
}

// A tank or a newly destroyed hull can completely hide a field. In that case
// also provide a route to its menu from the topmost object.
function nearbyMines(items,id){
  const o=items.find(a=>a.id===id);
  if(!o||o.kind==='gate')return '';
  return items.filter(m=>m.kind==='mine'&&m!==o&&Math.hypot(m.x-o.x,m.y-o.y)<(o.r||1)+.45)
    .map(m=>`<button type="button" class="quiet" data-object="${escape(m.id)}">Рядом · ${escape(m.label)}</button>`).join('');
}

function targetMarkup(items,arena){
  return items.map(o=>{
    const gate=o.kind==='gate';
    // The full minefield can overlap a nearby installation. Keep its menu on the centre.
    const width=o.kind==='mine'?1.5:o.w||2*(o.r+.13),height=o.h||width;
    const style=`left:${100*o.x/arena.width}%;top:${100*o.y/arena.height}%;width:${100*width/arena.width}%;height:${100*height/arena.height}%`;
    return `<button type="button" class="spot ${gate?'gate':o.kind}${o.mark?' marked':''}" data-object="${escape(o.id)}"
      aria-label="${escape(o.label)}" aria-haspopup="dialog" style="${style}">${o.mark?`<i>${icon(o.mark)}</i>`:''}</button>`;
  }).join('');
}

// Compare placements around the anchor. Fall back to the least overlap on tiny windows.
function placeCard({x,y,r},area,card){
  const w=card.width,h=card.height,gap=r+16;
  const clamp=(n,max)=>Math.max(0,Math.min(max,n));
  const options=[[x+gap,y-h/2],[x-gap-w,y-h/2],[x-w/2,y-gap-h],[x-w/2,y+gap]];
  let best,score=Infinity;
  for(const [left,top] of options){
    const a=clamp(left,area.width-w),b=clamp(top,area.height-h);
    const distance=Math.hypot(x-clamp(x-a,w)-a,y-clamp(y-b,h)-b);
    const cost=Math.max(0,gap-distance)*100+Math.hypot(left-a,top-b)+(left===x-w/2?20:0);
    if(cost<score){score=cost;best={x:a,y:b};}
  }
  return best;
}
function anchorAt(el,x,y,r,{top=0,bottom=0}={}){
  const area=el.offsetParent,card={width:el.offsetWidth,height:el.offsetHeight};
  const pos=placeCard({x,y:y-top,r}, {width:area.clientWidth,height:area.clientHeight-top-bottom},card);
  pos.y+=top;
  el.style.left=pos.x+'px';el.style.top=pos.y+'px';
  const dx=x-pos.x,dy=y-pos.y;
  el.dataset.edge=dx<0?'left':dx>card.width?'right':dy<0?'top':'bottom';
  el.style.setProperty('--pin-x',Math.max(16,Math.min(card.width-16,dx))+'px');
  el.style.setProperty('--pin-y',Math.max(16,Math.min(card.height-16,dy))+'px');
}

// Sample an orbit in screen pixels. Near edges use the free arc and expand
// it as needed, so the object and all neighbouring buttons stay reachable.
function ringPositions({x,y,r},area,count,size,avoid=[]){
  const margin=size/2+5;
  const inside=p=>p.x>=margin&&p.y>=margin&&p.x<=area.width-margin&&p.y<=area.height-margin&&
    avoid.every(o=>Math.max(Math.abs(o.x-p.x),Math.abs(o.y-p.y))>=size/2+o.r);
  if(!count)return [];
  const start=Math.max(r+size/2+23,size*1.45);
  const fits=(p,others)=>others.every(b=>Math.max(Math.abs(p.x-b.x),Math.abs(p.y-b.y))>=size+9);
  // A corner can have less than a quarter of a circle free. Retain the
  // nearest buttons and let the rest occupy a second arc in that case.
  const stacked=[];
  for(let distance=start;distance<=Math.max(area.width,area.height);distance+=8){
    // Prefer a gap below the HQ for its HP bar and the tank in its bay.
    for(const offset of count%2===0&&count>2?[Math.PI/count,0]:[0]){
      const orbit=Array.from({length:count},(_,i)=>{
        const angle=Math.PI*2*i/count-Math.PI/2+offset;
        return {x:x+distance*Math.cos(angle),y:y+distance*Math.sin(angle)};
      });
      if(orbit.every((a,i)=>inside(a)&&fits(a,orbit.slice(i+1))))return orbit;
    }
    const choices=[];
    for(let i=0;i<96;i++){
      const angle=Math.PI*2*i/96-Math.PI/2;
      const p={x:x+distance*Math.cos(angle),y:y+distance*Math.sin(angle),angle};
      if(!inside(p))continue;
      choices.push(p);
      if(stacked.length<count&&fits(p,stacked))stacked.push(p);
    }
    const result=[];
    while(choices.length&&result.length<count){
      let next=0;
      if(result.length){
        const score=p=>Math.min(...result.map(a=>Math.hypot(p.x-a.x,p.y-a.y)));
        for(let i=1;i<choices.length;i++)if(score(choices[i])>score(choices[next])+.01)next=i;
      }
      const p=choices.splice(next,1)[0];result.push(p);
      for(let j=choices.length-1;j>=0;j--)
        if(!fits(choices[j],[p]))choices.splice(j,1);
    }
    if(result.length===count)return result.sort((a,b)=>a.angle-b.angle);
    if(stacked.length===count)return stacked;
  }
  // A crowded board still needs operable commands.
  return avoid.length?ringPositions({x,y,r},area,count,size):[];
}

module.exports={ringPositions,objectsFor,targetMarkup,placeCard,anchorAt,nearbyMines};
