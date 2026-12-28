'use strict';
const {viewport}=require('./input.js');
const {ENEMIES}=require('../content/vehicles.js');
const {drawArsenal,drawNapalm,drawTracer}=require('./arsenal.js');
const {mineReach}=require('../domain/battle/defenses.js');
const {drawPaths,drawBattleSignals,drawArrow,drawChargeLanes}=require('./signals.js');
const {pathLayers,visibleSectors,breachMarker}=require('./model.js');
const {terrain,buildings,waterFlow,millSails}=require('./terrain.js');
const {circle,block,badge,tank,headquarters,minefields,defenses}=require('./sprites.js');
const {trialFrame,drawTrialTarget}=require('./trial.js');

function gates(c,view){
  const {arena,run}=view;
  for(const [lane,g] of Object.entries(arena.gates)){
    const group=view.attack?.groups.find(a=>a.lane===lane || a.otherLane===lane);
    const refill=run.world.refill?.lanes;
    const active=run.phase==='battle'&&refill?refill.includes(lane):run.phase!=='result'&&!!group;
    const color=active?'#ba382c':'#384e49';
    c.save();c.translate(g.x,g.y);
    c.rotate({west:0,east:Math.PI,north:Math.PI/2}[lane]);
    c.scale((lane==='north'?g.h:g.w)/2,(lane==='north'?g.w:g.h)/3);
    block(c,-1,-1.5,2,3,active?'#ed642529':'#392f2314');
    c.strokeStyle=active?'#b44734':'#52493966';c.lineWidth=.055;c.setLineDash([.18,.15]);
    c.strokeRect(-1,-1.5,2,3);c.setLineDash([]);
    for(const dy of [-1.6,1.3]){
      block(c,-1,dy,2,.32,'#303843');
      for(let j=0;j<4;j++)block(c,-.91+j*.5,dy+.04,.24,.22,active?'#ffbd50':'#a29a81');
    }
    for(const dx of [-.65,-.16]){
      c.beginPath();c.moveTo(dx,-.38);c.lineTo(dx+.36,0);c.lineTo(dx,.38);
      c.lineWidth=.17;c.strokeStyle=active?'#fff5d5':'#e6d3aa';c.stroke();
      c.lineWidth=.105;c.strokeStyle=color;c.stroke();
    }
    c.restore();
    if(run.phase!=='battle'){
      // The approach can contain mines or wrecks. Keep both signs at the gate.
      const north=lane==='north', final=active&&run.wave===15;
      const y=north ? .52 : g.y-g.h/2-.6;
      badge(c,north&&final?g.x-1.09:g.x,y,{west:'ЗАПАД',north:'СЕВЕР',east:'ВОСТОК'}[lane],color,'#fff7e2',.36);
      if(active&&!final){
        const count=view.attack.queue?.filter(item=>item.lane===lane).length||group.types.length;
        const stat=view.attack.duration?'ГРУППА '+(group.pack+1):
          count+(count===1?' ТАНК':count<5?' ТАНКА':' ТАНКОВ');
        badge(c,north?g.x+2.5:g.x,north?y:y-.67,stat,'#172d40','#ffdc80',.36);
      }
      if(final){
        const boss=view.attack.groups.some(a=>a.id==='boss' && a.lane===lane);
        const label=boss?'БОСС':'ПОДДЕРЖКА';
        badge(c,north?g.x+1.18:g.x,north?y:y-.67,label,'#172d40','#ffdc80',.38);
      }
    }
  }
}
function drawEffects(c,world){
  for(const shot of world.projectiles){
    if(shot.source.weaponType==='mg'){drawTracer(c,shot);continue;}
    const enemy=shot.source.side==='enemy',color=enemy?'#f34327':'#2eafff';
    c.beginPath();c.moveTo(shot.x,shot.y);c.lineTo(shot.x-(shot.dx||0)*.62,shot.y-(shot.dy||0)*.62);
    c.lineWidth=.15;c.strokeStyle=color+'9e';c.stroke();
    circle(c,shot.x,shot.y,.125,enemy?'#ffe87e':'#f1ffff',color,.08);
  }
  for(const fx of world.effects){
    if(fx.kind==='mine'||fx.kind==='sapper-cancelled')continue;
    c.save();c.globalAlpha=Math.min(1,fx.ttl*6);c.translate(fx.x,fx.y);
    if(fx.kind==='wall-chip'){
      for(let i=0;i<3;i++){
        c.rotate(Math.PI*2/3);
        block(c,.17,-.09,.21,.18,'#3b4146');
        block(c,.2,-.06,.15,.12,'#e1ded3');
      }
    }else if(fx.kind==='flame'){
      c.rotate(fx.angle);
      for(let i=0;i<17;i++){
        const a=fx.coneAngle*(i/16-.5),r=(fx.lengths?.[i]??fx.range)*(.75+Math.sin(i*3+fx.ttl*34)*.15);
        for(const [scale,color] of [[1,'#ff54257a'],[.72,'#ffb229bf'],[.46,'#fff691']]){
          c.beginPath();c.moveTo(.4,0);c.lineTo(Math.cos(a)*r*scale,Math.sin(a)*r*scale);
          c.strokeStyle=color;c.lineWidth=.4;c.stroke();
        }
      }
    }else if(fx.kind==='tesla'){
      const dx=fx.endX-fx.x,dy=fx.endY-fx.y;
      c.beginPath();c.moveTo(0,0);
      for(let i=1;i<9;i++)c.lineTo(dx*i/9+Math.sin(i*7+fx.ttl*50)*.18,dy*i/9+Math.cos(i*9)*.18);
      c.lineTo(dx,dy);c.lineWidth=.19;c.strokeStyle='#944fff';c.stroke();c.lineWidth=.07;c.strokeStyle='#fafaff';c.stroke();
    }else{
      const r=.22+(.16-fx.ttl)*3;
      circle(c,0,0,r*.66,'#ff7839ad','#ffdf57');
      for(let j=0;j<8;j++){c.rotate(Math.PI/4);block(c,r,0,.18,.09,'#fffbe1');}
    }
    c.restore();
  }
}
function mineRanges(c,mine){
  const normal=mineReach(mine,ENEMIES.medium),boss=mineReach(mine,ENEMIES.boss);
  c.save();
  circle(c,mine.x,mine.y,normal,'#64fcde24','#00483d',.12);
  circle(c,mine.x,mine.y,normal,null,'#8effe4',.055);
  c.setLineDash([.18,.12]);
  circle(c,mine.x,mine.y,boss,null,'#693a12',.13);
  circle(c,mine.x,mine.y,boss,null,'#ffdb78',.06);
  c.restore();
}
function drawWorld(c,run,guided=false,ghost,{arena,selectedId,pickingUpgrade,artTime=0,trial,bounds,scale}={}){
  const world=run.world;
  const mine=ghost?.kind==='mine'?ghost:world.mines.find(m=>m.id===selectedId);
  if(mine)mineRanges(c,mine);
  drawNapalm(c,run);
  minefields(c,world,ghost);
  if(arena){buildings(c,arena);millSails(c,arena,artTime);}
  defenses(c,run,ghost);headquarters(c,world.base,run);
  for(const o of [world.base,...world.emplacements]){
    if(o.fortified){
      const x=o.x+(o.r||1)*.78,y=o.y+(o.r||1)*.72;
      circle(c,x,y,.21,'#114452','#9bf5cd',.045);
      block(c,x-.11,y-.038,.22,.076,'#b0ffdd');
      block(c,x-.038,y-.11,.076,.22,'#b0ffdd');
    }
    if(run.phase==='prep'&&!pickingUpgrade&&o.skipCarriers&&o.weaponId){
      const dy=o.kind==='base'?2.32:1;
      badge(c,o.x,o.y+dy,'Без носителей','#18304b','#ffdd87',.37);
    }
  }
  for(const m of world.bossMines||[]){
    const delay=m.armAt-world.time;
    circle(c,m.x,m.y,m.r,delay>0?'#fa901944':'#e019254f',delay>0?'#ff9f49':'#ae0e10',.09);
    badge(c,m.x,m.y,delay>0?delay.toFixed(1).replace('.',','):'−20','#8a131b','#fff5d5',.38);
  }
  for(const enemy of world.enemies){
    if(enemy.kind==='target'&&enemy.alive){
      circle(c,enemy.x,enemy.y,.51,'#f75143','#551d22',.065);
      circle(c,enemy.x,enemy.y,.33,'#fff9e2');circle(c,enemy.x,enemy.y,.165,'#e53630');
      if(!guided)badge(c,enemy.x+1.76,enemy.y,'Мишень','#962d26');
    }else if(enemy.kind!=='target'){
      tank(c,enemy,run);
      if(enemy.miniBoss)badge(c,enemy.x,enemy.y<2?enemy.y+1.2:enemy.y-1.2,'МИНИ-БОСС  '+Math.ceil(enemy.hp),'#5b2135','#ffdb78',.38);
    }
  }
  if(trial)drawTrialTarget(c,trial,arena,bounds,scale);
  tank(c,world.player,run);
  if(run.phase==='deployment'&&!guided){
    const p=world.player;
    badge(c,world.base.x+2.18,world.base.y,'Штаб','#153e83');
    if(!run.firstMovement)badge(c,p.x,p.y+1.12,'ВЫ','#1352a6');
  }
  drawEffects(c,world);
  drawArsenal(c,run);
}
function drawSectors(c,sectors,focus){
  for(const sector of sectors||[]){
    if(!sector.points.length)continue;
    c.save();
    if(focus?.id===sector.id){
      const tint={mg:'#bfff85',flame:'#ff8137',tesla:'#5acbff',cannon:'#ffe25c'}[focus.type];
      c.fillStyle=tint+'66';c.strokeStyle='#122c46';c.lineWidth=.135;
    }else{
      c.fillStyle=focus?'#22ebbd15':'#22ebbd30';c.strokeStyle=focus?'#12676155':'#126761b0';c.lineWidth=.055;
    }
    c.beginPath();c.moveTo(sector.points[0].x,sector.points[0].y);
    for(const point of sector.points.slice(1))c.lineTo(point.x,point.y);
    c.closePath();c.fill();c.stroke();
    if(focus?.id===sector.id){
      c.lineWidth=.075;c.strokeStyle='#fffce8';c.setLineDash([.22,.11]);c.stroke();
    }
    c.restore();
  }
}
function mounts(world){
  const p=world.player;
  return [p,{...p,id:'secondary',weaponId:p.secondaryWeaponId},world.base,...world.emplacements];
}
function drawAim(c,view,weight=1,secondary=false){
  if(!view.aim)return;
  const {aim,run}=view,p=run.world.player;
  const color=secondary?'#78fff2':['enemy','target'].includes(aim.kind)?'#ffef64':'#ffffff';
  c.save();
  if(aim.cone){
    c.beginPath();c.moveTo(p.x,p.y);
    for(const point of aim.cone)c.lineTo(point.x,point.y);
    c.closePath();c.fillStyle=secondary?'#3af5ef29':'#ffe08140';c.strokeStyle=color;c.lineWidth=.04;c.fill();c.stroke();
  }
  c.beginPath();c.moveTo(p.x,p.y);c.lineTo(aim.x,aim.y);c.setLineDash([.09*weight,.19*weight]);
  c.strokeStyle='#1f2c3880';c.lineWidth=.09*weight;c.stroke();
  c.strokeStyle=color;c.lineWidth=.045*weight;c.stroke();c.setLineDash([]);
  circle(c,aim.x,aim.y,secondary?.16:.12,color,'#233348',.04);
  if(aim.ready<1){
    c.beginPath();c.arc(p.x,p.y,secondary?.86:.74,-Math.PI/2,Math.PI*(Math.max(0,aim.ready)*2-.5));
    c.lineWidth=.08;c.strokeStyle=secondary?'#78fff2':'#3fbaff';c.stroke();
  }
  c.restore();
}
function drawBoard(canvas,view,{preview,command,selectedId,selectedWeapon,guided,trial}={}){
  const win=canvas.ownerDocument.defaultView;
  const rect=canvas.getBoundingClientRect(),ratio=win.devicePixelRatio||1;
  if(!rect.width||!rect.height)return;
  const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const c=canvas.getContext('2d'),fit=viewport(width,height,view.arena);
  c.setTransform(fit.scale,0,0,fit.scale,fit.x,fit.y);c.lineCap='round';c.lineJoin='round';
  c.save();c.beginPath();c.rect(0,0,view.arena.width,view.arena.height);c.clip();
  terrain(c,view.arena);
  const animateWater=view.arena.water&&!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const artTime=animateWater?(win.performance?.now()??0)/1000:0;
  waterFlow(c,view.arena,artTime);
  const run=view.run,world=run.world,proposal=preview?.ok?preview:null;
  const frame=trial&&!proposal?trialFrame(view,{...trial,reduced:win.matchMedia?.('(prefers-reduced-motion: reduce)').matches}):null;
  const sectors=visibleSectors(view,proposal);
  const proposedWorld=proposal?.state?.world;
  const to=proposedWorld&&selectedWeapon&&mounts(proposedWorld).find(o=>o.weaponId===selectedWeapon);
  const focus=to&&{id:to.id,type:proposal.state.weapons[selectedWeapon].type};
  if(frame?.sector)drawSectors(c,[frame.sector],{id:'player',type:run.weapons[trial.secondary?world.player.secondaryWeaponId:world.player.weaponId].type});
  else drawSectors(c,['tank','secondary'].includes(command?.target?.kind)?sectors:sectors.filter(s=>!['player','secondary'].includes(s.id)),focus);
  for(const layer of pathLayers({...view,paths:proposal?.paths||view.paths}))drawPaths(c,layer.paths,layer,fit.scale/ratio);
  gates(c,view);
  if(frame)drawAim(c,{run:frame.scene,aim:frame.aim},Math.max(1,22*ratio/fit.scale));
  else {
    if(view.secondaryAim)drawAim(c,{run,aim:view.secondaryAim},1,true);
    drawAim(c,view);
  }
  const ghost=proposedWorld&&command?.type==='build'?
    (command.kind==='mine'?proposedWorld.mines:proposedWorld.emplacements).at(-1):null;
  // Removal has no effect on pathing. Keep the inspected field and its
  // distances visible until the command is confirmed.
  const removingMine=command?.type==='dismantle'&&world.mines.some(m=>m.id===command.pointId);
  const scene=frame?.scene||(removingMine?run:proposal?.state||run);
  drawChargeLanes(c,view);
  drawWorld(c,scene,guided||!!frame,ghost,{arena:view.arena,selectedId,pickingUpgrade:view.pickingUpgrade,artTime,
    trial:frame,bounds:trial?.bounds,scale:fit.scale/ratio});
  if(proposal?.access)drawPaths(c,proposal.access,{color:'#9bffe9',ink:'#146153',dash:[]},fit.scale/ratio);
  drawBattleSignals(c,view);
  if(run.phase==='prep'){
    if(proposal&&command?.type==='build'&&command.kind!=='mine'){
      const body=world.wrecks.find(o=>o.id===command.wreckId);
      if(body){
        c.save();c.setLineDash([.16,.11]);
        circle(c,body.x,body.y,body.r+.14,'#57fcdb44','#00483d',.09);
        c.restore();
      }
    }
    const before=[...mounts(world),...world.wrecks];
    const old=before.find(o=>o.weaponId===selectedWeapon&&selectedWeapon);
    const selected=ghost?.kind==='mine'?null:before.find(o=>o.id===selectedId);
    for(const o of new Set([selected,old]))if(o)circle(c,o.x,o.y,(o.r||1.3)+.21,null,'#fff8a9',.095);
    if(to&&to.id!==old?.id){
      if(old&&(old.x!==to.x||old.y!==to.y))drawArrow(c,old,to,'#135a9d',.1);
      circle(c,to.x,to.y,(to.r||1.3)+.32,null,'#00ffe2',.12);
    }
  }
  const breach=breachMarker(view);
  if(breach){
    drawArrow(c,breach,{x:breach.targetX,y:breach.targetY},'#b13325',.1);
    circle(c,breach.x,breach.y,.55,'#d945439c','#fff0ac');
    badge(c,breach.x,breach.y-.78,breach.label,'#9b291d');
  }
  if(run.paused){
    block(c,0,0,view.arena.width,view.arena.height,'#0b142575');
    badge(c,view.arena.width/2,view.arena.height/2,'ПАУЗА','#101d32','#ffda7c',.85);
  }
  c.restore();
}
function renderArena(c,arena){terrain(c,arena);waterFlow(c,arena,0);buildings(c,arena);millSails(c,arena,0);}
module.exports={drawBoard,renderArena,drawWorld};
