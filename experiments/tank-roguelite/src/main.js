'use strict';
const {createSession}=require('./application/session.js');
const {createProfileStore}=require('./adapters/profile-store.js');
const {createUI}=require('./ui/index.js');
const {automaticSeed}=require('./domain/run/waves.js');
function initialSeed(profile,random=Math.random){
 return automaticSeed(profile,()=>Math.floor(random()*0x100000000));
}
function serializeStandalone(doc){
 const snapshot=doc.documentElement.cloneNode(true);snapshot.querySelector('#app').replaceChildren();
 for(const element of snapshot.querySelectorAll('[data-runtime-ui]'))element.remove();
 return '<!doctype html>\n'+snapshot.outerHTML;
}
// The simulation already subdivides batches at 60 Hz. Do not feed it a
// fractional last tick on every repaint, or weapon cadence depends on the display.
function createFrameClock(){
 let previous=null,remainder=0;
 return {
  reset(){previous=null;remainder=0;},
  advance(now,step){
   if(previous!==null)remainder+=Math.max(0,Math.min(now-previous,1000/10))*60/1000;
   previous=now;
   const ticks=Math.floor(remainder+1e-8);
   if(!ticks)return;
   remainder-=ticks;
   step(ticks/60);
  }
 };
}
function needsFrame({run,arena},reducedMotion){
 return !run.paused||!!arena.water&&!reducedMotion;
}
function bootstrap(root,core,{store,initialRun,sceneId,sessionId='session-'+Date.now().toString(36),downloadName='tanks-roguelite.html'}={}){
 let storage=null;if(!store){try{storage=globalThis.localStorage;}catch{}}
 const profiles=store||createProfileStore(storage);
 const seed=initialRun?.seed??initialSeed(profiles.load());
 const session=createSession({core,store:profiles,seed,initialRun,sceneId,sessionId,clock:()=>performance.now()/1000,buildId:document.querySelector('meta[name="roguelite-build"]').content});
 function download(text,name,type){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const clock=createFrameClock();
 const ui=createUI({root,storage,onPreview:command=>session.preview(command),onAction(type,payload){
  if(type==='download'){download(serializeStandalone(document),downloadName,'text/html');return{ok:true};}
  if(type==='export-journal'){exportJournal();return{ok:true};}
  if(['start-run','retry','start-wave','resume','level-upgrade'].includes(type))clock.reset();
  const result=session.action(type,payload);if(!result.ok)session.setNotice(result.reason);else session.setNotice('');ui.clearInput();
  if(result.ok&&type==='workshop')ui.workshopApplied(result);
  render();return result;
 }});
 function exportJournal(name=`tanks-roguelite-${sessionId}.json`){download(JSON.stringify(session.exportJournal(),null,2),name,'application/json');}
 let frameId=null,destroyed=false;
 const motion=globalThis.matchMedia('(prefers-reduced-motion: reduce)');
 function render(){
  const view=session.view();
  /* @commander */ view.neuralCommander=!!core.createCommander && view.run.mode==='run';
  ui.render(view);
  if(!needsFrame(view,motion.matches)){clock.reset();return;}
  if(frameId===null)frameId=requestAnimationFrame(frame);
 }
 function refreshPause(){if(session.run.paused)render();}
 function frame(now){
  if(destroyed)return;
  frameId=null;
  clock.advance(now,dt=>session.step(dt,ui.getInput()));
  ui.play(session.drainEvents());
  render();
 }
 function visibility(){
  session.setHidden(document.hidden);
  if(document.hidden)blur();else refreshPause();
  clock.reset();
 }
 function blur(){
  ui.clearInput();clock.reset();
  if(session.run.phase==='battle'&&!session.run.paused){
   session.action('pause');
   render();
  }
 }
 function exit(){session.markObservation('exit',{phase:session.run.phase});}
 document.addEventListener('visibilitychange',visibility);
 globalThis.addEventListener('blur',blur);
 globalThis.addEventListener('pagehide',exit);
 globalThis.addEventListener('resize',refreshPause);
 motion.addEventListener('change',refreshPause);
 render();
 return{session,ui,exportJournal,destroy(){
  if(destroyed)return;
  destroyed=true;
  if(frameId!==null)cancelAnimationFrame(frameId);
  document.removeEventListener('visibilitychange',visibility);
  globalThis.removeEventListener('blur',blur);
  globalThis.removeEventListener('pagehide',exit);
  globalThis.removeEventListener('resize',refreshPause);
  motion.removeEventListener('change',refreshPause);
  ui.destroy();
 }};
}
module.exports={bootstrap,serializeStandalone,initialSeed,createFrameClock,needsFrame};
