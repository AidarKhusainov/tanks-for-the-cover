const ECONOMY=Object.freeze({lightKill:1,wave:2,connection:4,barricade:1,mine:2,repairHpPerScrap:5,scrapWeapon:2,scrapWreck:Object.freeze({medium:2,heavy:3})});
const DEFENSES=Object.freeze({
  point:Object.freeze({hp:100}),
  barricade:Object.freeze({hp:190,extraPause:1.2,width:2.7,depth:1.8,speed:.4}),
  mine:Object.freeze({damage:70,charges:3,r:.85,extraPause:1.2})
});
const ARMOR=Object.freeze({
  base:Object.freeze({cost:10,hp:45}),
  field:Object.freeze({cost:6,hp:90})
});
module.exports={ECONOMY,DEFENSES,ARMOR};
