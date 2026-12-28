'use strict';
const {icon,landscape}=require('./art.js');
const {button,escape,scrapMark}=require('./dom.js');
const {playerDamage}=require('../domain/battle/vehicles.js');
const {WEAPONS,CARRIER_WEAPONS}=require('../content/weapons.js');
const {formatNumber,formatTime,armorHint,workshopModel,weaponLabel,gateLabel,barricadeReport}=require('./model.js');
const {loadout}=require('./level.js');
const {BATTLE}=require('../content/vehicles.js');
const {ECONOMY,ARMOR,BLUEPRINTS}=require('../content/economy.js');
const {renderChoices,attackSummary}=require('./choices.js');
const {rescueRepair}=require('./workshop.js');
const {renderOnboarding,guideSettings}=require('./onboarding.js');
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
      <div class="experience" data-hud="experience" hidden></div>
      <div class="stat scrap">${icon('scrap')}<span>Лом</span><strong data-hud="scrap"></strong></div>
      <button class="square menu-key" type="button" data-action="pause-toggle" aria-label="Меню и пауза" title="Меню (Esc)">${icon('pause')}</button>
      <footer data-role="dock" aria-label="Управление волной"></footer>
      <div class="notice" role="status" aria-live="polite"></div>
      <div class="guide float" data-role="guide" aria-live="polite" hidden></div>
      <section class="popup" data-role="popup" role="dialog" aria-label="Действия на карте" hidden>
        <div class="popup-content"></div>
      </section>
    </section>
    <dialog data-role="sheet" aria-label="Меню игры"></dialog>
  </main>`;
}
function finalPreparation(view){
  const {run}=view,{base}=run.world,{structureDamage,tankDamage}=BATTLE.boss;
  const lethal=base.hp<=structureDamage,amount=rescueRepair(run,workshopModel(run));
  const installed=base.upgrades?.includes('base-shield');
  const options=[];
  function suggest(command,symbol,title){
    const result=view.quote(command);
    const shield=command.upgradeId==='base-shield';
    if(!result.ok||(!shield&&result.state.world.base.hp<=structureDamage))return;
    const after=shield?'Блокирует первый удар':'После тарана '+Math.ceil(result.state.world.base.hp-structureDamage)+' HP';
    const link={repair:'К ремонту',fortify:'К броне',install:'К чертежам'}[command.type];
    options.push(`<section class="defense-option">
      ${icon(symbol)}<span>${title}</span>${scrapMark(-result.cost)}
      <small>${after}</small>
      <button type="button" class="quiet" data-action="defend" data-defense="${escape(JSON.stringify(command))}"
        aria-label="${link} — ${title}">${link} ›</button></section>`);
  }
  if(lethal&&amount)suggest({type:'repair',amount},'tool',`Ремонт +${amount} HP`);
  if(lethal&&!base.fortified)suggest({type:'fortify',pointId:'base'},'armor',`Броня +${ARMOR.base.hp} HP`);
  if(lethal)for(const id of ['base-armor','base-shield']){
    if(run.upgrades.includes(id))suggest({type:'install',pointId:'base',upgradeId:id},id==='base-armor'?'armor':'shield',BLUEPRINTS[id].title);
  }
  const insufficient=!base.fortified&&run.scrap>=ARMOR.base.cost&&base.hp+ARMOR.base.hp<=structureDamage;
  const mine=run.world.mines.some(m=>m.charges>0);
  const canMine=!mine&&run.world.wrecks.some(w=>w.type==='medium'&&view.quote({type:'build',kind:'mine',wreckId:w.id}).ok);
  const missing=Math.floor(structureDamage-base.hp)+1;
  const outcome=lethal
    ?(installed?'Если щит разряжен, не хватит ':'Штаб не выдержит прямого тарана. Не хватает ')+missing+' HP.'
    :(installed?'При разряженном щите после тарана':'После тарана')+' останется '+Math.ceil(base.hp-structureDamage)+' HP.';
  return `<div class="final-prep${lethal?' danger':''}">
    <div>${icon('hq')} Штаб <b>${Math.ceil(base.hp)} HP</b></div>
    ${installed?`<div class="shield-state">${icon('shield')} Щит установлен</div><small>Готовый щит блокирует первый удар. Его может снять выстрел.</small>`:''}
    <strong>${outcome}</strong>
    ${options.join('')}
    ${insufficient?`<small>Броня +${ARMOR.base.hp} HP (таран останется смертельным)</small>`:''}
    <small>${icon('tank')} Чтобы перехватить удар с разгона, танку нужно больше ${formatNumber(playerDamage(run,tankDamage))} HP.</small>
    ${mine?`<small>${icon('mine')} Каждое минное поле остановит один таран.</small>`:canMine?`<small>${icon('mine')} Мины из среднего корпуса ${scrapMark(-ECONOMY.mine)}</small>`:''}
  </div>`;
}

function receiptLine(r){
  if(!r)return '';
  const line=(symbol,title,value,kind='')=>`<div class="receipt-line ${kind}">${icon(symbol)}<span>${title}</span><b>${value}</b></div>`;
  const facts=[line('scrap','Получено лома','+'+r.scrap,'gain')];
  if(r.spent)facts.push(line('scrap','Улучшения за уровень','−'+r.spent,'loss'));
  if(r.damage)facts.push(line('hq','Штаб','−'+Math.ceil(r.damage)+' HP','loss'));
  if(r.autoRepair)facts.push(line('tool','Ремонтная бригада','+'+r.autoRepair+' HP','gain'));
  if(r.repair)facts.push(line('tool','Запас ремонта вырос на',r.repair+' HP'));
  if(r.healed>0)facts.push(line('tank',r.revived?'Танк вернулся':'Танк','+'+formatNumber(r.healed)+' HP бесплатно','gain'));
  if(r.turrets)facts.push(line('point','Турели','−'+r.turrets,'loss'));
  if(r.barricades)facts.push(line('barricade','Баррикады','−'+r.barricades,'loss'));
  if(r.fields)facts.push(line('mine','Минные поля','−'+r.fields,'loss'));
  if(r.barricadeSlow)facts.push(`<p>${icon('barricade')} ${barricadeReport(r.barricadeSlow)}</p>`);
  for(const g of r.guns)facts.push(line(g.type,g.returned?'Вернулось с турели':'Трофей на складе',weaponLabel(g.type)));
  if(r.free)facts.push(`<p>${icon('check')} Бонус за волну — первое орудие на штаб или турель бесплатно.</p>`);
  const extra=[];
  if(r.scrap>r.payout)extra.push(line('scrap','За волну','+'+r.payout),line('scrap','За лёгкие танки','+'+(r.scrap-r.payout)));
  extra.push(line('aim','Подбито врагов',r.kills),line('tank','Потери танка',r.deaths),line('medium','Корпусов на поле',r.wrecks));
  if(r.atGate)extra.push(line('flag','Без корпуса у ворот',r.atGate));
  return `<section class="receipt"><h2>${icon('check')} Волна ${r.wave} отбита</h2>${facts.join('')}
    <h3>Статистика боя</h3>${extra.join('')}</section>`;
}

function undoLabel(entry){
  const action=entry.action;
  if(!action)return 'действие мастерской';
  const builds={mine:'установку мин',point:'стройку турели',barricade:'стройку баррикады'};
  const names={repair:'ремонт штаба',fortify:'укрепление','skip-carriers':'настройку огня',
    'scrap-weapon':'разбор орудия','scrap-wreck':'разбор корпуса',dismantle:'демонтаж',
    install:'установку улучшения',unmount:'снятие орудия',swap:'перенос орудия',build:builds[action.kind]};
  return names[action.type];
}
function undoControl(view){
  const {run}=view,last=run.history.at(-1);
  if(!last)return '';
  const delta=last.scrap-run.scrap;
  return `<button type="button" class="undo-key square" data-action="undo"
    aria-label="Отменить ${undoLabel(last)}" aria-describedby="undo-effect">${icon('undo')}
    <span class="tip" id="undo-effect"><b>Отменить ${undoLabel(last)} ${delta?scrapMark(delta):''}</b>
    ${last.action?.type==='repair'?'У штаба будет '+Math.ceil(last.world.base.hp)+' HP. ':''}
    Танк вернётся на прежнее место. ${view.chosenUpgrade?'Бонус останется.':''}</span></button>`;
}
function waveKey(view,step){
  const {run}=view,total=run.mode==='training'?3:15;
  const number=`${Math.min(run.wave,total)}/${total}`;
  if(run.phase==='battle'){
    const seconds=Math.max(0,Math.ceil(run.world.duration-run.world.waveTime-1e-8));
    const timer=run.world.duration?`${icon('clock')}<time datetime="PT${seconds}S">${formatTime(seconds)}</time>`:'';
    return `<span data-role="battle-wave">${icon('flag')} Волна ${number}${timer}</span>`;
  }
  const count=workshopModel(run).reserve.length;
  const noTarget=step==='upgrade'&&view.upgradeOffers.length&&view.upgradeOffers.every(o=>o.available===false);
  const states={
    upgrade:['show-choice','up','Выбрать бонус',noTarget?'Отмените разбор орудия, чтобы применить бонус.':'Бонус действует до конца забега.'],
    weapon:['equip-tank','tank','Вооружить танк','Поставьте орудие на танк. Без него нельзя начать бой.'],
    overflow:['open-storage','reserve','Освободить место · '+count+'/2',''],
    ready:['start-wave','play',run.wave===15?'Начать финал':'Начать волну','']
  };
  const [action,symbol,label,hint]=states[step]||states.ready;
  const a=view.attack;
  const xp=run.mode==='run'?' · +1 очко опыта за танк':'';
  const note=a?.duration?`Удержите штаб ${formatTime(a.duration)}. ${gateLabel(a.queue[0].lane)}${xp}`:
    a?.miniHp?`У мини-босса ${a.miniHp} HP`:
    run.wave===14?'Сверхтяж на 15-й волне. '+gateLabel(view.futureAttack?.queue.find(q=>q.type==='boss')?.lane):'';
  const receipt=view.receipt?`<button type="button" class="wave-number" data-action="receipt" aria-label="Итоги ${view.receipt.wave}-й волны">${icon('book')}Итоги ${view.receipt.wave}-й</button>`:'';
  return `<div class="wave-key">
    ${note?`<span class="wave-goal">${escape(note)}</span>`:''}
    <div>${receipt}<button class="primary launch${noTarget?' armed':''}" data-action="${action}" type="button">${icon(symbol)}${label}${action==='start-wave'?' <span class="counter">'+number+'</span>':''}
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
    <button type="button" class="risk-key" data-action="risk" aria-expanded="false" aria-controls="defense" title="Как защитить штаб от тарана">${icon('shield')}Таран −${BATTLE.boss.structureDamage} HP</button>
    <div id="defense" hidden>${finalPreparation(view)}</div></div>`:'';
  const lesson=run.mode==='training'?renderOnboarding(view,false):'';
  return lesson+final+undoControl(view)+waveKey(view,step);
}
function pausePanel(view){
  const training=view.run.mode==='training';
  return `<section class="pause-panel">
    <h2>${icon('pause')} Пауза</h2>
    ${/* @commander */ view.neuralCommander?'<p><strong>Нейрокомандир</strong> · отдельный прогресс</p>':''}
    <div class="mission">${escape(view.arena.name)}<span>${icon('flag')} Волна ${Math.min(view.run.wave,training?3:15)}/${training?3:15}</span></div>
    ${loadout(view.run)}
    ${button('Продолжить','resume',{className:'primary large',symbol:'play'})}
    ${training?button('Вернуться к забегу','training-exit',{className:'large',symbol:'undo'}):button('Ангар','hangar',{className:'large',symbol:'hangar'})}
    <div class="menu-grid">
    ${button('Как играть','help',{symbol:'book'})}
    ${button('Звук','sound',{symbol:'mute'})}</div>
    <div class="action-row">
    ${button('Скачать игру','download',{className:'quiet',symbol:'download'})}
    ${button('Экспорт журнала','export-journal',{className:'quiet journal',symbol:'file'})}</div>
    ${view.run.mode==='run'&&view.profileStatus?.persistent===false?`<p>${escape(view.profileStatus.message)}</p>`:''}</section>`;
}
function helpPanel(view,guided){
  const topic=(symbol,title,...paragraphs)=>`<details><summary>${icon(symbol)} ${title}</summary>${paragraphs.map(text=>`<p>${text}</p>`).join('')}</details>`;
  return `<section class="help">
    <h2 tabindex="-1" autofocus>${icon('book')} Как играть</h2>
    ${/* @commander */ view.neuralCommander?topic('aim','Нейрокомандир','Враг запоминает, где замечал вас в этой и двух прошлых волнах. Раз в три секунды он может отправить часть прикрытия прямо к штабу.','Покажитесь у одних ворот и смените фланг. Пока действует приказ, перехватите танки на пути к штабу. В новом забеге враг забудет ваши манёвры.'):''}
    <p>${view.run.mode==='training'?'Удержите штаб три волны. Результаты тренировки не повлияют на забег.':'Отбейте 15 волн и уничтожьте Сверхтяжа. Потеря штаба завершает забег.'} Подбитый танк вернётся через 4 секунды.</p>
    ${view.run.phase==='prep'?attackSummary(view.attack):''}
    <details open><summary>${icon('mouse')} Управление</summary><dl class="keys">
      <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> или стрелки</dt><dd>Движение</dd>
      <dt>${icon('mouse')} Мышь</dt><dd>Прицел</dd>
      <dt><kbd>ЛКМ</kbd> или <kbd>Пробел</kbd></dt><dd>Огонь</dd>
      <dt><kbd>Esc</kbd> или <kbd>P</kbd></dt><dd>Пауза</dd>
    </dl></details>
    ${topic('compass','Подготовка к бою',
      'Пунктир от ворот показывает маршруты врагов. Метка «×4» означает, что этим путём из ворот поедут четыре машины. «ПРОЛОМ» отмечает путь к преграде, которую враг попытается разбить.',
      'Нажмите на ворота или свой танк. Выберите врага в очереди и попробуйте выстрелить. Мишень появится в пределах дальности пушки.',
      'Нажмите на танк, штаб, корпус или постройку. Для управления с клавиатуры используйте <kbd>Tab</kbd> и <kbd>Enter</kbd>. Клавиша <kbd>Esc</kbd> вернёт на шаг назад.',
      'Наведите на ремонт, чтобы увидеть запас HP и остаток лома. Нажмите для покупки. На сенсорном экране первое касание покажет результат, второе подтвердит покупку.',
      'До начала боя можно отменить действия мастерской. Танк тоже вернётся на прежнее место. Когда всё готово, нажмите <kbd>Enter</kbd>.')}
    ${topic('reserve','Трофеи и турели',
      'Светлый ромб на башне отмечает трофейное орудие. Дайте танку выехать из ворот и подбейте его на месте будущей турели.',
      `У вражеской Теслы дальность ${formatNumber(CARRIER_WEAPONS.tesla.range)} клетки. У вашей — ${formatNumber(WEAPONS.tesla.range)}. Она пробивает колонну и оглушает при третьем попадании.`,
      'Штабу и турелям можно приказать пропускать носителей огнемёта и Теслы. По мини-боссу с пушкой они продолжат стрелять.',
      'Штаб и новые турели стреляют из штатного пулемёта. Трофейное орудие заменяет его, пока вы его не снимете.',
      'Откройте склад в штабе. Трофей попадёт туда, даже если корпус не уцелел.',
      'Поставьте орудие на танк, штаб или тяжёлый корпус. Первое орудие на штабе или турели устанавливается бесплатно. При выборе орудия белый пунктир показывает дальность огня. Зелёным отмечена зона автоогня штаба и турелей.')}
    ${topic('up','Опыт и улучшения',
      'До финала уничтоженный танк даёт 5 опыта, мини-босс — 40. В обороне на время каждый танк даёт 1 опыт. Засчитываются и победы турелей, штаба и мин. Сапёр опыта не даёт.',
      'За каждый уровень выберите одно улучшение. Заплатите ломом, чтобы сразу усилить танк или орудие. Отменить выбор нельзя. При переносе орудия его улучшения сохраняются.',
      'Чертёж можно изучить бесплатно. Между волнами установите улучшение на штаб или турель за лом. Каждая установка оплачивается отдельно. Новые баррикады и мины получают улучшения без доплаты.',
      'Попадите по врагу из трофейного орудия, чтобы открыть его в ангаре.')}
    ${topic('mine','Мины и баррикады',
      'Из среднего корпуса получатся мины или баррикада. Поверните секции ежей и проверьте проходы до покупки. За лом можно усилить броню штаба, турели и баррикады.',
      `С ${BATTLE.sapper.firstWave}-й волны враг может вызвать Сапёра, если на его пути два минных поля и в них суммарно хотя бы пять зарядов. Уничтожьте вызывающий танк до конца отсчёта. Второго вызова за волну не будет.`,
      `Жёлтый Сапёр не стреляет. За каждый снятый заряд он теряет ${BATTLE.sapper.cost} HP.`)}
    ${topic('tank','Как сражаться',
      'Отпустите огонь, чтобы пулемёт сам бил по ближайшему видимому противнику. При ручном выстреле обе башни Паука бьют по прицелу. Бирюзовая дуга показывает перезарядку второго орудия.',
      'Круг у танка показывает перезарядку. Лёгкие танки обходят с фланга. Средние прикрывают тяжёлых. Тяжёлые объезжают препятствия или идут напролом.',
      'Оранжевая полоса показывает, куда рванёт тяжёлый танк с огнемётом. Уходите вбок, он не свернёт.',
      'В бою на время держитесь до конца отсчёта. Танки выходят по шесть из одних ворот. Когда вся шестёрка выехала и осталось меньше трёх танков, за 2 с до подкрепления загорятся другие ворота. Награда за оборону — 6 лома и до трёх средних корпусов.')}
    ${topic('shield','Сверхтяж и его броня',
      'Перед Сверхтяжем выезжают шесть танков. Подкрепления идут, пока жив Сверхтяж. Его башня выбирает ваш танк, если он в пределах выстрела и виден. Во время перезарядки можно один раз за подход отвлечь Сверхтяжа на таран. Затем он снова идёт на штаб.',
      armorHint(),
      'Трещины показывают износ пластин. Пока горит зелёное кольцо, попадания из ваших орудий обходят броню и наносят двойной урон корпусу.',
      'Пунктир показывает, куда полетит снаряд, если вы отъедете. Следите, чтобы за вами не было штаба.',
      `При 900 HP Сверхтяж ставит до четырёх мин. Покиньте красную зону за 2 с, иначе потеряете ${formatNumber(playerDamage(view.run,BATTLE.boss.mineDamage))} HP.`)}
    ${topic('heavy','Как остановить таран',
      `Красная полоса показывает направление тарана. После разгона на ${String(BATTLE.boss.runUp).replace('.',',')} клетки удар снимет у штаба ${BATTLE.boss.structureDamage} HP. Каждое минное поле останавливает Сверхтяжа один раз. Дальше мины только наносят урон.`,
      `Чтобы перехватить удар, встаньте на пути Сверхтяжа. С разгона он снимет ${formatNumber(playerDamage(view.run,BATTLE.boss.tankDamage))} HP, до разгона урон меньше. Следите за прогнозом под полосой прочности Сверхтяжа. Только уцелевший танк остановит таран.`,
      'До тарана есть 1,55 с. Когда у Сверхтяжа останется 1200 HP, время сократится до 1,4 с, а при 600 HP — до 1,25 с.')}
    ${view.run.mode==='run'?`<section class="guide-settings">${guideSettings(guided)}</section>
      ${view.run.phase!=='battle'?`<section class="practice">
        ${button('Тренировка на 3 волны','training',{symbol:'aim'})}
        <p>После тренировки вернётесь к забегу.</p>
      </section>`:''}`:''}
  </section>${button('Назад к паузе','help',{className:'primary large'})}`;
}
module.exports={undoLabel,shell,dockContent,receiptLine,pausePanel,helpPanel,controlHints};
