'use strict';

const { BARRICADE_SPEED, slowFraction } = require('../domain/battle/barricades.js');

const EPS = 1e-8;
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const extra = 1 / BARRICADE_SPEED - 1;
const live = object => object.kind === 'barricade' && object.hp > 0 && Array.isArray(object.sections);
const bounds = o => ({ x:o.x-(o.w??2*o.r)/2, y:o.y-(o.h??2*o.r)/2, w:o.w??2*o.r, h:o.h??2*o.r });
const wings = sites => sites.flatMap(site=>site.sections);

function measurePath(actor, points, sections=[]) {
  if (!points) return null;
  let total=0,slow=0,from=actor;
  for (const to of points) {
    const length=distance(from,to);
    total+=length;
    if (length>EPS && sections.length) slow+=length*slowFraction(sections,actor.r,from,to);
    from=to;
  }
  return {length:total,slow,weighted:total+extra*slow};
}

// The common graph is sampled every half cell. Insert a local bridge at the
// exact midpoint of a narrow gap next to a barricade, then attach both ends
// via the common planner. Every leg is validated with the actual hull radius.
function throughNarrowGap(spatial, actor, target, objects, barriers, limit, skipGraph) {
  if (!barriers.length) return null;
  const {W,H,WALLS,BASE_RECT}=spatial.config;
  const boundary=[
    {x:0,y:0,w:0,h:H},{x:W,y:0,w:0,h:H},
    {x:0,y:0,w:W,h:0},{x:0,y:H,w:W,h:0}
  ];
  const ignored=[actor.id,target.id].filter(Boolean);
  const relevant=objects.filter(o=>!ignored.includes(o.id));
  const blockers=[...relevant.map(bounds),...WALLS,BASE_RECT,...boundary];
  const circles=relevant.filter(o=>!o.w && o.r>0);
  const standOff=Math.max(target.w??0,target.h??0,target.r??0)+actor.r+.035;
  let best=null,bestDistance=limit;
  function tryBridge(a,b) {
    if(!spatial.segmentFree(a,b,actor.r,objects,ignored))return false;
    for(const [entry,exit] of [[a,b],[b,a]]){
      const gapLength=distance(entry,exit), remaining=distance(actor,exit);
      const approach=distance(actor,entry)+gapLength;
      // A hull already in the gap can be slightly off its centre line.
      // Keep its progress if the actual swept circle still clears the exit.
      const dx=exit.x-entry.x,dy=exit.y-entry.y;
      const ax=actor.x-entry.x,ay=actor.y-entry.y;
      const along=ax*dx+ay*dy,across=ax*dy-ay*dx;
      const inside=along>=-EPS && along<=gapLength**2+EPS &&
        Math.abs(across)<=actor.r*gapLength+EPS &&
        spatial.segmentFree(actor,exit,actor.r,objects,[actor.id]);
      // Reject routes whose best possible length exceeds the current choice.
      if((inside?remaining:approach)+distance(exit,target)-standOff>=bestDistance)continue;
      const prefix=inside?[{x:actor.x,y:actor.y}]:spatial.path(actor,entry,objects,skipGraph);
      if(!prefix)continue;
      const suffix=spatial.path({...actor,...exit},target,objects,skipGraph);
      if(!suffix)continue;
      const points=[...prefix,...suffix],length=measurePath(actor,points).length;
      if(length<bestDistance){best=points;bestDistance=length;}
    }
    return true;
  }
  for (const barrier of barriers) {
    if (ignored.includes(barrier.id)) continue;
    if(!barrier.w)for(const other of circles){
      if(other===barrier || (live(other) && other.id<barrier.id))continue;
      const d=distance(barrier,other),gap=d-barrier.r-other.r;
      if(gap<2*actor.r-EPS || gap>2*actor.r+.5)continue;
      // The exact pinch is between the facing circular surfaces. The
      // centre travels perpendicular to their line through that midpoint.
      const ux=(other.x-barrier.x)/d,uy=(other.y-barrier.y)/d;
      const x=barrier.x+ux*(barrier.r+gap/2),y=barrier.y+uy*(barrier.r+gap/2);
      const reach=Math.max(barrier.r,other.r)+actor.r+.04;
      // A third solid can intersect either end of the straight bridge
      // even though a tank can cross the pinch and turn away earlier.
      for(const half of [reach,reach*.75,reach*.5]){
        if(tryBridge({x:x-uy*half,y:y+ux*half},{x:x+uy*half,y:y-ux*half}))break;
      }
    }
    const box=bounds(barrier);
    for (const [across,side,along,depth] of [['x','w','y','h'],['y','h','x','w']]) for(const other of blockers) {
      // A candidate can only be a pinch point where the obstacles overlap
      // along the travel direction. Floor and walls go through the same check.
      if (Math.min(box[along]+box[depth],other[along]+other[depth]) < Math.max(box[along],other[along])) continue;
      const left=Math.min(box[across]+box[side],other[across]+other[side]);
      const right=Math.max(box[across],other[across]);
      const gap=right-left;
      if(gap<actor.r*2-EPS || gap>actor.r*2+.5)continue;
      const mid=(left+right)/2;
      const a={ [across]:mid, [along]:box[along]-actor.r-.04 };
      const b={ [across]:mid, [along]:box[along]+box[depth]+actor.r+.04 };
      tryBridge(a,b);
    }
  }
  return best;
}

