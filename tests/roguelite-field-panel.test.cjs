'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {panelBounds,objectsFor}=require('../experiments/tank-roguelite/src/ui/map.js');
const {badge}=require('../experiments/tank-roguelite/src/ui/art.js');
const {commandButton}=require('../experiments/tank-roguelite/src/ui/dom.js');
const {createHeadlessSession}=require('./roguelite-fixtures.cjs');
const {healthForecast}=require('../experiments/tank-roguelite/src/ui/workshop.js');

test('the panel has one stable edge per object, keeping the anchor clear in landscape and portrait',()=>{
  for(const [width,height] of [[1366,768],[640,560],[390,844],[568,310],[320,450],[850,390],[768,1024]]){
    for(const x of [12,width/2,width-12])for(const y of [12,height/2,height-12]){
      const p=panelBounds({x,y,r:22},{width,height});
      assert.ok(p.left>=0&&p.left+p.width<=width&&p.top>=0&&p.top+p.maxHeight<=height);
      assert.ok(p.width>=230&&p.maxHeight>=140);
      assert.ok(p.left>=x+20||p.left+p.width<=x-20||p.top>=y+20||p.top+p.maxHeight<=y-20);
    }
  }
});
test('the HQ panel keeps its footprint across actions without covering nearby selection or the player',()=>{
  const b=panelBounds({x:195,y:422,r:27},{width:390,height:844});
  assert.deepEqual(b,panelBounds({x:195,y:422,r:27},{width:390,height:844}));
  assert.ok(b.top+b.maxHeight<340||b.top>520);
  const s=createHeadlessSession();
  assert.equal(objectsFor(s.view()).find(o=>o.id==='gate:west').label,'Западные ворота');
});
test('preview distinguishes restored, increased maximum and permanently lost HP without changing the current state',()=>{
  const s=createHeadlessSession(),r=s.run;
  Object.assign(r,{phase:'prep',wave:3,repairAvailable:40,scrap:10});r.world.base.hp=110;
  for(const [action,hp,max] of [[{type:'repair',amount:40},150,170],[{type:'fortify',pointId:'base'},155,215]]){
    const preview=s.preview(action);
    const html=healthForecast(r,preview.state);
    assert.match(html,/110.*→/);
    assert.match(html,/class="restored"/);
    assert.match(html,new RegExp(hp+' / '+max));
    assert.match(html,/20 HP/);
    assert.equal(r.world.base.hp,110);
    assert.equal(r.scrap,10);
  }
});
test('panel art is offline, labelled by the button, with stable pricing and action targets',()=>{
  for(const id of ['tracks','wheels','cannon','flame','tesla','tool','kit','armor','reserve','mine','barricade','point']){
    const art=badge(id);
    assert.match(art,/badge-art/);
    assert.doesNotMatch(art,/undefined|<image|<script|https?:/);
    assert.match(art,/aria-hidden="true"/);
  }
  const html=commandButton('Установить',{type:'swap'},{artwork:'tesla',equipApply:true,cost:4});
  assert.match(html,/data-equip-apply/);
  assert.match(html,/badge-art/);
  assert.match(html,/−4/);
});

test('the sustained damage in the gun preview excludes the first shot bonus',()=>{
  const {weaponForecast}=require('../experiments/tank-roguelite/src/ui/field.js');
  const gun={type:'cannon',upgrades:['opening-shot']};
  const html=weaponForecast(gun);
  assert.match(html,/24 урона каждые 0,42 с/);
  assert.match(html,/38,4.*2 с/);
  assert.doesNotMatch(weaponForecast({...gun,upgrades:[]}),/38,4/);
});

test('the shared panel leaves the firing tank on screen at either edge and on short screens',()=>{
  const {dockBounds}=require('../experiments/tank-roguelite/src/ui/map.js');
  for(const [width,height] of [[1366,768],[768,1024],[390,844],[320,450],[568,320],[844,390]]){
    for(const y of [24,height*.5,height*.8,height-24]){
      const x=width/2;
      const r=dockBounds({x,y,r:22},{width,height});
      assert.ok(r.left>=0&&r.top>=0&&r.left+r.width<=width&&r.top+r.maxHeight<=height);
      assert.ok(r.width>=230&&r.maxHeight>=140);
      assert.ok(r.top+r.maxHeight<=y-20||r.top>=y+20||r.left+r.width<=x-20||r.left>=x+20);
    }
  }
});

test('on a short landscape screen the HQ leaves both the building and either road accessible',()=>{
  const {hqBounds}=require('../experiments/tank-roguelite/src/ui/map.js');
  for(const width of [480,600,800])for(const offset of [-157,157]){
    const base={x:width/2,y:200,r:21};
    const player={x:base.x+offset,y:200,r:17};
    const panel=hqBounds(player,base,{width,height:400});
    for(const point of [base,player]){
      assert.ok(panel.left+panel.width<=point.x-point.r||panel.left>=point.x+point.r);
    }
  }
});
