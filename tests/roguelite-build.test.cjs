'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const core = require('./load-core.cjs');

test('shared geometry exposes radius-aware collision, movement and paths without changing Game', () => {
  assert.equal(typeof core.Geometry, 'function', 'shared geometry must be an explicit core API');
  const geometry = new core.Geometry({W:14,H:10,WALLS:[{x:6,y:0,w:1,h:6}],BASE_RECT:{x:10,y:7,w:2,h:2}});
  assert.equal(geometry.positionFree(5.5,4,.45), true);
  assert.equal(geometry.positionFree(5.5,4,.85), false);
  assert.equal(geometry.raycast({x:2,y:3},{x:9,y:3}).kind, 'wall');
  const small = geometry.path({x:2,y:3,r:.45},{x:10,y:5},[]);
  const large = geometry.path({x:2,y:3,r:.85},{x:10,y:5},[]);
  for (const [route,r] of [[small,.45],[large,.85]]) {
    assert.ok(route?.length > 2);
    for (let i=1;i<route.length;i++) assert.ok(geometry.segmentFree(route[i-1],route[i],r));
  }
  const actor={id:'a',x:3,y:3,r:.45};
  geometry.move(actor,8,0,[]);
  assert.ok(actor.x <= 5.55001, 'swept movement cannot tunnel through a wall');
});

test('standalone build is deterministic, self-contained and keeps original three scripts', () => {
  const buildPath=path.join(__dirname,'../experiments/tank-roguelite/build.cjs');
  assert.ok(fs.existsSync(buildPath), 'explicit standalone builder exists');
  const {build}=require(buildPath);
  const a=build({write:false}), b=build({write:false});
  assert.equal(a,b);
  assert.ok(!/<script[^>]+src=|<link[^>]+href=|https?:\/\//i.test(a));
  const original=fs.readFileSync(path.join(__dirname,'../classic.html'),'utf8');
  assert.equal([...original.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].length,3);
  const sandbox=vm.createContext({});
  for(const block of [...a.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].slice(0,2)) vm.runInContext(block[1],sandbox);
  assert.equal(typeof sandbox.TankCore.Geometry,'function');
});
test('roguelite bundle contains only the shared kernel and active roguelite rules',()=>{
 const {build}=require('../experiments/tank-roguelite/build.cjs');const html=build({write:false});
 assert.ok(!html.includes('class Game {'),'unused previous game must not be shipped');
 assert.ok(!html.includes('TankScenarios'),'unused previous scenario tables must not be shipped');
 assert.ok(!html.includes('createEditorMap'),'unused editor must not be shipped');
});
test('original Game normalizes its established default base before calling strict spatial kernel',()=>{
 const game=new core.Game({...core.CONFIG,BASE_RECT:undefined});assert.equal(game.phase,'prep');assert.equal(game.base.x,core.CONFIG.BASE_RECT.x+core.CONFIG.BASE_RECT.w/2);
});
