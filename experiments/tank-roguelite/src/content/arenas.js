'use strict';
// World units; origin is top left, y increases downwards. Base/gates are centred.
const nicheWalls=[{x:11.5,y:13.6,w:.55,h:4.2},{x:16.5,y:13.6,w:.55,h:4.2},{x:11.5,y:17.3,w:5.55,h:.55}];
const common={width:28,height:20,base:{x:14,y:10,w:2,h:2},niche:{x:12.1,y:13.65,w:4.35,h:3.6},playerStart:{x:14,y:15.5},
 gates:{west:{x:1.5,y:9.5,w:2,h:3},east:{x:26.5,y:9.5,w:2,h:3},north:{x:14,y:1.5,w:3,h:2}},
 roads:[{x:0,y:8,w:28,h:3},{x:12.5,y:0,w:3,h:14}],rough:[{x:6.5,y:3,w:4,h:3},{x:18,y:13,w:6,h:4}]};
const ARENAS={
 fork:{...common,id:'fork',name:'Западная развилка',description:'Длинная западная улица расходится у стенки. Восток требует мобильного перехвата.',
  walls:[...nicheWalls,{x:4,y:7.8,w:.7,h:4},{x:8.5,y:3.5,w:2,h:3},{x:18,y:4,w:3,h:2},{x:20,y:12.5,w:2,h:3}],
  landmarks:[{x:6,y:9.5,label:'Развилка'},{x:23,y:9.5,label:'Восточная улица'},{x:14,y:15.5,label:'Ремонтная ниша'}],intercepts:[{x:6,y:7},{x:6,y:12.5},{x:22,y:9.5}],trainingTarget:{x:17.8,y:12.3}},
 courtyard:{...common,id:'courtyard',name:'Два двора',description:'Два коротких подхода огибают квартал. Пушка за углом не простреливает второй двор.',
  walls:[...nicheWalls,{x:6,y:8,w:3,h:3.1},{x:18,y:7.5,w:3.5,h:3.5},{x:8,y:3,w:3,h:2.5},{x:17,y:14,w:4,h:2}],
  roads:[{x:0,y:5.5,w:28,h:2.5},{x:0,y:11.2,w:28,h:2.4},{x:11.5,y:0,w:5,h:13}],
  landmarks:[{x:10,y:7,label:'Западный двор'},{x:23,y:12,label:'За углом'},{x:14,y:15.5,label:'Ремонтная ниша'}],intercepts:[{x:10,y:6.5},{x:22,y:12}],trainingTarget:{x:17.8,y:12.3}}
};
module.exports={ARENAS};
