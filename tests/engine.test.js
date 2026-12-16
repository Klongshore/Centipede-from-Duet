'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/engine.js');

const C = R.C;
const NONE = {};

function newGame(seed) {
  const g = R.createGame({ seed: seed == null ? 1234 : seed });
  g.startGame();
  g.events.length = 0;
  return g;
}

/** A game with no polyps, no critters and one hand-placed chain. */
function emptyGame(segs, dir, vdir, interval) {
  const g = newGame();
  g.polyps.fill(0);
  g.chains = [];
  g.timers.jelly = g.timers.squid = g.timers.puffer = g.timers.crab = 1e9;
  if (segs) {
    const ch = g._internal.makeChain(
      segs.map(([c, r]) => g._internal.makeSeg(c, r)),
      dir || 1,
      vdir || 1,
      interval || 0.1
    );
    g.chains.push(ch);
  }
  return g;
}

function fireOneShotAt(g, x, y) {
  g.shots.push({ x: x, y: y });
}

// ---- Setup -------------------------------------------------------------

test('fresh game started: reef is seeded with polyps but the top row and start spot are clear', () => {
  const g = newGame(7);
  assert.ok(g.polypCount() >= 35, 'expected a seeded reef');
  for (let c = 0; c < C.COLS; c++) assert.equal(g.polypAt(c, 0), false);
  const pc = Math.floor(g.player.x / C.CELL);
  const pr = Math.floor(g.player.y / C.CELL);
  assert.equal(g.polypAt(pc, pr), false);
  assert.equal(g.lives, C.START_LIVES);
  assert.equal(g.wave, 1);
  assert.equal(g.mode, 'playing');
});

test('same seed twice: reef layouts match', () => {
  const a = newGame(99);
  const b = newGame(99);
  assert.deepEqual(Array.from(a.polyps), Array.from(b.polyps));
});

test('wave one: a single twelve segment eel and no lone heads', () => {
  const g = newGame();
  assert.equal(g.chains.length, 1);
  assert.equal(g.totalSegments(), 12);
});

test('later waves: segments split off into lone heads while the total stays twelve', () => {
  const g = newGame();
  g.wave = 4;
  g._internal.startWave();
  assert.equal(g.totalSegments(), 12);
  assert.equal(g.chains.length, 4);
});

test('wave number rising: eel steps get faster down to a floor', () => {
  const s1 = R.waveParams(1).stepInterval;
  const s5 = R.waveParams(5).stepInterval;
  const s50 = R.waveParams(50).stepInterval;
  assert.ok(s5 < s1);
  assert.ok(s50 >= 0.045);
});

// ---- Eel movement ----------------------------------------------------------

test('open water ahead: eel head moves one cell sideways and the body follows', () => {
  const g = emptyGame([[5, 3], [4, 3], [3, 3]], 1);
  g._internal.stepChain(g.chains[0]);
  const s = g.chains[0].segs;
  assert.deepEqual([s[0].c, s[0].r], [6, 3]);
  assert.deepEqual([s[1].c, s[1].r], [5, 3]);
  assert.deepEqual([s[2].c, s[2].r], [4, 3]);
});

test('eel head at the right wall: it drops a row and turns left', () => {
  const g = emptyGame([[C.COLS - 1, 2]], 1);
  const ch = g.chains[0];
  g._internal.stepChain(ch);
  assert.deepEqual([ch.segs[0].c, ch.segs[0].r], [C.COLS - 1, 3]);
  assert.equal(ch.dir, -1);
  g._internal.stepChain(ch);
  assert.deepEqual([ch.segs[0].c, ch.segs[0].r], [C.COLS - 2, 3]);
});

test('polyp in front of the eel head: it drops a row and reverses', () => {
  const g = emptyGame([[10, 5]], 1);
  g._internal.setPolyp(11, 5, C.POLYP_HP);
  const ch = g.chains[0];
  g._internal.stepChain(ch);
  assert.deepEqual([ch.segs[0].c, ch.segs[0].r], [10, 6]);
  assert.equal(ch.dir, -1);
});

test('eel head on the sea floor: it turns back up but stays inside the diver zone', () => {
  const g = emptyGame([[0, C.ROWS - 1]], -1);
  const ch = g.chains[0];
  g.player.x = C.W - 10; // keep out of the way
  const seenRows = new Set();
  for (let i = 0; i < 400; i++) {
    g._internal.stepChain(ch);
    seenRows.add(ch.segs[0].r);
  }
  assert.ok(Math.min(...seenRows) >= C.ZONE_TOP, 'eel left the zone going up');
  assert.ok(Math.max(...seenRows) <= C.ROWS - 1, 'eel went below the floor');
  assert.equal(g.eelInZone, true);
});

