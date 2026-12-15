'use strict';
const {createInput}=require('./input.js');
const {button,escape}=require('./dom.js');
const {icon}=require('./art.js');
const {createAudio}=require('./audio.js');
const {createGuide}=require('./onboarding.js');
const {createField}=require('./field.js');
const {shell,dockContent,pausePanel,helpPanel}=require('./layout.js');
const {healthSegments,formatTime,preferredWeapon,preparationStep,resultModel,reasonLabel,fieldInputActive}=require('./model.js');
const {renderChoices}=require('./choices.js');
const {createUpgradePicker,upgradeTargets}=require('./upgrades.js');
const {renderHangar}=require('./hangar.js');
const {renderResult}=require('./result.js');

function createUI({root,onAction,onPreview,storage}){
  const doc=root.ownerDocument,audio=createAudio(),guide=createGuide(storage);
  root.innerHTML=shell();
  const field=createField(root,onPreview),canvas=field.canvas;
  const upgrades=createUpgradePicker(root,onPreview);
  const get=selector=>root.querySelector(selector);
  const dock=get('[data-role="dock"]'),sheet=get('dialog'),notice=get('.notice'),storageNote=get('.storage');
  const pause=get('[data-action="pause-toggle"]'),hangar=get('[data-action="hangar"]'),sound=get('[data-action="sound"]');
  sound.hidden=!globalThis.AudioContext;
  const hud={};for(const element of root.querySelectorAll('[data-hud]'))hud[element.dataset.hud]=element;
  let view,phaseKey='',dockKey='',sheetKey='',selectedWeapon='',sheetKind='';
  let hangarSelection={},retryVehicle=null,scouting=false,inspect=false,help=false,resumeAfterHelp=false;
  let expires=0,lastNotice='',destroyed=false,idleSince=Date.now(),lastUpgradeClick=false;
  const input=createInput({canvas,arena:()=>view?.arena||{width:28,height:20},
    active:()=>!!view&&!sheetKind&&!upgrades.active&&!field.id&&fieldInputActive(view),onPause:togglePause});
  function focusBoard(){
    input.clear();canvas.focus({preventScroll:true});
    const box=canvas.getBoundingClientRect();
    if(box.top<0||box.bottom>doc.defaultView.innerHeight)canvas.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function announce(text){
    expires=text?Date.now()+4200:0;notice.textContent=text;
  }
  function interacted(){
    idleSince=Date.now();
  }
  function togglePause(key){
    interacted();
    if(!view)return;
    if(help){toggleHelp();return;}
    if(field.id){field.close(key==='Escape');if(key!=='KeyP')return;}
    if(view.screen==='hangar'){act('close-hangar');return;}
    if(upgrades.active&&key==='Escape'&&upgrades.back())return;
    if(sheetKind==='scout'||(upgrades.active&&key==='Escape')){inspect=true;render(view);focusBoard();return;}
    if(field.tipId&&key==='Escape'){guide.dismiss();render(view);focusBoard();return;}
    if(view.run.phase!=='result')act(view.run.paused?'resume':'pause');
  }
  function toggleHelp(){
    if(!help){
      resumeAfterHelp=!view.screen&&!view.run.paused&&view.run.phase!=='result';
      help=true;if(resumeAfterHelp)act('pause');else render(view);
    }else{
      help=false;if(resumeAfterHelp)act('resume');else render(view);
    }
  }
  function act(type,payload={}){
    input.clear();
    const run=view.run;
    if(type==='hangar'){
      const weapon=run.weapons[run.world.player.weaponId]?.type;
      hangarSelection={arenaId:run.arenaId,vehicle:run.vehicle,weaponType:view.profile.weapons.includes(weapon)?weapon:'cannon'};
    }
    if(type==='start-run')payload=hangarSelection;
    if(type==='retry')payload={vehicle:retryVehicle||resultModel(view).retryVehicle};
    if(type==='scout')scouting=false;
    const card=type==='upgrade'?view.upgradeOffers.find(o=>o.id===payload.id):null;
    const recipient=card&&payload.weaponId?upgradeTargets(run,card.id).find(t=>t.weaponId===payload.weaponId):null;
    const result=onAction(type,payload);
    if(!result.ok){announce(reasonLabel(result.reason));return;}
    if(card)announce(`${card.title} · ${recipient?.title||card.description}`);
    if(type==='undo')announce('Последнее действие отменено.');
    if(type==='workshop'){
      const changes={repair:'Штаб отремонтирован',swap:'Орудие установлено',build:'Оборона построена',dismantle:'Демонтировано',
        fortify:'Броня усилена','skip-carriers':payload.command.enabled?'Орудие пропускает носителей':'Орудие снова стреляет по всем'};
      announce((changes[payload.command.type]||'Разобрано')+(result.refund?` · +${result.refund} лома`:result.cost?` · −${result.cost} лома`:''));
    }
    if(!sheetKind&&!upgrades.active&&fieldInputActive(view))focusBoard();
  }
  function click(event){
    interacted();
    // On a very small screen the second click can land on a newly visible control.
    if(event.detail>1&&lastUpgradeClick)return;
    lastUpgradeClick=upgrades.active;
    const target=event.target.closest('button');
    if(!target){if(event.target===canvas&&field.id){field.close();focusBoard();}return;}
    if(target.disabled)return;
    const data=target.dataset;
    if(upgrades.active&&upgrades.click(target,event.detail===0,act))return;
    if(data.object||data.reserve){
      input.clear();
      if(field.tipId)guide.dismiss(data.object||data.reserve);
      if(field.trigger===target){field.close();focusBoard();return;}
      if(data.reserve){
        selectedWeapon=data.reserve;
        for(const slot of dock.querySelectorAll('[data-reserve]'))slot.setAttribute('aria-pressed',String(slot===target));
      }
      field.open(data.object||'reserve',selectedWeapon,target,event.detail===0);
      return;
    }
    if(data.command){act('workshop',{command:JSON.parse(data.command)});return;}
    if(data.scout){act('scout',{id:data.scout});return;}
    switch(data.action){
      case 'close-popup':field.close(event.detail===0);if(event.detail)focusBoard();break;
      case 'skip-guide':
      case 'enable-guide':
        if(data.action==='skip-guide')guide.skip();else guide.restart();
        if(help)toggleHelp();else render(view);
        if(!sheetKind&&!upgrades.active)focusBoard();
        break;
      case 'dismiss-guide':guide.dismiss();render(view);focusBoard();break;
      case 'help': toggleHelp();break;
      case 'training':if(help)toggleHelp();act('training');break;
      case 'sound': {
        const enabled=audio.toggle();
        sound.innerHTML=icon(enabled?'sound':'mute');sound.setAttribute('aria-pressed',String(enabled));
        sound.title=enabled?'Выключить звук':'Включить звук';sound.setAttribute('aria-label',sound.title);
        field.close();if(!upgrades.active&&fieldInputActive(view))focusBoard();
        break;
      }
      case 'pause-toggle':field.close();togglePause();break;
      case 'show-choice':inspect=false;render(view);break;
      case 'inspect':inspect=true;render(view);focusBoard();break;
      case 'choose-scout':scouting=true;inspect=false;render(view);break;
      case 'new-run': act('hangar');break;
      default:if(data.action)act(data.action);
    }
  }
  function hover(event){
    const target=event.target;
    if(upgrades.active){upgrades.hover(target);return;}
    field.setHover(target.closest('[data-object]')?.dataset.object||'');
    const el=target.closest('[data-command]');
    if(el)field.previewAction(el);
  }
  function leave(event){
    if(upgrades.active){upgrades.hover(event.relatedTarget);return;}
    if(!event.relatedTarget?.closest?.('[data-command]'))field.clearPreview();
    if(!event.relatedTarget?.closest?.('[data-object]'))field.setHover('');
  }
  function change(event){
    const el=event.target;
    if(el.dataset.role==='weapon-select'){
      field.open(field.id,el.value,field.trigger);
      get('[data-role="weapon-select"]')?.focus({preventScroll:true});return;
    }
    if(el.name==='arena')hangarSelection.arenaId=el.value;
    if(el.name==='vehicle')hangarSelection.vehicle=el.value;
    if(el.dataset.role==='hangar-weapon')hangarSelection.weaponType=el.value;
    if(el.dataset.role==='retry-vehicle')retryVehicle=el.value;
    render(view);
  }
  const listeners={click,pointerover:hover,focusin:hover,pointerout:leave,focusout:leave,change,
    keydown(event){interacted();upgrades.keydown(event);},pointerdown:interacted};
  for(const [name,fn] of Object.entries(listeners))root.addEventListener(name,fn);
  sheet.addEventListener('cancel',e=>{e.preventDefault();togglePause('Escape');});

  function updateSheet(kind){
    const facilitator=view.run.mode==='diagnostic';
    sheetKind=kind;
    const key=kind+phaseKey+(kind==='hangar'?JSON.stringify(hangarSelection):kind==='result'?retryVehicle:'');
    if(key===sheetKey)return;
    sheetKey=key;
    if(!kind){
      if(facilitator)for(const el of root.querySelectorAll('header,.arena,footer'))el.inert=false;
      if(sheet.open)sheet.close();
      sheet.replaceChildren();return;
    }
    input.clear();
    const active=doc.activeElement,role=active.dataset?.role,name=active.name;
    const scroll=sheet.scrollTop;
    let content='';
    switch(kind){
      case 'help':content=helpPanel(view,guide.enabled);break;
      case 'hangar':content=renderHangar(view,hangarSelection)+button(['battle','prep'].includes(view.run.phase)?'Завершить текущий и начать новый':'Начать новый забег','start-run',{className:'primary large'})+button('Назад','close-hangar',{className:'quiet large'});break;
      case 'result':content=renderResult(view,retryVehicle);break;
      case 'pause':content=pausePanel(view);break;
      default:
        content=renderChoices(view,kind)+button('Осмотреть карту','inspect',{className:'quiet'});
    }
    sheet.dataset.screen=kind;sheet.innerHTML=content;
    if(!sheet.open){
      if(facilitator){
        // The facilitator must still be able to export a paused scene or switch it.
        for(const el of root.querySelectorAll('header,.arena,footer'))el.inert=true;
        sheet.show();
      }else sheet.showModal();
    }
    const replacement=role?sheet.querySelector(`[data-role="${role}"]`):name?sheet.querySelector(`input[name="${name}"]:checked`):null;
    (replacement||sheet.querySelector('button:enabled,input:checked,select'))?.focus({preventScroll:true});
    sheet.scrollTop=replacement?scroll:0;
  }
  function html(el,value){
    if(el._last===value)return;
    el.innerHTML=value;el._last=value;
  }
  function health(key,o,repair){
    const h=healthSegments(o,repair),track=hud[key+'-track'];
    html(hud[key],o.respawn>0?`${o.respawn.toFixed(1)} с`:`${Math.ceil(h.current)}<small> / ${h.max}</small>`);
    html(track,`<i style="width:${100*h.current/h.max}%"></i><i style="width:${100*h.repair/h.max}%"></i>`);
    track.title=`${Math.ceil(h.current)} из ${h.max} HP`+(key==='base'?` · резерв ремонта ${h.repair} · потеряно ${Math.floor(h.lost)}`:'');
    track.setAttribute('aria-label',track.title);
  }
  function render(next){
    if(destroyed)return;
    view=next;
    const {run,screen}=view,world=run.world;
    const key=[run.id,run.phase,run.wave].join('/');
    if(key!==phaseKey){
      phaseKey=key;scouting=false;inspect=false;retryVehicle=null;
      selectedWeapon=run.phase==='prep'?preferredWeapon(run):'';
      interacted();input.clear();field.close();announce('');
    }
    const step=run.phase==='prep'?(scouting?'scout':preparationStep(view)):'';
    const modal=help?'help':screen|| (run.phase==='result'?'result':run.paused?'pause':
      !inspect&&step==='scout'?step:'');
    const picking=!modal&&!inspect&&step==='upgrade';
    updateSheet(modal);
    health('base',world.base,run.repairAvailable);health('player',world.player,0);
    const total=run.mode==='training'?3:8;
    html(hud.wave,`${Math.min(run.wave,total)}<small> / ${total}</small>`);html(hud.scrap,String(run.scrap));
    html(hud.arena,escape(view.arena.name));
    html(hud.phase,run.paused?'Пауза':run.mode==='training'?'Тренировка':run.phase==='battle'?`Бой · ${formatTime(run.time)}`:run.phase==='result'?'Итоги':run.phase==='prep'?'Подготовка':'Пробный выезд');
    pause.disabled=!!screen||run.phase==='result'||help;
    hangar.disabled=!!screen||run.mode==='training'||help;
    html(pause,icon(run.paused?'play':'pause'));
    pause.title=run.paused?'Продолжить (Esc)':'Пауза (Esc)';pause.setAttribute('aria-label',pause.title);
    if(view.notice&&view.notice!==lastNotice)announce(view.notice);
    lastNotice=view.notice;
    if(expires&&Date.now()>expires)announce('');
    const limited=run.mode==='run'&&view.profileStatus?.persistent===false;
    storageNote.hidden=!limited;if(limited)html(storageNote,escape(view.profileStatus.message));
    if(run.phase==='prep'&&!run.weapons[selectedWeapon])selectedWeapon=preferredWeapon(run);
    const signature=[key,modal,step,picking,run.history.length,run.choices[run.wave],run.scrap,view.tutorial?.step,
      world.enemies.some(e=>e.kind==='target'),run.phase==='battle'?Math.floor(run.time*10):''].join('/');
    if(signature!==dockKey){
      dockKey=signature;
      dock.dataset.phase=run.phase;
      dock.classList.toggle('upgrade-dock',picking);
      html(dock,picking?renderChoices(view,step):dockContent(view,step,selectedWeapon,help));
    }
    const trainingDone=run.mode==='training'&&(view.tutorial.complete||view.tutorial.canContinue);
    const tip=picking?null:guide.show(view);
    if(tip&&tip.id!==field.tipId)interacted();
    if(tip)tip.idle=Date.now()-idleSince>10000;
    field.render(picking?{...view,pickingUpgrade:true,paths:[],sectors:[]}:view,tip,!!modal||trainingDone||picking);
    upgrades.render(view,picking,run.wave===4&&guide.enabled&&!guide.seen('upgrade')&&run.mode==='run');
  }
  function workshopApplied(result){
    field.feedback(result);
    selectedWeapon=preferredWeapon(result.state);
  }
  return {render,play:audio.play,workshopApplied,getInput:input.getInput,clearInput:input.clear,destroy(){
    destroyed=true;audio.destroy();input.destroy();
    for(const [name,fn] of Object.entries(listeners))root.removeEventListener(name,fn);
    if(sheet.open)sheet.close();root.replaceChildren();
  }};
}
module.exports={createUI};
