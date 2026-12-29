"use strict";

// CS2 Major, Shanghai 2027. Lujiazui across the Huangpu, seen from the Bund: the Oriental
// Pearl Tower to the left, Jin Mao, the World Financial Center and Shanghai Tower to the
// right. A sign barge carries the title (its O is a crosshair); a radar sweeps the sky
// around the Pearl; the trophy and two players wait on the quay in front.
//
// Buildings are drawn in metres and scaled to the window. The skyline is painted once and
// reused, flipped, for the reflection, which is cut into slices that sway with the water.
SearcherSkins.define('major-sh', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const clamp = value => Math.max(0, Math.min(1, value));
    const smooth = value => { const x = clamp(value); return x * x * (3 - 2 * x); };
    const mix = (a, b, t) => a + (b - a) * t;
    // Repeatable noise, so a repaint gives the same picture.
    const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

    // Lettering: single strokes in a box 1 high. [width, path]
    const GLYPHS = {
      M: [0.82, 'M.075 1.1 V-.06 L.41 .6 L.745 -.06 V1.1'], A: [0.8, 'M.045 1.1 L.4 0 L.755 1.1 M.2 .72 H.6'],
      J: [0.54, 'M.465 0 V.7 A.2 .225 0 0 1 .075 .7 V.62'], O: [1, ''],
      R: [0.68, 'M.075 1 V.075 H.36 A.235 .235 0 0 1 .36 .57 H.075 M.34 .57 L.62 1'],
      2: [0.64, 'M.075 .33 V.3 A.245 .225 0 0 1 .565 .3 C.565 .5 .075 .66 .075 .925 H.61'],
      0: [0.66, 'M.33 .075 A.255 .255 0 0 0 .075 .33 V.67 A.255 .255 0 0 0 .585 .67 V.33 A.255 .255 0 0 0 .33 .075 Z'],
      7: [0.62, 'M.02 .075 H.55 L.2 1'], S: [0.62, 'M.55 .24 C.5 .02 .09 .02 .09 .28 C.09 .56 .55 .42 .55 .7 C.55 .99 .1 .99 .06 .73'],
      H: [0.68, 'M.075 0 V1 M.605 0 V1 M.075 .5 H.605'], N: [0.72, 'M.075 1.1 V-.06 L.645 1.06 V-.1'],
      G: [0.7, 'M.6 .27 C.54 .1 .42 .075 .35 .075 C.17 .075 .075 .22 .075 .5 C.075 .78 .17 .925 .35 .925 C.5 .925 .61 .84 .61 .6 V.54 H.36'],
      I: [0.15, 'M.075 0 V1'],
    };
    for (const glyph of Object.values(GLYPHS)) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', glyph[1]);
      glyph.push(new Path2D(glyph[1]), glyph[1] ? path.getTotalLength() + 0.05 : 1);
    }
    const SPACE = 0.5;
    const textWidth = (text, gap) => [...text].reduce((sum, ch) => sum + (ch === ' ' ? SPACE : GLYPHS[ch][0] + gap), -gap);
    const TITLE = 'MAJOR 2027';
    const TITLE_GAP = 0.17;
    const TITLE_WIDTH = textWidth(TITLE, TITLE_GAP);

    let W = 0;
    let H = 0;
    let u = 1;              // Size of foreground props.
    let box = null;
    let bank = 0;           // Waterline of the far bank.
    let quay = 0;           // Top of the quay in front.
    let S = 1;              // Pixels per metre at the far bank.
    let trioScale = 1;      // The same for the three towers, which stand further back.
    let pearl = 0;          // x of the Pearl Tower.
    let trio = [];          // Towers on the right: { kind, x }
    let title = null;       // { x, y, size, deck, left, right }
    let sunX = 0;
    let night = false;
    let c = {};
    let layers = null;
    let glints = [];
    let confetti = [];
    let clock = still.matches ? 11 : 0;

    // #rrggbb with alpha, so gradients always fade to their own color.
    const fade = (hex, alpha) => `${hex}${Math.round(clamp(alpha) * 255).toString(16).padStart(2, '0')}`;
    const up = metres => bank - metres * S;
    function atTrio(paintThem) {
      const near = S;
      S = trioScale;
      paintThem();
      S = near;
    }

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sky-horizon', 'sun', 'mist', 'mist-shade', 'far', 'near', 'near-shade', 'lit',
        'steel-light', 'steel', 'steel-dark', 'line', 'ruby-light', 'ruby', 'ruby-dark', 'column-light', 'column', 'column-dark',
        'window', 'green', 'green-dark', 'water-top', 'water', 'water-bottom', 'glint', 'radar', 'ping', 'letter-a', 'letter-b',
        'letter-side', 'letter-shine', 'aim', 'aim-light', 'aim-side', 'hull-light', 'hull', 'hull-dark', 'hull-trim', 'boat',
        'boat-shade', 'stone-light', 'stone', 'stone-shade', 'lamp', 'iron', 'shadow', 'gold-light', 'gold', 'gold-dark',
        'crystal-light', 'crystal', 'crystal-dark', 'op', 'op-mid', 'op-light', 'rim'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--msh-${name}`)]));
      night = SearcherSkins.cssVar('--msh-night') === '1';
      layers = null;
    }

    function resize(width, height) {
      // A tab can open in a window with no size yet; lay out for at least a tiny one.
      W = Math.max(width, 320);
      H = Math.max(height, 240);
      layers = null;
      box = SearcherSkins.searchBox();
      u = Math.max(0.5, Math.min(1.5, Math.min(W / 1440, H / 820)));
      bank = Math.round(H * 0.79);
      quay = Math.round(H - 40 * u);
      S = (bank - Math.max(H * 0.135, 76)) / 468;
      trioScale = (bank - Math.max(H * 0.1, 64)) / 632;
      pearl = Math.round(Math.min(W * 0.19, box.left * 0.6));
      const side = W - box.right;
      trio = side > 250 * S ? [['jinmao', 0.17], ['swfc', 0.45], ['tower', 0.75]].map(([kind, p]) => ({ kind, x: box.right + side * p }))
        : [{ kind: 'tower', x: box.right + side * 0.52 }];
      sunX = mix(W / 2, box.right, 0.55);
      const deck = H - 104 * u;
      const size = Math.min(deck - box.bottom - 24 * u, W * 0.42 / TITLE_WIDTH, 116);
      const x = (W - TITLE_WIDTH * size) / 2;
      title = size < 20 ? null : { size, x, y: deck - size, deck, left: x - 46 * u, right: x + TITLE_WIDTH * size + 78 * u };

      const random = seeded(51);
      // Light on the water: short strokes, longer toward the viewer.
      glints = Array.from({ length: 60 }, () => {
        const depth = random() ** 1.3;
        return { depth, x: random(), length: (6 + depth * 34) * u, rate: mix(0.4, 1.1, random()), phase: random() * TAU };
      });
      confetti = Array.from({ length: Math.round(Math.max(10, W / 60)) }, () => ({
        x: random(), y: random(), size: mix(1.6, 3.8, random()) * u, rate: mix(0.6, 1.2, random()), phase: random() * TAU, kind: Math.floor(random() * 4),
      }));
    }

    // ---- Painting helpers ----

    function layer(x, y, w, h, paint) {
      const ratio = devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w * ratio));
      canvas.height = Math.max(1, Math.ceil(h * ratio));
      const g = canvas.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.scale(ratio, ratio);
      g.translate(-x, -y);
      paint(g);
      return { canvas, w: canvas.width / ratio, h: canvas.height / ratio, draw: ctx => ctx.drawImage(canvas, x, y, canvas.width / ratio, canvas.height / ratio) };
    }
    function ramp(g, x0, y0, x1, y1, ...stops) {
      const fill = g.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((color, i) => fill.addColorStop(i / (stops.length - 1), color));
      return fill;
    }
    function halo(g, x, y, radius, color, alpha) {
      const fill = g.createRadialGradient(x, y, 0, x, y, radius);
      for (const [p, a] of [[0, 1], [0.2, 0.62], [0.45, 0.25], [0.7, 0.07], [1, 0]]) fill.addColorStop(p, fade(color, alpha * a));
      g.fillStyle = fill;
      g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    function poly(g, points, fill) {
      g.beginPath();
      points.forEach(([x, y]) => g.lineTo(x, y));
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
    }
    // A limb or hose: two circles joined by their tangents.
    function limb(g, x0, y0, r0, x1, y1, r1) {
      const a = Math.atan2(y1 - y0, x1 - x0);
      const b = Math.acos(Math.max(-1, Math.min(1, (r0 - r1) / Math.hypot(x1 - x0, y1 - y0))));
      g.beginPath();
      g.arc(x0, y0, r0, a + b, a - b + TAU);
      g.arc(x1, y1, r1, a - b, a + b);
      g.closePath();
      g.fill();
    }
    function lettering(g, text, gap, paint) {
      let x = 0;
      for (const ch of text) {
        if (ch === ' ') { x += SPACE; continue; }
        g.save();
        g.translate(x, 0);
        paint(ch, GLYPHS[ch], x);
        g.restore();
        x += GLYPHS[ch][0] + gap;
      }
    }

    // A puff of vapor: soft lobes make the shape, then light from the upper left models it.
    // Stretched wide it serves as mist and cloud.
    function puffSprite(seed, light, body, shade) {
      const size = 220;
      const random = seeded(seed);
      return layer(0, 0, size, size, g => {
        const lobes = Array.from({ length: 30 }, () => {
          const a = random() * TAU;
          const r = Math.sqrt(random()) * size * 0.27;
          return [size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, size * mix(0.09, 0.2, random())];
        });
        const blob = (x, y, r, color, alpha, core) => {
          const fill = g.createRadialGradient(x, y, 0, x, y, r);
          for (const [p, a] of [[0, 1], [core, 0.92], [mix(core, 1, 0.45), 0.4], [mix(core, 1, 0.75), 0.1], [1, 0]]) fill.addColorStop(p, fade(color, alpha * a));
          g.fillStyle = fill;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        };
        for (const [x, y, r] of lobes) blob(x, y, r, body, 0.85, 0.35);
        g.globalCompositeOperation = 'source-atop';
        blob(size * 0.6, size * 0.92, size * 0.62, shade, 0.95, 0.3);
        blob(size * 0.38, size * 0.2, size * 0.42, light, 1, 0.25);
        for (const [x, y, r] of lobes) {
          const lit = clamp(1.15 - (x * 0.35 + y) / size);
          blob(x + r * 0.3, y + r * 0.45, r * 0.9, shade, 0.2, 0.1);
          blob(x - r * 0.22, y - r * 0.32, r * 0.75, light, 0.5 * lit, 0.1);
        }
      }).canvas;
    }

    // Upright cylinder.
    function tube(g, x, r, top, bottom, light, mid, dark) {
      g.fillStyle = ramp(g, x - r, 0, x + r, 0, mid, light, mid, dark);
      g.fillRect(x - r, top, r * 2, bottom - top);
    }
    function trace(g, points, close) {
      g.beginPath();
      for (const [x, y] of points) g.lineTo(x, y);
      if (close) g.closePath();
    }

    // ---- Skyline ----

    function paintSky(g) {
      g.fillStyle = ramp(g, 0, 0, 0, bank, c['sky-top'], c['sky-mid'], c['sky-low'], c['sky-horizon']);
      g.fillRect(0, 0, W, H);
      const random = seeded(9);
      if (night) {
        g.fillStyle = '#ffffff';
        for (let i = 0; i < W / 14; i++) {
          g.globalAlpha = 0.15 + random() * 0.5;
          g.beginPath();
          g.arc(random() * W, random() ** 1.7 * bank * 0.55, 0.35 + random() * 0.6, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;
        halo(g, pearl, bank, W * 0.36, c.ruby, 0.3);
        halo(g, W * 0.86, bank, W * 0.34, c.radar, 0.16);
      } else {
        const y = Math.max(H * 0.19, 100);
        halo(g, sunX, y, Math.min(W, H) * 0.7, c.sun, 0.9);
        halo(g, sunX, y, 90 * u, '#ffffff', 0.8);
        g.fillStyle = ramp(g, 0, y - 24 * u, 0, y + 24 * u, '#ffffff', c['sky-horizon']);
        g.beginPath();
        g.arc(sunX, y, 24 * u, 0, TAU);
        g.fill();
      }
      // Thin winter cloud streaks.
      const sprites = [5, 17, 29].map(seed => puffSprite(seed, c.mist, c.mist, c['mist-shade']));
      for (const [cx, cy, width, rise, alpha] of [[0.86, 0.27, 0.42, 0.05, 0.6], [0.12, 0.2, 0.34, 0.04, 0.5], [0.45, 0.13, 0.3, 0.025, 0.4], [0.5, 0.5, 0.7, 0.05, 0.5]]) {
        for (let i = 0; i < 44; i++) {
          const p = random() + random() - 1;
          const size = mix(0.5, 1.2, random()) * rise * H * (1.5 - Math.abs(p));
          g.globalAlpha = alpha * (night ? 0.22 : 0.6);
          g.drawImage(sprites[i % 3], cx * W + p * width * W * 0.5 - size * 2, cy * H - random() * rise * H - size * 0.4, size * 4, size * 0.8);
        }
      }
      g.globalAlpha = 1;
    }

    // An anonymous tower: { x, w, h (metres), top, seed }, in one of a few silhouettes.
    function paintBlock(g, b, tones) {
      const random = seeded(b.seed);
      const { x, w } = b;
      const y = up(b.h);
      const r = w / 2;
      const lit = sunX > x ? 1 : -1;
      const crown = {
        flat: [[-r, y], [r, y]],
        step: [[-r, y + 12 * S], [-r * 0.66, y + 12 * S], [-r * 0.66, y + 4 * S], [-r * 0.36, y + 4 * S], [-r * 0.36, y], [r * 0.36, y], [r * 0.36, y + 4 * S], [r * 0.66, y + 4 * S], [r * 0.66, y + 12 * S], [r, y + 12 * S]],
        slant: [[-r, y + 20 * S], [r, y]],
        curve: Array.from({ length: 13 }, (_, i) => [mix(-r, r, i / 12), y + (1 - Math.cos((i / 12 - 0.3) * 1.5)) * 34 * S]),
        point: [[-r, y + 22 * S], [0, y], [r, y + 22 * S]],
      }[b.top];
      const shape = [[-r, bank], ...crown, [r, bank]].map(([dx, dy]) => [x + dx, dy]);
      if (b.top === 'step' || b.top === 'point') {
        g.fillStyle = tones[1];
        g.fillRect(x - 0.7 * S, y - 20 * S, 1.4 * S, 24 * S);
      }
      g.save();
      trace(g, shape, true);
      g.fillStyle = ramp(g, x - r * lit, 0, x + r * lit, 0, tones[2], tones[1], tones[1], tones[0]);
      g.fill();
      g.clip();
      if (tones[3]) {
        // Floors and mullions, then a few lit windows at night.
        g.fillStyle = fade(c.line, night ? 0.08 : 0.26);
        for (let row = y; row < bank; row += 4.4 * S) g.fillRect(x - r, row, w, Math.max(0.5, 0.9 * S));
        const columns = Math.max(3, Math.round(w / (6 * S)));
        g.fillStyle = fade(tones[2], 0.4);
        for (let i = 1; i < columns; i++) g.fillRect(x - r + w * i / columns, y, Math.max(0.5, 0.7 * S), H);
        g.fillStyle = tones[0];
        g.globalAlpha = 0.55;
        g.fillRect(lit > 0 ? x + r - w * 0.09 : x - r, y, w * 0.09, H);
        g.globalAlpha = 1;
        if (night) {
          for (let row = y + 5 * S; row < bank; row += 4.4 * S) {
            for (let i = 0; i < columns; i++) {
              if (random() > 0.34) continue;
              g.fillStyle = fade(random() > 0.18 ? c.window : c.line, 0.35 + random() * 0.55);
              g.fillRect(x - r + w * (i + 0.2) / columns, row, w * 0.6 / columns, Math.max(1, 2.3 * S));
            }
          }
        }
      }
      // Mist hides the foot.
      g.fillStyle = ramp(g, 0, up(120), 0, bank, fade(c.mist, 0), fade(c.mist, night ? 0.22 : 0.6));
      g.fillRect(x - r, up(120), w, 120 * S);
      g.restore();
    }

    // Oriental Pearl Tower, 468 m: tripod legs, three shafts, big and small spheres, needle.
    function paintPearl(g, x) {
      const shaft = [c['column-light'], c.column, c['column-dark']];
      const beam = (x0, m0, x1, m1, w) => {
        const [y0, y1] = [up(m0), up(m1)];
        poly(g, [[x + x0 * S - w * S, y0], [x + x1 * S - w * S, y1], [x + x1 * S + w * S, y1], [x + x0 * S + w * S, y0]],
          ramp(g, x + x0 * S - w * S, 0, x + x0 * S + w * S, 0, c.column, c['column-light'], c['column-dark']));
      };
      beam(-44, 0, -9, 82, 3.6);
      beam(44, 0, 9, 82, 3.6);
      beam(14, 0, 4, 78, 3);
      for (const dx of [0, -10.5, 10.5]) tube(g, x + dx * S, 4.4 * S, up(262), up(0), ...shaft);
      // Ties between the shafts.
      for (let m = 14; m < 250; m += 9) {
        g.fillStyle = fade(c['column-dark'], 0.5);
        g.fillRect(x - 12 * S, up(m), 24 * S, Math.max(0.6, 0.9 * S));
      }
      const sphere = (m, r, detail) => {
        const y = up(m);
        const R = r * S;
        const lit = sunX > x && !night ? 1 : -1;
        const fill = g.createRadialGradient(x + lit * R * 0.38, y - R * 0.42, R * 0.05, x, y, R);
        [[0, c['ruby-light']], [0.42, c.ruby], [0.8, c['ruby-dark']], [1, night ? c.ruby : c['ruby-dark']]].forEach(([p, color]) => fill.addColorStop(p, color));
        g.fillStyle = fill;
        g.beginPath();
        g.arc(x, y, R, 0, TAU);
        g.fill();
        if (!detail) return;
        g.save();
        g.clip();
        // Triangular glazing: parallels and meridians.
        g.strokeStyle = fade(c['ruby-light'], night ? 0.5 : 0.42);
        g.lineWidth = Math.max(0.5, 0.45 * S);
        for (const k of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
          g.beginPath();
          g.ellipse(x, y + k * R, Math.sqrt(1 - k * k) * R, R * 0.09, 0, 0, Math.PI);
          g.stroke();
        }
        for (const k of [-0.8, -0.45, 0, 0.45, 0.8]) {
          g.beginPath();
          g.ellipse(x, y, Math.abs(k) * R + 0.01, R, 0, -Math.PI / 2, Math.PI / 2, k < 0);
          g.stroke();
        }
        // Observation deck around the equator.
        g.fillStyle = c['column-dark'];
        g.fillRect(x - R, y - 1.6 * S, R * 2, 4.4 * S);
        g.fillStyle = night ? c.window : c['column-light'];
        for (let i = -11; i <= 11; i++) {
          const a = (i / 12) * Math.PI / 2;
          g.fillRect(x + Math.sin(a) * R, y - 0.7 * S, Math.max(0.8, Math.cos(a) * 2 * S), 2.4 * S);
        }
        g.restore();
      };
      for (const m of [138, 160, 182, 204, 226]) sphere(m, 6.2, false);
      sphere(93, 25, true);
      sphere(272, 22.5, true);
      for (const [m, r] of [[66, 13], [120, 13], [249, 12], [296, 11]]) {
        g.fillStyle = c.column;
        g.fillRect(x - r * S, up(m), r * 2 * S, 2.6 * S);
        g.fillStyle = c['column-light'];
        g.fillRect(x - r * S, up(m), r * 2 * S, 0.9 * S);
      }
      // Upper shaft, space module and needle.
      tube(g, x, 4.6 * S, up(338), up(294), ...shaft);
      for (let m = 302; m < 334; m += 6) { g.fillStyle = fade(c['column-dark'], 0.45); g.fillRect(x - 4.6 * S, up(m), 9.2 * S, 0.8 * S); }
      sphere(343, 8, false);
      g.fillStyle = c['column-light'];
      g.fillRect(x - 7 * S, up(344), 14 * S, 1.2 * S);
      tube(g, x, 3 * S, up(378), up(350), ...shaft);
      tube(g, x, 1.9 * S, up(412), up(378), ...shaft);
      tube(g, x, 1.1 * S, up(442), up(412), ...shaft);
      poly(g, [[x - 0.8 * S, up(442)], [x, up(468)], [x + 0.8 * S, up(442)]], c['column-light']);
      for (const m of [378, 412]) { g.fillStyle = c.ruby; g.fillRect(x - 3.4 * S, up(m), 6.8 * S, 1.6 * S); }
      if (night) {
        halo(g, x, up(272), 70 * S, c.ruby, 0.42);
        halo(g, x, up(93), 82 * S, c.ruby, 0.42);
        halo(g, x, up(343), 30 * S, c.ruby, 0.4);
      }
    }
    // The riverside convention hall with its two glass globes.
    function paintHall(g, x) {
      const y = up(0);
      g.fillStyle = ramp(g, 0, up(48), 0, y, c['steel-light'], c.steel);
      g.fillRect(x - 40 * S, up(46), 120 * S, 46 * S);
      g.fillStyle = night ? fade(c.window, 0.8) : fade(c['steel-dark'], 0.45);
      for (let m = 6; m < 42; m += 7) for (let dx = -36; dx < 76; dx += 6) g.fillRect(x + dx * S, up(m + 3.5), 4 * S, 3 * S);
      for (const [dx, r] of [[-38, 25], [80, 19]]) {
        const cx = x + dx * S;
        const cy = up(r * 0.86);
        const fill = g.createRadialGradient(cx + r * 0.3 * S, cy - r * 0.45 * S, 0, cx, cy, r * S);
        fill.addColorStop(0, c['steel-light']);
        fill.addColorStop(0.6, c.steel);
        fill.addColorStop(1, c['steel-dark']);
        g.fillStyle = fill;
        g.beginPath();
        g.arc(cx, cy, r * S, 0, TAU);
        g.fill();
        g.strokeStyle = fade(c.line, night ? 0.45 : 0.6);
        g.lineWidth = 0.6;
        for (const k of [0.3, 0.68]) { g.beginPath(); g.ellipse(cx, cy, r * k * S, r * S, 0, 0, TAU); g.stroke(); }
        for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.ellipse(cx, cy + k * r * S, Math.sqrt(1 - k * k) * r * S, r * 0.12 * S, 0, 0, TAU); g.stroke(); }
      }
    }

    // Jin Mao, 421 m: a pagoda of ever shorter tiers, each flaring a little at its top.
    function paintJinMao(g, x) {
      const tiers = [];
      let m = 0;
      let height = 58;
      let half = 27;
      while (tiers.length < 13) {
        tiers.push([m, height, half]);
        m += height;
        height = Math.max(11, height * 0.84);
        half -= tiers.length < 8 ? 0.75 : 2.2;
      }
      for (const [base, h, r] of tiers) {
        const foot = [up(base), r * S];
        const head = [up(base + h), (r + 1.1) * S];
        const face = [[x - foot[1], foot[0]], [x - head[1], head[0]], [x + head[1], head[0]], [x + foot[1], foot[0]]];
        poly(g, face, ramp(g, x - head[1], 0, x + head[1], 0, c['steel-light'], c.steel, c.steel, c['steel-dark']));
        // The recessed corners and the protruding middle bay.
        for (const [a, b, color, alpha] of [[-1, -0.74, c['steel-dark'], 0.32], [0.72, 1, c['steel-dark'], 0.5], [-0.3, 0.3, c['steel-light'], 0.35]]) {
          poly(g, [[x + a * foot[1], foot[0]], [x + a * head[1], head[0]], [x + b * head[1], head[0]], [x + b * foot[1], foot[0]]], fade(color, alpha));
        }
        g.strokeStyle = fade(c.line, night ? 0.22 : 0.4);
        g.lineWidth = Math.max(0.4, 0.4 * S);
        g.beginPath();
        for (let i = -7; i <= 7; i++) { g.moveTo(x + (i / 7.5) * foot[1], foot[0]); g.lineTo(x + (i / 7.5) * head[1], head[0]); }
        g.stroke();
        g.fillStyle = fade(c['steel-dark'], 0.6);
        g.fillRect(x - head[1], head[0] + 1.4 * S, head[1] * 2, 1.6 * S);
        g.fillStyle = night ? c.window : c.line;
        g.fillRect(x - head[1] - 0.8 * S, head[0], head[1] * 2 + 1.6 * S, 1.5 * S);
      }
      const top = m;
      for (const [r, y0, y1] of [[8, 0, 9], [5.4, 9, 18], [3.2, 18, 27], [1.4, 27, 44]]) tube(g, x, r * S, up(top + y1), up(top + y0), c['steel-light'], c.steel, c['steel-dark']);
      poly(g, [[x - 1.2 * S, up(top + 44)], [x, up(421)], [x + 1.2 * S, up(top + 44)]], c['steel-light']);
      if (night) halo(g, x, up(top), 46 * S, c.window, 0.4);
    }

    // World Financial Center, 492 m: a square prism sheared by two arcs, open near the top.
    function paintSwfc(g, x) {
      const at = (dx, m) => [x + dx * S, up(m)];
      const outline = [at(-29, 0), at(-29, 150), at(-26.5, 330), at(-23.5, 492), at(23.5, 492), at(26.5, 330), at(29, 150), at(29, 0)];
      const hole = [at(-14.5, 432), at(-19.5, 474), at(19.5, 474), at(14.5, 432)];
      const body = new Path2D();
      for (const shape of [outline, hole]) { shape.forEach(([px, py], i) => (i ? body.lineTo(px, py) : body.moveTo(px, py))); body.closePath(); }
      g.save();
      g.fillStyle = ramp(g, x - 29 * S, 0, x + 29 * S, 0, c['steel-light'], c.steel, c['steel-dark']);
      g.fill(body, 'evenodd');
      g.clip(body, 'evenodd');
      // The arcs that shave the corners away toward the top.
      for (const [side, color, alpha] of [[-1, c['steel-light'], 0.55], [1, c['steel-dark'], 0.6]]) {
        g.fillStyle = fade(color, alpha);
        g.beginPath();
        g.moveTo(...at(side * 30, -5));
        g.quadraticCurveTo(...at(side * 27, 250), ...at(side * 5, 432));
        g.lineTo(...at(side * 30, 492));
        g.fill();
        g.strokeStyle = fade(c.line, 0.65);
        g.lineWidth = Math.max(0.6, 0.7 * S);
        g.beginPath();
        g.moveTo(...at(side * 30, -5));
        g.quadraticCurveTo(...at(side * 27, 250), ...at(side * 5, 432));
        g.stroke();
      }
      g.fillStyle = fade(c.line, night ? 0.16 : 0.3);
      for (let m = 4; m < 492; m += 5.2) g.fillRect(x - 30 * S, up(m), 60 * S, Math.max(0.4, 0.8 * S));
      g.fillStyle = fade(c['steel-dark'], 0.55);
      for (const m of [66, 146, 226, 306, 386]) g.fillRect(x - 30 * S, up(m + 5), 60 * S, 4 * S);
      if (night) {
        const random = seeded(61);
        for (let m = 8; m < 425; m += 5.2) for (let dx = -27; dx < 27; dx += 4) if (random() > 0.78) { g.fillStyle = fade(c.window, 0.3 + random() * 0.5); g.fillRect(x + dx * S, up(m + 2.6), 2.6 * S, 2 * S); }
      }
      g.restore();
      g.strokeStyle = night ? c.line : c['steel-light'];
      g.lineWidth = Math.max(0.8, 1.2 * S);
      trace(g, hole, true);
      g.stroke();
      if (night) halo(g, x, up(458), 48 * S, c.line, 0.45);
    }

    // Shanghai Tower, 632 m: a rounded triangle that turns 120 degrees as it narrows.
    // Mullions follow the turn, and a deep notch spirals up into the open crown.
    function paintTower(g, x) {
      const TOP = 632;
      const radius = m => mix(43, 23.5, (m / TOP) ** 0.92) * S * (1 + 0.035 * Math.sin(m / TOP * 5.2));
      const spin = m => (m / TOP) * 2.1;
      const point = (angle, m) => [x + Math.sin(angle + spin(m)) * radius(m), up(m)];
      const crown = q => TOP - 30 * smooth(q); // The parapet spirals down to the right.
      const shape = [];
      for (let m = 0; m <= TOP; m += 12) shape.push([x - radius(m), up(m)]);
      for (let i = 0; i <= 12; i++) shape.push([x + mix(-1, 1, i / 12) * radius(TOP), up(crown(i / 12)) - Math.sin(i / 12 * Math.PI) * 2 * S]);
      for (let m = TOP - 34; m >= 0; m -= 12) shape.push([x + radius(m), up(m)]);
      g.save();
      trace(g, shape, true);
      const lit = sunX > x || night ? 1 : -1;
      g.fillStyle = ramp(g, x + lit * 43 * S, 0, x - lit * 43 * S, 0, c['steel-light'], c['steel-light'], c.steel, c.steel, c['steel-dark']);
      g.fill();
      g.clip();
      // A darker second skin on the side turned away.
      g.beginPath();
      for (let m = 0; m <= TOP; m += 12) g.lineTo(...point(0.35, m));
      g.lineTo(x + 60 * S, up(TOP));
      g.lineTo(x + 60 * S, up(0));
      g.closePath();
      g.fillStyle = fade(c['steel-dark'], 0.34);
      g.fill();
      g.lineWidth = Math.max(0.4, 0.5 * S);
      for (let k = 0; k < 42; k++) {
        const angle = (k / 42) * TAU;
        g.beginPath();
        let pen = false;
        for (let m = 0; m <= TOP; m += 12) {
          const front = Math.cos(angle + spin(m)) > 0.05;
          if (front) g[pen ? 'lineTo' : 'moveTo'](...point(angle, m));
          pen = front;
        }
        g.strokeStyle = fade(c.line, night ? 0.24 : 0.45);
        g.stroke();
      }
      // Nine stacked zones, marked by their service floors.
      for (let m = 6; m < TOP; m += 6.4) {
        g.fillStyle = fade(c.line, night ? 0.08 : 0.2);
        g.fillRect(x - radius(m), up(m), radius(m) * 2, Math.max(0.4, 0.7 * S));
      }
      for (let k = 1; k < 9; k++) {
        const m = k * 66;
        g.strokeStyle = fade(c['steel-dark'], 0.55);
        g.lineWidth = 2.4 * S;
        g.beginPath();
        g.ellipse(x, up(m), radius(m), 3 * S, 0, 0, Math.PI);
        g.stroke();
        g.strokeStyle = fade(night ? c.window : c.line, 0.75);
        g.lineWidth = Math.max(0.6, 0.8 * S);
        g.stroke();
      }
      // The notch.
      for (const [offset, width, color, alpha] of [[0, 5.5, c['steel-dark'], 0.75], [0.09, 1.1, c.line, 0.95]]) {
        g.beginPath();
        for (let m = 0; m <= TOP; m += 10) g.lineTo(...point(-1.35 + offset, m));
        g.strokeStyle = fade(color, alpha);
        g.lineWidth = width * S;
        g.stroke();
      }
      if (night) {
        const random = seeded(23);
        for (let i = 0; i < 260; i++) {
          const m = Math.floor(random() * 90) * 6.4 + 8;
          const angle = random() * TAU;
          if (Math.cos(angle + spin(m)) < 0.2) continue;
          const [px, py] = point(angle, m);
          g.fillStyle = fade(c.window, 0.3 + random() * 0.5);
          g.fillRect(px, py - 3 * S, 2.4 * S, 2.2 * S);
        }
      }
      // Looking into the open crown.
      g.fillStyle = ramp(g, 0, up(TOP), 0, up(TOP - 40), fade(night ? c.line : c['steel-light'], 0.8), fade(night ? c.line : c['steel-light'], 0));
      g.fillRect(x - 40 * S, up(TOP), 80 * S, 40 * S);
      g.restore();
      if (night) halo(g, x, up(TOP - 14), 50 * S, c.line, 0.4);
    }

    function paintSkyline(g) {
      const random = seeded(14);
      const tops = ['flat', 'step', 'slant', 'curve', 'point', 'flat'];
      const hazy = [c.far, c.far, c.far];
      const solid = [c.lit, c.near, c['near-shade'], true];
      // Far rows, then a nearer one that leaves room for the landmarks.
      for (const [step, low, high, tones, alpha] of [[34, 60, 190, hazy, 0.55], [46, 50, 150, [c.lit, c.far, c.near], 0.85], [58, 40, 215, solid, 1]]) {
        for (let x = -20 * S; x < W + 30 * S; x += step * S * mix(0.8, 1.35, random())) {
          const w = step * S * mix(0.62, 0.95, random());
          const edge = Math.abs(x / W - 0.5) * 2; // Lower behind the search box and the title.
          const h = mix(low, high, random() ** 1.4) * mix(0.62, 1, smooth(edge * 1.3));
          const blocked = tones[3] && [[pearl, 58], ...trio.map(item => [item.x, 34])].some(([lx, r]) => Math.abs(lx - x) < r * S + w / 2);
          const b = { x, w, h, top: tops[Math.floor(random() * 6)], seed: 1 + Math.floor(random() * 1e6) };
          if (blocked) continue;
          g.globalAlpha = alpha;
          paintBlock(g, b, tones);
        }
      }
      g.globalAlpha = 1;
      const paints = { jinmao: paintJinMao, swfc: paintSwfc, tower: paintTower };
      atTrio(() => trio.forEach(item => paints[item.kind](g, item.x)));
      if (box.left > 160 * u) paintHall(g, pearl + 108 * S);
      paintPearl(g, pearl);
      // Mist around the feet of the towers.
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = ramp(g, 0, up(130), 0, bank, fade(c.mist, 0), fade(c.mist, night ? 0.25 : 0.62));
      g.fillRect(0, up(130), W, 130 * S);
      g.globalCompositeOperation = 'source-over';
      // Riverside park: trees, embankment and its lamps.
      for (let x = -6; x < W + 10; x += mix(5, 10, random()) * u) {
        const r = mix(4, 8.5, random()) * u;
        g.fillStyle = random() > 0.5 ? c.green : c['green-dark'];
        g.beginPath();
        g.ellipse(x, bank - 5 * u, r, r * mix(0.7, 1.1, random()), 0, Math.PI, 0);
        g.fill();
      }
      g.fillStyle = c['green-dark'];
      g.fillRect(0, bank - 6 * u, W, 3 * u);
      g.fillStyle = ramp(g, 0, bank - 4 * u, 0, bank, c['stone-light'], c['stone-shade']);
      g.fillRect(0, bank - 4 * u, W, 4 * u);
      for (let x = 12 * u; x < W; x += 27 * u) {
        if (night) halo(g, x, bank - 9 * u, 9 * u, c.lamp, 0.8);
        g.fillStyle = c.lamp;
        g.fillRect(x - 0.7 * u, bank - 10 * u, 1.4 * u, 2 * u);
      }
    }

    // Moving facade lights: two sets that breathe in turn, added over the skyline at night.
    function paintLights(g, set) {
      const strip = (x0, m0, x1, m1, color, width = 1.6) => {
        for (const [w, alpha] of [[width * 4, 0.16], [width, 0.95]]) {
          g.strokeStyle = fade(color, alpha);
          g.lineWidth = Math.max(0.9, w * S);
          g.beginPath();
          g.moveTo(x0, up(m0));
          g.lineTo(x1, up(m1));
          g.stroke();
        }
      };
      g.lineCap = 'round';
      // Rings of light climb the Pearl's shafts and wrap its spheres.
      for (let m = 20 + set * 7; m < 246; m += 14) strip(pearl - 12 * S, m, pearl + 12 * S, m, set ? c.radar : c.ruby, 1.1);
      for (const [m, r] of [[93, 25], [272, 22.5]]) {
        for (let k = -0.8 + set * 0.2; k < 0.9; k += 0.4) {
          g.strokeStyle = fade(set ? c.radar : c['ruby-light'], 0.8);
          g.lineWidth = Math.max(0.8, 1.1 * S);
          g.beginPath();
          g.ellipse(pearl, up(m) + k * r * S, Math.sqrt(1 - k * k) * r * S, r * 0.12 * S, 0, 0, Math.PI);
          g.stroke();
        }
      }
      atTrio(() => trio.forEach(item => {
        if (item.kind === 'tower') {
          for (let k = set; k < 9; k += 2) strip(item.x - (38 - k * 2) * S, 66 * k + 24, item.x + (38 - k * 2) * S, 66 * k + 24, set ? c.ruby : c.radar, 1.8);
        } else if (item.kind === 'swfc') {
          if (set) { strip(item.x - 28 * S, 20, item.x - 24 * S, 486, c.line); strip(item.x + 28 * S, 20, item.x + 24 * S, 486, c.line); } else strip(item.x - 21 * S, 482, item.x + 21 * S, 482, c.ruby, 2.6);
        } else for (let m = 58 + set * 48; m < 330; m += 62) strip(item.x - 24 * S, m, item.x + 24 * S, m, c.window, 1.6);
      }))
    }

    // ---- River ----

    function paintWater(g) {
      g.fillStyle = ramp(g, 0, bank, 0, H, c['water-top'], c.water, c['water-bottom']);
      g.fillRect(0, bank, W, H - bank);
      const random = seeded(66);
      for (let i = 0; i < W * 0.5; i++) {
        const depth = random() ** 1.4;
        g.fillStyle = fade(random() > 0.55 ? c.glint : c['water-bottom'], night ? 0.05 : 0.16);
        g.fillRect(random() * W, bank + 3 + depth * (H - bank), mix(8, 60, depth) * u, 0.7 + depth);
      }
    }
    const SQUASH = 0.42;
    function drawReflection(ctx, t) {
      const ratio = devicePixelRatio || 1;
      const depth = quay - bank;
      const slice = Math.max(3, Math.round(3 * u));
      for (let d = 0; d < depth; d += slice) {
        const y = bank - (d + slice) / SQUASH;
        if (y < 0) break;
        const sway = Math.sin(d * 0.21 - t * 1.1) * (0.5 + d * 0.03) + Math.sin(d * 0.07 + t * 0.5) * d * 0.012;
        ctx.globalAlpha = (night ? 0.72 : 0.5) * (1 - d / depth * 0.75);
        ctx.drawImage(layers.mirror.canvas, 0, Math.round(d * ratio), Math.round(W * ratio), Math.round(slice * ratio), sway, bank + d, W, slice);
      }
      ctx.globalAlpha = 1;
    }
    function drawGlints(ctx, t) {
      ctx.strokeStyle = c.glint;
      ctx.lineCap = 'round';
      const depth = quay - bank;
      for (const glint of glints) {
        // Brightest below the sun, or below the neon of the two shores.
        const near = night ? Math.max(1 - Math.abs(glint.x * W - pearl) / (W * 0.25), 1 - Math.abs(glint.x - 0.86) / 0.22) : 1 - Math.abs(glint.x * W - sunX) / (W * 0.3);
        const alpha = 0.6 * mix(0.25, 1, clamp(near)) * (0.5 + 0.5 * Math.sin(t * glint.rate + glint.phase));
        if (alpha < 0.03) continue;
        const y = bank + 4 + glint.depth * (depth - 8);
        const x = glint.x * W + Math.sin(t * 0.3 + glint.phase) * 6;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 0.7 + glint.depth;
        ctx.beginPath();
        ctx.moveTo(x - glint.length / 2, y);
        ctx.lineTo(x + glint.length / 2, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // A river cruiser, 150 wide, waterline at y = 0.
    function paintBoat(g) {
      g.fillStyle = ramp(g, 0, -12, 0, 1, c.hull, c['hull-dark']);
      g.beginPath();
      g.moveTo(2, -10); g.lineTo(147, -12); g.quadraticCurveTo(141, -3, 132, 1); g.lineTo(12, 1); g.quadraticCurveTo(4, -2, 2, -10);
      g.fill();
      g.fillStyle = c['hull-trim'];
      g.fillRect(4, -10.6, 139, 1.4);
      for (const [x, y, w, h] of [[10, -20, 118, 9], [18, -29, 98, 9], [28, -36, 62, 7]]) {
        g.fillStyle = ramp(g, 0, y, 0, y + h, c.boat, c['boat-shade']);
        g.beginPath(); g.roundRect(x, y, w, h, [2, 5, 0, 0]); g.fill();
        g.fillStyle = night ? c.window : c['steel-dark'];
        for (let i = 0; i < Math.floor((w - 10) / 6); i++) g.fillRect(x + 5 + i * 6, y + 2.6, 4, 3.6);
        g.fillStyle = night ? c.ruby : c.line;
        g.fillRect(x - 2, y - 0.9, w + 5, 1.3);
      }
      g.fillStyle = c['boat-shade'];
      g.fillRect(48, -48, 1.4, 12);
      g.fillRect(43, -44, 12, 1);
      poly(g, [[49.4, -48], [60, -45.5], [49.4, -43]], c['hull-trim']);
      if (night) for (const x of [22, 62, 104]) halo(g, x, -22, 34, x === 62 ? c.radar : c.ruby, 0.35);
    }
    function drawBoat(ctx) {
      const w = 150 * u;
      // It starts in the open water between the barge and the players.
      const x = W + w - ((clock * 7 * u + W * 0.12 + w) % (W + w * 3));
      const y = bank + 15 * u;
      ctx.save();
      ctx.translate(x, y + Math.sin(clock * 0.7) * 0.6);
      ctx.save();
      ctx.scale(-1, -0.55); // Reflection.
      ctx.globalAlpha = 0.3;
      ctx.drawImage(layers.boat.canvas, -12 * u, -54 * u, layers.boat.w, layers.boat.h);
      ctx.restore();
      ctx.scale(-1, 1); // It sails to the left.
      ctx.drawImage(layers.boat.canvas, -12 * u, -54 * u, layers.boat.w, layers.boat.h);
      ctx.restore();
    }

    // The sign barge: hull with the city name, wheelhouse, and a truss holding the letters.
    function paintBarge(g) {
      const { x, y, size, deck, left, right } = title;
      const width = TITLE_WIDTH * size;
      g.strokeStyle = fade(night ? c['hull-light'] : c.hull, night ? 0.5 : 0.26);
      g.lineWidth = Math.max(0.7, 1.1 * u);
      const rows = [y + size * 0.16, y + size * 0.58];
      g.beginPath();
      for (const row of rows) { g.moveTo(x - 8 * u, row); g.lineTo(x + width + 8 * u, row); }
      const bay = size * 0.62;
      const bays = Math.round((width + 16 * u) / bay);
      for (let i = 0; i <= bays; i++) {
        const px = mix(x - 8 * u, x + width + 8 * u, i / bays);
        g.moveTo(px, rows[0]);
        g.lineTo(px, deck);
        if (i === bays) break;
        const next = mix(x - 8 * u, x + width + 8 * u, (i + 1) / bays);
        g.moveTo(px, rows[i % 2]);
        g.lineTo(next, rows[(i + 1) % 2]);
      }
      g.stroke();
      // Wheelhouse at the stern.
      const k = u;
      g.save();
      g.translate(right - 60 * k, deck);
      g.scale(k, k);
      g.fillStyle = ramp(g, 0, -34, 0, 0, c.boat, c['boat-shade']);
      g.beginPath(); g.roundRect(4, -20, 44, 21, 2); g.fill();
      g.beginPath(); g.roundRect(10, -37, 30, 18, [4, 4, 0, 0]); g.fill();
      g.fillStyle = night ? c.window : c['steel-dark'];
      for (const dx of [13, 22, 31]) { g.beginPath(); g.roundRect(dx, -33, 7, 8, 1); g.fill(); }
      for (const dx of [10, 21, 32]) { g.beginPath(); g.arc(dx + 4, -10, 2.8, 0, TAU); g.fill(); }
      g.fillStyle = c['hull-trim'];
      g.fillRect(7, -39, 36, 2.6);
      g.fillStyle = c.iron;
      g.fillRect(24, -54, 1.6, 16);
      g.fillRect(19, -49, 12, 1.2);
      if (night) { halo(g, 25, -55, 12, c.ping, 0.9); halo(g, 26, -29, 26, c.window, 0.4); }
      g.restore();
      // Hull.
      const h = 33 * u;
      g.beginPath();
      g.moveTo(left - 10 * u, deck - 3 * u);
      g.lineTo(right + 4 * u, deck - 1 * u);
      g.lineTo(right - 6 * u, deck + h);
      g.lineTo(left + 20 * u, deck + h);
      g.quadraticCurveTo(left, deck + h * 0.7, left - 10 * u, deck - 3 * u);
      g.closePath();
      g.fillStyle = ramp(g, 0, deck, 0, deck + h, c['hull-light'], c.hull, c['hull-dark']);
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = c['hull-trim'];
      g.fillRect(left - 20 * u, deck + h * 0.8, right - left + 40 * u, 2 * u);
      g.fillStyle = c['stone-light'];
      g.fillRect(left - 20 * u, deck - 3 * u, right - left + 40 * u, 3.4 * u);
      g.fillStyle = fade(c['hull-dark'], 0.5);
      for (let px = left + 24 * u; px < right; px += 54 * u) g.fillRect(px, deck + 1 * u, 1 * u, h);
      g.restore();
      // Tire fenders.
      for (const px of [left + 40 * u, left + 78 * u, right - 72 * u, right - 34 * u]) {
        g.strokeStyle = c.iron;
        g.lineWidth = 3.4 * u;
        g.beginPath(); g.arc(px, deck + 14 * u, 6 * u, 0, TAU); g.stroke();
        g.strokeStyle = fade(c['hull-light'], 0.9);
        g.lineWidth = 0.9 * u;
        g.beginPath(); g.arc(px, deck + 14 * u, 7.2 * u, Math.PI * 1.05, Math.PI * 1.75); g.stroke();
      }
      const name = 'SHANGHAI';
      const cap = 14 * u;
      const span = textWidth(name, 0.5) * cap;
      g.save();
      g.translate((left + right) / 2 - span / 2, deck + 7.5 * u);
      g.scale(cap, cap);
      g.beginPath();
      g.rect(0, 0, span, 1);
      g.clip();
      g.lineWidth = 0.15;
      g.strokeStyle = night ? c['aim-light'] : c.boat;
      lettering(g, name, 0.5, (ch, [, , path]) => g.stroke(path));
      g.restore();
      for (const side of [-1, 1]) {
        g.fillStyle = c.aim;
        for (let i = 0; i < 3; i++) g.fillRect((left + right) / 2 + side * (span / 2 + (16 + i * 12) * u) - 4 * u, deck + 13.7 * u, 8 * u, 1.8 * u);
      }
    }

    // ---- Quay ----

    function paintQuay(g) {
      g.fillStyle = ramp(g, 0, quay, 0, H, c.stone, c['stone-shade']);
      g.fillRect(0, quay, W, H - quay);
      const random = seeded(3);
      for (let i = 0; i < W / 2; i++) {
        g.fillStyle = fade(random() > 0.5 ? c['stone-light'] : c['stone-shade'], 0.35);
        g.fillRect(random() * W, quay + random() * 40 * u, 1.4, 0.9);
      }
      g.fillStyle = c['stone-light'];
      g.fillRect(0, quay, W, 8 * u);
      g.fillStyle = fade(c['stone-shade'], 0.9);
      g.fillRect(0, quay + 8 * u, W, 3 * u);
      // Granite blocks with a sunk panel, a familiar edge on the Bund.
      const block = 96 * u;
      const offset = (W / 2) % block;
      for (let x = offset - block; x < W; x += block) {
        g.fillStyle = fade(c['stone-shade'], 0.55);
        g.beginPath(); g.roundRect(x + 12 * u, quay + 17 * u, block - 24 * u, 15 * u, 2 * u); g.fill();
        g.fillStyle = fade(c['stone-light'], 0.7);
        g.fillRect(x + 13 * u, quay + 31.4 * u, block - 26 * u, 1.2 * u);
        g.fillStyle = fade(c['stone-shade'], 0.85);
        g.fillRect(x, quay + 11 * u, 1.3 * u, H);
      }
    }
    // Bund street lamp with three globes, 190 high.
    function paintLamp(g, x) {
      g.save();
      g.translate(x, quay + 3 * u);
      g.scale(u, u);
      const metal = ramp(g, -6, 0, 6, 0, c.iron, c['hull-light'], c.iron, c.iron);
      g.fillStyle = metal;
      for (const [r, y0, y1] of [[11, -7, 0], [8, -20, -7], [5.4, -34, -20], [3, -150, -34], [4.6, -96, -92], [5, -152, -146]]) g.fillRect(-r, y0, r * 2, y1 - y0);
      g.strokeStyle = c.iron;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(0, -142); g.bezierCurveTo(-12, -128, -30, -134, -28, -150);
      g.moveTo(0, -142); g.bezierCurveTo(12, -128, 30, -134, 28, -150);
      g.stroke();
      g.lineWidth = 1.4;
      g.beginPath();
      for (const side of [-1, 1]) { g.moveTo(0, -128); g.quadraticCurveTo(side * 14, -118, side * 12, -130); g.quadraticCurveTo(side * 8, -134, side * 7, -128); }
      g.stroke();
      for (const [dx, y, r] of [[-28, -162, 10], [28, -162, 10], [0, -170, 12.5]]) {
        g.fillStyle = metal;
        g.fillRect(dx - 5, y + r - 1.5, 10, 4);
        if (night) halo(g, dx, y, 62, c.lamp, 0.5);
        const glass = g.createRadialGradient(dx - r * 0.35, y - r * 0.4, 0, dx, y, r);
        glass.addColorStop(0, '#ffffff');
        glass.addColorStop(0.6, c.lamp);
        glass.addColorStop(1, night ? c.window : c['stone-shade']);
        g.fillStyle = glass;
        g.beginPath(); g.arc(dx, y, r, 0, TAU); g.fill();
        g.fillStyle = c.iron;
        g.fillRect(dx - 2, y - r - 3, 4, 3.6);
      }
      g.restore();
    }

    // The trophy, 190 high: a gold spire of twisting ribbons holds a crystal globe with a
    // crosshair inside, on a stepped dark base.
    function paintTrophy(g) {
      const gold = [c['gold-dark'], c.gold, c['gold-light'], c.gold, c['gold-dark']];
      g.save();
      g.scale(1, 0.12);
      halo(g, 0, 0, 74, c.shadow, 0.9);
      g.restore();
      for (const [w, y0, y1, dark] of [[43, -11, 0, 1], [36, -15, -11, 0], [33, -37, -15, 1], [27, -41, -37, 0]]) {
        g.fillStyle = dark ? ramp(g, -w, 0, w, 0, c['hull-dark'], c.hull, c['hull-light'], c.hull, c['hull-dark']) : ramp(g, -w, 0, w, 0, ...gold);
        g.beginPath(); g.roundRect(-w, y0, w * 2, y1 - y0, 1.5); g.fill();
        g.fillStyle = fade('#ffffff', 0.25);
        g.fillRect(-w + 1, y0, w * 2 - 2, 0.8);
      }
      // Name plate.
      g.fillStyle = ramp(g, -18, 0, 18, 0, ...gold);
      g.beginPath(); g.roundRect(-19, -32, 38, 12, 1.6); g.fill();
      g.save();
      g.translate(-textWidth('2027', 0.3) * 3.4, -29.4);
      g.scale(6.8, 6.8);
      g.lineWidth = 0.17;
      g.strokeStyle = c['hull-dark'];
      lettering(g, '2027', 0.3, (ch, [, , path]) => g.stroke(path));
      g.restore();
      // The stem: a turned column whose flutes spiral upward and open into a cup.
      const width = q => mix(22, 9, smooth(q * 1.9)) + 27 * smooth((q - 0.5) * 1.9);
      const edge = (phase, q) => [Math.sin(phase + q * 2.6) * width(q), -41 - q * 92];
      const steps = Array.from({ length: 41 }, (_, i) => i / 40);
      trace(g, [...steps.map(q => [-width(q), -41 - q * 92]), ...steps.map(q => [width(1 - q), -133 + q * 92])], true);
      g.fillStyle = ramp(g, -26, 0, 26, 0, c['gold-dark'], c.gold, c['gold-light'], c.gold, c['gold-dark']);
      g.fill();
      g.save();
      g.clip();
      for (let k = 0; k < 9; k++) {
        const phase = k * TAU / 9;
        const seen = steps.filter(q => Math.cos(phase + 0.2 + q * 2.6) > 0);
        // Each flute: a dark hollow beside a bright ridge.
        for (const [a, b, color, alpha] of [[0, 0.3, c['gold-dark'], 0.62], [0.36, 0.46, c['gold-light'], 0.7]]) {
          trace(g, [...seen.map(q => edge(phase + a, q)), ...seen.toReversed().map(q => edge(phase + b, q))], true);
          g.fillStyle = fade(color, alpha);
          g.fill();
        }
      }
      // The globe shades the cup below it.
      g.fillStyle = ramp(g, 0, -133, 0, -106, fade(c['gold-dark'], 0.75), fade(c['gold-dark'], 0));
      g.fillRect(-50, -133, 100, 27);
      g.restore();
      g.fillStyle = ramp(g, -14, 0, 14, 0, ...gold);
      g.beginPath(); g.roundRect(-13, -84, 26, 5, 2.5); g.fill();
      // Crystal globe.
      const [cy, R] = [-150, 34];
      const glass = g.createRadialGradient(-11, cy - 14, 2, 0, cy, R);
      glass.addColorStop(0, fade(c['crystal-light'], 0.95));
      glass.addColorStop(0.45, fade(c.crystal, 0.72));
      glass.addColorStop(0.86, fade(c['crystal-dark'], 0.82));
      glass.addColorStop(1, fade(c['crystal-light'], 0.95));
      g.fillStyle = glass;
      g.beginPath(); g.arc(0, cy, R, 0, TAU); g.fill();
      g.save();
      g.clip();
      for (const [a, b, k, alpha] of [[0.2, 1.5, 0.9, 0.2], [2.2, 3.5, 1, 0.16], [4, 5, 1, 0.24]]) {
        poly(g, [[0, cy], [Math.cos(a) * R * k, cy + Math.sin(a) * R * k], [Math.cos(b) * R * 1.2, cy + Math.sin(b) * R * 1.2]], fade(c['crystal-light'], alpha));
      }
      g.restore();
      for (const [dx, dy, color, w] of [[1, 1.2, c['gold-dark'], 4.2], [0, 0, c.gold, 4.2], [-0.8, -0.9, c['gold-light'], 1.1]]) {
        g.strokeStyle = color;
        g.lineWidth = w;
        g.beginPath(); g.arc(dx, cy + dy, 17, 0, TAU); g.stroke();
        g.beginPath();
        for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { g.moveTo(dx + ax * 8, cy + dy + ay * 8); g.lineTo(dx + ax * 26, cy + dy + ay * 26); }
        g.stroke();
      }
      g.fillStyle = c['gold-light'];
      g.beginPath(); g.arc(0, cy, 2.4, 0, TAU); g.fill();
      g.strokeStyle = fade('#ffffff', 0.85);
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath(); g.arc(0, cy, R - 4.5, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
      if (night) halo(g, 0, cy, 82, c['gold-light'], 0.24);
    }

    // A kneeling sniper in profile, 100 high with the ground at y = 0, looking right.
    function paintSniper(g) {
      const tone = (color, draw) => { g.fillStyle = color; draw(); };
      const part = (...args) => limb(g, ...args);
      const [dark, mid, light] = [c.op, c['op-mid'], c['op-light']];
      // Rear leg on the ground, then the front one.
      tone(dark, () => {
        part(27, -34, 9.5, 36, -8, 6.8);
        part(36, -7, 6.5, 8, -6, 4.8);
        poly(g, [[12, -11], [2, -13], [-4, -3], [-2, 0], [10, 0]], dark);
      });
      tone(mid, () => {
        part(30, -34, 9.5, 61, -36, 7);
        part(61, -36, 6.8, 58, -9, 4.8);
        g.beginPath();
        g.moveTo(52, -11); g.lineTo(63.5, -11); g.quadraticCurveTo(66, -6, 74, -4.5); g.quadraticCurveTo(77, -2, 76, 0); g.lineTo(52, 0); g.closePath(); g.fill();
      });
      tone(light, () => {
        g.beginPath(); g.roundRect(56, -42, 12, 14, 4); g.fill(); // Knee pad.
        g.fillRect(52, -2, 24, 2);
        g.beginPath(); g.roundRect(33, -43, 10, 10, 2); g.fill(); // Holster.
      });
      // Backpack, torso, vest.
      tone(dark, () => { g.beginPath(); g.roundRect(11, -72, 17, 31, 6); g.fill(); });
      tone(mid, () => { g.beginPath(); g.roundRect(9, -61, 9, 16, 3); g.fill(); });
      poly(g, [[20, -40], [19, -58], [25, -72], [37, -77], [49, -70], [50, -56], [43, -38], [36, -30], [22, -31]], dark);
      poly(g, [[25, -42], [26, -66], [38, -70], [48, -64], [47, -52], [41, -39]], mid);
      tone(light, () => {
        for (const [x, y] of [[29, -53], [36, -54], [43, -55]]) { g.beginPath(); g.roundRect(x, y, 5.6, 11, 1.2); g.fill(); }
        g.fillRect(22, -40, 21, 2.6);
      });
      // Rifle: stock, receiver, scope, long barrel, brake, bipod.
      poly(g, [[43, -69], [46, -71], [60, -70], [66, -67], [110, -67], [110, -62.5], [84, -61.5], [78, -60], [67, -60.5], [61, -57], [47, -57], [43, -59]], dark);
      g.fillStyle = dark;
      g.fillRect(108, -66, 41, 2.4);
      g.beginPath(); g.roundRect(146, -67.4, 9, 5.2, 1); g.fill();
      poly(g, [[74, -61], [82, -61], [84, -51], [77, -50]], dark);
      g.fillRect(74, -71, 3, 5); g.fillRect(88, -71, 3, 5);
      g.beginPath(); g.roundRect(69, -76.5, 28, 5.6, 2); g.fill();
      poly(g, [[93, -76.5], [104, -79], [104, -68.5], [93, -71]], dark);
      poly(g, [[69, -76], [64, -77.6], [64, -69.8], [69, -71.4]], dark);
      g.fillStyle = mid;
      g.fillRect(80, -79, 5, 3);
      g.fillRect(66, -66, 40, 1.4);
      g.fillStyle = c['crystal-light'];
      g.fillRect(103.2, -76.8, 1.2, 6.4); // Glint on the lens.
      // Arms over the rifle.
      tone(mid, () => {
        part(41, -66, 6.8, 53, -48, 5);
        part(53, -48, 4.8, 68, -59, 3.4);
      });
      tone(dark, () => { g.beginPath(); g.arc(69, -59.5, 4, 0, TAU); g.fill(); });
      tone(light, () => {
        part(46, -65, 5.6, 64, -47, 4.6);
        part(64, -47, 4.6, 87, -59, 3.2);
      });
      tone(dark, () => { g.beginPath(); g.roundRect(84, -64, 10, 6.5, 2.6); g.fill(); g.beginPath(); g.arc(64, -46.5, 4.4, 0, TAU); g.fill(); });
      // Head: neck, face, helmet with ear cups, mount and goggles.
      tone(dark, () => { part(41, -76, 6, 47, -84, 6); part(51, -84, 6.8, 57, -80, 4.4); });
      tone(mid, () => {
        g.beginPath();
        g.moveTo(38, -84); g.bezierCurveTo(36, -101, 62, -104, 63.5, -89.5); g.lineTo(55, -88.5); g.lineTo(50, -80); g.lineTo(41, -79); g.closePath(); g.fill();
      });
      tone(light, () => {
        g.beginPath(); g.roundRect(43, -91, 8, 10.5, 3.6); g.fill();
        g.beginPath(); g.roundRect(59, -97, 6, 5.5, 1.4); g.fill();
        g.beginPath(); g.roundRect(55, -88.6, 8.8, 5.2, 2); g.fill();
      });
      g.strokeStyle = light;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(47, -81); g.quadraticCurveTo(51, -76, 58, -78); // Microphone.
      g.moveTo(16, -71); g.quadraticCurveTo(14, -88, 9, -98); // Radio antenna.
      g.stroke();
    }
    // A standing player aiming over the kneeling one, facing right; 150 high.
    function paintGuard(g) {
      const part = (...args) => limb(g, ...args);
      const round = (x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
      const [dark, mid, light] = [c.op, c['op-mid'], c['op-light']];
      // Legs, rear one first.
      g.fillStyle = dark;
      part(-6, -76, 9.5, -12, -42, 7.2);
      part(-12, -42, 7, -19, -9, 4.8);
      poly(g, [[-26, -10], [-13, -10], [-10, -5], [-4, -3.5], [-4, 0], [-26, 0]], dark);
      g.fillStyle = mid;
      part(5, -76, 9.8, 12, -42, 7.4);
      part(12, -42, 7.2, 12, -9, 5);
      poly(g, [[6, -11], [18, -11], [21, -5.5], [30, -4], [31, 0], [6, 0]], mid);
      round(6, -49, 13, 14, 4, light);
      round(6, -2, 25, 2, 0, light);
      round(-14, -70, 9, 14, 2, light);
      // Backpack, torso, vest, belt.
      round(-27, -121, 16, 33, 6, dark);
      round(-30, -110, 9, 17, 3, mid);
      poly(g, [[-15, -78], [-17, -106], [-12, -120], [2, -125], [14, -119], [17, -104], [15, -78], [12, -70], [-13, -70]], dark);
      poly(g, [[-11, -82], [-12, -112], [0, -117], [13, -112], [14, -82]], mid);
      for (const x of [-7, 0.4, 7.8]) round(x, -98, 6.4, 12, 1.3, light);
      round(-14, -80, 30, 3, 1, light);
      // Support arm behind the rifle, bent under the handguard.
      g.fillStyle = mid;
      part(10, -113, 6, 30, -100, 4.8);
      part(30, -100, 4.6, 49, -117, 3.6);
      // Rifle at the shoulder: stock, receiver with red dot sight, curved magazine, long barrel.
      g.save();
      g.translate(6, -122);
      poly(g, [[-4, -3], [13, -4], [13, 3], [3, 5], [-3, 10], [-6, 9]], dark);
      poly(g, [[12, -5], [35, -5], [37, -4], [37, 3], [12, 3]], dark);
      round(35, -4.4, 21, 6.6, 1.5, dark);
      round(54, -2.8, 25, 2.4, 0.8, dark);
      round(76, -3.7, 8, 4.2, 1, dark);
      poly(g, [[67, -2], [68.4, -8.5], [70, -8.5], [71.4, -2]], dark);
      poly(g, [[15, 2], [21, 2], [18, 13], [12.5, 12]], dark);
      g.fillStyle = dark;
      g.beginPath();
      g.moveTo(25, 2); g.quadraticCurveTo(26.5, 12, 32, 20); g.lineTo(38.5, 16.5); g.quadraticCurveTo(34, 9, 33.5, 2); g.fill();
      round(16, -12.5, 13, 6.4, 2, dark);
      round(19, -7, 7, 3, 0, dark);
      round(14, -3.4, 21, 1.2, 0, light);
      round(37, -2.6, 17, 1.2, 0, light);
      g.fillStyle = c.aim;
      g.fillRect(28, -11, 1.1, 3.4);
      g.restore();
      // Gloves, and the near arm on the trigger.
      g.fillStyle = dark;
      g.beginPath(); g.roundRect(44, -121, 11, 6.5, 2.8); g.fill();
      g.fillStyle = light;
      part(0, -114, 7, 10, -95, 5.2);
      part(10, -95, 5, 21, -110, 3.8);
      g.fillStyle = dark;
      for (const [x, y, r] of [[22, -112, 4.2], [9.5, -94, 3.6]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      // Head: neck, face, cap over a headset.
      part(0, -120, 6.4, 3, -130, 6.2);
      part(4, -134, 8, 9, -130, 5.4);
      g.fillStyle = mid;
      g.beginPath();
      g.moveTo(-7, -133); g.bezierCurveTo(-9, -151, 15, -152, 16, -139); g.lineTo(26, -137.5); g.quadraticCurveTo(27, -135.4, 24, -135.4); g.lineTo(9, -136); g.lineTo(3, -131); g.closePath();
      g.fill();
      round(-3.4, -139, 8.4, 11, 3.6, light);
      g.strokeStyle = light;
      g.lineWidth = 1.7;
      g.beginPath(); g.moveTo(0.4, -138); g.quadraticCurveTo(-2, -149, 5, -150.5); g.stroke();
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(1, -128); g.quadraticCurveTo(6, -123, 13, -126); g.moveTo(-23, -120); g.quadraticCurveTo(-24, -136, -29, -146); g.stroke();
    }
    // Draw a figure in the rim color, then again slightly lower inside it.
    function paintFigure(g, paintIt, x, y, k, flip) {
      const figure = layer(-60 * k, -160 * k, 230 * k, 164 * k, q => {
        q.scale(k, k);
        paintIt(q);
        q.globalCompositeOperation = 'source-in';
        q.fillStyle = c.rim;
        q.fillRect(-60, -160, 230, 170);
        q.globalCompositeOperation = 'source-atop';
        q.translate(-0.75, 0.95);
        paintIt(q);
      });
      g.save();
      g.translate(x, y);
      g.save();
      g.scale(1, 0.1);
      halo(g, 0, 0, 52 * k, c.shadow, 0.8);
      g.restore();
      if (flip) g.scale(-1, 1);
      figure.draw(g);
      g.restore();
    }
    function paintFront(g) {
      paintQuay(g);
      const left = title ? title.left : W / 2 - 200 * u;
      const right = title ? title.right : W / 2 + 200 * u;
      const room = left - 24 * u;
      const x = Math.min(room * 0.46, 168 * u);
      // Where the search box reaches over it, the trophy shrinks to stay below.
      const k = Math.min(1.02 * u, x + 36 * u > box.left ? (quay - 8 * u - box.bottom) / 186 : 9);
      layers.trophy = null;
      if (room > 100 * u && k > 0.3) {
        g.save();
        g.translate(x, quay + 6 * u);
        g.scale(k, k);
        paintTrophy(g);
        g.restore();
        layers.trophy = { x, y: quay + 6 * u, k };
      }
      if (room > 250 * u) paintLamp(g, 48 * u);
      const side = W - 60 - right;
      if (side > 130 * u) paintFigure(g, paintSniper, W - 60 - Math.max(side * 0.3, 78 * u), quay + 5 * u, 0.95 * u, true);
      if (side > 230 * u) paintFigure(g, paintGuard, W - 60 - 34 * u, quay + 5 * u, 0.95 * u, true);
      if (side > 84 * u && side < 130 * u) paintFigure(g, paintGuard, W - 60 - side * 0.35, quay + 5 * u, 0.85 * u, true);
    }

    // ---- Per-frame drawing ----

    // A radar turns around the Pearl Tower. Contacts light up as the beam passes.
    const CONTACTS = [[0.62, -0.5, 1], [0.86, -1.32, 0], [0.45, -2.5, 0], [0.93, -2.05, 1], [0.7, -2.86, 1], [0.8, -0.22, 0]];
    function paintRadar(g, R) {
      g.lineWidth = Math.max(0.7, u);
      for (const [k, alpha, dash] of [[1, 0.6, []], [0.72, 0.34, [3 * u, 5 * u]], [0.44, 0.42, []]]) {
        g.strokeStyle = fade(c.radar, alpha);
        g.setLineDash(dash);
        g.beginPath();
        g.arc(0, 0, R * k, 0, TAU);
        g.stroke();
      }
      g.setLineDash([]);
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU;
        const inner = i % 6 ? 0.975 : 0.945;
        g.strokeStyle = fade(c.radar, i % 6 ? 0.35 : 0.75);
        g.beginPath();
        g.moveTo(Math.cos(a) * R * inner, Math.sin(a) * R * inner);
        g.lineTo(Math.cos(a) * R, Math.sin(a) * R);
        g.stroke();
      }
      g.strokeStyle = fade(c.radar, 0.22);
      g.beginPath();
      g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R);
      g.stroke();
    }
    const radarSize = () => Math.min((bank - Math.max(H * 0.1, 60)) * 0.46, W * 0.2, Math.max(pearl - 10, 60));
    function drawRadar(ctx) {
      const R = radarSize();
      const y = up(272);
      const angle = clock * 0.62 - 1.2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, bank);
      ctx.clip();
      ctx.translate(pearl, y);
      layers.radar.draw(ctx);
      ctx.save();
      ctx.rotate(angle);
      // Fainter toward the ground, where the buildings cut it off.
      ctx.globalAlpha = mix(1, 0.45, smooth(Math.sin(angle - 0.4) + 0.3));
      layers.beam.draw(ctx);
      ctx.restore();
      for (const [k, a, foe] of CONTACTS) {
        const since = (((angle - a) % TAU) + TAU) % TAU;
        const glow = Math.exp(-since * 0.75);
        const px = Math.cos(a) * R * k;
        const py = Math.sin(a) * R * k;
        const color = foe ? c.ping : c.radar;
        ctx.fillStyle = fade(color, 0.25 + 0.75 * glow);
        ctx.beginPath();
        ctx.arc(px, py, 3 * u, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = fade(color, 0.8 * Math.exp(-since * 1.6));
        ctx.lineWidth = u;
        ctx.beginPath();
        ctx.arc(px, py, (4 + since * 7) * u, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawBeams(ctx, t) {
      // Searchlights from the three towers.
      const heads = { jinmao: 400, swfc: 492, tower: 625 };
      trio.forEach(({ kind, x }, i) => {
        const a = -Math.PI / 2 + Math.sin(t * 0.11 + i * 2.1) * 0.55 - 0.12;
        const length = H * 0.62;
        const y = bank - heads[kind] * trioScale;
        const [dx, dy] = [Math.cos(a), Math.sin(a)];
        ctx.fillStyle = ramp(ctx, x, y, x + dx * length, y + dy * length, fade(i % 2 ? c.ruby : c.radar, 0.08), fade(i % 2 ? c.ruby : c.radar, 0));
        // Nested cones soften the edges.
        for (const w of [46 * u, 39 * u, 32 * u, 25 * u, 18 * u]) {
          ctx.beginPath();
          ctx.moveTo(x - dy, y + dx);
          ctx.lineTo(x + dx * length - dy * w, y + dy * length + dx * w);
          ctx.lineTo(x + dx * length + dy * w, y + dy * length - dx * w);
          ctx.lineTo(x + dy, y - dx);
          ctx.fill();
        }
      });
    }

    // Banks of mist slide along the river.
    function drawMist(ctx, t) {
      ctx.globalAlpha = night ? 0.2 : 0.62;
      for (let i = 0; i < 7; i++) {
        const w = W * (0.34 + (i % 3) * 0.08);
        const x = ((i * 0.171 * W + t * (2.2 + (i % 3))) % (W + w)) - w;
        const h = H * (0.1 + (i % 2) * 0.03);
        ctx.drawImage(layers.mist[i % 3], x, bank - h * (0.62 + (i % 3) * 0.13), w, h);
      }
      ctx.globalAlpha = 1;
    }

    // A flashbang over the river: a brief soft bloom. Tracers cross the water now and then.
    function drawShots(ctx) {
      const flash = (clock + 6) % 17;
      if (flash < 1.7) {
        const strength = smooth(flash / 0.08) * (1 - smooth(flash / 1.7));
        halo(ctx, mix(pearl, box.left, 0.62), bank - 26 * u, 130 * u, night ? c['ruby-light'] : '#ffffff', strength * 0.85);
      }
      const shot = (clock + 2) % 11;
      if (shot > 0.8) return;
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.3 * u;
      for (let i = 0; i < 3; i++) {
        const p = (shot - i * 0.16) / 0.36;
        if (p <= 0 || p >= 1) continue;
        const point = q => [mix(W * 0.97, pearl + 40 * u, q), mix(bank + 34 * u, bank - (22 + i * 9) * u, q)];
        const [x0, y0] = point(Math.max(0, p - 0.2));
        const [x1, y1] = point(p);
        ctx.strokeStyle = ramp(ctx, x0, y0, x1, y1, fade(c.aim, 0), fade(night ? c['aim-light'] : c.aim, 0.85 * (1 - p)));
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    function drawConfetti(ctx, t) {
      const colors = [c['gold-light'], c.gold, c.ruby, c.radar];
      for (const bit of confetti) {
        const fall = (bit.y + clock * 0.02 * bit.rate) % 1;
        const x = bit.x * W + Math.sin(t * 0.5 * bit.rate + bit.phase) * 16 * u;
        ctx.save();
        ctx.translate(x, fall * (H + 20) - 10);
        ctx.rotate(bit.phase + t * 0.5 * bit.rate);
        ctx.scale(1, Math.cos(t * 1.4 * bit.rate + bit.phase));
        ctx.globalAlpha = 0.75 * smooth(fall * 8) * smooth((1 - fall) * 8);
        ctx.fillStyle = colors[bit.kind];
        ctx.fillRect(-bit.size, -bit.size * 0.55, bit.size * 2, bit.size * 1.1);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    function paintTitle(g, progress) {
      const { x, y, size } = title;
      g.save();
      g.translate(x, y);
      g.scale(size, size);
      g.lineJoin = 'miter';
      g.miterLimit = 3;
      lettering(g, TITLE, TITLE_GAP, (ch, [, , path, length], left) => {
        const aim = ch === 'O';
        const trace = (color, width) => {
          g.strokeStyle = color;
          g.lineWidth = width;
          if (!aim) {
            if (width <= 0.15) {
              // Square off the ends and corners at cap height and baseline.
              g.beginPath();
              g.rect(-0.2, 0, 1.4, 1);
              g.clip();
            }
            if (progress < 1) g.setLineDash([progress * length, 9]);
            g.stroke(path);
            g.setLineDash([]);
            return;
          }
          // The crosshair closes in from a wide, inaccurate spread.
          const spread = (1 - progress) * 0.3;
          g.globalAlpha *= smooth(progress * 2.5);
          g.beginPath();
          g.arc(0.5, 0.5, 0.36 + spread * 0.5, 0, TAU * Math.min(1, progress + 0.001));
          g.lineWidth = width * 0.7;
          g.stroke();
          g.beginPath();
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            g.moveTo(0.5 + dx * (0.17 + spread), 0.5 + dy * (0.17 + spread));
            g.lineTo(0.5 + dx * (0.52 + spread), 0.5 + dy * (0.52 + spread));
          }
          g.stroke();
          g.beginPath();
          g.arc(0.5, 0.5, width * 0.38, 0, TAU);
          g.fillStyle = color;
          g.fill();
        };
        const pass = (dx, dy, color, width, alpha = 1) => {
          g.save();
          g.translate(dx, dy);
          g.globalAlpha = alpha;
          trace(color, width);
          g.restore();
        };
        const glow = aim ? c.aim : left < TITLE_WIDTH / 2 ? c.ruby : c.radar;
        if (night) for (const [width, alpha] of [[0.5, 0.05], [0.36, 0.08], [0.25, 0.13]]) pass(0, 0, glow, width, alpha);
        // Solid sides behind the face give the letters their depth.
        for (let k = 6; k > 0; k--) pass(k * 0.011, k * 0.004, aim ? c['aim-side'] : c['letter-side'], 0.15);
        const face = ramp(g, -left, 0, TITLE_WIDTH - left, 0.3, c['letter-a'], c['letter-b']);
        pass(0, 0, aim ? c.aim : face, 0.15);
        pass(-0.022, -0.022, aim ? c['aim-light'] : c['letter-shine'], 0.022, 0.85);
      });
      g.restore();
    }
    const written = SearcherSkins.opening();
    function drawTitle(ctx, t) {
      if (!title) return;
      const progress = written();
      const { left, right, deck, y, size } = title;
      const pad = 34;
      const area = [Math.floor(left) - pad, Math.floor(y) - pad, right - left + pad * 2, deck + 36 * u - y + pad * 2];
      layers.barge ??= layer(...area, paintBarge);
      if (progress >= 1) layers.sign ??= layer(...area, g => { paintBarge(g); paintTitle(g, 1); });
      const bob = Math.sin(clock * 0.8) * 1.1 * u;
      const source = layers.sign ?? layers.barge;
      // Reflection below the hull, in swaying slices.
      const ratio = devicePixelRatio || 1;
      const line = deck + 32 * u; // Waterline of the barge.
      const slice = Math.max(2, Math.round(2.5 * u));
      const depth = quay - line;
      for (let d = 0; d < depth; d += slice) {
        const from = line - area[1] - (d + slice) / 0.5;
        if (from < 0) break;
        ctx.globalAlpha = 0.55 * (1 - d / depth);
        ctx.save();
        ctx.translate(area[0] + Math.sin(d * 0.36 - t * 1.4) * (0.5 + d * 0.05), line + d + slice);
        ctx.scale(1, -1);
        ctx.drawImage(source.canvas, 0, Math.round(from * ratio), source.canvas.width, Math.round(slice * 2 * ratio), 0, 0, source.w, slice);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(0, bob);
      source.draw(ctx);
      if (progress > 0 && progress < 1) paintTitle(ctx, progress);
      ctx.restore();
      // Foam along the hull.
      ctx.strokeStyle = fade(c.glint, night ? 0.4 : 0.8);
      ctx.lineWidth = 1.4 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = left + 14 * u; x < right - 8 * u; x += 34 * u) {
        const w = (12 + 7 * Math.sin(t * 0.9 + x)) * u;
        ctx.moveTo(x, line + 1.5 * u);
        ctx.lineTo(x + w, line + 1.5 * u);
      }
      ctx.stroke();
    }
    // A glint wanders over the trophy's globe every nine seconds.
    function drawGleam(ctx) {
      if (!layers.trophy) return;
      const { x, y, k } = layers.trophy;
      const p = (clock % 9) / 1.4;
      const strength = still.matches ? 0.8 : p < 1 ? Math.sin(p * Math.PI) : 0;
      if (strength <= 0) return;
      const [sx, sy, r] = [x + 17 * k, y - 172 * k, 17 * k * strength];
      halo(ctx, sx, sy, r * 1.5, '#ffffff', 0.7 * strength);
      ctx.fillStyle = fade('#ffffff', strength);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const q = i % 2 ? 0.1 : 1;
        ctx.lineTo(sx + Math.cos(i * Math.PI / 4) * r * q, sy + Math.sin(i * Math.PI / 4) * r * q);
      }
      ctx.fill();
    }

    function paint() {
      const R = radarSize();
      const pad = 4;
      layers = {};
      layers.back = layer(0, 0, W, H, g => { paintSky(g); paintWater(g); });
      layers.skyline = layer(0, 0, W, bank, paintSkyline);
      layers.mirror = layer(0, 0, W, quay - bank, g => {
        g.scale(1, -SQUASH);
        g.drawImage(layers.skyline.canvas, 0, -bank, W, bank);
      });
      layers.lights = night ? [0, 1].map(set => layer(0, 0, W, bank, g => paintLights(g, set))) : [];
      layers.radar = layer(-R - pad, -R - pad, (R + pad) * 2, (R + pad) * 2, g => paintRadar(g, R));
      layers.beam = layer(-R, -R, R * 2, R * 2, g => {
        const sweep = g.createConicGradient(0, 0, 0);
        sweep.addColorStop(0, fade(c.radar, 0));
        // A long tail and a leading edge a few degrees soft, so the beam reads as light.
        for (const [p, a] of [[0.66, 0], [0.82, 0.22], [0.93, 0.65], [0.985, 1], [1, 0]]) sweep.addColorStop(p, fade(c.radar, (night ? 0.3 : 0.2) * a));
        g.fillStyle = sweep;
        g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
        g.rotate(-0.015 * TAU);
        g.strokeStyle = ramp(g, 0, 0, R, 0, fade(c.radar, 0.6), fade(c.radar, 0.25));
        g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(R, 0); g.stroke();
      });
      layers.mist = [7, 19, 33].map(seed => puffSprite(seed, c.mist, c.mist, c['mist-shade']));
      layers.boat = layer(-12 * u, -54 * u, 174 * u, 58 * u, g => { g.scale(u, u); paintBoat(g); });
      layers.front = layer(0, 0, W, H, paintFront);
    }

    return SearcherSkins.canvasLayer({
      fps: 75, // Every frame at 60 Hz, every second one at 120 Hz.
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        clock += dt;
        if (!layers) paint();
        layers.back.draw(ctx);
        if (night) drawBeams(ctx, t);
        drawRadar(ctx);
        layers.skyline.draw(ctx);
        layers.lights.forEach((lights, i) => {
          ctx.globalAlpha = 0.5 + 0.5 * Math.sin(clock * 0.9 + i * Math.PI);
          lights.draw(ctx);
        });
        ctx.globalAlpha = 1;
        drawReflection(ctx, t);
        drawMist(ctx, t);
        drawShots(ctx);
        drawBoat(ctx);
        drawGlints(ctx, t);
        drawTitle(ctx, t);
        layers.front.draw(ctx);
        drawConfetti(ctx, t);
        drawGleam(ctx);
      },
    });
  },
});
