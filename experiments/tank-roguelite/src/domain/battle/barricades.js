'use strict';
const {DEFENSES}=require('../../content/economy.js');

const {width,depth,speed:BARRICADE_SPEED}=DEFENSES.barricade;
const EPS=1e-9;
const quarterTurn=rect=>({x:rect.y,y:rect.x,w:rect.h,h:rect.w});
const reflect=rect=>({...rect,x:-rect.x-rect.w});

// Only total HP is stored. The inner layer stays intact until a separate hit.
function layerCapacity(object) {
  return object?.kind==='barricade' && object.upgrades?.includes('barrier-armor') ? object.maxHp/2 : 0;
}

function layerDamage(object,damage) {
  const layer=layerCapacity(object);
  if(!layer)return damage;
  return Math.min(damage,object.hp>layer?object.hp-layer:object.hp);
}

function breachHits(object,damage) {
  const layer=layerCapacity(object);
  if(!layer || object.hp<=layer)return Math.ceil(object.hp/damage);
  return Math.ceil((object.hp-layer)/damage)+Math.ceil(layer/damage);
}

function buildSections(arena,body,{orientation,distribution}) {
  const transform=orientation===90?quarterTurn:rect=>rect;
  const bounds=transform({x:0,y:0,w:arena.width,h:arena.height});
  const center=transform(body);
  const {base}=arena;
  const walls=[...arena.walls,...(arena.water??[]),{x:base.x-base.w/2,y:base.y-base.h/2,w:base.w,h:base.h}].map(transform);
  const bottom=Math.max(0,center.y-depth/2);
  const top=Math.min(bounds.h,center.y+depth/2);
  const sectionLength=Math.max(0,(width-2*body.r)/2);
  const sides=distribution==='split'?[[-1,1],[1,1]]:[[distribution==='negative'?-1:1,2]];
  const sections=[];
  for(const [sign,count] of sides) {
    const origin=center.x*sign;
    const endLimit=sign>0?bounds.w:0;
    const obstacles=(sign>0?walls:walls.map(reflect)).filter(wall=>
      wall.x+wall.w>origin && wall.x<origin+body.r+count*sectionLength && wall.y+wall.h>bottom && wall.y<top);
    // Within each strip the first wall is constant. A section ends at that
    // wall even if traversable ground continues behind it.
    const cuts=[...new Set([bottom,top,...obstacles.flatMap(wall=>[
      Math.max(bottom,wall.y),Math.min(top,wall.y+wall.h)
    ])])].sort((a,b)=>a-b);
    for(let index=0;index<count;index++) {
      const start=origin+body.r+index*sectionLength;
      const nominalEnd=Math.min(endLimit,start+sectionLength);
      const strips=[];
      for(let j=1;j<cuts.length;j++) {
        const y=cuts[j-1],h=cuts[j]-y;
        const hits=obstacles.filter(wall=>wall.y<y+h && wall.y+wall.h>y);
        const end=Math.min(nominalEnd,...hits.map(wall=>wall.x));
        if(end-start<=EPS || h<=EPS)continue;
        const w=end-start,previous=strips.at(-1);
        if(previous && Math.abs(previous.y+previous.h-y)<EPS && Math.abs(previous.w-w)<EPS)previous.h+=h;
        else strips.push({x:start,y,w,h});
      }
      sections.push(...strips.map(rect=>transform(sign>0?rect:reflect(rect))));
    }
  }
  return sections;
}

function activeSections(run) {
  return run.world.emplacements.flatMap(point=>point.kind==='barricade' && point.hp>0?point.sections??[]:[]);
}

function isSlowedEnemy(actor) {
  return actor.kind!=='player' && (actor.type==='light' || actor.type==='medium' || actor.type==='sapper');
}

function touches(rect,r,point) {
  const dx=Math.max(0,rect.x-point.x,point.x-rect.x-rect.w);
  const dy=Math.max(0,rect.y-point.y,point.y-rect.y-rect.h);
  return dx*dx+dy*dy<r*r;
}

function slowsAt(run,actor,position=actor) {
  return isSlowedEnemy(actor) && activeSections(run).some(rect=>touches(rect,actor.r,position));
}

function rectInterval(from,dx,dy,x,y,w,h) {
  let lo=0,hi=1;
  for(const [origin,delta,start,end] of [[from.x,dx,x,x+w],[from.y,dy,y,y+h]]) {
    if(delta===0) {
      if(origin<=start || origin>=end)return null;
      continue;
    }
    const entry=(start-origin)/delta,exit=(end-origin)/delta;
    lo=Math.max(lo,Math.min(entry,exit));
    hi=Math.min(hi,Math.max(entry,exit));
    if(hi<=lo)return null;
  }
  return [lo,hi];
}

function circleInterval(from,dx,dy,lengthSq,x,y,r) {
  const ox=x-from.x,oy=y-from.y;
  const distanceSq=(ox*dy-oy*dx)**2/lengthSq;
  if(distanceSq>=r*r)return null;
  const middle=(ox*dx+oy*dy)/lengthSq;
  const half=Math.sqrt((r*r-distanceSq)/lengthSq);
  const start=Math.max(0,middle-half),end=Math.min(1,middle+half);
  return end>start?[start,end]:null;
}

function slowIntervals(sections,r,from,to) {
  const dx=to.x-from.x,dy=to.y-from.y,lengthSq=dx*dx+dy*dy;
  if(!lengthSq)return sections.some(rect=>touches(rect,r,from))?[[0,1]]:[];
  const intervals=[];
  for(const {x,y,w,h} of sections) {
    // A tank circle sweeps a rounded rectangle in center coordinates.
    const pieces=[rectInterval(from,dx,dy,x-r,y,w+2*r,h),rectInterval(from,dx,dy,x,y-r,w,h+2*r)];
    for(const cx of [x,x+w])for(const cy of [y,y+h])pieces.push(circleInterval(from,dx,dy,lengthSq,cx,cy,r));
    intervals.push(...pieces.filter(Boolean));
  }
  const merged=[];
  for(const [start,end] of intervals.sort((a,b)=>a[0]-b[0])) {
    const previous=merged.at(-1);
    if(previous && start<=previous[1]+EPS)previous[1]=Math.max(previous[1],end);
    else merged.push([start,end]);
  }
  return merged;
}

function slowFraction(sections,r,from,to) {
  return slowIntervals(sections,r,from,to).reduce((sum,[start,end])=>sum+end-start,0);
}

module.exports={layerCapacity,layerDamage,breachHits,BARRICADE_SPEED,buildSections,activeSections,isSlowedEnemy,slowsAt,slowIntervals,slowFraction,circleInterval};
