'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { Updates } = require('../src/update');

function fake(event, info) {
  const u = new EventEmitter();
  u.installed = 0;
  u.checks = 0;
  u.checkForUpdates = async () => { u.checks++; u.emit(event, info); if (event === 'error') throw info; };
  u.quitAndInstall = () => { u.installed++; };
  return u;
}

test('a new version downloads, then waits to be installed', async () => {
  const u = fake('update-available', { version: '9.0.0' });
  const updates = new Updates(u);
  await updates.check();
  assert.deepEqual(updates.state, { status: 'downloading', version: '9.0.0' });
  updates.install();
  assert.equal(u.installed, 0, 'nothing to install yet');
  u.emit('update-downloaded', { version: '9.0.0' });
  await updates.check();
  assert.equal(u.checks, 1, 'no second check once one is ready');
  updates.install();
  assert.equal(u.installed, 1);
});

test('it only reports no news or failure to someone who asked', async () => {
  // The library's own error for a releases page with nothing on it.
  let none;
  try {
    require('builder-util-runtime').parseXml('<feed><title>Releases</title></feed>').element('entry', false, 'No published versions on GitHub');
  } catch (e) { none = e; }
  const cases = [['update-not-available', {}, 'latest'], ['error', none, 'none'], ['error', new Error('net::ERR_INTERNET_DISCONNECTED'), 'offline'], ['error', new Error('odd'), 'failed']];
  for (const [event, info, answer] of cases) {
    const updates = new Updates(fake(event, info));
    await updates.check();
    assert.equal(updates.state.status, 'idle');
    await updates.check(true);
    assert.equal(updates.state.status, answer);
  }
});

test('running from source never tries to update', async () => {
  const updates = new Updates(null);
  await updates.check(true);
  assert.equal(updates.state.status, 'off');
});
