'use strict';
// Art is painted at 16 pixels per world unit and cached independently of combat.
const TILE=16;
const crossingColors={water:'#367f91',deck:'#c39058',mud:'#96905e',road:'#e8c488'};
const gardenColors={...crossingColors,water:'#258f9c',road:'#efd3a0',mud:'#ac996e',glass:'#40888a'};
const terrainColors=arena=>arena.id==='mirage-gardens'?gardenColors:crossingColors;
const crossingRoadWidth=2.55;
function cachedLayer(paint){
  const cache=new WeakMap();
  return (ctx,arena)=>{
    const doc=ctx.canvas?.ownerDocument;
    if(!doc){paint(ctx,arena);return;}
    if(!cache.has(arena)){
      const layer=doc.createElement('canvas');
      layer.width=TILE*arena.width;layer.height=TILE*arena.height;
      const brush=layer.getContext('2d');
      brush.scale(TILE,TILE);paint(brush,arena);cache.set(arena,layer);
    }
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(cache.get(arena),0,0,arena.width,arena.height);
  };
}
function crossingRoads(c,lines,colors){
  c.save();c.scale(TILE,TILE);c.lineCap='round';c.lineJoin='round';
  c.beginPath();
  for(const [[x,y],...rest] of lines){
    c.moveTo(x,y);
    for(const [nextX,nextY] of rest)c.lineTo(nextX,nextY);
  }
  for(const [width,color] of [[2.9,'#729648'],[2.72,'#b49c62'],[crossingRoadWidth,colors.road]]){
    c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  c.lineWidth=.07;c.strokeStyle='#b48752';
  c.setLineDash([.36,.59]);c.stroke();
  c.restore();
}
// Low flower beds under the paths. Only the glasshouses stop a shot.
function parterres(box,oval,random,pick){
  function bed(cx,cy,rx,ry,petals){
    const x=cx*TILE,y=cy*TILE,w=Math.round(rx*TILE),h=Math.round(ry*TILE);
    for(const [inset,color] of [[0,'#527e48'],[2,'#b1c769'],[4,'#498156'],[8,'#629956']]){
      oval(x,y,w-inset,h-inset,color);
    }
    for(let i=0;i<(w+h)*2;i++){
      const a=random()*Math.PI*2,depth=5+random()*8;
      const u=x+Math.cos(a)*(w-depth),v=y+Math.sin(a)*(h-depth);
      box(u,v,4,3,pick(['#417e4b','#89b352','#397952']));
      if(i%2)continue;
      box(u,v,4,3,'#74434f');box(u,v-1,4,3,pick(petals));box(u+1,v-1,2,1,'#ffedac');
    }
  }
  const rose=['#db4e69','#ff9885','#ffbaba'],gold=['#e48745','#ffc555','#ffe697'];
  const iris=['#8a6bc6','#bb95ed','#f4cff4'];
  for(const side of [1,-1]){
    const x=v=>32+side*(v-32);
    for(const [cx,cy,w,h] of [[10.5,13.75,2.5,1.1],[25.5,6,3.25,1.75],[20,39,2.5,2]]){
      bed(x(cx),cy,w,h,iris);
    }
    // A pair of rose gardens flank the repair court.
    for(const d of [-1,1]){
      bed(x(10+3.5*d),38,2.75,1.5,rose);
      bed(x(10),38+1.75*d,2,1.5,rose);
    }
    bed(x(10),38,1.5,1.25,gold);
    bed(x(17),26.5,4.5,3.75,gold);
    bed(x(15),5,4.5,3,gold);
    bed(x(2.25),25,1.25,4.5,rose);
    bed(x(25),35.5,3.25,2.5,rose);
  }
}
function reflectingPools(arena,box,oval,random,pick){
  for(const pool of arena.water){
    const x=pool.x*TILE,y=pool.y*TILE,w=pool.w*TILE,h=pool.h*TILE;
    for(const [inset,color] of [[-2,'#846543'],[0,'#ffe4a4'],[2,'#b28758'],[4,'#23616a'],[6,'#4cbeaf'],[9,gardenColors.water]]){
      box(x+inset,y+inset,w-2*inset,h-2*inset,color);
    }
    for(let i=8;i<w;i+=8)for(const dy of [0,h-3])box(x+i,y+dy,1,3,'#b79863');
    for(let i=0;i<w/3;i++){
      box(x+8+random()*(w-26),y+9+random()*(h-18),3+random()*7,1,pick(['#40b4b2','#31859a','#62c9be']));
    }
    for(const side of [1,-1]){
      for(let i=0;i<8;i++){
        const a=x+w/2+side*(w/2-12-random()*21),b=y+h/2+side*(h/2-11-random()*9);
        oval(a,b+1,5,3,'#206c66');oval(a,b,4,3,pick(['#84ba55','#56a96a','#a7ca6d']));
        if(i%3===0){box(a-2,b-3,5,3,'#fa8993');box(a-1,b-4,3,3,'#ffeabb');}
      }
    }
  }
  // Matching inlaid compass roses mark the three firing lanes.
  for(const p of arena.landmarks){
    const x=p.x*TILE,y=p.y*TILE;
    for(const [r,color] of [[16,'#c29159'],[14,'#ffebba'],[12,'#deb47a']])oval(x,y,r,r,color);
    for(let j=-10;j<=10;j++){
      const a=10-Math.abs(j),v=Math.max(a,Math.abs(j)<7?6:0);
      box(x-v,y+j,2*v+1,1,'#fff0c5');
      box(x-a/2,y+j,a+1,1,'#c98453');
    }
  }
}
function riverGround(arena,box,random,pick){
  const {bridge}=arena;
  for(const bank of arena.water){
    const x=Math.round(bank.x*TILE),y=Math.round(bank.y*TILE),w=Math.round(bank.w*TILE),h=Math.round(bank.h*TILE);
    box(x,y,w,h,crossingColors.water);
    for(const [dy,size,color] of [[0,3,'#3b6261'],[3,4,'#55a39f'],[h-7,4,'#52a1a4'],[h-3,3,'#436f65']]){
      box(x,y+dy,w,size,color);
    }
    for(let i=0;i<w/4;i++){
      box(x+random()*(w-18),y+7+random()*(h-16),5+random()*12,1,pick(['#4192a1','#4e97a3','#327487','#43889d']));
    }
    for(let i=0;i<w/12;i++){
      const a=x+random()*(w-10)+4;
      const edge=i%2===0?y:y+h;
      if(bridge && a>=bridge.x*TILE-11 && a<=(bridge.x+bridge.w)*TILE+11)continue;
      box(a-2,edge,8,2,'#28544b80');
      for(let j=0;j<4;j++){
        const stem=edge-2-random()*8;
        box(a+j*2,stem,1,edge+2-stem,pick(['#637b40','#386746','#4d7b4a']));
        box(a+j*2,stem,1,2,pick(['#a6b568','#84634a']));
      }
    }
  }
  function deck(rect,rails){
    const x=Math.round(rect.x*TILE),y=Math.round(rect.y*TILE),w=Math.round(rect.w*TILE),h=Math.round(rect.h*TILE);
    box(x,y,w,h,'#694f42');
    for(let row=0;row<h;row+=6){
      const size=Math.min(6,h-row),shade=pick([crossingColors.deck,'#bb8654','#cd9b61','#d6a56a']);
      box(x+2,y+row,w-4,size-1,shade);
      box(x+3,y+row,w-6,1,'#dfb278');
      box(x+6+random()*(w-14),y+row+2,4,1,'#a06f50');
    }
    for(const side of [x,x+w-2]){
      box(side,y,2,h,rails?'#5a433e':'#8b673f');
      for(let j=2;j<h-2;j+=rails?18:Math.max(8,h-6)){
        box(side-1,y+j,4,4,'#513e37');box(side-1,y+j,4,2,'#dec28b');
      }
    }
  }
  for(const pier of arena.piers??[])deck(pier,false);
  if(bridge)deck(bridge,true);
}
const terrain=cachedLayer((c,arena)=>{
  let seed=arena.terrainSeed??330;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const pick=a=>a[Math.floor(random()*a.length)];
  const W=arena.width*TILE,H=arena.height*TILE;
  c.save();c.scale(1/TILE,1/TILE);
  function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
  function oval(x,y,w,h,color,step=1){
    for(let i=-h;i<h;i+=step){
      const size=Math.round(Math.sqrt(1-((i+.5)/h)**2)*w);
      box(x-size,y+i,size*2,step,color);
    }
  }
  const contains=(r,x,y,pad=0)=>x>=r.x*TILE-pad&&x<(r.x+r.w)*TILE+pad&&y>=r.y*TILE-pad&&y<(r.y+r.h)*TILE+pad;
  const roads=arena.roads??[];
  const isRoad=(x,y,pad)=>roads.some(r=>contains(r,x,y,pad));
  const isRough=(x,y)=>arena.rough.some(r=>contains(r,x,y));
  // Patchwork turf, short grass and small clusters of flowers.
  box(0,0,W,H,'#85b656');
  for(let i=0;i<580;i++){
    const x=random()*W,y=random()*H;
    const color=pick(['#80b153','#8dbd5c','#8ab958','#79ac51','#83b456']);
    for(let j=0;j<5;j++)box(x+random()*26-13,y+random()*13-7,random()*24+5,3+random()*10,color);
  }
  const colors=terrainColors(arena),garden=arena.id==='mirage-gardens';
  if(garden){
    box(0,0,W,H,'#17736761');
    for(let x=0;x<W;x+=48)box(x,0,24,H,'#d6ea8417');
    parterres(box,oval,random,pick);
  }
  if(arena.roadCenterlines&&!garden)crossingRoads(c,arena.roadCenterlines,colors);
  for(const r of arena.rough){
    const x=r.x*TILE,y=r.y*TILE,w=r.w*TILE,h=r.h*TILE;
    if(garden){
      box(x-2,y-2,w+4,h+4,'#786c4d');
      box(x-1,y-1,w+2,h+2,'#dfc483');
    }
    box(x,y,w,h,arena.water?colors.mud:'#ae9859');
    for(let j=0;j<w*h/25;j++){
      const a=x+random()*(w-5),b=y+random()*(h-2);
      box(a,b,3+random()*4,2,pick(arena.water?['#8b845d','#a09b69','#797d58','#ac9b6d']:['#a38c53','#bda566','#9e8d55','#c0ab6b']));
      if(j%4===0){
        box(a,b,4,2,arena.water?'#647866':'#90794a');
        box(a,b-1,3,arena.water?1:2,arena.water?'#8ba184':'#dbc18a');
      }
    }
  }
  for(let i=0;i<2600;i++){
    const x=random()*W,y=random()*H;
    if(isRough(x,y))continue;
    box(x,y,1+random()*3,1,pick(['#a8cd65','#6da34e','#74a44d','#a0c95e']));
    if(i%5===0){
      box(x,y,1,2,'#619145');box(x+2,y-1,1,3,'#689c44');box(x+3,y-1,1,1,'#bdda66');
      if(i%7===0){box(x,y-1,2,2,pick(['#ffdb6a','#fff2ae','#facc5c']));box(x+4,y-2,1,1,'#fff2bf');}
    }
  }
  // Draw the union before adding detailing so intersections remain open.
  if(garden)crossingRoads(c,arena.roadCenterlines,colors);
  for(const [pad,color] of [[3,'#729648'],[2,'#af9b58'],[1,'#e1ba76'],[0,'#e8c488']]){
    for(const road of roads){
      const x=road.x*TILE,y=road.y*TILE,w=road.w*TILE,h=road.h*TILE;
      box(x-pad,y-pad,w+2*pad,h+2*pad,color);
      for(let j=0;j<w+h;j++){
        const along=j<w;
        const a=along?x+j:x+(random()<.5?-pad:w+pad),b=along?y+(random()<.5?-pad:h+pad):y+j-w;
        box(a-1,b-1,2+random()*3,2+random()*2,color);
      }
    }
  }
  for(const r of roads){
    const x=r.x*TILE,y=r.y*TILE,w=r.w*TILE,h=r.h*TILE,horizontal=w>h;
    for(let i=0;i<w*h/23;i++){
      const a=x+random()*(w-5),b=y+random()*(h-2);
      box(a,b,1+random()*4,1+random(),pick(['#dcb275','#efcf95','#d4ad72','#f2d89e']));
    }
    const length=horizontal?w:h;
    for(const side of [-1,1])for(let i=0;i<length;i+=3){
      const d=(horizontal?h:w)/2+side*7+Math.round(1.7*Math.sin(i/26));
      if(random()<.18)continue;
      box(x+(horizontal?i:d),y+(horizontal?d:i),horizontal?2:4,horizontal?4:2,'#bb86492b');
    }
  }
  // Low features along the playable boundary. No extra colliders.
  function bush(x,y,r){
    oval(x+2,y+3,r+2,r*.65|0,'#244b415c');
    const shades=pick([['#285e46','#36794b','#559749','#82b84d','#abcd57'],['#205849','#2b724f','#45914e','#67ae51','#91ca5c']]);
    oval(x,y,r+1,r,shades[0]);
    for(const [dx,dy,size] of [[0,.28,.75],[-.44,0,.62],[.44,-.06,.62],[0,-.4,.74]]){
      const a=x+Math.round(r*dx),b=y+Math.round(r*dy),s=Math.round(r*size);
      oval(a,b,s,s,shades[1]);oval(a,b-2,s-1,s-1,shades[2]);
      oval(a-1,b-3,Math.max(1,s-2),Math.max(1,s-3),shades[3]);
      box(a-2,b-s-1,3,1,shades[4]);
      box(a+1,b-s,2,2,shades[4]);
    }
  }
  function pine(x,y,s){
    oval(x+2,y+3,s+2,4,'#21473966');box(x-1,y-4,3,8,'#674d38');
    for(let i=0;i<3;i++){
      const w=s-i*2;
      for(let j=0;j<w;j++){
        const v=y-i*6-j*1.35;
        box(x-w+j,v,(w-j)*2,2,j<2?'#205245':'#286949');
        if(j>=2)box(x-w+j,v,w-j+1,2,i===2?'#83bc59':'#459255');
      }
    }
  }
  const entrances=Object.values(arena.gates);
  for(let i=0;i<300;i++){
    const edge=i%4,offset=3+random()*10;
    const x=edge<2?random()*W:edge===2?offset:W-offset;
    const y=edge>=2?random()*H:edge===0?offset:H-offset;
    if(isRoad(x,y,14)||entrances.some(g=>Math.hypot(x-g.x*TILE,y-g.y*TILE)<42))continue;
    if(random()<.4&&offset>7)pine(x,y,7+Math.round(random()*3));
    else bush(x,y,4+Math.floor(random()*6));
  }
  // Concrete return bay with corner markings and a painted chevron.
  const n=arena.niche,nx=n.x*TILE,ny=n.y*TILE,nw=n.w*TILE,nh=n.h*TILE;
  box(nx,ny,nw,nh,'#759c91');
  for(let x=nx;x<nx+nw-1;x+=14)for(let y=ny;y<ny+nh-1;y+=14)box(x,y,13,13,pick(['#91b7a4','#97bca8','#9abda7']));
  for(const x of [nx+3,nx+nw-5]){
    for(let j=0;j<5;j++)box(x,ny+3+j*11,2,7,'#dae5bc');
  }
  for(let j=0;j<7;j++)for(const d of [-1,1])box(W/2+j*d,ny+4+j*.65,2,3,'#e4f0c7');
  if(garden)reflectingPools(arena,box,oval,random,pick);
  else if(arena.water)riverGround(arena,box,random,pick);
  c.restore();
});
function fountain(c,x,y,time){
  c.save();c.translate(x,y);c.scale(1/TILE,1/TILE);
  for(const [r,color] of [[10,'#296274'],[8,'#fbd181'],[6,'#53b7ba']]){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  // Two fans of water with falling droplets, inside the basin.
  for(const d of [-1,1])for(let i=0;i<16;i++){
    const t=(i/16+time*.85)%1;
    c.fillStyle=i%3?'#c9ffff':'#82e7f4';
    c.fillRect(Math.round(d*t*21)-1,Math.round(66*t*(t-1)),2,2);
    c.fillRect(Math.round(d*t*14)-1,Math.round(50*t*(t-1)+10*t),2,2);
  }
  c.restore();
}
function waterFlow(c,arena,time){
  for(const bank of arena.water??[]){
    c.save();c.beginPath();c.rect(bank.x,bank.y,bank.w,bank.h);c.clip();
    for(let i=0;i<7;i++){
      const y=bank.y+.45+i*(bank.h-.9)/6;
      const space=4+(i%3)*1.5;
      c.fillStyle=i%2?'#9ad2d4b0':'#67bdcbb0';
      for(let x=bank.x+(i*1.8+time*(.8+(i%3)*.22))%space-space;x<bank.x+bank.w;x+=space){
        const length=.35+(i%3)*.22;
        if(arena.piers?.some(p=>x+length>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h))continue;
        c.fillRect(x,y,length,.09);
        c.fillRect(x+length,y+.07,.26,.065);
      }
    }
    if(arena.id==='mirage-gardens'&&bank.w>=12)fountain(c,bank.x+bank.w/2,bank.y+bank.h/2,time);
    c.restore();
  }
}
function millSails(c,arena,time){
  if(!arena.mill)return;
  const {x,y}=arena.mill;
  c.save();c.translate(x,y);
  c.fillStyle='#985c41';c.fillRect(-.84,-.84,1.68,1.68);
  c.fillStyle='#d4a170';c.fillRect(-.71,-.71,1.42,1.42);
  c.rotate(.55+time*.7);
  for(let i=0;i<4;i++){
    c.rotate(Math.PI/2);
    c.fillStyle='#614636';c.fillRect(-.08,-2.36,.16,2.36);
    c.fillRect(-.33,-2.39,.64,1.52);
    c.fillStyle='#e8d2a3';c.fillRect(-.25,-2.32,.48,1.38);
    c.fillStyle='#b69971';
    for(let j=0;j<5;j++)c.fillRect(-.25,-2.25+j*.27,.48,.05);
    c.fillRect(-.04,-2.32,.08,1.38);
  }
  c.fillStyle='#61514c';c.beginPath();c.arc(0,0,.29,0,Math.PI*2);c.fill();
  c.fillStyle='#ffdf9a';c.beginPath();c.arc(0,0,.14,0,Math.PI*2);c.fill();
  c.restore();
}
const buildings=cachedLayer((c,arena)=>{
  c.save();c.scale(1/TILE,1/TILE);
  function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
  function warehouse(x,y,w,h){
    const eave=h-15,ridge=Math.round(eave*.47);
    box(x,y,w,h,'#344650');
    box(x+1,y+1,w-2,ridge,'#93b2be');
    box(x+1,y+ridge,w-2,eave-ridge,'#638b9d');
    for(let col=3;col<w-2;col+=5){
      box(x+col,y+2,1,eave-2,'#486871');
      box(x+col+1,y+2,1,ridge-1,'#b3ccd2');
      box(x+col+1,y+ridge,1,eave-ridge,'#7fa0ac');
    }
    box(x+1,y+ridge-1,w-2,2,'#b6cacf');
    box(x+1,y+eave,w-2,2,'#2d495b');
    box(x+1,y+eave+2,w-2,12,'#74838a');
    // Two roller gates with painted loading bays on the south facade.
    for(const centre of [Math.round(w*.28),Math.round(w*.72)]){
      const left=x+centre-9,top=y+eave+2;
      box(left,top,18,12,'#374450');
      box(left+2,top+2,14,9,'#9aa5a4');
      for(let row=4;row<11;row+=3)box(left+2,top+row,14,1,'#5d737a');
      for(const offset of [-2,18]){
        box(left+offset,top+4,2,7,'#dfb858');
        box(left+offset,top+6,2,2,'#4a4945');
      }
    }
  }
  function glasshouse(x,y,w,h){
    // Ribbed glass vault, copper lantern, and a sandstone arcade.
    const roof=h-14,mid=x+w/2;
    box(x+3,y+4,w+2,h+2,'#1b503e66');
    box(x,y,w,h,'#443e39');box(x+2,y+1,w-4,h-3,'#d69557');
    for(let u=x+4;u<x+w-8;u+=10){
      box(u,y+roof,7,12,'#805046');box(u+1,y+roof+2,5,9,'#275058');
      box(u+2,y+roof+8,3,3,'#719756');box(u+3,y+roof+6,2,3,'#adc86a');
      box(u+7,y+roof,2,12,'#ffdf93');
    }
    box(x,y,w,roof,'#255362');
    for(let v=0;v<roof-2;v++){
      const band=Math.floor(6*v/(roof-2));
      box(x+1,y+v,w-2,1,['#539f9c','#91d4bc','#63b8b4','#40888a','#356584','#2f596b'][band]);
    }
    for(let u=x+3;u<x+w-2;u+=8){
      box(u,y,2,roof,'#365860');box(u,y,1,roof-2,'#f3ca84');
      box(u+2,y+3,2,roof/3,'#d1f6d6');
    }
    for(const v of [0,Math.floor(roof*.5),roof-3]){
      box(x,y+v,w,3,'#82503a');box(x,y+v,w,1,'#ffd388');
    }
    const cy=y+Math.floor(roof*.48),r=Math.min(20,Math.floor(roof/2));
    for(let j=-r;j<=r;j++){
      const a=Math.round(Math.sqrt(r*r-j*j));
      box(mid-a-2,cy+j,2*a+4,1,'#6c493c');
      box(mid-a,cy+j,2*a,1,j<0?'#6bd0bd':'#357c85');
      for(const d of [-1,-.55,0,.55,1])box(mid+d*a-1,cy+j,2,1,d<0?'#ffe098':'#e7a55e');
    }
    for(const v of [-.6,0,.6]){
      const span=Math.round(r*Math.sqrt(1-v*v));
      box(mid-span,cy+r*v,2*span,2,'#d69b52');
    }
    box(mid-5,cy-5,10,10,'#884b38');box(mid-4,cy-5,8,8,'#ffcc63');
    box(mid-3,cy-5,4,4,'#fff4ad');
  }
  function wall(x,y,w,h){
    const wide=w>20&&h>20;
    box(x+3,y+4,w+2,h+2,'#2c392b4a');box(x+1,y+2,w+2,h+2,'#2c392b3b');
    box(x,y,w,h,'#3b4349');
    if(wide){
      // Warehouses have a shaded foundation and raised tiled roof.
      box(x+1,y+3,w-2,h-4,'#8e6248');box(x+2,y+1,w-4,h-4,'#c39264');
      const horizontal=w>=h;
      const len=horizontal?w:h-4,span=horizontal?h-4:w;
      const roof=(u,v,a,b,col)=>horizontal?box(x+u,y+v,a,b,col):box(x+v,y+u,b,a,col);
      roof(0,-2,len,span+3,'#633f39');
      for(let i=1;i<len-1;i+=4){
        const l=Math.min(4,len-1-i);
        roof(i,-1,l,span,'#b4543e');roof(i,0,l,span/2,'#e48450');
        roof(i,0,1,span/2,'#ffaa64');roof(i,span/2,1,span/2-1,'#cf663c');
      }
      roof(1,-1,len-2,1,'#ffb96a');roof(1,span/2-2,len-2,4,'#874134');
      roof(1,span/2-2,len-2,2,'#f99e5d');
      for(let i=4;i<w-3;i+=8)box(x+i,y+h-3,4,2,'#624836');
      box(x+5,y+5,8,7,'#804b39');box(x+4,y+3,7,7,'#e4c197');box(x+5,y+4,5,4,'#47444a');
    }else{
      box(x+1,y+1,w-2,h-2,'#686974');
      const horizontal=w>h;
      const length=horizontal?w:h;
      for(let i=0;i<length-1;i+=10){
        const l=Math.min(length-i-1,9);
        const a=x+(horizontal?i:0)+1,b=y+(horizontal?0:i)-1;
        box(a,b,horizontal?l:w-2,horizontal?h-2:l,'#aaa59a');
        box(a,b,horizontal?l:w-2,1,'#eee0be');box(a,b,1,horizontal?h-2:l,'#d7ceb1');
        box(a+2,b+2,2,1,'#8d8a84');
      }
    }
  }
  for(const r of arena.walls){
    const draw=r.style==='warehouse'?warehouse:r.style==='glasshouse'?glasshouse:wall;
    draw(...[r.x,r.y,r.w,r.h].map(v=>Math.round(v*TILE)));
  }
  c.restore();
});
module.exports={terrain,buildings,waterFlow,millSails,crossingColors,crossingRoadWidth,terrainColors};
