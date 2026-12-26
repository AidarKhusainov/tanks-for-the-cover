'use strict';
const {gateLabel}=require('./model.js');
const {icon}=require('./art.js');
const {escape}=require('./dom.js');
const {DEFENSES}=require('../content/economy.js');
const status=o=>(o.skipCarriers?', пропускает носителей':'')+(o.fortified?', усиленная броня':'');

function objectsFor({run,arena,screen}){
  if(screen||run.paused||!['deployment','prep'].includes(run.phase))return [];
  const {world}=run;
  const gates=Object.entries(arena.gates).map(([lane,g])=>({
    ...g,id:'gate:'+lane,label:gateLabel(lane),kind:'gate'
  }));
  // Later buttons take pointer priority, just like the sprites on the canvas.
  const items=[...gates];
  if(run.phase==='prep'){
    world.mines.forEach((m,i)=>items.push({...m,kind:'mine',label:`Мины №${i+1}, зарядов ${m.charges} из ${m.maxCharges||DEFENSES.mine.charges}`}));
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
    .map(m=>`<button type="button" class="quiet" data-object="${escape(m.id)}">Рядом ${escape(m.label)}</button>`).join('');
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
function placeCard({x,y,r},area,card,avoid=[]){
  const w=card.width,h=card.height,gap=r+16;
  const clamp=(n,max)=>Math.max(0,Math.min(max,n));
  const options=[[x+gap,y-h/2],[x-gap-w,y-h/2],[x-w/2,y-gap-h],[x-w/2,y+gap]];
  let best,score=Infinity;
  for(const [left,top] of options){
    const a=clamp(left,area.width-w),b=clamp(top,area.height-h);
    const distance=Math.hypot(x-clamp(x-a,w)-a,y-clamp(y-b,h)-b);
    const overlap=avoid.reduce((sum,p)=>sum+Math.max(0,p.r+8-Math.hypot(p.x-a-clamp(p.x-a,w),p.y-b-clamp(p.y-b,h))),0);
    const cost=Math.max(0,gap-distance)*100+overlap*10+Math.hypot(left-a,top-b)+(left===x-w/2?20:0);
    if(cost<score){score=cost;best={x:a,y:b};}
  }
  return best;
}
function anchorAt(el,x,y,r,{top=0,bottom=0,avoid=[]}={}){
  const area=el.offsetParent,card={width:el.offsetWidth,height:el.offsetHeight};
  const pos=placeCard({x,y:y-top,r}, {width:area.clientWidth,height:area.clientHeight-top-bottom},card,avoid.map(p=>({...p,y:p.y-top})));
  pos.y+=top;
  el.style.left=pos.x+'px';el.style.top=pos.y+'px';
  const dx=x-pos.x,dy=y-pos.y;
  el.dataset.edge=dx<0?'left':dx>card.width?'right':dy<0?'top':'bottom';
  el.style.setProperty('--pin-x',Math.max(16,Math.min(card.width-16,dx))+'px');
  el.style.setProperty('--pin-y',Math.max(16,Math.min(card.height-16,dy))+'px');
}

// Only the anchor and viewport determine the panel's edge. Preview text,
// scroll position, and opening a subpage must never move its close button.
function panelBounds({x,y,r},area){
  const {width:w,height:h}=area,edge=12;
  const free=Math.max(x,w-x)-r-edge-12;
  if(free>=230 && (w>=660||w>h)){
    const width=Math.min(320,Math.floor(free));
    const top=h>=560?68:edge;
    return {left:x<=w/2?w-width-edge:edge,top,width,maxHeight:h-top-edge};
  }
  const width=Math.min(390,w-edge*2);
  const room=Math.max(y,h-y);
  const gap=Math.max(r+12,Math.min(102,room-232));
  const top=y<=h/2?Math.ceil(y+gap):edge;
  return {left:(w-width)/2,top,width,maxHeight:Math.floor(room-gap-edge)};
}
// Keep the board fixed. Anchor to the same edge when changing lanes, aiming
// or spending scrap. On short screens leave a clear strip for the shot.
function dockBounds({x,y,r},area){
  const {width:w,height:h}=area,edge=10;
  if(h<480&&w>=535&&Math.max(y,h-y)<210)return panelBounds({x,y,r},area);
  const width=Math.min(760,w-edge*2);
  const bottom=h-y>=(width<640?368:245)||y<=h/2;
  const available=(bottom?h-y:y)-r-2*edge;
  const maxHeight=Math.floor(Math.min(available,width<620?352:244));
  return {width,left:(w-width)/2,maxHeight,top:bottom?h-edge-maxHeight:edge,bottom};
}
function hqBounds(player,base,area){
  const bounds=dockBounds(player,area);
  const room=Math.floor((bounds.bottom?area.height-base.y:base.y)-base.r-20);
  if(room<175&&area.width>=450){
    // Pick the side opposite the tank, then stop short of the HQ.
    const right=player.x<=area.width/2;
    const free=(right?area.width-base.x:base.x)-base.r-14;
    const width=Math.min(320,Math.floor(free));
    return {left:right?area.width-width-10:10,top:10,width,maxHeight:area.height-20};
  }
  bounds.maxHeight=Math.min(room,bounds.maxHeight);
  return bounds;
}
module.exports={dockBounds,hqBounds,panelBounds,objectsFor,targetMarkup,placeCard,anchorAt,nearbyMines};
