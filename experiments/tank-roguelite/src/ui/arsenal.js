'use strict';

const { circle, block } = require('./sprites.js');
const { weaponStats } = require('../domain/battle/weapons.js');

function drawTracer(c, shot) {
  const offset = shot.offset || 0;
  const x = shot.x - shot.dy * offset, y = shot.y + shot.dx * offset;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x - shot.dx * .46, y - shot.dy * .46);
  c.lineWidth = .13;
  c.strokeStyle = '#244777';
  c.stroke();
  c.lineWidth = .072;
  c.strokeStyle = '#80efff';
  c.stroke();
  circle(c, x, y, .065, '#fffde2');
}

function ember(c, x, y, height) {
  c.beginPath();
  c.moveTo(x - .11, y);
  c.lineTo(x + .035, y - height);
  c.lineTo(x + .11, y);
  c.closePath();
  c.strokeStyle = '#b72911';
  c.lineWidth = .057;
  c.stroke();
  c.fillStyle = '#ff9b17';
  c.fill();
  circle(c, x, y - .055, .06, '#fff48f');
}

function drawNapalm(c, run) {
  const { napalm, time } = run.world;
  if (!napalm?.length) return;
  for (const patch of napalm) {
    c.save();
    c.globalAlpha = Math.min(1, patch.ttl * 1.7);
    c.beginPath();
    c.moveTo(patch.x, patch.y);
    for (const [i, length] of patch.lengths.entries()) {
      const angle = patch.angle + patch.coneAngle * (i / (patch.lengths.length - 1) - .5);
      c.lineTo(patch.x + Math.cos(angle) * length, patch.y + Math.sin(angle) * length);
    }
    c.closePath();
    c.fillStyle = '#dd32102e';
    c.fill();
    for (let i = 2; i < patch.lengths.length; i += 4) {
      const angle = patch.angle + patch.coneAngle * (i / (patch.lengths.length - 1) - .5);
      const d = patch.lengths[i] * (.69 + Math.sin(i) * .19);
      if (d < .48) continue;
      ember(c, patch.x + Math.cos(angle) * d, patch.y + Math.sin(angle) * d, .27 + .08 * Math.sin(time * 18 + i));
    }
    c.restore();
  }
}

function shield(c, actor) {
  const r = actor.kind === 'base' ? Math.hypot(actor.w, actor.h) / 2 : actor.r + .26;
  const fraction = 1 - (actor.shieldCooldown || 0) / 10;
  if (fraction >= .99999) {
    circle(c, actor.x, actor.y, r, '#46e5ff21', '#067da6', .12);
    circle(c, actor.x, actor.y, r, null, '#aafaff', .062);
  } else {
    c.beginPath();
    c.arc(actor.x, actor.y, r, -Math.PI / 2, Math.PI * (2 * fraction - .5));
    c.lineWidth = .064;
    c.strokeStyle = '#6ac6e0a8';
    c.stroke();
    if (fraction < .02) circle(c, actor.x, actor.y, r + fraction * 8, '#bdfdff7f', '#d6ffff', .1);
  }
}

function drawArsenal(c, run) {
  const { player, base, emplacements, enemies, time } = run.world;
  c.save();
  if (player.alive && run.upgrades?.includes('shield')) shield(c, player);
  if (base.hp > 0 && base.upgrades?.includes('base-shield')) shield(c, base);
  for (const actor of [player, base, ...emplacements]) {
    if (!(actor.hp > 0)) continue;
    let y = actor.y + (actor.r || actor.h / 2) + .24;
    for (const id of [actor.weaponId, actor.secondaryWeaponId]) {
      const gun = run.weapons[id];
      if (gun?.type !== 'tesla') continue;
      const spec = weaponStats(run, actor, id === actor.secondaryWeaponId);
      const x = actor.x - spec.capacity * .11;
      block(c, x - .04, y - .04, spec.capacity * .22 + .08, .22, '#192139');
      for (let i = 0; i < spec.capacity; i++) {
        block(c, x + i * .22, y, .17, .14, i < (gun.charges ?? spec.capacity) ? '#95faff' : '#5c4d80');
      }
      y += .25;
    }
  }
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    if (enemy.burn) {
      for (let i = -1; i <= 1; i++) {
        ember(c, enemy.x + i * .19, enemy.y + enemy.r, .37 + .1 * Math.sin(time * 15 + i * 2));
      }
    }
    if (enemy.stun > 1e-8) {
      circle(c, enemy.x, enemy.y, enemy.r + .09, '#7142d935', '#8654e7', .07);
      for (const side of [-1, 1]) {
        const x = enemy.x + side * (enemy.r + .1), y = enemy.y + .09 * Math.sin(time * 11 * side);
        c.beginPath();
        c.moveTo(x + .08, y - .28);
        c.lineTo(x - .09, y);
        c.lineTo(x + .1, y);
        c.lineTo(x - .08, y + .28);
        c.lineWidth = .155;
        c.strokeStyle = '#54218c';
        c.stroke();
        c.lineWidth = .07;
        c.strokeStyle = '#ffffff';
        c.stroke();
      }
    }
  }
  c.restore();
}

module.exports = { drawTracer, drawNapalm, drawArsenal };
