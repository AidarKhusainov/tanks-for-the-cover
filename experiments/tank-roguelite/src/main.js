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
function bootstrap(root,core,{store,initialRun,sceneId,sessionId='session-'+Date.now().toString(36),downloadName='tanks-roguelite.html'}={}){
 let storage=null;if(!store){try{storage=globalThis.localStorage;}catch{}}
 const profiles=store||createProfileStore(storage);
 const seed=initialRun?.seed??initialSeed(profiles.load());
 const session=createSession({core,store:profiles,seed,initialRun,sceneId,sessionId,clock:()=>performance.now()/1000,buildId:document.querySelector('meta[name="roguelite-build"]').content});
 function download(text,name,type){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const ui=createUI({root,storage,onPreview:command=>session.preview(command),onAction(type,payload){
  if(type==='download'){download(serializeStandalone(document),downloadName,'text/html');return{ok:true};}
  if(type==='export-journal'){exportJournal();return{ok:true};}
  const result=session.action(type,payload);if(!result.ok)session.setNotice(result.reason);else session.setNotice('');ui.clearInput();
  if(result.ok&&type==='workshop')ui.workshopApplied(result);
  ui.render(session.view());return result;
 }});
 function exportJournal(name=`tanks-roguelite-${sessionId}.json`){download(JSON.stringify(session.exportJournal(),null,2),name,'application/json');}
 let previous=null,frameId=null,destroyed=false;
 function frame(now){
  if(destroyed)return;
  const elapsed=previous===null?0:Math.min((now-previous)/1000,.1);previous=now;
  session.step(elapsed,ui.getInput());
  ui.play(session.drainEvents());
  ui.render(session.view());
  frameId=requestAnimationFrame(frame);
 }
 function visibility(){session.setHidden(document.hidden);ui.clearInput();previous=null;}
 function blur(){ui.clearInput();previous=null;}
 function exit(){session.markObservation('exit',{phase:session.run.phase});}
 document.addEventListener('visibilitychange',visibility);
 globalThis.addEventListener('blur',blur);
 globalThis.addEventListener('pagehide',exit);
 ui.render(session.view());frameId=requestAnimationFrame(frame);
 return{session,ui,exportJournal,destroy(){if(destroyed)return;destroyed=true;cancelAnimationFrame(frameId);document.removeEventListener('visibilitychange',visibility);globalThis.removeEventListener('blur',blur);globalThis.removeEventListener('pagehide',exit);ui.destroy();}};
}
module.exports={bootstrap,serializeStandalone,initialSeed};