// The shared planner connects adjacent rows and can attach a start or
// goal up to connectorDistance away. A row that has no free grid point
// between those connectors proves the graph search cannot cross the river.
// Keep the exact straight-route and narrow-gap checks for real hulls.
function bridgeGraphCut(spatial, bridge, {graph, from, goals, radius, obstacles, connectorDistance}) {
  const {nodes, columns, rows, cell}=graph;
  for(let row=Math.max(0,Math.ceil(bridge.y/cell-.5));row<rows;row++){
    const y=nodes[row*columns].y;
    if(y>bridge.y+bridge.h)break;
    const side=Math.sign(from.y-y);
    if(Math.abs(from.y-y)<=connectorDistance || !goals.every(goal=>(y-goal.y)*side>connectorDistance))continue;
    const rowNodes=nodes.slice(row*columns,(row+1)*columns);
    if(!rowNodes.some(node=>node.free&&spatial.positionFree(node.x,node.y,radius,obstacles)))return true;
  }
  return false;
}

function routeAroundBarricades(spatial, actor, target, objects, bridge) {
  const skipGraph=bridge&&objects.length?probe=>bridgeGraphCut(spatial,bridge,probe):undefined;
  const native=spatial.path(actor,target,objects,skipGraph);
  const sites=objects.filter(live);
  if(!sites.length)return native;
  function refine(path,solids,barriers){
    if(path?.length===2)return path;
    const limit=measurePath(actor,path)?.length??Infinity;
    return throughNarrowGap(spatial,actor,target,solids,barriers,limit,skipGraph)||path;
  }
  const ordinary=refine(native,objects,sites);
  if(!ordinary || !['light','medium'].includes(actor.type))return ordinary;
  const sections=wings(sites);
  let best=ordinary,cost=measurePath(actor,ordinary,sections);
  if(cost.slow<EPS)return best;
  const hardSections=group=>wings(group).map((r,i)=>({...r,x:r.x+r.w/2,y:r.y+r.h/2,hp:1,id:'barricade-section-'+i}));
  // Compare the shortest route with an explicitly dry route. If a different
  // barricade covers an unavoidable gap, try bypasses around each separate
  // installation too.
  const alternatives=[sites];
  if(sites.length>1)for(const site of sites){
    if(measurePath(actor,ordinary,site.sections).slow>EPS)alternatives.push([site]);
  }
  const candidates=native&&native!==ordinary?[native]:[];
  for(const group of alternatives){
    const additional=hardSections(group),solids=[...objects,...additional];
    candidates.push(refine(spatial.path(actor,target,solids,skipGraph),solids,[...sites,...additional]));
  }
  for (const points of candidates) {
    const candidate=measurePath(actor,points,sections);
    if(!candidate)continue;
    const dryPriority=actor.type==='light'?Number(candidate.slow>EPS)-Number(cost.slow>EPS):0;
    if(dryPriority<0 || (dryPriority===0 && candidate.weighted<cost.weighted-EPS)){
      best=points;cost=candidate;
    }
  }
  return best;
}

module.exports={routeAroundBarricades,measurePath,live};
