/*
 * Reefwinder game engine.
 * DOM-free: all game rules live here so they can be tested with `node --test`.
 * Loaded as a classic script in the browser (exposes window.Reefwinder) and
 * as a CommonJS module in Node.
 */
(function (root) {
  'use strict';

  // ---- Field and tuning -------------------------------------------------
  const COLS = 25;
  const ROWS = 30;
  const CELL = 20;
  const W = COLS * CELL; // 500
  const H = ROWS * CELL; // 600
  const ZONE_ROWS = 6;
  const ZONE_TOP = ROWS - ZONE_ROWS; // first row of the diver's zone
  const POLYP_HP = 3;
  const START_POLYPS = 42;

  const PLAYER_W = 16;
  const PLAYER_H = 14;
  const PLAYER_SPEED = 230;
  const POINTER_SPEED = 380;
  const SHOT_SPEED = 900;

  const START_LIVES = 3;
  const MAX_LIVES = 6;
  const EXTRA_LIFE_EVERY = 15000;
  const TWIN_DURATION = 10;
  const DEATH_PAUSE = 2.0;
  const MAX_HEADS = 9;

  const SCORES = {
    head: 100,
    body: 10,
    polyp: 1,
    polypRepair: 5,
    squid: 250,
    pufferInflate: 20,
    pufferPop: 300,
    spine: 10,
    crab: 400,
    jellyHigh: 200,
    jellyMid: 500,
    jellyLow: 900,
    pearl: 50,
  };

  // ---- Helpers ---------------------------------------------------------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function circleRect(cx, cy, r, rx, ry, rw, rh) {
    const nx = clamp(cx, rx, rx + rw);
    const ny = clamp(cy, ry, ry + rh);
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy < r * r;
  }

  /** Difficulty for a wave (1-based). */
  function waveParams(wave) {
    const n = Math.max(1, wave | 0);
    return {
      stepInterval: Math.max(0.045, 0.095 - (n - 1) * 0.005),
      length: 12,
      loneHeads: Math.min(n - 1, 6),
      hatchInterval: Math.max(2.5, 6.5 - (n - 1) * 0.35),
      jellyEvery: [Math.max(3.5, 9 - n * 0.45), Math.max(6, 14 - n * 0.6)],
      maxJellies: 1 + Math.floor(n / 4),
      squids: n >= 2,
      crabs: n >= 2,
      puffers: n >= 3,
      jellySpeed: 35 + n * 2.5,
    };
  }

  // ---- Game ------------------------------------------------------------
  function createGame(opts) {
    opts = opts || {};
    const seed = opts.seed != null ? opts.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    const rng = mulberry32(seed);
    const rand = (a, b) => a + rng() * (b - a);
    const randInt = (a, b) => Math.floor(rand(a, b + 1));

    const g = {
      mode: 'title', // title | playing | dying | gameover
      paused: false,
      time: 0,
      wave: 1,
      score: 0,
      lives: START_LIVES,
      nextLifeAt: EXTRA_LIFE_EVERY,
      polyps: new Uint8Array(COLS * ROWS),
      chains: [],
      shots: [],
      jellies: [],
      squids: [],
      inks: [],
      puffers: [],
      spines: [],
      crabs: [],
      pearls: [],
      player: { x: W / 2, y: H - CELL * 1.5 },
      twinTimer: 0,
      fireCooldown: 0,
      hatchTimer: 0,
      eelInZone: false,
      deathTimer: 0,
      modeTime: 0,
      banner: null,
      timers: { jelly: 6, squid: 12, puffer: 14, crab: 16 },
      events: [],
      eelStepClock: 0,
      rng: rng,
    };

    function emit(type, x, y, extra) {
      const ev = { type: type, x: x, y: y };
      if (extra) for (const k in extra) ev[k] = extra[k];
      g.events.push(ev);
    }

    function addScore(points, x, y) {
      g.score += points;
      if (x != null) emit('points', x, y, { points: points });
      while (g.score >= g.nextLifeAt) {
        g.nextLifeAt += EXTRA_LIFE_EVERY;
        if (g.lives < MAX_LIVES) {
          g.lives++;
          emit('extralife', g.player.x, g.player.y);
        }
      }
    }

    // ---- Polyps ----
    function inField(c, r) {
      return c >= 0 && c < COLS && r >= 0 && r < ROWS;
    }
    function polypAt(c, r) {
      return inField(c, r) && g.polyps[r * COLS + c] > 0;
    }
    function setPolyp(c, r, hp) {
      if (inField(c, r)) g.polyps[r * COLS + c] = hp;
    }
    function polypCount() {
      let n = 0;
      for (let i = 0; i < g.polyps.length; i++) if (g.polyps[i] > 0) n++;
      return n;
    }
    function cellOverlapsPlayer(c, r) {
      const p = g.player;
      return rectsOverlap(c * CELL, r * CELL, CELL, CELL, p.x - PLAYER_W / 2, p.y - PLAYER_H / 2, PLAYER_W, PLAYER_H);
    }
    function seedPolyps(count, minRow, maxRow) {
      let placed = 0;
      let guard = 0;
      while (placed < count && guard++ < count * 50) {
        const c = randInt(0, COLS - 1);
        const r = randInt(minRow, maxRow);
        if (polypAt(c, r)) continue;
        // keep the diver's starting spot clear
        if (r >= ROWS - 3 && Math.abs(c - (COLS >> 1)) <= 1) continue;
        setPolyp(c, r, POLYP_HP);
        placed++;
      }
      return placed;
    }

    // ---- Eel ----
    function makeSeg(c, r) {
      return { c: c, r: r, pc: c, pr: r };
    }
    function makeChain(segs, dir, vdir, interval) {
      return { segs: segs, dir: dir, vdir: vdir, interval: interval, timer: 0 };
    }
    function totalSegments() {
      let n = 0;
      for (const ch of g.chains) n += ch.segs.length;
      return n;
    }

    function spawnEel(length, loneHeads, interval) {
      const dir = rng() < 0.5 ? 1 : -1;
      const headC = randInt(8, 16);
      const segs = [];
      for (let i = 0; i < length; i++) segs.push(makeSeg(headC - dir * i, 0));
      g.chains.push(makeChain(segs, dir, 1, interval));
      const used = new Set(segs.map((s) => s.c));
      for (let i = 0; i < loneHeads; i++) {
        let c;
        let guard = 0;
        do {
          c = randInt(0, COLS - 1);
        } while (used.has(c) && guard++ < 50);
        used.add(c);
        g.chains.push(makeChain([makeSeg(c, 0)], rng() < 0.5 ? 1 : -1, 1, interval * 0.9));
      }
    }

    function stepChain(ch) {
      const segs = ch.segs;
      for (const s of segs) {
        s.pc = s.c;
        s.pr = s.r;
      }
      const head = segs[0];
      const headInside = head.c >= 0 && head.c < COLS;
      // A head still off screen always swims straight in, even onto a polyp,
      // so it can never wander away and leave the wave unfinishable.
      if (!headInside) ch.dir = head.c < 0 ? 1 : -1;
      let nc = head.c + ch.dir;
      let nr = head.r;
      const blocked = headInside && (nc < 0 || nc >= COLS || polypAt(nc, head.r));
      if (blocked) {
        if (ch.vdir > 0 && head.r >= ROWS - 1) ch.vdir = -1;
        else if (ch.vdir < 0 && head.r <= ZONE_TOP) ch.vdir = 1;
        nr = head.r + ch.vdir;
        nc = head.c;
        ch.dir = -ch.dir;
      }
      for (let i = segs.length - 1; i > 0; i--) {
        segs[i].c = segs[i - 1].c;
        segs[i].r = segs[i - 1].r;
      }
      head.c = nc;
      head.r = nr;
      if (head.r >= ZONE_TOP) g.eelInZone = true;
    }

    function segPos(ch, s) {
      const t = clamp(ch.timer / ch.interval, 0, 1);
      return {
        x: (s.pc + (s.c - s.pc) * t) * CELL,
        y: (s.pr + (s.r - s.pr) * t) * CELL,
      };
    }

    function hitSegment(ci, si) {
      const ch = g.chains[ci];
      const s = ch.segs[si];
      const pos = segPos(ch, s);
      const isHead = si === 0;
      addScore(isHead ? SCORES.head : SCORES.body, pos.x + CELL / 2, pos.y + CELL / 2);
      emit(isHead ? 'hithead' : 'hitbody', pos.x + CELL / 2, pos.y + CELL / 2);
      // The segment turns into a fresh polyp where it was.
      const t = clamp(ch.timer / ch.interval, 0, 1);
      const pc = t < 0.5 ? s.pc : s.c;
      const pr = t < 0.5 ? s.pr : s.r;
      if (inField(pc, pr) && !cellOverlapsPlayer(pc, pr)) setPolyp(pc, pr, POLYP_HP);
      if (isHead && rng() < 0.14) g.pearls.push({ x: pos.x + CELL / 2, y: pos.y + CELL / 2 });

      const front = ch.segs.slice(0, si);
      const rear = ch.segs.slice(si + 1);
      const replacement = [];
      if (front.length) {
        ch.segs = front;
        replacement.push(ch);
      }
      if (rear.length) {
        const nh = rear[0];
        const dx = s.c - nh.c;
        const dir = dx !== 0 ? Math.sign(dx) : ch.dir;
        const rc = makeChain(rear, dir, ch.vdir, ch.interval);
        rc.timer = ch.timer;
        replacement.push(rc);
      }
      g.chains.splice(ci, 1, ...replacement);
    }

    function spawnHatchling() {
      let heads = g.chains.length;
      if (heads >= MAX_HEADS) return;
      const fromLeft = rng() < 0.5;
      const r = randInt(ZONE_TOP, ROWS - 2);
      const c = fromLeft ? -1 : COLS;
      const ch = makeChain([makeSeg(c, r)], fromLeft ? 1 : -1, 1, waveParams(g.wave).stepInterval * 0.8);
      g.chains.push(ch);
      emit('hatch', fromLeft ? 0 : W, r * CELL);
    }

    // ---- Waves and lives ----
    function startWave() {
      const p = waveParams(g.wave);
      g.chains = [];
      g.eelInZone = false;
      g.hatchTimer = p.hatchInterval;
      spawnEel(p.length - p.loneHeads, p.loneHeads, p.stepInterval);
      g.banner = { text: 'WAVE ' + g.wave, time: 2 };
    }

    function resetPlayer() {
      g.player.x = W / 2;
      g.player.y = H - CELL * 1.5;
      // make sure the start spot is open
      for (let r = ROWS - 3; r < ROWS; r++)
        for (let c = (COLS >> 1) - 1; c <= (COLS >> 1) + 1; c++) setPolyp(c, r, 0);
    }

    function clearCritters() {
      g.shots = [];
      g.jellies = [];
      g.squids = [];
      g.inks = [];
      g.puffers = [];
      g.spines = [];
      g.crabs = [];
      g.pearls = [];
    }

    function resetTimers() {
      const p = waveParams(g.wave);
      g.timers.jelly = rand(p.jellyEvery[0], p.jellyEvery[1]);
      g.timers.squid = rand(10, 16);
      g.timers.puffer = rand(10, 16);
      g.timers.crab = rand(12, 20);
    }

    function startGame() {
      g.mode = 'playing';
      g.paused = false;
      g.modeTime = 0;
      g.wave = 1;
      g.score = 0;
      g.lives = START_LIVES;
      g.nextLifeAt = EXTRA_LIFE_EVERY;
      g.twinTimer = 0;
      g.fireCooldown = 0;
      g.polyps.fill(0);
      clearCritters();
      seedPolyps(START_POLYPS, 1, ROWS - 2);
      resetPlayer();
      resetTimers();
      startWave();
      emit('start', W / 2, H / 2);
    }

    function killPlayer() {
      if (g.mode !== 'playing') return;
      g.mode = 'dying';
      g.deathTimer = DEATH_PAUSE;
      g.lives--;
      g.twinTimer = 0;
      g.shots = [];
      emit('death', g.player.x, g.player.y);
    }

    function afterDeath() {
      if (g.lives <= 0) {
        g.mode = 'gameover';
        g.modeTime = 0;
        emit('gameover', W / 2, H / 2);
        return;
      }
      // Repair damaged polyps, a few points each.
      let repaired = 0;
      for (let i = 0; i < g.polyps.length; i++) {
        if (g.polyps[i] > 0 && g.polyps[i] < POLYP_HP) {
          g.polyps[i] = POLYP_HP;
          repaired++;
        }
      }
      if (repaired) {
        addScore(repaired * SCORES.polypRepair);
        emit('repair', W / 2, H / 2, { count: repaired });
      }
      const remaining = totalSegments();
      const p = waveParams(g.wave);
      clearCritters();
      g.chains = [];
      g.eelInZone = false;
      g.hatchTimer = p.hatchInterval;
      resetPlayer();
      resetTimers();
      if (remaining > 0) spawnEel(remaining, 0, p.stepInterval);
      g.mode = 'playing';
      g.banner = { text: 'GET READY', time: 1.5 };
    }

    // ---- Critter spawning ----
    function spawnJelly() {
      g.jellies.push({ x: rand(40, W - 40), y: -16, phase: rand(0, Math.PI * 2), r: 12 });
      emit('jelly', 0, 0);
    }
    function spawnSquid() {
      const fromLeft = rng() < 0.5;
      g.squids.push({
        x: fromLeft ? -20 : W + 20,
        y: (randInt(3, 17) + 0.5) * CELL,
        vx: (fromLeft ? 1 : -1) * (110 + g.wave * 8),
        inkTimer: rand(0.4, 1.0),
        r: 11,
      });
      emit('squid', 0, 0);
    }
    function spawnPuffer() {
      const x = rand(50, W - 50);
      g.puffers.push({ x: x, baseX: x, y: -16, phase: 0, inflated: false, fuse: 0, r: 10 });
    }
    function spawnCrab() {
      const fromLeft = rng() < 0.5;
      g.crabs.push({
        x: fromLeft ? -14 : W + 14,
        y: (randInt(ZONE_TOP + 1, ROWS - 1) + 0.5) * CELL,
        vx: (fromLeft ? 1 : -1) * (60 + g.wave * 4),
        phase: 0,
        r: 10,
      });
      emit('crab', 0, 0);
    }

    function burstPuffer(pf) {
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.PI / 8;
        g.spines.push({ x: pf.x, y: pf.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, dist: 0 });
      }
      emit('burst', pf.x, pf.y);
    }

    // ---- Player ----
    function playerBlocked(x, y) {
      const x0 = x - PLAYER_W / 2;
      const y0 = y - PLAYER_H / 2;
      const c0 = Math.floor(x0 / CELL);
      const c1 = Math.floor((x0 + PLAYER_W - 0.01) / CELL);
      const r0 = Math.floor(y0 / CELL);
      const r1 = Math.floor((y0 + PLAYER_H - 0.01) / CELL);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (polypAt(c, r)) return true;
      return false;
    }

    function movePlayer(dt, input) {
      const p = g.player;
      let dx = 0;
      let dy = 0;
      if (input.pointer) {
        const tx = clamp(input.pointer.x, PLAYER_W / 2, W - PLAYER_W / 2);
        const ty = clamp(input.pointer.y, ZONE_TOP * CELL + PLAYER_H / 2, H - PLAYER_H / 2);
        const ddx = tx - p.x;
        const ddy = ty - p.y;
        const d = Math.hypot(ddx, ddy);
        const step = POINTER_SPEED * dt;
        if (d > 0.01) {
          const k = Math.min(1, step / d);
          dx = ddx * k;
          dy = ddy * k;
        }
      } else {
        let vx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        let vy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
        if (vx && vy) {
          vx *= Math.SQRT1_2;
          vy *= Math.SQRT1_2;
        }
        dx = vx * PLAYER_SPEED * dt;
        dy = vy * PLAYER_SPEED * dt;
      }
      // Axis-separated moves so the diver slides along polyps.
      const nx = clamp(p.x + dx, PLAYER_W / 2, W - PLAYER_W / 2);
      if (!playerBlocked(nx, p.y)) p.x = nx;
      const ny = clamp(p.y + dy, ZONE_TOP * CELL + PLAYER_H / 2, H - PLAYER_H / 2);
      if (!playerBlocked(p.x, ny)) p.y = ny;
    }

    function fire(input) {
      const maxShots = g.twinTimer > 0 ? 2 : 1;
      if (!input.fire || g.fireCooldown > 0 || g.shots.length >= maxShots) return;
      g.shots.push({ x: g.player.x, y: g.player.y - PLAYER_H / 2 - 2 });
      g.fireCooldown = g.twinTimer > 0 ? 0.08 : 0.05;
      emit('shoot', g.player.x, g.player.y);
    }

    // ---- Shots ----
    function shotHits(shot) {
      const x = shot.x;
      const y = shot.y;
      for (const ink of g.inks) {
        if (Math.hypot(ink.x - x, ink.y - y) < ink.r) {
          emit('inkblock', x, y);
          return true;
        }
      }
      for (let ci = 0; ci < g.chains.length; ci++) {
        const ch = g.chains[ci];
        for (let si = 0; si < ch.segs.length; si++) {
          const pos = segPos(ch, ch.segs[si]);
          if (x >= pos.x + 1 && x <= pos.x + CELL - 1 && y >= pos.y + 1 && y <= pos.y + CELL - 1) {
            hitSegment(ci, si);
            return true;
          }
        }
      }
      for (let i = 0; i < g.jellies.length; i++) {
        const j = g.jellies[i];
        if (Math.hypot(j.x - x, j.y - y) < j.r + 2) {
          const pts = j.y < ZONE_TOP * CELL ? SCORES.jellyHigh : j.y < (ZONE_TOP + 3) * CELL ? SCORES.jellyMid : SCORES.jellyLow;
          addScore(pts, j.x, j.y);
          emit('killjelly', j.x, j.y);
          g.jellies.splice(i, 1);
          return true;
        }
      }
      for (let i = 0; i < g.squids.length; i++) {
        const s = g.squids[i];
        if (Math.hypot(s.x - x, s.y - y) < s.r + 2) {
          addScore(SCORES.squid, s.x, s.y);
          emit('killsquid', s.x, s.y);
          g.squids.splice(i, 1);
          return true;
        }
      }
      for (let i = 0; i < g.puffers.length; i++) {
        const pf = g.puffers[i];
        if (Math.hypot(pf.x - x, pf.y - y) < pf.r + 2) {
          if (pf.inflated) {
            addScore(SCORES.pufferPop, pf.x, pf.y);
            emit('poppuffer', pf.x, pf.y);
            g.puffers.splice(i, 1);
          } else {
            pf.inflated = true;
            pf.fuse = 1.6;
            addScore(SCORES.pufferInflate);
            emit('inflate', pf.x, pf.y);
          }
          return true;
        }
      }
      for (let i = 0; i < g.spines.length; i++) {
        const sp = g.spines[i];
        if (Math.hypot(sp.x - x, sp.y - y) < 7) {
          addScore(SCORES.spine);
          emit('killspine', sp.x, sp.y);
          g.spines.splice(i, 1);
          return true;
        }
      }
      for (let i = 0; i < g.crabs.length; i++) {
        const cb = g.crabs[i];
        if (Math.hypot(cb.x - x, cb.y - y) < cb.r + 2) {
          addScore(SCORES.crab, cb.x, cb.y);
          emit('killcrab', cb.x, cb.y);
          g.crabs.splice(i, 1);
          return true;
        }
      }
      const c = Math.floor(x / CELL);
      const r = Math.floor(y / CELL);
      if (polypAt(c, r)) {
        const i = r * COLS + c;
        g.polyps[i]--;
        if (g.polyps[i] === 0) {
          addScore(SCORES.polyp);
          emit('polypbreak', (c + 0.5) * CELL, (r + 0.5) * CELL);
        } else {
          emit('polyphit', (c + 0.5) * CELL, (r + 1) * CELL);
        }
        return true;
      }
      return false;
    }

    function updateShots(dt) {
      const dist = SHOT_SPEED * dt;
      const steps = Math.max(1, Math.ceil(dist / 6));
      const sub = dist / steps;
      for (let i = g.shots.length - 1; i >= 0; i--) {
        const shot = g.shots[i];
        let gone = false;
        for (let k = 0; k < steps && !gone; k++) {
          shot.y -= sub;
          if (shot.y < -10) gone = true;
          else if (shotHits(shot)) gone = true;
        }
        if (gone) g.shots.splice(i, 1);
      }
    }

    // ---- Critters ----
    function playerRect() {
      const p = g.player;
      return [p.x - PLAYER_W / 2 + 2, p.y - PLAYER_H / 2 + 2, PLAYER_W - 4, PLAYER_H - 4];
    }

    function touchesPlayer(x, y, r) {
      const pr = playerRect();
      return circleRect(x, y, r, pr[0], pr[1], pr[2], pr[3]);
    }

    function updateCritters(dt) {
      const p = waveParams(g.wave);
      const px = g.player.x;

      for (let i = g.jellies.length - 1; i >= 0; i--) {
        const j = g.jellies[i];
        j.phase += dt * 3.2;
        const pulse = Math.max(0, Math.sin(j.phase));
        j.y += (p.jellySpeed * 0.45 + p.jellySpeed * 1.6 * pulse) * dt;
        const toward = clamp(px - j.x, -1, 1);
        j.x = clamp(j.x + toward * 28 * dt * (0.4 + pulse), 10, W - 10);
        const c = Math.floor(j.x / CELL);
        const r = Math.floor(j.y / CELL);
        if (polypAt(c, r) && r < ROWS) setPolyp(c, r, 0); // jellies melt polyps they drift through
        if (j.y > H + 20) g.jellies.splice(i, 1);
        else if (touchesPlayer(j.x, j.y, j.r - 2)) killPlayer();
      }

      for (let i = g.squids.length - 1; i >= 0; i--) {
        const s = g.squids[i];
        s.x += s.vx * dt;
        s.inkTimer -= dt;
        if (s.inkTimer <= 0 && s.x > 10 && s.x < W - 10) {
          g.inks.push({ x: s.x, y: s.y, r: 24, life: 5, max: 5 });
          s.inkTimer = 1.1;
          emit('ink', s.x, s.y);
        }
        if ((s.vx > 0 && s.x > W + 30) || (s.vx < 0 && s.x < -30)) g.squids.splice(i, 1);
      }

      for (let i = g.inks.length - 1; i >= 0; i--) {
        g.inks[i].life -= dt;
        if (g.inks[i].life <= 0) g.inks.splice(i, 1);
      }

      for (let i = g.puffers.length - 1; i >= 0; i--) {
        const pf = g.puffers[i];
        if (pf.inflated) {
          pf.r = Math.min(18, pf.r + 40 * dt);
          pf.fuse -= dt;
          if (pf.fuse <= 0) {
            burstPuffer(pf);
            g.puffers.splice(i, 1);
            continue;
          }
        } else {
          pf.y += 48 * dt;
          pf.phase += dt * 2;
          pf.x = pf.baseX + Math.sin(pf.phase) * 30;
          if (pf.y > H + 20) {
            g.puffers.splice(i, 1);
            continue;
          }
        }
        if (touchesPlayer(pf.x, pf.y, pf.r - 2)) killPlayer();
      }

      for (let i = g.spines.length - 1; i >= 0; i--) {
        const sp = g.spines[i];
        const speed = Math.hypot(sp.vx, sp.vy);
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.dist += speed * dt;
        const c = Math.floor(sp.x / CELL);
        const r = Math.floor(sp.y / CELL);
        if (!inField(c, r)) {
          g.spines.splice(i, 1);
          continue;
        }
        if (touchesPlayer(sp.x, sp.y, 3)) {
          g.spines.splice(i, 1);
          killPlayer();
          continue;
        }
        if (polypAt(c, r)) {
          g.spines.splice(i, 1);
          continue;
        }
        if (sp.dist >= 150) {
          // the spine roots and grows into a new polyp
          if (r >= 1 && !cellOverlapsPlayer(c, r)) {
            setPolyp(c, r, POLYP_HP);
            emit('sprout', (c + 0.5) * CELL, (r + 0.5) * CELL);
          }
          g.spines.splice(i, 1);
        }
      }

      for (let i = g.crabs.length - 1; i >= 0; i--) {
        const cb = g.crabs[i];
        cb.x += cb.vx * dt;
        cb.phase += dt * 10;
        const c = Math.floor(cb.x / CELL);
        const r = Math.floor(cb.y / CELL);
        if (polypAt(c, r)) {
          setPolyp(c, r, 0);
          emit('munch', (c + 0.5) * CELL, (r + 0.5) * CELL);
        }
        if ((cb.vx > 0 && cb.x > W + 20) || (cb.vx < 0 && cb.x < -20)) g.crabs.splice(i, 1);
        else if (touchesPlayer(cb.x, cb.y, cb.r - 2)) killPlayer();
      }

      for (let i = g.pearls.length - 1; i >= 0; i--) {
        const pe = g.pearls[i];
        pe.y += 70 * dt;
        if (Math.hypot(pe.x - g.player.x, pe.y - g.player.y) < 16) {
          g.twinTimer = TWIN_DURATION;
          addScore(SCORES.pearl, pe.x, pe.y);
          emit('pearl', pe.x, pe.y);
          g.pearls.splice(i, 1);
        } else if (pe.y > H + 10) g.pearls.splice(i, 1);
      }
    }

    function spawnTimers(dt) {
      const p = waveParams(g.wave);
      const t = g.timers;
      t.jelly -= dt;
      if (t.jelly <= 0) {
        if (g.jellies.length < p.maxJellies) spawnJelly();
        t.jelly = rand(p.jellyEvery[0], p.jellyEvery[1]);
      }
      if (p.squids) {
        t.squid -= dt;
        if (t.squid <= 0) {
          if (!g.squids.length) spawnSquid();
          t.squid = rand(12, 18);
        }
      }
      if (p.puffers) {
        t.puffer -= dt;
        if (t.puffer <= 0) {
          if (g.puffers.length < 2) spawnPuffer();
          t.puffer = rand(10, 16);
        }
      }
      if (p.crabs) {
        t.crab -= dt;
        if (t.crab <= 0) {
          if (!g.crabs.length) spawnCrab();
          t.crab = rand(14, 22);
        }
      }
      if (g.eelInZone && g.chains.length) {
        g.hatchTimer -= dt;
        if (g.hatchTimer <= 0) {
          spawnHatchling();
          g.hatchTimer = p.hatchInterval;
        }
      }
    }

    function updateChains(dt) {
      for (const ch of g.chains) {
        ch.timer += dt;
        while (ch.timer >= ch.interval) {
          ch.timer -= ch.interval;
          stepChain(ch);
        }
      }
      g.eelStepClock -= dt;
      if (g.eelStepClock <= 0 && g.chains.length) {
        g.eelStepClock = 0.2;
        emit('eelstep', 0, 0);
      }
      // collisions with the diver
      const pr = playerRect();
      for (const ch of g.chains) {
        for (const s of ch.segs) {
          const pos = segPos(ch, s);
          if (rectsOverlap(pos.x + 3, pos.y + 3, CELL - 6, CELL - 6, pr[0], pr[1], pr[2], pr[3])) {
            killPlayer();
            return;
          }
        }
      }
    }

    // ---- Main update ----
    const NO_INPUT = {};
    function update(dt, input) {
      input = input || NO_INPUT;
      if (g.paused) return;
      dt = Math.min(dt, 0.05);
      g.time += dt;
      g.modeTime += dt;
      if (g.banner) {
        g.banner.time -= dt;
        if (g.banner.time <= 0) g.banner = null;
      }
      if (g.mode === 'dying') {
        g.deathTimer -= dt;
        // the reef keeps drifting while the diver recovers
        for (let i = g.inks.length - 1; i >= 0; i--) {
          g.inks[i].life -= dt;
          if (g.inks[i].life <= 0) g.inks.splice(i, 1);
        }
        if (g.deathTimer <= 0) afterDeath();
        return;
      }
      if (g.mode !== 'playing') return;

      g.fireCooldown = Math.max(0, g.fireCooldown - dt);
      if (g.twinTimer > 0) g.twinTimer = Math.max(0, g.twinTimer - dt);

      movePlayer(dt, input);
      fire(input);
      updateShots(dt);
      updateChains(dt);
      if (g.mode !== 'playing') return;
      updateCritters(dt);
      if (g.mode !== 'playing') return;
      spawnTimers(dt);

      if (g.chains.length === 0) {
        g.wave++;
        emit('waveclear', W / 2, H / 2);
        g.inks = [];
        seedPolyps(3, 2, ZONE_TOP - 1);
        startWave();
      }
    }

    function setPaused(v) {
      if (g.mode === 'playing' || g.mode === 'dying') g.paused = !!v;
      else g.paused = false;
    }

    g.update = update;
    g.startGame = startGame;
    g.setPaused = setPaused;
    g.togglePause = () => setPaused(!g.paused);
    g.segPos = segPos;
    g.polypAt = polypAt;
    g.polypCount = polypCount;
    g.totalSegments = totalSegments;
    // exposed for tests and tools
    g._internal = {
      setPolyp: setPolyp,
      stepChain: stepChain,
      makeChain: makeChain,
      makeSeg: makeSeg,
      hitSegment: hitSegment,
      killPlayer: killPlayer,
      addScore: addScore,
      spawnJelly: spawnJelly,
      spawnSquid: spawnSquid,
      spawnPuffer: spawnPuffer,
      spawnCrab: spawnCrab,
      spawnHatchling: spawnHatchling,
      burstPuffer: burstPuffer,
      shotHits: shotHits,
      startWave: startWave,
    };
    return g;
  }

  // ---- High scores ------------------------------------------------------
  function createScoreBoard(storage, key) {
    key = key || 'reefwinder.scores.v1';
    const LIMIT = 5;
    function load() {
      try {
        const raw = storage && storage.getItem(key);
        const list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return [];
        return list
          .filter((e) => e && typeof e.score === 'number' && isFinite(e.score))
          .sort((a, b) => b.score - a.score)
          .slice(0, LIMIT);
      } catch (e) {
        return [];
      }
    }
    function save(list) {
      try {
        if (storage) storage.setItem(key, JSON.stringify(list));
      } catch (e) {
        /* storage full or blocked: keep playing */
      }
    }
    return {
      list: load,
      best: function () {
        const l = load();
        return l.length ? l[0].score : 0;
      },
      /** Adds a score; returns its 1-based rank, or 0 if it didn't make the table. */
      add: function (score, wave, date) {
        if (!(score > 0)) return 0;
        const list = load();
        const entry = { score: score, wave: wave, date: date };
        list.push(entry);
        list.sort((a, b) => b.score - a.score);
        const top = list.slice(0, LIMIT);
        save(top);
        const rank = top.indexOf(entry);
        return rank >= 0 ? rank + 1 : 0;
      },
      clear: function () {
        save([]);
      },
    };
  }

  const api = {
    createGame: createGame,
    createScoreBoard: createScoreBoard,
    waveParams: waveParams,
    mulberry32: mulberry32,
    C: {
      COLS: COLS,
      ROWS: ROWS,
      CELL: CELL,
      W: W,
      H: H,
      ZONE_ROWS: ZONE_ROWS,
      ZONE_TOP: ZONE_TOP,
      POLYP_HP: POLYP_HP,
      PLAYER_W: PLAYER_W,
      PLAYER_H: PLAYER_H,
      START_LIVES: START_LIVES,
      MAX_LIVES: MAX_LIVES,
      EXTRA_LIFE_EVERY: EXTRA_LIFE_EVERY,
      TWIN_DURATION: TWIN_DURATION,
      DEATH_PAUSE: DEATH_PAUSE,
      SCORES: SCORES,
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Reefwinder = api;
})(typeof window !== 'undefined' ? window : globalThis);
