'use strict';
const {icon,landscape}=require('./art.js');
const {button,escape,scrapMark}=require('./dom.js');
const {formatTime,armorHint,workshopModel,weaponLabel,directionLabel,barricadeReport}=require('./model.js');
const {BATTLE}=require('../content/vehicles.js');
const {ECONOMY,ARMOR}=require('../content/economy.js');
const {renderChoices,attackSummary}=require('./choices.js');
const {repairAmount}=require('./workshop.js');
const {renderOnboarding}=require('./onboarding.js');
function controlHints({run,screen},help=false){
  if(help||screen)return '<span><kbd>Esc</kbd> Назад</span>';
  if(run.phase==='result')return '<span>Забег завершён</span>';
  if(run.paused)return '<span><kbd>Esc</kbd> Продолжить</span>';
  const action=run.phase==='prep'
    ?'<span>Выберите объект на карте</span>'
    :`<span>${icon('mouse')} Мышь — прицел</span><span><kbd>ЛКМ</kbd> / <kbd>Пробел</kbd> Огонь</span>`;
  return `<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Движение</span>
    ${action}<span><kbd>Esc</kbd> Пауза</span>`;
}

function shell(){
  return `<main class="app-shell">
    <section class="arena" aria-label="Игровое поле">${landscape()}
      <div class="board-frame">
        <canvas tabindex="0" aria-label="Поле боя. WASD или стрелки — движение, мышь — прицел, левая кнопка мыши или пробел — огонь."></canvas>
        <div class="veil" hidden></div>
        <div data-role="targets"></div>
        <div class="base-life" data-hud="base"></div>
        <div class="sr-only" data-hud="player"></div>
        <div class="respawn" hidden></div>
      </div>
      <div class="stat scrap" aria-label="Лом">${icon('scrap')}<strong data-hud="scrap"></strong></div>
      <button class="square menu-key" type="button" data-action="pause-toggle" aria-label="Меню и пауза" title="Меню · Esc">${icon('pause')}</button>
      <footer data-role="dock" aria-label="Управление волной"></footer>
      <div class="notice" role="status" aria-live="polite"></div>
      <div class="guide float" data-role="guide" aria-live="polite" hidden></div>
      <section class="popup" data-role="popup" role="dialog" aria-label="Действия на карте" hidden>
        <div class="ring"></div><div class="popup-content"></div>
      </section>
    </section>
    <dialog data-role="sheet" aria-label="Меню игры"></dialog>
  </main>`;
}
function finalPreparation(view){
  const {run}=view,{base}=run.world,{structureDamage,tankDamage,runUp}=BATTLE.boss;
  const lethal=base.hp<=structureDamage,amount=repairAmount(workshopModel(run));
  const options=[];
  function suggest(command,title){
    const result=view.quote(command);
    if(!result.ok||result.state.world.base.hp<=structureDamage)return;
    const after=Math.ceil(result.state.world.base.hp);
    options.push(`<button type="button" class="quiet" data-action="defend" data-defense="${escape(JSON.stringify(command))}">
      ${icon('shield')} Штаб · ${title} ${scrapMark(-result.cost)} → ${after} HP</button>`);
  }
  if(lethal&&amount)suggest({type:'repair',amount},`ремонт +${amount} HP`);
  if(lethal&&!base.fortified)suggest({type:'fortify',pointId:'base'},`броня +${ARMOR.base.hp} HP`);
  const repair=amount?'ремонт +'+amount+' HP':'ремонт недоступен';
  const armor=!base.fortified&&run.scrap>=ARMOR.base.cost?
    ' · броня +'+ARMOR.base.hp+' HP'+(base.hp+ARMOR.base.hp<=structureDamage?' (таран останется смертельным)':''):'';
  const mine=run.world.mines.some(m=>m.charges>0);
  const canMine=!mine&&run.world.wrecks.some(w=>w.type==='medium'&&view.quote({type:'build',kind:'mine',wreckId:w.id}).ok);
  const outcome=lethal?'штаб падёт. Нужно ещё '+(Math.floor(structureDamage-base.hp)+1)+' HP':
    'у штаба останется '+Math.ceil(base.hp-structureDamage)+' HP без другого урона';
  return `<div class="final-prep${lethal?' danger':''}">
    <small>${escape(view.attack.warning)}</small>
    <small>Штаб · ${Math.ceil(base.hp)} HP · ${repair}${armor}</small>
    <small>Разбейте пластину на лбу или борту. Эта сторона останется открытой до конца боя.</small>
    <strong>Таран с разгона ${String(runUp).replace('.',',')} кл. · −${structureDamage} HP — ${outcome}</strong>
    ${options.join(' или ')}
    <small>${mine?'Каждое минное поле остановит босса один раз. ':canMine?'Мины на пути · средний корпус '+scrapMark(-ECONOMY.mine)+'. ':''}Перехват танком — больше ${tankDamage} HP при ударе.</small></div>`;
}

