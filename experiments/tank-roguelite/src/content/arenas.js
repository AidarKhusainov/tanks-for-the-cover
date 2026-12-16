'use strict';
// World units; origin is top left, y increases downwards. Base/gates are centred.
const width=30,height=22;
const base={x:width/2,y:height/2,w:2,h:2};
const playerStart={x:base.x,y:base.y+5.5};
const nicheWalls=[{x:12.5,y:14.6,w:.55,h:4.2},{x:17.5,y:14.6,w:.55,h:4.2},{x:12.5,y:18.3,w:5.55,h:.55}];
const common={
 width,height,base,playerStart,target:{x:base.x,y:base.y+2.3},niche:{x:13.1,y:14.65,w:4.35,h:3.6},
 gates:{west:{x:1.5,y:10.5,w:2,h:3},east:{x:width-1.5,y:10.5,w:2,h:3},north:{x:base.x,y:1.5,w:3,h:2}},
 rough:[{x:7.5,y:3,w:4,h:3},{x:20,y:14.5,w:6,h:4}]
};
const bay={...playerStart,label:'Ремонтная ниша'};
const ARENAS={
 fork:{...common,id:'fork',name:'Западная развилка',description:'Длинная западная улица расходится у стенки. Восток требует мобильного перехвата.',
  walls:[...nicheWalls,{x:5,y:8.8,w:.7,h:4},{x:9.5,y:3.5,w:2,h:3},{x:19.5,y:4,w:3,h:2},{x:22,y:14.5,w:2,h:3}],
  roads:[{x:0,y:9,w:width,h:3},{x:13.5,y:0,w:3,h:15}],
  landmarks:[{x:7,y:10.5,label:'Развилка'},{x:25,y:10.5,label:'Восточная улица'},bay],
  intercepts:[{x:7,y:8},{x:7,y:13.5},{x:24,y:10.5}]},
 courtyard:{...common,id:'courtyard',name:'Два двора',description:'Два коротких подхода огибают квартал. Пушка за углом не простреливает второй двор.',
  walls:[...nicheWalls,{x:6.5,y:9,w:3,h:3.1},{x:19.5,y:8.5,w:3.5,h:3.5},{x:9,y:3,w:3,h:2.5},{x:20.25,y:15.5,w:4,h:2}],
  roads:[{x:0,y:6.5,w:width,h:2.5},{x:0,y:12.2,w:width,h:2.4},{x:12.5,y:0,w:5,h:14},
   {x:0,y:8.5,w:3,h:4.2},{x:width-3,y:8.5,w:3,h:4.2}],
  landmarks:[{x:11,y:8,label:'Западный двор'},{x:24,y:13,label:'За углом'},bay],
  intercepts:[{x:11,y:7.5},{x:24,y:13}]}
};
module.exports={ARENAS};