test('eel entering from off screen: it is not treated as blocked by the wall', () => {
  const g = emptyGame([[-1, C.ZONE_TOP + 1]], 1);
  const ch = g.chains[0];
  g._internal.stepChain(ch);
  assert.deepEqual([ch.segs[0].c, ch.segs[0].r], [0, C.ZONE_TOP + 1]);
});

test('hatchling entering where a polyp sits at the edge: it still swims into the reef', () => {
  const r = C.ZONE_TOP + 2;
  const g = emptyGame([[-1, r]], -1);
  g._internal.setPolyp(0, r, C.POLYP_HP);
  const ch = g.chains[0];
  for (let i = 0; i < 4; i++) g._internal.stepChain(ch);
  assert.ok(ch.segs[0].c >= 0 && ch.segs[0].c < C.COLS, 'head stayed off screen at ' + ch.segs[0].c);
});

test('timer runs past the step interval: the chain steps and positions interpolate smoothly', () => {
  const g = emptyGame([[5, 3]], 1, 1, 0.1);
  const ch = g.chains[0];
  for (let i = 0; i < 3; i++) g.update(0.05, NONE); // 0.15 s in steps the engine accepts
  assert.equal(ch.segs[0].c, 6);
  const p = g.segPos(ch, ch.segs[0]);
  assert.ok(p.x > 5 * C.CELL && p.x < 6 * C.CELL, 'expected a position between cells');
});

// ---- Shooting ---------------------------------------------------------------

test('shot strikes an eel body segment: the chain splits in two and a polyp grows there', () => {
  const g = emptyGame([[8, 4], [7, 4], [6, 4], [5, 4], [4, 4]], 1);
  const before = g.score;
  g._internal.hitSegment(0, 2);
  assert.equal(g.score - before, C.SCORES.body);
  assert.equal(g.chains.length, 2);
  assert.equal(g.chains[0].segs.length, 2);
  assert.equal(g.chains[1].segs.length, 2);
  assert.equal(g.polypAt(6, 4), true);
  // the new rear head keeps heading the way the eel was going
  assert.equal(g.chains[1].dir, 1);
});

test('shot strikes the eel head: head is worth more and the rest becomes a new chain', () => {
  const g = emptyGame([[8, 4], [7, 4], [6, 4]], 1);
  g._internal.hitSegment(0, 0);
  assert.equal(g.score, C.SCORES.head);
  assert.equal(g.chains.length, 1);
  assert.equal(g.chains[0].segs[0].c, 7);
});

test('flying shot overlapping a segment cell: the engine registers the hit', () => {
  const g = emptyGame([[8, 4], [7, 4]], 1);
  fireOneShotAt(g, 8 * C.CELL + 10, 4 * C.CELL + 18);
  g.update(1 / 120, NONE);
  assert.equal(g.score, C.SCORES.head);
});

test('polyp shot three times: it shrinks, then breaks for one point', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g._internal.setPolyp(12, 10, C.POLYP_HP);
  const x = 12 * C.CELL + 10;
  for (let i = 0; i < C.POLYP_HP; i++) assert.equal(g._internal.shotHits({ x: x, y: 10 * C.CELL + 10 }), true);
  assert.equal(g.polypAt(12, 10), false);
  assert.equal(g.score, C.SCORES.polyp);
});

test('fire held with a shot already in flight: only one shot exists without the pearl', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  for (let i = 0; i < 4; i++) g.update(1 / 120, { fire: true });
  assert.equal(g.shots.length, 1);
});

test('pearl caught: twin shots allow two shots in flight for a while', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g.pearls.push({ x: g.player.x, y: g.player.y });
  g.update(1 / 120, NONE);
  assert.ok(g.twinTimer > 0);
  for (let i = 0; i < 30; i++) g.update(1 / 120, { fire: true });
  assert.equal(g.shots.length, 2);
});

test('ink cloud between diver and target: the shot is soaked up', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g._internal.setPolyp(12, 10, C.POLYP_HP);
  g.inks.push({ x: 12 * C.CELL + 10, y: 10 * C.CELL + 10, r: 24, life: 5, max: 5 });
  g._internal.shotHits({ x: 12 * C.CELL + 10, y: 10 * C.CELL + 10 });
  assert.equal(g.polyps[10 * C.COLS + 12], C.POLYP_HP);
});