function receiptLine(r){
  if(!r)return '';
  const facts=[`<strong>${icon('check')} Волна ${r.wave} отбита</strong>`,`<span>Лом ${scrapMark(r.scrap)}</span>`];
  if(r.damage)facts.push(`<span class="loss">${icon('shield')} Штаб −${Math.ceil(r.damage)} HP</span>`);
  if(r.repair)facts.push(`<span>${icon('tool')} Добавлено к платному ремонту · ${r.repair} HP</span>`);
  if(r.healed>0)facts.push(`<span>${icon('tank')} Танк${r.revived?' вернулся':''} · восстановлено +${Math.ceil(r.healed)} HP бесплатно</span>`);
  if(r.turrets)facts.push(`<span class="loss">Турели −${r.turrets}</span>`);
  if(r.barricades)facts.push(`<span class="loss">Баррикады −${r.barricades}</span>`);
  if(r.barricadeSlow)facts.push(`<span>${icon('barricade')} ${barricadeReport(r.barricadeSlow)}</span>`);
  for(const g of r.guns)facts.push(`<span>${icon(g.type)} ${g.returned?'Вернулось с турели':'Трофей'} · ${weaponLabel(g.type)} → склад</span>`);
  if(r.fields)facts.push(`<span class="loss">Минные поля −${r.fields}</span>`);
  if(r.free)facts.push('<span>Получено бесплатное подключение</span>');
  const extra=[`За волну ${scrapMark(r.payout)}`];
  if(r.scrap>r.payout)extra.push('за лёгкие танки '+scrapMark(r.scrap-r.payout));
  extra.push('Уничтожено врагов · '+r.kills,'Потери танка · '+r.deaths,'Корпусов после боя · '+r.wrecks);
  if(r.atGate)extra.push('Без корпуса у ворот · '+r.atGate);
  return `<div class="receipt">${facts.join('')}<details><summary>Подробнее</summary><div>${extra.join(' · ')}</div></details></div>`;
}

