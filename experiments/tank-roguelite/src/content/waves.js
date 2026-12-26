'use strict';

// Starts and intervals are in tenths of a second. A/B/C are indices in
// the seeded order of gates. Only the five X slots draw from the light /
// medium deck. K is a guaranteed carrier, M is a cannon mini-boss.
const TYPES={L:'light',S:'medium',T:'heavy',F:'heavy:flame',E:'heavy:tesla',M:'heavy',B:'boss'};
const ordinary=(gap,...packs)=>({gap,packs});
const survival=(duration,gap,cycle)=>({duration,gap,cycle});
const WAVES=[
 null,
 ordinary(10,[0,5,'LS'],[0,45,'LL']),
 ordinary(11,[0,5,'LSFL']),
 ordinary(13,[0,5,'LSX'],[1,45,'LS']),
 ordinary(12,[0,5,'LSE'],[1,40,'LSL']),
 {...ordinary(13,[0,5,'LSM'],[1,55,'LLL']),miniHp:300,chance:.7,timer:survival(90,16,0)},
 ordinary(12,[0,5,'LST'],[1,35,'LS'],[0,75,'LX']),
 ordinary(11,[0,5,'LST'],[1,30,'LSX'],[2,55,'LS']),
 survival(90,14,10),
 ordinary(12,[0,5,'LSK'],[1,45,'LSL'],[0,90,'LX']),
 {...ordinary(12,[0,5,'LSM'],[1,45,'LSL'],[2,85,'LS']),miniHp:450,chance:.8,timer:survival(105,12,9)},
 ordinary(11,[0,5,'LST'],[1,35,'LST'],[2,65,'LS'],[0,95,'LX']),
 survival(120,11,7),
 {...ordinary(11,[0,5,'LSM'],[1,45,'LST'],[2,85,'LSL']),miniHp:600},
 ordinary(11,[0,5,'LLT'],[1,55,'LLT'],[2,105,'LLT'],[0,160,'S'],[1,180,'S'],[2,200,'S']),
 ordinary(0,[0,5,'LSLS',[0,11,31,40]],[1,15,'LS',[0,12]],[0,55,'B'])
];
const FINAL_WAVE=WAVES.length-1;
const UPGRADES=[4,8,12];
module.exports={TYPES,WAVES,FINAL_WAVE,UPGRADES};
