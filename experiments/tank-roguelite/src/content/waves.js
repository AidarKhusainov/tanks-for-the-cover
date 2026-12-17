'use strict';
// Times are the earliest starts of physical entry. A column's guard count
// includes only its immediate screen, never a previous patrol on that road.
const boss={id:'boss',lane:'east',start:5.5,types:['boss'],guards:2};
const escort={id:'escort',lane:'north',otherLane:'west',start:boss.start+5,interval:5,
  firstDelay:5,types:['light','light','medium'],whileBossAlive:true,limit:2};
const WAVES=[
 [{id:'first',flankers:[0,2],lane:'north',start:.5,offsets:[0,1,4,5],types:['light','medium','light','light']}],
 [{id:'escort',lane:'east',start:.5,interval:.8,types:['light','medium']},
  {id:'trophy',lane:'east',start:1.9,types:['heavy:flame'],guards:2},
  {id:'diversion',flankers:[],lane:'west',start:3.8,types:['light']}],
 [{id:'main',lane:'west',start:.5,interval:1.1,types:['light','medium']},
  {id:'small',lane:'north',start:3.7,interval:1.1,types:['medium','light']},
  {id:'reserve',lane:'west',start:6,types:['medium']}],
 [{id:'common',lane:'north',start:4.5,interval:.6,types:['medium','heavy'],guards:1}],
 [{id:'patrol',lane:'east',start:.5,interval:1,types:['light','medium']},
  {id:'reserve',lane:'east',start:4.5,interval:1.1,types:['medium','light'],
   trigger:{kind:'clear',rest:2.5,deadline:8}}],
 [{id:'scout',lane:'east',start:.5,types:['medium']},
  {id:'diversion',flankers:[],lane:'west',start:1.4,types:['light']},
  {id:'pressure',lane:'north',start:6.6,interval:1,types:['light','medium']}],
 [{id:'pressure',lane:'west',start:.5,offsets:[0,.6,3.6],types:['medium','heavy','light'],guards:1},
  {id:'flank',lane:'east',start:2.1,interval:1,types:['light','medium']},
  {id:'rear',lane:'north',start:5.2,interval:1,types:['light','medium']},
  {id:'reserve',lane:'west',start:5.1,types:['medium']}],
 [{id:'vanguard',lane:'east',start:.5,interval:1.1,types:['light','medium']},
  {id:'flank',lane:'west',start:1.5,interval:1.2,types:['light','medium']},
  {id:'guard',lane:'east',start:3.6,interval:.9,types:['light','medium']},boss,escort]
];
const minePassage={kind:'passage',deadline:8.8};
const SCOUTING={
 4:[{id:'scrap',flankers:[0,2],title:'Колонна снабжения',lane:'east',types:['light','light','light','light','light'],
     risk:'Две пары и пятый лёгкий в 6 с',reward:'5 лома за лёгкие танки',start:.5,offsets:[0,1,2.7,3.7,5.5]},
    {id:'tesla',title:'Носитель Теслы',lane:'east',types:['light','heavy:tesla'],guards:1,
     risk:'За лёгким идёт тяж с цепным разрядом',reward:'Один ствол Теслы и шанс на шасси',start:.5,interval:.8}],
 6:[{id:'raid',flankers:[0],title:'Короткий налёт',lane:'east',types:['light','light','light','light'],
     risk:'Две пары с паузой 1,4 с',reward:'4 лома за лёгкие танки',start:5.8,offsets:[0,1,2.4,3.4],trigger:minePassage},
    {id:'carrier',title:'Второй огнемёт',lane:'east',types:['medium','heavy:flame'],guards:1,
     risk:'За средним идёт огнемётный тяж',reward:'Ещё один огнемёт и шанс на вторую точку',start:5.8,interval:.6,trigger:minePassage}]
};
module.exports={WAVES,SCOUTING};
