'use strict';
// Each entry is one authored group. Times are seconds since the wave began.
const boss={id:'boss',lane:'north',start:2,interval:0,types:['boss']};
const escortInterval=5;
const escort={id:'escort',lane:'east',start:boss.start+escortInterval,interval:escortInterval,
  types:['medium','light','light'],whileBossAlive:true};
const WAVES=[
 [{id:'first',lane:'west',start:1,interval:1.35,types:['light','light','medium','light']}],
 // Leave the player a full duel with the carrier, then send its escort together.
 [{id:'trophy',lane:'west',start:1,interval:0,types:['heavy:flame']},
  {id:'escort',lane:'west',start:6,interval:1.5,types:['light','medium']}],
 [{id:'main',lane:'east',start:1,interval:1.7,types:['light','medium','light','medium']},
  {id:'small',lane:'west',start:3.8,interval:2.1,types:['medium','light']}],
 [{id:'common',lane:'north',start:3,interval:4.5,types:['heavy','medium']}],
 // On the longer approaches, bring the patrol and late flanks in sooner.
 [{id:'breather',lane:'east',start:.5,interval:1.8,types:['medium','light','medium']},
  {id:'side',lane:'west',start:3.5,interval:0,types:['light']}],
 [{id:'common',lane:'east',start:2,interval:2,types:['medium','light']},
  {id:'pressure',lane:'north',start:3.5,interval:2.5,types:['medium','light']}],
 [{id:'pressure',lane:'north',start:.5,interval:2.2,types:['heavy','medium','light','medium']},
  {id:'flank',lane:'east',start:2,interval:2.3,types:['medium','light']},
  {id:'rear',lane:'west',start:4,interval:2.2,types:['light','medium']}],
 [boss,escort]
];
// The alternate waves redistribute pressure without extra enemies or payouts.
const ALTERNATE_WAVES={
 5:[{id:'side',lane:'west',start:.5,interval:1.8,types:['light','medium']},
    {id:'breather',lane:'east',start:2.5,interval:2.5,types:['medium','light']}],
 7:[{id:'pressure',lane:'north',start:.5,interval:2,types:['heavy','light','medium','medium']},
    {id:'rear',lane:'west',start:2,interval:2.4,types:['medium','light']},
    {id:'flank',lane:'east',start:4,interval:2,types:['light','medium']}],
 8:[boss,{...escort,lane:'west',types:['light','light','medium']}]
};
const SCOUTING={
 4:[{id:'scrap',title:'Колонна снабжения',lane:'west',types:['light','light','light','light','light'],risk:'Больше быстрых целей',reward:'5 лома за лёгкие танки',start:1,interval:1.6},
    {id:'tesla',title:'Носитель Теслы',lane:'west',types:['heavy:tesla','light'],risk:'Цепной разряд и тяжёлый корпус',reward:'Один ствол Теслы и шанс на шасси',start:1,interval:3.5}],
 6:[{id:'raid',title:'Короткий налёт',lane:'west',types:['light','light','light','light'],risk:'Быстрая смена фланга',reward:'4 лома за лёгкие танки',start:1,interval:1.5},
    {id:'carrier',title:'Второй огнемёт',lane:'west',types:['heavy:flame','medium'],risk:'Своя точка может добить носителя до выбранного места',reward:'Ещё один огнемёт и шанс на вторую точку',start:1,interval:3.6}]
};
const ALTERNATE_SCOUTING={
 4:[{...SCOUTING[4][0],lane:'east',interval:1.3,risk:'Пять лёгких идут плотной колонной'},
    {...SCOUTING[4][1],types:['heavy:tesla','medium'],interval:4,risk:'За носителем идёт средний танк к штабу'}],
 6:[{...SCOUTING[6][0],interval:1.8,risk:'Четыре лёгких танка преследуют вас'},
    {...SCOUTING[6][1],types:['heavy:flame','light'],interval:2.5,risk:'Лёгкий танк преследует вас, пока тяж идёт к штабу'}]
};
module.exports={WAVES,ALTERNATE_WAVES,SCOUTING,ALTERNATE_SCOUTING};
