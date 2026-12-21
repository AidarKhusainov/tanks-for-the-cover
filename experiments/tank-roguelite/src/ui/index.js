'use strict';
const {createInput}=require('./input.js');
const {ARENAS}=require('../content/arenas.js');
const {button,escape,scrapMark}=require('./dom.js');
const {icon}=require('./art.js');
const {createAudio}=require('./audio.js');
const {createGuide}=require('./onboarding.js');
const {createField}=require('./field.js');
const {undoLabel,shell,dockContent,receiptLine,pausePanel,helpPanel}=require('./layout.js');
const {workshopModel,weaponLabel,preferredWeapon,preparationNavigation,preparationStep,resultModel,reasonLabel,fieldInputActive}=require('./model.js');
const {moves,barricadeWarning}=require('./workshop.js');
const {createUpgradePicker,upgradeTargets}=require('./upgrades.js');
const {renderHangar}=require('./hangar.js');
const {renderResult}=require('./result.js');

function createUI({root,onAction,onPreview,storage}){
  const doc=root.ownerDocument,audio=createAudio(),guide=createGuide(storage);
  root.innerHTML=shell();
  const field=createField(root,onPreview),canvas=field.canvas;
  const upgrades=createUpgradePicker(root,onPreview);
  const get=selector=>root.querySelector(selector);
  const dock=get('[data-role="dock"]'),sheet=get('dialog'),notice=get('.notice');
  const pause=get('[data-action="pause-toggle"]'),area=get('.arena'),respawn=get('.respawn');
  let showingBreach=false,showReceipt=false,soundOn=false,confirmUndo=false;
  const hud={};for(const element of root.querySelectorAll('[data-hud]'))hud[element.dataset.hud]=element;
  let view,phaseKey='',dockKey='',sheetKey='',selectedWeapon='',sheetKind='';
  let hangarSelection={},retryVehicle=null,help=false,resumeAfterHelp=false;
  let expires=0,lastNotice='',destroyed=false,idleSince=Date.now(),lastChange=null;
  const navigation=preparationNavigation();
  const input=createInput({canvas,arena:()=>view?.arena||ARENAS.fork,
    active:()=>!!view&&!sheetKind&&!navigation.panel(view)&&!field.id&&fieldInputActive(view),onPause:togglePause});
  function focusBoard(){
    input.clear();canvas.focus({preventScroll:true});
    const box=canvas.getBoundingClientRect();
    if(box.top<0||box.bottom>doc.defaultView.innerHeight)canvas.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function announce(text,delta=0){
    expires=text?Date.now()+4200:0;notice.innerHTML=escape(text)+(delta?' · '+scrapMark(delta):'');
  }
  function interacted(){
    idleSince=Date.now();
  }
  function inspectMap(){
    navigation.inspect();render(view);
    const back=dock.querySelector('[data-action="show-choice"]')||dock.querySelector('[data-action="choose-scout"]');
    if(back)back.focus();else focusBoard();
  }
  function togglePause(key){
    interacted();
    if(!view)return;
    if(showingBreach){showingBreach=false;render(view);return;}
    if(showReceipt){receipt(false);return;}
    if(key==='Escape'&&get('.risk-key[aria-expanded=true]')){toggleRisk(false);return;}
    if(key==='Escape'&&confirmUndo){undoHint(false);return;}
    const details=dock.querySelector('details[open]');
    if(details&&key==='Escape'&&!field.id){details.open=false;details.querySelector('summary').focus();return;}
    if(help){toggleHelp();return;}
    if(field.id){if(key==='Escape'){field.back();return;}field.close();}
    if(view.screen==='hangar'){act('close-hangar');return;}
    if(upgrades.active&&key==='Escape'&&upgrades.back())return;
    if(navigation.panel(view)&&key==='Escape'&&!sheetKind){inspectMap();return;}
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
    if(type==='scout')navigation.inspect();
    const previous=run.history.at(-1),scrap=run.scrap;
    const command=payload.command;
    const transfer=command&&(command.type==='swap'||command.kind==='point')?moves(run,command).split('\n').filter(line=>line.includes('→')).join(' · '):'';
    const card=type==='upgrade'?view.upgradeOffers.find(o=>o.id===payload.id):null;
    const recipient=card&&payload.weaponId?upgradeTargets(run,card.id).find(t=>t.weaponId===payload.weaponId):null;
    const result=onAction(type,payload);
    if(!result.ok){announce(reasonLabel(result.reason));return;}
    if(card)announce(`${card.title} · ${recipient?.title||card.description}`);
    if(type==='undo'){
      const state=result.state;
      const bonus=view.chosenUpgrade?' · бонус остался':'';
      announce(`Отменили ${undoLabel(previous)} · штаб ${Math.ceil(state.world.base.hp)} HP · склад ${workshopModel(state).reserve.length}/2${bonus}`,state.scrap-scrap);
    }
    if(type==='workshop'){
      const changes={repair:'Штаб отремонтирован',swap:'Орудие установлено',build:'Оборона построена',dismantle:'Демонтировано',
        fortify:'Броня усилена','skip-carriers':payload.command.enabled?'Орудие пропускает носителей':'Орудие снова стреляет по всем'};
      const hp=command.type==='repair'?' · '+Math.ceil(result.state.world.base.hp)+' HP':'';
      const warning=result.warning?' · '+barricadeWarning(result.warning,true):'';
      announce(transfer||(changes[command.type]||'Разобрано')+hp+warning,result.refund-result.cost);
    }
    if(!sheetKind&&!navigation.panel(view)&&fieldInputActive(view)&&!['export-journal','download'].includes(type))focusBoard();
  }
  function click(event){
    interacted();
    const target=event.target.closest('button');
    if(!target){
      if(event.target.closest('.popup,dialog,.risk,.guide'))return;
      if(field.id){field.close();focusBoard();}
      if(confirmUndo)undoHint(false);
      if(get('.risk-key[aria-expanded=true]'))toggleRisk(false);
      return;
    }
    if(target.disabled)return;
    if(target.getAttribute('aria-disabled')==='true'){field.previewAction(target);return;}
    const data=target.dataset;
    const touch=event.pointerType==='touch';
    // Guard the second tap even if the first replaced the control under it.
    if(lastChange&&event.detail&&event.timeStamp-lastChange.time<420&&
      Math.hypot(event.clientX-lastChange.x,event.clientY-lastChange.y)<16)return;
    if(data.command&&touch&&field.armTouch(target))return;
    if(data.action==='undo'&&touch&&!confirmUndo){undoHint(true);return;}
    if(confirmUndo)undoHint(false);
    if(data.branch){field.enter(data.branch,undefined,undefined,event.detail===0);return;}
    if(data.reserve){field.enter('reserve',data.reserve,undefined,event.detail===0);return;}
    if(data.action==='place-weapon'){field.enter('place',undefined,undefined,event.detail===0);return;}
    if(data.action==='risk'){toggleRisk(target.getAttribute('aria-expanded')!=='true');return;}
    if(get('.risk-key[aria-expanded=true]'))toggleRisk(false);
    if(data.command||data.scout||data.upgrade||data.upgradeTarget||['undo','apply-upgrade','start-wave'].includes(data.action))
      lastChange={time:event.timeStamp,x:event.clientX,y:event.clientY};
    if(data.action==='defend'){
      navigation.inspect();render(view);
      const base=get('[data-object="base"]');
      if(base){
        const chosen=JSON.parse(data.defense);
        field.open('base',selectedWeapon,base,false,chosen.type==='repair'?'repair':'');
        const action=[...root.querySelectorAll('[data-command]:enabled:not([aria-disabled=true])')].find(el=>el.dataset.command===data.defense);
        action?.scrollIntoView({block:'nearest'});
        action?.focus();
      }
      return;
    }
    if(upgrades.active&&upgrades.click(target,event.detail===0,act))return;
    if(data.object){
      input.clear();
      if(field.tipId)guide.dismiss(data.object);
      if(field.trigger===target&&!field.placing){field.close();focusBoard();return;}
      field.open(data.object,selectedWeapon,target,event.detail===0);
      return;
    }
    if(data.command){act('workshop',{command:JSON.parse(data.command)});return;}
    if(data.scout){act('scout',{id:data.scout});return;}
    switch(data.action){
      case 'close-popup':field.back(event.detail===0);break;
      case 'breach':showingBreach=true;render(view);get('[data-action="results"]').focus();break;
      case 'results':showingBreach=false;render(view);break;
      case 'receipt':receipt(true);break;
      case 'close-receipt':receipt(false);break;
      case 'open-storage':
      case 'equip-tank': {
        const base=data.action==='open-storage',id=base?'base':'player';
        input.clear();field.open(id,selectedWeapon,get('[data-object="'+id+'"]'),true,base?'storage':'equipment');
        break;
      }
      case 'skip-guide':
      case 'enable-guide':
        if(data.action==='skip-guide')guide.skip();else guide.restart();
        if(help)toggleHelp();else render(view);
        if(view.run.paused)act('resume');
        if(!sheetKind&&!upgrades.active)focusBoard();
        break;
      case 'dismiss-guide':guide.dismiss();render(view);focusBoard();break;
      case 'help': toggleHelp();break;
      case 'training':if(help)toggleHelp();if(view.run.paused&&!view.screen)act('resume');act('training');break;
      case 'sound': {
        soundOn=audio.toggle();updateSound();
        break;
      }
      case 'pause-toggle':field.close();togglePause();break;
      case 'show-choice':navigation.reset();render(view);break;
      case 'inspect':inspectMap();break;
      case 'choose-scout':navigation.scout();render(view);break;
      case 'new-run': act('hangar');break;
      default:if(data.action)act(data.action);
    }
  }
  function toggleRisk(open){
    field.close();
    const key=get('.risk-key');
    key.setAttribute('aria-expanded',String(open));key.nextElementSibling.hidden=!open;
    if(!open)key.focus({preventScroll:true});
  }
  function undoHint(show){
    confirmUndo=show;get('.undo-key')?.classList.toggle('armed',show);
  }
  function receipt(open){
    field.close();showReceipt=open;render(view);
    if(!open)get('[data-action="receipt"]')?.focus({preventScroll:true});
  }
  function updateSound(){
    const el=sheet.querySelector('[data-action="sound"]');
    if(!el)return;
    el.hidden=!globalThis.AudioContext;
    el.innerHTML=icon(soundOn?'sound':'mute')+(soundOn?'Звук вкл.':'Звук выкл.');
    el.setAttribute('aria-pressed',String(soundOn));
  }
  function hover(event){
    const target=event.target;
    if(upgrades.active){upgrades.hover(target);return;}
    field.setHover(target.closest('[data-object]')?.dataset.object||'');
    const el=target.closest('[data-command],.ring button');
    if(el)field.previewAction(el);
  }
  function leave(event){
    if(upgrades.active){upgrades.hover(event.relatedTarget);return;}
    if(!event.relatedTarget?.closest?.('[data-command],.ring button')&&event.pointerType!=='touch')field.clearPreview();
    if(!event.relatedTarget?.closest?.('[data-object]'))field.setHover('');
  }
  function change(event){
    const el=event.target;
    if(['barricade-orientation','barricade-distribution'].includes(el.dataset.role)){
      field.changeBarricade();return;
    }
    if(el.dataset.role==='weapon-select'){
      field.changeWeapon(el.value);return;
    }
    if(el.name==='arena')hangarSelection.arenaId=el.value;
    if(el.name==='vehicle')hangarSelection.vehicle=el.value;
    if(el.dataset.role==='hangar-weapon')hangarSelection.weaponType=el.value;
    if(el.dataset.role==='retry-vehicle')retryVehicle=el.value;
    render(view);
  }
  const listeners={click,pointerover:hover,focusin:hover,pointerout:leave,focusout:leave,change,
    keydown(event){
      interacted();
      if(event.repeat&&event.target.tagName==='BUTTON'&&['Enter','Space'].includes(event.code))event.preventDefault();
      upgrades.keydown(event);
    },pointerdown:interacted};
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
      case 'receipt':content=receiptLine(view.receipt)+button('К карте','close-receipt',{className:'primary large'});break;
      case 'pause':content=pausePanel(view);break;
    }
    sheet.dataset.screen=kind;sheet.innerHTML=content;updateSound();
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
  function health(world){
    const {base,player}=world;
    html(hud.base,Math.ceil(base.hp)+' HP');
    hud.base.setAttribute('aria-label','Штаб '+Math.ceil(base.hp)+' из '+base.maxHp);
    html(hud.player,'Танк '+Math.ceil(player.hp)+' из '+player.maxHp);
    respawn.hidden=player.alive;
    if(!player.alive)html(respawn,icon('tank')+' '+(player.respawn>0?Math.ceil(player.respawn):'…'));
  }
  function render(next){
    if(destroyed)return;
    if(view?.arena!==next.arena)area.style.setProperty('--board-ratio',next.arena.width/next.arena.height);
    view=next;
    const {run,screen}=view,world=run.world;
    const key=[run.id,run.mode,run.phase,run.wave].join('/');
    if(key!==phaseKey){
      phaseKey=key;navigation.inspect();retryVehicle=null;showReceipt=false;showingBreach=false;confirmUndo=false;
      selectedWeapon=run.phase==='prep'?preferredWeapon(run):'';
      interacted();input.clear();field.close();announce('');
      if(run.phase==='prep'&&view.receipt){
        const r=view.receipt;
        const summary=['Волна '+r.wave+' отбита'];
        if(r.guns.length)summary.push(r.guns.map(g=>weaponLabel(g.type)).join(', ')+' → склад');
        if(r.turrets)summary.push('Турели −'+r.turrets);
        if(r.damage)summary.push('Штаб −'+Math.ceil(r.damage)+' HP');
        announce(summary.join(' · '),r.scrap);
        if(!doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches)
          hud.scrap.parentElement.animate?.([{scale:'1.2'},{scale:'1'}],{duration:420});
      }
    }
    const step=run.phase==='prep'?preparationStep(view):'';
    const modal=showReceipt?'receipt':help?'help':screen||(run.phase==='result'&&!showingBreach?'result':run.paused?'pause':'');
    const panel=modal?'':navigation.panel(view);
    const picking=panel==='upgrade';
    updateSheet(modal);
    health(world);
    if(area.dataset.phase!==run.phase)area.dataset.phase=run.phase;
    if(area.dataset.panel!==panel)area.dataset.panel=panel;
    html(hud.scrap,String(run.scrap));
    pause.hidden=run.phase==='result';
    pause.disabled=!!modal;
    if(view.notice&&view.notice!==lastNotice&&run.phase!=='battle'&&!view.receipt)announce(view.notice);
    lastNotice=view.notice;
    if(expires&&Date.now()>expires)announce('');
    if(run.phase==='prep'&&!run.weapons[selectedWeapon])selectedWeapon=preferredWeapon(run);
    const signature=[key,modal,step,panel,run.history.length,run.choices[run.wave],run.scrap,view.tutorial?.step,
      world.enemies.some(e=>e.kind==='target'),run.upgradeChosen].join('/');
    if(signature!==dockKey){
      dockKey=signature;
      dock.dataset.phase=run.phase;
      dock.classList.toggle('upgrade-dock',picking);
      dock.classList.toggle('preparing',!modal&&run.phase==='prep');
      html(dock,modal?'':dockContent(view,step,selectedWeapon,help,panel));
      if(panel==='scout')(dock.querySelector('[data-scout][aria-pressed=true]')||dock.querySelector('[data-scout]'))?.focus();
    }
    const trainingDone=run.mode==='training'&&(view.tutorial.complete||view.tutorial.canContinue);
    const tip=panel||modal?null:guide.show(view);
    if(tip&&tip.id!==field.tipId)interacted();
    if(tip)tip.idle=Date.now()-idleSince>10000;
    field.render(picking?{...view,pickingUpgrade:true,sectors:[]}:view,tip,!!modal||trainingDone||!!panel);
    upgrades.render(view,picking,run.wave===4&&guide.enabled&&!guide.seen('upgrade')&&run.mode==='run');
  }
  function workshopApplied(result){
    field.feedback(result);
    selectedWeapon=preferredWeapon(result.state);
  }
  return {render,play(events){audio.play(events);field.loot(events);},workshopApplied,getInput:input.getInput,clearInput:input.clear,destroy(){
    destroyed=true;audio.destroy();input.destroy();
    for(const [name,fn] of Object.entries(listeners))root.removeEventListener(name,fn);
    if(sheet.open)sheet.close();root.replaceChildren();
  }};
}
module.exports={createUI};
