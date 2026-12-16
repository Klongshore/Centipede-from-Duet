/*
 * Reefwinder front end: input, game loop, sounds and the high score table.
 */
(function () {
  'use strict';

  const R = window.Reefwinder;
  const canvas = document.getElementById('game');
  const game = R.createGame();
  const renderer = window.ReefwinderRender.createRenderer(canvas);
  const audio = window.ReefwinderAudio.createAudio();
  let storage = null;
  try {
    storage = window.localStorage;
  } catch (e) {
    storage = null;
  }
  const scores = R.createScoreBoard(storage);
  const ui = { scores: scores, muted: audio.isMuted(), lastResult: null };

  // ---- Input ----
  const keys = Object.create(null);
  const input = { left: false, right: false, up: false, down: false, fire: false, pointer: null };
  let mouseFire = false;
  let touchActive = false;
  let pointerMode = false;
  let pointerPos = null;

  const MOVE_KEYS = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
  };
  const FIRE_KEYS = { Space: 1, KeyZ: 1, KeyJ: 1 };

  function today() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function begin() {
    audio.unlock();
    ui.lastResult = null;
    game.startGame();
  }

  function primaryAction() {
    audio.unlock();
    if (game.mode === 'title') begin();
    else if (game.mode === 'gameover' && game.modeTime > 1.2) begin();
    else if (game.paused) game.setPaused(false);
  }

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (MOVE_KEYS[code] || FIRE_KEYS[code]) e.preventDefault();
    if (e.repeat && !MOVE_KEYS[code] && !FIRE_KEYS[code]) return;
    keys[code] = true;
    if (MOVE_KEYS[code]) pointerMode = false;
    audio.unlock();
    if (code === 'Enter' || (code === 'Space' && game.mode !== 'playing' && game.mode !== 'dying')) {
      if (!e.repeat) primaryAction();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (game.mode === 'gameover' && code === 'Escape') {
        game.mode = 'title';
        return;
      }
      game.togglePause();
      return;
    }
    if (code === 'KeyM') ui.muted = audio.toggleMute();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || touchActive) {
      const f = renderer.toField(e.clientX, e.clientY);
      // On touch, steer a little above the finger so the diver stays visible.
      pointerPos = e.pointerType === 'mouse' ? f : { x: f.x, y: f.y - 40 };
      pointerMode = true;
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    if (game.mode !== 'playing' && game.mode !== 'dying') {
      primaryAction();
      return;
    }
    if (game.paused) {
      game.setPaused(false);
      return;
    }
    const f = renderer.toField(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      mouseFire = true;
      pointerPos = f;
    } else {
      touchActive = true;
      pointerPos = { x: f.x, y: f.y - 40 };
    }
    pointerMode = true;
  });
  function endPointer() {
    mouseFire = false;
    touchActive = false;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') pointerPos = null;
  });

  window.addEventListener('blur', () => {
    game.setPaused(true);
    for (const k in keys) keys[k] = false;
    endPointer();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.setPaused(true);
  });

  function readInput() {
    input.left = !!(keys.ArrowLeft || keys.KeyA);
    input.right = !!(keys.ArrowRight || keys.KeyD);
    input.up = !!(keys.ArrowUp || keys.KeyW);
    input.down = !!(keys.ArrowDown || keys.KeyS);
    input.fire = !!(keys.Space || keys.KeyZ || keys.KeyJ || mouseFire || touchActive);
    input.pointer = pointerMode && pointerPos ? pointerPos : null;
    return input;
  }

  // ---- Events: sounds, particles, high score ----
  function drainEvents() {
    for (const ev of game.events) {
      renderer.onEvent(ev, game);
      audio.play(ev.type);
      if (ev.type === 'gameover') {
        const rank = scores.add(game.score, game.wave, today());
        ui.lastResult = { rank: rank };
      }
    }
    game.events.length = 0;
  }

  // ---- Layout ----
  function layout() {
    const pad = 16;
    const wrap = document.getElementById('wrap');
    const avW = Math.max(200, wrap.clientWidth - pad);
    const avH = Math.max(200, window.innerHeight - document.getElementById('topbar').offsetHeight - pad * 2);
    renderer.resize(avW, avH);
  }
  window.addEventListener('resize', layout);
  layout();

  document.getElementById('muteBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    audio.unlock();
    ui.muted = audio.toggleMute();
  });
  document.getElementById('pauseBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    game.togglePause();
  });

  // ---- Loop ----
  const STEP = 1 / 120;
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    const inp = readInput();
    while (acc >= STEP) {
      game.update(STEP, inp);
      acc -= STEP;
    }
    drainEvents();
    renderer.draw(game, ui, game.paused ? 0 : dt);
    document.getElementById('muteBtn').textContent = ui.muted ? 'Sound: off' : 'Sound: on';
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // for debugging from the console
  window.__reefwinder = game;
})();
