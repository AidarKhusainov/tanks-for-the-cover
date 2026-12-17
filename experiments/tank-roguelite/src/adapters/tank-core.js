'use strict';
const {openingBlocker}=require('../domain/battle/boss.js');
const {ENEMIES}=require('../content/vehicles.js');
const {directBreachTarget}=require('../domain/battle/targets.js');
const contains=(rect,x,y)=>x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h;
function createGeometry(core,arena){
 if(typeof core?.Geometry!=='function')throw new Error('В ядре отсутствует Geometry API');
 const config={W:arena.width,H:arena.height,WALLS:arena.walls,BASE_RECT:{x:arena.base.x-arena.base.w/2,y:arena.base.y-arena.base.h/2,w:arena.base.w,h:arena.base.h}};
 const spatial=new core.Geometry(config);
 const colliders=run=>[run.world.base,run.world.player,...run.world.enemies,...run.world.wrecks,...run.world.emplacements].filter(x=>x&&x.hp>0&&x.alive!==false);
 // Reserve space for the hull crossing the boundary. Rays still hit its real position.
 function footprint(actor) {
  const e=actor.entry;
  return e && (actor[e.axis]-e.lip)*e.sign<0 ? {...actor,[e.axis]:e.lip} : actor;
 }
 const obstacles=(run,{ignoreWrecks=false,ignoreActors=false}={})=>colliders(run).filter(o=>o.id!=='base'&&(!ignoreWrecks||o.kind!=='wreck')&&(!ignoreActors||!['enemy','player'].includes(o.kind))).map(footprint);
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
  positionFree(run,actor,x,y,options={}){const p=actor.entry?footprint({...actor,x,y}):{x,y};return spatial.positionFree(p.x,p.y,actor.r,obstacles(run,options),[actor.id]);},
  segmentFree(run,actor,from,to,excludeIds=[]){return spatial.segmentFree(from,to,actor.r,obstacles(run),[actor.id,...excludeIds]);},
  move(run,actor,dx,dy){return spatial.move(actor,dx,dy,obstacles(run));},
  path(run,actor,target,options={}){return spatial.path(actor,target,obstacles(run,{ignoreActors:true,...options}));},
  onBoard(x,y){return x>=0 && x<=arena.width && y>=0 && y<=arena.height;},
  raycast(run,from,to,{excludeIds=[]}={}){
   const hit=spatial.raycast(from,to,colliders(run),[from.id,...excludeIds].filter(Boolean));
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
  canBuild(run,proposal){
   const copy=JSON.parse(JSON.stringify(run));
   copy.world.wrecks=[]; // These can always be cleared with any starting weapon.
   copy.world.emplacements=copy.world.emplacements.filter(p=>p.id!==proposal.wreckId);
   if(proposal.kind!=='mine')copy.world.emplacements.push({id:'proposal',kind:proposal.kind,x:proposal.x,y:proposal.y,r:proposal.r??.45,hp:1,side:'player'});
   const actor={id:'exit-probe',r:.45,...arena.playerStart};
   return [0,-4,4].some(dx=>api.path(copy,actor,{x:arena.base.x+dx,y:arena.base.y+2.5}));
  },
  previewPaths(run,plan){
   // A screen and its slower breakthrough vehicle share a single lane.
   const lanes=[...new Set(plan.groups.flatMap(g=>g.otherLane?[g.lane,g.otherLane]:[g.lane]))];
   return lanes.map(lane=>{
    const types=plan.groups.filter(g=>g.lane===lane || g.otherLane===lane).flatMap(g=>g.types.map(t=>t.split(':')[0]));
    const type=types.find(t=>t==='heavy'||t==='boss')||types[0];
    const actor={id:'preview',kind:'enemy',type,r:ENEMIES[type].r,...api.spawn(lane)};
    const target=type==='boss'?openingBlocker(run,actor,api)?.hit:directBreachTarget(run,actor,run.world.base,api);
    let points=api.path(run,actor,target||run.world.base);
    const clear=!!points;
    if(!points)points=api.path(run,actor,run.world.base,{ignoreWrecks:true});
    return {lane,type,points:points||[],targetId:target?.id??null,
      decision:target?'breach':clear?'advance':points?'clear-wreck':'blocked'};
   });
  }
 };
 return api;
}
function createSimulation(core,arena){
 const geometry=createGeometry(core,arena);
 const {stepBattle}=require('../domain/battle/simulation.js');
 return{geometry,
  step(run,dt,input,emit){
   if(run.paused||run.phase==='result'||!Number.isFinite(dt)||dt<=0)return{outcome:null};
   let remaining=dt,outcome=null;
   while(remaining>1e-8&&!outcome){const step=Math.min(1/60,remaining);const result=stepBattle(run,step,input,geometry,emit||(()=>{}));outcome=result?.outcome??null;remaining-=step;}
   return{outcome};
  },
  forecast(run,dt,input){const copy=JSON.parse(JSON.stringify(run));const events=[];const result=this.step(copy,dt,input,(type,detail)=>events.push({type,...detail}));return{state:copy,events,...result};}
 };
}
module.exports={createGeometry,createSimulation};
