'use strict';
const {icon,logo,landscape}=require('./art.js');
const {button,escape,weaponBadge}=require('./dom.js');
const {formatTime,workshopModel,weaponLabel,directionLabel}=require('./model.js');
const {BATTLE}=require('../content/vehicles.js');
const {ECONOMY,ARMOR}=require('../content/economy.js');
const {signalText}=require('./signals.js');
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
  const item=(id,label,symbol,track=false)=>`<div class="stat ${id}">${icon(symbol)}<div>
    <div class="stat-text"><span>${label}</span> <strong data-hud="${id}"></strong></div>
    ${track?`<div class="health-track" role="img" data-hud="${id}-track"></div>`:''}
  </div></div>`;
  const tool=(name,title,symbol,extra='')=>`<button class="square" type="button" data-action="${name}" title="${title}" aria-label="${title}" ${extra}>${icon(symbol)}</button>`;
  return `<main class="app-shell">
    <header class="app-header">
      <div class="brand">${logo()}<div><h1>Танчики</h1><span>Трофейная оборона</span></div></div>
      <div class="hud" aria-label="Состояние обороны">
        ${item('base','Штаб','shield',true)}${item('player','Танк','tank',true)}
        ${item('wave','Волна','flag')}${item('scrap','Лом','scrap')}
      </div>
      <nav aria-label="Меню игры">
        ${button('Ангар','hangar',{symbol:'hangar'})}
        ${tool('help','Как играть','book')}
        ${tool('sound','Включить звук','mute','aria-pressed="false"')}
        ${tool('download','Скачать игру','download')}
        ${tool('pause-toggle','Пауза (Esc)','pause')}
      </nav>
    </header>
    <section class="arena" aria-label="Игровое поле">${landscape()}
      <div class="board-frame">
        <canvas tabindex="0" aria-label="Поле боя. WASD или стрелки — движение, мышь — прицел, левая кнопка мыши или пробел — огонь."></canvas>
        <div class="board-caption">${icon('pin')}<span data-hud="arena"></span></div>
        <span class="phase" data-hud="phase"></span>
        <div class="veil" hidden></div>
        <div data-role="targets"></div>
        <div class="notice" role="status" aria-live="polite"></div>
        <div data-role="preview" hidden></div>
        <div class="guide float" data-role="guide" aria-live="polite" hidden></div>
        <section class="popup float" data-role="popup" role="dialog" aria-label="Действия на карте" hidden></section>
      </div>
    </section>
    <footer data-role="dock" aria-label="Управление"></footer>
    <small class="storage" hidden></small>
    <dialog data-role="sheet" aria-label="Меню игры"></dialog>
  </main>`;
}
function battlePanel(view){
  const {run}=view,{world}=run;
  const left=world.enemies.length+world.queue.length,boss=world.enemies.find(e=>e.type==='boss');
  const current=view.attack.queue.length;
  const warn=signalText(view);
  const urgent=warn.find(s=>/НАТИСК|ПРОЛОМ/.test(s));
  const threat=world.enemies.some(e=>e.pressure)?'За укрытием лёгкий танк потеряет вас.':
    world.enemies.some(e=>e.intent==='counter')?'Противник отвечает на огонь. Смените позицию.':
    'Защищайте штаб. Используйте стены как укрытие.';
  const equipment=workshopModel(run).mounts.filter(m=>m.weapon);
  const route=warn.find(s=>s.startsWith('Разведка'));
  const message=urgent||warn.find(s=>s!==route)||(route?'':threat);
  const legend=route?`<small>Голубой — сейчас · золотой — волна ${view.futureAttack.wave} (${[...new Set(view.futureAttack.groups.map(g=>directionLabel(g.lane)))].join(', ')})</small>`:'';
  if(boss){
    const stage=boss.stage||1;
    const label=['','Разведка боем','Охота','Штурм'][stage];
    return `<div class="boss-meter" data-stage="${stage}">
      <strong>Сверхтяж <span>${Math.ceil(boss.hp)} / ${boss.maxHp}</span></strong>
      <div role="meter" aria-label="Прочность сверхтяжа" aria-valuemin="0" aria-valuenow="${Math.ceil(boss.hp)}" aria-valuemax="${boss.maxHp}">
        <i style="width:${100*boss.hp/boss.maxHp}%"></i>
      </div>
      <small>Фаза ${stage} · ${label}</small>
    </div>
    <div class="battle-note boss-order${urgent?' alert':''}" role="status">${icon(urgent?'flag':'aim')}<span>${escape(message)}</span></div>
    <div class="escort-count">Сопровождение · ${left-1}</div>`;
  }
  return `<div class="battle-count"><strong>Врагов осталось · ${left}</strong>
      <div class="progress"><div style="width:${100*(current-left)/current}%"></div></div></div>
    <div class="battle-note${urgent?' alert':''}" role="status">${icon(urgent?'flag':'compass')}<span>${escape(message)}${legend}</span></div>
    <div class="armament">${
      equipment.map(m=>`<span>${m.title} ${weaponBadge(m.weapon)}</span>`).join('')}</div>`;
}
function inventory(run,selectedWeapon){
  const {reserve,overflow}=workshopModel(run);
  return `<div class="inventory${overflow?' overflow':''}">
    <div class="inventory-title"><strong>Резерв</strong><small>${reserve.length} / 2</small></div>
    ${reserve.map((gun,i)=>`<button type="button" class="slot ${gun.type}" data-reserve="${escape(gun.id)}"
      aria-label="Резерв ${i+1} · ${weaponLabel(gun.type)}" aria-pressed="${gun.id===selectedWeapon}" aria-haspopup="dialog">
      ${icon(gun.type)}<span>${weaponLabel(gun.type)}${gun.upgrades.length?' +'+gun.upgrades.length:''}</span></button>`).join('')}
    ${'<span class="slot vacant" aria-hidden="true">—</span>'.repeat(Math.max(0,2-reserve.length))}
  </div>`;
}
function finalPreparation(run){
  const {base}=run.world,{structureDamage,tankDamage}=BATTLE.boss;
  const lethal=base.hp<=structureDamage;
  const repair=Math.floor(Math.min(run.repairAvailable,base.maxHp-base.hp,run.scrap*ECONOMY.repairHpPerScrap));
  const options=[];
  if(repair>0 && base.hp+repair>structureDamage)options.push('ремонт +'+repair);
  if(!base.fortified && run.scrap>=ARMOR.base.cost && base.hp+ARMOR.base.hp>structureDamage)options.push('броня +'+ARMOR.base.hp);
  const mine=run.world.mines.some(m=>m.charges>0) ||
    (run.scrap>=ECONOMY.mine && run.world.wrecks.some(w=>w.type==='medium'&&w.hp>0));
  const deficit=lethal?'Нужно ещё '+(Math.floor(structureDamage-base.hp)+1)+' HP. ':'';
  const fallback=(mine?'Мины или перехват':'Перехват')+' танком (>'+tankDamage+' HP)';
  return `<div class="final-prep${lethal?' danger':''}"><strong>Таран · ${structureDamage} HP${lethal?' — штаб падёт':''}</strong>
    <small>${deficit+(lethal&&options.length?options.join(' или '):fallback)}</small></div>`;
}
function dockContent(view,step,selectedWeapon,help){
  const {run}=view;
  if(help||view.screen||run.paused||run.phase==='result')return `<div class="controls-strip">${controlHints(view,help)}</div>`;
  if(run.phase==='battle')return battlePanel(view);
  if(run.mode==='training'&&(view.tutorial.canContinue||view.tutorial.complete||run.phase==='deployment'))
    return renderOnboarding(view);
  if(run.phase==='deployment')return `<div class="objective">${icon('flag')}<div>${renderOnboarding(view)}</div></div>
    <div class="controls-strip">${controlHints(view)}</div>${button('Начать волну 1','start-wave',{className:'primary launch',symbol:'play'})}`;
  const overflow=step==='overflow';
  const lanes=[...new Set(view.attack.groups.map(g=>directionLabel(g.lane)))].join(', ');
  const scout=view.scoutChoices.find(o=>o.id===run.choices[run.wave]);
  const decision=step==='scout'||step==='upgrade';
  const play=decision?button(step==='scout'?'Выбрать отряд':'Улучшить','show-choice',{className:'primary launch',symbol:'up'}):
    button(`Начать волну ${run.wave}`,'start-wave',{className:'primary launch',disabled:overflow,symbol:'play'});
  return `${inventory(run,selectedWeapon)}
    ${run.wave===8&&!overflow?finalPreparation(run):`<div class="prep-status"><strong>${overflow?'Освободите резерв':`${icon('compass')} Атака · ${lanes}`}</strong>
      <small>${overflow?'Установите или разберите лишнее орудие':run.mode==='training'?escape(view.tutorial.text):'Нажмите на объект на карте'}</small></div>`}
    <div class="actions">
      ${scout?button('Сменить отряд','choose-scout',{className:'quiet'}):''}
      ${run.mode==='training'?button('Выйти','training-exit',{className:'quiet'}):''}
      ${button('Отменить','undo',{disabled:!run.history.length,symbol:'undo'})}
      ${play}
    </div>`;
}
function pausePanel(view){
  return `<section class="pause-panel"><span class="eyebrow">Игра на паузе</span><h2>Передышка</h2>
    ${button('Продолжить','resume',{className:'primary large',symbol:'play'})}
    ${view.run.mode==='training'?button('Завершить обучение','training-exit',{className:'secondary large'}):button('В ангар','hangar',{className:'secondary large',symbol:'hangar'})}
    <div class="action-row">${button('Скачать игру','download',{className:'quiet'})}${button('Выгрузить журнал','export-journal',{className:'quiet'})}</div>
    <p class="muted"><kbd>Esc</kbd> или <kbd>P</kbd> — продолжить.</p></section>`;
}

