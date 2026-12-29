"use strict";

// Chinese New Year 2027: southern lion dance (醒狮), drawn as a bold poster with
// inked contours. In a street of arcade shophouses a lion climbs the plum-blossom
// poles and reaches for the greens (采青) on the festival rope; a drum, cymbals,
// flags and firecrackers keep it company. Light mode is a bright morning, dark
// mode a lantern-lit night.
//
// The light always comes from the open sky above the end of the street, so
// everything is lit from the center and shades toward the outside. The town is
// painted once; the lion is a set of cached sprites (cape bands, jaw, head,
// pompoms) that only move, so a frame is a few dozen image draws.
SearcherSkins.define('spring-lion', {
  mount() {
    const TAU = Math.PI * 2;
    const { sin, cos, min, max, hypot, PI } = Math;
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, low = 0, high = 1) => max(low, min(high, value));
    const alpha = (hex, a) => hex + Math.round(clamp(a) * 255).toString(16).padStart(2, '0');
    // Seeded noise: repaints must not move anything.
    const noise = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };

    let W = 0;
    let H = 0;
    let s = 1;           // Scale of everything standing in the side columns.
    let place = null;
    let night = false;
    let c = {};
    let town = null;     // Cached backdrop.
    let art = null;      // Cached sprites.
    let papers = [];
    let sparks = [];
    let flashes = [];
    let nextPop = 0.4;
    const random = noise(2027);
    const opened = SearcherSkins.opening();

    /* ---------- Drawing tools ---------- */

    // An offscreen canvas covering x..x+width, y..y+height in units of `scale` pixels.
    function sheet(x, y, width, height, scale, paint) {
      const ratio = (devicePixelRatio || 1) * scale;
      const canvas = document.createElement('canvas');
      canvas.width = max(1, Math.ceil(width * ratio));
      canvas.height = max(1, Math.ceil(height * ratio));
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.translate(-x, -y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      paint(ctx);
      return { canvas, x, y, width: canvas.width / ratio, height: canvas.height / ratio };
    }
    const stamp = (ctx, image) => ctx.drawImage(image.canvas, image.x, image.y, image.width, image.height);

    function smooth(points, steps = 8) {
      const at = i => points[clamp(i, 0, points.length - 1)];
      const line = [points[0]];
      for (let i = 0; i < points.length - 1; i++) {
        const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          line.push([0, 1].map(n => 0.5 * (2 * b[n] + (d[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * d[n] - e[n]) * t * t + (3 * b[n] - a[n] - 3 * d[n] + e[n]) * t ** 3)));
        }
      }
      return line;
    }
    // Reads a polyline by length: u in 0..1 gives [x, y, tangent x, tangent y].
    function along(line) {
      const lengths = [0];
      for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
      return u => {
        const goal = clamp(u) * lengths.at(-1);
        let i = 1;
        while (i < line.length - 1 && lengths[i] < goal) i++;
        const [a, b] = [line[i - 1], line[i]];
        const d = lengths[i] - lengths[i - 1] || 1;
        const t = (goal - lengths[i - 1]) / d;
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), (b[0] - a[0]) / d, (b[1] - a[1]) / d];
      };
    }
    function poly(points, close = true) {
      const path = new Path2D();
      points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      if (close) path.closePath();
      return path;
    }
    // A tapering band along a line: horns, legs, ribbons.
    function ribbon(points, widths) {
      const at = along(smooth(points));
      const [left, right] = [[], []];
      const n = 28;
      for (let i = 0; i <= n; i++) {
        const [x, y, tx, ty] = at(i / n);
        const k = i / n * (widths.length - 1);
        const j = min(widths.length - 2, Math.floor(k));
        const f = k - j;
        const r = lerp(widths[j], widths[j + 1], f * f * (3 - 2 * f)) / 2;
        left.push([x + ty * r, y - tx * r]);
        right.unshift([x - ty * r, y + tx * r]);
      }
      return poly([...left, ...right]);
    }
    const oval = (x, y, rx, ry = rx, turn = 0) => {
      const path = new Path2D();
      path.ellipse(x, y, rx, ry, turn, 0, TAU);
      return path;
    };
    function linear(ctx, x0, y0, x1, y1, ...stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((color, i) => fill.addColorStop(i / (stops.length - 1), color));
      return fill;
    }
    // Shading of a rounded thing: light upper right (or left), shade on the far side.
    function lit(ctx, x, y, r, light, base, dark, from = 1) {
      const fill = ctx.createRadialGradient(x + r * 0.38 * from, y - r * 0.45, r * 0.05, x + r * 0.1 * from, y - r * 0.1, r * 1.12);
      fill.addColorStop(0, light);
      fill.addColorStop(0.5, base);
      fill.addColorStop(1, dark);
      return fill;
    }
    function glow(ctx, x, y, r, color, a) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, alpha(color, a));
      fill.addColorStop(0.35, alpha(color, a * 0.42));
      fill.addColorStop(1, alpha(color, 0));
      ctx.fillStyle = fill;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function ink(ctx, path, width = 1.8, color = c.ink) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
    function piece(ctx, path, fill, width = 1.8, color) {
      ctx.fillStyle = fill;
      ctx.fill(path);
      if (width) ink(ctx, path, width, color);
    }
    // Trimmed fur: a row of curved locks on the left-hand side of `line`.
    function fringe(ctx, line, { n, len, lean = 0, seed = 1, fill, width = 1.3, vary = 0.35, strand = true }) {
      const at = along(line);
      const rnd = noise(seed);
      const edge = new Path2D();
      const strands = new Path2D();
      const way = lean < 0 ? -1 : 1;
      const [x0, y0] = at(0);
      edge.moveTo(x0, y0);
      for (let i = 0; i < n; i++) {
        const [mx, my, tx, ty] = at((i + 0.5) / n);
        const [bx, by] = at((i + 1) / n);
        const [ax, ay] = at(i / n);
        const L = (typeof len === 'function' ? len((i + 0.5) / n) : len) * (1 - vary * rnd());
        const k = lean + (rnd() - 0.5) * 0.25;
        const [nx, ny] = [ty, -tx];
        const tip = [mx + (nx + tx * k) * L, my + (ny + ty * k) * L];
        // Locks are commas: full on the side they lean away from, hollow on the other.
        const round = [0.8, -0.16 * way];
        const hollow = [0.34, 0.02 * way];
        const [q0, q1] = way > 0 ? [round, hollow] : [hollow, round];
        edge.quadraticCurveTo(ax + (nx * q0[0] + tx * q0[1]) * L, ay + (ny * q0[0] + ty * q0[1]) * L, tip[0], tip[1]);
        edge.quadraticCurveTo(bx + (nx * q1[0] + tx * q1[1]) * L, by + (ny * q1[0] + ty * q1[1]) * L, bx, by);
        for (const [u, reach] of [[0.36, 0.66], [0.62, 0.46]]) {
          const [sx, sy] = way > 0 ? [lerp(ax, bx, u), lerp(ay, by, u)] : [lerp(bx, ax, u), lerp(by, ay, u)];
          strands.moveTo(sx + nx * L * 0.06, sy + ny * L * 0.06);
          strands.quadraticCurveTo(sx + (nx * 0.5 - tx * 0.05 * way) * L * reach, sy + (ny * 0.5 - ty * 0.05 * way) * L * reach, sx + (nx + tx * k * 0.9) * L * reach, sy + (ny + ty * k * 0.9) * L * reach);
        }
      }
      const body = new Path2D(edge);
      for (let i = line.length - 1; i >= 0; i--) body.lineTo(line[i][0], line[i][1]);
      ctx.fillStyle = fill;
      ctx.fill(body);
      if (width) ink(ctx, edge, width);
      if (strand) ink(ctx, strands, 0.8, alpha(c.ink, 0.38));
    }
    // Fur in two tones: a longer shaded row behind a lighter one.
    function fur(ctx, line, options, back = c['cream-dk'], front = c.cream) {
      fringe(ctx, line, { ...options, fill: back, seed: (options.seed || 1) + 50, len: typeof options.len === 'function' ? u => options.len(u) * 1.22 : options.len * 1.22, strand: false });
      fringe(ctx, line, { ...options, fill: front });
    }
    function curl(ctx, x, y, r, turn, flip = 1, width = 2.4, color = c.gold) {
      const path = new Path2D();
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        const a = turn + flip * t * 3.4 * PI;
        const q = r * (1 - t) ** 0.8;
        path.lineTo(x + cos(a) * q, y + sin(a) * q);
      }
      ink(ctx, path, width, color);
    }
    // Brush characters in a unit square.
    const GLYPHS = {
      ji: [[[.14, .2], [.86, .2]], [[.5, .04], [.5, .42]], [[.24, .42], [.76, .42]], [[.26, .58], [.26, .95]], [[.26, .58], [.74, .58], [.74, .95]], [[.26, .9], [.74, .9]]],
      da: [[[.1, .34], [.9, .34]], [[.5, .06], [.48, .42], [.34, .72], [.1, .94]], [[.5, .4], [.64, .7], [.92, .94]]],
      ping: [[[.16, .12], [.84, .12]], [[.28, .24], [.36, .42]], [[.72, .24], [.64, .42]], [[.06, .54], [.94, .54]], [[.5, .12], [.5, .98]]],
      an: [[[.5, .02], [.5, .14]], [[.12, .32], [.12, .18], [.88, .18], [.88, .32]], [[.46, .28], [.28, .66], [.62, .78], [.84, .96]], [[.68, .5], [.56, .74], [.14, .96]], [[.06, .5], [.94, .5]]],
      chun: [[[.18, .14], [.82, .14]], [[.24, .28], [.76, .28]], [[.06, .42], [.94, .42]], [[.5, .02], [.42, .4], [.06, .7]], [[.6, .42], [.94, .7]], [[.32, .6], [.32, .97]], [[.32, .6], [.69, .6], [.69, .97]], [[.32, .77], [.69, .77]], [[.32, .94], [.69, .94]]],
      shi: [[[.34, .06], [.08, .28]], [[.14, .08], [.3, .34], [.33, .7], [.26, .95], [.17, .88]], [[.31, .5], [.05, .78]], [[.47, .2], [.47, .6]], [[.61, .08], [.61, .56], [.45, .95]], [[.7, .15], [.97, .15]], [[.72, .36], [.72, .76]], [[.72, .36], [.95, .36], [.95, .74]], [[.835, .15], [.835, .97]]],
      cha: [[[.08, .18], [.92, .18]], [[.32, .05], [.34, .3]], [[.68, .05], [.66, .3]], [[.5, .28], [.34, .46], [.06, .62]], [[.5, .28], [.66, .46], [.94, .62]], [[.26, .64], [.74, .64]], [[.5, .5], [.5, .96]], [[.36, .76], [.22, .9]], [[.64, .76], [.78, .9]]],
    };
    function glyph(ctx, name, x, y, size, color) {
      ctx.save();
      ctx.translate(x - size / 2, y - size / 2);
      ctx.scale(size, size);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = GLYPHS[name].length > 8 ? 0.085 : 0.105;
      GLYPHS[name].forEach(line => ctx.stroke(poly(line, false)));
      ctx.restore();
    }

    /* ---------- Colors and layout ---------- */

    function readColors() {
      const names = ['ink', 'red', 'red-lt', 'red-dk', 'teal', 'teal-lt', 'teal-dk', 'gold', 'gold-lt', 'gold-dk', 'cream', 'cream-dk', 'mouth',
        'leaf', 'leaf-lt', 'leaf-dk', 'sky-top', 'sky-mid', 'sky-low', 'ray', 'haze', 'cloud', 'cloud-low', 'cloud-line', 'wall-a', 'wall-b', 'wall-c',
        'wall-shade', 'trim', 'shutter', 'glass', 'glass-hot', 'inside', 'inside-low', 'line', 'stone', 'stone-low', 'stone-line', 'gate', 'gate-dk',
        'tile', 'tile-dk', 'shadow', 'light'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--lion-${name}`)]));
      night = SearcherSkins.cssVar('--lion-night') === '1';
      town = art = null;
    }
    function resize(width, height) {
      W = width;
      H = height;
      town = art = null;
      sparks = [];
      flashes = [];
      const box = SearcherSkins.searchBox();
      const side = min(box.left, W - box.right);
      const below = H - box.bottom;
      const tall = side >= 190 && H >= 430; // Otherwise the figures shrink to fit under the box.
      const bust = !tall && below < 240; // Too low for the poles: the lion looks in from the corner.
      s = tall ? min(side / 440, H / 820, 1.8) : clamp(min((below - 6) / (bust ? 345 : 625), W / 760), 0, 0.5);
      if (s < 0.13) s = 0;
      place = {
        box, tall, bust, vx: W / 2, vy: H * 0.72,
        // The lion stands on longer poles when that keeps the greens above the search box.
        lion: tall ? { x: max(0, side - 440 * s) * 0.6, y: min(H - 820 * s, max(66 - 60 * s, box.top - 10 - 262 * s)) } : { x: bust ? -14 * s : 8, y: bust ? box.bottom + 6 - 72 * s : H - 690 * s },
        drum: { x: W - (tall ? max(side * 0.3, 178 * s) : 165 * s), y: H - (tall ? 182 : 196) * s },
        rope: box.top > 205 && H > 430,
      };
      const rnd = noise(5);
      papers = Array.from({ length: Math.round(clamp(W / 42, 8, 46)) }, (_, i) => ({
        x: rnd() * W, y: rnd() * H, w: lerp(4, 9, rnd()), h: lerp(3, 5.5, rnd()), fall: lerp(16, 34, rnd()), sway: lerp(10, 34, rnd()),
        rate: lerp(0.4, 0.9, rnd()), spin: lerp(0.6, 1.8, rnd()), phase: rnd() * TAU, tone: i % 5 === 0 ? 'gold' : i % 3 ? 'red' : 'red-lt',
      }));
    }

    /* ---------- Town ---------- */

    function paintSky(ctx) {
      const { vx, vy } = place;
      ctx.fillStyle = linear(ctx, 0, 0, 0, vy + 10, c['sky-top'], c['sky-mid'], c['sky-low']);
      ctx.fillRect(0, 0, W, H);
      // Poster rays from the end of the street.
      const far = hypot(W, H);
      const rays = new Path2D();
      const rnd = noise(8);
      for (let i = 0; i < 22; i++) {
        const a = PI + (i + 0.5) / 22 * PI;
        const w = PI / 22 * lerp(0.22, 0.34, rnd());
        rays.moveTo(vx, vy);
        rays.lineTo(vx + cos(a - w) * far, vy + sin(a - w) * far);
        rays.lineTo(vx + cos(a + w) * far, vy + sin(a + w) * far);
      }
      const fill = ctx.createRadialGradient(vx, vy, 0, vx, vy, far * 0.75);
      fill.addColorStop(0, alpha(c.ray, 0));
      fill.addColorStop(0.18, alpha(c.ray, 0));
      fill.addColorStop(0.4, alpha(c.ray, night ? 0.2 : 0.55));
      fill.addColorStop(1, alpha(c.ray, 0));
      ctx.fillStyle = fill;
      ctx.fill(rays);
      glow(ctx, vx, vy, max(W * 0.42, H * 0.5), c.haze, night ? 0.75 : 0.95);
      if (night) {
        for (let i = 0; i < W * H / 9000; i++) {
          const y = rnd() ** 1.5 * H * 0.5;
          ctx.fillStyle = alpha(c.cream, lerp(0.25, 0.85, rnd()));
          ctx.beginPath();
          ctx.arc(rnd() * W, y, lerp(0.4, 1.2, rnd()), 0, TAU);
          ctx.fill();
        }
      }
    }
    // A rolling cloud with inked scrolls, about 220 units wide.
    function cloud(ctx, x, y, size, flip = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size * flip, size);
      const path = new Path2D('M-118 6C-92 8 -92 -8 -84 -12C-94 -36 -62 -52 -44 -38C-38 -72 10 -78 24 -48C44 -64 76 -48 68 -22C86 -28 100 -14 92 0C104 4 118 2 128 4C112 14 84 14 60 14H-70C-92 14 -108 12 -118 6Z');
      ctx.fillStyle = linear(ctx, 0, -70, 0, 14, c.cloud, c['cloud-low']);
      ctx.fill(path);
      ink(ctx, path, 1.7, alpha(c['cloud-line'], 0.75));
      for (const [cx, cy, r, turn, f] of [[-8, -40, 19, 2.6, 1], [48, -28, 14, 0.4, -1], [-62, -20, 13, 2.8, 1], [80, -6, 8, 0.2, -1]]) curl(ctx, cx, cy, r, turn, f, 1.6, alpha(c['cloud-line'], 0.7));
      ctx.restore();
    }

    // One shophouse in one-point perspective. The facade is a plane at street
    // half-width 1, so a point at depth z and height v lands at (±K / z, v * K / z).
    const EYE = 0.32;
    function house(ctx, side, z0, z1, wall, style) {
      const K = W / 2;
      const { vx, vy } = place;
      const P = (a, v, out = 0) => {
        const z = lerp(z0, z1, a);
        return [vx + side * (1 - out) * K / z, vy - (v - EYE) * K / z];
      };
      const px = K / lerp(z0, z1, 0.4) / 500; // Line weight at this distance.
      const quad = (a0, a1, v0, v1, out) => poly([P(a0, v0, out), P(a1, v0, out), P(a1, v1, out), P(a0, v1, out)]);
      const curve = (from, to, f, n = z0 < 3 ? 32 : 12) => Array.from({ length: n + 1 }, (_, i) => P(...f(lerp(from, to, i / n))));
      const arch = (a0, a1, v0, v1, rise, out) => poly([P(a0, v0, out), ...curve(0, PI, q => [lerp(a0, a1, (1 - cos(q)) / 2), v1 + sin(q) * rise, out]), P(a1, v0, out)]);
      const [, top] = P(0, 1.2);
      const [, ground] = P(0, 0);
      const lineColor = alpha(c.line, night ? 0.9 : 0.6);
      ctx.lineCap = 'round';

      // Pediment: a stepped, scrolled gable over the parapet.
      const hump = (a0, a1, v, rise) => Array.from({ length: 25 }, (_, i) => [lerp(a0, a1, (1 - cos(i / 24 * PI)) / 2), v + rise * sin(i / 24 * PI)]);
      const gable = [
        [[0, 1.09], [0.24, 1.09], ...hump(0.24, 0.76, 1.09, 0.13), [1, 1.09]],
        [[0, 1.06], [0.16, 1.06], [0.16, 1.1], [0.29, 1.1], [0.29, 1.14], ...hump(0.33, 0.67, 1.14, 0.08), [0.71, 1.14], [0.71, 1.1], [0.84, 1.1], [0.84, 1.06], [1, 1.06]],
        smooth([[0, 1.1], [0.1, 1.12], [0.2, 1.06], [0.34, 1.07], [0.42, 1.17], [0.5, 1.2], [0.58, 1.17], [0.66, 1.07], [0.8, 1.06], [0.9, 1.12], [1, 1.1]], z0 < 3 ? 12 : 5),
      ][style];
      const gablePath = poly([...gable, [1, 1], [0, 1]].map(([a, v]) => P(a, v)));
      ctx.save();
      ctx.clip(gablePath);
      ctx.fillStyle = linear(ctx, 0, top, 0, ground, c.trim, wall);
      ctx.fill(gablePath);
      ink(ctx, gablePath, 17 * px, alpha(c.line, 0.32)); // A molded coping along the edge.
      ink(ctx, gablePath, 14 * px, c.trim);
      ctx.restore();
      ink(ctx, gablePath, 2.2 * px, lineColor);
      ctx.fillStyle = alpha(c.line, 0.28);
      ctx.fill(poly(curve(0, TAU, q => [0.5 + cos(q) * 0.075, 1.1 + sin(q) * 0.036], 20)));
      piece(ctx, poly(curve(0, TAU, q => [0.5 + cos(q) * 0.055, 1.1 + sin(q) * 0.026], 20)), c.gold, 1.2 * px, lineColor);

      // Walls, shaded toward the viewer and toward the ground.
      const body = quad(0, 1, 0.34, 1.0);
      ctx.fillStyle = wall;
      ctx.fill(body);
      const [nearX] = P(0, 0);
      const [farX] = P(1, 0);
      // By day the wall is multiplied by its own color: a fixed shade would turn the mint houses grey.
      const shaded = (path, rule = 'nonzero') => {
        const [tone, a] = night ? [c['wall-shade'], 0.6] : [wall, 0.85];
        ctx.save();
        if (!night) ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = linear(ctx, nearX, 0, farX, 0, alpha(tone, a), alpha(tone, 0));
        ctx.fill(path, rule);
        ctx.restore();
      };
      shaded(body);

      // Pilasters and plaster panels.
      for (const [a, v0, v1] of [0.02, 0.347, 0.653, 0.98].flatMap(a => [[a, 0.37, 0.64], [a, 0.69, 0.96]])) {
        ctx.fillStyle = alpha(c.trim, night ? 0.5 : 0.75);
        ctx.fill(quad(a - 0.014, a + 0.014, v0, v1));
        ctx.fill(quad(a - 0.022, a + 0.022, v1 - 0.03, v1));
        ink(ctx, poly([P(a + 0.014, v0), P(a + 0.014, v1)], false), px, lineColor);
      }
      for (const v of [0.385, 0.925]) {
        for (let k = 0; k < 3; k++) {
          const panel = quad(0.075 + k * 0.307, 0.29 + k * 0.307, v, v + 0.028);
          ctx.fillStyle = alpha(c['wall-shade'], 0.2);
          ctx.fill(panel);
          ink(ctx, panel, px, alpha(c.trim, 0.8));
        }
      }

      // Arcade: through each arch you see the thickness of the wall, then a paved
      // walkway and, a few steps back, the shop fronts.
      const ARCHES = [[0.07, 0.465], [0.535, 0.93]];
      const DEEP = 1.24;
      const B = (a, v) => { // The same line of sight as P, on the back wall.
        const [x, y] = P(a, v);
        return [x, vy + (y - vy) / DEEP];
      };
      const back = (a0, a1, v0, v1) => poly([B(a0, v0), B(a1, v0), B(a1, v1), B(a0, v1)]);
      for (const [a0, a1] of ARCHES) {
        ctx.save();
        ctx.clip(arch(a0, a1, 0, 0.235, 0.085));
        ctx.fillStyle = wall;
        ctx.fill(quad(a0, a1, 0, 0.36));
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = alpha(wall, night ? 0.4 : 1);
        ctx.fill(quad(a0, a1, 0, 0.36));
        ctx.globalCompositeOperation = 'source-over';
        const inner = arch(a0, a1, 0, 0.235, 0.085, -0.045);
        ink(ctx, inner, 2 * px, lineColor);
        ctx.clip(inner);
        const [, floorY] = B(a0, 0);
        ctx.fillStyle = linear(ctx, 0, floorY, 0, P(a0, 0)[1], c['inside-low'], c['stone-low']);
        ctx.fill(quad(a0 - 0.1, a1, 0, 0.2));
        ctx.fillStyle = linear(ctx, 0, B(a0, 0.36)[1], 0, floorY, c.inside, c['inside-low']);
        ctx.fill(back(a0 - 0.1, a1 + 0.1, 0, 0.5));
        const [d0, d1] = [a0 + 0.05, a1 - 0.07];
        const at = k => lerp(d0, d1, k / 4);
        // Fanlight over four folding doors with solid lower panels.
        const hot = alpha(night ? c['glass-hot'] : c.light, night ? 0.85 : 0.6);
        ctx.fillStyle = hot;
        ctx.fill(back(d0, d1, 0, 0.29));
        ctx.fillStyle = alpha(c.inside, night ? 0.75 : 0.55);
        ctx.fill(back(d0, d1, 0, 0.085));
        const frame = new Path2D(back(d0, d1, 0, 0.29));
        for (const v of [0.085, 0.225, 0.155]) {
          frame.moveTo(...B(d0, v));
          frame.lineTo(...B(d1, v));
        }
        for (let k = 1; k < 4; k++) {
          frame.moveTo(...B(at(k), 0));
          frame.lineTo(...B(at(k), 0.29));
        }
        ink(ctx, frame, 2 * px, alpha(c.inside, 0.95));
        ink(ctx, poly([B(a0 - 0.1, 0), B(a1 + 0.1, 0)], false), 1.6 * px, alpha(c.inside, 0.6));
        ctx.restore();
      }
      // Arches cut from the front wall.
      const front = quad(0, 1, 0.2, 0.37);
      const openings = new Path2D(front);
      for (const [a0, a1] of ARCHES) openings.addPath(arch(a0, a1, 0.2, 0.235, 0.085));
      ctx.fillStyle = wall;
      ctx.fill(openings, 'evenodd');
      shaded(openings, 'evenodd');
      for (const [a0, a1] of ARCHES) ink(ctx, poly(curve(0, PI, q => [lerp(a0, a1, (1 - cos(q)) / 2), 0.235 + sin(q) * 0.085]), false), 2.6 * px, c.trim);
      for (const [a0, a1] of [[0, 0.07], [0.465, 0.535], [0.93, 1]]) {
        const column = quad(a0, a1, 0, 0.24);
        const [x0] = P(a0, 0);
        const [x1] = P(a1, 0);
        ctx.fillStyle = linear(ctx, x0, 0, x1, 0, wall, c.trim);
        ctx.fill(column);
        ink(ctx, column, 1.4 * px, lineColor);
        // Couplets on red paper, and a stone foot.
        ctx.fillStyle = c.red;
        ctx.fill(quad(lerp(a0, a1, 0.24), lerp(a0, a1, 0.76), 0.07, 0.2));
        ctx.fillStyle = c.gold;
        for (let k = 0; k < 4; k++) ctx.fill(quad(lerp(a0, a1, 0.38), lerp(a0, a1, 0.62), 0.085 + k * 0.029, 0.102 + k * 0.029));
        ctx.fillStyle = c['stone-low'];
        ctx.fill(quad(a0 - 0.008, a1 + 0.008, 0, 0.035));
        ctx.fillStyle = c.trim;
        ctx.fill(quad(a0 - 0.008, a1 + 0.008, 0.225, 0.245));
      }

      // Two floors of windows.
      for (const [floor, count] of [[0.44, 3], [0.735, 3]]) {
        for (let i = 0; i < count; i++) {
          const mid = (i + 0.5) / count * 0.92 + 0.04;
          const w = 0.062;
          const rise = style === 1 ? 0.012 : 0.045;
          const hot = night && (i * 7 + style * 3 + (floor > 0.6 ? 1 : 0)) % 4 !== 1;
          ctx.fillStyle = c.trim;
          ctx.fill(arch(mid - w - 0.012, mid + w + 0.012, floor - 0.012, floor + 0.13, rise + 0.014));
          const opening = arch(mid - w, mid + w, floor, floor + 0.13, rise);
          const [, y0] = P(mid, floor + 0.17);
          const [, y1] = P(mid, floor);
          ctx.fillStyle = night && !hot ? c['wall-shade'] : linear(ctx, 0, y0, 0, y1, c.glass, c['glass-hot']);
          ctx.fill(opening);
          ink(ctx, opening, 1.5 * px, lineColor);
          const bars = new Path2D();
          for (const [p, q] of [[[mid, floor], [mid, floor + 0.13 + rise]], [[mid - w, floor + 0.125], [mid + w, floor + 0.125]], [[mid - w, floor + 0.062], [mid + w, floor + 0.062]]]) {
            bars.moveTo(...P(...p));
            bars.lineTo(...P(...q));
          }
          ink(ctx, bars, 1.7 * px, c.trim);
          for (const d of [-1, 1]) { // Louvred shutters, folded back.
            const a0 = mid + d * (w + 0.008);
            const a1 = mid + d * (w + 0.05);
            ctx.fillStyle = c.shutter;
            ctx.fill(quad(a0, a1, floor, floor + 0.13));
            const slats = new Path2D();
            for (let k = 1; k < 9; k++) {
              slats.moveTo(...P(a0, floor + k * 0.0145));
              slats.lineTo(...P(a1, floor + k * 0.0145));
            }
            ink(ctx, slats, 0.9 * px, alpha(c.ink, 0.35));
            ink(ctx, quad(a0, a1, floor, floor + 0.13), 1.1 * px, lineColor);
          }
        }
      }
      // Balcony rail, then cornices that catch the light and shade the wall below.
      const rail = new Path2D();
      for (let k = 0; k <= 26; k++) {
        const a = 0.06 + k / 26 * 0.88;
        rail.moveTo(...P(a, 0.69, 0.035));
        rail.lineTo(...P(a, 0.755, 0.035));
      }
      ink(ctx, rail, 1.5 * px, c['tile-dk']);
      ink(ctx, poly([P(0.06, 0.757, 0.035), P(0.94, 0.757, 0.035)], false), 3 * px, c.tile);
      for (const v of [0.36, 0.675, 1]) {
        ctx.fillStyle = alpha(c['wall-shade'], 0.42);
        ctx.fill(quad(0, 1, v - 0.045, v));
        const strip = poly([P(0, v - 0.012, 0.04), P(1, v - 0.012, 0.04), P(1, v + 0.018, 0.04), P(1, v + 0.022), P(0, v + 0.022), P(0, v + 0.018, 0.04)]);
        ctx.fillStyle = c.trim;
        ctx.fill(strip);
        ink(ctx, strip, 1.2 * px, lineColor);
      }
      ink(ctx, poly([P(0, 0), P(0, 1.08)], false), 1.8 * px, lineColor);
    }
    // Hanging shop sign, facing down the street.
    function sign(ctx, side, z, v, text, color) {
      const K = W / 2 / z;
      const { vx, vy } = place;
      const w = 0.115 * K;
      const h = 0.13 * K * text.length + 0.03 * K;
      const x = vx + side * K - side * (w * 0.62 + 0.035 * K);
      const y = vy - (v - EYE) * K;
      ctx.strokeStyle = c.line;
      ctx.lineWidth = max(1, K * 0.008);
      ctx.beginPath();
      ctx.moveTo(vx + side * K, y - K * 0.03);
      ctx.lineTo(x - side * w * 0.5, y - K * 0.03);
      // Bolted to the wall and held by a curved brace.
      ctx.moveTo(vx + side * K, y - K * 0.06);
      ctx.lineTo(vx + side * K, y + K * 0.09);
      ctx.moveTo(vx + side * K, y + K * 0.075);
      ctx.quadraticCurveTo(vx + side * K * 0.965, y + K * 0.065, vx + side * K * 0.955, y - K * 0.03);
      for (const d of [-0.3, 0.3]) {
        ctx.moveTo(x + d * w, y - K * 0.03);
        ctx.lineTo(x + d * w, y);
      }
      ctx.stroke();
      const board = new Path2D();
      board.roundRect(x - w / 2, y, w, h, w * 0.12);
      piece(ctx, board, linear(ctx, x - side * w / 2, 0, x + side * w / 2, 0, color[0], color[1]), max(1, K * 0.006));
      const frame = new Path2D();
      frame.roundRect(x - w * 0.42, y + w * 0.08, w * 0.84, h - w * 0.16, w * 0.08);
      ink(ctx, frame, max(0.8, K * 0.006), c.gold);
      text.forEach((name, i) => glyph(ctx, name, x, y + (0.08 + i * 0.13) * K, w * 0.68, c['gold-lt']));
    }
    // Round silk lantern hanging from (x, y).
    function lantern(ctx, x, y, r) {
      if (night) glow(ctx, x, y + r * 1.4, r * 4.2, c.light, 0.5);
      ink(ctx, poly([[x, y], [x, y + r * 0.5]], false), max(0.8, r * 0.07), c.ink);
      const cy = y + r * 1.4;
      ctx.fillStyle = c.gold;
      ctx.fillRect(x - r * 0.45, cy - r * 0.95, r * 0.9, r * 1.9);
      const globe = oval(x, cy, r, r * 0.8);
      const fill = ctx.createRadialGradient(x, cy + r * 0.1, r * 0.05, x, cy, r);
      fill.addColorStop(0, night ? c['gold-lt'] : c['red-lt']);
      fill.addColorStop(0.55, night ? c['red-lt'] : c.red);
      fill.addColorStop(1, c['red-dk']);
      piece(ctx, globe, fill, max(0.7, r * 0.07));
      for (const k of [0.32, 0.7]) ink(ctx, oval(x, cy, r * k, r * 0.8), max(0.5, r * 0.04), alpha(c['gold-lt'], 0.7));
      ink(ctx, poly([[x, cy + r], [x, cy + r * 1.9]], false), max(1.2, r * 0.2), c.gold);
    }

    // Tiled roof with swept eaves on a row of bracket sets (斗拱); w is the half width at the eaves.
    function roof(ctx, x, y, w, h, line) {
      ctx.fillStyle = linear(ctx, 0, y, 0, y + 15, alpha(c.shadow, 0.6), alpha(c.shadow, 0.25));
      ctx.fillRect(x - w * 0.82, y, w * 1.64, 13);
      const n = 2 * Math.round(w / 34);
      for (let i = -n; i <= n; i += 2) {
        const bx = x + i / n * w * 0.74;
        const arms = new Path2D(`M${bx - 11} ${y - 1}H${bx + 11}V${y + 3}C${bx + 10} ${y + 7} ${bx + 7} ${y + 7} ${bx + 6} ${y + 7}C${bx + 5} ${y + 12} ${bx + 3} ${y + 13} ${bx + 3} ${y + 15}H${bx - 3}C${bx - 3} ${y + 13} ${bx - 5} ${y + 12} ${bx - 6} ${y + 7}C${bx - 7} ${y + 7} ${bx - 10} ${y + 7} ${bx - 11} ${y + 3}Z`);
        piece(ctx, arms, linear(ctx, 0, y, 0, y + 15, c.gold, c['gold-dk']), 1, line);
      }
      const path = new Path2D(`M${x - w - 20} ${y - 16}C${x - w} ${y - 4} ${x - w * 0.7} ${y - h * 0.4} ${x - w * 0.62} ${y - h}H${x + w * 0.62}C${x + w * 0.7} ${y - h * 0.4} ${x + w} ${y - 4} ${x + w + 20} ${y - 16}C${x + w + 4} ${y + 4} ${x + w * 0.8} ${y + 2} ${x + w * 0.6} ${y + 2}H${x - w * 0.6}C${x - w * 0.8} ${y + 2} ${x - w - 4} ${y + 4} ${x - w - 20} ${y - 16}Z`);
      piece(ctx, path, linear(ctx, 0, y - h, 0, y, c.tile, c['tile-dk']), 1.6, line);
      ctx.save();
      ctx.clip(path);
      const tiles = new Path2D();
      const rows = Math.round(w / 6);
      for (let i = -rows; i <= rows; i++) {
        tiles.moveTo(x + i / rows * w * 0.6, y - h);
        tiles.quadraticCurveTo(x + i / rows * w * 0.72, y - h * 0.3, x + i / rows * w, y + 4);
      }
      ink(ctx, tiles, 1.2, alpha(c.line, 0.42));
      ctx.restore();
      ink(ctx, new Path2D(`M${x - w - 20} ${y - 16}C${x - w - 4} ${y + 4} ${x - w * 0.8} ${y + 2} ${x - w * 0.6} ${y + 2}H${x + w * 0.6}C${x + w * 0.8} ${y + 2} ${x + w + 4} ${y + 4} ${x + w + 20} ${y - 16}`), 3, c.gold);
      const ridge = new Path2D(`M${x - w * 0.62 - 10} ${y - h - 15}C${x - w * 0.6} ${y - h - 4} ${x - w * 0.5} ${y - h - 7} ${x} ${y - h - 7}C${x + w * 0.5} ${y - h - 7} ${x + w * 0.6} ${y - h - 4} ${x + w * 0.62 + 10} ${y - h - 15}L${x + w * 0.62} ${y - h + 2}H${x - w * 0.62}Z`);
      piece(ctx, ridge, c.gold, 1.3, line);
    }

    // The temple hall that closes the street, small and pale with distance.
    function temple(ctx, z) {
      const { vx, vy } = place;
      const K = W / 2 / z;
      ctx.save();
      ctx.translate(vx, vy + EYE * K);
      ctx.scale(K / 100, K / 100); // The street is 200 units wide here.
      const line = alpha(c.line, 0.5);
      const box = (x, y, w, h) => {
        const path = new Path2D();
        path.rect(x, y, w, h);
        return path;
      };
      piece(ctx, box(-62, -112, 124, 34), c['gate-dk'], 1, line);
      roof(ctx, 0, -112, 74, 34, line);
      piece(ctx, box(-86, -66, 172, 56), linear(ctx, 0, -66, 0, -10, c.inside, c['inside-low']), 1, line);
      for (let i = 0; i < 5; i++) {
        const x = -68 + i * 34;
        piece(ctx, box(x - 11, -50, 22, 40), alpha(c.light, night ? 0.95 : 0.7), 1, line);
        ink(ctx, poly([[x, -50], [x, -10]], false), 1, line);
      }
      for (let i = 0; i < 6; i++) piece(ctx, box(-88 + i * 34, -66, 6, 56), c.gate, 1, line);
      roof(ctx, 0, -66, 96, 26, line);
      for (let i = 0; i < 3; i++) piece(ctx, box(-96 - i * 5, -11 + i * 5, 192 + i * 10, 6), linear(ctx, 0, -11, 0, 5, c.trim, c.stone), 0.8, line);
      ctx.restore();
      glow(ctx, vx, vy, K * 2.2, c.haze, night ? 0.5 : 0.85);
    }

    // Memorial gate (牌坊) at the end of the street, behind the search box.
    function gate(ctx) {
      const { box, vx, vy } = place;
      // Tall enough for the name board to clear the shortcut icons, if the window allows.
      const icons = box.top - 82;
      const g = clamp(max((vy - max(72, box.top - 205)) / 440, min((vy - icons) / 322, (vy - 72) / 440)), 0.3, 1.5);
      ctx.save();
      ctx.translate(vx, vy);
      ctx.scale(g, g);
      const line = alpha(c.line, night ? 0.9 : 0.55);
      const posts = [[-236, 262], [-104, 372], [104, 372], [236, 262]];
      for (const [x, h] of posts) {
        const post = new Path2D();
        post.rect(x - 11, -h, 22, h + 78);
        const to = x < 0 ? 1 : -1; // Lit on the side facing the middle.
        piece(ctx, post, linear(ctx, x - 11 * to, 0, x + 11 * to, 0, c['gate-dk'], c.gate), 1.4, line);
        const foot = new Path2D(`M${x - 24} 80V60C${x - 24} 52 ${x - 14} 52 ${x - 14} 40H${x + 14}C${x + 14} 52 ${x + 24} 52 ${x + 24} 60V80Z`);
        piece(ctx, foot, linear(ctx, x - 24 * to, 0, x + 24 * to, 0, c['stone-low'], c.trim), 1.4, line);
        curl(ctx, x, 62, 8, 0, to, 1.3, line);
      }
      const beam = (x0, x1, y, h, plain) => {
        const path = new Path2D();
        path.rect(x0, y, x1 - x0, h);
        piece(ctx, path, linear(ctx, 0, y, 0, y + h, c.gate, c['gate-dk']), 1.3, line);
        if (plain) return;
        ctx.fillStyle = alpha(c.gold, 0.85);
        const n = Math.round((x1 - x0) / 26);
        for (let i = 0; i < n; i++) {
          const x = lerp(x0, x1, (i + 0.5) / n);
          ctx.fill(poly([[x - 8, y + h / 2], [x, y + 3], [x + 8, y + h / 2], [x, y + h - 3]]));
        }
      };
      for (const d of [-1, 1]) {
        beam(min(d * 236, d * 104), max(d * 236, d * 104), -250, 20);
        beam(min(d * 236, d * 104), max(d * 236, d * 104), -205, 16);
        roof(ctx, d * 172, -272, 88, 34, line);
      }
      beam(-104, 104, -352, 24);
      beam(-104, 104, -290, 18, true); // The shortcut icons sit in front of it.
      roof(ctx, 0, -374, 136, 44, line);
      if (vy - 322 * g <= icons + 1) nameBoard(ctx, line);
      ctx.restore();
    }

    function nameBoard(ctx, line) { // 平安, peace.
      const board = new Path2D();
      board.roundRect(-40, -362, 80, 40, 3);
      piece(ctx, board, linear(ctx, 0, -362, 0, -322, c.gold, c['gold-dk']), 1.4, line);
      const field = new Path2D();
      field.rect(-35, -357, 70, 30);
      piece(ctx, field, linear(ctx, 0, -357, 0, -327, c['tile-dk'], c.tile), 1, line);
      glyph(ctx, 'ping', -16, -342, 23, c['gold-lt']);
      glyph(ctx, 'an', 16, -342, 23, c['gold-lt']);
    }

    function paintGround(ctx) {
      const { vx, vy } = place;
      const K = W / 2;
      ctx.fillStyle = linear(ctx, 0, vy, 0, H, c.haze, c.stone, c['stone-low']);
      ctx.fillRect(0, vy, W, H - vy);
      const depth = z => vy + EYE * K / z;
      const rnd = noise(31);
      // Flagstones, laid in courses with staggered joints.
      const near = max(0.2, EYE * K / (H - vy + 1));
      const joints = new Path2D();
      for (let row = 0; row < 30; row++) {
        const z0 = near * 1.17 ** row;
        const z1 = z0 * 1.17;
        const [y0, y1] = [depth(z0), depth(z1)];
        if (y0 - y1 < 5) break;
        joints.moveTo(0, y1);
        joints.lineTo(W, y1);
        const shift = (row % 2) * 0.5 + rnd() * 0.2;
        const size = 0.42;
        const reach = Math.ceil(z0 / size) + 1;
        for (let i = -reach; i <= reach; i++) {
          const x = (i + shift) * size;
          const p = [[vx + x * K / z0, y0], [vx + x * K / z1, y1]];
          joints.moveTo(...p[0]);
          joints.lineTo(...p[1]);
          const tone = rnd();
          if (tone > 0.55) continue;
          ctx.fillStyle = tone < 0.28 ? alpha(c['stone-line'], 0.13) : alpha(night ? c.light : c.trim, night ? 0.07 : 0.32);
          ctx.fill(poly([p[0], [vx + (x + size) * K / z0, y0], [vx + (x + size) * K / z1, y1], p[1]]));
        }
      }
      ink(ctx, joints, 1, alpha(c['stone-line'], night ? 0.8 : 0.42));
      glow(ctx, vx, vy, max(W * 0.3, 240), c.haze, night ? 0.6 : 0.8);
      // Spent firecracker paper.
      for (let i = 0; i < W / 5; i++) {
        const q = rnd() ** 0.7;
        const y = lerp(vy + 24, H, q);
        const edge = rnd() * 2 - 1;
        const x = vx + Math.sign(edge) * Math.abs(edge) ** 0.7 * W / 2;
        const r = lerp(0.8, 4.2, q) * lerp(0.6, 1.2, rnd()) * clamp(W / 1100, 0.6, 1.3);
        ctx.fillStyle = [c.red, c['red-dk'], c['red-lt'], c.red, c.gold][Math.floor(rnd() * 5)];
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.42, rnd() * PI, 0, TAU);
        ctx.fill();
      }
    }

    // Plum-blossom pole: a lacquered post with wound silk and a padded top.
    function pole(ctx, x, top, bottom) {
      const shade = poly([[x - 13, bottom], [x + 13, bottom + 3], [x - 78, bottom + 70], [x - 112, bottom + 70]]);
      ctx.fillStyle = linear(ctx, 0, bottom, 0, bottom + 60, alpha(c.shadow, 0.42), alpha(c.shadow, 0));
      ctx.fill(shade);
      // Iron foot plate: a thick disc, bolted down, with a gold collar around the post.
      const tealSide = linear(ctx, x - 34, 0, x + 34, 0, c['teal-dk'], c.teal, c['teal-dk']);
      piece(ctx, new Path2D(`M${x - 34} ${bottom}V${bottom + 5}A34 10 0 0 0 ${x + 34} ${bottom + 5}V${bottom}Z`), tealSide, 1.6);
      piece(ctx, oval(x, bottom, 34, 10), linear(ctx, x - 34, bottom, x + 34, bottom - 6, c['teal-dk'], c.teal, c['teal-lt']), 1.6);
      for (const [dx, dy] of [[-25, 1], [25, 1], [-9, 7.5], [9, 7.5]]) piece(ctx, oval(x + dx, bottom + dy, 2.4, 1.3), c.gold, 0.8);
      const post = new Path2D(`M${x - 12} ${top + 8}H${x + 12}V${bottom}A12 3.6 0 0 1 ${x - 12} ${bottom}Z`);
      ctx.fillStyle = linear(ctx, x - 12, 0, x + 12, 0, c['red-dk'], c.red, c['red-lt'], c.red);
      ctx.fill(post);
      ctx.save();
      ctx.clip(post);
      for (let y = top + 30; y < bottom + 30; y += 58) {
        const band = poly([[x - 14, y + 15], [x + 14, y], [x + 14, y + 14], [x - 14, y + 29]]);
        piece(ctx, band, linear(ctx, x - 12, 0, x + 12, 0, c['gold-dk'], c.gold, c['gold-lt'], c.gold), 1.2);
        piece(ctx, poly([[x - 14, y + 29], [x + 14, y + 14], [x + 14, y + 19], [x - 14, y + 34]]), linear(ctx, x - 12, 0, x + 12, 0, c['teal-dk'], c['teal-lt']), 1);
      }
      ctx.fillStyle = linear(ctx, 0, top + 10, 0, top + 34, alpha(c.ink, 0.5), alpha(c.ink, 0));
      ctx.fillRect(x - 13, top + 8, 26, 30);
      ctx.restore();
      ink(ctx, post, 1.8);
      piece(ctx, new Path2D(`M${x - 14} ${bottom - 9}A14 4 0 0 0 ${x + 14} ${bottom - 9}V${bottom - 1}A14 4 0 0 1 ${x - 14} ${bottom - 1}Z`), linear(ctx, x - 14, 0, x + 14, 0, c['gold-dk'], c.gold, c['gold-lt'], c.gold), 1.4);
      const cap = new Path2D(`M${x - 27} ${top}V${top + 11}A27 8 0 0 0 ${x + 27} ${top + 11}V${top}Z`);
      piece(ctx, cap, linear(ctx, x - 27, 0, x + 27, 0, c['gold-dk'], c.gold, c['gold-lt'], c.gold), 1.8);
      piece(ctx, oval(x, top, 27, 8), linear(ctx, x - 27, 0, x + 27, 0, c['teal-dk'], c.teal, c['teal-lt']), 1.8);
      for (let i = 0; i < 5; i++) { // A plum blossom seen at a low angle.
        const a = i / 5 * TAU;
        ctx.fillStyle = c.cream;
        ctx.fill(oval(x + cos(a) * 7.6, top + sin(a) * 2.5, 4.3, 1.5));
      }
      ctx.fillStyle = c.gold;
      ctx.fill(oval(x, top, 2.6, 1));
    }

    function paintTown() {
      town = sheet(0, 0, W, H, 1, ctx => {
        const { vx, vy, tall, bust, lion, box } = place;
        paintSky(ctx);
        const size = clamp(min(W / 1440, H / 820), 0.45, 1.5);
        if (box.top > 190) {
          cloud(ctx, W * 0.335, H * 0.3, size * 0.8);
          cloud(ctx, W * 0.72, H * 0.17, size * 1.05, -1);
          cloud(ctx, W * 0.1, H * 0.16, size * 1.15);
        }
        paintGround(ctx);
        const walls = [c['wall-b'], c['wall-a'], c['wall-c']];
        const row = [];
        for (let i = 0, z = 0.985; i < 12; i++, z += 0.62) row.push([z, z + 0.62, i]);
        for (const [z0, z1, i] of row.reverse()) {
          for (const side of [-1, 1]) {
            const k = i + (side > 0 ? 1 : 0);
            house(ctx, side, z0, z1, walls[k % 3], k % 3);
          }
        }
        // Haze: the end of the street melts into light.
        const haze = ctx.createLinearGradient(0, 0, W, 0);
        [[0, night ? 0.1 : 0.2], [0.17, 0.3], [0.36, 0.82], [0.64, 0.82], [0.86, 0.22], [1, 0]].forEach(([at, a]) => haze.addColorStop(at, alpha(c.haze, a * (night ? 0.62 : 0.8))));
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, vy - W * 0.45, W, W * 0.45 + 30);
        ctx.clip();
        // Only over the houses: the haze thins out with height.
        const veil = sheet(0, 0, W, vy + 30, 0.25, v => {
          v.fillStyle = haze;
          v.fillRect(0, 0, W, vy + 30);
          v.globalCompositeOperation = 'destination-in';
          v.fillStyle = linear(v, 0, 0, 0, vy + 30, '#0000', '#000a', '#000', '#0000');
          v.fillRect(0, 0, W, vy + 30);
        });
        stamp(ctx, veil);
        ctx.restore();
        temple(ctx, 8.4);
        if (box.top > 180) gate(ctx);
        glow(ctx, vx, vy + 40, W * 0.2, c.haze, night ? 0.35 : 0.5);
        for (const [side, z, v, text, color] of [[1, 1.5, 0.92, ['da', 'ji'], ['red', 'red-dk']], [1, 2.05, 0.66, ['cha'], ['teal', 'teal-dk']]]) {
          sign(ctx, side, z, v, text, color.map(name => c[name]));
        }
        for (const side of [-1, 1]) {
          for (const z of [2.5, 1.75, 1.16]) {
            const x = vx + side * 0.95 * W / 2 / z;
            const r = 0.034 * W / 2 / z;
            // Never half hidden behind the drum or the search box.
            if (Math.abs(x - place.drum.x) < 135 * s || (vy < box.bottom && x + r > box.left - 4 && x - r < box.right + 4)) continue;
            lantern(ctx, x, vy, r);
          }
        }
        if (s) {
          ctx.save();
          ctx.translate(lion.x, 0);
          ctx.scale(s, s);
          const base = H / s;
          const top = lion.y / s;
          const drop = tall ? 0 : 60;
          // Farther poles first; the row leads away under the search box.
          const extra = tall ? [[497, 706, -34]] : [[470, 650, 0]];
          if (!bust) for (const [x, y, b] of extra) if (!tall || y * s > box.bottom + 8) pole(ctx, x, base - 820 + y, base + b + 8);
          if (!bust) for (const [x, y, b] of [[166, 676, -48], [72, 678, -26], [272, 606, -34], [392, 660, -22]]) pole(ctx, x, top + y, base + b + drop);
          ctx.restore();
        }
        // The corners are nearest to us, and a little darker.
        ctx.fillStyle = linear(ctx, 0, H * 0.86, 0, H, alpha(c.shadow, 0), alpha(c.shadow, night ? 0.45 : 0.16));
        ctx.fillRect(0, H * 0.86, W, H * 0.14);
      });
    }

    /* ---------- Drum and cymbals ---------- */

    function paintDrumSet(ctx) {
      ctx.save();
      ctx.fillStyle = linear(ctx, 0, 130, 0, 190, alpha(c.shadow, 0.5), alpha(c.shadow, 0.12));
      ctx.fill(oval(18, 152, 128, 24));
      if (night) glow(ctx, -30, 0, 230, c.light, 0.18);
      // Stand: curved legs joined by a ring.
      for (const [d, back] of [[-52, 1], [58, 1], [-88, 0], [92, 0]]) {
        const path = ribbon([[d * 0.82, 62], [d * 1.02, 92], [d * 0.9, 122], [d * 1.14, back ? 140 : 156]], [17, 16, 13, 19]);
        piece(ctx, path, linear(ctx, d - 14, 0, d + 14, 0, c['red-lt'], c.red, c['red-dk']), 2);
        piece(ctx, oval(d * 1.14, back ? 142 : 158, 13, 6), c.gold, 1.7);
      }
      const ring = new Path2D('M-88 100A92 26 0 0 0 92 100V112A92 26 0 0 1 -88 112Z');
      piece(ctx, ring, linear(ctx, -90, 0, 92, 0, c['gold-lt'], c.gold, c['gold-dk']), 1.8);

      const barrel = new Path2D('M-94 0C-116 28 -114 66 -90 92A92 28 0 0 0 90 92C114 66 116 28 94 0Z');
      piece(ctx, barrel, linear(ctx, -112, 0, 112, 0, c.red, c['red-lt'], c.red, c['red-dk'], c['red-dk']), 2.4);
      ctx.save();
      ctx.clip(barrel);
      // Gold cloud-scroll painting around the barrel, foreshortened at the sides.
      const wrap = (u, v) => [sin(u) * (106 + 6 * cos(v * PI)), 46 + v * 30 + cos(u) * 27];
      for (let i = -3; i <= 3; i++) {
        const [px, py] = wrap(i * 0.46, 0);
        const w = cos(i * 0.46);
        if (i === 0) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(max(0.25, w) * Math.sign(i), 1);
        curl(ctx, 0, -5, 15, PI, 1, 3.2, c.gold);
        curl(ctx, 14, 10, 9, PI * 1.4, -1, 2.6, c.gold);
        ink(ctx, new Path2D('M-15 -3C-16 16 0 24 16 20'), 2.6, c.gold);
        ctx.restore();
      }
      ctx.fillStyle = linear(ctx, 20, 0, 112, 0, alpha(c.ink, 0), alpha(c.ink, 0.34));
      ctx.fillRect(-120, -10, 240, 150);
      ctx.restore();
      // Lion-mask ring handle, with a mane of gold curls.
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        piece(ctx, oval(cos(a) * 17, 74 + sin(a) * 16, 5.6), i % 2 ? c['gold-dk'] : c.gold, 1.2);
      }
      piece(ctx, oval(0, 74, 17), lit(ctx, 0, 74, 17, c['gold-lt'], c.gold, c['gold-dk'], -1), 1.8);
      for (const d of [-6, 6]) piece(ctx, oval(d, 70, 2.6), c.ink, 0);
      ink(ctx, new Path2D('M-10 66Q-7 61 -2 67M10 66Q7 61 2 67'), 2.4);
      piece(ctx, oval(0, 77, 6.5, 4.6), c['gold-lt'], 1.4);
      const handle = oval(0, 91, 15, 14);
      ink(ctx, handle, 6.4);
      ink(ctx, handle, 3.4, c.gold);
      // Skin edges, each with a row of domed studs.
      const hoop = (cy, rx, low, ry) => { // `low` is the half width of its lower edge: it hugs the barrel.
        const band = new Path2D(`M${-rx} ${cy}A${rx} ${ry} 0 0 0 ${rx} ${cy}L${low} ${cy + 13}A${low} ${ry} 0 0 1 ${-low} ${cy + 13}Z`);
        piece(ctx, band, linear(ctx, -rx, 0, rx, 0, c['cream-dk'], c.cream, c['cream-dk'], c['gold-dk']), 1.8);
        for (let i = 0; i <= 18; i++) {
          const a = PI - (i + 0.5) / 19 * PI;
          const [sx, sy] = [cos(a) * (rx + low) / 2 * 0.975, cy + 7 + sin(a) * ry];
          const w = max(0.35, sin(a));
          piece(ctx, oval(sx, sy, 4.3 * w, 4.3), c.gold, 1);
          ctx.fillStyle = c['gold-lt'];
          ctx.fill(oval(sx - 1.2 * w, sy - 1.3, 1.6 * w, 1.6));
        }
      };
      hoop(79, 100.5, 91, 28);
      hoop(0, 97, 103, 30);
      piece(ctx, oval(0, 0, 97, 30), linear(ctx, -97, -20, 97, 20, c.cream, c.cream, c['cream-dk']), 2.4);
      ink(ctx, oval(0, 0, 88, 26), 1.2, alpha(c['gold-dk'], 0.7));
      ctx.fillStyle = linear(ctx, -50, 0, 50, 0, alpha(c.red, 0.9), alpha(c['red-dk'], 0.9));
      ctx.fill(oval(0, 0, 42, 12.5));
      ink(ctx, oval(0, 0, 34, 10), 1.6, c['gold-lt']);
      ink(ctx, oval(0, 0, 52, 15.5), 2.2, alpha(c.red, 0.75));
      // Drumsticks, resting where the drummer left them.
      for (const [x0, y0, x1, y1] of [[-66, 9, 74, -30], [44, 14, -58, -34]]) {
        ctx.save();
        ctx.translate(0, 5);
        ink(ctx, poly([[x0, y0], [x1, y1 + 14]], false), 7, alpha(c.shadow, 0.28));
        ctx.restore();
        ink(ctx, poly([[x0, y0], [x1, y1]], false), 9.5);
        ink(ctx, poly([[x0, y0], [x1, y1]], false), 6.2, c['gold-dk']);
        ink(ctx, poly([[x0, y0 - 1.4], [x1, y1 - 1.4]], false), 2.2, c['gold-lt']);
        const [gx, gy] = [lerp(x0, x1, 0.8), lerp(y0, y1, 0.8)];
        ink(ctx, poly([[gx, gy], [x1, y1]], false), 7.4, c.red);
        const d = Math.sign(x1 - x0);
        const tail = ribbon([[x1, y1], [x1 + d * 13, y1 + 5], [x1 + d * 12, y1 + 20], [x1 + d * 22, y1 + 32]], [3, 7, 8, 10]);
        piece(ctx, tail, linear(ctx, x1, 0, x1 + d * 20, 0, c['red-lt'], c['red-dk']), 1.6);
        piece(ctx, oval(x0, y0, 6.6, 5.4), lit(ctx, x0, y0, 6, c['gold-lt'], c.gold, c['gold-dk'], -1), 1.6);
      }
      // Cymbals: one lying on the stones, one leaning on it.
      cymbal(ctx, -168, 146, 56, 17, 0);
      cymbal(ctx, -134, 112, 27, 50, 0.34);
      ctx.restore();
    }
    function cymbal(ctx, x, y, rx, ry, turn) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.fillStyle = alpha(c.shadow, 0.35);
      ctx.fill(oval(5, 7, rx * 1.02, ry * 1.02));
      piece(ctx, oval(1.5, 3, rx, ry), c['gold-dk'], 1.8);
      const sheen = ctx.createConicGradient(-0.6, 0, 0);
      [c.gold, c['gold-lt'], c.cream, c.gold, c['gold-dk'], c.gold, c['gold-lt'], c.gold, c['gold-dk'], c.gold].forEach((color, i, all) => sheen.addColorStop(i / (all.length - 1), color));
      ctx.save();
      ctx.scale(1, ry / rx); // Keep the sheen on the disc, not on the screen.
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
      ink(ctx, oval(0, 0, rx, ry), 1.8);
      for (const k of [0.9, 0.78, 0.66, 0.54]) ink(ctx, oval(0, 0, rx * k, ry * k), 0.8, alpha(c['gold-dk'], 0.6));
      const [ux, uy] = [ry > rx ? 5 : 0, ry > rx ? 0 : -5];
      piece(ctx, oval(ux * 0.5, uy * 0.5, rx * 0.37, ry * 0.4), lit(ctx, 0, uy, max(rx, ry) * 0.4, c.cream, c.gold, c['gold-dk'], -1), 1.5);
      const knot = [ux * 1.8, uy * 1.8];
      for (const [dx, dy] of [[-22, 20], [16, 26]]) {
        const silk = ribbon([knot, [knot[0] + dx * 0.7, knot[1] + dy * 0.1], [knot[0] + dx * 0.8, knot[1] + dy * 0.7], [knot[0] + dx * 1.3, knot[1] + dy]], [3, 7, 7, 10]);
        piece(ctx, silk, linear(ctx, knot[0], knot[1], knot[0] + dx, knot[1] + dy, c['red-lt'], c.red, c['red-dk']), 1.4);
      }
      piece(ctx, oval(...knot, 5, 4.4), c.red, 1.4);
      ctx.restore();
    }

    /* ---------- Lion ---------- */
    // Drawn in a 440 x 820 column facing right; see `lion` in resize().

    const SPINE = along(smooth([[262, 212], [196, 232], [136, 282], [92, 352], [66, 430], [58, 506]]));
    const HEM = along(smooth([[338, 446], [288, 468], [236, 488], [186, 522], [142, 560], [84, 580]]));
    // Cloth coordinates: t from neck to rump, b from spine to hem.
    function cloth(t, b) {
      const [x0, y0] = SPINE(t);
      const [x1, y1] = HEM(t);
      const belly = sin(PI * clamp(b)) * 17;
      return [lerp(x0, x1, b) - belly, lerp(y0, y1, b) + belly * 0.15];
    }
    const BANDS = 7;
    function paintBand(ctx, i) {
      const t0 = max(0, i / BANDS - 0.05);
      const t1 = (i + 1) / BANDS;
      const kind = i % 3;
      const [base, light, dark] = [['red', 'red-lt', 'red-dk'], ['gold', 'gold-lt', 'gold-dk'], ['teal', 'teal-lt', 'teal-dk']][kind].map(name => c[name]);
      const edge = (t, from = 0, to = 1, n = 18) => Array.from({ length: n + 1 }, (_, k) => cloth(t, lerp(from, to, k / n)));
      const across = (b, from = t0, to = t1, n = 10) => Array.from({ length: n + 1 }, (_, k) => cloth(lerp(from, to, k / n), b));

      // Mane along the back.
      fur(ctx, across(0.015, t1, t0), { n: 4, len: 21, lean: -0.55, seed: 11 + i }, c['gold-dk'], kind === 1 ? c['red-lt'] : c['gold-lt']);
      // Two ruffled skirts under the hem.
      const skirt = (b, drop, bumps, fill, seed) => {
        const line = across(b);
        const at = along(line);
        const path = new Path2D();
        path.moveTo(...line[0]);
        for (let k = 0; k < bumps; k++) {
          const [ax, ay] = at(k / bumps);
          const [bx, by] = at((k + 1) / bumps);
          path.bezierCurveTo(ax + 1, ay + drop * 1.25, bx - 1, by + drop * 1.25, bx, by + drop * 0.55);
        }
        path.lineTo(...line.at(-1));
        piece(ctx, path, fill, 1.6);
        const folds = new Path2D();
        for (let k = 1; k < bumps; k++) {
          const [ax, ay] = at(k / bumps);
          folds.moveTo(ax, ay);
          folds.lineTo(ax, ay + drop * 0.55);
        }
        ink(ctx, folds, 1.1, alpha(c.ink, 0.6));
      };
      const [hx, hy] = cloth((t0 + t1) / 2, 1);
      fur(ctx, across(0.99, t0, t1).reverse().map(([x, y]) => [x, y + 16]), { n: 4, len: 18, lean: 0.1, seed: 31 + i });
      skirt(0.965, 25, 3, linear(ctx, 0, hy - 8, 0, hy + 18, kind === 2 ? c.gold : c.teal, kind === 2 ? c['gold-dk'] : c['teal-dk']), i);
      skirt(0.93, 21, 3, linear(ctx, 0, hy - 16, 0, hy + 6, kind === 0 ? c.gold : c['red-lt'], kind === 0 ? c['gold-dk'] : c['red-dk']), i);

      const [sx, sy] = cloth(t1, 0);
      const body = poly([...edge(t0), ...edge(t1).reverse()]);
      ctx.save();
      const fill = linear(ctx, sx, sy, hx, hy, light, base, base, dark);
      ctx.fillStyle = fill;
      ctx.fill(body);
      ctx.clip(body);
      if (kind === 0) {
        // Scales, each with a gold rim.
        for (let row = 13; row >= 0; row--) {
          for (let k = -1; k < 4; k++) {
            const t = lerp(t0, t1, (k + (row % 2) * 0.5) / 3);
            const b = row / 13.5;
            const p = [cloth(t, b), cloth(t + 0.2 / BANDS, b + 0.085), cloth(t + 0.35 / BANDS, b)];
            const [qx, qy] = cloth(t + 0.175 / BANDS, b + 0.125);
            const scale = new Path2D();
            scale.moveTo(...p[0]);
            scale.quadraticCurveTo(...cloth(t, b + 0.08), qx, qy);
            scale.quadraticCurveTo(...cloth(t + 0.35 / BANDS, b + 0.08), ...p[2]);
            ink(ctx, scale, 3, alpha(c.ink, 0.5));
            ink(ctx, scale, 1.6, c.gold);
          }
        }
      } else if (kind === 1) {
        // Tiger stripes.
        for (let k = 0; k < 7; k++) {
          const b = 0.07 + k * 0.135;
          const stripe = poly([cloth(t0, b), cloth(lerp(t0, t1, 0.45), b + 0.035), cloth(lerp(t0, t1, 0.95), b + 0.015), cloth(lerp(t0, t1, 0.5), b + 0.08), cloth(t0, b + 0.06)]);
          piece(ctx, stripe, k % 2 ? c.red : c['teal-dk'], 1.1);
        }
      } else {
        // Cloud scrolls and pearls.
        for (let k = 0; k < 5; k++) {
          const [x, y] = cloth(lerp(t0, t1, k % 2 ? 0.45 : 0.62), 0.1 + k * 0.19);
          curl(ctx, x, y, 12.5, 2.4 + k, k % 2 ? -1 : 1, 4.2, c.ink);
          curl(ctx, x, y, 12.5, 2.4 + k, k % 2 ? -1 : 1, 2.4, c.cream);
          const [dx, dy] = cloth(lerp(t0, t1, k % 2 ? 0.68 : 0.36), 0.195 + k * 0.19);
          piece(ctx, oval(dx, dy, 3.6), c.gold, 1.1);
        }
      }
      // Folds, and the shadow of the band in front.
      const front = poly(edge(t0 + 0.05 * (i > 0)), false);
      for (const width of [44, 30, 17]) ink(ctx, front, width, alpha(c['red-dk'], 0.2));
      ink(ctx, front, 9, alpha(c.ink, 0.3));
      const low = linear(ctx, sx, sy, hx, hy, alpha(c['gold-lt'], 0.22), alpha(c['gold-lt'], 0), alpha(c.ink, 0), alpha(c.ink, 0.3));
      ctx.fillStyle = low;
      ctx.fill(body);
      ctx.restore();
      ink(ctx, poly(edge(t1), false), 2);
      ink(ctx, poly(across(0.99), false), 1.6);

      // Trailing edge: fur, then a braided gold cord.
      fur(ctx, edge(t1, 0.98, 0), { n: 10, len: 18, lean: -0.5, seed: 71 + i });
      const cord = poly(edge(t1), false);
      ink(ctx, cord, 7.2);
      ink(ctx, cord, 4.6, kind === 1 ? c.red : c.gold);
      ctx.setLineDash([1.5, 5]);
      ink(ctx, cord, 3, kind === 1 ? c['gold-lt'] : c.cream);
      ctx.setLineDash([]);
    }

    function paintLeg(ctx, [hip, knee, ankle], toe, far, foot = 0) {
      const [light, base, dark] = far ? [c.red, c['red-dk'], c.mouth] : [c['red-lt'], c.red, c['red-dk']];
      const shin = [lerp(knee[0], ankle[0], 0.62), lerp(knee[1], ankle[1], 0.62)];
      const [ax, ay] = ankle;
      // Shoe: gold cloud on a dark upper, cream sole.
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(foot);
      ctx.scale(toe, 1);
      piece(ctx, new Path2D('M-14 13C-14 18 -10 19 -4 19H28C35 19 36 14 34 11L-13 10Z'), c.cream, 1.7);
      piece(ctx, new Path2D('M-13 -8C-16 2 -15 8 -14 13H34C34 5 27 3 20 1C13 -1 10 -6 9 -10Z'), linear(ctx, -14, 0, 34, 0, c['teal-dk'], c.teal), 1.8);
      curl(ctx, 1, 6, 5.5, PI, 1, 1.7, c.gold);
      ctx.restore();
      const leg = ribbon([hip, knee, shin, [ax, ay - 2]], [54, 47, 40, 25]);
      piece(ctx, leg, linear(ctx, knee[0] - 26, knee[1], knee[0] + 26, knee[1] - 8, dark, base, light), 2);
      ctx.save();
      ctx.clip(leg);
      // Two gold side stripes and soft creases behind the knee.
      const seam = smooth([hip, knee, ankle]);
      ink(ctx, poly(seam, false), 9.5, alpha(c.ink, 0.75));
      ink(ctx, poly(seam, false), 6.5, far ? c['gold-dk'] : c.gold);
      ink(ctx, poly(seam, false), 1.6, far ? c.gold : c.cream);
      const d = Math.sign((hip[0] + ankle[0]) / 2 - knee[0]) || 1;
      ink(ctx, new Path2D(`M${knee[0] + d * 26} ${knee[1] - 9}Q${knee[0] + d * 11} ${knee[1] - 6} ${knee[0] + d * 7} ${knee[1] + 1}M${knee[0] + d * 26} ${knee[1] + 3}Q${knee[0] + d * 12} ${knee[1] + 2} ${knee[0] + d * 9} ${knee[1] + 7}`), 1.4, alpha(c.ink, 0.6));
      ctx.restore();
      // Rows of fur around the shin, tilted square to the leg.
      const at = along(smooth([knee, shin, ankle]));
      for (const [u, w, len] of [[0.93, 27, 11], [0.6, 41, 13], [0.26, 47, 14]]) {
        const [x, y, tx, ty] = at(u);
        const cuff = smooth([[x - ty * w / 2, y + tx * w / 2], [x + tx * 5, y + ty * 5], [x + ty * w / 2, y - tx * w / 2]]);
        fur(ctx, [...cuff].reverse(), { n: 6, len, lean: 0.2, seed: Math.round(x + y), vary: 0.25 }, c['gold-dk'], far ? c['cream-dk'] : c.cream);
        ink(ctx, poly(cuff, false), 5.4);
        ink(ctx, poly(cuff, false), 3, c.teal);
      }
    }
    function paintLegs(ctx) {
      paintLeg(ctx, [[176, 508], [196, 594], [166, 656]], 1, true);
      paintLeg(ctx, [[110, 520], [70, 596], [68, 658]], 1, false);
      paintLeg(ctx, [[240, 420], [290, 508], [270, 587]], 1, true);
      paintLeg(ctx, [[300, 410], [366, 498], [336, 566]], 1, false, 0.32);
    }

    function paintTail(ctx) {
      const line = [[72, 520], [46, 514], [33, 488], [40, 456]];
      piece(ctx, ribbon(line, [26, 20, 15, 11]), linear(ctx, 20, 0, 70, 0, c['red-dk'], c.red, c['red-lt']), 1.9);
      for (const u of [0.3, 0.55]) {
        const [x, y, tx, ty] = along(smooth(line))(u);
        ink(ctx, poly([[x + ty * 9, y - tx * 9], [x - ty * 9, y + tx * 9]], false), 4.6);
        ink(ctx, poly([[x + ty * 8, y - tx * 8], [x - ty * 8, y + tx * 8]], false), 2.4, c.gold);
      }
      const tuft = smooth([[31, 460], [27, 440], [40, 424], [53, 440], [51, 460]]);
      ctx.fillStyle = c['cream-dk'];
      ctx.fill(poly(tuft));
      fur(ctx, tuft, { n: 8, len: 20, lean: 0.3, seed: 5 }, c['gold-dk'], c['gold-lt']);
      fur(ctx, smooth([[33, 462], [34, 446], [41, 438], [48, 447], [49, 462]]), { n: 6, len: 13, lean: 0.3, seed: 6 });
    }

    /* The head, three-quarter view, around its own origin. */

    const EYES = [{ x: -19, y: -16, rx: 27, ry: 28, near: 1 }, { x: 72, y: -18, rx: 18.5, ry: 26, near: 0 }];
    function paintEar(ctx, x, y, turn, size) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(size, Math.abs(size));
      fur(ctx, smooth([[-17, 6], [-20, -20], [0, -50], [20, -20], [17, 6]]), { n: 10, len: 15, lean: 0.4, seed: 9 });
      piece(ctx, new Path2D('M-16 8C-24 -16 -14 -38 0 -50C14 -38 24 -16 16 8Z'), linear(ctx, -18, 0, 18, -20, c['red-dk'], c.red, c['red-lt']), 2);
      piece(ctx, new Path2D('M-8 6C-13 -10 -8 -24 0 -34C8 -24 13 -10 8 6Z'), linear(ctx, 0, -34, 0, 6, c['gold-lt'], c.gold), 1.5);
      ink(ctx, new Path2D('M0 -24V-2M-5 -12L0 -6L5 -12'), 1.5, c['red-dk']);
      ctx.restore();
    }
    // Behind the jaw: mane, far ear and the inside of the mouth.
    function paintHeadBack(ctx) {
      const mane = smooth([[-30, 118], [-86, 86], [-112, 30], [-106, -34], [-74, -84], [-20, -112], [40, -114], [92, -84], [116, -30], [116, 30]]);
      fringe(ctx, mane, { n: 21, len: 37, lean: -0.55, seed: 3, fill: c['gold-dk'], width: 1.7 });
      fringe(ctx, mane, { n: 19, len: 28, lean: -0.5, seed: 4, fill: c.gold, width: 1.5 });
      fur(ctx, mane, { n: 19, len: 15, lean: -0.45, seed: 7 });
      paintEar(ctx, 98, -66, 0.75, 0.72);
      const mouth = new Path2D('M-62 40C-60 92 -10 126 40 124C88 122 112 88 112 40Z');
      ctx.fillStyle = c['gold-dk'];
      ctx.fill(poly(mane)); // Nothing behind the head may show between the locks.
      piece(ctx, mouth, linear(ctx, 0, 40, 0, 120, c.ink, c.mouth), 2);
    }
    function paintJaw(ctx) {
      // Beard: three lengths of fur below the lip.
      const chin = smooth([[106, 84], [82, 112], [38, 122], [-8, 114], [-44, 84]]);
      const beard = k => u => k * (0.55 + 0.75 * sin(PI * u) ** 1.3);
      fringe(ctx, chin, { n: 15, len: beard(66), lean: 0.12, seed: 21, fill: c['gold-dk'], width: 1.6 });
      fringe(ctx, chin, { n: 14, len: beard(54), lean: 0.1, seed: 22, fill: c['cream-dk'], width: 1.5 });
      fringe(ctx, chin, { n: 13, len: beard(41), lean: 0.08, seed: 23, fill: c.cream, width: 1.5 });
      const jaw = new Path2D('M-52 72C-44 112 0 126 38 124C80 122 106 104 110 70C96 82 70 86 34 86C-4 86 -36 82 -52 72Z');
      // Tongue first, so the lip overlaps it.
      piece(ctx, new Path2D('M-30 92C-32 64 10 57 38 59C72 57 104 62 100 92Z'), linear(ctx, 0, 58, 0, 92, c['red-lt'], c.red), 1.8);
      ink(ctx, new Path2D('M36 64Q33 76 34 86'), 1.6, c['red-dk']);
      const teeth = new Path2D();
      for (let i = 0; i < 9; i++) {
        const x = lerp(-30, 94, i / 8);
        teeth.roundRect(x - 6, 76 + 9 * sin(PI * i / 8) - 4, 12, 15, 4);
      }
      piece(ctx, teeth, c.cream, 1.4);
      piece(ctx, jaw, linear(ctx, 20, 76, -10, 128, c['red-lt'], c.red, c['red-dk']), 2.2);
      ink(ctx, new Path2D('M-42 84C-26 96 4 98 34 98C68 98 90 94 102 82'), 5.6);
      ink(ctx, new Path2D('M-42 84C-26 96 4 98 34 98C68 98 90 94 102 82'), 3.2, c.gold);
      for (const [x, y, r, f] of [[8, 110, 7, 1], [34, 111, 6, 1], [58, 110, 7, -1]]) curl(ctx, x, y, r, PI / 2, f, 2.2, c['gold-lt']);
    }
    function paintHeadFront(ctx) {
      paintEar(ctx, -84, -66, -0.72, 0.98);
      // Shell: a high domed brow over a broad muzzle.
      const shell = new Path2D('M-98 34C-114 -24 -92 -78 -52 -102C-18 -122 58 -124 88 -94C118 -66 124 -14 116 30C118 48 108 60 92 58C70 48 40 48 18 56C-14 68 -50 74 -74 64C-88 58 -96 48 -98 34Z');
      piece(ctx, shell, lit(ctx, 6, -26, 128, c['red-lt'], c.red, c['red-dk']), 2.6);
      ctx.save();
      ctx.clip(shell);
      // Flames sweeping back over the temple.
      for (const [y, k] of [[34, 1], [4, 0.92], [-24, 0.8]]) {
        const flame = new Path2D(`M-124 ${y}C-104 ${y + 2 * k} -84 ${y - 6 * k} -66 ${y - 34 * k}C-68 ${y - 14 * k} -74 ${y + 4 * k} -90 ${y + 16 * k}L-124 ${y + 20 * k}Z`);
        ink(ctx, flame, 7.5);
        ink(ctx, flame, 4.5, c['gold-lt']);
        piece(ctx, flame, linear(ctx, -120, 0, -66, 0, c['teal-dk'], c.teal, c['teal-lt']), 1.4);
      }
      // Pearls along the crown.
      const crown = along(smooth([[-86, -44], [-70, -76], [-44, -95], [-8, -104], [32, -108], [66, -101], [92, -80], [108, -48]]));
      for (let i = 0; i < 17; i++) {
        const [x, y] = crown(i / 16);
        piece(ctx, oval(x, y, 3.7), i % 2 ? c['gold-lt'] : c['teal-lt'], 1.3);
      }
      // Petals under the eyes.
      for (const { x, y, rx, ry } of EYES) {
        for (let i = 0; i < 11; i++) {
          const a = lerp(-0.28, PI + 0.28, i / 10);
          piece(ctx, oval(x + cos(a) * (rx + 9), y + 1 + sin(a) * (ry + 9), 7.4 * (rx / ry) ** 0.6, 7.4), i % 2 ? c['red-lt'] : c.cream, 1.4);
        }
      }
      // Forehead: a gold-rimmed teal leaf from the brows to the horn.
      const leaf = new Path2D('M31 -30C10 -44 2 -72 14 -98C22 -108 44 -110 52 -98C66 -74 56 -44 31 -30Z');
      ink(ctx, leaf, 10);
      ink(ctx, leaf, 6.5, c.gold);
      piece(ctx, leaf, linear(ctx, 0, -110, 0, -30, c['teal-lt'], c.teal, c['teal-dk']), 1.8);
      for (const f of [-1, 1]) {
        curl(ctx, 33 + f * 42, -82, 11 - f * 2, f > 0 ? PI : 0, f, 4.8, c.ink);
        curl(ctx, 33 + f * 42, -82, 11 - f * 2, f > 0 ? PI : 0, f, 2.6, c['gold-lt']);
      }
      ctx.fillStyle = linear(ctx, -100, 60, -20, -20, alpha(c.ink, 0.36), alpha(c.ink, 0));
      ctx.fill(shell);
      ctx.restore();

      // Cheek: a pearl in a wheel of petals.
      const cheek = (x, y, k, r) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(k, 1);
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * TAU;
          piece(ctx, oval(cos(a) * r * 0.86, sin(a) * r * 0.86, r * 0.32), c.gold, 1.3);
        }
        piece(ctx, oval(0, 0, r * 0.9), lit(ctx, 0, 0, r * 0.9, c['teal-lt'], c.teal, c['teal-dk']), 1.7);
        curl(ctx, 0, 0, r * 0.62, 2.2, 1, 3, c.cream);
        ctx.restore();
      };
      cheek(-60, 40, 0.94, 18);
      cheek(105, 24, 0.42, 16);

      // Horn on a collar of fur.
      const horn = ribbon([[33, -98], [30, -124], [16, -146], [22, -170]], [37, 34, 25, 3]);
      piece(ctx, horn, linear(ctx, 8, -130, 48, -126, c['gold-dk'], c.gold, c['gold-lt']), 2.3);
      ctx.save();
      ctx.clip(horn);
      for (const [y, tilt] of [[-116, 2], [-129, 6], [-141, 9], [-152, 9]]) {
        const ridge = new Path2D(`M4 ${y + tilt}Q28 ${y + 12} 54 ${y - tilt}`);
        ink(ctx, ridge, 5, alpha(c.ink, 0.8));
        ink(ctx, ridge, 2.6, c.red);
      }
      ctx.restore();
      const collar = smooth([[4, -99], [32, -95], [60, -99]]);
      fur(ctx, collar, { n: 6, len: 18, lean: 0.12, seed: 14 });
      fur(ctx, [...collar].reverse(), { n: 6, len: 11, lean: 0.12, seed: 15 });
      ink(ctx, poly(collar, false), 6);
      ink(ctx, poly(collar, false), 3.4, c.teal);

      // Eyeballs; the lids are drawn live.
      for (const { x, y, rx, ry, near } of EYES) {
        piece(ctx, oval(x, y + 1, rx + 8, ry + 8), lit(ctx, x, y, ry + 8, c['gold-lt'], c.gold, c['gold-dk']), 2.2);
        piece(ctx, oval(x, y, rx + 3.4, ry + 3.4), c['teal-dk'], 1.4);
        piece(ctx, oval(x, y, rx, ry), lit(ctx, x, y, ry * 1.2, '#ffffff', c.cream, c['cream-dk']), 1.6);
        const px = x + rx * 0.2; // Looking up at the greens.
        const py = y - 1;
        const k = near ? 1 : 0.72;
        piece(ctx, oval(px, py, 17.5 * k, 18), linear(ctx, 0, py - 18, 0, py + 18, c['red-dk'], c['red-lt'], c.gold), 1.6);
        ctx.fillStyle = c.ink;
        ctx.fill(oval(px + k, py, 11.5 * k, 12.5));
        ctx.fillStyle = '#ffffff';
        ctx.fill(oval(px + 6 * k, py - 6, 4.8 * k, 5.4));
        ctx.fill(oval(px - 5.5 * k, py + 7, 2.2 * k, 2.4));
      }

      // Muzzle: upper lip with a fur moustache, then the three-lobed nose.
      const lip = [[-80, 58], [-52, 68], [-14, 60], [18, 49], [50, 44], [84, 49], [112, 52]];
      fur(ctx, smooth(lip).reverse(), { n: 14, len: 17, lean: 0.3, seed: 41 });
      const lipLine = poly(smooth(lip), false);
      ink(ctx, lipLine, 12.5);
      ink(ctx, lipLine, 9, c.teal);
      ink(ctx, lipLine, 3, c['gold-lt']);
      for (const [x, y, rx, ry] of [[24, 27, 16, 13], [78, 27, 12, 12], [52, 20, 21, 18]]) piece(ctx, oval(x, y, rx, ry), lit(ctx, x, y, rx, c['gold-lt'], c.gold, c['gold-dk']), 2);
      for (const [x, rx] of [[21, 6], [80, 4.4]]) {
        ctx.fillStyle = c.ink;
        ctx.fill(oval(x, 33, rx, 3.8));
      }
      ink(ctx, new Path2D('M38 10Q52 2 66 11M41 17Q52 10 63 18'), 2, c.red);
      ctx.fillStyle = alpha('#ffffff', 0.85);
      ctx.fill(oval(60, 9, 5.5, 3, 0.4));

      // Brows: big swept fans of fur over each eye.
      const near = smooth([[-60, -8], [-58, -36], [-36, -55], [-6, -52], [15, -34]]);
      const far = smooth([[48, -38], [60, -56], [78, -58], [94, -44], [99, -20]]);
      for (const [line, n, k, seed] of [[far, 6, 0.82, 61], [near, 8, 1, 62]]) {
        const lean = line === near ? -0.55 : 0.55;
        const reach = u => 1 - 0.62 * clamp((line === near ? u : 1 - u) * 2.4 - 1.4); // Shorter beside the mirror.
        fringe(ctx, line, { n, len: u => 38 * k * reach(u), lean, seed: seed + 5, fill: c['gold-dk'], width: 1.5, vary: 0.2 });
        fur(ctx, line, { n: n + 1, len: u => 26 * k * reach(u), lean, seed, vary: 0.2 });
        ink(ctx, poly(line, false), 6.6);
        ink(ctx, poly(line, false), 3.6, c.teal);
      }
      // The mirror that scares off evil spirits.
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * TAU;
        piece(ctx, oval(32 + cos(a) * 17, -71 + sin(a) * 18.5, 5.6), i % 2 ? c.gold : c['red-lt'], 1.2);
      }
      piece(ctx, oval(32, -71, 15.5, 17), c.gold, 1.7);
      piece(ctx, oval(32, -71, 11.5, 13), linear(ctx, 22, -59, 42, -83, c['teal-lt'], c.cream, '#ffffff'), 1.4);
      ink(ctx, new Path2D('M25 -68L33 -80M29 -64L39 -78'), 2, '#ffffff');

      // Whisker fur sweeping back from the cheek.
      const side = smooth([[-54, 74], [-84, 62], [-100, 34], [-102, 4]]);
      fringe(ctx, side, { n: 7, len: 40, lean: -0.6, seed: 81, fill: c['gold-dk'], width: 1.6 });
      fur(ctx, side, { n: 7, len: 26, lean: -0.55, seed: 82 });
    }
    function paintPompom(ctx) {
      const ring = r => Array.from({ length: 25 }, (_, i) => [cos(i / 24 * TAU) * r, sin(i / 24 * TAU) * r]);
      fringe(ctx, ring(10), { n: 15, len: 6.5, lean: 0.4, seed: 91, fill: c.red, width: 1.4 });
      ctx.fillStyle = lit(ctx, 0, 0, 13, c['gold-lt'], c['red-lt'], alpha(c['red-lt'], 0));
      ctx.fill(oval(0, 0, 13));
      fringe(ctx, ring(4), { n: 9, len: 6, lean: 0.4, seed: 92, fill: c['red-lt'], width: 0.9, strand: false });
    }

    function drawLids(ctx, shut) {
      for (const { x, y, rx, ry, near } of EYES) {
        const edge = lerp(-ry * 0.56, ry * 0.62, shut);
        const half = rx * Math.sqrt(max(0.05, 1 - (edge / ry) ** 2));
        const bow = lerp(-5, 9, shut);
        ctx.fillStyle = c['red-lt'];
        ctx.beginPath();
        ctx.ellipse(x, y, rx + 0.6, ry + 0.6, 0, Math.asin(clamp(edge / ry, -0.98, 0.98)), PI - Math.asin(clamp(edge / ry, -0.98, 0.98)), true);
        ctx.quadraticCurveTo(x, y + edge + bow, x + half, y + edge);
        ctx.fill();
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - half - 1.5, y + edge);
        ctx.quadraticCurveTo(x, y + edge + bow, x + half + 1.5, y + edge);
        ctx.stroke();
        // Lashes, swept up when open and down when shut.
        ctx.lineWidth = near ? 2.4 : 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const u = (i + 0.35) / 5.7 * 2 - 1;
          const lx = x + u * half;
          const ly = y + edge + bow * 0.5 * (1 - u * u);
          const L = (near ? 13 : 10) * (0.8 + 0.3 * Math.abs(u));
          const up = lerp(-0.95, 0.9, shut);
          ctx.moveTo(lx, ly);
          ctx.quadraticCurveTo(lx + u * L * 0.35, ly + up * L * 0.75, lx + (u * 0.95) * L, ly + up * L);
        }
        ctx.stroke();
      }
    }

    /* ---------- Rope, greens, firecrackers ---------- */

    // Greens hung for the lion: a head of lettuce, ribbon and a red envelope.
    function paintGreens(ctx) {
      ink(ctx, poly([[0, -6], [0, 26]], false), 2.6);
      ink(ctx, poly([[0, -6], [0, 26]], false), 1.2, c.gold);
      const leaf = (turn, w, h, tones, seed) => {
        ctx.save();
        ctx.translate(0, 26);
        ctx.rotate(turn);
        const rnd = noise(seed);
        const path = new Path2D();
        path.moveTo(-3, 0);
        const points = [];
        for (let i = 0; i <= 9; i++) {
          const a = i / 9;
          points.push([sin(lerp(-PI * 0.86, PI * 0.86, a)) * -w * (0.85 + 0.15 * rnd()), h * (0.5 - 0.5 * cos(lerp(0.25, 1.75, a) * PI)) * 1]);
        }
        points.forEach(([x, y], i) => {
          const [ox, oy] = i ? points[i - 1] : [-3, 0];
          const [mx, my] = [(x + ox) / 2, (y + oy) / 2];
          const d = hypot(x - ox, y - oy) || 1;
          path.quadraticCurveTo(mx - (y - oy) / d * -d * 0.42, my + (x - ox) / d * -d * 0.42, x, y);
        });
        path.lineTo(3, 0);
        path.closePath();
        piece(ctx, path, linear(ctx, 0, 0, 0, h, c.cream, tones[0], tones[1]), 1.7);
        const veins = new Path2D(`M0 2Q2 ${h * 0.5} 0 ${h * 0.86}M0 ${h * 0.3}L${-w * 0.45} ${h * 0.55}M0 ${h * 0.3}L${w * 0.45} ${h * 0.55}M0 ${h * 0.52}L${-w * 0.42} ${h * 0.78}M0 ${h * 0.52}L${w * 0.42} ${h * 0.78}`);
        ink(ctx, veins, 1.5, alpha(c.cream, 0.75));
        ctx.restore();
      };
      leaf(0.62, 17, 52, [c.leaf, c['leaf-dk']], 1);
      leaf(-0.62, 17, 52, [c.leaf, c['leaf-dk']], 2);
      leaf(0.3, 18, 62, [c['leaf-lt'], c.leaf], 3);
      leaf(-0.32, 18, 62, [c['leaf-lt'], c.leaf], 4);
      leaf(0, 19, 58, [c['leaf-lt'], c.leaf], 5);
      // Red envelope tied over the leaves.
      ctx.save();
      ctx.translate(2, 58);
      ctx.rotate(0.07);
      const paper = new Path2D();
      paper.roundRect(-15, 0, 30, 42, 3);
      piece(ctx, paper, linear(ctx, -15, 42, 15, 0, c['red-dk'], c.red, c['red-lt']), 1.9);
      ink(ctx, new Path2D('M-15 9Q0 19 15 9'), 1.5, c.gold);
      piece(ctx, oval(0, 25, 10), c.gold, 1.2);
      glyph(ctx, 'ji', 0, 25, 12, c['red-dk']);
      ctx.restore();
      for (const d of [-1, 1]) {
        piece(ctx, new Path2D(`M0 27C${d * 8} 12 ${d * 24} 14 ${d * 22} 26C${d * 20} 36 ${d * 8} 34 0 27Z`), linear(ctx, 0, 14, 0, 36, c['red-lt'], c['red-dk']), 1.6);
        piece(ctx, ribbon([[0, 28], [d * 12, 42], [d * 15, 60], [d * 24, 78]], [4, 7, 7, 9]), linear(ctx, 0, 30, 0, 78, c.red, c['red-dk']), 1.5);
      }
      piece(ctx, oval(0, 27, 6.5, 5.6), lit(ctx, 0, 27, 6, c['gold-lt'], c.gold, c['gold-dk']), 1.6);
    }
    const CRACKER_ROWS = 15;
    const CRACKER_STEP = 15;
    function paintCrackers(ctx) {
      ink(ctx, poly([[0, 0], [0, 40]], false), 2.4, c.ink);
      const knot = poly([[0, 8], [12, 22], [0, 36], [-12, 22]]);
      piece(ctx, knot, linear(ctx, -12, 22, 12, 22, c.gold, c['gold-lt'], c['gold-dk']), 1.8);
      ink(ctx, poly([[0, 14], [7, 22], [0, 30], [-7, 22]]), 1.6, c.red);
      ink(ctx, poly([[0, 36], [0, 44 + CRACKER_ROWS * CRACKER_STEP]], false), 3, c['gold-dk']);
      const rnd = noise(77);
      for (let i = 0; i < CRACKER_ROWS; i++) {
        for (const d of [-1, 1]) {
          ctx.save();
          ctx.translate(d * 2, 44 + i * CRACKER_STEP + (d > 0 ? 4 : 0));
          ctx.rotate(-d * (0.62 + rnd() * 0.22));
          const tube = new Path2D();
          tube.roundRect(-4.6, 0, 9.2, 23, 2);
          piece(ctx, tube, linear(ctx, -4.6, 0, 4.6, 0, c['red-dk'], c.red, c['red-lt'], c.red), 1.5);
          ctx.fillStyle = c.gold;
          ctx.fillRect(-4, 3.2, 8, 3);
          ctx.fillRect(-4, 17.4, 8, 3);
          ctx.restore();
        }
      }
    }

    function ropePoint(u) {
      const y0 = place.ropeY;
      // Two spans, pulled down where the greens hang.
      const g = place.greens ? place.greens.u : 0.5;
      const [a, b] = u < g ? [0, g] : [g, 1];
      const q = (u - a) / (b - a);
      const low = place.greens ? 24 * s : 34 * s;
      const sag = 4 * q * (1 - q) * (b - a) * 40 * s;
      return [u * W, y0 + (u < g ? q : 1 - q) * low + sag];
    }

    function paintArt() {
      art = {};
      if (s) {
        art.bands = Array.from({ length: BANDS }, (_, i) => {
          const corners = [cloth(max(0, i / BANDS - 0.05), 0), cloth((i + 1) / BANDS, 0), cloth(max(0, i / BANDS - 0.05), 1), cloth((i + 1) / BANDS, 1)];
          const x = min(...corners.map(p => p[0])) - 48;
          const y = min(...corners.map(p => p[1])) - 38;
          return sheet(x, y, max(...corners.map(p => p[0])) + 22 - x, max(...corners.map(p => p[1])) + 50 - y, s, ctx => paintBand(ctx, i));
        });
        art.drum = sheet(-265, -230, 465, 420, s, paintDrumSet);
        art.legs = sheet(20, 400, 390, 300, s, paintLegs);
        art.tail = sheet(-12, 380, 100, 165, s, paintTail);
        art.back = sheet(-160, -170, 320, 310, s, paintHeadBack);
        art.jaw = sheet(-70, 50, 200, 160, s, paintJaw);
        art.head = sheet(-150, -185, 300, 300, s, paintHeadFront);
        art.pompom = sheet(-20, -20, 40, 40, s, paintPompom);
      }
      if (place.greens) art.greens = sheet(-50, -8, 100, 118, s, paintGreens);
      if (place.strings.length) art.crackers = sheet(-26, -2, 52, 300, s * 0.95, paintCrackers);
    }
    function arrange() {
      // Runs with the sprites: needs the final scale.
      const { box, tall, lion, rope } = place;
      place.ropeY = max(82, 88 * s);
      place.greens = null;
      place.strings = [];
      place.flags = [];
      if (tall) {
        const gx = lion.x + 478 * s;
        const gy = lion.y + 132 * s;
        place.greens = { x: gx, y: gy, u: gx / W };
        const length = (44 + CRACKER_ROWS * CRACKER_STEP) * s * 0.95;
        const right = min(W - 372 * s, W * 0.778 - 34 * s); // Clear of the shop sign.
        place.strings = [{ x: right, y: ropePoint(right / W)[1], length }];
        if (lion.x > 60 * s || lion.y < 60) place.strings.push({ x: max(30 * s, lion.x * 0.3), y: ropePoint(max(30 * s, lion.x * 0.3) / W)[1], length });
        place.flags = [
          { x: place.drum.x + 88 * s, y: H - 122 * s, height: 410, lean: 0.075, tone: 'red', trim: 'gold', text: 'shi', phase: 0 },
          { x: place.drum.x + 30 * s, y: H - 122 * s, height: 270, lean: -0.015, tone: 'teal', trim: 'gold-lt', text: 'chun', phase: 1.7 },
        ];
      }
      place.pennants = [];
      if (!rope) return;
      const rnd = noise(19);
      const step = max(34, 47 * (s || 0.8));
      for (let x = step * 0.6, i = 0; x < W - step * 0.4; x += step * lerp(0.86, 1.14, rnd()), i++) {
        if ([place.greens, ...place.strings].some(item => item && Math.abs(x - item.x) < step * 0.62)) continue;
        place.pennants.push({ u: x / W, lantern: i % 6 === 3 && Math.abs(x - W / 2) > 40, size: lerp(0.86, 1.14, rnd()) * max(0.62, s || 0.7), tone: ['red', 'gold', 'teal', 'cream', 'red', 'teal', 'gold'][i % 7], phase: rnd() * TAU });
      }
      // The rope lantern is one sprite, glow included.
      place.lamp = sheet(-60, -42, 120, 124, max(0.62, s || 0.7), ctx => lantern(ctx, 0, 0, 13));
    }

    /* ---------- Frame ---------- */

    function drawRope(ctx, t) {
      if (!place.rope) return;
      ctx.save();
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = max(1.2, 2 * s);
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) ctx.lineTo(...ropePoint(i / 60));
      ctx.stroke();
      for (const flag of place.pennants) {
        const [x, y] = ropePoint(flag.u);
        const swing = 0.09 * sin(t * 1.3 + flag.phase) + 0.05 * sin(t * 0.7 + flag.u * 9);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(flag.size, flag.size);
        if (flag.lantern) {
          ctx.rotate(swing * 0.6);
          stamp(ctx, place.lamp);
        } else {
          ctx.transform(1, 0, swing * 1.6, 1, 0, 0);
          const wave = 3 * sin(t * 1.9 + flag.phase);
          ctx.beginPath();
          ctx.moveTo(-15, 0);
          ctx.quadraticCurveTo(-9 + wave, 19, 0, 37);
          ctx.quadraticCurveTo(9 + wave, 19, 15, 0);
          ctx.closePath();
          ctx.fillStyle = c[flag.tone];
          ctx.fill();
          ctx.strokeStyle = c.ink;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // Shaded fold.
          ctx.beginPath();
          ctx.moveTo(3, 0);
          ctx.quadraticCurveTo(4 + wave, 19, 0, 36);
          ctx.quadraticCurveTo(9 + wave, 19, 15, 0);
          ctx.fillStyle = alpha(c.ink, 0.16);
          ctx.fill();
          ctx.strokeStyle = flag.tone === 'gold' || flag.tone === 'cream' ? c.red : c['gold-lt'];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-9, 5);
          ctx.lineTo(9, 5);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }
    // Troupe flags: long triangles with a toothed border. The poles stand behind the drum.
    function drawFlag(ctx, { x, y, height, lean, tone, trim, text, phase }, t, part) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.rotate(lean);
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -height);
      ctx.stroke();
      ctx.strokeStyle = c['gold-dk'];
      ctx.lineWidth = 4;
      ctx.stroke();
      const [w, h] = [168 * part, 128];
      const lift = u => sin(t * 1.7 + phase - u * 4.2) * 11 * u + 16 * u * u;
      // A point on the cloth: u runs from pole to tip, side is -1 (top) or 1 (bottom).
      const at = (u, side, inset = 0) => [-w * u, -height + 8 + h * (0.5 + 0.12 * u) + side * max(0, h / 2 * (1 - u) - inset * (1 - u * 0.4)) + lift(u)];
      const shape = (from, to, inset) => {
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) ctx.lineTo(...at(lerp(from, to, i / 12), -1, inset));
        for (let i = 12; i >= 0; i--) ctx.lineTo(...at(lerp(from, to, i / 12), 1, inset));
        ctx.closePath();
      };
      // Teeth along both edges, behind the cloth.
      ctx.fillStyle = c[trim];
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const low of [0, 1]) {
        for (let i = 0; i < 9; i++) {
          const [ax, ay] = at(i / 9, low * 2 - 1);
          const [bx, by] = at((i + 1) / 9, low * 2 - 1);
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(ax - 4, ay + (low ? 13 : -9), (ax + bx) / 2 - 9, (ay + by) / 2 + (low ? 15 : -13));
          ctx.quadraticCurveTo(bx + 4, by + (low ? 5 : -4), bx, by);
        }
      }
      ctx.fill();
      ctx.stroke();
      const fill = ctx.createLinearGradient(0, 0, -168, 0);
      for (let i = 0; i <= 8; i++) fill.addColorStop(i / 8, cos(t * 1.7 + phase - i / 8 * 4.2) > 0.25 ? c[tone] : cos(t * 1.7 + phase - i / 8 * 4.2) < -0.5 ? c[`${tone}-dk`] : c[tone]);
      ctx.fillStyle = fill;
      shape(0, 1, 0);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = c['gold-lt'];
      shape(0.04, 0.76, 10);
      ctx.stroke();
      if (part > 0.6) {
        const cy = -height + 8 + h * 0.5 + lift(0.26);
        ctx.fillStyle = c.gold;
        ctx.beginPath();
        ctx.arc(-46, cy, 21, 0, TAU);
        ctx.fill();
        glyph(ctx, text, -46, cy, 26, c['red-dk']);
      }
      ctx.fillStyle = c.gold;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -height - 24);
      ctx.quadraticCurveTo(10, -height - 8, 0, -height);
      ctx.quadraticCurveTo(-10, -height - 8, 0, -height - 24);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // The lion lands on its poles while the page unrolls: progress 0..1.
    function drawLion(ctx, t, dt, part) {
      if (!s) return;
      const breath = sin(t * 1.5);
      const leap = 1 - part;
      ctx.save();
      ctx.translate(place.lion.x - leap * 40 * s, place.lion.y - (leap * 70 + 0.6 * breath) * s);
      ctx.scale(s, s);
      const at = (image, x, y, px, py, turn) => {
        ctx.save();
        ctx.translate(px + x, py + y);
        ctx.rotate(turn);
        ctx.translate(-px, -py);
        stamp(ctx, image);
        ctx.restore();
      };
      at(art.tail, 0, 0, 66, 518, 0.13 * sin(t * 2.3) + 0.05 * sin(t * 3.7));
      stamp(ctx, art.legs);
      for (let i = BANDS - 1; i >= 0; i--) {
        const wave = t * 2 - i * 0.75;
        const [x, y] = SPINE((i + 0.5) / BANDS);
        at(art.bands[i], 1.4 * sin(wave), 1.9 * cos(wave), x, y, 0.012 * sin(wave + 0.8));
      }
      // Head: a slow sway with a livelier nod every few seconds.
      const nod = max(0, sin(t * 0.52)) ** 6 * sin(t * 5.2);
      const turn = -0.16 + 0.04 * sin(t * 0.95) + 0.03 * nod - leap * 0.2;
      const mouth = max(0, sin(t * 0.8 + 1)) ** 3 * 9 + 2.4 * nod;
      ctx.translate(292 + 2.5 * sin(t * 0.95), 250 + 2.4 * cos(t * 0.95) - 2 * nod);
      ctx.rotate(turn);
      stamp(ctx, art.back);
      ctx.save();
      ctx.translate(0, -7 + mouth);
      stamp(ctx, art.jaw);
      ctx.restore();
      stamp(ctx, art.head);
      const beat = t % 4.6; // A still picture never catches it mid-blink.
      const shut = !dt ? 0 : max(clamp(1 - Math.abs(beat - 0.2) / 0.13), clamp(1 - Math.abs(beat - 0.52) / 0.13));
      drawLids(ctx, shut);
      // Pompoms bob on springs.
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 2;
      for (const [x, y, dx, dy, size, phase] of [[-46, -92, -13, -27, 1, 0], [82, -92, 11, -24, 0.86, 1.4]]) {
        const bx = x + dx + 3.4 * sin(t * 3.1 + phase) + turn * 8;
        const by = y + dy + 1.6 * sin(t * 4.3 + phase);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + dx * 0.1, y + dy * 0.7, bx, by);
        ctx.stroke();
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(size, size);
        stamp(ctx, art.pompom);
        ctx.restore();
      }
      ctx.restore();
    }

    function drawHanging(ctx, image, x, y, turn, scale, part = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(scale, scale);
      if (part < 1) { // Rolls down.
        ctx.beginPath();
        ctx.rect(image.x, image.y, image.width, image.height * part);
        ctx.clip();
      }
      stamp(ctx, image);
      ctx.restore();
    }
    const swingOf = (string, t) => 0.035 * sin(t * 1.1 + string.x);
    function tipOf(string, t) {
      const a = swingOf(string, t);
      return [string.x - sin(a) * string.length, string.y + cos(a) * string.length];
    }
    function star(ctx, x, y, r, turn, points = 9) {
      ctx.moveTo(x + cos(turn) * r, y + sin(turn) * r);
      for (let i = 1; i < points * 2; i++) {
        const a = turn + i / points * PI;
        const q = i % 2 ? r * 0.42 : r * (i % 4 ? 0.8 : 1);
        ctx.lineTo(x + cos(a) * q, y + sin(a) * q);
      }
      ctx.closePath();
    }
    function pop(string, t) {
      const [x, y] = tipOf(string, t);
      flashes.push({ x: x + (random() - 0.5) * 16 * s, y: y + (random() - 0.2) * 14 * s, age: 0, turn: random() * TAU, r: lerp(15, 25, random()) * s });
      for (let i = 0; i < 13; i++) {
        const a = random() * TAU;
        const v = lerp(50, 190, random()) * s;
        const paper = i > 7;
        sparks.push({ x, y, vx: cos(a) * v * (paper ? 0.5 : 1), vy: sin(a) * v * (paper ? 0.5 : 1) - 40 * s, age: 0, life: paper ? lerp(1.3, 2.2, random()) : lerp(0.35, 0.8, random()), paper, spin: random() * 6 });
      }
    }
    function drawPops(ctx, dt) {
      ctx.lineCap = 'round';
      for (const flash of flashes) {
        flash.age += dt;
        const q = clamp(flash.age / 0.24);
        const r = flash.r * (0.55 + 0.6 * q);
        ctx.globalAlpha = 1 - q * q;
        if (night) glow(ctx, flash.x, flash.y, r * 4, c.light, 0.5 * (1 - q));
        for (const [k, color] of [[1, c['red-lt']], [0.74, c.gold], [0.45, c.cream]]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          star(ctx, flash.x, flash.y, r * k, flash.turn);
          ctx.fill();
        }
      }
      for (const p of sparks) {
        p.age += dt;
        const drag = Math.exp(-(p.paper ? 2.6 : 2) * dt);
        p.vx *= drag;
        p.vy = p.vy * drag + (p.paper ? 95 : 150) * s * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const left = clamp(1 - p.age / p.life);
        ctx.globalAlpha = min(1, left * 2);
        if (p.paper) {
          ctx.fillStyle = p.spin > 2 ? c.red : c['red-lt'];
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, 3.6 * s, max(0.4, 2.4 * Math.abs(cos(p.age * 5 + p.spin))) * s, p.spin, 0, TAU);
          ctx.fill();
        } else {
          ctx.strokeStyle = p.spin > 3 ? c['gold-lt'] : c.gold;
          ctx.lineWidth = 2 * s;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.055, p.y - p.vy * 0.055);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      flashes = flashes.filter(flash => flash.age < 0.24);
      sparks = sparks.filter(p => p.age < p.life);
    }
    function drawPapers(ctx, t, dt) {
      for (const tone of ['red', 'red-lt', 'gold']) {
        ctx.fillStyle = c[tone];
        ctx.beginPath();
        for (const p of papers) {
          if (p.tone !== tone) continue;
          p.y += p.fall * dt;
          if (p.y > H + 12) p.y = -12;
          const x = p.x + p.sway * sin(t * p.rate + p.phase);
          // Tumbling: the short side opens and closes as the scrap turns.
          const a = t * p.spin * 0.5 + p.phase;
          const k = (0.25 + 0.75 * Math.abs(cos(t * p.spin + p.phase))) * p.h;
          const [ux, uy] = [cos(a) * p.w / 2, sin(a) * p.w / 2];
          const [vx, vy] = [-sin(a) * k / 2, cos(a) * k / 2];
          ctx.moveTo(x - ux - vx, p.y - uy - vy);
          ctx.quadraticCurveTo(x - vx * 2.2, p.y - vy * 2.2, x + ux - vx, p.y + uy - vy);
          ctx.lineTo(x + ux + vx, p.y + uy + vy);
          ctx.quadraticCurveTo(x, p.y, x - ux + vx, p.y - uy + vy);
          ctx.closePath();
        }
        ctx.fill();
      }
    }

    return SearcherSkins.canvasLayer({
      fps: 75, // Every frame at 60 Hz, every second one at 120 Hz.
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        if (W < 40 || H < 40) return;
        if (!town) {
          arrange();
          paintTown();
          paintArt();
        }
        const part = opened();
        ctx.drawImage(town.canvas, 0, 0, W, H);
        for (const flag of place.flags) drawFlag(ctx, flag, t, part);
        if (s) {
          ctx.save();
          ctx.translate(place.drum.x, place.drum.y);
          ctx.scale(s, s);
          stamp(ctx, art.drum);
          ctx.restore();
        }
        // The festival rope is lowered with everything on it while the page unrolls.
        const lift = (part - 1) * (place.ropeY + 90 * s);
        ctx.save();
        ctx.translate(0, lift);
        drawRope(ctx, t);
        for (const string of place.strings) drawHanging(ctx, art.crackers, string.x, string.y, swingOf(string, t), s * 0.95, part);
        ctx.restore();
        drawLion(ctx, t, dt, part);
        if (place.greens) {
          const { x, y, u } = place.greens;
          const top = ropePoint(u)[1] + lift;
          const from = lerp(top, y, part);
          ctx.strokeStyle = c.ink;
          ctx.lineWidth = 2 * s;
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x, from);
          ctx.stroke();
          drawHanging(ctx, art.greens, x, from, 0.07 * sin(t * 1.25), s);
        }
        // Firecrackers go off now and then, never in a hurry.
        if (dt && place.strings.length) {
          nextPop -= dt;
          if (nextPop <= 0 && part === 1) {
            pop(place.strings[Math.floor(random() * place.strings.length)], t);
            nextPop = random() < 0.45 ? 0.14 : lerp(0.7, 2.1, random());
          }
        } else if (!dt && part === 1 && !flashes.length) {
          place.strings.forEach(string => pop(string, t));
          sparks.forEach(p => { p.x += p.vx * 0.2; p.y += p.vy * 0.2; });
        }
        drawPops(ctx, dt);
        drawPapers(ctx, t, dt);
      },
    });
  },
});
