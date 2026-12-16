/*
 * Reefwinder sound effects, all generated in code with the Web Audio API.
 * No audio files are loaded.
 */
(function (root) {
  'use strict';

  function createAudio() {
    let ctx = null;
    let master = null;
    let noiseBuf = null;
    let muted = false;
    try {
      muted = root.localStorage && root.localStorage.getItem('reefwinder.muted') === '1';
    } catch (e) {
      muted = false;
    }

    function ensure() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();
        return true;
      }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return true;
    }

    function tone(opts) {
      if (!ctx || muted) return;
      const t0 = ctx.currentTime + (opts.delay || 0);
      const dur = opts.dur || 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = opts.type || 'square';
      osc.frequency.setValueAtTime(opts.f0, t0);
      if (opts.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(opts.vol || 0.2, t0 + Math.min(0.01, dur / 4));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function noise(opts) {
      if (!ctx || muted) return;
      const t0 = ctx.currentTime + (opts.delay || 0);
      const dur = opts.dur || 0.2;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filter || 'lowpass';
      filter.frequency.setValueAtTime(opts.f0 || 2000, t0);
      if (opts.f1) filter.frequency.exponentialRampToValueAtTime(opts.f1, t0 + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(opts.vol || 0.3, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    }

    let stepFlip = false;
    const sounds = {
      shoot: () => tone({ type: 'square', f0: 1400, f1: 700, dur: 0.06, vol: 0.06 }),
      hitbody: () => tone({ type: 'triangle', f0: 520, f1: 260, dur: 0.08, vol: 0.18 }),
      hithead: () => {
        tone({ type: 'triangle', f0: 880, f1: 440, dur: 0.1, vol: 0.2 });
        tone({ type: 'sine', f0: 1320, f1: 990, dur: 0.12, vol: 0.12, delay: 0.05 });
      },
      polyphit: () => noise({ f0: 3000, dur: 0.04, vol: 0.12, filter: 'bandpass' }),
      polypbreak: () => {
        noise({ f0: 1800, f1: 400, dur: 0.12, vol: 0.2, filter: 'bandpass' });
        tone({ type: 'sine', f0: 300, f1: 160, dur: 0.1, vol: 0.08 });
      },
      inkblock: () => tone({ type: 'sine', f0: 160, f1: 90, dur: 0.1, vol: 0.15 }),
      ink: () => noise({ f0: 500, f1: 150, dur: 0.25, vol: 0.12 }),
      killjelly: () => {
        tone({ type: 'sine', f0: 1200, f1: 2400, dur: 0.15, vol: 0.12 });
        tone({ type: 'sine', f0: 1800, f1: 3200, dur: 0.18, vol: 0.08, delay: 0.06 });
      },
      killsquid: () => {
        noise({ f0: 900, f1: 120, dur: 0.3, vol: 0.25 });
        tone({ type: 'sawtooth', f0: 330, f1: 110, dur: 0.25, vol: 0.08 });
      },
      inflate: () => tone({ type: 'sine', f0: 200, f1: 700, dur: 0.25, vol: 0.15 }),
      poppuffer: () => {
        noise({ f0: 4000, f1: 600, dur: 0.15, vol: 0.3, filter: 'highpass' });
        tone({ type: 'square', f0: 660, f1: 1320, dur: 0.08, vol: 0.08 });
      },
      burst: () => noise({ f0: 2500, f1: 200, dur: 0.35, vol: 0.35 }),
      killspine: () => tone({ type: 'square', f0: 2200, f1: 1600, dur: 0.04, vol: 0.06 }),
      killcrab: () => {
        tone({ type: 'square', f0: 240, f1: 120, dur: 0.18, vol: 0.12 });
        noise({ f0: 1500, f1: 300, dur: 0.2, vol: 0.2, filter: 'bandpass' });
      },
      munch: () => noise({ f0: 900, dur: 0.05, vol: 0.12, filter: 'bandpass' }),
      sprout: () => tone({ type: 'sine', f0: 400, f1: 800, dur: 0.08, vol: 0.06 }),
      pearl: () => {
        [988, 1319, 1568, 1976].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.12, vol: 0.12, delay: i * 0.05 }));
      },
      death: () => {
        noise({ f0: 1200, f1: 80, dur: 0.9, vol: 0.4 });
        tone({ type: 'sawtooth', f0: 440, f1: 55, dur: 0.9, vol: 0.12 });
      },
      extralife: () => {
        [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.1, vol: 0.08, delay: i * 0.07 }));
      },
      waveclear: () => {
        [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.16, delay: i * 0.09 }));
      },
      start: () => {
        [262, 330, 392, 523].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.14, vol: 0.14, delay: i * 0.08 }));
      },
      gameover: () => {
        [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.3, vol: 0.14, delay: i * 0.22 }));
      },
      jelly: () => tone({ type: 'sine', f0: 600, f1: 900, dur: 0.4, vol: 0.05 }),
      squid: () => tone({ type: 'sine', f0: 180, f1: 240, dur: 0.3, vol: 0.06 }),
      crab: () => {
        tone({ type: 'square', f0: 300, dur: 0.03, vol: 0.05 });
        tone({ type: 'square', f0: 300, dur: 0.03, vol: 0.05, delay: 0.08 });
      },
      hatch: () => tone({ type: 'triangle', f0: 150, f1: 300, dur: 0.12, vol: 0.08 }),
      repair: () => {
        [660, 880].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.08, vol: 0.08, delay: i * 0.06 }));
      },
      eelstep: () => {
        stepFlip = !stepFlip;
        tone({ type: 'sine', f0: stepFlip ? 110 : 98, dur: 0.07, vol: 0.07 });
      },
    };

    return {
      unlock: ensure,
      play: function (name) {
        const fn = sounds[name];
        if (fn && ctx && !muted) fn();
      },
      isMuted: () => muted,
      toggleMute: function () {
        muted = !muted;
        if (master) master.gain.value = muted ? 0 : 0.5;
        try {
          root.localStorage.setItem('reefwinder.muted', muted ? '1' : '0');
        } catch (e) {
          /* ignore */
        }
        return muted;
      },
    };
  }

  root.ReefwinderAudio = { createAudio: createAudio };
})(typeof window !== 'undefined' ? window : globalThis);