// ---- Critters ---------------------------------------------------------------

test('jelly shot high, mid and low: it scores more the closer it gets', () => {
  const values = [];
  for (const y of [100, (C.ZONE_TOP + 1) * C.CELL, (C.ROWS - 1) * C.CELL]) {
    const g = emptyGame([[0, 0]], 1, 1, 1e9);
    g.player.x = 20;
    g.jellies.push({ x: 300, y: y, phase: 0, r: 12 });
    g._internal.shotHits({ x: 300, y: y });
    values.push(g.score);
  }
  assert.deepEqual(values, [C.SCORES.jellyHigh, C.SCORES.jellyMid, C.SCORES.jellyLow]);
});

test('puffer shot once then again: it inflates first and pops for big points second', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g.puffers.push({ x: 200, baseX: 200, y: 200, phase: 0, inflated: false, fuse: 0, r: 10 });
  g._internal.shotHits({ x: 200, y: 200 });
  assert.equal(g.puffers[0].inflated, true);
  g._internal.shotHits({ x: 200, y: 200 });
  assert.equal(g.puffers.length, 0);
  assert.equal(g.score, C.SCORES.pufferInflate + C.SCORES.pufferPop);
});

test('inflated puffer left alone: it bursts into spines that root as new polyps', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g.player.x = 20;
  g.puffers.push({ x: 250, baseX: 250, y: 200, phase: 0, inflated: true, fuse: 0.05, r: 10 });
  const before = g.polypCount();
  for (let i = 0; i < 240; i++) g.update(1 / 120, NONE);
  assert.equal(g.puffers.length, 0);
  assert.equal(g.spines.length, 0);
  assert.ok(g.polypCount() > before, 'spines should sprout polyps');
});

test('glow crab walking the floor: it eats polyps in its path', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  const r = C.ROWS - 2;
  g.player.x = C.W - 10;
  g.player.y = (C.ZONE_TOP + 0.5) * C.CELL;
  g._internal.setPolyp(3, r, C.POLYP_HP);
  g.crabs.push({ x: -10, y: (r + 0.5) * C.CELL, vx: 120, phase: 0, r: 10 });
  for (let i = 0; i < 120; i++) g.update(1 / 120, NONE);
  assert.equal(g.polypAt(3, r), false);
});

test('ink squid crossing the reef: it leaves ink clouds behind', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g._internal.spawnSquid();
  for (let i = 0; i < 240; i++) g.update(1 / 120, NONE);
  assert.ok(g.inks.length > 0);
});

test('eel reaches the diver zone: hatchlings start arriving from the sides', () => {
  const g = emptyGame([[12, C.ZONE_TOP]], 1, 1, 1e9);
  g.eelInZone = true;
  g.hatchTimer = 0.01;
  g.update(1 / 60, NONE);
  assert.equal(g.chains.length, 2);
  const h = g.chains[1].segs[0];
  assert.ok(h.c === -1 || h.c === C.COLS);
});

// ---- Diver ------------------------------------------------------------------

test('polyp directly to the right of the diver: moving right is blocked', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g.player.x = 10 * C.CELL + 10;
  g.player.y = (C.ROWS - 2) * C.CELL + 10;
  g._internal.setPolyp(11, C.ROWS - 2, C.POLYP_HP);
  for (let i = 0; i < 60; i++) g.update(1 / 120, { right: true });
  assert.ok(g.player.x + C.PLAYER_W / 2 <= 11 * C.CELL + 0.001);
});

test('diver pushing up: it cannot leave the diver zone', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  for (let i = 0; i < 240; i++) g.update(1 / 120, { up: true });
  assert.ok(g.player.y >= C.ZONE_TOP * C.CELL);
});

test('mouse pointer above the zone: the diver chases it but stops at the zone edge', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  for (let i = 0; i < 240; i++) g.update(1 / 120, { pointer: { x: 400, y: 50 } });
  assert.ok(Math.abs(g.player.x - 400) < 1);
  assert.ok(Math.abs(g.player.y - (C.ZONE_TOP * C.CELL + C.PLAYER_H / 2)) < 1);
});

