'use strict';

const VEHICLES = {
  tracks: { id: 'tracks', label: 'Гусеницы', maxHp: 90, r: .45, speed: { road: 3.8, rough: 3.25 }, acceleration: 9, turretTurnRate: 3.2 },
  wheels: { id: 'wheels', label: 'Колёса', maxHp: 60, r: .45, speed: { road: 5.2, rough: 2.25 }, acceleration: 11, turretTurnRate: 3.2 },
  spider: { id: 'spider', label: 'Паук', maxHp: 60, r: .45, speed: { road: 3.1, rough: 3.1 }, acceleration: 8, turretTurnRate: 2.2 },
  hover: { id: 'hover', label: 'Воздушная подушка', maxHp: 58, r: .45, speed: { road: 4.6, rough: 4.6 }, acceleration: 9, braking: 7.2, turretTurnRate: 3.2 }
};

const ENEMIES = {
  sapper: { maxHp: 135, r: .45, speed: .7, weaponType: null },
  light: { maxHp: 30, r: .45, speed: 1.65, weaponType: 'cannon', damage: 9, range: 4.5, cooldown: 1.6 },
  medium: { maxHp: 65, r: .45, speed: 1.05, weaponType: 'cannon', damage: 15, range: 5.4, cooldown: 1.8, wreckHp: 45, wreckWaves: 1 },
  heavy: { maxHp: 125, r: .45, speed: .78, turretTurnRate: 1.8, weaponType: 'cannon', damage: 21, range: 5.8, cooldown: 2, wreckHp: 75, wreckWaves: 2 },
  boss: { maxHp: 1800, r: .70, speed: 1.4, turretTurnRate: 2.4, weaponType: 'cannon', damage: 14, range: 8, cooldown: 3.6 }
};

const BATTLE = {
  entrySpeed: 4,
  sprint: { warning: .6, length: 4.5, speed: 3.4, cooldown: 6 },
  sapper: { firstWave: 6, fields: 2, charges: 5, sight: 4.5, call: 2.2, delay: .2, cycle: .8, cost: 45, perLane: 1, perWave: 1 },
  respawnSeconds: 4, stuckWarningSeconds: 1.5, clearanceDelay: 2.5,
  breachWarningSeconds: .9, breachDamage: 65, breachPauseSeconds: .75,
  retargetSeconds: .22,
  boss: { warningSeconds: 1.55, pauseSeconds: 1.65, chargeSpeed: 8.5, chargeLength: 8, minimumLane: 2.2,
    tankDamage: 55, mineDamage: 20, structureDamage: 90, runUp: 1.5, turnRate: 4.6, lockSeconds: .65,
    frontalDamage: .1, sideDamage: .2, frontPlateHp: 430, plateHp: 180, pauseMultiplier: 2 }
};

function bossPlates() {
  const {frontPlateHp,plateHp}=BATTLE.boss;
  return {front:frontPlateHp,left:plateHp,right:plateHp};
}

module.exports = { VEHICLES, ENEMIES, BATTLE, bossPlates };