function helpPanel(view,guided){
  return `<section class="help"><span class="eyebrow">${icon('book')} Как играть</span>
    <h2>Защитите штаб</h2>
    <p>Отбейте восемь волн и победите сверхтяжа. Если ваш танк подбит, он вернётся через 4 секунды. Потеря штаба завершает забег.</p>
    ${view.run.mode==='run'?`<div class="action-row">${button(guided?'Повторить обучение':'Включить обучение','enable-guide',{symbol:'book'})}
      ${guided?button('Пропустить обучение','skip-guide',{className:'quiet'}):''}
      ${view.run.phase!=='battle'?button('Тренировка без сохранения','training',{symbol:'aim'}):''}</div>`:''}
    <h3>В бою</h3>
    <p>WASD или стрелки — движение. Мышь — прицел. ЛКМ или пробел — огонь. Круг у танка показывает перезарядку. Пауза — Esc или P.</p>
    <p>Лёгкие преследуют вас. Средние уклоняются и отстреливаются. Тяжёлые ломают преграды. Голубая линия показывает атаку, золотая — следующую волну.</p>
    <p>Сверхтяж сначала прощупывает оборону, затем охотится на танк и ускоряет атаки. Пунктир показывает, куда полетит снаряд, если вы отъедете. Лоб гасит 60% урона, борта — 50%. Корма открыта. В тесноте башня может стрелять по штабу. После рывка попадания из ваших орудий наносят двойной урон.</p>
    <p>Красная полоса — таран. Штаб теряет ${BATTLE.boss.structureDamage} HP. Мина прерывает рывок. Можно встать на пути, если у танка больше ${BATTLE.boss.tankDamage} HP. С разгоном удар снимет ${BATTLE.boss.tankDamage} HP, а погибший танк не остановит босса. Учитывайте огонь сопровождения.</p>
    <h3>Между волнами</h3>
    <p>Нажмите на корпус, танк, штаб, постройку или ворота. С клавиатуры используйте Tab и Enter. Наведите курсор на действие для предпросмотра. Esc закроет меню. До старта волны траты можно отменить.</p>
    <p>Из среднего корпуса получатся мины или баррикада. Броню штаба, турели и баррикады можно усилить за лом.</p>
    <p>Дайте носителю в золотой рамке выехать из ворот. Подбейте его там, где хотите установить турель. Чтобы автоогонь не помешал, в меню турели или штаба прикажите орудию пропускать носителей. Трофей попадёт в резерв даже при потере корпуса.</p>
    <p>Выберите трофей в резерве. Его можно поставить на танк, штаб или тяжёлый корпус. Первое подключение бесплатно. Зелёная область показывает зону автоогня.</p>
    <h3>Развитие</h3>
    <p>Перед волнами 4, 6 и 8 выберите бесплатное улучшение на этот забег. Выберите бонус внизу, затем орудие на карте или в резерве. Проверьте эффект и нажмите «Применить». Esc — шаг назад. Бонус к орудию переезжает вместе с ним. Попадание из трофея открывает чертёж в ангаре.</p>
    ${button('Назад к игре','help',{className:'primary large'})}
  </section>`;
}
module.exports={shell,dockContent,pausePanel,helpPanel,controlHints};
