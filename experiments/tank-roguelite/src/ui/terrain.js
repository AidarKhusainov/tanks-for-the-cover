'use strict';
// Art is painted at 16 pixels per world unit and cached independently of combat.
const TILE=16;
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
const terrain=cachedLayer((c,arena)=>{
  let seed=arena.id==='fork'?728:330;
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
  const isRoad=(x,y,pad)=>arena.roads.some(r=>contains(r,x,y,pad));
  const isRough=(x,y)=>arena.rough.some(r=>contains(r,x,y));
  // Patchwork turf, short grass and small clusters of flowers.
  box(0,0,W,H,'#85b656');
  for(let i=0;i<580;i++){
    const x=random()*W,y=random()*H;
    const color=pick(['#80b153','#8dbd5c','#8ab958','#79ac51','#83b456']);
    for(let j=0;j<5;j++)box(x+random()*26-13,y+random()*13-7,random()*24+5,3+random()*10,color);
  }
  for(const r of arena.rough){
    const x=r.x*TILE,y=r.y*TILE,w=r.w*TILE,h=r.h*TILE;
    box(x,y,w,h,'#ae9859');
    for(let j=0;j<w*h/25;j++){
      const a=x+random()*(w-5),b=y+random()*(h-2);
      box(a,b,3+random()*4,2,pick(['#a38c53','#bda566','#9e8d55','#c0ab6b']));
      if(j%4===0){box(a,b,4,2,'#90794a');box(a,b-1,3,2,'#dbc18a');}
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
  for(const [pad,color] of [[3,'#729648'],[2,'#af9b58'],[1,'#e1ba76'],[0,'#e8c488']]){
    for(const road of arena.roads){
      const x=road.x*TILE,y=road.y*TILE,w=road.w*TILE,h=road.h*TILE;
      box(x-pad,y-pad,w+2*pad,h+2*pad,color);
      for(let j=0;j<w+h;j++){
        const along=j<w;
        const a=along?x+j:x+(random()<.5?-pad:w+pad),b=along?y+(random()<.5?-pad:h+pad):y+j-w;
        box(a-1,b-1,2+random()*3,2+random()*2,color);
      }
    }
  }
  for(const r of arena.roads){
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
  c.restore();
});
const buildings=cachedLayer((c,arena)=>{
  c.save();c.scale(1/TILE,1/TILE);
  function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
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
  for(const r of arena.walls)wall(...[r.x,r.y,r.w,r.h].map(v=>Math.round(v*TILE)));
  c.restore();
});
module.exports={terrain,buildings};
