'use strict';

const WEAPONS = {
  mg: { id: 'mg', label: 'Пулемёт', damage: 4, range: 5.5, cooldown: .1, speed: 30, pellets: 1 },
  cannon: { id: 'cannon', label: 'Пушка', damage: 24, range: 8, cooldown: .42, speed: 22 },
  flame: { id: 'flame', label: 'Огнемёт', damage: 10, range: 3.8, cooldown: .28, coneAngle: Math.PI / 3, burnTicks: 3 },
  tesla: { id: 'tesla', label: 'Тесла', damage: 20, range: 6.5, cooldown: .45, coneAngle: Math.PI / 5, capacity: 3, reload: 1 }
};

// A carrier keeps its original attack until its weapon is salvaged.
const CARRIER_WEAPONS = {
  flame: { id:'flame', damage: 9, cooldown: .4, range: 3.8, coneAngle: Math.PI / 3 },
  tesla: { id:'tesla', damage: 22, cooldown: 1.15, range: 6.5, jumpRange: 3.2, jumps: 3, jumpMultiplier: .85 }
};
const UPGRADE_EFFECTS = { turret: 1.7, acceleration: 1.8, range: 1.25, openingShot: 1.6, openingRest: 2, retarget: .4, barricade: 1.5 };

module.exports = { WEAPONS, CARRIER_WEAPONS, UPGRADE_EFFECTS };
