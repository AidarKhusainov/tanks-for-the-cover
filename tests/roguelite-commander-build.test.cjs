'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {build}=require('../experiments/tank-roguelite/build.cjs');

const filename='tanks-roguelite-commander.html';
const read=name=>fs.readFileSync(path.join(__dirname,'../experiments/tank-roguelite',name),'utf8');

test('commander has a separate deterministic offline download, with no trainer or diagnostics',()=>{
  const html=build({write:false,commander:true});
  assert.ok(html.includes('<title>Трофейная оборона · Нейрокомандир</title>'));
  assert.ok(html.includes(filename));
  assert.ok(html.includes('commander-weights.js'));
  assert.ok(!/https?:\/\/|<script[^>]+src=|<link[^>]+href=|\bfetch\(|XMLHttpRequest|WebSocket|commander-training|diagnostic-scene|playtest-main/i.test(html));
  assert.ok(html===build({write:false,commander:true}));
  assert.ok(html===read(filename),'rebuild the commander after editing the game or model');
  assert.throws(()=>build({write:false,commander:true,playtest:true}));
});

test('ordinary and playtest builds have no commander code and keep their storage keys',()=>{
  for(const playtest of [false,true]){
    const html=build({write:false,playtest});
    assert.ok(!html.includes('commander'));
    assert.ok(html.includes('tanks-for-the-cover:roguelite:profile:v2'));
    assert.ok(html.includes('tanks-for-the-cover:roguelite:guide:v1'));
    assert.ok(html===read(playtest?'tanks-roguelite-playtest.html':'tanks-roguelite.html'));
  }
});

// Execute the built modules with the same entry arguments as the browser.
// Only replace the DOM bootstrap, so loading, storage and the simulation are real.
function launch(){
  const sandbox=vm.createContext({launch:(load,root,core,options)=>{Object.assign(sandbox,{load,core,options});},document:{getElementById:()=>({})},structuredClone});
  const html=build({write:false,commander:true});
  for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){
    vm.runInContext(script.replace("load('main.js').bootstrap(", "globalThis.launch(load, "),sandbox);
  }
  return sandbox;
}

test('commander entry isolates profile and hints, runs the model and clears memory on restart',()=>{
  const {load,core,options}=launch();
  assert.equal(options?.downloadName,filename);
  const storage=new Map();
  const keys=[];
  const adapter={
    getItem(key){keys.push(key);return storage.get(key)??null;},
    setItem(key,value){keys.push(key);storage.set(key,value);}
  };
  const store=load('adapters/profile-store.js').createProfileStore(adapter);
  store.save(store.load());
  load('ui/onboarding.js').createGuide(adapter).skip();
  assert.ok(keys.every(key=>key.startsWith('tanks-for-the-cover:roguelite-commander:')));
  assert.equal(storage.size,2);
  const s=load('application/session.js').createSession({core,store});
  assert.equal(s.action('start-wave').ok,true);
  for(let i=0;i<20;i++)s.step(.1);
  const current=s.exportJournal().current.run;
  assert.equal(current.commander.scores.length,4);
  assert.ok(current.commander.scores.every(Number.isFinite));
  assert.equal(s.action('hangar').ok,true);
  assert.equal(s.action('start-run').ok,true);
  assert.equal(s.run.commander,undefined);
  assert.equal(s.action('start-wave').ok,true);
  for(let i=0;i<20;i++)s.step(.1);
  assert.equal(s.run.commander.memory.length,0);
  assert.equal(s.run.commander.scores.length,4);
});
