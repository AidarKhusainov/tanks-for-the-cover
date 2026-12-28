'use strict';
const {layerCapacity}=require('../domain/battle/barricades.js');
const {isMineHidden}=require('../domain/battle/defenses.js');
const {dropsTrophy}=require('../domain/run/equipment.js');
const {superheavy}=require('./superheavy.js');
const INK='#142333',BLUE=['#16408a','#2167d8','#43a4ff','#92e8ff'],RED=['#842d3a','#ce3b36','#ff6248','#ffc570'];
const TROPHY_DIAMOND='#fffbe1';
// Portraits and practice targets use the queue's miniHp until the enemy spawns.
function showsTrophy(actor){
  return dropsTrophy(actor.miniHp?{...actor,miniBoss:true}:actor);
}
const circle=(c,x,y,r,fill,stroke,width=.05)=>{
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
};
function block(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
function badge(c,x,y,text,bg,fg='#fff',size=.4){
  c.save();c.textAlign='center';c.font=`900 ${size}px Arial,sans-serif`;
  const w=c.measureText(text).width+.44,h=size+.24;
  block(c,x-w/2,y-h/2+.07,w,h,'#1223334a');
  block(c,x-w/2,y-h/2,w,h,bg);
  c.fillStyle=fg;c.fillText(text,x,y+size*.35);c.restore();
}
function health(c,o,width,y=o.y-o.r-.22,always=false){
  const layered=layerCapacity(o)>0;
  if((!always&&!layered&&o.hp>=o.maxHp)||!o.hp)return;
  if(y<.08)y=o.y+o.r+.14;
  block(c,o.x-width/2-.04,y-.04,width+.08,.22,INK);
  block(c,o.x-width/2,y,width*o.hp/o.maxHp,.14,o.side==='enemy'?'#ff6656':'#65efad');
  if(layered)block(c,o.x-.035,y,.07,.14,INK);
}
function turret(c,actor,type,angle,time,scale=1){
  const colors=actor.side==='enemy'?RED:BLUE,flash=time-(actor.lastFiredAt??-1)<.1;
  c.save();c.translate(actor.x,actor.y);c.rotate(angle);c.scale(scale,scale);
  const x=flash?.67:.76;
  if(type==='mg'){
    block(c,.17,-.079,x+.08,.158,INK);
    block(c,.25,-.04,x,.068,'#b4c9d4');
    block(c,.21,-.115,.32,.235,INK);
    block(c,.255,-.08,.23,.124,'#728ca5');
    block(c,.275,.055,.2,.18,'#ffba43');
    for(const i of [0,.09])block(c,.31+i,.07,.043,.12,'#9f682a');
    block(c,x+.1,-.11,.145,.22,INK);
    block(c,x+.12,-.084,.103,.09,'#96a7ae');
    if(flash){
      circle(c,x+.35,0,.2,'#ffbd287d');
      block(c,x+.24,-.05,.21,.1,'#fff6b8');
    }
  }else{
    block(c,.12,-.115,x-.04,.23,INK);block(c,.19,-.058,x-.12,.108,'#b4c9d4');
    block(c,.22,-.058,x-.12,.035,'#ffffff');
    block(c,x-.12,-.148,.22,.295,INK);
    block(c,x-.085,-.1,.135,.2,type==='flame'?'#ff892c':type==='tesla'?'#ce83ff':'#8cabbb');
    if(type==='flame')block(c,.33,-.105,.18,.21,'#ffd250');
    if(type==='tesla')for(const i of [0,.16])block(c,.31+i,-.14,.085,.28,'#984edd');
  }
  circle(c,0,0,.315,INK);
  if(showsTrophy(actor)){
    circle(c,0,0,.285,null,'#ffe075',.065);
    if(type!=='cannon'){
      for(const dy of [-.125,.075])block(c,.25,dy,x-.22,.05,'#ffc038');
      block(c,x-.11,-.155,.07,.31,'#ffec92');
    }
    // Keep the diamond upright while the gun tracks its target.
    c.save();c.rotate(Math.PI/4-angle);
    block(c,-.14,-.14,.28,.28,TROPHY_DIAMOND);c.restore();
  }else{
    circle(c,0,0,.26,colors[0]);circle(c,0,-.04,.235,colors[2]);
    circle(c,-.04,-.035,.13,colors[1]);block(c,-.12,-.13,.14,.065,colors[3]);
  }
  if(flash&&type==='cannon'){
    circle(c,x+.29,0,.29,'#ffb2298c');circle(c,x+.26,0,.15,'#fff6b8');
  }
  c.restore();
}
function sapperHull(c,time){
  // Striped yellow roller and a pulsing amber roof light in place of a turret.
  block(c,.39,-.59,.34,1.18,INK);
  block(c,.46,-.53,.21,1.06,'#ffd13c');
  c.strokeStyle=INK;c.lineWidth=.11;
  for(let i=0;i<4;i++){
    const y=-.54+i*.28;
    c.beginPath();c.moveTo(.45,y);c.lineTo(.68,y+.2);c.stroke();
  }
  circle(c,-.02,0,.24,INK);
  circle(c,-.02,0,.17,'#fe740f');
  circle(c,-.02,0,.11+.045*Math.sin(time*10),'#fff7b2');
}
function trackedHull(c,colors,wheeled,heavy){
  for(const d of [-1,1]){
    const y=d*.36-.145;
    if(wheeled){
      for(const x of [-.47,.15]){
        block(c,x,y,.33,.31,INK);block(c,x+.05,y+.04,.2,.11,'#627683');
      }
    }else{
      block(c,-.56,y,1.1,.295,INK);
      for(let j=0;j<6;j++){
        const x=-.505+j*.17;
        block(c,x,y+.05,.115,.188,heavy?'#69717e':'#647488');
        block(c,x,y+.04,.115,.05,'#b5bfc2');
      }
    }
  }
  block(c,-.55,-.33,1.08,.66,INK);block(c,-.48,-.29,.94,.58,colors[0]);
  block(c,-.43,-.29,.86,.51,colors[1]);block(c,-.43,-.29,.86,.065,colors[3]);
  block(c,.29,-.245,.15,.49,colors[2]);
  for(let i=0;i<3;i++)block(c,-.45,-.18+i*.143,.12,.068,INK);
  for(const d of [-1,1]){
    if(heavy)block(c,-.34,d*.35-.065,.73,.13,colors[2]);
    block(c,.41,d*.23-.05,.12,.1,'#fff4b7');
  }
}
function spiderHull(c,o){
  const phase=(o.trackDistance||0)*8;
  // Alternate the middle legs with the opposite pair of outer legs.
  c.lineCap='round';
  for(const side of [-1,1])for(const leg of [-1,0,1]){
    const stride=Math.sin(phase)*side*(leg===0?-1:1);
    const kneeX=.37*leg+.04*stride,kneeY=side*.34;
    const footX=.44*leg+.095*stride,footY=side*(leg===0?.59:.455);
    c.beginPath();c.moveTo(.17*leg,side*.16);
    c.lineTo(kneeX,kneeY);c.lineTo(footX,footY);
    c.strokeStyle=INK;c.lineWidth=.17;c.stroke();
    c.strokeStyle='#90b5ce';c.lineWidth=.075;c.stroke();
    circle(c,kneeX,kneeY,.084,INK);circle(c,kneeX,kneeY,.048,'#ffc65d');
    block(c,footX-.076,footY-.055,.152,.11,INK);
  }
  circle(c,0,0,.395,INK);
  circle(c,0,0,.33,BLUE[1],BLUE[3],.055);
  block(c,-.32,-.19,.59,.38,BLUE[0]);
  block(c,.28,-.135,.08,.27,'#ffcf5a');
}
function hoverHull(c,o,time){
  // Keep the wake aligned with momentum during a turn.
  if(o.speed>.15){
    c.save();c.rotate(Math.atan2(o.vy,o.vx)-o.bodyAngle);
    for(const side of [-1,1]){
      const wave=.1*Math.sin(time*9+side),length=.13*o.speed;
      block(c,-.34-length,.35*side-.02,length,.05,'#dbffffbe');
      block(c,-.28-length+wave,.45*side-.02,length*.68,.046,'#c0ffffa3');
    }
    c.restore();
  }
  for(const [r,fill] of [[.46,INK],[.396,'#607d92'],[.33,'#274861'],[.29,'#41c5d2']]){
    for(const x of [-.13,.13])circle(c,x,0,r,fill);
    block(c,-.13,-r,.26,r*2,fill);
  }
  for(const side of [-1,1]){
    for(const x of [-.21,0,.21])block(c,x-.024,side*.37-.05,.048,.1,INK);
    block(c,.34,side*.16-.042,.115,.084,'#fff1b3');
    const y=.215*side;
    circle(c,-.38,y,.167,INK);
    circle(c,-.38,y,.122,'#31556a');
    c.save();c.translate(-.38,y);c.rotate(time*(2+o.speed*2)*side);
    block(c,-.112,-.035,.224,.07,'#bcf5ff');block(c,-.035,-.112,.07,.224,'#89d4e2');c.restore();
  }
}
function spiderGuns(c,o,run){
  // A separate recoil clock is needed for asymmetric rates of fire.
  for(const side of [-1,1]){
    const secondary=side===1;
    const gun=run.weapons[secondary?o.secondaryWeaponId:o.weaponId];
    if(!gun)continue;
    const offset=side*.216;
    const mount={x:o.x-Math.sin(o.angle)*offset,y:o.y+Math.cos(o.angle)*offset,
      side:o.side,lastFiredAt:gun.lastAttackAt};
    const angle=(secondary?o.secondaryAngle:o.autoAngle)??o.angle;
    turret(c,mount,gun.type,angle,run.world.time,.76);
  }
}
function tank(c,o,run){
  if(!o.alive||o.hp<=0)return;
  if(o.type==='boss'){
    superheavy(c,o,run.world.time);
    if(!o.entry || (o[o.entry.axis]-o.entry.lip)*o.entry.sign>=0)health(c,o,2.7,o.y-o.r-.38,true);
    return;
  }
  const player=o.kind==='player',heavy=o.type==='heavy',light=o.type==='light';
  const sapper=o.type==='sapper';
  const colors=player?BLUE:sapper?['#8f421d','#ed8e10','#ffb627','#ffeb8c']:RED,s=light?.88:heavy?1.16:1;
  const wheeled=player&&run.vehicle==='wheels';
  c.save();c.translate(o.x,o.y);c.scale(s,s);
  circle(c,.045,.095,.64,'#15262555');
  if(player)circle(c,0,0,.69,'#348cdd32','#edffff',.065);
  c.rotate(o.bodyAngle||0);
  if(player&&run.vehicle==='spider')spiderHull(c,o);
  else if(player&&run.vehicle==='hover')hoverHull(c,o,run.world.time);
  else trackedHull(c,colors,wheeled,heavy);
  if(sapper)sapperHull(c,run.world.time);
  c.restore();
  if(player&&o.secondaryWeaponId)spiderGuns(c,o,run);
  else if(!sapper)turret(c,o,player?run.weapons[o.weaponId]?.type:o.weaponType,o.autoAngle??o.angle??0,run.world.time,s);
  if(light&&o.pressure)badge(c,o.x,o.y-1.11,'!','#a52b23','#fff5a8',.36);
  if(o.intent==='dodge')badge(c,o.x,o.y+.91,'»',INK,'#ffe899');
  health(c,o,1.15*s,o.y-.9*s,player||sapper);
}
function headquarters(c,o,run){
  c.save();c.translate(o.x,o.y);c.scale(1/16,1/16);
  const rect=(...args)=>block(c,...args);
  rect(-14,-10,33,30,'#384a4280');rect(-16,-16,32,32,INK);rect(-15,-14,30,29,'#758899');
  rect(-14,-13,28,26,'#dcdac3');rect(-11,5,22,10,'#7f909f');
  for(const x of [-15,10]){
    rect(x,-15,5,30,'#9babb0');rect(x,-15,5,25,'#f1e4c4');
    for(const y of [-12,7])rect(x+1,y,3,3,'#566779');
  }
  rect(-13,-16,26,23,'#172d55');rect(-12,-15,24,20,'#2355aa');
  for(let i=0;i<6;i++){rect(i*4-12,-15,3,10,'#509df0');rect(i*4-12,-5,3,9,'#2d70d4');}
  rect(-12,-7,24,2,'#90daff');rect(-12,-5,24,1,'#234377');
  rect(-7,8,14,8,INK);rect(-6,9,12,6,'#465872');rect(-6,9,12,1,'#89a4b9');
  for(const x of [-10,8])rect(x,9,2,4,'#ffdb68');
  if(!o.weaponId&&!o.builtin){
    rect(-4,-10,8,9,INK);rect(-3,-9,6,7,'#f0f9ff');rect(-1,-9,2,7,'#63b2ff');
  }
  rect(-11,-28,2,17,'#24344b');rect(-11,-29,2,2,'#ffe592');
  const flap=Math.sin(run.world.time*3);
  for(let i=0;i<13;i++){
    const y=-28+Math.round(flap*Math.sin(i/3));
    rect(-9+i,y,1,7,'#16478d');rect(-9+i,y,1,5,'#349afb');rect(-9+i,y,1,1,'#a8e7ff');
  }
  c.restore();
  if(o.weaponId||o.builtin)turret(c,o,run.weapons[o.weaponId]?.type||'mg',o.angle||0,run.world.time,o.weaponId?1.33:1.08);
  health(c,o,2,o.y+1.12,true);
}
// One transparent 32×32 tile per remaining charge count.
const mineTiles=new Map();
function paintMine(c,charges,maxCharges,hidden){
  const rect=(...args)=>block(c,...args);
  function patch(x,y,w,h,tone){
    rect(x+2,y,w-4,h,tone);rect(x,y+2,2,h-4,tone);rect(x+w-2,y+2,2,h-4,tone);
  }
  for(const [x,y] of [[-12,-4],[-7,6],[9,1],[-4,-11],[8,8],[4,-9],[1,11],[-12,0],[10,-6]]){
    rect(x,y+1,2,1,'#67412777');rect(x,y,2,1,'#ffe092a8');
  }
  const positions=maxCharges===4?[[-6,5],[6,5],[-6,-5],[6,-5]]:[[0,5],[-6,-5],[6,-4]];
  positions.forEach(([x,y],i)=>{
    c.save();c.translate(x,y);
    patch(-5,-2,11,8,'#623d2190');rect(-3,6,6,1,'#ffe8ac96');
    if(i<charges){
      patch(-5,-4,10,9,'#292d29');patch(-4,-4,8,7,'#66705d');
      rect(-3,-4,6,1,'#deeab7');rect(-4,-2,1,3,'#9baf83');
      rect(-3,2,6,1,'#393f32');rect(-2,-3,4,5,'#473128');
      rect(-2,-2,4,3,'#ea6c28');rect(-1,-2,2,1,'#ffec8a');rect(-1,-1,2,1,'#ffc035');
      rect(-4,1,1,1,'#ffe45a');rect(3,1,1,1,'#ffe45a');
      if(hidden){
        rect(-4,-4,8,2,'#a4e472');rect(-5,-2,4,3,'#578649');rect(2,0,3,3,'#75b356');
      }
    }else{
      patch(-4,-2,8,5,'#462d2191');rect(-2,-1,4,2,'#4935289e');
    }
    c.restore();
  });
  for(const d of [-1,1]){
    c.save();c.translate(11*d,d===1?6:-9);c.scale(d,1);
    rect(0,-1,2,7,'#654929');rect(0,-2,5,4,'#423921');rect(0,-2,3,3,'#ffbc37');rect(3,-1,2,1,'#ffd653');
    c.restore();
  }
}
function minefields(c,world,ghost){
  const doc=c.canvas?.ownerDocument;
  for(const m of world.mines){
    c.save();
    if(ghost===m)c.globalAlpha=.86;
    const max=m.maxCharges??3,hidden=isMineHidden(m),key=max+':'+m.charges+':'+hidden;
    if(doc){
      if(!mineTiles.has(key)){
        const tile=doc.createElement('canvas');
        tile.width=tile.height=32;
        const brush=tile.getContext('2d');
        brush.translate(16,16);paintMine(brush,m.charges,max,hidden);
        mineTiles.set(key,tile);
      }
      c.imageSmoothingEnabled=false;c.drawImage(mineTiles.get(key),m.x-1,m.y-1,2,2);
    }else{
      c.translate(m.x,m.y);c.scale(1/16,1/16);paintMine(c,m.charges,max,hidden);
    }
    c.restore();
  }
  for(const fx of world.effects){
    if(fx.kind!=='mine')continue;
    const t=1-fx.ttl/.3,r=.28+t*1.04;
    c.save();c.translate(fx.x,fx.y);c.globalAlpha=Math.min(1,fx.ttl*6);
    circle(c,0,0,r,'#ff7b2244','#ff9c34',.14-.1*t);
    for(let i=0;i<10;i++){
      c.rotate(Math.PI/5);
      block(c,r,0,.24,.1,'#ffdb69');block(c,r+.16,0,.12,.08,'#fff6b8');
    }
    c.restore();
  }
}
function barricadeSections(c,point,preview){
  const rotated=point.orientation===90;
  for(const rect of point.sections||[]){
    const {x,y,w,h}=rect;
    c.save();
    c.translate(x+w/2,y+h/2);
    if(rotated)c.rotate(Math.PI/2);
    const length=rotated?h:w,depth=rotated?w:h;
    c.beginPath();c.rect(-length/2,-depth/2,length,depth);c.clip();
    if(preview)block(c,-length/2,-depth/2,length,depth,'#ffa84c49');
    const width=Math.min(.37,length*.88),count=Math.max(1,Math.round(length/.54));
    c.strokeStyle='#342d2b';c.lineWidth=.07;
    c.beginPath();
    for(let i=0;i<=count*4;i++){
      const along=(i/(count*4)-.5)*length;
      const off=(i%2===0?-.11:.12)*Math.min(depth,1);
      if(i===0)c.moveTo(along,off);else c.lineTo(along,off);
    }
    c.stroke();
    for(let i=0;i<count;i++){
      const left=(i+.5)*length/count-length/2;
      const leg=Math.min(.29,depth*.43);
      c.beginPath();c.moveTo(left-width/2,-leg);c.lineTo(left+width/2,leg);
      c.moveTo(left-width/2,leg);c.lineTo(left+width/2,-leg);
      c.moveTo(left,-leg*.53);c.lineTo(left,leg*1.25);
      c.strokeStyle='#f1c17f';c.lineWidth=.16;c.stroke();
      c.strokeStyle='#3d4650';c.lineWidth=.085;c.stroke();
    }
    c.restore();
  }
}
function defenses(c,run,ghost){
  const world=run.world;
  for(const wreck of world.wrecks){
    c.save();c.translate(wreck.x,wreck.y);c.rotate(.22);
    c.scale(wreck.r/.45,wreck.r/.45);
    block(c,-.5,-.4,1,.85,'#302d32');block(c,-.46,-.31,.92,.6,'#7d6151');
    block(c,-.39,-.29,.65,.3,'#b48a60');circle(c,0,0,.26,'#4e4143','#d6ae72');
    block(c,-.13,-.04,.26,.08,'#efaa50');c.restore();health(c,wreck,wreck.r*2);
  }
  for(const p of world.emplacements){
    c.save();if(ghost===p)c.globalAlpha=.72;
    if(p.kind==='barricade'){
      barricadeSections(c,p,ghost===p);
      const x=p.x-p.r,y=p.y-p.r*.75;
      block(c,x,y,p.r*2,p.r*1.5,INK);
      for(let j=0;j<3;j++)block(c,x+.04,y+.05+p.r*j*.45,p.r*2-.08,p.r*.35,'#c28754');
      for(const d of [-1,1])block(c,p.x+d*p.r*.6-.05,y,.1,p.r*1.5,'#edc879');
    }else{
      circle(c,p.x,p.y,p.r+.1,INK);circle(c,p.x,p.y,p.r,'#5596bb','#c1efff',.065);
      turret(c,p,run.weapons[p.weaponId]?.type||(p.builtin?'mg':null),p.angle||0,world.time);
    }
    if(ghost!==p)health(c,p,1);
    c.restore();
  }
}
module.exports={circle,block,badge,tank,headquarters,minefields,defenses,showsTrophy,TROPHY_DIAMOND};