test('eel segment touches the diver: a life is lost and the wave resumes after a pause', () => {
  const g = emptyGame([[12, C.ROWS - 2], [11, C.ROWS - 2]], 1, 1, 1e9);
  g.player.x = 12 * C.CELL + 10;
  g.player.y = (C.ROWS - 2) * C.CELL + 10;
  g.update(1 / 120, NONE);
  assert.equal(g.mode, 'dying');
  assert.equal(g.lives, C.START_LIVES - 1);
  for (let i = 0; i < Math.ceil(C.DEATH_PAUSE * 120) + 2; i++) g.update(1 / 120, NONE);
  assert.equal(g.mode, 'playing');
  assert.equal(g.totalSegments(), 2, 'remaining segments come back from the top');
  assert.equal(g.chains[0].segs[0].r, 0);
});

test('damaged polyps when the diver is lost: they are mended for bonus points', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g._internal.setPolyp(5, 5, 1);
  g._internal.setPolyp(6, 5, 2);
  g._internal.killPlayer();
  for (let i = 0; i < Math.ceil(C.DEATH_PAUSE * 120) + 2; i++) g.update(1 / 120, NONE);
  assert.equal(g.polyps[5 * C.COLS + 5], C.POLYP_HP);
  assert.equal(g.score, 2 * C.SCORES.polypRepair);
});

test('last life lost: the game is over', () => {
  const g = emptyGame([[0, 0]], 1, 1, 1e9);
  g.lives = 1;
  g._internal.killPlayer();
  for (let i = 0; i < Math.ceil(C.DEATH_PAUSE * 120) + 2; i++) g.update(1 / 120, NONE);
  assert.equal(g.mode, 'gameover');
  assert.ok(g.events.some((e) => e.type === 'gameover'));
});

test('score crosses the extra life mark: a life is added, up to the cap', () => {
  const g = emptyGame();
  g._internal.addScore(C.EXTRA_LIFE_EVERY);
  assert.equal(g.lives, C.START_LIVES + 1);
  g.lives = C.MAX_LIVES;
  g._internal.addScore(C.EXTRA_LIFE_EVERY * 3);
  assert.equal(g.lives, C.MAX_LIVES);
});

test('last eel segment destroyed: the next wave starts', () => {
  const g = emptyGame([[8, 4]], 1, 1, 1e9);
  g._internal.hitSegment(0, 0);
  g.update(1 / 120, NONE);
  assert.equal(g.wave, 2);
  assert.equal(g.totalSegments(), 12);
  assert.ok(g.events.some((e) => e.type === 'waveclear'));
});

test('game paused: nothing moves until it is resumed', () => {
  const g = newGame();
  const head = g.chains[0].segs[0];
  const at = [head.c, head.r];
  g.setPaused(true);
  for (let i = 0; i < 100; i++) g.update(1 / 60, NONE);
  assert.deepEqual([head.c, head.r], at);
  g.setPaused(false);
  for (let i = 0; i < 30; i++) g.update(1 / 60, NONE);
  assert.notDeepEqual([head.c, head.r], at);
});

// ---- Long run -------------------------------------------------------------

test('ten simulated minutes of a firing bot: no errors, state stays sane and waves get cleared', () => {
  const g = newGame(42);
  const rng = R.mulberry32(5);
  let maxWave = 1;
  let input = {};
  for (let i = 0; i < 120 * 600; i++) {
    if (i % 30 === 0) {
      // aim under the nearest eel head, dodge a bit at random
      let target = null;
      for (const ch of g.chains) {
        const p = g.segPos(ch, ch.segs[0]);
        if (!target || p.y > target.y) target = p;
      }
      const tx = target ? target.x + C.CELL / 2 : C.W / 2;
      input = { fire: true, pointer: { x: tx + (rng() - 0.5) * 30, y: C.H - 15 - rng() * 60 } };
    }
    g.update(1 / 120, input);
    if (g.mode === 'gameover') {
      g.startGame();
    }
    g.events.length = 0;
    maxWave = Math.max(maxWave, g.wave);
    if (i % 600 === 0) {
      for (const ch of g.chains) {
        assert.ok(ch.segs.length > 0);
        for (const s of ch.segs) {
          assert.ok(Number.isFinite(s.c) && Number.isFinite(s.r));
          assert.ok(s.r >= 0 && s.r < C.ROWS, 'segment row out of range: ' + s.r);
          // body segments may still be trailing in from off screen
          assert.ok(s.c >= -C.COLS && s.c <= C.COLS, 'segment col out of range: ' + s.c);
        }
      }
      assert.ok(g.player.y >= C.ZONE_TOP * C.CELL && g.player.y <= C.H);
      assert.ok(Number.isFinite(g.score));
    }
  }
  assert.ok(maxWave >= 3, 'bot only reached wave ' + maxWave);
});
