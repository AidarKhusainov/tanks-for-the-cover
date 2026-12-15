'use strict';
const {bootstrap}=require('./main.js');
const {DIAGNOSTIC_SCENES,createDiagnosticScene}=require('./application/diagnostic-scene.js');
const {escape}=require('./ui/dom.js');
function startPlaytest(root,core){
 const toolbar=document.createElement('section');toolbar.id='playtest-toolbar';toolbar.setAttribute('data-runtime-ui','');toolbar.setAttribute('aria-label','Пульт ведущего плейтеста');
 toolbar.innerHTML=`<div class="playtest-heading"><strong>Пульт ведущего · отдельные сцены</strong><span>Профиль только в памяти · обычные сохранения не читаются</span></div><div class="playtest-actions"><label for="playtest-scene">Сцена</label><select id="playtest-scene">${DIAGNOSTIC_SCENES.map(scene=>`<option value="${escape(scene.id)}">${escape(scene.title)}</option>`).join('')}</select><button type="button" data-playtest="load">Загрузить сцену</button><button type="button" data-playtest="export">Выгрузить журнал сцены</button></div><p data-playtest-description></p><p class="playtest-note">Смена или перезапуск сцены начинает новый журнал. Сначала выгрузите текущий. Основные кнопки ниже работают как в обычной игре.</p>`;
 root.before(toolbar);
 const select=toolbar.querySelector('select'),description=toolbar.querySelector('[data-playtest-description]');
 let active=null,sequence=0;
 function load(){
  const scene=DIAGNOSTIC_SCENES.find(item=>item.id===select.value);
  const options=createDiagnosticScene(scene.id,{core});
  if(active){active.session.markObservation('scene-exit',{sceneId:active.sceneId});active.destroy();}
  const sessionId=`playtest-${Date.now().toString(36)}-${++sequence}`;
  active=bootstrap(root,core,{...options,sessionId,downloadName:'tanks-roguelite-playtest.html'});active.sceneId=scene.id;
  if(scene.kind==='open-hangar'){active.session.action('hangar');active.ui.render(active.session.view());}
  description.textContent=scene.description;
  select.value=scene.id;
 }
 function exportJournal(){active.exportJournal(`${active.session.exportJournal().sessionId}-${active.sceneId}.json`);}
 toolbar.querySelector('[data-playtest="load"]').addEventListener('click',load);
 toolbar.querySelector('[data-playtest="export"]').addEventListener('click',exportJournal);
 load();
 return {destroy(){active.destroy();toolbar.remove();}};
}
module.exports={startPlaytest};
