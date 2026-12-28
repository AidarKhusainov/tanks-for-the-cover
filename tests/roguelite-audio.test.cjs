'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createAudio}=require('../experiments/tank-roguelite/src/ui/audio.js');

function listen(t){
  const tones=[],previous=globalThis.AudioContext;
  t.after(()=>{if(previous)globalThis.AudioContext=previous;else delete globalThis.AudioContext;});
  globalThis.AudioContext=class {
    currentTime=0;
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
    createOscillator(){
      let pitch;
      return {frequency:{setValueAtTime(n){pitch=n;},exponentialRampToValueAtTime(){}},
        connect(){},start(){tones.push(pitch);},stop(){}};
    }
  };
  const audio=createAudio();
  audio.play([{type:'boss-warning'}]);
  assert.equal(tones.length,0);
  audio.toggle();
  tones.length=0;
  return events=>{audio.play(events);return tones.splice(0);};
}

test('twin guns share a sound for the same shot or hit, preserving other targets and ticks',t=>{
  const play=listen(t);
  const gun={mountId:'player',weaponType:'mg',time:1};
  const shot={...gun,type:'shot',x:0,y:0,endX:2,endY:3},hit={...gun,type:'weapon-hit',targetId:'a'};
  assert.equal(play([shot,{...shot,weaponId:'second'},hit,{...hit,weaponId:'second'}]).length,2);
  assert.equal(play([{...shot,endX:4},{...shot,mountId:'base'},{...shot,weaponType:'tesla'},
    {...hit,targetId:'b'},{...shot,time:1.1},{...shot,time:1.2}]).length,6);
});

test('a range upgrade on one gun keeps the same firing direction and a single sound',t=>{
  const play=listen(t);
  const shot={type:'shot',mountId:'player',weaponType:'mg',time:1,x:15,y:16.5,endX:15,endY:11};
  assert.equal(play([shot,{...shot,weaponId:'second',endY:9.625}]).length,1);
  assert.equal(play([{...shot,endX:16}]).length,1);
});

test('HQ damage replaces its generic hit, and each boss warning has a distinct cue',t=>{
  const play=listen(t);
  const damage={type:'base-damaged'},warning={type:'boss-warning'};
  const hq=play([damage]),ram=play([warning]);
  assert.equal(hq.length,1);
  assert.equal(ram.length,1);
  assert.notDeepEqual(ram,hq);
  assert.deepEqual(play([{type:'weapon-hit',targetKind:'base'},damage,warning,damage]),[...hq,...ram,...hq]);
});
