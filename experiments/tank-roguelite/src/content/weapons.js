'use strict';

const WEAPONS = {
  cannon: { id: 'cannon', label: 'Пушка', damage: 24, range: 8, cooldown: .42, speed: 22 },
  flame: { id: 'flame', label: 'Огнемёт', damage: 13, range: 3.8, cooldown: .28, coneAngle: Math.PI / 3 },
  tesla: { id: 'tesla', label: 'Тесла', damage: 32, range: 6.5, cooldown: .95, jumpRange: 3.2, jumps: 3, jumpMultiplier: .85 }
};

const CARRIER_WEAPONS = {
  flame: { damage: 9, cooldown: .4 },
  tesla: { damage: 22, cooldown: 1.15 }
};
const UPGRADE_EFFECTS = { turret: 1.7, acceleration: 1.8, range: 1.25, openingShot: 1.6, openingRest: 2, retarget: .4, barricade: 1.5 };

module.exports = { WEAPONS, CARRIER_WEAPONS, UPGRADE_EFFECTS };
