"use strict";

// Mid-Autumn Festival 2027, as a Song-dynasty blue-green landscape (青绿山水) on silk.
// A very large moon rises behind the right-hand peaks, a tall massif stands on the left,
// and a small boat crosses the moon's path on the water. Dark mode is gold line on indigo silk.
//
// Every mountain is a stack of folds painted back to front. A fold is azurite or malachite
// at its crest and melts into ochre and bare silk at its foot, so each crest reads against
// the pale foot behind it. fold.at(u, v) maps "across, down" onto the fold; its contour,
// texture strokes (皴), facets and gold line all follow from that.
SearcherSkins.define('midautumn', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    const smooth = (a, b, x) => {
      const t = clamp((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
    // Seeded noise: repaints must not move anything.
    const noise = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };

    let W = 0;
    let H = 0;
    let pending = null;  // A new window size that has not been laid out yet.
    let s = 1;           // Pixels per design pixel (the design is 1440 x 820).
    let tall = 1;        // The same for heights: narrow, high windows get steeper peaks.
    let box = null;
    let east = 0;        // X the right-hand group is placed from.
    let shore = 0;       // Y of the far waterline.
    let moon = null;
    let night = false;
    let c = {};
    let art = null;      // Cached paint.
    let tiles = null;    // Silk and pigment textures; they do not depend on the size.
    let folds = [];
    let florets = [];
    let gilded = false;  // Whether the finished gold lines are baked into the cached peaks.

    /* ---------- Paint helpers ---------- */

    function sheet(width, height, paint, x = 0, y = 0, detail = 1) {
      const ratio = (devicePixelRatio || 1) * detail;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(width * ratio));
      canvas.height = Math.max(1, Math.ceil(height * ratio));
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.translate(-x, -y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      paint(ctx);
      return { canvas, ctx, x, y, width: canvas.width / ratio, height: canvas.height / ratio };
    }
    const stamp = (ctx, layer, x = layer.x, y = layer.y) => ctx.drawImage(layer.canvas, x, y, layer.width, layer.height);
    const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    function mix(a, b, t) {
      const q = channels(b);
      return `#${channels(a).map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join('')}`;
    }
    const fade = (hex, alpha) => hex + Math.round(clamp(alpha) * 255).toString(16).padStart(2, '0');
    function blend(ctx, x0, y0, x1, y1, stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach(([at, color]) => fill.addColorStop(at, color));
      return fill;
    }
    // A brush line: thin at both ends, fuller in the middle.
    function brush(ctx, points, width) {
      const last = points.length - 1;
      const sides = [[], []];
      points.forEach(([x, y], i) => {
        const [ax, ay] = points[Math.max(0, i - 1)];
        const [bx, by] = points[Math.min(last, i + 1)];
        const length = Math.hypot(bx - ax, by - ay) || 1;
        const half = width * (0.12 + 0.38 * Math.sin(Math.PI * i / last));
        const [nx, ny] = [-(by - ay) / length * half, (bx - ax) / length * half];
        sides[0].push([x + nx, y + ny]);
        sides[1].unshift([x - nx, y - ny]);
      });
      ctx.moveTo(...sides[0][0]);
      [...sides[0], ...sides[1]].forEach(point => ctx.lineTo(...point));
      ctx.closePath();
    }

    /* ---------- Silk and pigment ---------- */

    // A seamless tile; value(x, y) gives -1 (darker) to 1 (lighter).
    function tile(size, strength, value) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(size, size);
      const [dark, light] = [channels(c.stain), channels(c.mist)];
      for (let y = 0, i = 0; y < size; y++) {
        for (let x = 0; x < size; x++, i += 4) {
          const v = value(x, y);
          const tone = v < 0 ? dark : light;
          image.data[i] = tone[0];
          image.data[i + 1] = tone[1];
          image.data[i + 2] = tone[2];
          image.data[i + 3] = Math.min(255, Math.abs(v) * strength * 255);
        }
      }
      ctx.putImageData(image, 0, 0);
      return canvas;
    }
    function cloudy(size, cells, seed) {
      const random = noise(seed);
      const octaves = [1, 2, 4].map(k => ({ n: cells * k, weight: 1 / k, grid: Array.from({ length: (cells * k) ** 2 }, () => random() * 2 - 1) }));
      return (x, y) => {
        let sum = 0;
        for (const { n, weight, grid } of octaves) {
          const [px, py] = [x / size * n, y / size * n];
          const [ix, iy] = [Math.floor(px), Math.floor(py)];
          const [fx, fy] = [px - ix, py - iy].map(f => f * f * (3 - 2 * f));
          const [x1, y1] = [(ix + 1) % n, (iy + 1) % n];
          sum += weight * lerp(lerp(grid[iy * n + ix], grid[iy * n + x1], fx), lerp(grid[y1 * n + ix], grid[y1 * n + x1], fx), fy);
        }
        return sum;
      };
    }
    function paintTiles() {
      const random = noise(3);
      const size = 320;
      const pitch = devicePixelRatio > 1 ? 4 : 2; // Device pixels per thread.
      const count = size / pitch;
      const [warp, weft] = [0, 1].map(() => Array.from({ length: count }, () => random() - 0.5));
      const cloud = cloudy(count, 5, 8);
      const wander = Float32Array.from({ length: count * count }, (_, n) => cloud(n % count, Math.floor(n / count)) * 0.2);
      tiles = {
        // Plain weave: warp and weft take turns on top, and no two threads are alike.
        weave: tile(size, pitch > 2 ? 0.15 : 0.1, (x, y) => {
          const [i, j] = [Math.floor(x / pitch), Math.floor(y / pitch)];
          const over = (i + j) % 2 ? weft[j] : warp[i];
          const gap = pitch > 2 && (x % pitch === 0 || y % pitch === 0) ? -0.55 : 0;
          return over * 0.5 + gap + wander[j * count + i] + ((i + j) % 2 ? 0.2 : -0.2);
        }),
        age: tile(128, 0.2, cloudy(128, 3, 21)),
        pigment: tile(128, 0.24, cloudy(128, 9, 34)),
      };
    }
    // Lays a texture over whatever is already painted on the sheet.
    function texture(ctx, image, scale, area) {
      const pattern = ctx.createPattern(image, 'repeat');
      pattern.setTransform(new DOMMatrix().scale(scale));
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = pattern;
      ctx.fillRect(...area);
      ctx.restore();
    }
    const weaveScale = () => 1 / (devicePixelRatio || 1);

    function paintSky(ctx) {
      ctx.fillStyle = blend(ctx, 0, 0, 0, H, [[0, c['silk-top']], [0.42, c.silk], [shore / H, c['silk-low']], [1, c.silk]]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = blend(ctx, 0, shore - 6 * tall, 0, H, [[0, fade(c.water, 0)], [0.1, fade(c.water, 0.42)], [0.45, fade(c.water, 0.24)], [1, fade(c.water, 0.5)]]);
      ctx.fillRect(0, shore - 6 * tall, W, H);
      // The mountains' colors sink into the water below them.
      folds.filter(fold => !fold.rank).forEach(({ x, w, h }) => {
        ctx.save();
        ctx.translate(x, shore + h * 0.14);
        ctx.scale(w * 0.9, h * 0.2);
        const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        pool.addColorStop(0, fade(c.malachite, 0.2));
        pool.addColorStop(1, fade(c.malachite, 0));
        ctx.fillStyle = pool;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      });
      texture(ctx, tiles.age, 8.6, [0, 0, W, H]);
      texture(ctx, tiles.weave, weaveScale(), [0, 0, W, H]);
      // Handled edges of an old scroll.
      const edge = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.55);
      edge.addColorStop(0, fade(c.stain, 0));
      edge.addColorStop(1, fade(c.stain, night ? 0.5 : 0.26));
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, W, H);
    }

    /* ---------- Moon ---------- */

    function paintMoon(ctx) {
      const { r } = moon;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      const fill = ctx.createRadialGradient(-r * 0.15, -r * 0.25, r * 0.1, 0, 0, r);
      fill.addColorStop(0, c.moon);
      fill.addColorStop(0.72, mix(c.moon, c['moon-low'], 0.35));
      fill.addColorStop(1, c['moon-low']);
      ctx.fillStyle = fill;
      ctx.fill();
      // The old shadow in the moon, as a few pools of pale wash.
      ctx.save();
      ctx.clip();
      [[-0.3, -0.34, 0.42, 0.2], [0.12, -0.42, 0.3, 0.16], [0.3, -0.12, 0.34, 0.17], [-0.42, 0.02, 0.3, 0.14], [0.02, 0.1, 0.3, 0.1], [0.42, 0.3, 0.24, 0.12], [-0.12, 0.52, 0.34, 0.08]].forEach(([x, y, size, alpha]) => {
        const pool = ctx.createRadialGradient(x * r, y * r, 0, x * r, y * r, size * r);
        pool.addColorStop(0, fade(c['moon-mark'], alpha * 2));
        pool.addColorStop(0.55, fade(c['moon-mark'], alpha * 1.3));
        pool.addColorStop(1, fade(c['moon-mark'], 0));
        ctx.fillStyle = pool;
        ctx.fillRect(-r, -r, r * 2, r * 2);
      });
      ctx.restore();
      ctx.globalAlpha = 0.4;
      texture(ctx, tiles.weave, weaveScale(), [-r, -r, r * 2, r * 2]);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = fade(c.gold, 0.85);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, r - 0.4, 0, TAU);
      ctx.stroke();
    }
    // 烘云托月: the silk around the moon is washed darker, which makes the bare disc shine.
    function paintWash(ctx) {
      const { r } = moon;
      const ring = ctx.createRadialGradient(0, 0, r * 0.95, 0, 0, r * 2.6);
      [[0, 0.3], [0.12, 0.25], [0.4, 0.11], [1, 0]].forEach(([at, alpha]) => ring.addColorStop(at, `rgb(${c.wash} / ${alpha * (night ? 1.3 : 1)})`));
      ctx.fillStyle = ring;
      ctx.fillRect(-r * 2.6, -r * 2.6, r * 5.2, r * 5.2);
    }
    function paintGlow(ctx) {
      const { r } = moon;
      const glow = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 2.2);
      [[0, 0.72], [0.07, 0.42], [0.2, 0.18], [0.45, 0.06], [1, 0]].forEach(([at, alpha]) => glow.addColorStop(at, `rgb(${c.glow} / ${alpha})`));
      ctx.fillStyle = glow;
      ctx.fillRect(-r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
    }

    /* ---------- Mountains ---------- */

    // Silhouettes, drawn by hand. Each flank is a list of [distance from the summit in half
    // widths, depth from 0 to 1], so a ledge is a long step out over a short step down.
    // Ridges are [across, down] lines inside the peak; its shaded facet lies on their `side`.
    const SHAPES = {
      crag: {
        flanks: [
          [[0, 0], [0.04, 0.006], [0.075, 0.03], [0.1, 0.085], [0.17, 0.11], [0.2, 0.16], [0.225, 0.27], [0.34, 0.3], [0.39, 0.35], [0.42, 0.47], [0.56, 0.5], [0.62, 0.56], [0.66, 0.7], [0.85, 0.84], [1, 1]],
          [[0, 0], [0.07, 0.012], [0.12, 0.045], [0.15, 0.1], [0.27, 0.125], [0.32, 0.16], [0.35, 0.25], [0.47, 0.29], [0.54, 0.34], [0.57, 0.44], [0.73, 0.475], [0.8, 0.52], [0.84, 0.64], [1, 0.78], [1.15, 1]],
        ],
        ridges: [
          { side: 1, line: [[0, 0.012], [0.12, 0.09], [-0.2, 0.2], [0.06, 0.34], [-0.1, 0.46], [0.02, 0.64]] },
          { side: 1, line: [[0.74, 0.13], [0.42, 0.21], [0.56, 0.33], [0.36, 0.52]] },
          { side: 1, line: [[0.8, 0.31], [0.6, 0.4], [0.72, 0.5], [0.55, 0.66]] },
          { side: -1, line: [[-0.7, 0.32], [-0.48, 0.4], [-0.6, 0.52], [-0.46, 0.66]] },
        ],
      },
      horn: {
        flanks: [
          [[0, 0], [0.04, 0.008], [0.1, 0.045], [0.18, 0.12], [0.3, 0.215], [0.5, 0.32], [0.6, 0.42], [0.78, 0.6], [1, 0.8], [1.15, 1]],
          [[0, 0], [0.04, 0.006], [0.09, 0.03], [0.13, 0.09], [0.17, 0.2], [0.31, 0.235], [0.38, 0.29], [0.43, 0.5], [0.6, 0.76], [0.85, 1]],
        ],
        ridges: [
          { side: 1, line: [[0, 0.02], [0.2, 0.12], [-0.05, 0.28], [0.12, 0.5]] },
          { side: -1, line: [[-0.5, 0.17], [-0.3, 0.32], [-0.48, 0.55]] },
        ],
      },
      mesa: {
        flanks: [
          [[0, 0], [0.18, 0.004], [0.28, 0.04], [0.32, 0.16], [0.38, 0.32], [0.57, 0.36], [0.65, 0.42], [0.72, 0.68], [0.95, 1]],
          [[0, 0], [0.08, 0.002], [0.22, 0.022], [0.38, 0.045], [0.46, 0.08], [0.51, 0.17], [0.56, 0.34], [0.7, 0.46], [0.92, 0.7], [1.1, 1]],
        ],
        ridges: [{ side: 1, line: [[0.3, 0.04], [0.16, 0.17], [0.36, 0.34], [0.2, 0.55]] }, { side: -1, line: [[-0.5, 0.05], [-0.36, 0.22], [-0.5, 0.42]] }],
      },
      mound: {
        flanks: [
          [[0, 0], [0.1, 0.02], [0.2, 0.065], [0.27, 0.14], [0.45, 0.18], [0.52, 0.26], [0.72, 0.31], [0.82, 0.46], [1, 0.68], [1.12, 1]],
          [[0, 0], [0.12, 0.012], [0.22, 0.05], [0.36, 0.075], [0.43, 0.17], [0.6, 0.22], [0.68, 0.34], [0.86, 0.54], [1.05, 1]],
        ],
        ridges: [{ side: 1, line: [[0, 0.02], [0.24, 0.14], [0.04, 0.27], [0.18, 0.46]] }, { side: -1, line: [[-0.6, 0.18], [-0.42, 0.3], [-0.56, 0.48]] }],
      },
      rock: {
        flanks: [
          [[0, 0], [0.09, 0.015], [0.2, 0.1], [0.27, 0.26], [0.48, 0.33], [0.58, 0.58], [0.8, 1]],
          [[0, 0], [0.12, 0.03], [0.21, 0.18], [0.44, 0.24], [0.55, 0.46], [0.9, 1]],
        ],
        ridges: [{ side: 1, line: [[0.05, 0.03], [0.25, 0.22], [0.08, 0.5]] }],
      },
    };
    const STEPS = 72;
    const depth = i => (i / STEPS) ** 1.7; // Samples gather at the summit, where the line turns.
    // x, top: the summit. w: half the width at the foot. flip: mirrors the silhouette.
    function makeFold(random, x, top, w, h, { shape = 'mound', flip = false, tone = 0, layer = 1, rank = 0 } = {}) {
      const hand = flip ? -1 : 1;
      const { flanks, ridges } = SHAPES[shape];
      const edges = [-1, 1].map(side => {
        // The same silhouette never comes out twice: every corner moves a little.
        const line = flanks[side * hand < 0 ? 0 : 1].map(([out, v]) => [out * lerp(0.95, 1.06, random()), v > 0.1 && v < 1 ? v + (random() - 0.5) * 0.024 : v]);
        const waves = [[17, 0.013], [41, 0.007]].map(([rate, size]) => [rate * lerp(0.75, 1.3, random()), size, random() * TAU]);
        const reach = v => {
          const i = Math.max(1, line.findIndex(point => point[1] >= v));
          const [[a, from], [b, to]] = [line[i - 1], line[i]];
          return lerp(a, b, clamp((v - from) / (to - from)));
        };
        let widest = 0; // A flank never turns back under itself.
        return Float32Array.from({ length: STEPS + 1 }, (_, i) => {
          const v = depth(i);
          const soft = Math.min(0.011, v * 0.4, 1 - v); // Rounds the corners.
          let out = (reach(v - soft) + reach(v) + reach(v + soft)) / 3;
          for (const [rate, size, phase] of waves) out += size * Math.sin(rate * v + phase) * Math.min(1, v * 7);
          widest = Math.max(widest, out);
          return x + side * w * widest;
        });
      });
      const at = (u, v) => {
        const i = Math.min(STEPS - 0.001, clamp(v) ** (1 / 1.7) * STEPS);
        const [k, f] = [Math.floor(i), i % 1];
        const [left, right] = edges.map(edge => lerp(edge[k], edge[k + 1], f));
        return [lerp(left, right, (u + 1) / 2), top + h * v];
      };
      const spines = ridges.slice(0, rank ? 1 : 4).map(({ side, line }) => {
        const points = line.map(([u, v]) => [hand * (u + (random() - 0.5) * 0.12), v]);
        return { side: side * hand, line: Array.from({ length: 21 }, (_, i) => along(points, i / 20)) };
      });
      return { x, top, w, h, tone, layer, rank, at, spines, seed: random() * 1e6 | 0 };
    }
    const covers = (fold, x, y) => {
      const v = (y - fold.top) / fold.h;
      return v > 0 && v < 0.76 && x > fold.at(-1, v)[0] && x < fold.at(1, v)[0];
    };
    // Every peak is placed by hand, back to front: [distance from the panel, height, half width,
    // silhouette, mirrored, tone (0 azurite, 1 malachite), spurs that step down in front].
    function raise() {
      folds = [];
      const random = noise(2027);
      const place = (x, layer, list) => list.forEach(([d, height, w, shape, flip, tone, spurs]) => {
        const [top, h] = [shore - height * tall, height * tall * 1.02];
        const main = makeFold(random, x(d), top, w * s, h, { shape, flip, tone, layer });
        folds.push(main);
        for (let i = 0; i < spurs; i++) {
          const side = (i % 2 ? 1 : -1) * (flip ? 1 : -1);
          const v = lerp(0.42, 0.8, (i + random() * 0.6) / spurs);
          const [px, py] = main.at(side * lerp(0.45, 1, random()), v);
          folds.push(makeFold(random, px, py, w * s * lerp(0.36, 0.62, random()), (shore - py) * 1.02, {
            shape: ['horn', 'mound', 'rock', 'mound', 'mesa'][Math.floor(random() * 5)], flip: side < 0, tone: clamp(tone + lerp(0.05, 0.7, random())), layer, rank: 1,
          }));
        }
      });
      const left = d => box.left - d * s;
      const right = d => east + d * s;
      place(left, 0, [[790, 400, 220, 'crag', true, 0, 3], [620, 280, 190, 'horn', false, 0.4, 2], [455, 352, 180, 'mesa', false, 0.3, 2], [362, 330, 170, 'horn', false, 0.3, 1], [186, 388, 190, 'horn', true, 0.2, 1], [272, 486, 235, 'crag', false, 0, 4], [92, 256, 175, 'horn', true, 0.15, 2]]);
      place(right, 0, [[720, 280, 190, 'horn', false, 0.35, 2], [560, 350, 210, 'crag', true, 0, 3], [470, 216, 120, 'mesa', true, 0.4, 0], [374, 272, 178, 'crag', true, 0, 2], [84, 150, 140, 'horn', false, 0.25, 1]]);
      place(left, 1, [[700, 190, 190, 'mound', false, 0.4, 2], [545, 170, 170, 'mesa', true, 0, 1], [398, 212, 178, 'horn', false, 0.05, 2], [196, 146, 180, 'mesa', true, 0.1, 1], [310, 84, 190, 'mound', false, 0.6, 0]]);
      place(right, 1, [[620, 190, 190, 'horn', false, 0.4, 2], [452, 150, 170, 'mound', false, 0.1, 1], [264, 104, 190, 'mound', true, 0.25, 1]]);
    }

    function outline(fold) {
      const points = [];
      for (let i = STEPS; i > 0; i--) points.push(fold.at(-1, depth(i)));
      for (let i = 0; i <= STEPS; i++) points.push(fold.at(1, depth(i)));
      return points;
    }
    function trace(ctx, points) {
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    }
    function paintFold(ctx, fold) {
      const random = noise(fold.seed);
      const { top, h, w, tone, rank } = fold;
      const veil = color => mix(color, c.foot, fold.layer ? 0 : 0.1);
      const crest = mix(c['azurite-deep'], c.malachite, tone);
      const body = mix(c.azurite, c['malachite-light'], tone);
      const pen = Math.min(1.2, 0.5 + s * 0.5);
      ctx.beginPath();
      trace(ctx, outline(fold));
      // The wash spreads from the summit, so the flanks dissolve before the middle does.
      ctx.save();
      ctx.translate(fold.at(0, 0.3)[0], top);
      ctx.scale(Math.max(w * 1.75, h * 0.8), h);
      const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      [[0, veil(crest)], [0.16, veil(mix(crest, body, 0.7))], [0.34, veil(mix(body, c.malachite, 0.55))], [0.5, veil(c['malachite-light'])],
        [0.66, veil(mix(c['malachite-light'], c.foot, 0.62))], [0.78, fade(c.foot, 0.9)], [0.98, fade(c.foot, 0)]].forEach(stop => wash.addColorStop(...stop));
      ctx.fillStyle = wash;
      ctx.fill();
      ctx.restore();

      // Ochre underpainting shows through low down, in a few uneven patches.
      const patch = Math.min(w * 0.42, h * 0.5);
      for (let i = 0; i < 5; i++) {
        const [x, y] = fold.at(lerp(-0.5, 0.5, random()), lerp(0.46, 0.68, random()));
        const [rx, ry] = [patch * lerp(0.5, 1, random()), patch * lerp(0.2, 0.42, random())];
        ctx.globalAlpha = lerp(0.2, 0.5, random());
        ctx.drawImage(art.ochre.canvas, x - rx, y - ry, rx * 2, ry * 2);
      }
      ctx.globalAlpha = 1;

      // Facets: the rock turns away from each ridge in layered washes, and catches light before it.
      for (const { side, line } of fold.spines) {
        const [from, to] = [line[0][1], line[20][1]].map(v => top + h * v);
        const shade = blend(ctx, 0, from, 0, to, [[0, fade(crest, 0.3)], [0.5, fade(mix(crest, c.malachite, 0.5), 0.2)], [1, fade(c.malachite, 0)]]);
        const light = blend(ctx, 0, from, 0, to, [[0, fade(c['malachite-light'], 0.3)], [0.5, fade(c['malachite-light'], 0.24)], [1, fade(c.foot, 0)]]);
        const slab = (reach, fill) => {
          ctx.beginPath();
          trace(ctx, [...line.map(([u, v]) => fold.at(u, v)), ...line.map(([u, v], i) => fold.at(clamp(u + reach * Math.min(1, i / 9), -0.98, 0.98), v + Math.abs(reach) * 0.1 * i / 20)).reverse()]);
          ctx.fillStyle = fill;
          ctx.fill();
        };
        for (let i = 1; i <= 5; i++) slab(side * 0.11 * i, shade);
        for (let i = 1; i <= 4; i++) slab(-side * 0.055 * i, light);
      }

      // Texture strokes (披麻皴) fan out from the summit and fall away from the ridges.
      const strokes = Math.round(clamp(Math.min(w, h * 0.7) / (1.7 * s), 12, 72));
      ctx.beginPath();
      for (let i = 0; i < strokes; i++) {
        const spine = fold.spines[i % (fold.spines.length + 1)];
        const length = lerp(0.07, 0.19, random());
        let [u, v, turn] = [(random() * 2 - 1) * 0.92, 0.04 + random() ** 1.4 * 0.44, (random() - 0.5) * 0.14];
        if (spine) {
          [u, v] = spine.line[Math.floor(random() * 19)];
          u += spine.side * lerp(0.03, 0.14, random());
          turn = spine.side * lerp(0.12, 0.42, random());
        }
        brush(ctx, [0, 1, 2, 3, 4].map(k => fold.at(clamp(u + turn * (k / 4) ** 0.8, -0.96, 0.96), v + length * (k / 4) ** 1.2)), lerp(0.5, 1.5, random() ** 1.6) * pen);
      }
      ctx.fillStyle = blend(ctx, 0, top, 0, top + h * 0.72, [[0, fade(c.cun, 0.62)], [0.5, fade(c.cun, 0.36)], [1, fade(c.cun, 0)]]);
      ctx.fill();

      // Contour: one brush line over the summit, fullest there, and a lighter one down each ridge.
      ctx.beginPath();
      const [west, east] = [0, 1].map(() => lerp(0.56, 0.8, random()));
      brush(ctx, Array.from({ length: 97 }, (_, k) => fold.at(Math.sign(k - 48), (Math.abs(k - 48) / 48) ** 1.7 * (k < 48 ? west : east))), (rank ? 1.8 : 2.4) * lerp(0.85, 1.15, random()) * pen);
      for (const { line } of fold.spines) brush(ctx, line.map(([u, v]) => fold.at(u, v)), (rank ? 1.1 : 1.5) * pen);
      ctx.fillStyle = blend(ctx, 0, top, 0, top + h * 0.8, [[0, fade(c.ink, 0.92)], [0.5, fade(c.ink, 0.62)], [1, fade(c.ink, 0)]]);
      ctx.fill();
      paintMoss(ctx, fold, random);
    }
    // 点苔: clusters of dark dots that read as distant trees on a crest.
    function paintMoss(ctx, fold, random) {
      ctx.fillStyle = fade(c.moss, 0.88);
      ctx.beginPath();
      const clusters = Math.floor(random() * 2.6);
      for (let i = 0; i < clusters; i++) {
        const side = random() < 0.5 ? -1 : 1;
        const v = random() ** 1.4 * 0.42;
        const count = 5 + Math.floor(random() * 9);
        for (let k = 0; k < count; k++) {
          const [x, y] = fold.at(side * lerp(0.84, 1.01, random()), v + random() ** 2 * 11 * s / fold.h);
          const r = lerp(0.8, 2.1, random()) * Math.min(1.4, 0.4 + s * 0.6);
          ctx.moveTo(x + r, y - r);
          ctx.ellipse(x, y - r, r, r * 1.15, 0, 0, TAU);
        }
      }
      ctx.fill();
    }
    // Gold follows each contour a hair inside the ink, only where no later fold hides it.
    function traceGold() {
      art.gold = [];
      folds.forEach((fold, index) => {
        const later = folds.slice(index + 1).filter(other => Math.abs(other.x - fold.x) < (other.w + fold.w) * 1.5);
        const flank = side => Array.from({ length: 49 }, (_, k) => fold.at(side * 0.965, (k / 48) ** 1.7 * (fold.rank ? 0.46 : 0.56)));
        const ridges = fold.rank ? [] : fold.spines.map(({ side, line }) => line.slice(1, 17).map(([u, v]) => fold.at(u - side * 0.03, v)));
        for (const points of [flank(-1), flank(1), ...ridges]) {
          let line = [];
          for (const [x, y] of points) {
            if (!later.some(other => covers(other, x, y + 1.6))) line.push([x, y + 1.6]);
            else if (line.length) break; // It does not surface again: loose ends look like scratches.
          }
          if (line.length < 7) line = [];
          art.gold.push({ line, layer: fold.layer, thin: fold.rank || points.length < 20 ? 1 : 0 });
        }
      });
    }
    function drawGold(ctx, layer, part) {
      for (const thin of [0, 1]) {
        ctx.beginPath();
        for (const gold of art.gold) {
          if (gold.layer !== layer || gold.thin !== thin) continue;
          const end = gold.line.length * part;
          for (let i = 0; i < end; i++) ctx[i ? 'lineTo' : 'moveTo'](...gold.line[i]);
        }
        ctx.strokeStyle = thin ? fade(c.gold, 0.85) : c['gold-light'];
        ctx.lineWidth = (thin ? 0.8 : 1.15) * Math.min(1.3, 0.5 + s * 0.5);
        ctx.stroke();
      }
    }

    // Peaks beyond the peaks: wash only, no line.
    function paintFar(ctx) {
      const random = noise(77);
      for (const [height, alpha, step] of [[128, 0.42, 150], [74, 0.6, 118]]) {
        ctx.beginPath();
        ctx.moveTo(-20, shore + 8);
        const points = [];
        for (let x = -60 * s; x < W + step * s * 2; x += step * s * lerp(0.4, 1.7, random())) {
          const high = lerp(0.2, 1, random() ** 1.6); // A few real peaks among low shoulders.
          points.push([x, shore - height * tall * high]);
          points.push([x + step * s * lerp(0.2, 0.4, random()), shore - height * tall * high * lerp(0.3, 0.75, random())]);
        }
        ctx.lineTo(...points[0]);
        for (let i = 1; i < points.length - 1; i++) {
          ctx.quadraticCurveTo(...points[i], (points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2);
        }
        ctx.lineTo(W + 20, shore + 8);
        ctx.closePath();
        ctx.fillStyle = blend(ctx, 0, shore - height * tall, 0, shore, [[0, fade(c.far, alpha)], [0.55, fade(c.far, alpha * 0.45)], [1, fade(c.far, 0)]]);
        ctx.fill();
      }
    }
    function paintPeaks(layer) {
      return ctx => {
        if (!layer) paintFar(ctx);
        folds.filter(fold => fold.layer === layer).forEach(fold => paintFold(ctx, fold));
        // Mineral pigment settles unevenly, but only where the wash is thick.
        ctx.globalAlpha = night ? 0.3 : 0.6;
        texture(ctx, tiles.pigment, 1.6, [0, 0, W, shore - 60 * tall]);
        ctx.globalAlpha = 1;
        // The feet dissolve before they reach the water.
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = blend(ctx, 0, shore - 34 * tall, 0, shore, [[0, fade(c.ink, 0)], [1, c.ink]]);
        ctx.fillRect(0, shore - 34 * tall, W, H);
        ctx.globalCompositeOperation = 'source-over';
        if (layer) paintShore(ctx);
        texture(ctx, tiles.weave, weaveScale(), [0, 0, W, H]);
      };
    }

    /* ---------- Shore, pavilion and boat ---------- */

    // A low spit of land (坡岸): one blunt rocky end, then a long back that runs out into a low
    // tail. dir is the way the tail points. Returns the place on the back at u (-1 to 1).
    function paintBank(ctx, random, x, y, w, h, dir) {
      const waves = [0, 1, 2].map(() => random() * TAU);
      const back = v => y - h * Math.min(1, v * 13) ** 0.6 * (1 - v) ** 0.85 * (0.86 + 0.12 * Math.sin(v * 9 + waves[0]) + 0.05 * Math.sin(v * 24 + waves[1]));
      const belly = v => y + h * 0.16 * Math.min(1, v * 9) * (1 - v) + Math.sin(v * 15 + waves[2]) * 0.6 * s * (1 - v);
      const px = v => x + dir * (v * 2 - 1) * w;
      const steps = Array.from({ length: 49 }, (_, i) => (i / 48) ** 1.35);
      const ridge = steps.map(v => [px(v), back(v)]);
      const foot = steps.map(v => [px(v), belly(v)]);
      // Everything thins out along the tail.
      const tailing = color => blend(ctx, px(0), 0, px(1), 0, [[0, color], [0.5, color], [0.9, fade(color.slice(0, 7), 0)]]);
      ctx.beginPath();
      trace(ctx, [...ridge, ...foot.slice().reverse()]);
      ctx.fillStyle = blend(ctx, 0, y - h, 0, y + h * 0.16, [[0, c.malachite], [0.4, mix(c.malachite, c['malachite-light'], 0.8)], [0.74, mix(c['malachite-light'], c.ochre, 0.75)], [1, mix(c.ochre, c.ink, 0.16)]]);
      ctx.fill();
      ctx.beginPath();
      for (let i = 0; i < w / (6 * s); i++) {
        const v = random() ** 1.4 * 0.75 + 0.03;
        const [down, length] = [lerp(0.3, 0.85, random()), lerp(0.02, 0.07, random())];
        brush(ctx, [0, 1, 2, 3].map(k => [px(v + length * k / 3), lerp(back(v + length * k / 3), belly(v), down)]), 1.1 * s);
      }
      ctx.fillStyle = fade(c.cun, 0.42);
      ctx.fill();
      ctx.beginPath();
      brush(ctx, foot.slice(0, 38), 1.7 * s);
      brush(ctx, ridge.slice(0, 42), 1.9 * s);
      ctx.fillStyle = tailing(fade(c.ink, 0.88));
      ctx.fill();
      ctx.beginPath();
      trace(ctx, ridge.slice(5, 40).map(([gx, gy]) => [gx, gy + 1.6 * s]));
      ctx.strokeStyle = tailing(fade(c['gold-light'], 0.8));
      ctx.lineWidth = 0.8 * s;
      ctx.stroke();
      // Stones where the water has worn the blunt end, and one that has rolled away.
      [[0.03, 0.5, 0.75], [-0.012, 0.34, 0.5], [0.075, 0.3, 0.45], [-0.05, 0.2, 0.28]].forEach(([v, high, wide]) => {
        const [sx, sy, sw, sh] = [px(v), y + h * 0.17, h * wide * lerp(0.8, 1.1, random()), h * high];
        const stone = [[-1, 0], [-0.8, -0.55], [-0.35, -1], [0.3, -0.86], [0.75, -0.42], [1, 0]].map(([a, b]) => [sx - dir * a * sw, sy + b * sh]);
        ctx.beginPath();
        trace(ctx, stone);
        ctx.fillStyle = blend(ctx, 0, sy - sh, 0, sy, [[0, c.azurite], [0.55, c['malachite-light']], [1, c.ochre]]);
        ctx.fill();
        ctx.strokeStyle = fade(c.ink, 0.85);
        ctx.lineWidth = 0.9 * s;
        ctx.stroke();
      });
      return u => [x + u * w, back((u * dir + 1) / 2) + 1.5 * s];
    }
    // Two old pines, in units of their height with the root at [0, 0]: a bent trunk, its boughs,
    // and the needle fans [x, y, radius] each bough carries.
    const PINES = [
      {
        trunk: [[0, 0], [0.05, 0.2], [-0.07, 0.4], [0.02, 0.58], [-0.1, 0.78], [-0.05, 0.92]],
        boughs: [[[-0.07, 0.4], [-0.24, 0.47], [-0.44, 0.45]], [[0.02, 0.56], [0.2, 0.58], [0.4, 0.66]], [[-0.1, 0.76], [-0.28, 0.77]]],
        fans: [[-0.5, 0.45, 0.13], [-0.34, 0.49, 0.15], [-0.2, 0.47, 0.1], [0.22, 0.61, 0.12], [0.37, 0.66, 0.16], [0.52, 0.64, 0.1], [-0.34, 0.77, 0.12], [-0.2, 0.83, 0.15], [-0.04, 0.92, 0.17], [0.12, 0.87, 0.11]],
      },
      {
        trunk: [[0, 0], [-0.03, 0.26], [0.12, 0.44], [0.08, 0.64], [0.26, 0.82]],
        boughs: [[[-0.01, 0.3], [-0.2, 0.46], [-0.3, 0.6]], [[0.1, 0.5], [0.3, 0.5], [0.44, 0.45]]],
        fans: [[-0.44, 0.59, 0.1], [-0.3, 0.63, 0.15], [-0.14, 0.59, 0.11], [0.34, 0.51, 0.12], [0.5, 0.47, 0.14], [0.1, 0.8, 0.11], [0.25, 0.87, 0.17], [0.42, 0.82, 0.12]],
      },
    ];
    function paintPine(ctx, x, y, size, kind, dir) {
      const { trunk, boughs, fans } = PINES[kind];
      const put = ([px, py]) => [x + dir * px * size, y - py * size];
      const wood = [[trunk, 0.075], ...boughs.map(bough => [bough, 0.036])];
      for (const [color, extra] of [[c.ink, 1], [c.bark, 0]]) {
        ctx.strokeStyle = color;
        for (const [line, width] of wood) {
          for (let i = 1; i < line.length; i++) { // Thinner toward the tip.
            ctx.beginPath();
            trace(ctx, [line[i - 1], line[i]].map(put));
            ctx.lineWidth = Math.max(0.7, size * width * (1 - 0.7 * (i - 1) / line.length)) + extra;
            ctx.stroke();
          }
        }
      }
      for (const [fx, fy, r] of fans) {
        const [cx, cy] = put([fx, fy]);
        const rim = Array.from({ length: 11 }, (_, i) => {
          const a = Math.PI * (1.02 + 0.96 * i / 10);
          const reach = r * size * (1 + 0.13 * Math.sin(i * 2.6 + fx * 40));
          return [cx + Math.cos(a) * reach * 1.15, cy + Math.sin(a) * reach * 0.72];
        });
        ctx.beginPath();
        trace(ctx, [[cx, cy + r * size * 0.16], ...rim]);
        ctx.closePath();
        ctx.fillStyle = blend(ctx, 0, cy - r * size * 0.72, 0, cy + r * size * 0.16, [[0, mix(c.malachite, c.leaf, 0.45)], [1, c.moss]]);
        ctx.fill();
        ctx.beginPath();
        for (const [rx, ry] of rim) {
          ctx.moveTo(lerp(cx, rx, 0.25), lerp(cy, ry, 0.25));
          ctx.lineTo(lerp(cx, rx, 1.12), lerp(cy, ry, 1.12));
        }
        ctx.strokeStyle = night ? fade(c.gold, 0.7) : fade(c.ink, 0.62);
        ctx.lineWidth = Math.max(0.4, size * 0.011);
        ctx.stroke();
      }
    }
    // An open pavilion with upturned eaves. The origin is the middle of its terrace.
    function paintPavilion(ctx, x, y, k) {
      const pen = (d, fill, line = c.ink, width = 0.8) => {
        const path = new Path2D(d);
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill(path);
        }
        if (line) {
          ctx.strokeStyle = line;
          ctx.lineWidth = width;
          ctx.stroke(path);
        }
      };
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      pen('M-20 0H20V5H-20Z', mix(c.foot, c.ochre, 0.4));
      pen('M-14 -19H14V0H-14Z', fade(c.mist, 0.5), null);
      pen('M-14.5 0V-20M14.5 0V-20M-6 0V-20M6 0V-20', null, c.red, 1.7);
      pen('M-14.5 -5.5H-6M6 -5.5H14.5M-14.5 -3H-6M6 -3H14.5', null, c.red, 0.8);
      pen('M-15 -20H15V-17.6H-15Z', c.wood, null);
      pen('M0 -38C-3 -30 -11 -24 -25 -21.5C-24 -20 -22 -19 -20 -19C-9 -20.6 9 -20.6 20 -19C22 -19 24 -20 25 -21.5C11 -24 3 -30 0 -38Z', blend(ctx, 0, -38, 0, -19, [[0, c['azurite-deep']], [1, c.azurite]]));
      pen('M0 -36C-1 -29 -3 -23 -5 -20.4M0 -36C1 -29 3 -23 5 -20.4M-2 -33C-5 -27 -10 -23.5 -15 -20.2M2 -33C5 -27 10 -23.5 15 -20.2', null, fade(c['gold-light'], 0.75), 0.6);
      pen('M-25 -21.5C-14 -23.4 -9 -22 0 -22C9 -22 14 -23.4 25 -21.5', null, c['gold-light'], 0.9);
      pen('M0 -38V-42', null, c.gold, 1.8);
      ctx.restore();
    }
    const yardLine = () => Math.max(shore + 12 * tall, box.bottom + 70 * s);
    function paintShore(ctx) {
      const random = noise(5);
      const u = s;
      const yard = yardLine(); // The pavilion stays clear of the panel.
      const pine = (bank, at, size, kind, dir) => paintPine(ctx, ...bank(at), size * u, kind, dir);
      paintBank(ctx, random, east + 440 * u, shore + 2 * tall, 210 * u, 15 * u, -1);
      const cove = paintBank(ctx, random, east + 318 * u, shore + 17 * tall, 150 * u, 16 * u, 1);
      pine(cove, -0.72, 40, 0, 1);
      pine(cove, -0.52, 28, 1, 1);
      paintBank(ctx, random, box.left - 640 * u, shore + 8 * tall, 260 * u, 18 * u, 1);
      paintBank(ctx, random, box.left - 110 * u, shore + 3 * tall, 200 * u, 14 * u, -1);
      const spit = paintBank(ctx, random, box.left + 10 * u, yard, 165 * u, 24 * u, -1);
      pine(spit, 0.2, 48, 0, 1);
      pine(spit, 0.03, 34, 1, -1);
      // The pavilion stands on a rock at the blunt end.
      const [px, py] = spit(0.62);
      const rock = [[-15, 17, 24, 'rock', false, 0.1], [22, 15, 24, 'mound', false, 0], [-30, 11, 18, 'rock', true, 0.5], [34, 9, 18, 'rock', false, 0.6], [4, 14, 34, 'mesa', false, 0.35]].map(([dx, height, w, shape, flip, tone]) => (
        makeFold(random, px + dx * u, py - (height - 6) * u, w * u, (height + 7) * u, { shape, flip, tone, rank: 1 })));
      rock.forEach(fold => paintFold(ctx, fold));
      paintPavilion(ctx, px + 2 * u, py - 11 * u, u * 0.92);
      const west = paintBank(ctx, random, box.left - 330 * u, shore + 34 * tall, 230 * u, 27 * u, -1);
      pine(west, 0.62, 52, 1, 1);
      pine(west, 0.46, 38, 0, -1);
    }
    function paintBoat(ctx) {
      const pen = (d, fill, width = 0.9) => {
        const path = new Path2D(d);
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill(path);
        }
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = width;
        if (width) ctx.stroke(path);
      };
      pen('M-38 -7C-26 -2 20 -2 40 -9C37 -2 31 2.5 24 3.2C8 4.6 -16 4.6 -26 3C-32 1.6 -36 -2 -38 -7Z', blend(ctx, 0, -8, 0, 4, [[0, c.wood], [1, mix(c.wood, c.ink, 0.5)]]));
      pen('M-16 -3.6C-16 -16 -11 -19 -2 -19C7 -19 12 -16 12 -3.8C3 -3 -8 -3 -16 -3.6Z', blend(ctx, 0, -19, 0, -3, [[0, mix(c.wood, c['gold-light'], 0.45)], [1, mix(c.wood, c['gold-light'], 0.15)]]));
      pen('M-12.4 -3.4C-12.4 -13 -10 -17 -7.6 -18.4M-5 -3.2V-18.8M2.4 -3.2V-18.6M8.8 -3.4C8.8 -12 7.6 -16 5.6 -18', null, 0.5);
      pen('M-14.6 -8C-6 -7.2 3 -7.2 11.6 -8M-13.6 -13C-6 -12.2 3 -12.2 10.6 -13', null, 0.4);
      pen('M-30 -6L-47 6', null, 1);
      ctx.strokeStyle = fade(c['gold-light'], 0.9);
      ctx.lineWidth = 0.8;
      ctx.stroke(new Path2D('M-36 -5.4C-24 -0.6 20 -0.6 38 -7.2'));
    }

    /* ---------- Osmanthus, geese and seal ---------- */

    function paintLeaf(ctx, x, y, angle, size, back) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const w = size * 0.19;
      const half = side => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(size * 0.25, side * w * 1.35, size * 0.66, side * w * 1.2, size, 0);
        ctx.quadraticCurveTo(size * 0.5, size * 0.04, 0, 0);
      };
      const [deep, pale] = back ? [mix(c.leaf, c.silk, 0.35), mix(c['leaf-light'], c.silk, 0.4)] : [c.leaf, c['leaf-light']];
      for (const side of [-1, 1]) {
        half(side);
        ctx.fillStyle = blend(ctx, 0, 0, size, 0, side < 0 ? [[0, mix(deep, c['azurite-deep'], 0.45)], [1, deep]] : [[0, deep], [1, pale]]);
        ctx.fill();
        ctx.strokeStyle = fade(c.ink, back ? 0.45 : 0.85);
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-size * 0.08, 0);
      ctx.quadraticCurveTo(size * 0.5, size * 0.04, size * 0.95, 0);
      for (const v of [0.28, 0.45, 0.62]) {
        ctx.moveTo(size * v, size * 0.03);
        ctx.lineTo(size * (v + 0.13), -w * 0.62);
        ctx.moveTo(size * v, size * 0.03);
        ctx.lineTo(size * (v + 0.13), w * 0.66);
      }
      ctx.strokeStyle = fade(c['gold-light'], back ? 0.35 : 0.8);
      ctx.lineWidth = 0.55;
      ctx.stroke();
      ctx.restore();
    }
    function paintFloret(ctx, x, y, r, angle) {
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = angle + k * TAU / 4;
        const [px, py] = [x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56];
        ctx.moveTo(px + r * 0.46, py);
        ctx.arc(px, py, r * 0.46, 0, TAU);
      }
      ctx.strokeStyle = fade(c.bark, 0.75);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = c.floret;
      ctx.fill();
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = angle + k * TAU / 4;
        const [px, py] = [x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62];
        ctx.moveTo(px + r * 0.24, py);
        ctx.arc(px, py, r * 0.24, 0, TAU);
      }
      ctx.fillStyle = c['floret-light'];
      ctx.fill();
    }
    // Drawn from the top right corner, in design pixels.
    const STEMS = [
      { width: 7, points: [[40, 6], [-30, 48], [-88, 64], [-146, 104], [-204, 122], [-262, 168]] },
      { width: 3.4, points: [[-88, 64], [-128, 60], [-176, 74], [-222, 70]] },
      { width: 3.6, points: [[-146, 104], [-158, 144], [-150, 182], [-168, 222]] },
      { width: 4, points: [[-30, 48], [-52, 96], [-48, 146], [-74, 194]] },
    ];
    function along(points, t) {
      const i = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
      const f = t * (points.length - 1) - i;
      const [a, b, d, e] = [-1, 0, 1, 2].map(k => points[clamp(i + k, 0, points.length - 1)]);
      return [0, 1].map(k => 0.5 * (2 * b[k] + (d[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * f * f + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * f ** 3));
    }
    function paintBranch(ctx) {
      const random = noise(815);
      const nodes = [];
      STEMS.forEach(({ points }, stem) => {
        const count = stem ? 4 : 6;
        for (let i = 1; i <= count; i++) {
          const t = i / count * (stem ? 1 : 0.98);
          const [x, y] = along(points, t);
          const [px, py] = along(points, t - 0.04);
          nodes.push({ x, y, angle: Math.atan2(y - py, x - px), tip: i === count, stem });
        }
      });
      const leaves = nodes.flatMap(({ x, y, angle, tip }) => {
        const fan = tip ? [-0.75, 0.05, 0.8] : random() < 0.65 ? [-1, 0.95] : [random() < 0.5 ? -0.9 : 0.9];
        return fan.map(turn => ({ x, y, angle: lerp(angle + turn + (random() - 0.5) * 0.4, Math.PI / 2, 0.12), size: lerp(34, 52, random()), back: random() < 0.3 }));
      });
      leaves.filter(leaf => leaf.back).forEach(leaf => paintLeaf(ctx, leaf.x, leaf.y, leaf.angle, leaf.size, true));
      STEMS.forEach(({ points, width }) => {
        const sides = [[], []];
        for (let i = 0; i <= 40; i++) {
          const [x, y] = along(points, i / 40);
          const [bx, by] = along(points, Math.min(1, i / 40 + 0.01));
          const [ax, ay] = along(points, Math.max(0, i / 40 - 0.01));
          const length = Math.hypot(bx - ax, by - ay);
          const half = width / 2 * (1 - i / 40 * 0.72) * (1 + 0.16 * Math.sin(i * 1.9) * Math.sin(i * 0.7));
          sides[0].push([x - (by - ay) / length * half, y + (bx - ax) / length * half]);
          sides[1].unshift([x + (by - ay) / length * half, y - (bx - ax) / length * half]);
        }
        ctx.beginPath();
        trace(ctx, [...sides[0], ...sides[1]]);
        ctx.closePath();
        ctx.fillStyle = c.bark;
        ctx.fill();
        ctx.strokeStyle = fade(c.ink, 0.9);
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.beginPath();
        trace(ctx, sides[1].map(([x, y]) => [x, y + 1]));
        ctx.strokeStyle = fade(c.gold, 0.7);
        ctx.lineWidth = 0.7;
        ctx.stroke();
      });
      leaves.filter(leaf => !leaf.back).forEach(leaf => paintLeaf(ctx, leaf.x, leaf.y, leaf.angle, leaf.size, false));
      nodes.forEach(({ x, y }) => {
        const count = 5 + Math.floor(random() * 9);
        for (let i = 0; i < count; i++) {
          const [a, d] = [random() * TAU, Math.sqrt(random()) * 13];
          paintFloret(ctx, x + Math.cos(a) * d, y + 3 + Math.sin(a) * d * 0.8, lerp(3.4, 4.8, random()), random() * TAU);
        }
      });
    }
    // 中秋 in white strokes on cinnabar, cut like a stone seal.
    function paintSeal(ctx) {
      const random = noise(9);
      ctx.beginPath();
      const rim = [];
      [[0, 0, 28, 0], [28, 0, 28, 50], [28, 50, 0, 50], [0, 50, 0, 0]].forEach(([x0, y0, x1, y1]) => {
        for (let i = 0; i < 9; i++) rim.push([lerp(x0, x1, i / 9) + (random() - 0.5) * 1.1, lerp(y0, y1, i / 9) + (random() - 0.5) * 1.1]);
      });
      trace(ctx, rim);
      ctx.closePath();
      ctx.fillStyle = c.red;
      ctx.fill();
      ctx.strokeStyle = night ? c['gold-light'] : c.mist;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.lineWidth = 1.7;
      ctx.stroke(new Path2D('M6 8H22V16.5H6ZM14 4V23'));
      ctx.lineWidth = 1.5;
      ctx.stroke(new Path2D('M13 27.5L5 29.5M4 33.5H13.6M8.8 29V46.5M8.6 34.5L4 41M9 34.5L13.4 40M19.6 28V36.5L15.4 46.5M19.6 36.5L24.4 46.5M15.8 31.5V36M23.6 31.5V36'));
    }

    const paintMist = color => ctx => {
      const random = noise(19);
      for (let i = 0; i < 26; i++) {
        const t = i / 25;
        const [x, y] = [lerp(70, 530, t), 60 + (random() - 0.5) * 34];
        const [rx, ry] = [lerp(50, 120, random()) * Math.sin(Math.PI * lerp(0.15, 0.85, t)), lerp(12, 26, random())];
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(rx, ry);
        const puff = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        [[0, 0.5], [0.5, 0.26], [1, 0]].forEach(([at, alpha]) => puff.addColorStop(at, fade(color, alpha)));
        ctx.fillStyle = puff;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    };

    /* ---------- Moving parts ---------- */

    function drawMist(ctx, t, x, y, wide, seed, alpha, mist = art.mist) {
      const w = 600 * wide * s;
      ctx.globalAlpha = alpha * (0.85 + 0.15 * Math.sin(t * 0.13 + seed));
      ctx.drawImage(mist.canvas, x - w / 2 + Math.sin(t * 0.045 + seed) * 70 * s, y - 60 * s * Math.sqrt(wide) + Math.sin(t * 0.07 + seed * 2) * 4 * s, w, 120 * s * Math.sqrt(wide));
      ctx.globalAlpha = 1;
    }
    // Net ripples (网水纹): rows of shallow arcs, each row half an arc out of step with the last.
    function drawWater(ctx, t, part) {
      ctx.lineWidth = 0.85 * Math.min(1.3, 0.5 + s * 0.5);
      for (const { y, center, reach, scale, ink, half } of art.ripples) {
        const arc = 40 * scale;
        const shift = (t * 0.07 + half) % 1 * arc;
        const width = reach * part;
        ctx.beginPath();
        for (let x = center - width + shift - arc; x < center + width; x += arc) {
          const crest = (4.6 + 1.6 * Math.sin(x * 0.011 + t * 0.6 + y)) * scale;
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + arc / 2, y - crest * 1.7, x + arc, y);
        }
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
    }
    function drawPath(ctx, t, part) {
      ctx.fillStyle = c.path;
      const top = shore + 24 * tall;
      art.glints.forEach(glint => {
        const y = top + (H - top) * glint.t;
        const shine = 0.5 + 0.5 * Math.sin(t * glint.rate + glint.phase);
        const half = moon.r * glint.long * (0.7 + 0.3 * shine) * part;
        const x = moon.x + glint.x * moon.r * 0.62 + Math.sin(t * 0.4 + glint.phase) * 3;
        ctx.globalAlpha = (0.18 + 0.6 * shine) * part * (1 - glint.t * 0.35);
        ctx.beginPath();
        ctx.ellipse(x, y, half, lerp(0.7, 1.9, glint.t) * Math.min(1.3, 0.4 + s * 0.6), 0, 0, TAU);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    function drawBoat(ctx, t, part) {
      const x = moon.x - 46 * s + Math.sin(t * 0.03) * 34 * s - (1 - part) * 40 * s;
      const y = shore + 76 * tall + Math.sin(t * 0.8) * 0.8;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = 0.24;
      ctx.scale(1, -0.6);
      stamp(ctx, art.boat, art.boat.x, art.boat.y - 8 * art.k);
      ctx.restore();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 0.6) * 0.012);
      stamp(ctx, art.boat);
      ctx.restore();
    }
    const SKEIN = [[0, 0], [-25, 9], [-49, 15], [-76, 25], [-24, -13], [-51, -22], [-104, 31]];
    // A loose skein of wild geese crossing high above the panel.
    function drawGeese(ctx, t, part) {
      const way = still.matches ? 0.42 : (t * 0.009 + 0.36) % 1;
      const lead = [lerp(W * 0.16, W * 0.68, way), Math.min(box.top * 0.44, 150 * tall) - way * 26 * s];
      ctx.globalAlpha = part * smooth(0, 0.12, way) * smooth(1, 0.88, way) * 0.9;
      ctx.fillStyle = night ? c['gold-light'] : c.ink;
      const k = Math.max(0.6, s) * 1.1;
      // One path for the whole skein: its parts turn the same way, so overlaps stay even.
      ctx.beginPath();
      SKEIN.forEach(([dx, dy], i) => {
        const x = lead[0] + dx * k + Math.sin(t * 0.3 + i) * 2;
        const y = lead[1] + dy * k + Math.sin(t * 0.4 + i * 1.7) * 2;
        const beat = t * 3.1 - i * 0.7;
        const [arm, hand] = [0.8 + 0.2 * Math.sin(beat), 0.72 + 0.28 * Math.sin(beat - 0.7)]; // The hand follows the arm.
        // The wing never goes level: a short arm up to the wrist, then a long hand swept back.
        for (const [shift, reach] of [[4.6, 0.72], [-0.4, 1]]) {
          const at = (px, py) => [x + (px + shift) * k, y + py * k];
          const wrist = -5.4 * arm * reach;
          const tip = wrist - 7.6 * hand * reach;
          ctx.moveTo(...at(-3.6, 0));
          ctx.quadraticCurveTo(...at(-2.6, wrist * 0.55), ...at(-3.4 * reach, wrist * 0.95));
          ctx.quadraticCurveTo(...at(-5.4 * reach, lerp(wrist, tip, 0.45)), ...at(-8.4 * reach, tip));
          ctx.quadraticCurveTo(...at(-1.6 * reach, lerp(wrist, tip, 0.62)), ...at(0.9 * reach, wrist));
          ctx.quadraticCurveTo(...at(1.5, wrist * 0.5), ...at(2.8, -0.4));
          ctx.closePath();
        }
        // Long neck, full breast, short tail.
        const at = (px, py) => [x + px * k, y + py * k];
        ctx.moveTo(...at(-8, 0.2));
        ctx.quadraticCurveTo(...at(-3, -1.4), ...at(2, -1.2));
        ctx.quadraticCurveTo(...at(6, -0.9), ...at(10.4, -2.2));
        ctx.quadraticCurveTo(...at(11.6, -2.2), ...at(12.6, -1.3));
        ctx.quadraticCurveTo(...at(7.4, -0.2), ...at(4.6, 1));
        ctx.quadraticCurveTo(...at(0, 2.5), ...at(-8, 0.2));
      });
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    function drawFlorets(ctx, t, part) {
      const k = art.k;
      for (const floret of florets) {
        const life = (floret.seed + t * floret.speed) % 1;
        const x = W - (20 + floret.x * 250) * k - life * 90 * k + Math.sin(t * 0.7 + floret.phase) * 12 * k;
        const y = lerp(90 * k, shore + 60 * tall, life);
        ctx.globalAlpha = part * smooth(0, 0.08, life) * smooth(1, 0.86, life);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * floret.spin + floret.phase);
        const size = floret.size * Math.max(0.8, k);
        ctx.scale(size, size * (0.76 + 0.24 * Math.cos(t * 1.1 + floret.phase)));
        stamp(ctx, art.floret);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    /* ---------- Putting it together ---------- */

    function readColors() {
      const names = ['silk-top', 'silk', 'silk-low', 'stain', 'mist', 'veil', 'moon', 'moon-low', 'moon-mark', 'glow', 'wash', 'azurite-deep', 'azurite', 'malachite',
        'malachite-light', 'ochre', 'foot', 'far', 'ink', 'cun', 'moss', 'gold', 'gold-light', 'water', 'water-line', 'path', 'leaf', 'leaf-light', 'bark',
        'floret', 'floret-light', 'red', 'wood'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--ma-${name}`)]));
      night = SearcherSkins.cssVar('--ma-night') === '1';
      art = null;
      tiles = null;
    }
    function layout(width, height) {
      pending = null;
      W = width;
      H = height;
      art = null;
      box = SearcherSkins.searchBox();
      const side = Math.min(box.left, W - box.right);
      const roomy = side >= 230;
      s = roomy ? clamp(Math.min(side / 440, H / 820), 0.3, 1.9) : clamp(Math.min((H - box.bottom) / 300, W / 1100), 0.25, 1);
      tall = roomy ? clamp(H / 820, s, s * 1.35) : s;
      shore = H - 178 * tall;
      east = box.right + Math.max(0, side - 440 * s) * 0.4; // Wide windows move it off the panel.
      moon = roomy ? { x: east + 214 * s, y: shore - 372 * tall, r: 166 * s } : { x: W * 0.86, y: box.top * 0.55, r: Math.min(W * 0.12, box.top * 0.38) };
    }
    function paintAll(ctx0) {
      art = {};
      const k = clamp(s, 0.55, 1.6);
      const mark = Math.max(k, 0.8);
      if (!tiles) paintTiles();
      raise();
      traceGold();
      gilded = false;
      art.sky = sheet(W, H, paintSky);
      art.ochre = sheet(64, 64, ctx => {
        const spot = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        [[0, 0.9], [0.45, 0.55], [1, 0]].forEach(([at, alpha]) => spot.addColorStop(at, fade(c.ochre, alpha)));
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, 64, 64);
      }, 0, 0, 0.5);
      const { r } = moon;
      art.moon = sheet(r * 2 + 4, r * 2 + 4, paintMoon, -r - 2, -r - 2);
      art.wash = sheet(r * 5.2, r * 5.2, paintWash, -r * 2.6, -r * 2.6, 0.25);
      art.glow = sheet(r * 4.4, r * 4.4, paintGlow, -r * 2.2, -r * 2.2, 0.25);
      const high = Math.max(0, Math.min(...folds.map(fold => fold.top)) - 10);
      art.peaks = [0, 1].map(layer => {
        const top = layer ? Math.max(0, Math.min(...folds.filter(fold => fold.layer).map(fold => fold.top)) - 10) : high;
        const bottom = Math.min(H, layer ? Math.max(shore + 34 * tall, yardLine()) + 14 * s : shore);
        return sheet(W, bottom - top, paintPeaks(layer), 0, top);
      });
      art.mist = sheet(600, 120, paintMist(c.mist), 0, 0, 0.5);
      art.veil = sheet(600, 120, paintMist(c.veil), 0, 0, 0.5); // Moonlit, for the cloud over the disc.
      art.boat = sheet(100 * k, 34 * k, ctx => {
        ctx.scale(k, k);
        paintBoat(ctx);
      }, -50 * k, -24 * k);
      art.branch = sheet(330 * k, 290 * k, ctx => {
        ctx.scale(k, k);
        paintBranch(ctx);
        texture(ctx, tiles.weave, weaveScale() / k, [-330, 0, 330, 290]);
      }, -330 * k, 0);
      art.floret = sheet(12, 12, ctx => paintFloret(ctx, 0, 0, 4.6, 0.4), -6, -6);
      art.seal = sheet(34 * mark, 56 * mark, ctx => {
        ctx.scale(mark, mark);
        paintSeal(ctx);
      }, -3 * mark, -3 * mark);
      art.k = k;
      const random = noise(33);
      florets = Array.from({ length: 16 }, () => ({ x: random(), seed: random(), speed: lerp(0.02, 0.034, random()), size: lerp(0.6, 1, random()), phase: random() * TAU, spin: lerp(-0.8, 0.8, random()) }));
      // Ripples lie in a few drifts, finer toward the far shore, with bare silk between them.
      art.ripples = [[0.08, 0.62, 0.16], [0.14, 0.27, 0.13], [0.24, 0.93, 0.1], [0.36, 0.44, 0.19], [0.5, 0.12, 0.17], [0.62, 0.68, 0.15], [0.8, 0.36, 0.2]].flatMap(([depth, x, half]) => {
        const scale = lerp(0.4, 1.15, depth) * s;
        return Array.from({ length: 6 }, (_, i) => {
          const reach = half * W * (1 - Math.abs(i - 2.3) / 4.4);
          const center = x * W + lerp(-24, 24, random()) * scale;
          const strength = lerp(0.42, 0.62, depth);
          const ink = blend(ctx0, center - reach, 0, center + reach, 0, [[0, fade(c['water-line'], 0)], [0.3, fade(c['water-line'], strength)], [0.7, fade(c['water-line'], strength)], [1, fade(c['water-line'], 0)]]);
          return { y: shore + (H - shore) * depth + 12 + i * 5.4 * scale, center, reach, scale, ink, half: i % 2 / 2 };
        });
      });
      art.glints = Array.from({ length: 60 }, () => {
        const t = random() ** 0.8;
        return { t, x: (random() + random() - 1) * lerp(0.35, 1, t), long: lerp(0.12, 0.42, random()) * lerp(1, 0.75, t), phase: random() * TAU, rate: lerp(0.5, 1.2, random()) };
      });
    }

    // Until a new size has settled, the old picture is only stretched.
    function resize(width, height) {
      pending = { width, height, at: performance.now() };
    }
    function drawPeaks(ctx, layer, part) {
      stamp(ctx, art.peaks[layer]);
      if (!gilded) drawGold(ctx, layer, part);
    }
    const progress = SearcherSkins.opening();
    function draw(ctx, t, dt) {
      if (pending && (!art || still.matches || performance.now() - pending.at > 160)) layout(pending.width, pending.height);
      if (!W || !H) return; // A hidden window can be 0 px wide.
      if (!art) paintAll(ctx);
      const part = progress();
      if (part === 1 && !gilded) {
        art.peaks.forEach((peaks, layer) => drawGold(peaks.ctx, layer, 1));
        gilded = true;
      }
      ctx.save();
      if (pending) ctx.scale(pending.width / W, pending.height / H);
      stamp(ctx, art.sky);
      const y = moon.y + (1 - part) * moon.r * 0.9;
      stamp(ctx, art.wash, moon.x + art.wash.x, y + art.wash.y);
      ctx.globalAlpha = 0.82 + 0.18 * Math.sin(t * 0.55);
      stamp(ctx, art.glow, moon.x + art.glow.x, y + art.glow.y);
      ctx.globalAlpha = 1;
      stamp(ctx, art.moon, moon.x + art.moon.x, y + art.moon.y);
      drawMist(ctx, t, moon.x - moon.r * 0.5, moon.y + moon.r * 0.66, 0.9, 1.2, 0.5, art.veil);
      drawGeese(ctx, t, part);
      drawPeaks(ctx, 0, part);
      drawMist(ctx, t, box.left - 250 * s, shore - 196 * tall, 1.1, 0.4, 0.95);
      drawMist(ctx, t, east + 260 * s, shore - 108 * tall, 1, 3.1, 0.95);
      drawPath(ctx, t, part);
      drawPeaks(ctx, 1, part);
      drawMist(ctx, t, box.left - 60 * s, shore - 34 * tall, 0.9, 5, 0.9);
      drawMist(ctx, t, box.left - 420 * s, shore - 46 * tall, 0.9, 2.2, 0.9);
      drawMist(ctx, t, east + 130 * s, shore - 20 * tall, 1, 4.1, 0.9);
      drawWater(ctx, t, part);
      drawBoat(ctx, t, part);
      ctx.save();
      ctx.translate(W, 0);
      ctx.rotate(Math.sin(t * 0.5) * 0.006 - (1 - part) * 0.05);
      stamp(ctx, art.branch);
      ctx.restore();
      drawFlorets(ctx, t, part);
      ctx.globalAlpha = part;
      stamp(ctx, art.seal, 40 * art.k, 62);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    return SearcherSkins.canvasLayer({ fps: 60, resize, colors: readColors, draw });
  },
});
