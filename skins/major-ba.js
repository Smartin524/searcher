"use strict";

// CS2 Major, Buenos Aires 2027. Seen from a rooftop over Avenida 9 de Julio: the Obelisco
// on its plaza to the left, French-style facades with a domed corner tower to the right,
// autumn plane trees and traffic in between. On the parapet in front stand the title (its
// O is a crosshair), a sniper and a planted C4; a smoke grenade blooms on the street behind.
//
// The city is laid out in metres and projected with one camera, so everything shares a
// vanishing point. It is painted once into layers; only traffic, smoke, leaves, tracers
// and lights are drawn per frame, between those layers.
SearcherSkins.define('major-ba', {
  mount() {
    const TAU = Math.PI * 2;
    const EYE = 26;         // Camera height in metres.
    const OBELISK_Z = 150;  // Its distance from the camera.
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
      7: [0.62, 'M.02 .075 H.55 L.2 1'], B: [0.66, 'M.075 .5 H.38 A.2 .21 0 0 0 .38 .075 H.075 V.925 H.4 A.2 .2125 0 0 0 .4 .5'],
      U: [0.68, 'M.075 0 V.67 A.265 .255 0 0 0 .605 .67 V0'], E: [0.58, 'M.56 .075 H.075 V.925 H.56 M.075 .5 H.5'],
      N: [0.72, 'M.075 1.1 V-.06 L.645 1.06 V-.1'], S: [0.62, 'M.55 .24 C.5 .02 .09 .02 .09 .28 C.09 .56 .55 .42 .55 .7 C.55 .99 .1 .99 .06 .73'],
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
    let vx = 0;             // Vanishing point.
    let hy = 0;
    let F = 0;              // Focal length in pixels.
    let half = 60;          // From the middle of the avenue to the facades, in metres.
    let ledge = 0;          // Top of the parapet.
    let attic = 0;          // Top of its raised middle.
    let title = null;       // { x, y, size }
    let bomb = null;        // { x, y, k }
    let night = false;
    let c = {};
    let layers = null;
    let puffs = [];
    let leaves = [];
    let cars = [];
    let clock = still.matches ? 9 : 0;

    // #rrggbb with alpha, so gradients always fade to their own color.
    const fade = (hex, alpha) => `${hex}${Math.round(clamp(alpha) * 255).toString(16).padStart(2, '0')}`;
    const at = (X, Y, Z) => { const s = F / Z; return [vx + X * s, hy + (EYE - Y) * s]; };

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sky-horizon', 'sun', 'sun-core', 'cloud-light', 'cloud-shade', 'far',
        'road', 'road-near', 'road-line', 'plaza', 'plaza-line', 'lawn', 'shadow', 'obelisk-light', 'obelisk', 'obelisk-shade',
        'wall-light', 'wall', 'wall-shade', 'trim', 'slate-light', 'slate', 'dome-light', 'dome', 'dome-shade', 'glass', 'glass-high',
        'iron', 'leaf-light', 'leaf', 'leaf-shade', 'lilac-light', 'lilac', 'lilac-shade', 'trunk', 'lamp', 'car-to', 'car-from',
        'stone-light', 'stone', 'stone-shade', 'engrave', 'gold', 'gold-light', 'celeste', 'letter-a', 'letter-b', 'letter-side',
        'letter-shine', 'aim', 'smoke-light', 'smoke-mid', 'smoke', 'smoke-shade', 'op', 'op-mid', 'op-light', 'rim'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--mba-${name}`)]));
      night = SearcherSkins.cssVar('--mba-night') === '1';
      layers = null;
    }

    function resize(width, height) {
      // A tab can open in a window with no size yet; lay out for at least a tiny one.
      W = Math.max(width, 320);
      H = Math.max(height, 240);
      layers = null;
      box = SearcherSkins.searchBox();
      u = Math.max(0.5, Math.min(1.5, Math.min(W / 1440, H / 820)));
      vx = Math.round(Math.min(W * 0.2, box.left * 0.62));
      const base = H * 0.85;
      const S = (base - Math.max(H * 0.17, 92)) / 67.5; // Pixels per metre at the Obelisco.
      hy = base - EYE * S;
      F = OBELISK_Z * S;
      // The facades start just right of the search box.
      half = Math.max(40, (box.right + 14 - vx) * 0.74 / S);
      ledge = Math.round(H - 46 * u);
      attic = Math.round(H - 92 * u);
      const size = Math.min(attic - box.bottom - 34 * u, W * 0.44 / TITLE_WIDTH, 120);
      title = size < 22 ? null : { size, x: (W - TITLE_WIDTH * size) / 2, y: attic - size };
      const side = W - box.right;
      bomb = side < 190 * u ? null : { x: box.right + Math.max(side * 0.56, 105 * u), y: ledge + 7 * u, k: u };

      const random = seeded(77);
      // Smoke: a dome of puffs, back ones first.
      puffs = Array.from({ length: 38 }, (_, i) => {
        const a = random() * Math.PI;
        const r = Math.sqrt(random());
        return {
          x: Math.cos(a) * r, y: -Math.sin(a) * r * 0.72, size: mix(0.72, 0.3, i / 38) * (0.8 + random() * 0.4),
          delay: r * 0.5, turn: random() * TAU, spin: (random() - 0.5) * 0.09, kind: Math.floor(random() * 3), sway: random() * TAU,
        };
      }).sort((a, b) => a.y - b.y);
      leaves = Array.from({ length: Math.round(Math.max(8, W / 105)) }, () => ({
        x: random(), y: random(), size: mix(3.2, 7, random() ** 2) * u, rate: mix(0.6, 1.1, random()), phase: random() * TAU, kind: random(),
      }));
      cars = Array.from({ length: 84 }, () => {
        const lane = Math.floor(random() * 12);
        return { lane, away: lane % 2 === 0, z: random(), speed: mix(0.85, 1.1, random()), tint: random() };
      });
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
      return { canvas, draw: ctx => ctx.drawImage(canvas, x, y, canvas.width / ratio, canvas.height / ratio) };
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
    // Drawn upper puffs first, each lit crown stands out against the shaded foot behind it.
    function puffSprite(seed, light, body, shade, core = 0.35) {
      const size = 220;
      const random = seeded(seed);
      return layer(0, 0, size, size, g => {
        const lobes = Array.from({ length: 30 }, () => {
          const a = random() * TAU;
          const r = Math.sqrt(random()) * size * 0.27;
          return [size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, size * mix(0.09, 0.2, random())];
        });
        const blob = (x, y, r, color, alpha, inner) => {
          const fill = g.createRadialGradient(x, y, 0, x, y, r);
          for (const [p, a] of [[0, 1], [inner, 0.92], [mix(inner, 1, 0.45), 0.4], [mix(inner, 1, 0.75), 0.1], [1, 0]]) fill.addColorStop(p, fade(color, alpha * a));
          g.fillStyle = fill;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        };
        for (const [x, y, r] of lobes) blob(x, y, r, body, 0.85, core);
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

    // ---- City ----

    function paintSky(g) {
      g.fillStyle = ramp(g, 0, 0, 0, hy + 20, c['sky-top'], c['sky-mid'], c['sky-low'], c['sky-horizon']);
      g.fillRect(0, 0, W, H);
      const random = seeded(31);
      if (night) {
        g.fillStyle = '#ffffff';
        for (let i = 0; i < W / 9; i++) {
          g.globalAlpha = 0.2 + random() * 0.6;
          g.beginPath();
          g.arc(random() * W, random() ** 1.6 * hy * 0.7, 0.35 + random() * 0.75, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;
        halo(g, vx + W * 0.1, hy + 10, W * 0.5, c['sky-horizon'], 0.5);
      } else {
        // A sun with alternating straight and flaming rays, like the one on the flag.
        const x = mix(vx, W / 2, 0.52);
        const y = Math.max(H * 0.17, 96);
        halo(g, x, y, Math.min(W, H) * 0.62, c['sun-core'], 0.75);
        halo(g, x, y, 150 * u, c.sun, 0.6);
        for (let i = 0; i < 32; i++) {
          g.save();
          g.translate(x, y);
          g.rotate((i / 32) * TAU);
          g.scale(u, u);
          g.fillStyle = ramp(g, 30, 0, 82, 0, fade(c.gold, 0.55), fade(c.gold, 0));
          g.beginPath();
          if (i % 2) {
            g.moveTo(31, -3);
            g.lineTo(80, 0);
            g.lineTo(31, 3);
          } else {
            g.moveTo(31, -3);
            g.bezierCurveTo(44, -8, 48, 5, 58, -1);
            g.quadraticCurveTo(66, -5, 72, 0);
            g.quadraticCurveTo(64, 0, 59, 3);
            g.bezierCurveTo(48, 9, 44, -2, 31, 3);
          }
          g.fill();
          g.restore();
        }
        const disc = g.createRadialGradient(x, y, 0, x, y, 27 * u);
        disc.addColorStop(0, c['sun-core']);
        disc.addColorStop(0.7, c['sun-core']);
        disc.addColorStop(1, c.sun);
        g.fillStyle = disc;
        g.beginPath();
        g.arc(x, y, 27 * u, 0, TAU);
        g.fill();
      }
      // Long cloud banks: many small puffs with a flat base.
      const sprites = [5, 17, 29].map(seed => puffSprite(seed, c['cloud-light'], c['cloud-light'], c['cloud-shade']));
      for (const [cx, cy, width, rise, alpha] of [[0.92, 0.3, 0.32, 0.11, 0.85], [0.63, 0.16, 0.2, 0.04, 0.5], [0.05, 0.42, 0.24, 0.1, 0.8], [0.34, 0.47, 0.3, 0.06, 0.6]]) {
        const count = 46;
        for (let i = 0; i < count; i++) {
          const p = (random() + random()) - 1; // Denser in the middle.
          const top = (1 - p * p) * rise * H * random();
          const size = mix(0.5, 1.15, random()) * (0.4 + (1 - p * p)) * rise * H * 0.95;
          g.globalAlpha = alpha * (night ? 0.3 : 0.62);
          g.drawImage(sprites[i % 3], cx * W + p * width * W * 0.5 - size, cy * H - top - size * 0.45, size * 2, size * 0.95);
        }
      }
      g.globalAlpha = 1;
    }

    // Lane middles, in metres from the middle of the avenue. Even lanes lead away from us.
    const LANES = [4, -4, 8, -8, 12, -12, 16.5, -16.5, 32, -32, 36, -36];

    function paintGround(g) {
      // Far end of the avenue, thinning into haze.
      const random = seeded(8);
      for (let ring = 0; ring < 3; ring++) {
        g.fillStyle = ramp(g, 0, hy - 60 * u, 0, hy + 6, fade(c.far, 0.35 + ring * 0.28), fade(c.far, 0.1 + ring * 0.2));
        for (let x = -20; x < W; x += mix(18, 46, random()) * u) {
          const w = mix(16, 50, random()) * u;
          const h = mix(14, 46 - ring * 10, random() ** 1.5) * u;
          g.fillRect(x, hy - h, w, h + 8);
          if (random() > 0.75) g.fillRect(x + w * 0.4, hy - h - 9 * u, w * 0.16, 9 * u);
        }
      }
      g.fillStyle = ramp(g, 0, hy, 0, H, c.far, c.road, c.road, c['road-near'], c['road-near']);
      g.fillRect(0, hy, W, H);
      halo(g, vx, hy, W * 0.3, c['sky-horizon'], night ? 0.75 : 0.6);
      const strip = (x0, x1, z0, z1, fill) => poly(g, [at(x0, 0, z0), at(x1, 0, z0), at(x1, 0, z1), at(x0, 0, z1)], fill);
      for (const side of [-1, 1]) {
        strip(side * (half - 6), side * half, 30, 5000, c.plaza); // Sidewalks.
        strip(side * 20, side * 29, 262, 5000, c.lawn);
        strip(side * 19.6, side * 20.4, 262, 5000, c['plaza-line']);
        strip(side * 28.6, side * 29.4, 262, 5000, c['plaza-line']);
        for (const x of [side * 6, side * 10, side * 14, side * 34, side * 38]) {
          for (let z = 270; z < 700; z += 13) strip(x - 0.12, x + 0.12, z, z + 6, fade(c['road-line'], 0.7));
        }
      }
      g.fillStyle = ramp(g, 0, hy, 0, hy + 46 * u, c['sky-horizon'], fade(c['sky-horizon'], 0));
      g.globalAlpha = 0.7;
      g.fillRect(0, hy, W, 46 * u);
      g.globalAlpha = 1;
      strip(-0.7, 0.7, 262, 5000, c['plaza-line']);
      // Crosswalks where the avenue meets the plaza.
      for (let x = -half + 7; x < half - 7; x += 2.1) strip(x, x + 1.1, 243, 252, fade(c['road-line'], 0.85));
      // The round plaza with its paving rings.
      const ring = (radius, fill) => poly(g, Array.from({ length: 72 }, (_, i) => at(Math.cos(i / 72 * TAU) * radius, 0, OBELISK_Z + Math.sin(i / 72 * TAU) * radius * 1.15)), fill);
      ring(37, c['plaza-line']);
      ring(36.2, c.lawn);
      ring(30, c['plaza-line']);
      ring(29.4, c.plaza);
      g.lineWidth = 0.8;
      g.strokeStyle = fade(c['plaza-line'], 0.8);
      for (const r of [24, 18, 12]) { ring(r); g.stroke(); }
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        g.beginPath();
        g.moveTo(...at(Math.cos(a) * 9, 0, OBELISK_Z + Math.sin(a) * 10));
        g.lineTo(...at(Math.cos(a) * 29, 0, OBELISK_Z + Math.sin(a) * 33));
        g.stroke();
      }
      if (night) {
        g.save();
        g.translate(...at(0, 0, OBELISK_Z));
        g.scale(1, 0.4);
        halo(g, 0, 0, 230 * u, c.lamp, 0.65);
        g.restore();
      } else {
        // The sun stands behind the city, so shadows run toward the viewer.
        poly(g, [at(-6.8, 0, 152), at(6.8, 0, 152), at(2.2, 0, 141), at(-9, 0, 72), at(-13, 0, 72), at(-7.6, 0, 141)], fade(c.shadow, 0.3));
      }
    }

    function paintObelisk(g) {
      const s = F / OBELISK_Z;
      const x = vx;
      const y0 = at(0, 0, OBELISK_Z)[1];
      const Y = m => y0 - m * s;
      const width = m => mix(3.7, 1.95, m / 63.5) * s; // Half width at height m.
      const ridge = 0.18; // The lit side is a little wider than the shaded one.
      // Steps and railing.
      for (const [w, h] of [[10, 0.7], [8.4, 1.5], [6.8, 2.4]]) {
        g.fillStyle = ramp(g, x - w * s, 0, x + w * s, 0, c['obelisk-shade'], c.obelisk, c.obelisk);
        g.fillRect(x - w * s, Y(h), w * 2 * s, h * s);
        g.fillStyle = c['obelisk-light'];
        g.fillRect(x - w * s, Y(h), w * 2 * s, 0.26 * s);
      }
      const face = (side, fill) => {
        const mid = m => x - width(m) * ridge;
        const edge = m => x + side * width(m);
        poly(g, [[mid(0), Y(2)], [edge(0), Y(2)], [edge(63.5), Y(63.5)], [mid(63.5), Y(63.5)]], fill);
      };
      face(-1, ramp(g, 0, Y(64), 0, Y(0), c['obelisk-shade'], night ? c.obelisk : c['obelisk-shade']));
      face(1, night ? ramp(g, 0, Y(64), 0, Y(0), c.obelisk, c['obelisk-light'], c['obelisk-light']) : ramp(g, x - width(0) * ridge, 0, x + width(0), 0, c.obelisk, c['obelisk-light']));
      const top = Y(67.5);
      const m0 = x - width(63.5) * ridge;
      poly(g, [[m0, Y(63.5)], [x - width(63.5), Y(63.5)], [x - 0.6, top]], c['obelisk-shade']);
      poly(g, [[m0, Y(63.5)], [x + width(63.5), Y(63.5)], [x + 0.6, top]], c['obelisk-light']);
      // Stone courses, fainter in the light.
      g.lineWidth = Math.max(0.5, 0.06 * s);
      for (let m = 5; m < 63; m += 1.9) {
        g.strokeStyle = fade(c['obelisk-shade'], 0.35);
        g.beginPath();
        g.moveTo(x - width(m), Y(m));
        g.lineTo(x + width(m), Y(m));
        g.stroke();
      }
      g.strokeStyle = fade(c['obelisk-light'], 0.8);
      g.beginPath();
      g.moveTo(x - width(2) * ridge, Y(2));
      g.lineTo(x - width(63.5) * ridge, Y(63.5));
      g.stroke();
      // The four small windows below the tip, and the door.
      g.fillStyle = night ? c.lamp : c.shadow;
      for (const side of [-0.62, 0.42]) g.fillRect(x + side * width(60) - 0.3 * s, Y(61.4), 0.6 * s, 1.5 * s);
      g.fillStyle = fade(c.shadow, 0.75);
      g.beginPath();
      g.roundRect(x + 0.6 * s, Y(6.4), 1.9 * s, 4 * s, [0.9 * s, 0.9 * s, 0, 0]);
      g.fill();
      if (night) {
        halo(g, x, Y(2), 26 * s, c.lamp, 0.32);
        halo(g, x, Y(66), 10 * s, c.lamp, 0.25);
      }
    }

    // One facade along the avenue. b: { z0, z1, h, seed, roof }
    function paintBuilding(g, side, b) {
      const X = side * half;
      const random = seeded(b.seed);
      const { z0, z1, h } = b;
      const quad = (out, y0, y1, a, z, fill) => poly(g, [at(X - side * out, y0, a), at(X - side * out, y1, a), at(X - side * out, y1, z), at(X - side * out, y0, z)], fill);
      const big = F / z0 > 6.5;
      const xa = at(X, 0, z0)[0];
      const xb = at(X, 0, z1)[0];
      const shade = fade(c.shadow, night ? 0.45 : 0.22);
      // The wall facing us, seen through the side street.
      poly(g, [at(X, 0, z0), at(X, h, z0), at(X + side * 40, h, z0), at(X + side * 40, 0, z0)], c['wall-shade']);
      const wall = (x0, x1, y0, y1, fill) => poly(g, [at(X + side * x0, y0, z0), at(X + side * x0, y1, z0), at(X + side * x1, y1, z0), at(X + side * x1, y0, z0)], fill);
      for (let y = 6.3; big && y < h - 3; y += 3.7) {
        for (let x = 1.6; x < 22; x += 3.4) {
          wall(x - 0.2, x + 1.5, y - 0.15, y + 2.6, c.wall);
          wall(x, x + 1.3, y, y + 2.4, night && random() > 0.6 ? c.lamp : c.glass);
        }
        wall(0, 40, y - 0.75, y - 0.5, fade(c.wall, 0.7));
      }
      wall(-1, 40, h - 0.6, h + 0.2, c.wall);
      // Roof first, the cornice covers its foot.
      if (b.roof) {
        const slope = (y0, o0, y1, o1, a, z, fill) => poly(g, [at(X + side * o0, y0, a), at(X + side * o1, y1, a), at(X + side * o1, y1, z), at(X + side * o0, y0, z)], fill);
        poly(g, [at(X, h, z0), at(X + side * 3, h + b.roof, z0), at(X + side * 40, h + b.roof, z0), at(X + side * 40, h, z0)], c.slate);
        slope(h, 0.4, h + b.roof, 3, z0, z1, ramp(g, 0, at(X, h + b.roof, z0)[1], 0, at(X, h, z0)[1], c['slate-light'], c.slate));
        g.strokeStyle = fade(c['slate-light'], 0.55);
        g.lineWidth = 0.6;
        for (let k = 1; k < 6 && big; k++) {
          const y = h + b.roof * k / 6;
          g.beginPath();
          g.moveTo(...at(X + side * mix(0.4, 3, k / 6), y, z0));
          g.lineTo(...at(X + side * mix(0.4, 3, k / 6), y, z1));
          g.stroke();
        }
        quad(-2.9, h + b.roof - 0.1, h + b.roof + 0.5, z0, z1, c.trim);
        for (let z = z0 + 2.2; z < z1 - 2; z += 4.4) {
          quad(0.1, h + 0.6, h + b.roof * 0.72, z, z + 1.9, c.trim);
          poly(g, [at(X - side * 0.2, h + b.roof * 0.7, z - 0.25), at(X, h + b.roof * 0.95, z + 0.95), at(X - side * 0.2, h + b.roof * 0.7, z + 2.15)], c['wall-light']);
          quad(0.12, h + 0.9, h + b.roof * 0.66, z + 0.4, z + 1.5, night && random() > 0.45 ? c.lamp : c.glass);
        }
      }
      quad(0, 0, h, z0, z1, ramp(g, xa, 0, xb, 0, c.wall, c['wall-light']));
      const [, yTop] = at(X, h, z0);
      const [, yLow] = at(X, 0, z0);
      quad(0, 0, h, z0, z1, ramp(g, 0, yTop, 0, yLow, fade(c['wall-shade'], 0), fade(c['wall-shade'], night ? 0.1 : 0.45)));
      const floor = 3.7;
      const ground = 5.6;
      const floors = Math.floor((h - ground - 1) / floor);
      const bays = Math.max(2, Math.round((z1 - z0) / 3.5));
      const bay = (z1 - z0) / bays;
      for (let i = 0; i < bays; i++) {
        const z = z0 + i * bay;
        // Shop arcade.
        const arch = Array.from({ length: 11 }, (_, k) => {
          const a = Math.PI * (1 - k / 10);
          return at(X, 3.1 + Math.sin(a) * 1.4, z + bay * (0.5 + Math.cos(a) * 0.36));
        });
        poly(g, [at(X, 0, z + bay * 0.14), ...arch, at(X, 0, z + bay * 0.86)], night ? ramp(g, 0, at(X, 4.5, z)[1], 0, at(X, 0, z)[1], c.lamp, c.gold) : c.iron);
        if (i % 3 !== 1) {
          poly(g, [at(X, 3.4, z + bay * 0.1), at(X, 3.4, z + bay * 0.9), at(X - side * 1.5, 2.5, z + bay * 0.9), at(X - side * 1.5, 2.5, z + bay * 0.1)], i % 2 ? c.celeste : c.trim);
        }
        for (let k = 0; k < floors; k++) {
          const y = ground + 0.7 + k * floor;
          const [w0, w1] = [z + bay * 0.29, z + bay * 0.71];
          const lit = night && random() > 0.5;
          const topFloor = k === floors - 1;
          quad(0, y - 0.05, y + 2.75, w0 - 0.22, w1 + 0.22, c.trim);
          const head = topFloor ? Array.from({ length: 7 }, (_, q) => {
            const a = Math.PI * (q / 6);
            return at(X, y + 2 + Math.sin(a) * 0.65, mix(w0, w1, 0.5 - Math.cos(a) * 0.5));
          }) : [at(X, y + 2.55, w0), at(X, y + 2.55, w1)];
          const [, gy0] = at(X, y + 2.6, w0);
          const [, gy1] = at(X, y, w0);
          poly(g, [at(X, y, w0), ...head, at(X, y, w1)], lit ? ramp(g, 0, gy0, 0, gy1, c['gold-light'], c.lamp, c.gold) : ramp(g, 0, gy0, 0, gy1, c['glass-high'], c.glass, c.glass));
          if (!big) continue;
          // Reveal shadow, sash bars and a small pediment.
          quad(0, y, y + 2.4, w1 - 0.22, w1, shade);
          quad(0, y, y + 2.5, mix(w0, w1, 0.46), mix(w0, w1, 0.54), c.trim);
          quad(0, y + 1.6, y + 1.72, w0, w1, c.trim);
          if (!topFloor) {
            quad(0.35, y + 2.75, y + 3, w0 - 0.4, w1 + 0.4, c['wall-light']);
            quad(0, y + 2.5, y + 2.75, w0 - 0.3, w1 + 0.3, shade);
          }
          if (k % 2 === 0 || topFloor) {
            // Balcony: slab, shadow below, iron railing.
            quad(0, y - 1, y - 0.3, w0 - 0.5, w1 + 0.5, shade);
            quad(0.9, y - 0.35, y - 0.05, w0 - 0.55, w1 + 0.55, c['wall-light']);
            g.strokeStyle = c.iron;
            g.lineWidth = Math.max(0.5, 0.05 * F / z);
            g.beginPath();
            for (const rail of [y + 0.08, y + 0.95]) {
              g.moveTo(...at(X - side * 0.9, rail, w0 - 0.5));
              g.lineTo(...at(X - side * 0.9, rail, w1 + 0.5));
            }
            for (let q = 0; q <= 9; q++) {
              const zq = mix(w0 - 0.5, w1 + 0.5, q / 9);
              g.moveTo(...at(X - side * 0.9, y, zq));
              g.lineTo(...at(X - side * 0.9, y + 0.95, zq));
            }
            g.stroke();
          }
        }
        if (big) {
          quad(0.25, ground + 0.5, h - 1, z - 0.32, z + 0.32, ramp(g, at(X, 0, z - 0.32)[0], 0, at(X, 0, z + 0.32)[0], 0, c['wall-light'], c.trim));
          quad(0, ground + 0.5, h - 1, z - 0.62, z - 0.32, shade);
        }
      }
      // String course and cornice with dentils.
      quad(0, ground - 0.8, ground - 0.2, z0, z1, shade);
      quad(0.5, ground - 0.2, ground + 0.35, z0, z1, c.trim);
      quad(0, h - 1.7, h - 0.6, z0, z1, shade);
      for (let z = z0; big && z < z1; z += 0.8) quad(0.5, h - 1, h - 0.55, z, z + 0.4, c['wall-light']);
      quad(1.1, h - 0.6, h + 0.25, z0, z1, ramp(g, 0, at(X, h, z0)[1], 0, at(X, h - 0.7, z0)[1], c.trim, c['wall-light']));
      quad(1.1, h + 0.1, h + 0.25, z0, z1, c.trim);
    }

    // Corner tower with a ribbed copper dome, in the spirit of the city's belle epoque corners.
    function paintTurret(g, z) {
      const s = F / z;
      const x = at(half + 1.2, 0, z)[0];
      const Y = m => at(0, m, z)[1];
      const R = 4.6 * s;
      const round = (r, m0, m1, light, mid, dark) => {
        g.fillStyle = ramp(g, x - r, 0, x + r, 0, mid, light, mid, dark, dark);
        g.beginPath();
        g.moveTo(x - r, Y(m0));
        g.lineTo(x - r, Y(m1));
        g.ellipse(x, Y(m1), r, r * 0.1, 0, Math.PI, 0, m1 < EYE);
        g.lineTo(x + r, Y(m0));
        g.ellipse(x, Y(m0), r, r * 0.1, 0, 0, Math.PI, m0 > EYE);
        g.fill();
      };
      const wall = [c['wall-light'], c.wall, c['wall-shade']];
      const trim = [c.trim, c['wall-light'], c['wall-shade']];
      round(R, 0, 37, ...wall);
      // Windows wrap around the drum and narrow toward the edges.
      const openings = (r, m0, m1, count, arched, lit) => {
        for (let i = 0; i < count; i++) {
          const a = ((i + 0.5) / count - 0.5) * 2.5;
          const w = Math.cos(a) * r * 1.15 / count;
          const cx = x + Math.sin(a) * r;
          const y = Y(m1);
          const radius = arched ? [w / 2, w / 2, 0, 0] : 0;
          g.fillStyle = Math.sin(a) > 0.5 ? c['wall-shade'] : c.trim;
          g.beginPath();
          g.roundRect(cx - w * 0.68, y - 0.25 * s, w * 1.36, Y(m0) - y + 0.25 * s, arched ? [w * 0.68, w * 0.68, 0, 0] : 0);
          g.fill();
          g.fillStyle = lit(i) ? ramp(g, 0, y, 0, Y(m0), c['gold-light'], c.lamp, c.gold) : ramp(g, 0, y, 0, Y(m0), c['glass-high'], c.glass);
          g.beginPath();
          g.roundRect(cx - w / 2, y, w, Y(m0) - y, radius);
          g.fill();
          g.fillStyle = c.trim;
          g.fillRect(cx - w * 0.05, y, w * 0.1, Y(m0) - y);
        }
      };
      const random = seeded(12);
      for (let k = 0; k < 8; k++) openings(R, 6.3 + k * 3.7, 9 + k * 3.7, 3, k === 7, () => night && random() > 0.4);
      for (const m of [5.6, 13.2, 20.6, 28]) round(R + 0.45 * s, m - 0.35, m + 0.1, ...trim);
      round(R + 0.2 * s, 34.6, 35.6, c['wall-shade'], c['wall-shade'], c['wall-shade']);
      round(R + 1.1 * s, 35.5, 36.6, ...trim);
      round(R + 0.7 * s, 36.6, 37, ...trim);
      // Drum with columns.
      const r1 = 3.7 * s;
      round(r1, 37, 41.6, ...wall);
      openings(r1, 37.6, 41, 5, true, () => night);
      round(r1 + 0.7 * s, 41.4, 42.1, ...trim);
      // Dome.
      const base = Y(42);
      const rise = 6.3 * s;
      const profile = k => [Math.cos(k * Math.PI / 2) ** 0.85 * r1 * 1.04, base - Math.sin(k * Math.PI / 2) * rise];
      g.beginPath();
      for (let k = 0; k <= 20; k++) { const [r, y] = profile(k / 20); g.lineTo(x - r, y); }
      for (let k = 20; k >= 0; k--) { const [r, y] = profile(k / 20); g.lineTo(x + r, y); }
      g.ellipse(x, base, r1 * 1.04, r1 * 0.1, 0, 0, Math.PI, true); // Seen from below, like the cornice.
      const dome = g.createRadialGradient(x - r1 * 0.4, base - rise * 0.62, 0, x - r1 * 0.2, base - rise * 0.4, r1 * 1.5);
      dome.addColorStop(0, c['dome-light']);
      dome.addColorStop(0.45, c.dome);
      dome.addColorStop(1, c['dome-shade']);
      g.fillStyle = dome;
      g.fill();
      for (const a of [-1.2, -0.75, -0.25, 0.25, 0.75, 1.2]) {
        g.beginPath();
        for (let k = 0; k <= 16; k++) { const [r, y] = profile(k / 16); g.lineTo(x + Math.sin(a) * r, y); }
        g.strokeStyle = a < 0.4 ? fade(c['dome-light'], 0.85) : fade(c.dome, 0.9);
        g.lineWidth = Math.max(0.8, 0.16 * s);
        g.stroke();
      }
      // Round dormer, lantern and spire.
      g.fillStyle = c.trim;
      g.beginPath();
      g.arc(x - r1 * 0.02, base - 2.1 * s, 0.95 * s, 0, TAU);
      g.fill();
      g.fillStyle = night ? c.lamp : c.glass;
      g.beginPath();
      g.arc(x - r1 * 0.02, base - 2.1 * s, 0.6 * s, 0, TAU);
      g.fill();
      const tip = 48;
      round(1.3 * s, tip - 0.1, tip + 0.5, ...trim);
      round(0.85 * s, tip + 0.5, tip + 2.6, night ? c['gold-light'] : c.trim, night ? c.lamp : c.wall, c['wall-shade']);
      round(1.15 * s, tip + 2.5, tip + 2.9, ...trim);
      g.fillStyle = c.dome;
      g.beginPath();
      g.moveTo(x - s, Y(tip + 2.9));
      g.quadraticCurveTo(x - 0.25 * s, Y(tip + 3.6), x, Y(tip + 7.4));
      g.quadraticCurveTo(x + 0.25 * s, Y(tip + 3.6), x + s, Y(tip + 2.9));
      g.fill();
      g.fillStyle = c['gold-light'];
      g.beginPath();
      g.arc(x, Y(tip + 5.1), 0.3 * s, 0, TAU);
      g.fill();
      if (night) halo(g, x, Y(39), 11 * s, c.lamp, 0.28);
    }

    // A tree 9 m wide and 11 m high, painted large once and then scaled into the scene.
    function treeSprite(seed, light, mid, dark) {
      const random = seeded(seed);
      return layer(0, 0, 260, 320, g => {
        g.lineCap = 'round';
        g.strokeStyle = c.trunk;
        const branch = (x, y, a, length, width) => {
          const x1 = x + Math.cos(a) * length;
          const y1 = y + Math.sin(a) * length;
          g.lineWidth = width;
          g.beginPath();
          g.moveTo(x, y);
          g.quadraticCurveTo(x + Math.cos(a) * length * 0.5 + (random() - 0.5) * 8, y + Math.sin(a) * length * 0.5, x1, y1);
          g.stroke();
          if (width > 2.4) for (const d of [-0.5, 0.05, 0.5]) branch(x1, y1, a + d + (random() - 0.5) * 0.3, length * 0.68, width * 0.6);
        };
        branch(130, 318, -Math.PI / 2, 96, 13);
        const clumps = Array.from({ length: 34 }, () => {
          const a = random() * TAU;
          const r = Math.sqrt(random());
          return [130 + Math.cos(a) * r * 88, 128 + Math.sin(a) * r * 84, mix(24, 38, random())];
        }).sort((a, b) => b[1] - a[1]);
        for (const [x, y, r] of clumps) {
          for (const [dx, dy, spread, color, count] of [[4, 7, 1, dark, 26], [0, 0, 0.86, mid, 22], [-6, -9, 0.6, light, 9]]) {
            g.fillStyle = color;
            g.globalAlpha = 0.9;
            g.beginPath();
            for (let i = 0; i < count; i++) {
              const a = random() * TAU;
              const q = Math.sqrt(random()) * r * spread;
              const lx = x + dx + Math.cos(a) * q;
              const ly = y + dy + Math.sin(a) * q * 0.85;
              g.moveTo(lx, ly);
              g.ellipse(lx, ly, mix(4.5, 8, random()), mix(3, 5, random()), random() * Math.PI, 0, TAU);
            }
            g.fill();
          }
        }
        g.globalAlpha = 1;
      }).canvas;
    }
    function paintTree(g, sprite, X, Z, size) {
      const s = F / Z;
      const [x, y] = at(X, 0, Z);
      g.save();
      g.translate(x, y);
      g.scale(1, 0.24);
      halo(g, 0, 0, 5 * s * size, c.shadow, night ? 0.6 : 0.42);
      g.restore();
      g.drawImage(sprite, x - 4.6 * s * size, y - 11.2 * s * size, 9.2 * s * size, 11.3 * s * size);
    }
    function paintLamp(g, X, Z) {
      const s = F / Z;
      const [x, y] = at(X, 0, Z);
      g.fillStyle = c.iron;
      g.fillRect(x - 0.13 * s, y - 8 * s, 0.26 * s, 8 * s);
      g.fillRect(x - 0.3 * s, y - 1.2 * s, 0.6 * s, 1.2 * s);
      g.fillRect(x - 1.3 * s, y - 7.5 * s, 2.6 * s, 0.16 * s);
      for (const dx of [-1.3, 0, 1.3]) {
        const ly = y - (dx ? 7.9 : 8.5) * s;
        if (night) halo(g, x + dx * s, ly, 3.4 * s, c.lamp, 0.55);
        g.fillStyle = night ? c['gold-light'] : c.trim;
        g.beginPath();
        g.arc(x + dx * s, ly, 0.42 * s, 0, TAU);
        g.fill();
      }
    }

    function paintCity(g) {
      const golden = [3, 41].map(seed => treeSprite(seed, c['leaf-light'], c.leaf, c['leaf-shade']));
      const lilac = treeSprite(31, c['lilac-light'], c.lilac, c['lilac-shade']);
      for (const side of [-1, 1]) {
        const blocks = [{ z0: 48, z1: 69, h: 37, roof: 6 }, { z0: 71, z1: 97, h: 35, roof: 6.5, turret: true }, { z0: 111, z1: 138, h: 41, roof: 5 },
          { z0: 141, z1: 170, h: 33 }, { z0: 186, z1: 220, h: 44, roof: 5 }, { z0: 224, z1: 262, h: 36 }, { z0: 282, z1: 330, h: 47 },
          { z0: 336, z1: 390, h: 38, roof: 5 }, { z0: 410, z1: 480, h: 50 }, { z0: 500, z1: 600, h: 40 }];
        blocks.reverse().forEach((b, i) => {
          paintBuilding(g, side, { ...b, seed: 7 + i * 13 + (side > 0 ? 0 : 5) });
          if (b.turret && side > 0) paintTurret(g, b.z1 - 1);
          // Air between us and the far blocks.
          const haze = clamp((b.z0 - 100) / 420) * 0.5;
          if (haze > 0) {
            const [x0, y0] = at(side * half, b.h + 9, b.z0);
            const x1 = at(side * half, 0, b.z1)[0];
            g.globalCompositeOperation = 'source-atop';
            g.fillStyle = fade(c['sky-low'], haze);
            g.fillRect(Math.min(x0, x1) - 60, y0, Math.abs(x1 - x0) + 120, H);
            g.globalCompositeOperation = 'source-over';
          }
        });
      }
      const random = seeded(4);
      for (let z = 1300; z > 268; z -= mix(12, 20, random()) * z / 420) {
        for (const X of [-24.5, 24.5, -half + 4, half - 4]) paintTree(g, random() > 0.86 ? lilac : golden[random() > 0.5 ? 1 : 0], X + random() * 2, z, mix(0.85, 1.15, random()));
      }
      for (const z of [430, 340, 280]) for (const X of [-19, 19]) paintLamp(g, X, z);
      // Lawn trees around the plaza, then the near sidewalk.
      for (const [X, Z, size, kind] of [[-31, 172, 0.95, 0], [31, 176, 1, 2], [22, 186, 0.9, 1], [-22, 184, 0.85, 1]]) paintTree(g, kind === 2 ? lilac : golden[kind], X, Z, size);
      paintObelisk(g);
      paintLamp(g, -11.5, 142);
      paintLamp(g, 11.5, 142);
      // Nothing stands behind the title, the bomb or the skin button.
      const clear = (X, Z, reach) => {
        const [x, y] = at(X, 0, Z);
        const r = reach * F / Z;
        return x + r < W - 60 && !(title && y > title.y + title.size * 0.3 && x + r > title.x && x - r < title.x + TITLE_WIDTH * title.size) &&
          !(bomb && x + r > bomb.x - 100 * u);
      };
      for (const [Z, size, kind] of [[168, 1, 0], [140, 1.05, 1], [118, 1, 0], [101, 0.95, 2], [86, 0.9, 1], [74, 0.85, 0]]) {
        if (clear(half - 5, Z, 4.6 * size)) paintTree(g, kind === 2 ? lilac : golden[kind], half - 5, Z, size);
      }
      for (const Z of [109, 80]) if (clear(half - 7, Z, 2)) paintLamp(g, half - 7, Z);
      if (title) {
        // Haze over the street keeps the title apart from it.
        g.save();
        g.translate(W / 2, title.y + title.size * 0.55);
        g.scale(1, 0.24);
        halo(g, 0, 0, TITLE_WIDTH * title.size * 0.78, night ? c['road-near'] : c['sky-low'], 0.8);
        g.restore();
      }
    }

    // ---- Foreground ----

    // Fileteado: a scroll with leaves, the flourish of the city's painted signs. 100 wide, centered on y = 0.
    function flourish(g) {
      g.lineCap = 'round';
      const vine = new Path2D('M0 0 C14 -13 30 -13 42 -3 C54 8 70 10 78 0 C84 -9 73 -16 68 -9 C65 -4 71 -1 73 -4 M42 -3 C47 -14 60 -17 64 -13 M26 -10 C22 -18 12 -18 11 -12 C11 -8 16 -8 16 -11');
      const leaf = new Path2D('M0 0 C4 -8 13 -9 20 -4 C14 -3 13 2 8 4 C5 5 1 4 0 0 Z');
      for (const [x, y, a, k] of [[20, -7, 0.9, 0.85], [44, -1, 1.15, 0.95], [46, -3, -0.75, 0.8], [62, 6, 0.35, 0.8], [8, -5, 2.2, 0.6]]) {
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.scale(k, k);
        g.fillStyle = ramp(g, 0, -8, 0, 5, c['letter-shine'], c.celeste);
        g.fill(leaf);
        g.strokeStyle = fade(c.engrave, 0.6);
        g.lineWidth = 0.7;
        g.stroke(leaf);
        g.restore();
      }
      g.translate(0.6, 0.9);
      g.strokeStyle = fade(c.shadow, 0.45);
      g.lineWidth = 2.6;
      g.stroke(vine);
      g.translate(-0.6, -0.9);
      g.strokeStyle = c.gold;
      g.lineWidth = 2.3;
      g.stroke(vine);
      g.translate(-0.3, -0.5);
      g.strokeStyle = c['gold-light'];
      g.lineWidth = 0.8;
      g.stroke(vine);
      for (const [x, y] of [[86, 1], [91, 1], [95, 1]]) {
        g.fillStyle = c.gold;
        g.beginPath();
        g.arc(x, y, (98 - x) / 5.5, 0, TAU);
        g.fill();
      }
    }

    function paintParapet(g) {
      const middle = W / 2;
      const wing = Math.min((title ? TITLE_WIDTH * title.size / 2 : 200 * u) + 34 * u, W / 2 - 6);
      const sh = 46 * u; // Width of the curved shoulders.
      const outline = () => {
        g.beginPath();
        g.moveTo(-40, H + 40);
        g.lineTo(-40, ledge);
        g.lineTo(middle - wing - sh, ledge);
        g.bezierCurveTo(middle - wing - sh * 0.45, ledge, middle - wing - sh * 0.25, attic + 8 * u, middle - wing, attic);
        g.lineTo(middle + wing, attic);
        g.bezierCurveTo(middle + wing + sh * 0.25, attic + 8 * u, middle + wing + sh * 0.45, ledge, middle + wing + sh, ledge);
        g.lineTo(W + 40, ledge);
        g.lineTo(W + 40, H + 40);
        g.closePath();
      };
      outline();
      g.fillStyle = ramp(g, 0, attic, 0, H, c.stone, c.stone, c['stone-shade']);
      g.fill();
      g.save();
      g.clip();
      // Fine weathering.
      const random = seeded(90);
      for (let i = 0; i < W / 3; i++) {
        g.fillStyle = fade(random() > 0.5 ? c['stone-shade'] : c['stone-light'], 0.16);
        g.fillRect(random() * W, attic + random() * (H - attic), 1 + random() * 14, 0.7);
      }
      // Coping: lit top, edge, then the shadow it throws.
      // Strokes centered on the clipped outline, so half of each width shows.
      for (const [depth, color, alpha] of [[17, c['stone-shade'], 0.7], [11.5, c['stone-shade'], 1], [10, c['stone-light'], 1]]) {
        outline();
        g.strokeStyle = fade(color, alpha);
        g.lineWidth = depth * 2 * u;
        g.stroke();
      }
      // Dentils along the wings, a sunk panel in the middle.
      for (let x = 6 * u; x < W - 66; x += 13 * u) {
        if (Math.abs(x - middle) < wing + sh) continue;
        g.fillStyle = c['stone-light'];
        g.fillRect(x, ledge + 19 * u, 7 * u, 7 * u);
        g.fillStyle = c['stone-shade'];
        g.fillRect(x + 7 * u, ledge + 19 * u, 1.6 * u, 8 * u);
      }
      const top = attic + 24 * u;
      const panel = [middle - wing + 14 * u, top, wing * 2 - 28 * u, 48 * u];
      g.fillStyle = ramp(g, 0, top, 0, top + panel[3], c['stone-shade'], c.stone);
      g.beginPath();
      g.roundRect(...panel, 5 * u);
      g.fill();
      g.strokeStyle = c['stone-light'];
      g.lineWidth = 1.4 * u;
      g.stroke();
      g.restore();
      // City name in inlaid metal between two flourishes.
      const name = 'BUENOS AIRES';
      const size = 19 * u;
      const width = textWidth(name, 0.32) * size;
      const y = top + panel[3] / 2;
      if (width + 60 * u < panel[2]) {
        g.save();
        g.translate(middle - width / 2, y - size / 2);
        g.scale(size, size);
        g.lineJoin = 'miter';
        g.beginPath();
        g.rect(0, 0, width, 1.08);
        g.clip();
        lettering(g, name, 0.32, (ch, [, , path]) => {
          for (const [d, color] of [[0.07, fade(c['stone-light'], 0.8)], [0, c.engrave]]) {
            g.save();
            g.translate(d, d);
            g.strokeStyle = color;
            g.lineWidth = 0.15;
            if (ch === 'O') { g.beginPath(); g.ellipse(0.5, 0.5, 0.42, 0.425, 0, 0, TAU); g.stroke(); } else g.stroke(path);
            g.restore();
          }
        });
        g.restore();
        const k = Math.min(1.5 * u, (panel[2] - width - 48 * u) / 200);
        if (k > 0.35 * u) {
          for (const side of [-1, 1]) {
            g.save();
            g.translate(middle + side * (width / 2 + 14 * u), y + 1.5 * k);
            g.scale(side * k, k);
            flourish(g);
            g.restore();
          }
        }
      }
      if (night && title) halo(g, middle, attic, wing, c.celeste, 0.12);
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
      g.fillStyle = c['letter-shine'];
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
    function paintOperator(g) {
      const k = 1.16 * u;
      const x = Math.max(10, vx * 0.12);
      if (box.left < 120 * u || (title && x + 200 * k > title.x - 50 * u)) return;
      // Draw once in the rim color, then the figure slightly lower inside it.
      const figure = layer(0, 0, 180 * k, 112 * k, q => {
        q.translate(12 * k, 108 * k);
        q.scale(k, k);
        paintSniper(q);
        q.globalCompositeOperation = 'source-in';
        q.fillStyle = c.rim;
        q.fillRect(-20, -120, 200, 130);
        q.globalCompositeOperation = 'source-atop';
        q.translate(-0.75, 0.95);
        paintSniper(q);
      });
      g.save();
      g.translate(x + 40 * k, ledge + 4 * u);
      g.scale(1, 0.1);
      halo(g, 0, 0, 62 * k, c.shadow, 0.7);
      g.restore();
      g.drawImage(figure.canvas, x - 12 * k, ledge + 5 * u - 108 * k, 180 * k, 112 * k);
    }

    // C4: wrapped blocks under straps, a control unit with keypad and display. 170 wide, resting on y = 0.
    const LCD = { x: -46, y: -66, w: 62, h: 18 };
    function paintBomb(g) {
      g.save();
      g.translate(-6, 0);
      g.scale(1, 0.13);
      halo(g, 0, 0, 108, c.shadow, 0.95);
      g.restore();
      const paper = night ? ['#e0b987', '#b98a5c', '#7a5740'] : ['#f7dfae', '#dfb97c', '#a97f4d'];
      const tape = night ? ['#4b5570', '#1b2238', '#0d1224'] : ['#6b7686', '#333d4c', '#1d2531'];
      for (let i = 0; i < 3; i++) {
        const x = -80 + i * 53;
        poly(g, [[x, -33], [x + 12, -48], [x + 62, -48], [x + 51, -33]], ramp(g, 0, -48, 0, -33, paper[0], paper[1]));
        g.fillStyle = ramp(g, 0, -34, 0, 0, paper[1], paper[1], paper[2]);
        g.beginPath();
        g.roundRect(x, -34, 51.5, 34, 3);
        g.fill();
        g.strokeStyle = fade(paper[0], 0.9);
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(x + 2, -33.2); g.lineTo(x + 50, -33.2); g.stroke();
        // Folds of the wrapping and a stenciled band.
        g.strokeStyle = fade(paper[2], 0.6);
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(x + 3, -30); g.lineTo(x + 9, -17); g.lineTo(x + 3, -3);
        g.moveTo(x + 49, -30); g.lineTo(x + 43, -17); g.lineTo(x + 49, -3);
        g.stroke();
        g.fillStyle = fade('#a8392c', 0.8);
        g.fillRect(x + 13, -8.5, 26, 2);
        g.fillStyle = fade(paper[2], 0.8);
        for (let k = 0; k < 4; k++) g.fillRect(x + 13 + k * 7, -5, 5, 1.2);
      }
      poly(g, [[79, 0], [79, -33], [90, -47], [90, -12]], paper[2]);
      for (const x of [-60, 46]) {
        poly(g, [[x, -33], [x + 12, -48.4], [x + 24, -48.4], [x + 12, -33]], tape[1]);
        g.fillStyle = ramp(g, x, 0, x + 12, 0, tape[1], tape[0], tape[1]);
        g.fillRect(x, -34, 12, 34);
        g.fillStyle = fade('#ffffff', 0.13);
        g.fillRect(x + 1.5, -34, 1.5, 34);
      }
      // Control unit, standing a little proud of the blocks.
      g.fillStyle = tape[2];
      g.beginPath(); g.roundRect(-55, -76, 116, 58, 6); g.fill();
      g.fillStyle = ramp(g, 0, -78, 0, -22, tape[0], tape[1], tape[1]);
      g.beginPath(); g.roundRect(-56, -78, 116, 57, 6); g.fill();
      g.strokeStyle = fade('#ffffff', night ? 0.22 : 0.4);
      g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(-50, -77.4); g.lineTo(54, -77.4); g.stroke();
      g.fillStyle = tape[2];
      for (const [x, y] of [[-51.5, -73.5], [55.5, -73.5], [-51.5, -25.5], [55.5, -25.5]]) { g.beginPath(); g.arc(x, y, 1.7, 0, TAU); g.fill(); }
      // Display.
      g.beginPath(); g.roundRect(LCD.x - 3, LCD.y - 3, LCD.w + 6, LCD.h + 6, 2.5); g.fill();
      g.fillStyle = night ? ramp(g, 0, LCD.y, 0, LCD.y + LCD.h, '#8fae4a', '#c4d873') : ramp(g, 0, LCD.y, 0, LCD.y + LCD.h, '#a9bd72', '#ccd99a');
      g.fillRect(LCD.x, LCD.y, LCD.w, LCD.h);
      g.fillStyle = fade('#ffffff', 0.25);
      poly(g, [[LCD.x, LCD.y], [LCD.x + 26, LCD.y], [LCD.x + 14, LCD.y + LCD.h], [LCD.x, LCD.y + LCD.h]], fade('#ffffff', 0.2));
      // Keypad.
      for (let i = 0; i < 12; i++) {
        const x = 24 + (i % 3) * 10.4;
        const y = -71 + Math.floor(i / 3) * 11;
        g.fillStyle = tape[2];
        g.beginPath(); g.roundRect(x, y + 1.2, 8.6, 8.4, 1.6); g.fill();
        g.fillStyle = i === 9 ? '#c9483a' : i === 11 ? '#5c9a5a' : ramp(g, 0, y, 0, y + 8, '#eef1f4', '#b9c1cc');
        g.beginPath(); g.roundRect(x, y, 8.6, 7.8, 1.6); g.fill();
        g.fillStyle = fade('#1d2531', 0.65);
        g.fillRect(x + 3.4, y + 2.2, 1.8, 3.4);
      }
      // Vents and the LED socket.
      g.fillStyle = tape[2];
      for (let k = 0; k < 5; k++) g.fillRect(-46 + k * 6, -38, 3, 9);
      g.beginPath(); g.arc(4, -34, 5, 0, TAU); g.fill();
      // Wires from the unit into the blocks.
      for (const [d, color, high] of [['M-40 -22 C-48 -4 -66 -30 -72 -12', '#c33d31', '#ff8d7c'], ['M-28 -22 C-30 -2 -6 -30 -2 -12', '#2f73b8', '#8ec8f7'], ['M28 -22 C30 0 66 -34 70 -13', '#d8a21e', '#ffe28a']]) {
        const path = new Path2D(d);
        g.lineCap = 'round';
        g.save(); g.translate(1, 2); g.strokeStyle = fade(tape[2], 0.45); g.lineWidth = 3; g.stroke(path); g.restore();
        g.strokeStyle = color; g.lineWidth = 2.8; g.stroke(path);
        g.save(); g.translate(-0.4, -0.7); g.strokeStyle = high; g.lineWidth = 0.8; g.stroke(path); g.restore();
      }
      // Antenna.
      g.strokeStyle = tape[1];
      g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(-46, -78); g.lineTo(-51, -104); g.stroke();
      g.fillStyle = tape[0];
      g.beginPath(); g.arc(-51, -105, 2.6, 0, TAU); g.fill();
    }
    // Seven-segment digits of the arming code, typed in while the page opens.
    const SEGMENTS = { 0: 'abcdef', 3: 'abgcd', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg' };
    const STROKES = { a: [0, 0, 1, 0], b: [1, 0, 1, 1], c: [1, 1, 1, 2], d: [0, 2, 1, 2], e: [0, 1, 0, 2], f: [0, 0, 0, 1], g: [0, 1, 1, 1] };
    const CODE = [...'7355608'].map(digit => [...SEGMENTS[digit]].map(key => STROKES[key]));

    // ---- Per-frame drawing ----

    function drawTraffic(ctx) {
      // Cars far down the avenue; headlights and tail lights stretch into trails at night.
      const NEAR = 258;
      const FAR = 1100;
      ctx.lineCap = 'round';
      for (const car of cars) {
        const p = (car.z + clock * 0.011 * car.speed) % 1;
        const z = car.away ? mix(NEAR, FAR, p) : mix(FAR, NEAR, p);
        const s = F / z;
        const [x, y] = at(LANES[car.lane], 0, z);
        if (x < -30 || x > W + 30) continue;
        const show = smooth(p * 12) * smooth((1 - p) * 12);
        if (night) {
          const [x1, y1] = at(LANES[car.lane], 0, z + 40);
          ctx.strokeStyle = car.away ? c['car-from'] : c['car-to'];
          for (const [width, alpha] of [[2, 0.2], [0.55, 0.9]]) {
            ctx.globalAlpha = show * alpha;
            ctx.lineWidth = Math.max(0.7, width * s);
            ctx.beginPath();
            ctx.moveTo(x, y - 0.7 * s);
            ctx.lineTo(x1, y1 - 0.7 * F / (z + 40));
            ctx.stroke();
          }
          continue;
        }
        ctx.globalAlpha = show * 0.3;
        ctx.fillStyle = c.shadow;
        ctx.fillRect(x - 1.1 * s, y - 0.3 * s, 2.2 * s, 0.7 * s);
        ctx.globalAlpha = show;
        // Black and yellow taxis among white and blue cars.
        ctx.fillStyle = car.tint < 0.35 ? c.iron : car.tint < 0.7 ? c['car-to'] : c['car-from'];
        ctx.beginPath();
        ctx.roundRect(x - 0.95 * s, y - 1.1 * s, 1.9 * s, 0.95 * s, 0.25 * s);
        ctx.fill();
        ctx.fillStyle = car.tint < 0.35 ? c['leaf-light'] : c['glass-high'];
        ctx.fillRect(x - 0.7 * s, y - 1.6 * s, 1.4 * s, 0.6 * s);
      }
      ctx.globalAlpha = 1;
    }

    // Smoke blooms in two seconds, holds, thins out, and after a pause blooms again.
    const SMOKE_CYCLE = 30;
    function drawSmoke(ctx) {
      const side = W - box.right;
      if (side < 90) return;
      const time = clock % SMOKE_CYCLE;
      const reach = Math.min(170 * u, side * 0.42);
      const x = box.right + Math.max(side * 0.3, reach * 0.62);
      const y = ledge + 4 * u;
      for (const puff of puffs) {
        const age = time - puff.delay;
        if (age <= 0) continue;
        const grow = 1 - Math.exp(-age * 1.9);
        const gone = smooth((time - 17 - puff.delay * 5) / 8);
        const alpha = 0.92 * smooth(age * 2.5) * (1 - gone);
        if (alpha < 0.01) continue;
        const size = reach * puff.size * (0.25 + 0.75 * grow) * (1 + gone * 0.45);
        const px = x + puff.x * reach * 0.92 * grow + Math.sin(clock * 0.22 + puff.sway) * 5 * u + gone * 34 * u;
        const py = y + puff.y * reach * 1.12 * grow - gone * 30 * u + Math.cos(clock * 0.19 + puff.sway) * 3 * u;
        // Puffs near the ground take the shade, those on top the light.
        const tone = puff.y < -0.44 ? 0 : puff.y < -0.16 ? 1 : 2;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(px, py - size * 0.25);
        ctx.rotate(Math.sin(puff.turn + clock * puff.spin) * 0.18); // Little, so the light keeps its side.
        ctx.drawImage(layers.smoke[tone][puff.kind], -size, -size, size * 2, size * 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      // Now and then a few thin tracers leave the smoke.
      const shot = (clock + 3) % 13;
      if (shot < 0.75) {
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.3 * u;
        for (let i = 0; i < 3; i++) {
          const p = (shot - i * 0.17) / 0.34;
          if (p <= 0 || p >= 1) continue;
          const point = q => [mix(x - reach * 0.5, vx + 40 * u, q), mix(y - reach * (0.8 + i * 0.08), hy + (110 + i * 14) * u, q)];
          const head = Math.min(1, p * 1.25);
          const [x0, y0] = point(Math.max(0, head - 0.24));
          const [x1, y1] = point(head);
          ctx.strokeStyle = ramp(ctx, x0, y0, x1, y1, fade(c.aim, 0), fade(c['gold-light'], 0.85 * (1 - p)));
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }
    }
    // A flashbang far down the avenue: a brief, soft bloom of light.
    function drawFlash(ctx) {
      const time = (clock + 9) % 19;
      if (time > 1.6) return;
      const strength = smooth(time / 0.08) * (1 - smooth(time / 1.6));
      const [x, y] = at(-30, 8, 330);
      halo(ctx, x, y, 120 * u, c['sun-core'], strength * (night ? 0.75 : 0.85));
    }

    const LEAF = new Path2D('M0 -1 L.22 -.52 L.62 -.74 L.55 -.3 L1 -.12 L.6 .16 L.66 .5 L.2 .36 L.05 1 L-.05 1 L-.2 .36 L-.66 .5 L-.6 .16 L-1 -.12 L-.55 -.3 L-.62 -.74 L-.22 -.52 Z');
    function drawLeaves(ctx, t) {
      for (const leaf of leaves) {
        const fall = (leaf.y + clock * 0.022 * leaf.rate) % 1;
        const x = ((leaf.x + clock * 0.006 * leaf.rate + Math.sin(t * 0.5 * leaf.rate + leaf.phase) * 0.012) % 1) * (W + 40) - 20;
        const y = fall * (H + 40) - 20;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(t * 0.7 * leaf.rate + leaf.phase) * 1.1 + leaf.phase);
        ctx.scale(leaf.size * (0.35 + 0.65 * Math.abs(Math.cos(t * 0.9 * leaf.rate + leaf.phase))), leaf.size);
        ctx.globalAlpha = 0.85 * smooth(fall * 8) * smooth((1 - fall) * 10);
        ctx.fillStyle = leaf.kind > 0.6 ? c['leaf-light'] : leaf.kind > 0.2 ? c.leaf : c['lilac-light'];
        ctx.fill(LEAF);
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
        const glow = aim ? c.aim : c.celeste;
        if (night) for (const [width, alpha] of [[0.5, 0.05], [0.36, 0.08], [0.25, 0.13]]) pass(0, 0, glow, width, alpha);
        // Solid sides behind the face give the letters their depth.
        for (let k = 6; k > 0; k--) pass(k * 0.011, k * 0.004, aim ? c['leaf-shade'] : c['letter-side'], 0.15);
        const face = ramp(g, -left, 0, TITLE_WIDTH - left, 0.3, c['letter-a'], c['letter-b']);
        pass(0, 0, aim ? c.aim : face, 0.15);
        pass(-0.022, -0.022, aim ? c['gold-light'] : c['letter-shine'], 0.022, 0.85);
      });
      g.restore();
    }
    const written = SearcherSkins.opening();
    function drawTitle(ctx) {
      const progress = written();
      if (title && progress > 0) {
        if (progress < 1) paintTitle(ctx, progress);
        else {
          const pad = 30;
          layers.title ??= layer(Math.floor(title.x) - pad, Math.floor(title.y) - pad, TITLE_WIDTH * title.size + pad * 2, title.size + pad * 2, g => paintTitle(g, 1));
          layers.title.draw(ctx);
        }
      }
      if (!bomb) return;
      ctx.save();
      ctx.translate(bomb.x, bomb.y);
      ctx.scale(bomb.k, bomb.k);
      ctx.strokeStyle = '#27331a';
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      CODE.slice(0, Math.round(progress * CODE.length)).forEach((digit, i) => {
        const x = LCD.x + 6 + i * 7.6;
        for (const [x0, y0, x1, y1] of digit) {
          ctx.moveTo(x + x0 * 4.4, LCD.y + 4 + y0 * 5);
          ctx.lineTo(x + x1 * 4.4, LCD.y + 4 + y1 * 5);
        }
      });
      ctx.stroke();
      // The LED blinks once a second.
      const beat = still.matches ? 1 : Math.exp(-(clock % 1.1) * 4.5);
      ctx.fillStyle = '#7d1f1a';
      ctx.beginPath();
      ctx.arc(4, -34, 3.3, 0, TAU);
      ctx.fill();
      halo(ctx, 4, -34, 34, '#ff3b2e', beat * 0.75);
      ctx.fillStyle = fade('#ffb3a4', beat);
      ctx.beginPath();
      ctx.arc(4, -34, 2.6, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Bombsite marks as in a player's view: A on the Obelisco, B over the planted bomb.
    function paintMark(g, letter, x, y, foot, color) {
      const r = 14 * u;
      g.strokeStyle = ramp(g, 0, y + r, 0, foot, fade(color, 0.9), fade(color, 0.15));
      g.lineWidth = 1.2 * u;
      g.beginPath();
      g.moveTo(x, y + r * 1.35);
      g.lineTo(x, foot);
      g.stroke();
      g.fillStyle = fade(night ? c['road-near'] : c['trim'], 0.82);
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 1.7 * u;
      g.stroke();
      // Four small notches turn the ring into a target.
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.lineTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3);
      }
      g.stroke();
      const size = 12.5 * u;
      g.save();
      g.translate(x - GLYPHS[letter][0] * size / 2, y - size / 2);
      g.scale(size, size);
      g.lineWidth = 0.17;
      g.stroke(GLYPHS[letter][2]);
      g.restore();
    }

    function paint() {
      layers = {
        back: layer(0, 0, W, H, g => { paintSky(g); paintGround(g); }),
        city: layer(0, 0, W, H, paintCity),
        front: layer(0, 0, W, H, g => {
          paintParapet(g);
          paintOperator(g);
          if (bomb) {
            g.save();
            g.translate(bomb.x, bomb.y);
            g.scale(bomb.k, bomb.k);
            paintBomb(g);
            g.restore();
            paintMark(g, 'B', bomb.x, bomb.y - 152 * u, bomb.y - 90 * u, night ? '#ff7a66' : '#cf4433');
          }
          const tip = at(0, 67.5, OBELISK_Z)[1];
          paintMark(g, 'A', vx, tip - 32 * u, tip - 4 * u, c.aim);
        }),
        smoke: [[c['smoke-light'], c['smoke-light'], c['smoke-shade']], [c['smoke-light'], c.smoke, c['smoke-shade']], [c['smoke-mid'], c.smoke, c['smoke-shade']]]
          .map((tones, i) => [2, 11, 23].map(seed => puffSprite(seed + i * 100, ...tones, 0.66))),
      };
    }

    return SearcherSkins.canvasLayer({
      fps: 75, // Every frame at 60 Hz, every second one at 120 Hz.
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        clock += dt;
        if (!layers) paint();
        layers.back.draw(ctx);
        drawTraffic(ctx);
        drawFlash(ctx);
        layers.city.draw(ctx);
        drawSmoke(ctx);
        drawLeaves(ctx, t);
        layers.front.draw(ctx);
        drawTitle(ctx);
      },
    });
  },
});
