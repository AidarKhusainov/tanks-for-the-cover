'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const root = path.resolve(__dirname, '..');

function launchFrom(url) {
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const bootstrap = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  const location = new URL(url);
  let target;
  location.replace = url => { target = new URL(url); };
  vm.runInNewContext(bootstrap, { location, URL, URLSearchParams });
  assert.ok(target, 'the entry page must launch a game');
  assert.equal(target.origin, location.origin);
  return target;
}

test('the Pages root and explicit index launch the standalone Trophy Defense build', () => {
  const base = 'https://example.test/tanks-for-the-cover/';
  const gamePath = '/tanks-for-the-cover/experiments/tank-roguelite/tanks-roguelite.html';
  for (const suffix of ['', 'index.html', '?v=latest']) {
    assert.equal(launchFrom(base + suffix).pathname, gamePath);
  }
  assert.equal(launchFrom(base + '?v=latest').search, '?v=latest');
  const actual = fs.readFileSync(path.join(root, gamePath.replace('/tanks-for-the-cover/', '')), 'utf8');
  assert.equal(actual, require('../experiments/tank-roguelite/build.cjs').build({ write: false }));
});

test('legacy custom-map bookmarks open in the classic game and retain the draft', () => {
  const fragment = '#map=' + encodeURIComponent('{"name":"Шлюз № 7","items":[]}') + '&resume=1';
  const base = 'https://example.test/tanks-for-the-cover/';
  for (const path of ['', 'index.html']) {
    const target = launchFrom(base + path + fragment);
    assert.equal(target.pathname, '/tanks-for-the-cover/classic.html');
    assert.equal(target.hash, fragment);
  }
  const editor = fs.readFileSync(path.join(root, 'tools/map-editor.html'), 'utf8');
  assert.match(editor, /play\.href='\.\.\/classic\.html'\+TankEditorDraft\.fragment\(/);
});
