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
 fork:{...common,id:'fork',name:'Западная развилка',summary:'Длинная улица с развилкой',terrainSeed:728,description:'Длинная западная улица расходится у стенки. Восток требует мобильного перехвата.',
  walls:[...nicheWalls,{x:5,y:8.8,w:.7,h:4},{x:9.5,y:3.5,w:2,h:3},{x:19.5,y:4,w:3,h:2},{x:22,y:14.5,w:2,h:3}],
  roads:[{x:0,y:9,w:width,h:3},{x:13.5,y:0,w:3,h:15}],
  landmarks:[{x:7,y:10.5,label:'Развилка'},{x:25,y:10.5,label:'Восточная улица'},bay],
  intercepts:[{x:7,y:8},{x:7,y:13.5},{x:24,y:10.5}]},
 courtyard:{...common,id:'courtyard',name:'Два двора',summary:'Два коротких обхода',terrainSeed:330,description:'Два коротких подхода огибают квартал. Пушка за углом не простреливает второй двор.',
  walls:[...nicheWalls,{x:6.5,y:9,w:3,h:3.1},{x:19.5,y:8.5,w:3.5,h:3.5},{x:9,y:3,w:3,h:2.5},{x:20.25,y:15.5,w:4,h:2}],
  roads:[{x:0,y:6.5,w:width,h:2.5},{x:0,y:12.2,w:width,h:2.4},{x:12.5,y:0,w:5,h:14},
   {x:0,y:8.5,w:3,h:4.2},{x:width-3,y:8.5,w:3,h:4.2}],
  landmarks:[{x:11,y:8,label:'Западный двор'},{x:24,y:13,label:'За углом'},bay],
  intercepts:[{x:11,y:7.5},{x:24,y:13}]}
};
// Enlarge the first layout in world units; vehicles, weapons and HQ keep their size.
const first=ARENAS.fork,scale=2;
const point=p=>({...p,x:p.x*scale,y:p.y*scale});
const rect=r=>({...point(r),w:r.w*scale,h:r.h*scale});
const largeStart=point(first.playerStart);
ARENAS['fork-large']={...first,id:'fork-large',name:'Большая развилка',summary:'Та же развилка · 60 × 44',
 description:'Западная развилка с шириной и высотой в два раза больше. Больше пространства для манёвра.',
 width:first.width*scale,height:first.height*scale,base:point(first.base),playerStart:largeStart,
 // Keep the first shot within reach of every starting weapon, including flame.
 target:{...point(first.target),y:largeStart.y-(first.playerStart.y-first.target.y)},
 niche:rect(first.niche),gates:Object.fromEntries(Object.entries(first.gates).map(([lane,g])=>[lane,rect(g)])),
 walls:first.walls.map(rect),roads:first.roads.map(rect),rough:first.rough.map(rect),
 landmarks:first.landmarks.map(point),intercepts:first.intercepts.map(point)
};
// The river reaches both board edges. Only the wooden deck connects the banks.
ARENAS['mill-crossing']={
 id:'mill-crossing',name:'Мельничная переправа',summary:'Два берега · 64 × 44',terrainSeed:146,
 description:'На севере единственный мост, на западе мельница, на востоке склады. К восточному перехвату ведёт сухой объезд поймы.',
 width:64,height:44,
 base:{x:32,y:32,w:2,h:2},playerStart:{x:32,y:39},target:{x:32,y:35.8},
 niche:{x:29.6,y:36.5,w:4.8,h:4.5},
 gates:{west:{x:1.5,y:25,w:2,h:4},east:{x:62.5,y:31.5,w:2,h:4},north:{x:28,y:1.5,w:4,h:2}},
 water:[{x:0,y:10,w:26,h:5},{x:30,y:10,w:34,h:5}],
 bridge:{x:26,y:10,w:4,h:5},
 rough:[{x:24.5,y:16.75,w:21.5,h:10.5},{x:29,y:15,w:17,h:1.75}],
 walls:[
  {x:16,y:4,w:6,h:4.5},{x:34,y:4,w:5,h:4},
  {x:18,y:17,w:3,h:5},{x:29.8,y:15.2,w:2.7,h:1.45},
  {x:12,y:22.3,w:4,h:4},{x:18,y:29.75,w:3,h:5},{x:45.5,y:30,w:4.5,h:4.4,style:'warehouse'},
  {x:29,y:36.5,w:.6,h:5},{x:34.4,y:36.5,w:.6,h:5},{x:29,y:41,w:6,h:.5}
 ],
 roadCenterlines:[
  [[28,0],[28,16],[23.25,16],[23.25,28.5]],
  [[0,25],[7,25],[10.5,28.5],[54,28.5],[57,31.5],[64,31.5]],
  [[32,28.5],[32,30.7]]
 ],
 mill:{x:19.55,y:19.58},
 piers:[{x:11.25,y:9.35,w:1.1,h:1.4},{x:50,y:14.15,w:1.1,h:1.4}],
 landmarks:[
  {x:23,y:11.8,label:'Мост'},{x:14,y:18.55,label:'Мельница'},
  {x:38,y:21,label:'Пойма'},{x:52,y:33.5,label:'Склады'},
  {x:32,y:39,label:'Ремонтная ниша'}
 ],
 intercepts:[{x:28,y:16},{x:10,y:28},{x:40,y:28}],
 testRoutes:[[[28,16],[24,16],[24,28],[40,28]],[[28,16],[40,28]],[[10,28],[54,28]]]
};
// Three causeways, plus longer ways around the ends of the reflecting pools.
// The centre is wide enough to skirt a hull but not both rows of wire.
ARENAS['mirage-gardens']={
 id:'mirage-gardens',name:'Сады Миража',summary:'Три прохода между прудами · 64 × 44',terrainSeed:241,
 description:'Узкие аллеи собирают колонны между прудами. Ведите огонь через воду и меняйте путь лёгких танков баррикадами.',
 width:64,height:44,
 base:{x:32,y:32,w:2,h:2},playerStart:{x:32,y:39},target:{x:32,y:35.8},
 niche:{x:29.6,y:36.5,w:4.8,h:4.5},
 gates:{west:{x:1.5,y:5,w:2,h:4},east:{x:62.5,y:8,w:2,h:4},north:{x:32,y:1.5,w:4,h:2}},
 water:[
  {x:7,y:16,w:14,h:3},{x:24,y:16,w:6.5,h:3},{x:33.5,y:16,w:8,h:3},{x:44.5,y:16,w:12,h:3}
 ],
 rough:[{x:7,y:23,w:6,h:6},{x:51,y:23,w:6,h:6}],
 walls:[
  {x:12,y:3,w:6,h:4,style:'glasshouse'},{x:46,y:3,w:6,h:4,style:'glasshouse'},
  {x:14,y:24,w:6,h:5,style:'glasshouse'},{x:44,y:24,w:6,h:5,style:'glasshouse'},
  {x:23,y:34,w:4,h:3,style:'glasshouse'},{x:37,y:34,w:4,h:3,style:'glasshouse'},
  {x:29,y:36.5,w:.6,h:5},{x:34.4,y:36.5,w:.6,h:5},{x:29,y:41,w:6,h:.5}
 ],
 roadCenterlines:[
  [[0,5],[2,5],[22.5,15.5],[22.5,20],[30,30],[34,30],[43,20],[43,15.5],[62,8],[64,8]],
  [[32,0],[32,32]],[[20.5,14.5],[45.5,14.5]],[[22.5,21],[43,21]],
  [[5,6.5],[5,21],[22.5,21]],[[59,9.25],[59,21],[43,21]],
  [[5,21],[5,30],[7,32],[57,32],[59,30],[59,21]]
 ],
 landmarks:[{x:22.5,y:17.5,label:'Западная аллея'},{x:32,y:17.5,label:'Центральная аллея'},
  {x:43,y:17.5,label:'Восточная аллея'}],
 intercepts:[{x:22.5,y:21},{x:32,y:21},{x:43,y:21}]
};
module.exports={ARENAS};
