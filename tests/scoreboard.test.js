'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/engine.js');

function memoryStorage() {
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    data: data,
  };
}

test('no saved dives: the board is empty and best is zero', () => {
  const sb = R.createScoreBoard(memoryStorage());
  assert.deepEqual(sb.list(), []);
  assert.equal(sb.best(), 0);
});

test('several dives recorded: the board keeps the top five, highest first', () => {
  const store = memoryStorage();
  const sb = R.createScoreBoard(store);
  [500, 9000, 120, 4000, 7000, 3000, 8000].forEach((s, i) => sb.add(s, 2, '2026-12-1' + i));
  const list = sb.list();
  assert.equal(list.length, 5);
  assert.deepEqual(
    list.map((e) => e.score),
    [9000, 8000, 7000, 4000, 3000]
  );
  assert.equal(sb.best(), 9000);
  // a second board on the same storage sees the same table
  assert.equal(R.createScoreBoard(store).best(), 9000);
});

test('a score too low for a full board: it gets no rank', () => {
  const sb = R.createScoreBoard(memoryStorage());
  [100, 200, 300, 400, 500].forEach((s) => sb.add(s, 1, '2026-12-16'));
  assert.equal(sb.add(50, 1, '2026-12-16'), 0);
  assert.equal(sb.add(450, 1, '2026-12-16'), 2);
});

test('corrupt saved data or storage that throws: the board falls back to empty', () => {
  const bad = memoryStorage();
  bad.setItem('reefwinder.scores.v1', '{not json');
  assert.deepEqual(R.createScoreBoard(bad).list(), []);
  const throwing = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  const sb = R.createScoreBoard(throwing);
  assert.equal(sb.add(100, 1, '2026-12-16'), 1);
  assert.equal(sb.best(), 0);
});

test('zero score: it is not recorded', () => {
  const sb = R.createScoreBoard(memoryStorage());
  assert.equal(sb.add(0, 1, '2026-12-16'), 0);
  assert.deepEqual(sb.list(), []);
});
