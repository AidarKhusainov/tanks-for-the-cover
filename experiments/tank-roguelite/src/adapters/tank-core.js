'use strict';
const {openingBlocker}=require('../domain/battle/boss.js');
const {ENEMIES,BATTLE}=require('../content/vehicles.js');
const {measureTravel}=require('../domain/battle/barricade-movement.js');
const {segmentDistance}=require('../domain/battle/defenses.js');
const {entryLine}=require('../domain/battle/vehicles.js');
const {routeAroundBarricades,live}=require('./barricade-routing.js');
const {cachedPath,directBreachTarget}=require('../domain/battle/targets.js');
const contains=(rect,x,y)=>x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h;
// A wider hull can turn earlier or use extra waypoints along the same road.
const follows=(points,road,tolerance)=>points.every(p=>road.some((b,i)=>i&&segmentDistance(road[i-1],b,p)<=tolerance));
function createGeometry(core,arena){
 if(typeof core?.Geometry!=='function')throw new Error('В ядре отсутствует Geometry API');
 const config={W:arena.width,H:arena.height,WALLS:arena.walls,BASE_RECT:{x:arena.base.x-arena.base.w/2,y:arena.base.y-arena.base.h/2,w:arena.base.w,h:arena.base.h}};
 // Water participates in the cached navigation graph and swept hull tests.
 // It never enters the raycast geometry used for shots, sight or fire sectors.
 const fireGeometry=new core.Geometry(config);
 const spatial=arena.water?.length?new core.Geometry({...config,WALLS:[...arena.walls,...arena.water]}):fireGeometry;
 // Only the player's hovercraft uses the dry geometry for movement. Enemy
 // navigation and collision tests continue to include the river.
 const hover=(run,actor)=>run.vehicle==='hover'&&actor.kind==='player';
 const terrain=(run,actor)=>hover(run,actor)?fireGeometry:spatial;
 const colliders=run=>[run.world.base,run.world.player,...run.world.enemies,...run.world.wrecks,...run.world.emplacements].filter(x=>x&&x.hp>0&&x.alive!==false);
 // Reserve space for the hull crossing the boundary. Rays still hit its real position.
 function footprint(actor) {
  const e=actor.entry;
  return e && (actor[e.axis]-e.lip)*e.sign<0 ? {...actor,[e.axis]:e.lip} : actor;
 }
 const obstacles=(run,{ignoreWrecks=false,ignoreActors=false,ignoreBarricades=false}={})=>colliders(run).filter(o=>o.id!=='base'&&
  (!ignoreWrecks||o.kind!=='wreck')&&(!ignoreActors||!['enemy','player'].includes(o.kind))&&(!ignoreBarricades||!live(o))).map(footprint);
 const obstructionCache=new WeakMap();
 const api={arena,
  spawn(lane){const gate=arena.gates[lane];if(!gate)throw new Error('Неизвестные ворота: '+lane);return{x:gate.x,y:gate.y};},
  // The approach is still part of the gate. Early kills leave no chassis.
  inGate(x,y){return Object.entries(arena.gates).some(([lane,g])=>{
   if(lane==='north')return Math.abs(x-g.x)<=g.w/2 && y<=g.y+g.h/2;
   return Math.abs(y-g.y)<=g.h/2 && (lane==='west'?x<=g.x+g.w/2:x>=g.x-g.w/2);
  });},
  // At the entry line each circular obstacle excludes one interval. If a
  // gap exists, at least one of its endpoints is a legal centre position.
  entrySlots(run,actor,axis,lip,center,halfWidth){
   const cross=axis==='x'?'y':'x',slots=[center,center+halfWidth*.96,center-halfWidth*.96];
   for(const body of obstacles(run)){
    const gap=(actor.r+body.r)**2-(body[axis]-lip)**2;
    if(gap<=0)continue;
    const d=Math.sqrt(gap);
    slots.push(body[cross]-d,body[cross]+d);
   }
   return slots.filter(x=>Math.abs(x-center)<=halfWidth);
  },
  surfaceAt(x,y){return arena.rough.some(r=>contains(r,x,y))?'rough':'road';},
  positionFree(run,actor,x,y,options={}){const p=actor.entry?footprint({...actor,x,y}):{x,y};return terrain(run,actor).positionFree(p.x,p.y,actor.r,obstacles(run,options),[actor.id]);},
  segmentFree(run,actor,from,to,excludeIds=[]){return terrain(run,actor).segmentFree(from,to,actor.r,obstacles(run),[actor.id,...excludeIds]);},
  move(run,actor,dx,dy){return terrain(run,actor).move(actor,dx,dy,obstacles(run));},
  path(run,actor,target,options={}){
   return routeAroundBarricades(terrain(run,actor),actor,target,obstacles(run,{ignoreActors:true,...options}),hover(run,actor)?null:arena.bridge);
  },
  hasBarricades(run){return run.world.emplacements.some(live);},
  barricadeObstruction(run,actor,target){
   const sites=run.world.emplacements.filter(live);
   if(!sites.length)return null;
   const signature=[...sites,...run.world.wrecks].filter(o=>o.hp>0).map(o=>o.id).join('|');
   const cached=obstructionCache.get(actor);
   if(cached?.signature===signature && cached.target===target.id && cached.until>run.world.time)return cached.blocker;
   const route=api.path(run,actor,target,{ignoreBarricades:true});
   let blocker=null,from=actor;
   for(const to of route||[]){
    blocker=sites.filter(site=>segmentDistance(from,to,site)<site.r+actor.r)
      .sort((a,b)=>Math.hypot(a.x-from.x,a.y-from.y)-Math.hypot(b.x-from.x,b.y-from.y))
      .find(site=>api.path(run,actor,site))??null;
    if(blocker)break;
    from=to;
   }
   obstructionCache.set(actor,{blocker,signature,target:target.id,until:run.world.time+.6});
   return blocker;
  },
  onBoard(x,y){return x>=0 && x<=arena.width && y>=0 && y<=arena.height;},
  raycast(run,from,to,{excludeIds=[]}={}){
   const hit=fireGeometry.raycast(from,to,colliders(run),[from.id,...excludeIds].filter(Boolean));
   if(hit?.object.entry && !api.onBoard(from.x+(to.x-from.x)*hit.t,from.y+(to.y-from.y)*hit.t))return null;
   return hit;
  },
  visible(run,from,to,{excludeIds=[]}={}){const hit=api.raycast(run,from,to,{excludeIds:[...excludeIds,to.id].filter(Boolean)});return !hit;},
  returnPosition(run){
   const actor=run.world.player,preferred=arena.playerStart;
   if(api.positionFree(run,actor,preferred.x,preferred.y))return{...preferred};
   const n=arena.niche;
   for(let y=n.y+actor.r;y<n.y+n.h-actor.r;y+=.4)for(let x=n.x+actor.r;x<n.x+n.w-actor.r;x+=.4)if(api.positionFree(run,actor,x,y))return{x,y};
   return null;
  },
  barricadeAccess(run){
   const player=run.world.player,base=run.world.base;
   const current=api.path(run,player,base)??[];
   const start=api.returnPosition(run);
   let exit=[];
   if(start){
    const actor={...player,...start};
    // A small pocket beyond the mouth can still be isolated by a second
    // row of hulls. Require a route to the field independently of the
    // current player position and allow for a separately blocked HQ.
    const destinations=[base,...(arena.intercepts??[]),...Object.values(arena.gates).map(({x,y})=>({x,y}))];
    for(const target of destinations){
     const path=api.path(run,actor,target);
     if(path){exit=path;break;}
    }
   }
   return [{kind:'current',points:current},{kind:'niche',points:exit}];
  },
  bridgeBlocked(run,barricadeId){
   const bridge=arena.bridge;
   if(!bridge||hover(run,run.world.player))return false;
   const site=run.world.emplacements.find(point=>point.id===barricadeId);
   if(!site || !live(site))return false;
   // The warning is about the player's crossing. The attack forecast uses
   // the actual enemy types in each lane separately.
   const r=run.world.player.r;
   const reach=r+site.r;
   if(site.x<bridge.x-reach || site.x>bridge.x+bridge.w+reach ||
    site.y<bridge.y-reach || site.y>bridge.y+bridge.h+reach)return false;
   // Sample several landing positions with a stand-off target. Compare
   // the resulting layout with and without this particular centre.
   const south={x:bridge.x+bridge.w/2,y:bridge.y+bridge.h+3,r:bridge.w/3};
   const actor={id:'bridge-probe',r,...api.spawn('north')};
   const solids=obstacles(run,{ignoreActors:true});
   const canCross=objects=>!!routeAroundBarricades(spatial,actor,south,objects,bridge);
   return !canCross(solids) && canCross(solids.filter(point=>point.id!==site.id));
  },
  canBuild(run,proposal){
   const copy=JSON.parse(JSON.stringify(run));
   copy.world.wrecks=[]; // These can always be cleared with any starting weapon.
   copy.world.emplacements=copy.world.emplacements.filter(p=>p.id!==proposal.wreckId);
   if(proposal.kind!=='mine')copy.world.emplacements.push({id:'proposal',kind:proposal.kind,x:proposal.x,y:proposal.y,r:proposal.r??.45,hp:1,side:'player'});
   const actor={id:'exit-probe',kind:'player',r:.45,...arena.playerStart};
   return [0,-4,4].some(dx=>api.path(copy,actor,{x:arena.base.x+dx,y:arena.base.y+2.5}));
  },
  previewPaths(run,plan,{allTypes=false}={}){
   const zones=run.world.emplacements.some(p=>live(p)||p.hp>0&&p.upgrades?.includes('point-slow'));
   const lanes=[...new Set(plan.groups.flatMap(g=>g.otherLane?[g.lane,g.otherLane]:[g.lane]))];
   return lanes.flatMap(lane=>{
    const groups=plan.groups.filter(g=>g.lane===lane || g.otherLane===lane);
    const types=groups.flatMap(g=>g.types.map(t=>t.split(':')[0]));
    const lead=types.find(t=>t==='heavy'||t==='boss')||types[0];
    const paths=[...new Set(allTypes||zones?[lead,...types]:[lead])].flatMap(type=>{
     const {r,speed}=ENEMIES[type];
     const actor={id:'preview',kind:'enemy',type,r,speed,...api.spawn(lane)};
     const base=run.world.base;
     let target=type==='boss'?openingBlocker(run,actor,api)?.hit:directBreachTarget(run,actor,base,api);
     let points=cachedPath(run,actor,target||base,api);
     let decision=target?'breach':points?'advance':'blocked';
     if(!target && !points && (type!=='boss'||arena.bridge)){
      target=api.barricadeObstruction(run,actor,base);
      if(target){points=api.path(run,actor,target);decision='clear-barricade';}
     }
     if(!points){
      points=api.path(run,actor,base,{ignoreWrecks:true});
      if(points && !target)decision='clear-wreck';
     }
     const routes={lane,type,points:points||[],targetId:target?.id??null,decision};
     if(!zones && !allTypes){
      // Without slowing zones light and medium tanks share a route. The heavy
      // has already considered that same bypass when choosing to breach.
      const escorts=[...new Set(types.filter(t=>t!==lead))];
      if((target||type==='boss')&&escorts.length){
       const bypass=type==='heavy'?cachedPath(run,actor,base,api):
        api.path(run,{...actor,type:escorts[0],r:ENEMIES[escorts[0]].r},base);
       if(bypass)return [routes,...escorts.map(type=>({lane,type,points:bypass,targetId:null,decision:'advance'}))];
      }
      return routes;
     }
     const {axis,edge,sign}=entryLine(actor,lane,arena);
     const outside={...actor,[axis]:edge-sign*r};
     const ids=new Set();
     const entry=measureTravel(run,outside,[actor],ids);
     const measure=measureTravel(run,actor,points,ids);
     const entryDelay=entry.extra/BATTLE.entrySpeed;
     // Partial routes can end at a blocker or assume that wrecks were removed.
     const hqSeconds=decision==='advance'&&measure?entry.weighted/BATTLE.entrySpeed+measure.weighted/speed:null;
     return {...routes,barricadeIds:[...ids],entryDelay,hqSeconds,delay:entryDelay+(measure?measure.extra/speed:0)};
    });
    // Keep per-type timings for the workshop, draw coincident paths once.
    if(paths.length>1){
     const fixed=!plan.duration&&!groups.some(g=>g.otherLane);
     for(const route of paths){
      const tolerance=lead==='boss'?1.25:.3;
      const same=paths.find(p=>p===route||p.targetId===route.targetId&&p.count!==0&&
       follows(p.points,route.points,tolerance)&&follows(route.points,p.points,tolerance));
      if(same!==route)route.count=0;
      if(fixed)same.count=(same.count||0)+types.filter(t=>t===route.type).length;
     }
     if(paths[0].count===types.length){
      delete paths[0].count;
      if(!zones&&!allTypes)return [paths[0]];
     }
    }
    return paths;
   });
  }
 };
 return api;
}
function createSimulation(core,arena){
 const geometry=createGeometry(core,arena);
 /* @commander */ if(core.createCommander)geometry.commander=core.createCommander();
 const {stepBattle}=require('../domain/battle/simulation.js');
 return{geometry,
  step(run,dt,input,emit){
   if(run.paused||run.phase==='result'||!Number.isFinite(dt)||dt<=0)return{outcome:null};
   let remaining=dt,outcome=null;
   while(remaining>1e-8&&!outcome&&!run.levelOffers){const step=Math.min(1/60,remaining);const result=stepBattle(run,step,input,geometry,emit||(()=>{}));outcome=result?.outcome??null;remaining-=step;}
   return{outcome};
  },
  forecast(run,dt,input){const copy=JSON.parse(JSON.stringify(run));const events=[];const result=this.step(copy,dt,input,(type,detail)=>events.push({type,...detail}));return{state:copy,events,...result};}
 };
}
module.exports={createGeometry,createSimulation};
