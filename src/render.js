/*
 * Reefwinder renderer: draws the reef, its creatures, the HUD and the menus
 * on a 2D canvas. Keeps its own particles; it never changes game state.
 */
(function (root) {
  'use strict';

  const R = root.Reefwinder;
  const C = R.C;
  const HUD = 36;
  const VIEW_W = C.W;
  const VIEW_H = C.H + HUD;

  // One colour scheme per wave, cycling.
  const PALETTES = [
    { eel: '#7cf7d4', eelDark: '#1b8f7a', lure: '#fff6a8', polyp: '#ff7ab8', polypDark: '#8a2457' },
    { eel: '#ffb36b', eelDark: '#a8501c', lure: '#bff8ff', polyp: '#6fd3ff', polypDark: '#1d5d86' },
    { eel: '#c59bff', eelDark: '#5b2ea6', lure: '#fffbd0', polyp: '#9dff7a', polypDark: '#2f7a1f' },
    { eel: '#ff6f7d', eelDark: '#8c1f31', lure: '#d7ffef', polyp: '#ffe066', polypDark: '#8a6a0f' },
    { eel: '#6be3ff', eelDark: '#1a6b8c', lure: '#ffd1f0', polyp: '#ff9f6b', polypDark: '#8c3f14' },
    { eel: '#e9ff70', eelDark: '#6e7d12', lure: '#ffffff', polyp: '#c08bff', polypDark: '#4f2a8a' },
  ];

  function paletteFor(wave) {
    return PALETTES[(wave - 1) % PALETTES.length];
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    let scale = 1;
    let dpr = 1;
    const particles = [];
    const popups = [];
    const bubbles = [];
    let shake = 0;
    let flash = 0;

    for (let i = 0; i < 40; i++) {
      bubbles.push({ x: Math.random() * VIEW_W, y: Math.random() * C.H, r: 0.8 + Math.random() * 2.2, s: 12 + Math.random() * 30, w: Math.random() * 6 });
    }

    function resize(cssW, cssH) {
      dpr = root.devicePixelRatio || 1;
      scale = Math.min(cssW / VIEW_W, cssH / VIEW_H);
      const w = Math.floor(VIEW_W * scale);
      const h = Math.floor(VIEW_H * scale);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    /** Converts a client point to field coordinates. */
    function toField(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const s = rect.width / VIEW_W;
      return { x: (clientX - rect.left) / s, y: (clientY - rect.top) / s - HUD };
    }

    // ---- Particles from game events ----
    function burst(x, y, color, n, speed, life) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.3 + Math.random() * 0.7);
        particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life, max: life, color: color, r: 1 + Math.random() * 2 });
      }
    }

    function onEvent(ev, game) {
      const pal = paletteFor(game.wave);
      switch (ev.type) {
        case 'points':
          popups.push({ x: ev.x, y: ev.y, text: String(ev.points), life: 0.8 });
          break;
        case 'hithead':
          burst(ev.x, ev.y, pal.lure, 14, 120, 0.5);
          burst(ev.x, ev.y, pal.eel, 10, 90, 0.5);
          break;
        case 'hitbody':
          burst(ev.x, ev.y, pal.eel, 10, 90, 0.4);
          break;
        case 'polyphit':
          burst(ev.x, ev.y, pal.polyp, 3, 60, 0.25);
          break;
        case 'polypbreak':
        case 'munch':
          burst(ev.x, ev.y, pal.polyp, 10, 80, 0.45);
          break;
        case 'killjelly':
          burst(ev.x, ev.y, '#ffb8f0', 18, 110, 0.6);
          break;
        case 'killsquid':
          burst(ev.x, ev.y, '#b07cff', 16, 110, 0.6);
          burst(ev.x, ev.y, '#1a1030', 10, 60, 0.8);
          break;
        case 'poppuffer':
        case 'burst':
          burst(ev.x, ev.y, '#e8ff8a', 20, 140, 0.6);
          break;
        case 'killcrab':
          burst(ev.x, ev.y, '#ff9a4a', 18, 120, 0.6);
          break;
        case 'killspine':
          burst(ev.x, ev.y, '#e8ff8a', 5, 60, 0.3);
          break;
        case 'pearl':
          burst(ev.x, ev.y, '#ffffff', 18, 100, 0.7);
          break;
        case 'sprout':
          burst(ev.x, ev.y, pal.polyp, 6, 40, 0.4);
          break;
        case 'inkblock':
          burst(ev.x, ev.y, '#2a1d45', 4, 30, 0.3);
          break;
        case 'death':
          burst(ev.x, ev.y, '#ffd84a', 40, 180, 1.1);
          burst(ev.x, ev.y, '#ffffff', 20, 120, 0.8);
          shake = 0.5;
          flash = 0.3;
          break;
        case 'waveclear':
          flash = 0.2;
          break;
        case 'extralife':
          popups.push({ x: ev.x, y: ev.y - 20, text: '1UP', life: 1.4 });
          break;
        case 'repair':
          popups.push({ x: C.W / 2, y: C.H / 2 + 30, text: 'REEF MENDED +' + ev.count * C.SCORES.polypRepair, life: 1.5 });
          break;
      }
    }

    function updateFx(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.vy -= 10 * dt; // drift up like debris in water
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = popups.length - 1; i >= 0; i--) {
        popups[i].life -= dt;
        popups[i].y -= 25 * dt;
        if (popups[i].life <= 0) popups.splice(i, 1);
      }
      for (const b of bubbles) {
        b.y -= b.s * dt;
        if (b.y < -5) {
          b.y = C.H + 5;
          b.x = Math.random() * VIEW_W;
        }
      }
      shake = Math.max(0, shake - dt);
      flash = Math.max(0, flash - dt);
    }

    // ---- Drawing helpers ----
    function glowCircle(x, y, r, color, glow) {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawBackground(t, game) {
      const g = ctx.createLinearGradient(0, 0, 0, C.H);
      g.addColorStop(0, '#0a2a4a');
      g.addColorStop(0.55, '#06182e');
      g.addColorStop(1, '#030b17');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, C.W, C.H);

      // slow light shafts from the surface
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const x = ((i * 137 + t * 8) % (C.W + 200)) - 100;
        const lg = ctx.createLinearGradient(0, 0, 0, C.H * 0.8);
        lg.addColorStop(0, 'rgba(120,200,255,0.07)');
        lg.addColorStop(1, 'rgba(120,200,255,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 40, 0);
        ctx.lineTo(x + 120 + Math.sin(t * 0.3 + i) * 20, C.H * 0.8);
        ctx.lineTo(x + 50, C.H * 0.8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // kelp along the edges
      ctx.save();
      ctx.strokeStyle = 'rgba(30,90,70,0.35)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      [8, 22, C.W - 10, C.W - 26].forEach((kx, i) => {
        ctx.beginPath();
        ctx.moveTo(kx, C.H);
        for (let y = C.H; y > C.H * 0.35 + i * 30; y -= 20) {
          ctx.lineTo(kx + Math.sin(t * 1.1 + y * 0.02 + i) * 6, y);
        }
        ctx.stroke();
      });
      ctx.restore();

      // the diver's zone: sandy glow on the floor
      const zy = C.ZONE_TOP * C.CELL;
      const sg = ctx.createLinearGradient(0, zy, 0, C.H);
      sg.addColorStop(0, 'rgba(60,110,140,0)');
      sg.addColorStop(1, 'rgba(90,120,110,0.22)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, zy, C.W, C.H - zy);
      ctx.strokeStyle = 'rgba(140,220,255,0.08)';
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(0, zy + 0.5);
      ctx.lineTo(C.W, zy + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(180,230,255,0.25)';
      for (const b of bubbles) {
        ctx.beginPath();
        ctx.arc(b.x + Math.sin(t * 2 + b.w) * 3, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      void game;
    }

    function drawPolyps(game, t) {
      const pal = paletteFor(game.wave);
      const cell = C.CELL;
      for (let r = 0; r < C.ROWS; r++) {
        for (let c = 0; c < C.COLS; c++) {
          const hp = game.polyps[r * C.COLS + c];
          if (!hp) continue;
          const cx = c * cell + cell / 2;
          const cy = r * cell + cell / 2;
          const k = 0.45 + 0.55 * (hp / C.POLYP_HP);
          const sway = Math.sin(t * 2 + c * 0.7 + r) * 0.8;
          ctx.save();
          ctx.translate(cx, cy + 3);
          // stalk
          ctx.fillStyle = pal.polypDark;
          ctx.fillRect(-2 * k, -2, 4 * k, 7);
          // three blooms
          ctx.shadowColor = pal.polyp;
          ctx.shadowBlur = 8;
          ctx.fillStyle = pal.polyp;
          const blooms = [
            [-4.5 * k + sway, -3 * k, 4 * k],
            [4.5 * k + sway, -3.5 * k, 3.6 * k],
            [sway * 1.4, -7 * k, 4.4 * k],
          ];
          for (const b of blooms) {
            ctx.beginPath();
            ctx.arc(b[0], b[1], b[2], 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          for (const b of blooms) {
            ctx.beginPath();
            ctx.arc(b[0] - b[2] * 0.3, b[1] - b[2] * 0.3, b[2] * 0.3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
    }

    function drawEel(game, t) {
      const pal = paletteFor(game.wave);
      const half = C.CELL / 2;
      for (const ch of game.chains) {
        // draw tail first so the head sits on top
        for (let i = ch.segs.length - 1; i >= 0; i--) {
          const s = ch.segs[i];
          const p = game.segPos(ch, s);
          const x = p.x + half;
          const y = p.y + half;
          if (i === 0) {
            drawEelHead(x, y, ch.dir, pal, t);
          } else {
            const wob = Math.sin(t * 8 + i) * 1.2;
            ctx.fillStyle = pal.eelDark;
            ctx.beginPath();
            ctx.ellipse(x, y + 6 + wob * 0.5, 4, 2.5, 0, 0, Math.PI * 2);
            ctx.fill();
            const gr = ctx.createRadialGradient(x - 2, y - 3, 1, x, y, 9);
            gr.addColorStop(0, '#ffffff');
            gr.addColorStop(0.25, pal.eel);
            gr.addColorStop(1, pal.eelDark);
            ctx.save();
            ctx.shadowColor = pal.eel;
            ctx.shadowBlur = 10;
            ctx.fillStyle = gr;
            ctx.beginPath();
            ctx.arc(x, y + wob * 0.3, 8.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            // glowing spot pattern
            ctx.fillStyle = pal.lure;
            ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 5 + i * 0.8);
            ctx.beginPath();
            ctx.arc(x, y, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
      }
    }

    function drawEelHead(x, y, dir, pal, t) {
      const gr = ctx.createRadialGradient(x - 2, y - 3, 1, x, y, 10);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.3, pal.eel);
      gr.addColorStop(1, pal.eelDark);
      ctx.save();
      ctx.shadowColor = pal.eel;
      ctx.shadowBlur = 14;
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(x, y, 10, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // jaw
      ctx.strokeStyle = pal.eelDark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + dir * 3, y + 3);
      ctx.lineTo(x + dir * 9, y + 2);
      ctx.stroke();
      // eye
      ctx.fillStyle = '#0b1020';
      ctx.beginPath();
      ctx.arc(x + dir * 4, y - 2, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x + dir * 4.6, y - 2.6, 0.9, 0, Math.PI * 2);
      ctx.fill();
      // lantern lure on a stalk
      const lx = x + dir * (8 + Math.sin(t * 4) * 1.5);
      const ly = y - 13 + Math.cos(t * 4) * 1.5;
      ctx.strokeStyle = pal.eel;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + dir * 1, y - 7);
      ctx.quadraticCurveTo(x + dir * 2, y - 15, lx, ly);
      ctx.stroke();
      glowCircle(lx, ly, 2.6, pal.lure, 14);
    }

    function drawPlayer(game, t) {
      const p = game.player;
      const x = p.x;
      const y = p.y;
      // propeller bubbles
      ctx.fillStyle = 'rgba(200,240,255,0.5)';
      for (let i = 0; i < 3; i++) {
        const k = (t * 3 + i / 3) % 1;
        ctx.beginPath();
        ctx.arc(x - 9 - k * 4, y + 4 - k * 10, 1 + k, 0, Math.PI * 2);
        ctx.fill();
      }
      // nozzle
      ctx.fillStyle = game.twinTimer > 0 ? '#ffffff' : '#9ab3c4';
      ctx.fillRect(x - 1.5, y - 11, 3, 6);
      if (game.twinTimer > 0) glowCircle(x, y - 11, 2.5, '#bdf6ff', 12);
      // hull
      const gr = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 10);
      gr.addColorStop(0, '#fff7c2');
      gr.addColorStop(0.4, '#ffcf3a');
      gr.addColorStop(1, '#b07400');
      ctx.save();
      ctx.shadowColor = '#ffcf3a';
      ctx.shadowBlur = 8;
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(x, y, 8.5, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // porthole
      ctx.fillStyle = '#123a52';
      ctx.beginPath();
      ctx.arc(x, y - 0.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(170,240,255,0.9)';
      ctx.beginPath();
      ctx.arc(x - 1, y - 1.6, 1.3, 0, Math.PI * 2);
      ctx.fill();
      // skids
      ctx.strokeStyle = '#8a6000';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 7);
      ctx.lineTo(x + 7, y + 7);
      ctx.stroke();
    }

    function drawShots(game) {
      for (const s of game.shots) {
        ctx.save();
        ctx.shadowColor = '#bdf6ff';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#e8fdff';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, 1.8, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    function drawJelly(j, t) {
      const pulse = Math.max(0, Math.sin(j.phase));
      const w = 12 - pulse * 2;
      const h = 9 + pulse * 2;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = 'rgba(255,170,230,0.7)';
      ctx.lineWidth = 1.2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(j.x + i * 4, j.y + 2);
        for (let k = 1; k <= 4; k++) ctx.lineTo(j.x + i * 4 + Math.sin(t * 6 + k + i) * 2, j.y + 2 + k * 4);
        ctx.stroke();
      }
      ctx.shadowColor = '#ff8ae0';
      ctx.shadowBlur = 14;
      const gr = ctx.createRadialGradient(j.x, j.y - 4, 1, j.x, j.y, w);
      gr.addColorStop(0, 'rgba(255,240,250,0.95)');
      gr.addColorStop(1, 'rgba(255,110,210,0.55)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(j.x, j.y + 2, w, h, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawSquid(s, t) {
      const dir = Math.sign(s.vx) || 1;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#8f5bd6';
      ctx.lineWidth = 1.5;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-6, i * 1.5);
        ctx.quadraticCurveTo(-12, i * 3 + Math.sin(t * 10 + i) * 2, -18, i * 3.5);
        ctx.stroke();
      }
      ctx.shadowColor = '#b07cff';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#b07cff';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(4, -7);
      ctx.lineTo(-7, -5);
      ctx.lineTo(-7, 5);
      ctx.lineTo(4, 7);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-2, -2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1030';
      ctx.beginPath();
      ctx.arc(-1.6, -2, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawInk(ink) {
      const a = Math.min(1, ink.life / 1.2) * 0.85;
      ctx.save();
      const gr = ctx.createRadialGradient(ink.x, ink.y, 2, ink.x, ink.y, ink.r);
      gr.addColorStop(0, 'rgba(12,6,24,' + a + ')');
      gr.addColorStop(0.7, 'rgba(20,10,40,' + a * 0.8 + ')');
      gr.addColorStop(1, 'rgba(20,10,40,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(ink.x, ink.y, ink.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawPuffer(pf, t) {
      ctx.save();
      ctx.translate(pf.x, pf.y);
      const r = pf.r;
      if (pf.inflated) {
        const warn = pf.fuse < 0.6 && Math.floor(t * 12) % 2 === 0;
        ctx.strokeStyle = warn ? '#ff5a5a' : '#d8f070';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.lineTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5));
          ctx.stroke();
        }
      }
      const gr = ctx.createRadialGradient(-3, -3, 1, 0, 0, r);
      gr.addColorStop(0, '#fbffd6');
      gr.addColorStop(1, pf.inflated ? '#a8c43a' : '#7fa83a');
      ctx.shadowColor = '#e8ff8a';
      ctx.shadowBlur = 8;
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (!pf.inflated) {
        ctx.fillStyle = '#7fa83a';
        ctx.beginPath();
        ctx.moveTo(-r + 1, 0);
        ctx.lineTo(-r - 6, -4 + Math.sin(t * 12) * 2);
        ctx.lineTo(-r - 6, 4 + Math.sin(t * 12) * 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#10202a';
      ctx.beginPath();
      ctx.arc(r * 0.35, -r * 0.25, Math.max(1.5, r * 0.15), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawSpine(sp) {
      const a = Math.atan2(sp.vy, sp.vx);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(a);
      ctx.strokeStyle = '#e8ff8a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(4, 0);
      ctx.stroke();
      ctx.restore();
    }

    function drawCrab(cb) {
      const step = Math.sin(cb.phase) * 2;
      ctx.save();
      ctx.translate(cb.x, cb.y + Math.abs(Math.sin(cb.phase)) * -1.5);
      ctx.strokeStyle = '#c4581d';
      ctx.lineWidth = 1.5;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(-5, 2 + i * 2);
        ctx.lineTo(-11, 6 + i * 2 + (i % 2 ? step : -step));
        ctx.moveTo(5, 2 + i * 2);
        ctx.lineTo(11, 6 + i * 2 + (i % 2 ? -step : step));
        ctx.stroke();
      }
      ctx.shadowColor = '#ff9a4a';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ff8a3d';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // claws
      ctx.beginPath();
      ctx.arc(-11, -5 + step * 0.5, 3.5, 0, Math.PI * 2);
      ctx.arc(11, -5 - step * 0.5, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#1a0d05';
      ctx.fillRect(-3.5, -8, 2, 3);
      ctx.fillRect(1.5, -8, 2, 3);
      ctx.restore();
    }

    function drawPearl(pe, t) {
      glowCircle(pe.x, pe.y, 4 + Math.sin(t * 6) * 0.6, '#ffffff', 16);
      ctx.fillStyle = 'rgba(190,230,255,0.8)';
      ctx.beginPath();
      ctx.arc(pe.x - 1.2, pe.y - 1.2, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawFx() {
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      for (const p of popups) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.fillStyle = '#fff6c8';
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
    }

    function drawHud(game, best, muted) {
      ctx.fillStyle = '#020812';
      ctx.fillRect(0, 0, VIEW_W, HUD);
      ctx.strokeStyle = 'rgba(120,200,255,0.25)';
      ctx.beginPath();
      ctx.moveTo(0, HUD - 0.5);
      ctx.lineTo(VIEW_W, HUD - 0.5);
      ctx.stroke();
      ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e9fbff';
      ctx.fillText(String(game.score).padStart(6, '0'), 10, HUD / 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7fd6ff';
      ctx.font = '12px "Trebuchet MS", sans-serif';
      ctx.fillText('HI ' + String(Math.max(best, game.score)).padStart(6, '0') + '   WAVE ' + game.wave, VIEW_W / 2, HUD / 2);
      // lives as little divers
      ctx.textAlign = 'right';
      for (let i = 0; i < Math.max(0, game.lives - (game.mode === 'playing' || game.mode === 'dying' ? 1 : 0)); i++) {
        const x = VIEW_W - 14 - i * 16;
        glowCircle(x, HUD / 2, 5, '#ffcf3a', 4);
        ctx.fillStyle = '#123a52';
        ctx.beginPath();
        ctx.arc(x, HUD / 2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (game.twinTimer > 0) {
        const w = 80 * (game.twinTimer / C.TWIN_DURATION);
        ctx.fillStyle = 'rgba(189,246,255,0.8)';
        ctx.fillRect(VIEW_W / 2 - 40, HUD - 5, w, 2);
      }
      if (muted) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ff8a8a';
        ctx.font = '10px "Trebuchet MS", sans-serif';
        ctx.fillText('MUTED', 70, HUD / 2);
      }
      ctx.textBaseline = 'alphabetic';
    }

    function panel(x, y, w, h) {
      ctx.fillStyle = 'rgba(2,10,22,0.82)';
      ctx.strokeStyle = 'rgba(120,220,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10);
      else ctx.rect(x, y, w, h);
      ctx.fill();
      ctx.stroke();
    }

    function title(text, y, size, color) {
      ctx.save();
      ctx.font = 'bold ' + size + 'px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = color;
      ctx.fillText(text, C.W / 2, y);
      ctx.restore();
    }

    function line(text, y, color, size, align, x) {
      ctx.font = (size || 13) + 'px "Trebuchet MS", sans-serif';
      ctx.textAlign = align || 'center';
      ctx.fillStyle = color || '#cfefff';
      ctx.fillText(text, x != null ? x : C.W / 2, y);
    }

    function drawTitle(game, scores, t) {
      panel(40, 50, C.W - 80, 520);
      title('REEFWINDER', 104, 40, '#7cf7d4');
      line('The Lantern Eel is winding down through the reef.', 132, '#bfe6ff');
      line('Blast it before it reaches your diving bell.', 150, '#bfe6ff');

      line('Move:  arrow keys / WASD, or the mouse', 184, '#e9fbff');
      line('Fire:  Space / Z / mouse button (hold for auto)', 204, '#e9fbff');
      line('P or Esc pause    M mute    Touch: drag to steer', 224, '#9fc6dc', 12);

      // legend
      const pal = paletteFor(1);
      const rows = [
        ['eel', 'Lantern Eel head 100, body 10. Hits grow new polyps.'],
        ['jelly', 'Drift jelly 200 to 900, more the closer it gets'],
        ['squid', 'Ink squid 250. Its ink clouds soak up shots'],
        ['puffer', 'Puffer: shoot to inflate, shoot again to pop (300)'],
        ['crab', 'Glow crab 400. Eats polyps near the floor'],
        ['pearl', 'Pearl: catch it for 10 s of twin shots'],
      ];
      let y = 262;
      for (const r of rows) {
        const ix = 78;
        if (r[0] === 'eel') drawEelHead(ix, y - 4, 1, pal, t);
        else if (r[0] === 'jelly') drawJelly({ x: ix, y: y - 8, phase: t * 3 }, t);
        else if (r[0] === 'squid') drawSquid({ x: ix, y: y - 4, vx: 1 }, t);
        else if (r[0] === 'puffer') drawPuffer({ x: ix, y: y - 4, r: 9, inflated: false }, t);
        else if (r[0] === 'crab') drawCrab({ x: ix, y: y - 3, phase: t * 8 });
        else drawPearl({ x: ix, y: y - 4 }, t);
        line(r[1], y, '#d8f2ff', 12, 'left', 102);
        y += 28;
      }

      line('BEST DIVES', 448, '#7fd6ff', 13);
      const list = scores.list();
      if (!list.length) line('No dives yet', 470, '#7f9fb5', 12);
      list.forEach((e, i) => {
        line(i + 1 + '.', 470 + i * 17, '#9fc6dc', 12, 'right', 160);
        line(String(e.score).padStart(6, '0'), 470 + i * 17, '#e9fbff', 12, 'left', 170);
        line('wave ' + e.wave, 470 + i * 17, '#9fc6dc', 12, 'left', 240);
        line(e.date || '', 470 + i * 17, '#7f9fb5', 12, 'left', 300);
      });
      if (Math.floor(t * 2) % 2 === 0) line('Press Enter or click to dive', 560, '#fff6a8', 15);
      void game;
    }

    function drawGameOver(game, info, t) {
      panel(70, 190, C.W - 140, 210);
      title('THE REEF IS OVERRUN', 236, 26, '#ff8ab8');
      line('Score ' + game.score + '   Wave ' + game.wave, 272, '#e9fbff', 16);
      if (info && info.rank) line('New entry in Best Dives: #' + info.rank, 300, '#7cf7d4', 14);
      if (game.modeTime > 1.2 && Math.floor(t * 2) % 2 === 0) line('Press Enter or click to dive again', 350, '#fff6a8', 14);
      line('Esc for the title screen', 376, '#9fc6dc', 12);
    }

    function draw(game, ui, dt) {
      const t = performance.now() / 1000;
      updateFx(dt);
      const s = scale * dpr;
      ctx.setTransform(s, 0, 0, s, 0, 0);
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);

      drawHud(game, ui.scores.best(), ui.muted);

      ctx.save();
      const sx = shake > 0 ? (Math.random() - 0.5) * 8 * shake : 0;
      const sy = shake > 0 ? (Math.random() - 0.5) * 8 * shake : 0;
      ctx.translate(sx, HUD + sy);
      ctx.beginPath();
      ctx.rect(0, 0, C.W, C.H);
      ctx.clip();

      drawBackground(t, game);
      drawPolyps(game, t);
      if (game.mode !== 'title') {
        for (const ink of game.inks) drawInk(ink);
        for (const pe of game.pearls) drawPearl(pe, t);
        drawEel(game, t);
        for (const j of game.jellies) drawJelly(j, t);
        for (const s2 of game.squids) drawSquid(s2, t);
        for (const pf of game.puffers) drawPuffer(pf, t);
        for (const sp of game.spines) drawSpine(sp);
        for (const cb of game.crabs) drawCrab(cb);
        drawShots(game);
        if (game.mode === 'playing') drawPlayer(game, t);
      }
      drawFx();

      if (flash > 0) {
        ctx.fillStyle = 'rgba(200,240,255,' + flash * 0.6 + ')';
        ctx.fillRect(0, 0, C.W, C.H);
      }

      if (game.banner && game.mode === 'playing') {
        ctx.globalAlpha = Math.min(1, game.banner.time * 2);
        title(game.banner.text, C.H / 2 - 40, 30, '#fff6a8');
        ctx.globalAlpha = 1;
      }

      if (game.mode === 'title') drawTitle(game, ui.scores, t);
      else if (game.mode === 'gameover') drawGameOver(game, ui.lastResult, t);

      if (game.paused) {
        ctx.fillStyle = 'rgba(0,6,16,0.6)';
        ctx.fillRect(0, 0, C.W, C.H);
        title('PAUSED', C.H / 2 - 10, 34, '#7fd6ff');
        line('Press P, Esc or click to carry on', C.H / 2 + 24, '#cfefff', 14);
      }
      ctx.restore();
    }

    return { draw: draw, resize: resize, toField: toField, onEvent: onEvent, VIEW_W: VIEW_W, VIEW_H: VIEW_H, HUD: HUD };
  }

  root.ReefwinderRender = { createRenderer: createRenderer, PALETTES: PALETTES };
})(typeof window !== 'undefined' ? window : globalThis);
