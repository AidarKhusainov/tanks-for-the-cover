'use strict';
const {playerDamage}=require('../domain/battle/vehicles.js');
const {formatNumber,armorHint,directionLabel,weaponLabel}=require('./model.js');
const {BATTLE,ENEMIES}=require('../content/vehicles.js');
const {badge}=require('./sprites.js');
const seconds=t=>(Math.ceil(Math.max(0,t||0)*10)/10).toFixed(1).replace('.',',')+' с';
function breachWarnings(view){
  if(view.run.phase!=='battle')return [];
  const world=view.run.world,objects=[...world.wrecks,...world.emplacements];
  return world.enemies.filter(enemy=>enemy.type==='heavy'&&enemy.breach&&enemy.breach.time>0).flatMap(enemy=>{
    const target=objects.find(object=>object.id===enemy.breach.targetId&&object.hp>0);
    if(!target)return [];
    return [{enemyId:enemy.id,x:enemy.x,y:enemy.y,targetId:target.id,targetX:target.x,targetY:target.y,targetRadius:target.r,seconds:enemy.breach.time+(enemy.stun||0),progress:Math.max(0,Math.min(1,1-enemy.breach.time/BATTLE.breachWarningSeconds))}];
  });
}
const shieldReady=base=>base.upgrades?.includes('base-shield')&&!(base.shieldCooldown>1e-8);
function gunSignal(lock,run,holdingLane,protectedTank) {
  if(!lock)return '';
  const {base,player}=run.world;
  const damage=ENEMIES.boss.damage,hit=playerDamage(run,damage);
  const survives=player.hp>hit+1e-8;
  if(lock.behind==='base'){
    if(shieldReady(base))return lock.intercept?'Щит штаба готов. Можно уйти с линии огня.':'Штаб под огнём. Щит готов принять выстрел.';
    const risk=base.hp<=damage?'Штаб падёт':'Штаб под огнём';
    if(protectedTank)return risk+' без прикрытия. '+(lock.intercept?'Щит танка примет выстрел.':'Прикройте штаб. Щит танка готов.');
    if(lock.intercept)return risk+' без прикрытия. '+(survives?'Ваш танк потеряет '+formatNumber(hit)+' HP.':'Ваш танк погибнет от выстрела на '+formatNumber(hit)+' HP.');
    return risk+'. Выстрел снимет '+damage+' HP.'+
      (player.alive?(survives?' Прикройте штаб на пунктире.':'Прикрытие будет стоить вам танка.'):'');
  }
  if(lock.intercept&&protectedTank)return 'Башня целится в вас. Щит танка готов.';
  if(lock.intercept)return holdingLane?'Башня целится в вас. Выстрел снимет '+formatNumber(hit)+' HP.':'Башня целится в вас. Сойдите с пунктира.';
  if(lock.behind==='enemy')return 'Прицел перекрыт. Сверхтяж выстрелит, когда танк отъедет.';
  if(lock.behind==='point')return 'Сверхтяж целится в турель.';
  return 'Сверхтяж выстрелит по пунктиру.';
}
function openArmor(boss,now){
  const open=side=>boss.plates?.[side]===0&&(now===undefined||now-boss.plateHitAt?.[side]<1.1);
  const front=open('front'),left=open('left'),right=open('right');
  if(left&&right)return front?'Вся броня разбита':'Оба борта открыты';
  if(left)return front?'Лоб и левый борт открыты':'Левый борт открыт';
  if(right)return front?'Лоб и правый борт открыты':'Правый борт открыт';
  return front?'Лоб открыт':'';
}
function bossSignal(boss,run){
  const {world}=run;
  const tankDamage=boss.threat?.tankDamage??playerDamage(run,BATTLE.boss.tankDamage);
  const {player,base}=world;
  if(boss.stun>1e-8)return 'Сверхтяж оглушён ещё '+seconds(boss.stun)+'. '+(boss.bossPhase==='pause'?'Бейте сейчас! Урон ×2.':'Заходите с тыла.');
  if(boss.bossPhase==='pause')return 'Бейте по Сверхтяжу! Урон ×2 ещё '+seconds(boss.phaseTime);
  const protectedTank=player.alive&&run.upgrades?.includes('shield')&&!(player.shieldCooldown>1e-8);
  const gun=gunSignal(boss.gunLock,run,boss.bossPhase==='warning',protectedTank);
  if(!['warning','charge'].includes(boss.bossPhase))
    return gun||openArmor(boss)||armorHint();
  const t=boss.threat||{};
  const prefix=boss.bossPhase==='warning'?'Таран через '+seconds(boss.phaseTime)+'. ':'Таран! ';
  if(boss.bossPhase==='warning' && (t.blockedByAlly || t.kind==='enemy'))
    return prefix+'Если охрана останется на пути, Сверхтяж отменит таран.';
  const loss=t.lethalTank?'Танк погибнет, рывок продолжится. ':'';
  let action;
  if(t.kind==='player'){
    action=tankDamage?'Перехват стоит '+formatNumber(tankDamage)+' HP. Без обстрела останется '+formatNumber(player.hp-tankDamage)+' HP.':'Перехват без урона. Сверхтяж ещё не разогнался.';
    if(t.baseBehind && !shieldReady(base) && base.hp<=BATTLE.boss.structureDamage)action+=' Без перехвата штаб падёт.';
  }
  else if(t.kind==='mine')action='Мина на пути остановит рывок. Бейте после подрыва.';
  else if(t.kind==='base' && t.damage && shieldReady(base))action='Щит штаба примет таран, если раньше не попадёт снаряд.';
  else if(t.kind==='base' && t.damage){
    const danger=base.hp<=t.damage;
    action=danger?'Штаб падёт от удара ('+t.damage+').':'Штаб получит '+t.damage+' урона.';
    if(!t.lethalTank && player.alive && player.hp>tankDamage+1e-8)
      action+=' Встаньте на пути. Перехват стоит до '+formatNumber(tankDamage)+' HP.';
    else if(!t.lethalTank)action+=player.alive?' После разгона танк с '+formatNumber(tankDamage)+' HP или меньше погибнет.':'Танк ещё не вернулся.';
  }else if(['point','barricade','wreck','base'].includes(t.kind)){
    const name={point:'Турель',barricade:'Баррикада',wreck:'Остов',base:'Штаб'}[t.kind];
    action=name+(t.damage?' потеряет '+formatNumber(t.damage)+' HP.':' остановит Сверхтяжа до разгона.');
  }else if(['wall','enemy'].includes(t.kind))action='Путь перекрыт. Готовьтесь стрелять после остановки.';
  else action='Уйдите с полосы и бейте сбоку.';
  return prefix+loss+action+(gun?' '+gun:'');
}
function drawChargeLanes(ctx,view){
  for(const b of view.run.world.enemies){
    if(b.sprint){
      const {start,end,left}=b.sprint;
      ctx.save();
      ctx.strokeStyle=left>0?'#ffae338c':'#ff751fa6';
      ctx.lineWidth=b.r*2;
      ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(end.x,end.y);ctx.stroke();
      drawArrow(ctx,b,end,'#fff5b9',.095);
      ctx.restore();
    }
    if(b.type!=='boss')continue;
    ctx.save();
    if(b.chargeEnd&&['warning','charge'].includes(b.bossPhase)){
      const a=b.chargeStart,z=b.chargeEnd,angle=Math.atan2(z.y-a.y,z.x-a.x);
      const length=Math.hypot(z.x-a.x,z.y-a.y);
      ctx.save();ctx.translate(a.x,a.y);ctx.rotate(angle);
      ctx.lineCap='round';ctx.lineWidth=b.r*2;ctx.strokeStyle='#e12225a3';
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);ctx.stroke();
      ctx.strokeStyle='#fff0bb';ctx.lineWidth=.065;
      ctx.beginPath();ctx.arc(length,0,b.r,-Math.PI/2,Math.PI/2);ctx.stroke();
      for(const sign of [-1,1]){
        ctx.beginPath();ctx.moveTo(0,b.r*sign);ctx.lineTo(length,b.r*sign);ctx.stroke();
      }
      for(let x=.95;x<length;x+=.82){
        ctx.beginPath();ctx.moveTo(x-.23,-.24);ctx.lineTo(x,0);ctx.lineTo(x-.23,.24);ctx.stroke();
      }
      ctx.restore();
    }
    if(b.gunLock){
      const lock=b.gunLock;
      ctx.setLineDash([.15,.12]);ctx.strokeStyle='#571a21';ctx.lineWidth=.12;
      ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(lock.end.x,lock.end.y);ctx.stroke();
      ctx.lineWidth=.055;ctx.strokeStyle='#ffcb6e';ctx.stroke();ctx.setLineDash([]);
      ctx.beginPath();ctx.arc(lock.end.x,lock.end.y,.38,0,Math.PI*2);ctx.strokeStyle='#b72922';ctx.lineWidth=.09;ctx.stroke();
    }
    ctx.restore();
  }
}
const callLabel=enemy=>'Вызов сапёра через '+seconds(enemy.radio.left+(enemy.stun||0));
function signalText(view){
  const run=view.run,world=run.world,signals=[];
  if(world.bossMines?.some(m=>m.armAt>world.time))signals.push('Мины! Выехайте из отмеченных кругов.');
  if(world.player.respawn>0)signals.push('Танк вернётся через '+seconds(world.player.respawn));
  for(const enemy of world.enemies){
    if(enemy.radio)signals.push(callLabel(enemy)+'. Сорвите вызов, уничтожив отмеченный танк.');
    if(enemy.type==='sapper')signals.push('Сапёр расчищает путь через минные поля.');
    if(enemy.sprint&&!(enemy.stun>1e-8))signals.unshift('РАЗГОН! Сойдите с оранжевой полосы и атакуйте сбоку.');
    else if(enemy.carrier){
      const tip=enemy.weaponType==='flame'&&run.weapons[world.player.weaponId]?.type==='flame'
        ?'Дайте тяжу выехать и зайдите сбоку. Башня поворачивается медленно.'
        :'Дайте танку выехать из ворот, чтобы забрать и корпус.';
      signals.push(`${weaponLabel(enemy.weaponType)} на вражеском танке. ${tip}`);
    }
    if(enemy.type==='boss')signals.unshift(bossSignal(enemy,run));
    if(enemy.stuckTime>3)signals.push('Враг расчищает подсвеченный путь.');
  }
  for(const warning of breachWarnings(view))signals.push(`ПРОЛОМ через ${seconds(warning.seconds)}. Тяж ударит по отмеченной преграде.`);
  if(run.phase==='battle' && view.futureAttack && run.wave!==14){
    const lanes=[...new Set(view.futureAttack.groups.map(group=>group.lane))].map(directionLabel);
    signals.push(`Следующая волна ${view.futureAttack.wave} — ${lanes.join(', ')}.`);
  }
  return signals;
}
function drawArrow(ctx,from,to,color,width=.055){
  const angle=Math.atan2(to.y-from.y,to.x-from.x),size=.28;
  ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();
  ctx.beginPath();ctx.moveTo(to.x,to.y);ctx.lineTo(to.x-size*Math.cos(angle-.5),to.y-size*Math.sin(angle-.5));ctx.lineTo(to.x-size*Math.cos(angle+.5),to.y-size*Math.sin(angle+.5));ctx.closePath();ctx.fill();
}
function drawPaths(ctx,paths,{color,dash,ink='#ac3828'},scale){
  ctx.save();
  for(const path of paths||[]){
    const points=path.points||[];
    if(points.length<2||path.count===0)continue;
    ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
    for(const point of points.slice(1))ctx.lineTo(point.x,point.y);
    ctx.setLineDash(dash);ctx.lineWidth=.155;ctx.strokeStyle=ink;ctx.stroke();
    ctx.lineWidth=.068;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([]);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],d=Math.hypot(a.x-b.x,a.y-b.y);
      if(d<.4)continue;
      drawArrow(ctx,{x:b.x+(a.x-b.x)*.28/d,y:b.y+(a.y-b.y)*.28/d},b,ink,.12);
    }
    const breach=path.decision==='breach';
    if(breach||path.count){
      // Leave the end of the line clear for the wreck's interaction marker.
      const a=breach?points.at(-2):points[0],b=breach?points.at(-1):points[1];
      const f=breach?Math.max(.25,1-38/(scale*Math.hypot(b.x-a.x,b.y-a.y))):
        scale<8&&Math.abs(b.x-a.x)>4?.85:.58;
      const label=breach?'ПРОЛОМ':'×'+path.count;
      badge(ctx,a.x+(b.x-a.x)*f,a.y+(b.y-a.y)*f,label,'#822b25','#fff5d5',Math.max(.42,11/scale));
    }
  }
  ctx.restore();
}
function drawSapperSignals(ctx,{arena,run}){
  const {world}=run;
  function label(actor,text,halfWidth,color='#ffdc70'){
    const x=Math.max(halfWidth,Math.min(arena.width-halfWidth,actor.x));
    badge(ctx,x,actor.y<2?actor.y+1.35:actor.y-1.42,text,'#2d1f24',color,.45);
  }
  function progress(at,r,fraction){
    ctx.save();ctx.beginPath();ctx.arc(at.x,at.y,r,-Math.PI/2,Math.PI*(2*fraction-.5));
    ctx.strokeStyle='#342127';ctx.lineWidth=.17;ctx.stroke();
    ctx.strokeStyle='#ffcf42';ctx.lineWidth=.09;ctx.stroke();ctx.restore();
  }
  for(const enemy of world.enemies){
    if(enemy.radio){
      progress(enemy,enemy.r+.3,1-enemy.radio.left/BATTLE.sapper.call);
      label(enemy,callLabel(enemy),3.6);
    }
    if(enemy.type==='sapper'&&!enemy.entry){
      label(enemy,'САПЁР',1.25);
      const field=world.mines.find(m=>m.id===enemy.fieldId);
      if(field&&enemy.work)progress(field,field.r,enemy.work/BATTLE.sapper.cycle);
    }
  }
  for(const item of world.queue){
    const gate=arena.gates[item.lane];
    if(item.type==='sapper')label(gate,'Сапёр в пути',2);
  }
  if(world.refill){
    world.refill.lanes.forEach(lane=>{
      const gate=arena.gates[lane];
      const delay=world.refill.arrivals[lane]-world.waveTime;
      const text=delay>0?'Резерв через '+seconds(delay):'Ждут у ворот';
      label({...gate,y:lane==='north'?gate.y:gate.y+3.8},text,3.1);
    });
  }
  for(const fx of world.effects)if(fx.kind==='sapper-cancelled')label(fx,'Вызов сорван',2,'#83ffca');
}
function drawBattleSignals(ctx,view){
  const world=view.run.world;
  if(view.run.phase==='battle')drawSapperSignals(ctx,view);
  for(const warning of breachWarnings(view)){
    const target={x:warning.targetX,y:warning.targetY},radius=warning.targetRadius+.27;
    ctx.save();ctx.strokeStyle='#ffae73';ctx.lineWidth=.07;ctx.setLineDash([.1,.1]);ctx.beginPath();ctx.arc(target.x,target.y,radius,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
    drawArrow(ctx,warning,target,'#ffb86e',.08);ctx.strokeStyle='#ffe29a';ctx.lineWidth=.13;ctx.beginPath();ctx.arc(target.x,target.y,radius+.12,-Math.PI/2,-Math.PI/2+Math.PI*2*warning.progress);ctx.stroke();
    ctx.globalAlpha=.5+.4*Math.sin(warning.seconds*16);ctx.fillStyle='#ff5825';
    ctx.beginPath();ctx.arc(target.x,target.y,radius,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  for(const enemy of world.enemies){
    if(enemy.sprint?.left>0){
      const x=Math.max(2,Math.min(view.arena.width-2,enemy.x));
      badge(ctx,x,enemy.y<2?enemy.y+1.4:enemy.y-1.45,'РАЗГОН  '+seconds(enemy.sprint.left+(enemy.stun||0)),'#803a12','#fff5b9',.4);
    }
    if(enemy.type==='boss' && !(enemy.stun>1e-8) && enemy.gunLock?.behind==='base' && !shieldReady(world.base) && world.base.hp<=ENEMIES.boss.damage){
      const lock=enemy.gunLock;
      const x=Math.max(3.8,Math.min(view.arena.width-3.8,lock.end.x));
      const text=lock.intercept?'Уйдёте — штаб падёт':'Штаб под ударом';
      badge(ctx,x,world.base.y+1.65,text+'  −'+ENEMIES.boss.damage+' HP','#781b19','#fff0bb',.4);
    }
    if(enemy.type==='boss'&&enemy.plateHitAt){
      const recentBreak=openArmor(enemy,world.time);
      if(recentBreak){
        const x=Math.max(3.4,Math.min(view.arena.width-3.4,enemy.x));
        badge(ctx,x,enemy.y<2.2?enemy.y+1.6:enemy.y-1.6,recentBreak,'#21283a','#ffde79',.44);
      }
    }
    if(enemy.type==='boss'&&enemy.bossPhase==='pause'){
      const {x,y,r}=enemy;
      ctx.save();
      ctx.lineWidth=.09;
      ctx.strokeStyle='#0c332e';
      ctx.beginPath();ctx.arc(x,y,r+.16,0,Math.PI*2);ctx.stroke();
      ctx.strokeStyle='#71ffca';ctx.lineWidth=.055;
      ctx.stroke();
      ctx.fillStyle='#0c332e';ctx.fillRect(x+r-.13,y-.31,.96,.62);
      ctx.fillStyle='#a5ffdc';ctx.font='bold .43px sans-serif';ctx.textAlign='center';
      ctx.fillText('×2',x+r+.35,y+.14);ctx.restore();
    }
    if(enemy.stuckTime>3){ctx.strokeStyle='#ffdd75';ctx.lineWidth=.06;ctx.setLineDash([.1,.1]);ctx.strokeRect(enemy.x-enemy.r-.2,enemy.y-enemy.r-.2,enemy.r*2+.4,enemy.r*2+.4);ctx.setLineDash([]);}
  }

}
module.exports={drawChargeLanes,breachWarnings,signalText,drawPaths,drawArrow,drawBattleSignals,shieldReady};
