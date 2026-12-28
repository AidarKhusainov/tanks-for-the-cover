const ECONOMY=Object.freeze({lightKill:1,wave:2,connection:4,barricade:1,mine:3,repairHpPerScrap:5,scrapWeapon:2,scrapWreck:Object.freeze({medium:2,heavy:3})});
const DEFENSES=Object.freeze({
  point:Object.freeze({hp:100}),
  barricade:Object.freeze({hp:190,extraPause:1.2,width:2.7,depth:1.8,speed:.4}),
  mine:Object.freeze({damage:70,charges:3,r:.85,extraPause:1.2})
});
const ARMOR=Object.freeze({
  base:Object.freeze({cost:10,hp:45}),
  field:Object.freeze({cost:6,hp:90})
});
const BLUEPRINTS=Object.freeze({
  'base-armor':{title:'Укреплённый штаб',description:'+35 к прочности штаба.',cost:7,hp:35},
  'base-repair':{title:'Ремонтная бригада',description:'После волны штаб бесплатно восстанавливает 70% потерянных за неё HP.',cost:9},
  'base-optics':{title:'Оптика штаба',description:'+15% к дальности, на 50% быстрее меняет цель.',cost:4},
  'base-shield':{title:'Щит штаба',description:'Раз в 10 с блокирует один удар по штабу, включая таран.',cost:8},
  'point-optics':{title:'Оптика турели',description:'+15% к дальности, на 50% быстрее меняет цель.',cost:4},
  'point-slow':{title:'Зыбкая земля у турели',description:'Враги движутся на 20% медленнее в радиусе огня.',cost:5,speed:.8},
  'mine-extra':{title:'Дополнительные мины',description:'У новых минных полей 4 заряда вместо 3.',cost:0},
  'mine-camo':{title:'Маскировка мин',description:'Враг замечает новое минное поле только на последнем заряде.',cost:0},
  'barrier-slow':{title:'Зыбкая земля у баррикады',description:'Враги движутся на 30% медленнее в двух клетках от центра новых баррикад.',cost:0,speed:.7,radius:2},
  'barrier-armor':{title:'Укреплённая баррикада',description:'У новой баррикады 2 слоя по 190 HP. Один удар не пробивает оба слоя.',cost:0}
});
module.exports={ECONOMY,DEFENSES,ARMOR,BLUEPRINTS};
