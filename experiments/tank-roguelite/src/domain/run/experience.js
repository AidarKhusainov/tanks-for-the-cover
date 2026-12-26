'use strict';
const {weaponStats}=require('../battle/weapons.js');
const {mix32}=require('./waves.js');
const {FINAL_WAVE}=require('../../content/waves.js');
const {BLUEPRINTS}=require('../../content/economy.js');
const {descriptions,vehicle,weapons}=require('../../content/upgrades.js');

function offers(run){
 let state=run.seed^Math.imul(run.level,0x9e3779b9);
 const roll=()=>mix32(state=(state+0x6D2B79F5)>>>0);
 const player=run.world.player;
 const available=id=>!run.upgrades.includes(id);
 const slots=[player.weaponId,player.secondaryWeaponId].filter(Boolean);
 const guided=slots.some(id=>run.weapons[id].upgrades.includes('guidance'));
 const groups=[
  Object.keys(vehicle).filter(available).map(id=>({kind:'vehicle',id})),
  slots.flatMap(weaponId=>{
   const gun=run.weapons[weaponId];
   return weapons[gun.type].filter(id=>!gun.upgrades.includes(id)&&!(guided&&id==='guidance'))
     .map(id=>({kind:'weapon',id,weaponId}));
  }),
  Object.keys(BLUEPRINTS).filter(id=>available(id)&&(id!=='base-repair'||run.wave<FINAL_WAVE-1)).map(id=>({kind:'blueprint',id}))
 ];
 // Offer unseen parts first, then the longest absent. Two identical guns
 // can have different upgrade histories, even after moving to another mount.
 const seen=run.lastOffered??={};
 const key=c=>c.weaponId?c.weaponId+'/'+c.id:c.id;
 function pick(pool){
  const age=c=>seen[key(c)]||0;
  const oldest=Math.min(...pool.map(age));
  const options=pool.filter(c=>age(c)===oldest);
  const card=options[Math.floor(roll()*options.length)];
  pool.splice(pool.indexOf(card),1);
  seen[key(card)]=run.level;
  return card;
 }
 const cards=groups.filter(g=>g.length).map(pick);
 // Fill exhausted categories with remaining choices, always keeping a free plan.
 const rest=groups.flat();
 while(cards.length<3&&rest.length)cards.push(pick(rest));
 return cards.map(card=>{
  const {title,description,cost}=descriptions[card.id];
  const pump=card.id==='range'&&run.weapons[card.weaponId].type==='flame';
  return {...card,level:run.level,title:pump?'Улучшенный насос':title,description,
   cost:card.kind==='blueprint'?0:cost,installation:card.kind==='blueprint'?cost:0};
 });
}

function awardExperience(run,event){
 if(run.mode!=='run'||run.phase!=='battle'||run.wave===FINAL_WAVE||event.enemyType==='sapper')return;
 run.xp+=run.world.duration?1:event.miniBoss?40:5;
 if(run.xp<run.nextLevel||run.levelOffers)return;
 run.level++;
 run.nextLevel+=110;
 run.levelOffers=offers(run);
 run.paused=true;
}

function selectUpgrade(run,{level,id,weaponId}){
 const card=run.levelOffers?.find(c=>c.id===id&&c.level===level&&c.weaponId===weaponId);
 if(!card)return {ok:false,reason:'Улучшение недоступно'};
 if(run.scrap<card.cost)return {ok:false,reason:'Недостаточно лома'};
 const player=run.world.player;
 if(card.kind==='weapon'){
  const gun=run.weapons[weaponId];
  gun.upgrades.push(id);
  // Zero denotes a reload in progress. coolWeapon fills the new capacity.
  if(gun.charges>0&&id==='battery')gun.charges+=2;
  if(gun.charges>0&&id==='overcharge'){
   const spec=weaponStats(run,player,player.secondaryWeaponId===weaponId);
   gun.charges=Math.min(gun.charges,spec.capacity);
  }
 }else{
  run.upgrades.push(id);
  if(id==='plating'){player.maxHp+=12;if(player.alive)player.hp+=12;}
 }
 run.scrap-=card.cost;
 run.levelOffers=null;
 run.paused=false;
 return {ok:true,card};
}
module.exports={awardExperience,selectUpgrade};
