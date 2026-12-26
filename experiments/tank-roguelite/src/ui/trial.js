'use strict';
const {ENEMIES}=require('../content/vehicles.js');
const {weaponStats,bossDamage,projectileDamage}=require('../domain/battle/weapons.js');
const {badge,tank}=require('./sprites.js');

const covered=(box,x,y,w,h=w)=>box&&x>box.x-w&&x<box.x+box.w+w&&y>box.y-h&&y<box.y+box.h+h;

// The real gate may be across the map, or behind a wall. Put a practice
// target on a clear firing line near its bearing, never inside a building.
function sightLine(scene,geometry,gate,r,range,bounds){
  const p=scene.world.player,angle=Math.atan2(gate.y-p.y,gate.x-p.x);
  const points=[];
  let best=null;
  for(let i=0;i<64;i++){
    const offset=i*Math.PI/32,a=angle+offset,dx=Math.cos(a),dy=Math.sin(a);
    const hit=geometry.raycast(scene,p,{x:p.x+dx*range,y:p.y+dy*range});
    const end=(hit?.t??1)*range;
    points.push({x:p.x+dx*end,y:p.y+dy*end});
    const bias=Math.cos(offset)*range*.6;
    for(let d=Math.min(end-r-.15,range*.87);d>1.45+r&&(!best||d+bias>best.score);d-=.4){
      const x=p.x+dx*d,y=p.y+dy*d;
      if(!covered(bounds,x,y,r+.45)&&geometry.positionFree(scene,{id:'trial',r},x,y)){
        best={x,y,angle:a,score:d+bias};
        break;
      }
    }
  }
  return {best,sector:{id:'player',range,points}};
}

function trialFrame(view,trial){
  const {run,arena,trialGeometry:geometry}=view,entry=trial?.entry;
  if(!entry||!['deployment','prep'].includes(run.phase)||run.paused)return null;
  const unit=ENEMIES[entry.type],gate=arena.gates[entry.lane];
  if(!unit||!gate)return null;
  // Keep the tutorial bullseye, real fire, damage, rewards and timers out of
  // the preview. Only the temporary player, dummy and effect arrays change.
  const player={...run.world.player,lastFiredAt:null};
  const world={...run.world,player,enemies:[],effects:[],projectiles:[]};
  const scene={...run,world};
  const gun=run.weapons[trial.secondary?player.secondaryWeaponId:player.weaponId];
  if(gun&&trial.rest!=null){
    scene.weapons={...run.weapons,[gun.id]:{...gun,lastAttackAt:world.time-trial.rest}};
  }
  const spec=weaponStats(scene,player,trial.secondary);
  const line=spec&&geometry&&(trial.frame?.line??sightLine(scene,geometry,gate,unit.r,spec.range,trial.bounds));
  const {x,y,angle}=line?.best||{...gate,angle:Math.atan2(gate.y-player.y,gate.x-player.x)};
  const hp=entry.miniHp||unit.maxHp;
  const target={...entry,x,y,hp,maxHp:hp,kind:'enemy',side:'enemy',r:unit.r,alive:true,
    angle:angle+Math.PI,bodyAngle:angle+Math.PI};
  const frame={scene,target,line,aim:null,damage:0};
  if(!line?.best)return frame;
  player.angle=angle;
  if(player.secondaryWeaponId)player.secondaryAngle=angle;
  const {elapsed}=trial;
  const fired=elapsed!=null;
  frame.aim={x,y,kind:'enemy',ready:fired?Math.min(1,elapsed/spec.cooldown):1};
  if(trial.aiming||fired)frame.sector=line.sector;
  if(!fired)return frame;
  const dx=Math.cos(angle),dy=Math.sin(angle);
  const travel=spec.speed?(Math.hypot(x-player.x,y-player.y)-unit.r)/spec.speed:0;
  if(!trial.reduced){
    player.lastFiredAt=world.time-elapsed;
    if(elapsed<travel){
      world.projectiles.push({x:player.x+dx*elapsed*spec.speed,y:player.y+dy*elapsed*spec.speed,dx,dy,source:player});
      return frame;
    }
    if(spec.id==='flame'&&elapsed<.14)
      world.effects.push({kind:'flame',x:player.x,y:player.y,angle,range:spec.range,coneAngle:spec.coneAngle,ttl:.14-elapsed});
    if(spec.id==='tesla'&&elapsed<.22)
      world.effects.push({kind:'tesla',x:player.x,y:player.y,endX:x,endY:y,ttl:.22-elapsed});
    if(elapsed-travel<.16)world.effects.push({kind:'hit',x,y,ttl:.16-(elapsed-travel)});
  }
  let damage=0;
  for(let i=0;i<(spec.pellets||1);i++){
    const hit=projectileDamage(spec,target);
    damage+=entry.type==='boss'?bossDamage(target,hit,{origin:player},world.time-elapsed+travel,()=>{}):hit;
  }
  frame.damage=Math.min(hp,damage);
  return frame;
}

function drawTrialTarget(c,frame,arena,bounds,scale){
  const {target,scene,damage}=frame,{x,y}=target;
  const r=target.r+.44;
  c.save();c.globalAlpha=.8;tank(c,target,scene);c.restore();
  c.beginPath();
  for(const i of [-1,1])for(const j of [-1,1]){
    c.moveTo(x+i*r,y+j*r*.6);c.lineTo(x+i*r,y+j*r);c.lineTo(x+i*r*.6,y+j*r);
  }
  c.strokeStyle='#68232a';c.lineWidth=.17;c.stroke();
  c.strokeStyle='#fff0b8';c.lineWidth=.075;c.stroke();
  const label=target.miniHp?'Мини-босс':{light:'Лёгкий',medium:'Средний',heavy:'Тяжёлый',boss:'Сверхтяж',sapper:'Сапёр'}[target.type];
  const text=damage?'−'+String(+damage.toFixed(2)).replace('.',','):label;
  // Keep a fixed anchor for both the name and the damage reading. On small
  // boards choose the side clear of the player, the HQ and the controls.
  const size=Math.max(.48,11/scale),w=size*label.length*.38+.4,h=size*.5+.2;
  const left=Math.max(w,Math.min(arena.width-w,x));
  const dy=r+h+.2,dx=r+w+.2;
  const spots=[[left,y-dy],[left,y+dy],[x-dx,y],[x+dx,y]].filter(([u,v])=>
    u>=w&&u<=arena.width-w&&v>=h&&v<=arena.height-h&&!covered(bounds,u,v,w,h));
  const free=([u,v])=>[scene.world.player,scene.world.base].every(o=>
    Math.abs(o.x-u)>w+1||Math.abs(o.y-v)>h+1);
  const [u,v]=spots.find(free)||spots[0]||[left,y];
  badge(c,u,v,text,damage?'#a22a1e':'#732d26','#fff9e3',size);
}

module.exports={trialFrame,drawTrialTarget};
