'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { add, read } = require('../src/today');

test('sessions of today add up, and a new day starts empty', () => {
  let r = add(null, { minutes: 25.2, returns: 2 }, '2027-01-01');
  r = add(r, { minutes: 10, returns: 0 }, '2027-01-01');
  assert.deepEqual(read(r, '2027-01-01'), [{ minutes: 25, returns: 2 }, { minutes: 10, returns: 0 }]);
  assert.deepEqual(read(r, '2027-01-02'), []);
  assert.deepEqual(read(add(r, { minutes: 5, returns: 1 }, '2027-01-02'), '2027-01-02'), [{ minutes: 5, returns: 1 }]);
});

test('a false start is not counted, and a broken file is not trusted', () => {
  assert.deepEqual(read(add(null, { minutes: 0.5, returns: 0 }, 'd'), 'd'), []);
  for (const bad of [null, {}, { date: 'd' }, { date: 'd', sessions: 'x' }, { date: 'd', sessions: [null, { minutes: 'NaN' }, { minutes: 9e9, returns: 0 }] }]) assert.deepEqual(read(bad, 'd'), []);
});

test('only times and counts are kept', () => {
  assert.deepEqual(Object.keys(add(null, { minutes: 5, returns: 0, step: 'secret' }, 'd').sessions[0]), ['minutes', 'returns']);
});
