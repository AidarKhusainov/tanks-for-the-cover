'use strict';

const {BATTLE}=require('../content/vehicles.js');
const {DEFENSES}=require('../content/economy.js');
const INK='#191d2b',STEEL='#667186',GOLD='#ffbb32';

// Draw in the plate's local frame. Debris always flies away from the hull.
function armorPlate(box,o,side,time){
  const max=side==='front'?BATTLE.boss.frontPlateHp:BATTLE.boss.plateHp;
  const hp=o.plates?.[side]??max,age=time-(o.plateHitAt?.[side]??-1);
  if(hp<=0){
    if(age<.4){
      for(const x of [-7,0,6]){
        const size=4*(1-age/.4);
        box(x+age*x,10+age*(16+Math.abs(x)),size,size,age<.12?'#fff5b4':STEEL);
      }
    }
    return;
  }
  const fraction=hp/max;
  box(-11,7,20,6,INK);
  box(-10,8,18,4,age<.13?'#fffce5':'#acb8c5');
  box(-10,8,18,1,'#e3f0fa');
  box(-10,11,18,1,STEEL);
  for(const x of [-9,6])box(x,9,1,1,INK);
  if(fraction<1){
    box(-4,8,2,2,INK);box(-5,10,2,2,INK);
    if(fraction<=.55){box(2,8,2,2,INK);box(3,10,2,2,INK);}
  }
  box(-11,13,20,2,INK);
  box(-10,13,18*fraction,1.5,fraction<=.35?'#ff8541':GOLD);
}

// 24 art pixels across the collider. The nose and treads overhang in the
// same proportion as the regular tank. Both pivots are in world space.
function superheavy(c,o,time){
  const scale=o.r/12,stage=o.stage||1;
  const speed=o.driveSpeed||0,charge=o.bossPhase==='charge';
  const warning=o.bossPhase==='warning',braking=o.bossPhase==='pause';
  const brakeAge=braking?BATTLE.boss.pauseSeconds+(DEFENSES[o.stopReason]?.extraPause||0)-(o.phaseTime||0):0;
  const pulse=Math.sin(time*(warning?25:10))>0;
  function box(x,y,w,h,tone){c.fillStyle=tone;c.fillRect(x,y,w,h);}
  c.save();c.translate(o.x,o.y);c.scale(scale,scale);
  c.save();c.rotate(o.bodyAngle||0);
  box(-12,-11,28,25,'#14202869');
  for(const d of [-1,1]){
    c.save();c.scale(1,d);
    // Signed travel plus the arc each track sweeps during a pivot.
    box(-13,6,26,7,INK);
    const offset=(d*9*(o.bodyAngle||0)-(o.trackDistance||0)/scale)%4;
    for(let i=-4;i<=4;i++){
      const left=i*4+offset,a=Math.max(-12,left),b=Math.min(12,left+2.6);
      if(a>=b)continue;
      box(a,7,b-a,5,STEEL);box(a,10,b-a,1,'#bfc9d0');
    }
    const hot=warning||charge;
    const jet=(hot?5:Math.min(3,Math.abs(speed)))+(pulse?1:0);
    box(-13-jet,4,jet,3,hot?'#ff643c':'#3e3a4696');
    box(-13-jet*.6,5,jet*.6,1,hot?'#fff5b4':'#c3b9a795');
    if(braking&&brakeAge<.35||Math.abs(speed)>1){
      // Dust fans out from the leading edge under braking.
      const t=braking?Math.max(0,brakeAge/.35):(time*3)%1;
      box((braking||speed<0?1:-1)*(11+t*6),12+t*4,4-3*t,2,'#f8e1ae9b');
    }
    c.restore();
  }
  box(-13,-9,25,18,INK);box(-12,-8,22,16,'#7f2438');
  box(-10,-6,20,12,'#ba3042');
  for(let i=0;i<4;i++)box(-12,-5+i*3,5,1.5,INK);
  for(const d of [-1,1]){
    c.save();c.scale(1,d);
    box(-11,7,19,3,INK);box(-10,7,17,2,'#ef4e39');
    armorPlate(box,o,d<0?'left':'right',time);
    box(-13,6,3,3,braking?'#ff684f':'#9d2831');
    box(6,5,4,3,warning&&pulse?'#fff':'#ffe987');
    // The ram still works when the plate is gone.
    box(8,0,5,10,INK);box(9,0,3,9,'#ba3042');
    box(10,0,2,4,'#ef4e39');box(9,6,2,2,INK);
    if(warning||charge)box(9,10,5,2,charge||pulse?'#ffffc8':GOLD);
    if(charge)box(-23,9,10,1,'#fff6b8bf');
    c.restore();
  }
  c.save();c.rotate(-Math.PI/2);c.translate(1,1);
  armorPlate(box,o,'front',time);
  c.restore();
  c.restore();

  c.rotate(o.angle||0);
  const age=time-(o.lastFiredAt??-1),recoil=Math.max(0,1-age/.19);
  c.save();c.translate(-recoil*3,0);
  box(3,-3,15,6,INK);box(6,-2,12,4,STEEL);box(6,-2,11,1,'#bbc7ce');
  box(15,-4,6,8,INK);box(16,-3,3,6,'#a8b6bc');box(16,0,3,3,STEEL);
  box(20,-2,1,4,o.gunLock?'#fff489':'#ff793d');
  if(age<.1){box(21,-2,7,4,'#ffb239');box(23,-4,3,8,'#fff6bc');}
  c.restore();
  // Stepped cupola and the stage marks stay aligned with the turret.
  box(-8,-5,15,10,INK);box(-6,-7,11,14,INK);
  box(-7,-4,13,8,'#90273a');box(-5,-6,9,12,'#cc3542');
  box(-6,-4,11,7,'#f45040');box(-5,-5,9,2,'#ff9b55');
  box(-5,-3,6,6,'#832637');box(-4,-2,4,4,INK);
  for(let i=0;i<stage;i++)box(2,-4+i*3,2,2,o.gunLock&&pulse?'#fff':GOLD);
  c.restore();
}
module.exports={superheavy};