function undoLabel(entry){
  const action=entry.action;
  if(!action)return 'действие мастерской';
  const builds={mine:'установку мин',point:'стройку турели',barricade:'стройку баррикады'};
  const names={repair:'ремонт штаба',fortify:'укрепление','skip-carriers':'настройку огня',
    'scrap-weapon':'разбор орудия','scrap-wreck':'разбор корпуса',dismantle:'демонтаж',
    swap:'перенос орудия',build:builds[action.kind]};
  return names[action.type];
}
function undoControl(view){
  const {run}=view,last=run.history.at(-1);
  if(!last)return '';
  const delta=last.scrap-run.scrap;
  const kept=view.chosenUpgrade?['Бонус']:[];
  return `<button type="button" class="undo-key square" data-action="undo"
    aria-label="Отменить ${undoLabel(last)}" aria-describedby="undo-effect">${icon('undo')}
    <span class="tip" id="undo-effect">Отменить ${undoLabel(last)} ${delta?scrapMark(delta):''}
    ${last.action?.type==='repair'?'Штаб → '+Math.ceil(last.world.base.hp)+' HP. ':''}
    Вернётся и позиция танка. ${kept.length?kept.join(' и ')+' остан'+(kept.length>1?'утся':'ется')+'.':''}</span></button>`;
}
function waveKey(view,step){
  const {run}=view,total=run.mode==='training'?3:15;
  const number=`${Math.min(run.wave,total)}/${total}`;
  if(run.phase==='battle')return `<span data-role="battle-wave">${icon('flag')} Волна ${number}${run.world.duration?' · '+formatTime(Math.ceil(run.world.duration-run.world.waveTime-1e-8)):''}</span>`;
  const count=workshopModel(run).reserve.length;
  const noTarget=step==='upgrade'&&view.upgradeOffers.length&&view.upgradeOffers.every(o=>o.available===false);
  const states={
    upgrade:['show-choice','up','Выбрать бонус',noTarget?'Отмените разбор орудия, чтобы применить бонус.':'Выберите бесплатный бонус'],
    weapon:['equip-tank','tank','Вооружить танк','Установите орудие на танк'],
    overflow:['open-storage','reserve','Склад '+count+'/2','Установите в пустое место или разберите. Обмен не освободит место.'],
    ready:['start-wave','play',run.wave===15?'Начать финал':'Начать волну','']
  };
  const [action,symbol,label,hint]=states[step]||states.ready;
  const a=view.attack;
  const note=a?.duration?'Оборона · '+formatTime(a.duration)+' · '+directionLabel(a.queue[0].lane):
    a?.miniHp?'Мини-босс · '+a.miniHp+' HP':
    run.wave===14?'Босс на 15-й · '+directionLabel(view.futureAttack?.queue.find(q=>q.type==='boss')?.lane):'';
  return `<div class="wave-key">
    ${note?`<span class="wave-goal">${escape(note)}</span>`:''}
    <div>${view.receipt?`<button type="button" class="wave-number" data-action="receipt" aria-label="Волна ${number}. Итоги волны ${view.receipt.wave}" title="Итоги волны ${view.receipt.wave}">${number}</button>`:''}
    <button class="primary launch${noTarget?' armed':''}" data-action="${action}" type="button">${icon(symbol)}${label}${view.receipt?'':'<span class="counter">'+number+'</span>'}
    ${hint?`<span class="tip">${hint}</span>`:''}</button></div></div>`;
}
function dockContent(view,step,selectedWeapon,help,panel=''){
  const {run}=view;
  if(help||view.screen||run.paused)return '';
  if(run.phase==='result')return button('К итогам','results',{className:'inspect primary',symbol:'flag'});
  if(run.phase==='battle')return waveKey(view,step);
  if(run.mode==='training'&&(view.tutorial.canContinue||view.tutorial.complete||run.phase==='deployment'))
    return renderOnboarding(view);
  if(panel)return `<div class="decisions ${panel}">${renderChoices(view,panel)}</div>`;
  const final=run.wave===15?`<div class="risk ${run.world.base.hp<=BATTLE.boss.structureDamage?'lethal':''}">
    <button type="button" class="risk-key" data-action="risk" aria-expanded="false" title="Прочность штаба, ремонт и броня">Таран −${BATTLE.boss.structureDamage} ▾</button>
    <div hidden>${finalPreparation(view)}</div></div>`:'';
  return final+undoControl(view)+waveKey(view,step);
}
function pausePanel(view){
  return `<section class="pause-panel"><h2>Пауза</h2>
    ${button('Продолжить','resume',{className:'primary large',symbol:'play'})}
    ${view.run.mode==='training'?button('Вернуться к забегу','training-exit',{className:'large'}):button('Ангар','hangar',{className:'large',symbol:'hangar'})}
    <div class="menu-grid">
    ${button('Как играть','help',{symbol:'book'})}
    ${button('Звук','sound',{symbol:'mute'})}
    ${button('Скачать игру','download',{symbol:'download'})}
    ${button('Выгрузить журнал','export-journal',{symbol:'book'})}</div>
    ${view.run.mode==='run'&&view.profileStatus?.persistent===false?`<p>${escape(view.profileStatus.message)}</p>`:''}</section>`;
}
function helpPanel(view,guided){
  return `<section class="help"><span class="eyebrow">${icon('book')} Как играть</span>
    <h2>Защитите штаб</h2>
    <p>Отбейте 15 волн и победите сверхтяжа. Если ваш танк подбит, он вернётся через 4 секунды. Потеря штаба завершает забег.</p>
    ${view.run.mode==='run'?`<div class="action-row">${button(guided?'Повторить обучение':'Включить обучение','enable-guide',{symbol:'book'})}
      ${guided?button('Пропустить обучение','skip-guide',{className:'quiet'}):''}
      ${view.run.phase!=='battle'?button('Тренировка без сохранения','training',{symbol:'aim'}):''}</div>`:''}
    ${view.run.phase==='prep'?attackSummary(view.attack):''}
    <h3>В бою</h3>
    <p>WASD или стрелки — движение. Мышь — прицел. ЛКМ или пробел — огонь. Круг у танка показывает перезарядку. Пауза — Esc или P.</p>
    <p>Лёгкие обходят с фланга. Средние прикрывают тяжей. Тяжи выбирают обход или пролом. Пунктир у ворот показывает путь при подготовке. Нажмите на ворота, чтобы узнать порядок выезда.</p>
    <p>Оранжевая полоса — разгон огнемётного тяжа. Уходите вбок, он не свернёт.</p>
    <p>На волне по времени удержите штаб до нуля. Подкрепление идёт шестёрками. За выживание вы получите 6 лома и до трёх средних корпусов.</p>
    <p>Перед Сверхтяжем выезжает прикрытие. Отвлеките его на свой танк и отойдите после сигнала. При 900 HP босс ставит до четырёх мин. Покиньте красную зону за 2 с, чтобы избежать удара на 20 HP. Пунктир показывает, куда полетит снаряд, если вы отъедете. Башня может добить штаб.</p>
    <p>${armorHint()} Трещины показывают износ пластин. Пока горит зелёное кольцо, попадания из ваших орудий обходят броню и наносят двойной урон корпусу.</p>
    <p>Сначала идут шесть танков, затем Сверхтяж. Предупреждение о таране длится 1,55 с, с 1200 HP — 1,4 с, с 600 HP — 1,25 с. Красная полоса — таран. Штаб теряет ${BATTLE.boss.structureDamage} HP. Каждое минное поле останавливает сверхтяжа один раз. Повторные подрывы только наносят урон. Можно встать на пути, если у танка больше ${BATTLE.boss.tankDamage} HP. С разгоном удар снимет ${BATTLE.boss.tankDamage} HP, а погибший танк не остановит босса. Сопровождение выходит до гибели сверхтяжа.</p>
    <h3>Между волнами</h3>
    <p>Нажмите на корпус, танк, штаб, постройку или ворота. С клавиатуры используйте Tab и Enter. Наведение или фокус показывает результат. На сенсорном экране коснитесь действия для просмотра и нажмите ещё раз для подтверждения. Esc закроет меню. До старта можно отменить операции мастерской вместе с расстановкой. Состав атаки определяется автоматически. Если всё готово, Enter запускает волну.</p>
    <p>Из среднего корпуса получатся мины или баррикада. Перед покупкой поверните секции ежей и проверьте проходы. Броню штаба, турели и баррикады можно усилить за лом.</p>
    <p>С ${BATTLE.sapper.firstWave}-й волны танк может вызвать Сапёра, если видит на пути два поля с пятью зарядами в сумме или больше. Уничтожьте танк до конца отсчёта. Попытка одна на волну. Жёлтый Сапёр не стреляет и теряет ${BATTLE.sapper.cost} HP за каждый снятый заряд.</p>
    <p>Дайте носителю с золотой отделкой башни выехать из ворот. Подбейте его там, где хотите установить турель. Чтобы автоогонь не помешал, в меню турели или штаба прикажите орудию пропускать носителей. Трофей попадёт на склад даже при потере корпуса.</p>
    <p>Штаб → Склад. Поставьте трофей на танк, в штаб или на тяжёлый корпус. Первое подключение автоогня бесплатно. Зелёная область показывает зону автоогня.</p>
    <h3>Развитие</h3>
    <p>Перед волнами 4, 8 и 12 выберите бесплатное улучшение на этот забег. Выберите бонус, затем орудие на карте или на складе. Проверьте эффект и нажмите «Применить». Esc — шаг назад. Бонус к орудию переезжает вместе с ним. Попадание из трофея открывает чертёж в ангаре.</p>
    <p>${controlHints({run:{phase:view.run.phase}})}</p>
    ${button('Назад','help',{className:'primary large'})}
  </section>`;
}
module.exports={undoLabel,shell,dockContent,receiptLine,pausePanel,helpPanel,controlHints};
