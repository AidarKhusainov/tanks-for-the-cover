'use strict';
const {levelPanel,battleStatus}=require('./level.js');
const {weaponAvailable}=require('../domain/profile.js');
const {createInput,DOUBLE_PRESS_MS}=require('./input.js');
const {ARENAS}=require('../content/arenas.js');
const {button,escape,scrapMark}=require('./dom.js');
const {icon}=require('./art.js');
const {createAudio}=require('./audio.js');
const {createGuide,guideSettings}=require('./onboarding.js');
const {createField}=require('./field.js');
const {undoLabel,shell,dockContent,receiptLine,pausePanel,helpPanel}=require('./layout.js');
const {formatNumber,weaponLabel,preferredWeapon,preparationNavigation,preparationStep,resultModel,reasonLabel,fieldInputActive}=require('./model.js');
const {barricadeWarning}=require('./workshop.js');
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
  let hangarSelection={},retryVehicle=null,help=false;
  let levelReadyAt=0,levelPress=null;
  let expires=0,lastNotice='',destroyed=false,lastChange=null;
  const navigation=preparationNavigation();
  const input=createInput({canvas,arena:()=>view?.arena||ARENAS.fork,
    active:()=>!!view&&!sheetKind&&!navigation.panel(view)&&!field.id&&fieldInputActive(view)&&!riskOpen(),onPause:togglePause,onStart(){
      if(!view.launch.ok)return false;
      act('start-wave');return true;
    }});
  function focusBoard(){
    input.clear();canvas.focus({preventScroll:true});
    const box=canvas.getBoundingClientRect();
    if(box.top<0||box.bottom>doc.defaultView.innerHeight)canvas.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function announce(text,delta=0){
    expires=text?Date.now()+4200:0;notice.innerHTML=escape(text)+(delta?' '+scrapMark(delta):'');
  }
  function inspectMap(){
    navigation.inspect();render(view);
    const back=dock.querySelector('[data-action="show-choice"]');
    if(back)back.focus();else focusBoard();
  }
  function togglePause(key){
    if(!view||view.run.levelOffers)return;
    if(showingBreach){showingBreach=false;render(view);return;}
    if(showReceipt){receipt(false);return;}
    if(key==='Escape'&&riskOpen()){toggleRisk(false);return;}
    if(key==='Escape'&&confirmUndo){undoHint(false);return;}
    const details=dock.querySelector('details[open]');
    if(details&&key==='Escape'&&!field.id){
      details.open=false;
      if(details.closest('.lesson-goal'))focusBoard();
      else details.querySelector('summary').focus();
      return;
    }
    if(help){toggleHelp();return;}
    if(field.id){if(key==='Escape'){field.back();return;}field.close();}
    if(view.screen==='hangar'){act('close-hangar');return;}
    if(upgrades.active&&key==='Escape'&&upgrades.back())return;
    if(navigation.panel(view)&&key==='Escape'&&!sheetKind){inspectMap();return;}
    if(field.tipId&&key==='Escape'){guide.dismiss();render(view);focusBoard();return;}
    if(view.run.phase!=='result')act(view.run.paused?'resume':'pause');
  }
  function toggleHelp(){
    help=!help;
    if(help&&!view.run.paused)act('pause');else render(view);
  }
  function act(type,payload={}){
    input.clear();
    const run=view.run;
    if(type==='hangar'){
      const weapon=run.weapons[run.world.player.weaponId]?.type;
      const second=run.weapons[run.world.player.secondaryWeaponId]?.type;
      hangarSelection={arenaId:run.arenaId,vehicle:run.vehicle,weaponType:weaponAvailable(view.profile,weapon)?weapon:'cannon',
        secondaryWeaponType:weaponAvailable(view.profile,second)?second:'mg'};
    }
    if(type==='start-run')payload=hangarSelection;
    if(type==='retry')payload={vehicle:retryVehicle||resultModel(view).retryVehicle};
    const previous=run.history.at(-1),scrap=run.scrap;
    const command=payload.command;
    const card=type==='upgrade'?view.upgradeOffers.find(o=>o.id===payload.id):null;
    const recipient=card&&payload.weaponId?upgradeTargets(run,card.id).find(t=>t.weaponId===payload.weaponId):null;
    const result=onAction(type,payload);
    if(!result.ok){announce(reasonLabel(result.reason));return;}
    if(card)announce(recipient?`${card.title} (${recipient.title})`:card.title);
    if(type==='undo'){
      const state=result.state;
      const bonus=view.chosenUpgrade?' Бонус сохранён.':'';
      announce(`Отменено — ${undoLabel(previous)}.${bonus}`,state.scrap-scrap);
    }
    if(type==='workshop'){
      const changes={install:'Улучшение установлено',unmount:'Штатный пулемёт возвращён',repair:'Штаб отремонтирован',swap:'Орудие установлено',
        build:({mine:'Мины',barricade:'Баррикада',point:'Турель'})[command.kind]||'Оборона построена',dismantle:'Демонтировано',
        fortify:'Броня усилена','skip-carriers':payload.command.enabled?'Орудие пропускает носителей':'Орудие снова стреляет по всем'};
      const mount=command.type==='swap'?command.target.kind:command.kind;
      const where={tank:'на танке',secondary:'на второй башне',base:'в штабе',point:'на турели'}[mount];
      const transfer=where&&command.weaponId?weaponLabel(result.state.weapons[command.weaponId].type)+' '+where:'';
      const hp=command.type==='repair'?' (+'+command.amount+' HP)':'';
      const warning=result.warning?'. '+barricadeWarning(result.warning,true):'';
      announce(transfer||(changes[command.type]||'Разобрано')+hp+warning,result.refund-result.cost);
    }
    if(!field.id&&!sheetKind&&!navigation.panel(view)&&fieldInputActive(view)&&!['export-journal','download'].includes(type))focusBoard();
    return true;
  }
  function click(event){
    const target=event.target.closest('button');
    if(!target){
      if(event.target.closest('.popup,dialog,.risk,.guide'))return;
      if(field.id){field.close();focusBoard();}
      if(confirmUndo)undoHint(false);
      if(riskOpen())toggleRisk(false);
      return;
    }
    if(target.disabled)return;
    if(target.getAttribute('aria-disabled')==='true'){field.previewAction(target);return;}
    const data=target.dataset;
    const touch=event.pointerType==='touch';
    // Guard the second tap even if the first replaced the control under it.
    if(lastChange&&event.detail&&event.timeStamp-lastChange.time<DOUBLE_PRESS_MS&&
      Math.hypot(event.clientX-lastChange.x,event.clientY-lastChange.y)<16)return;
    if(data.levelCard!=null){
      // A shot in progress must never select a card under the cursor.
      if(event.detail&&target!==levelPress)return;
      levelPress=null;
      const card=view.run.levelOffers?.[Number(data.levelCard)];
      if(card&&act('level-upgrade',card)){
        lastChange={time:event.timeStamp,x:event.clientX,y:event.clientY};
        input.afterWorkshop(event);
      }
      return;
    }
    if(data.pickWeapon){field.changeWeapon(data.pickWeapon,event.detail===0);return;}
    if(data.trialIndex!=null){field.selectTrial(target);return;}
    if(data.trialLane){field.changeLane(data.trialLane,event.detail===0);return;}
    if(data.trialSlot){field.changeSlot(data.trialSlot);return;}
    if(data.trialFire!=null){field.fireTrial();return;}
    if(data.command&&touch&&!target.hasAttribute('data-equip-apply')&&field.armTouch(target))return;
    if(data.action==='undo'&&touch&&!confirmUndo){undoHint(true);return;}
    if(confirmUndo)undoHint(false);
    if(data.branch){
      const mount=target.closest('.trial-dock')?'player':undefined;
      field.enter(data.branch,undefined,mount,event.detail===0);
      return;
    }
    if(data.reserve){field.enter('reserve',data.reserve,undefined,event.detail===0);return;}
    if(data.action==='place-weapon'){field.enter('place',undefined,undefined,event.detail===0);return;}
    if(data.action==='risk'){toggleRisk(target.getAttribute('aria-expanded')!=='true');return;}
    if(riskOpen())toggleRisk(false);
    if(data.command||data.action==='undo-health'||data.upgrade||data.upgradeTarget||['undo','apply-upgrade','start-wave'].includes(data.action))
      lastChange={time:event.timeStamp,x:event.clientX,y:event.clientY};
    if(data.action==='undo-health'||data.command&&target.closest('[data-health-actions]')){
      field.applyHealth(act,target);return;
    }
    if(data.action==='defend'){
      navigation.inspect();render(view);
      const base=get('[data-object="base"]');
      if(base){
        field.open('base',selectedWeapon,base,false,JSON.parse(data.defense).type==='install'?'blueprints':'');
        const action=[...root.querySelectorAll('[data-command]:enabled:not([aria-disabled=true])')].find(el=>el.dataset.command===data.defense);
        if(action){field.focusInside(action);field.previewAction(action);}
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
    if(data.command){
      if(act('workshop',{command:JSON.parse(data.command)}))input.afterWorkshop(event);
      return;
    }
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
        if(help){
          const settings=sheet.querySelector('.guide-settings');
          settings.innerHTML=guideSettings(guide.enabled,data.action==='enable-guide');
          settings.querySelector('button').focus();
        }else{
          render(view);
          if(!sheetKind&&!upgrades.active)focusBoard();
        }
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
      case 'new-run': act('hangar');break;
      default:if(data.action)act(data.action);
    }
  }
  function riskOpen(){
    return view.run.phase==='prep'&&view.run.wave===15&&dock.querySelector('.risk-key[aria-expanded=true]');
  }
  function toggleRisk(open){
    input.clear();field.close();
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
    // Rebuilding the dock under a stationary mouse generates a fresh
    // pointerover. Leave the receipt visible until the next intention.
    if(event.type==='pointerover'&&lastChange&&target.closest('[data-health-actions]')&&
      Math.hypot(event.clientX-lastChange.x,event.clientY-lastChange.y)<2&&event.timeStamp-lastChange.time<480)return;
    if(upgrades.active){upgrades.hover(target);return;}
    field.setHover(target.closest('[data-object]')?.dataset.object||'');
    const el=target.closest('[data-command],[data-preview-command]');
    if(el)field.previewAction(el);
  }
  function leave(event){
    if(upgrades.active){upgrades.hover(event.relatedTarget);return;}
    // A hidden risk shortcut can emit pointerout after focus moved to a repair.
    const leavingAction=event.target.closest('[data-command],[data-preview-command]');
    if(leavingAction&&!event.relatedTarget?.closest?.('[data-command]:enabled,[data-preview-command]:enabled')&&event.pointerType!=='touch')field.clearPreview();
    if(!event.relatedTarget?.closest?.('[data-object]'))field.setHover('');
  }
  function change(event){
    const el=event.target;
    if(['barricade-orientation','barricade-distribution'].includes(el.dataset.role)){
      field.changeBarricade();return;
    }
    if(el.name==='arena')hangarSelection.arenaId=el.value;
    if(el.name==='vehicle')hangarSelection.vehicle=el.value;
    if(el.name==='hangar-secondary')hangarSelection.secondaryWeaponType=el.value;
    if(el.name==='hangar-weapon')hangarSelection.weaponType=el.value;
    if(el.dataset.role==='retry-vehicle')retryVehicle=el.value;
    render(view);
  }
  const listeners={click,
    pointerdown(event){
      levelPress=event.timeStamp>=levelReadyAt?event.target.closest('[data-level-card]'):null;
    },
    pointerover:hover,focusin:hover,pointerout:leave,focusout:leave,change,
    keydown(event){
      if(event.repeat&&event.target.tagName==='BUTTON'&&['Enter','Space'].includes(event.code))event.preventDefault();
      field.tab(event);
      upgrades.keydown(event);
    }};
  for(const [name,fn] of Object.entries(listeners))root.addEventListener(name,fn);
  sheet.addEventListener('cancel',e=>{e.preventDefault();togglePause('Escape');});

  function updateSheet(kind){
    const facilitator=view.run.mode==='diagnostic';
    const previous=sheetKind;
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
    const scroll=(sheet.querySelector('.hangar-scroll')||sheet).scrollTop;
    let content='';
    switch(kind){
      case 'level':content=levelPanel(view.run);break;
      case 'help':content=helpPanel(view,guide.enabled);break;
      case 'hangar':content=renderHangar(view,hangarSelection)+button(['battle','prep'].includes(view.run.phase)?'Завершить забег и начать новый':'Начать новый забег','start-run',{className:'primary large'})+button('Назад','close-hangar',{className:'quiet large'});break;
      case 'result':content=renderResult(view,retryVehicle);break;
      case 'receipt':content=receiptLine(view.receipt)+button('К карте','close-receipt',{className:'primary large'});break;
      case 'pause':content=pausePanel(view);break;
    }
    const recordsOpen=kind==='hangar'&&sheet.querySelector('.hangar details[open]');
    sheet.setAttribute('aria-label',kind==='level'?'Выберите улучшение':'Меню игры');
    sheet.dataset.screen=kind;sheet.innerHTML=content;updateSound();
    if(recordsOpen)sheet.querySelector('.hangar details').open=true;
    if(!sheet.open){
      if(facilitator){
        // The facilitator must still be able to export a paused scene or switch it.
        for(const el of root.querySelectorAll('header,.arena,footer'))el.inert=true;
        sheet.show();
      }else sheet.showModal();
    }
    if(kind==='level'){
      levelReadyAt=doc.defaultView.performance.now()+350;
      levelPress=null;
      sheet.querySelector('h2').focus({preventScroll:true});sheet.scrollTop=0;return;}
    if(kind==='help'){
      sheet.querySelector('.help').scrollTop=0;
      sheet.querySelector('h2').focus({preventScroll:true});
      return;
    }
    if(previous==='help'&&kind==='pause'){
      sheet.querySelector('[data-action="help"]').focus();
      return;
    }
    const replacement=role?sheet.querySelector(`[data-role="${role}"]`):name?sheet.querySelector(`input[name="${name}"]:checked`):null;
    (replacement||sheet.querySelector('button:enabled,input:checked,select'))?.focus({preventScroll:true});
    (sheet.querySelector('.hangar-scroll')||sheet).scrollTop=replacement?scroll:0;
  }
  function html(el,value){
    if(el._last===value)return;
    el.innerHTML=value;el._last=value;
  }
  function health(world){
    const {base,player}=world;
    html(hud.base,Math.ceil(base.hp)+' HP');
    hud.base.setAttribute('aria-label','Штаб '+Math.ceil(base.hp)+' из '+base.maxHp);
    html(hud.player,'Танк '+formatNumber(player.hp)+' из '+player.maxHp);
    respawn.hidden=player.alive;
    if(!player.alive)html(respawn,icon('tank')+' '+(player.respawn>0?Math.ceil(player.respawn):'…'));
  }
  function render(next){
    if(destroyed)return;
    if(view?.arena!==next.arena){
      const {width,height,base,playerStart}=next.arena;
      area.dataset.arena=next.arena.id;
      area.style.setProperty('--board-ratio',width/height);
      hud.base.style.left=100*base.x/width+'%';
      hud.base.style.top=100*(base.y+base.h/2+.45)/height+'%';
      respawn.style.left=100*playerStart.x/width+'%';
      respawn.style.top=100*playerStart.y/height+'%';
    }
    view=next;
    const {run,screen}=view,world=run.world;
    const key=[run.id,run.mode,run.phase,run.wave].join('/');
    if(key!==phaseKey){
      phaseKey=key;navigation.inspect();retryVehicle=null;showReceipt=false;showingBreach=false;confirmUndo=false;
      selectedWeapon=run.phase==='prep'?preferredWeapon(run):'';
      input.clear();field.close();announce('');
      if(run.phase==='prep'&&view.receipt){
        const r=view.receipt;
        const summary=['Волна '+r.wave+' отбита'];
        if(r.guns.length)summary.push(r.guns.map(g=>weaponLabel(g.type)).join(', ')+' на складе');
        if(r.turrets)summary.push('Турели −'+r.turrets);
        if(r.damage)summary.push('Штаб −'+Math.ceil(r.damage)+' HP');
        announce(summary.join('. '),r.scrap);
        if(!doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches)
          hud.scrap.parentElement.animate?.([{scale:'1.2'},{scale:'1'}],{duration:420});
      }
    }
    const step=run.phase==='prep'?preparationStep(view):'';
    const modal=run.levelOffers?'level':showReceipt?'receipt':help?'help':screen||(run.phase==='result'&&!showingBreach?'result':run.paused?'pause':'');
    const panel=modal?'':navigation.panel(view);
    const picking=panel==='upgrade';
    updateSheet(modal);
    health(world);
    if(area.dataset.phase!==run.phase)area.dataset.phase=run.phase;
    if(area.dataset.panel!==panel)area.dataset.panel=panel;
    html(hud.scrap,String(run.scrap));
    const showStatus=run.phase==='battle'||run.phase==='prep'&&run.wave<15;
    const status=showStatus&&!modal?battleStatus(run):'';
    hud.experience.hidden=!status;
    if(status)html(hud.experience,status);
    pause.hidden=run.phase==='result';
    pause.disabled=!!modal;
    if(view.notice&&view.notice!==lastNotice&&run.phase!=='battle'&&!view.receipt)announce(view.notice);
    lastNotice=view.notice;
    if(expires&&Date.now()>expires)announce('');
    if(run.phase==='prep'&&!run.weapons[selectedWeapon])selectedWeapon=preferredWeapon(run);
    const signature=[key,modal,step,panel,run.history.length,world.duration?Math.ceil(world.duration-world.waveTime-1e-8):'',run.scrap,view.tutorial?.step,
      world.enemies.some(e=>e.kind==='target'),run.upgradeChosen].join('/');
    if(signature!==dockKey){
      dockKey=signature;
      dock.dataset.phase=run.phase;
      dock.classList.toggle('upgrade-dock',picking);
      dock.classList.toggle('preparing',!modal&&run.phase==='prep');
      html(dock,modal?'':dockContent(view,step,selectedWeapon,help,panel));
    }
    const trainingDone=run.mode==='training'&&(view.tutorial.complete||view.tutorial.canContinue);
    const tip=panel||modal||riskOpen()?null:guide.show(view);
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
