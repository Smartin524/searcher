"use strict";

// League of Legends Worlds 2027: the road to the final as one landscape.
// Nagoya's castle keep stands on the left, Suwon's seven-arched water gate and
// fortress wall cross the middle, and Seoul's ridges and Namsan tower rise on
// the right behind a silver cup. In front lies the battlefield: a nexus-like
// crystal, a river, and three lanes of light that converge on the cup.
//
// The sky, the land and the cup are painted once into cached canvases. Beams above the
// keep project the official Worlds emblem (icons/worlds.png) into the sky.
SearcherSkins.define('worlds', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
    const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const lerp = (a, b, t) => a + (b - a) * t;
    const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
    const rgb = (color, alpha = 1) => `rgb(${Math.round(color[0])} ${Math.round(color[1])} ${Math.round(color[2])} / ${alpha})`;
    // Seeded, so a repaint gives the same picture.
    const seeded = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
    const hash = n => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
    const noise = x => { const i = Math.floor(x); return lerp(hash(i), hash(i + 1), smooth(0, 1, x - i)); };
    const fbm = x => noise(x) * 0.52 + noise(x * 2.1 + 7) * 0.27 + noise(x * 4.3 + 3) * 0.14 + noise(x * 9.1) * 0.07;

    let W = 0;
    let H = 0;
    let c = {};
    let night = false;
    let place = {};      // Where each part of the scene stands.
    let lanes = [];
    let river = [];
    let turrets = [];
    let art = null;      // Cached canvases, or null when they need repainting.
    let emblem = null;   // The official artwork, once it has loaded.
    let emblemAt = 0;
    let pending = null;  // A new window size that has not been laid out yet.

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sky-horizon', 'glow', 'beam', 'cloud', 'cloud-shade', 'ridge-1', 'ridge-2', 'ridge-3',
        'ridge-lit', 'mist', 'ground-far', 'ground-near', 'tree-light', 'tree', 'tree-dark', 'stone-light', 'stone', 'stone-dark', 'path',
        'river-far', 'river-near', 'plaster', 'plaster-shade', 'roof-light', 'roof', 'roof-dark', 'tile-light', 'tile', 'tile-dark', 'wood',
        'window', 'gold-light', 'gold', 'gold-dark', 'silver-light', 'silver', 'silver-shade', 'silver-dark', 'core-light',
        'core', 'core-dark', 'ring', 'lane', 'mote'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--wl-${name}`).split(' ').map(Number)]));
      night = SearcherSkins.cssVar('--wl-night') === '1';
      art = null;
      puffs.clear();
    }

    // Repainting takes many frames, so while the window edge is dragged the old picture is
    // only stretched; draw() lays the scene out again once the size has settled.
    function resize(width, height) {
      if (art) pending = { width, height, at: performance.now() };
      else layout(width, height);
    }
    function layout(width, height) {
      W = width;
      H = height;
      art = null;
      pending = null;
      const box = SearcherSkins.searchBox();
      const side = W - box.right;
      // The battlefield starts below the search box, leaving a gap for the gate.
      const ground = Math.round(Math.max(H * 0.79, Math.min(box.bottom + 72, H * 0.86)));
      const depth = Math.max(1, H - ground);
      place = { box, side, ground, depth };
      // Beside the search box when there is room, otherwise a small cup below it.
      const roomy = side >= 170;
      const s = roomy ? Math.min(H * 0.006, side / 84) : Math.max(0, (H - box.bottom) / 120);
      // In a narrow window it also stays left of the skin button.
      const cupX = roomy ? box.right + side * 0.55 : Math.min(W * 0.8, W - 54 - 35 * s);
      const daisY = roomy ? Math.min(ground + depth * 0.58, H - 60 - 5 * s) : H - 7.5 * s - 3; // Clear of the skin button.
      place.cup = { s, x: cupX, y: daisY - 12 * s };
      const castle = Math.min(H * 0.0034, box.left / 112);
      place.castle = castle < 1 ? null : { s: castle, x: box.left * 0.44, y: 0 };
      const gate = Math.min((ground - box.bottom - 6) / 34, W / 420, 5);
      place.gate = { s: Math.max(0, gate), x: W * 0.5, y: ground + 2 };
      place.tower = side > 330 ? { s: Math.min(H * 0.0031, side / 130), x: box.right + side * 0.1, y: 0 } : null;
      if (place.castle) place.castle.y = wallTop(place.castle.x) - place.gate.s * 2.4;
      if (place.tower) place.tower.y = hill(place.tower.x) + 2;
      const nexusY = ground + depth * 0.6;
      const headroom = roomy ? Infinity : (nexusY - box.bottom) / 58; // The crystal must fit under the search box.
      // The emblem hangs over the keep, or in the corner beside the shortcuts when there is no
      // keep. The artwork fills three quarters of its square.
      const open = (place.castle ? place.castle.y - place.castle.s * 90 : box.top) - 44;
      const size = Math.min(open / (place.castle ? 0.86 : 0.78), place.castle ? box.left * 0.62 : W * 0.19, H * 0.27);
      place.emblem = size < 70 ? null : { size, x: place.castle?.x ?? W * 0.15, y: 44 + open * (place.castle ? 0.38 : 0.46) };
      place.nexus = { s: Math.max(0, Math.min(depth / 82, W / 520, headroom)), x: roomy ? box.left * 0.46 : W * 0.16, y: nexusY };

      // Lanes in screen space: far side, straight through, near side, like the map seen from a hill.
      const { nexus, cup } = place;
      const x0 = nexus.x + nexus.s * 13;
      const x1 = cup.x - cup.s * 27;
      const y0 = nexus.y;
      const y1 = daisY;
      const curve = (a, b, d, e) => Array.from({ length: 61 }, (_, i) => {
        const t = i / 60;
        const k = 1 - t;
        return [0, 1].map(j => k ** 3 * a[j] + 3 * k * k * t * b[j] + 3 * k * t * t * d[j] + t ** 3 * e[j]);
      });
      const far = ground + depth * 0.02;
      const near = H + depth * 0.16;
      lanes = [
        curve([x0 - 4, y0 - 4], [lerp(x0, x1, 0.1), far], [lerp(x0, x1, 0.86), far], [x1 + 10, y1 - 8]),
        curve([x0, y0], [lerp(x0, x1, 0.33), y0 - depth * 0.1], [lerp(x0, x1, 0.67), y1 + depth * 0.08], [x1, y1]),
        curve([x0 - 6, y0 + 5], [lerp(x0, x1, 0.12), near], [lerp(x0, x1, 0.86), near], [x1 + 10, y1 + 8]),
      ].map(points => {
        const path = new Path2D();
        let length = 0;
        points.forEach(([x, y], i) => {
          if (i) length += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
          path.lineTo(x, y);
        });
        return { points, path, length };
      });
      const { gate: g } = place;
      river = curve([g.x, ground - 8], [g.x + W * 0.004, ground + depth * 0.42], [g.x - W * 0.08, ground + depth * 0.5], [g.x - W * 0.015, H + 20]);
      // Turrets guard the lanes on both banks; the far ones are smaller.
      turrets = depth < 90 || W < 900 ? [] : [[0, 13, -1], [0, 45, -1], [1, 15, 1], [1, 45, 1], [2, 18, 1], [2, 43, 1]].map(([lane, i, way]) => {
        const [x, y] = lanes[lane].points[i];
        const size = scaleAt(y) * depth / 172;
        return { x, y: y + way * size * (way < 0 ? 5 : -5), s: size, blue: i < 30 };
      }).sort((a, b) => a.y - b.y);
    }
    // Size of things standing on the battlefield, by their distance.
    function scaleAt(y) {
      return lerp(0.62, 1.5, clamp((y - place.ground) / place.depth));
    }

    // ---- Drawing helpers ----

    function layer(width, height, scale, paint) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(width * scale));
      canvas.height = Math.max(1, Math.ceil(height * scale));
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      paint(ctx);
      return canvas;
    }
    function linear(ctx, x0, y0, x1, y1, stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach(([at, color, alpha]) => fill.addColorStop(at, rgb(color, alpha)));
      return fill;
    }
    function halo(ctx, x, y, radius, color, alpha, squash = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, squash);
      const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      [[0, 1], [0.2, 0.6], [0.45, 0.24], [0.72, 0.06], [1, 0]].forEach(([at, k]) => fill.addColorStop(at, rgb(color, alpha * k)));
      ctx.fillStyle = fill;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }
    // The same glow from a cached sprite. Stacking many real gradients makes their dithering
    // add up to a visible mesh; sprites stay clean.
    const puffs = new Map();
    function puff(ctx, x, y, radius, color, alpha, squash = 1) {
      const key = color.join();
      if (!puffs.has(key)) puffs.set(key, layer(256, 256, 1, sprite => halo(sprite, 128, 128, 128, color, 1)));
      ctx.globalAlpha = alpha;
      ctx.drawImage(puffs.get(key), x - radius, y - radius * squash, radius * 2, radius * 2 * squash);
      ctx.globalAlpha = 1;
    }
    function shape(ctx, points, fill) {
      ctx.beginPath();
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function line(ctx, points, color, width) {
      ctx.beginPath();
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    // Materials take a surface normal (x right, y up, z to the viewer) and return a color.
    const ramp = (low, mid, high, light) => (light < 0.5 ? mix(c[low], c[mid], light * 2) : mix(c[mid], c[high], light * 2 - 1));
    const daylight = (nx, ny, nz) => clamp(nx * 0.5 + ny * 0.62 + nz * 0.36);
    const stone = (nx, ny, nz) => ramp('stone-dark', 'stone', 'stone-light', daylight(nx, ny, nz));
    const gilt = (nx, ny, nz) => ramp('gold-dark', 'gold', 'gold-light', daylight(nx, ny, nz));

    // Faceted solid of revolution, bottom to top; `facets` is even. Each part is a cubic profile [[radius, y] x 4].
    // Every row is an ellipse; the ones above cover the backs of the ones below.
    const TILT = 0.14;
    function revolve(ctx, parts, step) {
      for (const { curve: p, material, facets } of parts) {
        const reach = Math.max(Math.abs(p[3][1] - p[0][1]), Math.abs(p[3][0] - p[0][0]) * 0.35);
        const rows = Math.max(2, Math.ceil(reach / step));
        for (let i = 0; i <= rows; i++) {
          const t = i / rows;
          const k = 1 - t;
          const at = j => k ** 3 * p[0][j] + 3 * k * k * t * p[1][j] + 3 * k * t * t * p[2][j] + t ** 3 * p[3][j];
          const slope = j => k * k * (p[1][j] - p[0][j]) + 2 * k * t * (p[2][j] - p[1][j]) + t * t * (p[3][j] - p[2][j]);
          const r = at(0);
          const y = at(1);
          const dr = slope(0);
          const du = -slope(1);
          const length = Math.hypot(dr, du) || 1;
          const out = du / length;
          const up = -dr / length;
          const fill = ctx.createLinearGradient(-r, 0, r, 0);
          const stop = (angle, normal) => fill.addColorStop(clamp((Math.sin(angle) + 1) / 2), rgb(material(Math.sin(normal) * out, up, Math.cos(normal) * out)));
          // Nearly flat facets, each with a touch of its own curve.
          const size = TAU / facets;
          for (let from = -Math.PI / 2; from < Math.PI / 2 - 1e-3; from += size) {
            const middle = from + size / 2;
            stop(from + 1e-4, middle - size * 0.15);
            stop(middle, middle);
            stop(from + size - 1e-4, middle + size * 0.15);
          }
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.ellipse(0, y, r, r * TILT, 0, 0, TAU);
          ctx.fill();
        }
      }
    }
    // Long six-sided crystal, centered on x, y.
    function crystal(ctx, x, y, w, h, alpha = 1) {
      const [top, bottom] = [y - h / 2, y + h / 2];
      const [a, b] = [y - h * 0.2, y + h * 0.12];
      const light = c['core-light'];
      const deep = c['core-dark'];
      const at = [x - w / 2, x - w * 0.16, x + w * 0.24, x + w / 2];
      const drop = [0, h * 0.035, h * 0.03, 0];
      const tones = [[0.75, 0.3, 0.12], [0.98, 0.72, 0.42], [0.5, 0.18, 0.05]];
      const tone = v => rgb(v < 0.5 ? mix(deep, c.core, v * 2) : mix(c.core, light, v * 2 - 1), alpha);
      for (let i = 0; i < 3; i++) {
        const [l, r] = [at[i], at[i + 1]];
        const [dl, dr] = [drop[i], drop[i + 1]];
        shape(ctx, [[x, top], [r, a + dr], [l, a + dl]], tone(tones[i][0]));
        const fill = ctx.createLinearGradient(0, a, 0, b);
        fill.addColorStop(0, tone(tones[i][1]));
        fill.addColorStop(1, tone(Math.min(1, tones[i][1] + 0.28)));
        shape(ctx, [[l, a + dl], [r, a + dr], [r, b + dr], [l, b + dl]], fill);
        shape(ctx, [[l, b + dl], [r, b + dr], [x, bottom]], tone(tones[i][2]));
      }
      const edge = rgb(light, 0.85 * alpha);
      const thin = Math.max(0.12, w * 0.028);
      line(ctx, [[x, top], [at[1], a + drop[1]], [at[1], b + drop[1]], [x, bottom]], edge, thin);
      line(ctx, [[at[0], a], [at[1], a + drop[1]], [at[2], a + drop[2]], [at[3], a]], edge, thin * 0.8);
      line(ctx, [[x, top], [at[2], a + drop[2]], [at[2], b + drop[2]], [x, bottom]], rgb(light, 0.4 * alpha), thin * 0.7);
    }

    // ---- Sky ----

    function paintSky(ctx) {
      const { ground, side } = place;
      const sunX = W - side * 0.88;
      ctx.fillStyle = linear(ctx, 0, 0, 0, ground, [[0, c['sky-top']], [0.42, c['sky-mid']], [0.78, c['sky-low']], [1, c['sky-horizon']]]);
      ctx.fillRect(0, 0, W, H);
      paintGlow(ctx, sunX);
      if (!night) return;
      const random = seeded(17);
      for (let i = 0; i < W * H / 6500; i++) {
        const y = random() ** 1.5 * ground * 0.75;
        ctx.fillStyle = `rgb(226 240 255 / ${lerp(0.75, 0.15, y / ground) * (0.35 + random() * 0.65)})`;
        ctx.beginPath();
        ctx.arc(random() * W, y, 0.35 + random() ** 4 * 1.1, 0, TAU);
        ctx.fill();
      }
    }
    function paintGlow(ctx, sunX) {
      const { ground, cup, castle } = place;
      halo(ctx, sunX, ground - H * 0.1, Math.max(W * 0.5, 380), c.glow, night ? 0.42 : 0.95, 0.72);
      halo(ctx, cup.x, cup.y - cup.s * 80, cup.s * 110, night ? c.core : c.glow, night ? 0.36 : 0.6);
      if (night) {
        // The city and the stadium light the haze behind the cup; lanterns warm the keep.
        halo(ctx, cup.x, ground - H * 0.08, H * 0.62, c.glow, 0.42, 0.5);
        if (castle) halo(ctx, castle.x, castle.y - castle.s * 30, castle.s * 120, c.beam, 0.2, 0.8);
      }
      // Cloud banks: heaped lobes, shaded below and lit from the glow's side, over a flat base.
      const random = seeded(41);
      const [u, ratio] = [H / 820, Math.min(2, devicePixelRatio || 1)];
      const banks = [[0.02, 0.44, 300, 1], [0.33, 0.15, 190, 0.62], [0.73, 0.21, 230, 0.7], [0.985, 0.15, 260, 0.9], [0.3, 0.52, 250, 0.75]];
      const [shade, light] = [c['cloud-shade'], c.cloud].map(color => layer(96, 96, 1, l => {
        const fill = l.createRadialGradient(48, 48, 0, 48, 48, 48);
        [[0, 1], [0.5, 0.86], [0.78, 0.4], [1, 0]].forEach(([at, k]) => fill.addColorStop(at, rgb(color, k)));
        l.fillStyle = fill;
        l.fillRect(0, 0, 96, 96);
      }));
      for (const [bx, by, long, tall] of banks) {
        const w = long * Math.max(u, W / 1800);
        const h = 74 * tall * u;
        const way = random() < 0.5 ? -1 : 1;
        const [major, minor, fall] = [-lerp(0.12, 0.34, random()), lerp(0.24, 0.46, random()), lerp(0.45, 0.8, random())];
        const lobes = Array.from({ length: 90 }, () => {
          const along = random() * 2 - 1;
          // Two heaps of unequal height on a low base give each bank its own outline.
          const heap = Math.max(Math.exp(-(((along - major) / 0.26) ** 2)), fall * Math.exp(-(((along - minor) / 0.24) ** 2)), 0.34 * (1 - along * along));
          const r = h * (0.07 + 0.2 * heap * lerp(0.6, 1.1, random()));
          return { x: w * (0.5 + way * along * 0.4), y: h - r * 0.7 - (0.76 * h * heap - r * 0.7) * random() ** 0.7, r };
        }).sort((a, b) => a.y - b.y);
        const bank = layer(w, h * 1.3, ratio, l => {
          for (const { x, y, r } of lobes) {
            l.globalAlpha = night ? 0.5 : 0.34;
            l.drawImage(shade, x - r * 1.12, y - r * 1.12, r * 2.24, r * 2.24);
            l.globalAlpha = 0.66;
            l.drawImage(light, x - r * 0.84, y - r * 1.12, r * 1.92, r * 1.92);
          }
          l.globalAlpha = 1;
          // The underside dissolves into the haze, the ends thin out.
          l.globalCompositeOperation = 'destination-out';
          l.fillStyle = linear(l, 0, h * 0.62, 0, h * 1.12, [[0, c.cloud, 0], [1, c.cloud, 1]]);
          l.fillRect(0, h * 0.62, w, h);
          l.fillStyle = linear(l, 0, 0, w, 0, [[0, c.cloud, 1], [0.24, c.cloud, 0], [0.76, c.cloud, 0], [1, c.cloud, 1]]);
          l.fillRect(0, 0, w, h * 1.3);
        });
        for (let i = 0; i < 5; i++) puff(ctx, W * bx + (i - 2) * w * 0.14, H * by + h * 0.12, w * 0.24, c.cloud, night ? 0.08 : 0.12, 0.26);
        ctx.globalAlpha = night ? 0.62 : 0.95;
        ctx.drawImage(bank, W * bx - w / 2, H * by - h * 0.8, w, h * 1.3);
        ctx.globalAlpha = 1;
      }
    }

    // ---- Land ----

    function mist(ctx, y, height, alpha) {
      ctx.fillStyle = linear(ctx, 0, y - height, 0, y + height * 0.4, [[0, c.mist, 0], [0.7, c.mist, alpha], [1, c.mist, 0]]);
      ctx.fillRect(0, y - height, W, height * 1.4);
    }
    // A range of hills. Each peak gets a lit flank on the side of the glow, bounded by a spur.
    function ridge(ctx, top, base, color, lit, sun) {
      const step = 2;
      ctx.beginPath();
      ctx.moveTo(0, base);
      for (let x = 0; x <= W + step; x += step) ctx.lineTo(x, top(x));
      ctx.lineTo(W + step, base);
      ctx.fillStyle = linear(ctx, 0, base - H * 0.24, 0, base, [[0, color], [0.55, mix(color, c.mist, 0.12)], [1, mix(color, c.mist, 0.5)]]);
      ctx.fill();
      if (!lit) return;
      ctx.save();
      ctx.clip();
      for (let x = 4; x < W; x += step) {
        const y = top(x);
        if (y > base - H * 0.11 || y > top(x - 4) || y >= top(x + 4) || y > top(x - 14) || y > top(x + 14)) continue;
        const way = x < sun ? 1 : -1;
        const fall = (base - y) * 0.8;
        const points = [];
        let reach = 0;
        while (reach < fall * 1.3 && top(x + way * (reach + 4)) >= top(x + way * reach) - 0.6) { points.push([x + way * reach, top(x + way * reach)]); reach += 4; }
        if (reach < fall * 0.25) continue; // A bump, not a peak.
        points.push([x + way * reach * 1.1, y + fall]);
        for (let i = 7; i > 0; i--) points.push([x - way * fall * (0.1 * i / 7 + 0.13 * (hash(x + i) - 0.4)), y + fall * i / 7]);
        shape(ctx, points, linear(ctx, 0, y, 0, y + fall, [[0, c['ridge-lit'], lit], [0.45, c['ridge-lit'], lit * 0.4], [1, c['ridge-lit'], 0]]));
      }
      ctx.restore();
    }

    // East Asian hipped roof with lifted corners: eave at y, ridge at y - h.
    function roof(ctx, y, half, top, h, lift, tone) {
      const outline = new Path2D();
      const mid = lerp(top, half, 0.42);
      outline.moveTo(-top, y - h);
      outline.quadraticCurveTo(-mid, y - h * 0.24, -half, y - lift);
      outline.quadraticCurveTo(-half * 0.62, y, 0, y);
      outline.quadraticCurveTo(half * 0.62, y, half, y - lift);
      outline.quadraticCurveTo(mid, y - h * 0.24, top, y - h);
      outline.closePath();
      ctx.fillStyle = linear(ctx, -half, 0, half, 0, [[0, mix(c[`${tone}-dark`], c[tone], 0.5)], [0.55, c[tone]], [1, mix(c[tone], c[`${tone}-light`], 0.75)]]);
      ctx.fill(outline);
      ctx.save();
      ctx.clip(outline);
      ctx.fillStyle = linear(ctx, 0, y - h, 0, y, [[0, c[`${tone}-light`], 0.3], [0.5, c[`${tone}-dark`], 0], [1, c[`${tone}-dark`], 0.6]]);
      ctx.fillRect(-half, y - h, half * 2, h);
      const ribs = Math.round(half * 1.1);
      for (let i = -ribs; i <= ribs; i++) {
        const f = i / ribs;
        ctx.beginPath();
        ctx.moveTo(top * f, y - h);
        ctx.quadraticCurveTo(mid * f, y - h * 0.3, half * f, y);
        ctx.strokeStyle = rgb(c[`${tone}-dark`], 0.5);
        ctx.lineWidth = 0.28;
        ctx.stroke();
      }
      ctx.restore();
      // Bright eave edge, and heavy hip ridges running to the corners.
      ctx.beginPath();
      ctx.moveTo(-half, y - lift);
      ctx.quadraticCurveTo(-half * 0.62, y, 0, y);
      ctx.quadraticCurveTo(half * 0.62, y, half, y - lift);
      ctx.strokeStyle = linear(ctx, -half, 0, half, 0, [[0, c[`${tone}-light`], 0.5], [1, mix(c[`${tone}-light`], c['gold-light'], 0.5)]]);
      ctx.lineWidth = 0.55;
      ctx.stroke();
      for (const way of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(way * top, y - h);
        ctx.quadraticCurveTo(way * mid, y - h * 0.24, way * half, y - lift);
        ctx.strokeStyle = rgb(way > 0 ? c[`${tone}-light`] : c[tone]);
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    }
    // Triangular dormer gable sitting on a roof.
    function gable(ctx, x, y, half, h, lit = false) {
      const side = [[x - half, y], [x - half * 0.42, y - h * 0.42], [x, y - h], [x + half * 0.42, y - h * 0.42], [x + half, y]];
      shape(ctx, side, linear(ctx, x - half, 0, x + half, 0, [[0, lit ? c.plaster : c['plaster-shade']], [1, c.plaster]]));
      line(ctx, [[x - half * 0.5, y - h * 0.18], [x + half * 0.5, y - h * 0.18]], rgb(c['plaster-shade']), 0.35);
      line(ctx, side, rgb(c['roof-dark']), 1.3);
      line(ctx, side.map(([a, b]) => [a, b - 0.45]), rgb(c['roof-light']), 0.5);
      ctx.fillStyle = rgb(c.gold);
      ctx.beginPath();
      ctx.arc(x, y - h * 0.62, 0.62, 0, TAU);
      ctx.fill();
    }
    // Golden dolphin-fish of the castle's ridge: head down, tail up.
    const FISH = new Path2D('M-2.6 0 C-3.2 -1 -2.9 -2.2 -1.9 -2.9 C-.2 -3.8 .9 -4.6 .9 -6 C.6 -7.2 -.3 -8 -1.5 -8.3 C-.5 -8.7 .6 -8.6 1.3 -8 C1.5 -9 2.2 -9.9 3.4 -10.2 C3 -9.2 3.1 -8 2.6 -6.6 C3.1 -4.4 2.4 -2.6 1.5 -1.6 C1.1 -1 1.2 -.4 1.4 0 Z');
    const FINS = new Path2D('M-1 -.6 C-.4 -1.3 .3 -1.3 .9 -.8 M-.9 -1.9 C0 -2.5 .8 -2.4 1.5 -1.9 M.1 -3.3 C.8 -3.8 1.5 -3.7 2.1 -3.2 M.9 -4.7 C1.4 -5 2 -4.9 2.5 -4.6');

    // The keep is seen from its right-hand corner: a long shaded front and a short sunlit side.
    // CORNER places that edge, as a share of the half width. Lines on both faces sink a little
    // toward their far ends, more the higher they are, as they do from below.
    const CORNER = 0.42;
    const sink = (x, y, half) => {
      const q = half * CORNER;
      return [x, y + Math.max(0, -y) * (x < q ? 0.016 * (q - x) / (half + q) : 0.034 * (x - q) / (half - q))];
    };
    const bend = (a, m, b, t) => [0, 1].map(j => (1 - t) ** 2 * a[j] + 2 * t * (1 - t) * m[j] + t * t * b[j]);
    // One tiled slope between an eave (e0 to e1) and its upper edge (t0 to t1).
    function slope(ctx, e0, e1, t0, t1, lit) {
      const sag = (e, t) => [lerp(e[0], t[0], 0.62), lerp(e[1], t[1], 0.32)];
      const low = [lerp(e0[0], e1[0], 0.5), lerp(e0[1], e1[1], 0.5) + 1.5];
      const path = new Path2D();
      path.moveTo(...t0);
      path.quadraticCurveTo(...sag(e0, t0), ...e0);
      path.quadraticCurveTo(...low, ...e1);
      path.quadraticCurveTo(...sag(e1, t1), ...t1);
      path.closePath();
      const top = Math.min(t0[1], t1[1]);
      const base = Math.max(e0[1], e1[1]) + 1;
      const color = lit ? mix(c.roof, c['roof-light'], 0.55) : mix(c.roof, c['roof-dark'], 0.3);
      ctx.fillStyle = linear(ctx, 0, top, 0, base, [[0, mix(color, c['roof-light'], 0.3)], [0.55, color], [1, mix(color, c['roof-dark'], 0.4)]]);
      ctx.fill(path);
      // Rows of round tiles: a dark groove beside a lit crest.
      const rows = Math.round(Math.abs(e1[0] - e0[0]) * (lit ? 1 : 0.72));
      for (let i = 1; i < rows; i++) {
        const e = bend(e0, low, e1, i / rows);
        const t = [lerp(t0[0], t1[0], i / rows), lerp(t0[1], t1[1], i / rows)];
        for (const [shift, tone, alpha] of [[0, 'roof-dark', 0.55], [0.32, 'roof-light', 0.4]]) {
          ctx.beginPath();
          ctx.moveTo(t[0] + shift, t[1]);
          ctx.quadraticCurveTo(...sag(e, t), e[0] + shift, e[1]);
          ctx.strokeStyle = rgb(c[tone], alpha);
          ctx.lineWidth = 0.24;
          ctx.stroke();
        }
      }
      // Thickness of the eave: dark soffit, then a row of bright tile ends.
      for (const [down, tone, width, alpha] of [[0.75, 'roof-dark', 1, 1], [0, 'roof-light', 0.5, lit ? 1 : 0.65]]) {
        ctx.beginPath();
        ctx.moveTo(e0[0], e0[1] + down);
        ctx.quadraticCurveTo(low[0], low[1] + down, e1[0], e1[1] + down);
        ctx.strokeStyle = rgb(c[tone], alpha);
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    // Heavy ridge running down a hip to the lifted corner.
    function hip(ctx, e, t) {
      for (const [shift, tone, width] of [[0.25, 'roof-dark', 1.3], [0, 'roof-light', 0.6]]) {
        ctx.beginPath();
        ctx.moveTo(t[0], t[1] + shift);
        ctx.quadraticCurveTo(lerp(e[0], t[0], 0.62), lerp(e[1], t[1], 0.32) + shift, e[0], e[1] + shift);
        ctx.strokeStyle = rgb(c[tone]);
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }

    function paintCastle(ctx) {
      const { x, y, s } = place.castle;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      // Dry stone base with the fan-shaped curve of Japanese castle walls.
      const edge = (from, to) => Array.from({ length: 13 }, (_, i) => [lerp(from, to, (i / 12) ** 2.1), -22 + i / 12 * 23]);
      const [left, corner, right] = [edge(-40, -50), edge(40 * CORNER, 22), edge(40, 49)];
      const front = [...left, ...[...corner].reverse()];
      const flank = [...corner, ...[...right].reverse()];
      const random = seeded(5);
      for (const [points, lit] of [[front, false], [flank, true]]) {
        const color = lit ? mix(c.stone, c['stone-light'], night ? 0.2 : 0.55) : mix(c['stone-dark'], c.stone, 0.55);
        shape(ctx, points, linear(ctx, points[0][0], 0, points.at(-1)[0], 0, [[0, mix(color, c['stone-dark'], lit ? 0 : 0.35)], [1, color]]));
        ctx.save();
        ctx.clip();
        for (let row = 0; row < 8; row++) {
          const h = 3;
          for (let bx = -52 + random() * 3; bx < 52;) {
            const w = (2.6 + random() * 3.6) * (lit ? 0.62 : 1);
            const by = -22 + row * h;
            ctx.fillStyle = rgb(random() < 0.5 ? c['stone-dark'] : c['stone-light'], 0.05 + random() * 0.17);
            ctx.beginPath();
            ctx.roundRect(bx + 0.2, by + random() * 0.4, w - 0.4, h - 0.4, 0.7);
            ctx.fill();
            line(ctx, [[bx, by + h], [bx + w, by + h - 0.2], [bx + w + 0.2, by]], rgb(c['stone-dark'], 0.4), 0.22);
            bx += w;
          }
        }
        ctx.fillStyle = linear(ctx, 0, -22, 0, 1, [[0, c['stone-dark'], 0.55], [0.25, c['stone-dark'], 0], [1, c.mist, night ? 0.2 : 0.4]]);
        ctx.fillRect(-52, -22, 104, 23);
        ctx.restore();
      }
      // Corner stones, laid long and short by turns on the two faces.
      for (let i = 0; i < 7; i++) {
        const [a, b] = [corner[Math.round(i * 1.65)], corner[Math.round(i * 1.65) + 1]];
        const [w, d] = i % 2 ? [3.4, 4] : [6.4, 2.2];
        shape(ctx, [a, [a[0] - w, a[1]], [b[0] - w, a[1] + 2.7], [b[0], a[1] + 2.7]], rgb(mix(c.stone, c['stone-light'], 0.15), 0.6));
        shape(ctx, [a, [a[0] + d, a[1]], [b[0] + d, a[1] + 2.7], [b[0], a[1] + 2.7]], rgb(c['stone-light'], night ? 0.45 : 0.6));
      }

      // Five storeys: half width, wall height, windows on the front and on the side.
      const storeys = [[37, 11.5, 6, 4], [33.5, 10, 6, 4], [27, 9.5, 5, 3], [21, 8.5, 4, 2], [15.5, 8.5, 3, 2]];
      let level = -22;
      storeys.forEach(([half, height, ...windows], i) => {
        const q = half * CORNER;
        const at = (px, py) => sink(px, py, half);
        [[-half, q], [q, half]].forEach(([a, b], side) => {
          const wall = [at(a, level), at(a, level - height - 1.5), at(b, level - height - 1.5), at(b, level)];
          const color = side ? mix(c.plaster, c.glow, night ? 0.12 : 0.22) : mix(c['plaster-shade'], c.plaster, night ? 0.2 : 0.3);
          shape(ctx, wall, linear(ctx, a, 0, b, 0, [[0, mix(color, c['plaster-shade'], side ? 0 : 0.35)], [1, mix(color, c['plaster-shade'], side ? 0.25 : 0)]]));
          // Shadow of the eaves, and a skirting line.
          shape(ctx, wall, linear(ctx, 0, level - height, 0, level, [[0, c['roof-dark'], side ? 0.6 : 0.75], [0.45, c['roof-dark'], 0.08], [1, c['roof-dark'], 0]]));
          line(ctx, [at(a, level - 1.6), at(b, level - 1.6)], rgb(c['plaster-shade']), 0.35);
          const w = side ? 0.72 : 1.2;
          const margin = side ? 2.6 : 3.8;
          for (let j = 0; j < windows[side]; j++) {
            const wx = lerp(a + margin, b - margin, j / (windows[side] - 1));
            const wy = at(wx, level - height * 0.62)[1];
            const lit = night ? 0.55 + 0.45 * hash(i * 9 + j + side * 5) : 0.9;
            if (night) halo(ctx, wx, wy + 1.4, 4.2, c.window, 0.3 * lit);
            ctx.fillStyle = rgb(c.window, lit);
            ctx.fillRect(wx - w, wy, w * 2, 3.1);
            for (const bar of [-0.5, 0, 0.5]) line(ctx, [[wx + bar * w, wy], [wx + bar * w, wy + 3.1]], rgb(c['roof-dark'], 0.75), 0.2 * w);
            line(ctx, [[wx - w * 1.25, wy + 3.3], [wx + w * 1.25, wy + 3.3]], rgb(c.plaster, side ? 1 : 0.8), 0.35);
          }
        });
        line(ctx, [[q, level], [q, level - height]], rgb(c.plaster), 0.4);
        level -= height;

        const eave = half + 5;
        const far = level + 0.2;
        const [e0, e1, e2] = [sink(-eave, far - 0.8, eave), [eave * CORNER + 0.4, far + 0.1], sink(eave, far - 0.8, eave)];
        const next = storeys[i + 1];
        if (next) {
          const h = 5.2 + (half - next[0]) * 0.3;
          const top = level + 1.4 - h;
          const upper = [-next[0] - 0.3, next[0] * CORNER, next[0] + 0.3].map(px => sink(px, top, next[0]));
          slope(ctx, e0, e1, upper[0], upper[1], false);
          slope(ctx, e1, e2, upper[1], upper[2], true);
          hip(ctx, e0, upper[0]);
          hip(ctx, e2, upper[2]);
          hip(ctx, e1, upper[1]);
          const middle = (q - half) / 2; // Of the front face.
          if (i === 0) for (const way of [-1, 1]) gable(ctx, middle + way * 12.5, level + 0.5, 7.4, 5.9);
          if (i === 1) { gable(ctx, middle, level + 0.4, 9.6, 6.8); gable(ctx, (q + half) / 2 + 0.6, level + 0.5, 4.3, 5.4, true); }
          if (i === 2) for (const way of [-1, 1]) gable(ctx, middle + way * 9.2, level + 0.5, 5.2, 4.8);
          level = top;
          return;
        }
        // Top roof: long slopes meeting in a ridge, its open end closed by a gable on the side.
        const [r0, r1] = [[-11.6, level - 9.4], [13.6, level - 9.9]];
        const sag = [lerp(e1[0], r1[0], 0.62), lerp(e1[1], r1[1], 0.32)];
        const g0 = bend(e1, sag, r1, 0.42);
        const g1 = [17.6, g0[1] + 0.3];
        slope(ctx, e1, e2, g0, g1, true);
        hip(ctx, e2, g1);
        const face = [g0, r1, g1];
        shape(ctx, face, linear(ctx, 0, r1[1], 0, g0[1], [[0, mix(c.plaster, c['roof-dark'], 0.45)], [1, mix(c.plaster, c.glow, 0.2)]]));
        line(ctx, face, rgb(c['roof-dark']), 1.1);
        line(ctx, face.map(([a, b]) => [a + 0.1, b - 0.5]), rgb(c['roof-light']), 0.5);
        ctx.fillStyle = rgb(c.gold);
        ctx.beginPath();
        ctx.arc(r1[0] + 0.1, r1[1] + 2.9, 0.6, 0, TAU);
        ctx.fill();
        slope(ctx, e0, e1, r0, r1, false);
        hip(ctx, e0, r0);
        hip(ctx, e1, r1);
        gable(ctx, (q - half) / 2, level + 0.4, 5.4, 4.6);
        line(ctx, [[r0[0] - 0.5, r0[1] - 0.2], [r1[0] + 0.7, r1[1] - 0.2]], rgb(c['roof-dark']), 1.9);
        line(ctx, [[r0[0] - 0.5, r0[1] - 0.9], [r1[0] + 0.7, r1[1] - 0.9]], rgb(c['roof-light']), 0.6);
        for (const [[fx, fy], way] of [[r0, -1], [r1, 1]]) {
          ctx.save();
          ctx.translate(fx - way * 1.2, fy - 0.9);
          ctx.scale(way * 0.92, 0.92);
          if (night) halo(ctx, 0, -4, 10, c.gold, 0.35);
          ctx.fillStyle = linear(ctx, -2.5, 0, 3, 0, [[0, mix(c.gold, c['gold-dark'], way > 0 ? 0.45 : 0)], [0.55, c.gold], [1, c['gold-light']]]);
          ctx.fill(FISH);
          ctx.strokeStyle = rgb(c['gold-dark'], 0.8);
          ctx.lineWidth = 0.28;
          ctx.stroke(FINS);
          ctx.restore();
        }
      });
      ctx.restore();
    }

    // The nearer hills: Namsan under the tower, and a rise for the keep.
    const hill = x => {
      const { tower, castle, ground } = place;
      const namsan = tower ? H * 0.15 * Math.exp(-(((x - tower.x) / (H * 0.2)) ** 2)) : 0;
      const keep = castle ? (ground - H * 0.028 - castle.y) * Math.exp(-(((x - castle.x) / (castle.s * 72)) ** 4)) : 0;
      return ground - H * 0.028 - Math.max(namsan, keep) - H * 0.03 * fbm(x * 7.4 / H + 4);
    };
    // Suwon: the wall follows the hills to both sides of the water gate.
    const wallTop = x => {
      const { gate, ground } = place;
      const away = Math.abs(x - gate.x) / W;
      return ground - gate.s * 3 - H * 0.075 * smooth(0.06, 0.34, away) * (0.75 + 0.5 * noise(x / W * 9)) - H * 0.02 * smooth(0.3, 0.5, away);
    };
    function paintWall(ctx) {
      const { gate, ground } = place;
      const { s } = gate;
      // Never zero: the parapet below advances by this height.
      const height = x => Math.max(3, s * lerp(8.5, 4, smooth(0, 0.42, Math.abs(x - gate.x) / W)));
      ctx.beginPath();
      ctx.moveTo(0, ground + 4);
      for (let x = 0; x <= W; x += 3) ctx.lineTo(x, wallTop(x) - height(x));
      ctx.lineTo(W, ground + 4);
      ctx.save();
      ctx.clip();
      for (const way of [-1, 1]) {
        const end = way < 0 ? 0 : W;
        ctx.fillStyle = linear(ctx, end, 0, gate.x, 0, [[0, mix(c['stone-dark'], c['ridge-3'], 0.6)], [1, way < 0 ? mix(c['stone-dark'], c.stone, 0.75) : mix(c['stone-dark'], c.stone, 0.45)]]);
        ctx.fillRect(Math.min(end, gate.x), 0, W / 2, H);
      }
      // Courses of stone follow the slope.
      for (let row = 1; row < 5; row++) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 6) ctx.lineTo(x, wallTop(x) - height(x) * (1 - row / 5));
        ctx.strokeStyle = rgb(c['stone-dark'], 0.45);
        ctx.lineWidth = Math.max(0.5, s * 0.14);
        ctx.stroke();
      }
      ctx.restore();
      // Parapet: rounded merlons with a dark loophole and a tiled cap.
      for (let x = 0; x < W;) {
        const h = height(x);
        const w = h * 0.72;
        const y = wallTop(x + w / 2) - h;
        const near = 1 - smooth(0.1, 0.5, Math.abs(x - gate.x) / W);
        const body = mix(mix(c['stone-dark'], c['ridge-3'], 0.5), mix(c.stone, c['stone-light'], 0.25), 0.25 + near * 0.6);
        ctx.fillStyle = rgb(body);
        ctx.fillRect(x, y - h * 0.38, w * 0.84, h * 0.46);
        ctx.fillStyle = rgb(c['stone-dark'], 0.75);
        ctx.fillRect(x + w * 0.36, y - h * 0.24, w * 0.13, h * 0.17);
        line(ctx, [[x - w * 0.04, y - h * 0.38], [x + w * 0.88, y - h * 0.38]], rgb(mix(c.tile, c['tile-light'], near)), Math.max(0.7, h * 0.1));
        x += w;
      }
      // Grassy bank at the foot of the wall.
      ctx.beginPath();
      ctx.moveTo(0, ground + 6);
      for (let x = 0; x <= W; x += 4) ctx.lineTo(x, wallTop(x) - height(x) * (0.02 + 0.16 * noise(x * 0.06)));
      ctx.lineTo(W, ground + 6);
      ctx.fillStyle = linear(ctx, 0, ground - H * 0.1, 0, ground + 4, [[0, mix(c['ridge-3'], c['ground-far'], 0.55)], [1, c['ground-far']]]);
      ctx.fill();
      // Woods climb the slope toward the wall.
      const random = seeded(31);
      const woods = [];
      for (let i = 0; i < 1500; i++) {
        const x = random() * W;
        const top = wallTop(x) + H * 0.012;
        const y = top + random() * (ground - 3 - top);
        if (y - top < 0 || Math.abs(x - gate.x) < s * 46 || noise(x / W * 17 + y * 0.03) * 0.6 + noise(y * 0.045 + 9) * 0.4 < 0.38 + 0.35 * random() * smooth(0.4, 1, (y - top) / (ground - top))) continue;
        woods.push([x, y, lerp(3.6, 6.2, random()) * H / 820]);
      }
      woods.sort((a, b) => a[1] - b[1]).forEach(([x, y, r]) => tree(ctx, x, y, r, random, 0.34, c['ground-far']));
    }
    function paintGate(ctx) {
      const { x, y, s } = place.gate;
      if (s < 0.7) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      // Stone bridge with seven arches; the river runs out of them.
      ctx.fillStyle = linear(ctx, -32, 0, 32, 0, [[0, mix(c.stone, c['stone-dark'], 0.5)], [0.6, c.stone], [1, mix(c.stone, c['stone-light'], 0.55)]]);
      ctx.fillRect(-32, -13, 64, 13);
      const random = seeded(9);
      for (let row = 0; row < 5; row++) {
        for (let bx = -32; bx < 32;) {
          const w = 2.4 + random() * 2.6;
          ctx.fillStyle = rgb(random() < 0.5 ? c['stone-dark'] : c['stone-light'], random() * 0.2);
          ctx.fillRect(bx, -13 + row * 2.6, Math.min(w, 32 - bx) - 0.2, 2.4);
          bx += w;
        }
      }
      for (let i = -3; i <= 3; i++) {
        const ax = i * 8.6;
        const r = i ? 2.9 : 3.4;
        const arch = new Path2D();
        arch.moveTo(ax - r, 0);
        arch.lineTo(ax - r, -5.4);
        arch.arc(ax, -5.4, r, Math.PI, TAU);
        arch.lineTo(ax + r, 0);
        arch.closePath();
        ctx.strokeStyle = rgb(c['stone-light'], 0.85);
        ctx.lineWidth = 1.1;
        ctx.stroke(arch);
        ctx.fillStyle = linear(ctx, 0, -9, 0, 0, [[0, c['stone-dark']], [0.55, mix(c['stone-dark'], c['river-near'], 0.7)], [1, c['river-far']]]);
        ctx.fill(arch);
      }
      ctx.fillStyle = rgb(c['stone-light']);
      ctx.fillRect(-33, -14, 66, 1.3);
      ctx.fillStyle = rgb(c['stone-dark'], 0.5);
      ctx.fillRect(-32, -12.7, 64, 0.5);
      for (let i = 0; i < 17; i++) {
        const bx = -32.5 + i * 4;
        ctx.fillStyle = rgb(mix(c.stone, c['stone-light'], i / 20));
        ctx.fillRect(bx, -16.4, 3.2, 2.4);
      }
      // Pavilion: warm light between red columns, painted beam, tiled roof.
      const inside = night ? c.window : mix(c.plaster, c['gold-light'], 0.5);
      if (night) halo(ctx, 0, -20, 34, c.window, 0.4, 0.5);
      ctx.fillStyle = linear(ctx, 0, -25, 0, -14, [[0, mix(c.wood, c['tile-dark'], 0.6)], [0.6, mix(inside, c.wood, 0.35)], [1, inside]]);
      ctx.fillRect(-16, -25, 32, 11);
      for (let i = 0; i < 7; i++) {
        const px = -16 + i * 5.33;
        ctx.fillStyle = linear(ctx, px - 0.6, 0, px + 0.6, 0, [[0, mix(c.wood, c['tile-dark'], 0.5)], [1, c.wood]]);
        ctx.fillRect(px - 0.6, -25, 1.2, 11);
      }
      line(ctx, [[-16.6, -16.6], [16.6, -16.6]], rgb(mix(c.wood, c['tile-dark'], 0.25)), 0.5);
      ctx.fillStyle = rgb(c.roof);
      ctx.fillRect(-17, -25.6, 34, 1.9);
      for (let i = 0; i < 17; i++) { ctx.fillStyle = rgb(i % 2 ? c.gold : c.wood); ctx.fillRect(-16.6 + i * 2, -25.2, 1, 1); }
      roof(ctx, -24.8, 23, 12, 7.6, 2.4, 'tile');
      line(ctx, [[-12.8, -33], [-12, -32.5], [12, -32.5], [12.8, -33]], rgb(c['tile-light']), 1.2);
      ctx.restore();
    }

    // Seoul: blocks of the city in the haze, and the tower on its wooded hill.
    function paintCity(ctx, sunX) {
      const { ground, side } = place;
      const random = seeded(77);
      const left = W - side - 30;
      for (let row = 0; row < 3; row++) {
        for (let x = left - random() * 20; x < W + 20;) {
          const w = lerp(8, 22, random()) * H / 820;
          const h = H * lerp(0.03, 0.1, random() ** 2) * (1.25 - row * 0.2) * smooth(left - 20, left + side * 0.3, x);
          const y = ground - H * (0.075 - row * 0.022) - h;
          const color = mix(c['ridge-1'], c['ridge-3'], 0.3 + row * 0.3);
          ctx.fillStyle = linear(ctx, 0, y, 0, y + h + H * 0.05, [[0, color], [1, mix(color, c.mist, 0.55)]]);
          ctx.fillRect(x, y, w, h + H * 0.06);
          ctx.fillStyle = rgb(c['ridge-lit'], night ? 0.18 : 0.5);
          ctx.fillRect(x > sunX ? x : x + w - 1.2, y, 1.2, h);
          if (random() < 0.3) ctx.fillRect(x + w * 0.3, y - 3, w * 0.4, 3);
          for (let wy = y + 4; wy < y + h; wy += 4.5) {
            for (let wx = x + 2.5; wx < x + w - 2.5; wx += 3.6) {
              if (random() < (night ? 0.42 : 0.3)) continue;
              ctx.fillStyle = night ? rgb(random() < 0.7 ? c.window : c['core-light'], 0.2 + random() * 0.5) : rgb(c.plaster, 0.35);
              ctx.fillRect(wx, wy, 1.5, 1.9);
            }
          }
          x += w + random() * 5;
        }
      }
    }
    function paintTower(ctx) {
      const { x, y, s } = place.tower;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      const body = [[0, mix(c['plaster-shade'], c['ridge-2'], 0.4)], [0.6, mix(c.plaster, c['plaster-shade'], 0.4)], [1, c.plaster]];
      const slab = (half, top, h, fill = body) => { ctx.fillStyle = linear(ctx, -half, 0, half, 0, fill); ctx.fillRect(-half, top, half * 2, h); };
      if (night) halo(ctx, 0, -54, 34, c.core, 0.5);
      shape(ctx, [[-2.6, 0], [-1.6, -47], [1.6, -47], [2.6, 0]], linear(ctx, -2.4, 0, 2.4, 0, body));
      slab(5.6, -3.4, 2.4);
      slab(8, -1.2, 1.8);
      // Observation deck: flared rings around bands of windows.
      const glass = c.window;
      shape(ctx, [[-2, -46], [-5.4, -49.6], [5.4, -49.6], [2, -46]], linear(ctx, -5, 0, 5, 0, body));
      slab(6, -52, 2.6);
      slab(5.4, -54.4, 2.6, [[0, glass], [0.6, glass], [1, mix(glass, c['ridge-3'], 0.4)]]);
      slab(6.2, -55.4, 1.2);
      slab(4.6, -58, 2.7, [[0, glass], [0.6, glass], [1, mix(glass, c['ridge-3'], 0.4)]]);
      slab(5, -59, 1.1);
      slab(2.8, -62.4, 3.5);
      // Lattice mast in three steps.
      for (const [half, top, h] of [[1.1, -74, 11.8], [0.7, -85, 11], [0.3, -98, 13]]) {
        slab(half, top, h, [[0, c.wood], [1, mix(c.wood, c['tile-dark'], 0.5)]]);
        for (let i = 0; i < h / 2.8; i += 2) slab(half, top + i * 2.4, 2.2);
      }
      if (night) halo(ctx, 0, -98, 5, c.wood, 1);
      ctx.restore();
    }

    // Ribbon lying on the ground: wide where it runs toward the viewer, thin where it runs across.
    function ribbon(points, width) {
      const FLAT = 3.2;
      const sides = [[], []];
      points.forEach(([x, y], i) => {
        const [ax, ay] = points[Math.max(0, i - 1)];
        const [bx, by] = points[Math.min(points.length - 1, i + 1)];
        const dx = bx - ax;
        const dy = (by - ay) * FLAT;
        const k = width(x, y, i / (points.length - 1)) / 2 / (Math.hypot(dx, dy) || 1);
        sides[0].push([x - dy * k, y + dx * k / FLAT]);
        sides[1].push([x + dy * k, y - dx * k / FLAT]);
      });
      return sides;
    }
    // Stone arches carrying a lane over the water, with their reflection. Clipped to the river.
    function bridge(ctx, points) {
      const size = y => scaleAt(y) * place.depth / 172;
      const edge = points.map(([x, y]) => [x, y + 3.6 * size(y)]);
      const strip = (from, to) => [...edge.map(([x, y]) => [x, y + from * size(y)]), ...edge.map(([x, y]) => [x, y + to * size(y)]).reverse()];
      for (let i = 1; i <= 6; i++) shape(ctx, strip(9, 9 + i * 3), rgb(c['river-near'], 0.16));
      shape(ctx, strip(0, 9.5), rgb(mix(c['stone-dark'], c.stone, 0.62)));
      line(ctx, strip(0, 1.4).slice(0, edge.length), rgb(c['stone-dark'], 0.6), 1.2);
      let last = -Infinity;
      for (let i = 1; i < edge.length; i++) {
        const [px, py] = edge[i - 1];
        const [x, y] = edge[i];
        for (let k = 0; k < 8; k++) {
          const ax = lerp(px, x, k / 8);
          const ay = lerp(py, y, k / 8);
          const z = size(ay);
          if (ax - last < 19 * z) continue;
          last = ax;
          const low = ay + 9.7 * z;
          ctx.beginPath();
          ctx.ellipse(ax, low, 7.4 * z, 6.6 * z, 0, Math.PI, TAU);
          ctx.fillStyle = linear(ctx, 0, low - 6.6 * z, 0, low, [[0, mix(c['stone-dark'], c['river-near'], 0.25)], [1, mix(c['stone-dark'], c['river-near'], 0.8)]]);
          ctx.fill();
          ctx.strokeStyle = rgb(c['stone-light'], 0.55);
          ctx.lineWidth = 0.9 * z;
          ctx.stroke();
          line(ctx, [[ax - 11.6 * z, low], [ax - 7.6 * z, low]], rgb(c['river-far'], 0.8), z); // Water breaking on a pier.
        }
      }
    }
    // Foliage: many small clumps, each toned by where it sits on the crown, so a tree reads as
    // one lit volume. `haze` sinks distant woods into the color behind them.
    function tree(ctx, x, y, r, random, haze = 0, behind = c.mist) {
      const tone = lit => {
        const color = lit < 0.5 ? mix(c['tree-dark'], c.tree, clamp(lit * 2)) : mix(c.tree, c['tree-light'], clamp(lit * 2 - 1));
        return rgb(haze ? mix(color, behind, haze) : color);
      };
      if (!haze) halo(ctx, x - r * 0.4, y, r * 1.6, c['tree-dark'], 0.55, 0.28);
      if (random() < 0.42) {
        // Fir: overlapping skirts, narrower toward the top, bright on the right.
        const h = r * lerp(2.5, 3.3, random());
        for (let i = 0; i < 5; i++) {
          const low = y - h * i * 0.17;
          const half = r * (0.82 - i * 0.14);
          const peak = low - h * 0.32;
          shape(ctx, [[x, peak], [x - half * 0.5, low - h * 0.09], [x - half, low], [x - half * 0.4, low + r * 0.1], [x + half * 0.12, low + r * 0.14]], tone(0.12 + i * 0.06));
          shape(ctx, [[x, peak], [x + half * 0.5, low - h * 0.09], [x + half, low], [x + half * 0.55, low + r * 0.1], [x + half * 0.05, low + r * 0.14]], tone(0.5 + i * 0.1));
        }
        return;
      }
      const wide = lerp(0.85, 1.1, random());
      for (let i = 0; i < 24; i++) {
        const angle = random() * TAU;
        const out = Math.sqrt(random()) * 0.72;
        const px = Math.cos(angle) * out * wide;
        const py = 0.8 + (i / 24 - 0.5) * 0.75 + Math.sin(angle) * out * 0.42;
        const lit = 0.08 + (py - 0.3) * 0.62 + px * 0.34 + random() * 0.14;
        ctx.fillStyle = tone(lit);
        ctx.beginPath();
        ctx.ellipse(x + px * r, y - py * r, r * lerp(0.3, 0.44, random()), r * lerp(0.24, 0.34, random()), 0, 0, TAU);
        ctx.fill();
      }
    }
    // Obelisk with a crystal held between two horns.
    function turret(ctx, { x, y, s }) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      halo(ctx, -3, 1, 17, c['tree-dark'], 0.7, 0.3);
      const face = (points, lit) => shape(ctx, points, rgb(lit > 0.5 ? mix(c.stone, c['stone-light'], lit * 2 - 1) : mix(c['stone-dark'], c.stone, lit * 2)));
      face([[-8, 1], [-8, -3], [1, -2], [1, 3]], 0.3);
      face([[1, 3], [1, -2], [8, -3], [8, 1]], 0.75);
      face([[-8, -3], [-1, -4.6], [8, -3], [1, -2]], 0.95);
      face([[-5.4, -3], [-3, -23], [0.6, -22.4], [0.8, -2.2]], 0.24);
      face([[0.8, -2.2], [0.6, -22.4], [3.4, -23], [5.6, -3]], 0.72);
      line(ctx, [[0.8, -2.2], [0.6, -22.4]], rgb(c['stone-light'], 0.8), 0.4);
      // Gold collars and a lit slit.
      for (const [cy, half] of [[-8, 5.1], [-21.5, 3.7]]) {
        shape(ctx, [[-half, cy], [0.7, cy + 0.9], [0.7, cy - 1.1], [-half + 0.2, cy - 1.8]], rgb(mix(c['gold-dark'], c.gold, 0.5)));
        shape(ctx, [[0.7, cy + 0.9], [half + 0.3, cy], [half + 0.1, cy - 1.8], [0.7, cy - 1.1]], rgb(mix(c.gold, c['gold-light'], 0.4)));
      }
      shape(ctx, [[2, -11.4], [2.9, -11.6], [2.6, -17.4], [2.1, -17.2]], rgb(c.core));
      face([[-3, -23], [-5.8, -29], [-4, -36], [-3.8, -29.5], [-0.8, -25], [0.6, -22.6]], 0.4);
      face([[3.4, -23], [6.2, -29], [4.4, -36], [4.2, -29.5], [1.6, -25], [0.6, -22.6]], 0.85);
      halo(ctx, 0.2, -31, 13, c.core, night ? 0.65 : 0.4);
      crystal(ctx, 0.2, -31.4, 5, 11.5);
      ctx.restore();
    }

    function paintField(ctx) {
      const { ground, depth, cup, nexus } = place;
      ctx.fillStyle = linear(ctx, 0, ground, 0, H, [[0, c['ground-far']], [0.5, mix(c['ground-far'], c['ground-near'], 0.6)], [1, c['ground-near']]]);
      ctx.fillRect(0, ground, W, depth);
      const random = seeded(23);
      // These soft patches also cross the field's upper edge, which hides the seam.
      for (let i = 0; i < 60; i++) {
        const y = ground + random() ** 1.3 * depth;
        puff(ctx, random() * W, y, lerp(40, 170, random()) * scaleAt(y), i % 2 ? c['tree-light'] : c['tree-dark'], 0.1, 0.14);
      }
      halo(ctx, cup.x, cup.y + cup.s * 13, W * 0.3, c.glow, night ? 0.3 : 0.5, 0.25);
      halo(ctx, nexus.x, nexus.y, W * 0.17, c.core, night ? 0.32 : 0.16, 0.3);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, ground, W, depth);
      ctx.clip();
      // River: dark bank, water, sheen in the middle, foam along the edge.
      const flow = grow => {
        const [a, b] = ribbon(river, (x, y, t) => (lerp(place.gate.s * 58, W * 0.21, t ** 1.2) + grow) * (0.93 + 0.14 * noise(t * 7)));
        return [...a, ...b.reverse()];
      };
      for (let grow = 38; grow > 10; grow -= 2) shape(ctx, flow(grow), rgb(c['tree-dark'], 0.05)); // Soft shade of the bank.
      shape(ctx, flow(9), rgb(mix(c.path, c['ground-far'], 0.35)));
      shape(ctx, flow(0), linear(ctx, 0, ground, 0, H, [[0, c['river-far']], [0.28, mix(c['river-far'], c['river-near'], 0.55)], [1, c['river-near']]]));
      for (let i = 2; i < 58; i += 4) puff(ctx, river[i][0] + W * 0.012, river[i][1], lerp(place.gate.s * 24, W * 0.075, i / 60), c['river-far'], 0.2, 0.22);
      ctx.lineCap = 'round';
      for (let i = 0; i < 90; i++) {
        const [rx, ry] = river[Math.floor(random() * 56)];
        const t = (ry - ground) / depth;
        const half = lerp(place.gate.s * 27, W * 0.092, t ** 1.2);
        const x = rx + (random() * 2 - 1) * half;
        const w = lerp(4, 22, t) * (0.5 + random());
        line(ctx, [[x - w, ry], [x + w, ry]], rgb(random() < 0.6 ? c['river-far'] : c['river-near'], 0.25), 0.7 + t);
      }
      ctx.save();
      const water = new Path2D();
      flow(4).forEach(point => water.lineTo(...point));
      ctx.clip(water);
      lanes.forEach(({ points }) => bridge(ctx, points));
      ctx.restore();
      // Paved lanes with a shaded lower edge.
      for (const { points } of lanes) {
        const width = grow => (x, y) => (24 + grow) * scaleAt(y) * depth / 172;
        const band = (grow, fill, down = 0) => {
          const [a, b] = ribbon(points, width(grow));
          shape(ctx, [...a, ...b.reverse()].map(([x, y]) => [x, y + down]), fill);
          return [a, b.reverse()];
        };
        band(12, rgb(c['tree-dark'], 0.3), 1.5);
        band(2, rgb(mix(c['stone-dark'], c.path, 0.25)), 1.6);
        const [a, b] = band(0, rgb(c.path));
        for (let i = 2; i < a.length - 1; i++) line(ctx, [a[i], b[i]], rgb(c['stone-dark'], 0.28), 0.6);
        line(ctx, b, rgb(c['stone-light'], 0.55), 0.8);
      }
      ctx.restore();

      // Woods fill the ground between the lanes, never in front of one.
      const clear = (x, y, r) => {
        const near = (points, room) => points.every(([px, py]) => Math.abs(px - x) > room || (py > y + room * 0.32 || py < y - r * 1.9 - 2));
        const water = river.every(([px, py]) => Math.abs(py - y) > 9 || Math.abs(px - x) > lerp(place.gate.s * 32, W * 0.115, clamp((y - ground) / depth) ** 1.2) + r);
        return water && Math.hypot(x - W + 32, y - r - H + 32) > 34 + r && lanes.every(lane => near(lane.points, 22 * scaleAt(y) * depth / 172 + r * 0.4))
          && Math.hypot(x - nexus.x, (y - nexus.y) * 2.6) > nexus.s * 27 + r
          && Math.hypot(x - cup.x, (y - cup.y - cup.s * 12) * 2.6) > cup.s * 36 + r;
      };
      const standing = turrets.map(item => ({ y: item.y, draw: () => turret(ctx, item) }));
      for (let i = 0; i < 2600; i++) {
        const x = random() * W;
        const y = ground + 3 + random() * (depth + 10);
        const r = lerp(5.5, 10.5, random()) * scaleAt(y) * depth / 172;
        // Noise gathers the trees into groves with glades between.
        if (noise(x / W * 13 + 5) * 0.6 + noise(y * 0.05 + x * 0.004) * 0.4 < 0.44 - 0.16 * (1 - smooth(0, 0.22, (y - ground) / depth)) || !clear(x, y, r)) continue;
        if (standing.some(item => item.r ? Math.hypot(item.x - x, (item.y - y) * 2) < (item.r + r) * 0.75 : false)) continue;
        if (turrets.some(item => Math.abs(item.x - x) < 9 * item.s + r && y > item.y - 4 && y < item.y + 40)) continue;
        standing.push({ x, y, r, draw: () => tree(ctx, x, y, r, random) });
      }
      standing.sort((a, b) => a.y - b.y).forEach(item => item.draw());
    }

    // Stone ring and small shards; the large crystal floats and is drawn every frame.
    function paintNexus(ctx) {
      const { x, y, s } = place.nexus;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      halo(ctx, 0, 2, 34, c['tree-dark'], 0.7, 0.32);
      const step = 0.4 / s;
      const block = (r0, y0, r1, y1, material) => ({ curve: [[r0, y0], [lerp(r0, r1, 0.33), lerp(y0, y1, 0.33)], [lerp(r0, r1, 0.67), lerp(y0, y1, 0.67)], [r1, y1]], material, facets: 12 });
      ctx.scale(1, 1.9); // This ring is seen from higher up than the cup.
      revolve(ctx, [block(23, 1, 22, -1.2, stone), block(22, -1.2, 18, -1.2, stone), block(18, -1.2, 17.4, -1.8, gilt), block(17.4, -1.8, 16.6, -1.8, gilt),
        block(16.6, -1.8, 16, -3.2, stone), block(16, -3.2, 11, -3.2, stone)], step);
      ctx.scale(1, 1 / 1.9);
      ctx.fillStyle = rgb(c['core-dark']);
      ctx.beginPath();
      ctx.ellipse(0, -6.1, 10.5, 3, 0, 0, TAU);
      ctx.fill();
      halo(ctx, 0, -6, 12, c['core-light'], 0.95, 0.3);
      for (const [px, py, lean, w, h] of [[-12, -6.5, -0.42, 4.4, 15], [12.4, -6.5, 0.4, 4.8, 17], [-7.5, -3.6, -0.24, 3.6, 10], [8, -3.4, 0.26, 3.4, 9]]) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(lean);
        crystal(ctx, 0, -h * 0.32, w, h);
        ctx.restore();
      }
      ctx.restore();
    }

    function paintLand(ctx) {
      const { ground, side, castle, tower, depth, cup } = place;
      const sunX = W - side * 0.88;
      const u = 820 / H;
      const fold = x => 1 - Math.abs(2 * noise(x) - 1);
      const peaks = (x, seed) => fold(x * 0.0058 * u + seed) * 0.5 + fold(x * 0.0131 * u + seed * 2) * 0.27 + fold(x * 0.031 * u + seed) * 0.15 + fold(x * 0.083 * u) * 0.08;
      // Granite peaks behind Seoul, softer hills toward Nagoya, and a wide pass behind the cup's slim stem.
      const far = x => ground - H * (0.06 + (0.05 + 0.2 * smooth(0.45, 0.95, x / W) + 0.06 * smooth(0.4, 0, x / W)) * peaks(x, 2.3) * (1 - 0.75 * Math.exp(-(((x - cup.x) / (cup.s * 20 + 1)) ** 4))));
      ridge(ctx, far, ground, c['ridge-1'], 0.35, sunX);
      mist(ctx, ground - H * 0.05, H * 0.13, night ? 0.25 : 0.6);
      if (side > 170) paintCity(ctx, sunX);
      ridge(ctx, hill, ground, c['ridge-2'], 0, sunX); // Rounded and wooded: no lit rock faces.
      if (tower) {
        paintTower(ctx);
        // Namsan is wooded all over, down to the wall that hides its foot.
        const random = seeded(3);
        const woods = Array.from({ length: 900 }, () => {
          const x = tower.x + (random() + random() - 1) * H * 0.42;
          return { x, y: hill(x) + 2 + random() ** 1.3 * H * 0.13, r: lerp(3.4, 6, random()) / u };
        }).sort((a, b) => a.y - b.y);
        for (const { x, y, r } of woods) if (y - r * 3 < wallTop(x) && (Math.abs(x - tower.x) > tower.s * 8 || y > tower.y + tower.s * 1.2)) tree(ctx, x, y, r, random, 0.62, mix(c['ridge-2'], c.mist, clamp((y - ground + H * 0.16) / H / 0.3)));
      }
      mist(ctx, ground - H * 0.02, H * 0.09, night ? 0.22 : 0.5);
      if (castle) {
        paintCastle(ctx);
        const random = seeded(12);
        // Trees at the foot of the keep tie it to the hill.
        const crowns = Array.from({ length: 46 }, () => {
          const away = random() * 2 - 1;
          const x = castle.x + Math.sign(away) * (34 + Math.abs(away) * 34) * castle.s;
          return { x, y: castle.y + (3 + random() * 5) * castle.s, r: lerp(2.4, 4.6, random()) * castle.s };
        }).sort((a, b) => a.y - b.y);
        crowns.forEach(({ x, y, r }) => tree(ctx, x, y, r, random, 0.22, c['ridge-2']));
      }
      paintWall(ctx);
      paintGate(ctx);
      paintField(ctx);
      paintNexus(ctx);
      ctx.fillStyle = linear(ctx, 0, H - depth * 0.35, 0, H, [[0, c['ground-near'], 0], [1, c['ground-near'], 0.5]]);
      ctx.fillRect(0, H - depth * 0.35, W, depth * 0.35);
    }

    // ---- Cup ----

    // Strokes of "S17", 1 high.
    const LETTERS = [[0, new Path2D('M.56 .2 C.5 .02 .08 -.02 .06 .25 C.05 .5 .58 .46 .57 .74 C.56 1.04 .1 1.03 .03 .78')], [0.86, new Path2D('M0 .2 L.2 0 V1 M.02 1 H.38')], [1.48, new Path2D('M0 .16 V0 H.56 L.2 1')]];

    // The Summoner's Cup as redesigned in 2025, drawn by hand in flat planes like the keep: its
    // right side faces the light, its left side is in shade. Coordinates: x from the axis, y down
    // the page, foot at 1258. Most shapes describe the right half and are mirrored for the left.
    function silver(v) {
      const steps = [c['silver-dark'], c['silver-shade'], c.silver, c['silver-light']];
      const at = clamp(v) * 3;
      const i = Math.min(2, Math.floor(at));
      return rgb(mix(steps[i], steps[i + 1], at - i));
    }
    const golden = v => rgb(ramp('gold-dark', 'gold', 'gold-light', clamp(v)));
    const blue = v => rgb(ramp('core-dark', 'core', 'core-light', clamp(v)));

    function drawTrophy(ctx) {
      const fill = (d, color) => { ctx.fillStyle = color; ctx.fill(new Path2D(d)); };
      // Runs paint(tone, side) for both halves; tone(v) darkens the planes of the shaded one.
      const both = paint => {
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side, 1);
          paint((v, metal = silver) => metal(side > 0 ? v + 0.06 : v * 0.78 - 0.1), side);
          ctx.restore();
        }
      };
      // Turned metal: an outline shrunk toward the axis gives crisp bands from shade to light,
      // with the edge of the shade a little right of the axis.
      const turned = (d, lift = 0) => {
        const path = new Path2D(d);
        for (const [side, share, v] of [[-1, 1, 0.1], [-1, 0.86, 0.36], [-1, 0.42, 0.62], [1, 1, 0.58], [1, 0.9, 0.98], [1, 0.5, 0.74], [1, 0.16, 0.62], [-1, 0.16, 0.62]]) {
          ctx.save();
          ctx.scale(side * share, 1);
          ctx.fillStyle = silver(v + lift);
          ctx.fill(path);
          ctx.restore();
        }
      };
      // Round plate with a crescent of shade on the side away from the light.
      const plate = (x, y, rx, ry, low, high, metal = silver) => {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
        ctx.fillStyle = metal(low);
        ctx.fill();
        ctx.clip();
        ctx.beginPath();
        ctx.ellipse(x + rx * 0.24, y - ry * 0.16, rx, ry, 0, 0, TAU);
        ctx.fillStyle = metal(high);
        ctx.fill();
        ctx.restore();
      };
      // Six-sided sapphire in a silver frame.
      const sapphire = (x, y, r, squeeze = 1) => {
        const corner = (i, size) => [x + Math.sin(i * TAU / 6) * size * squeeze, y - Math.cos(i * TAU / 6) * size];
        for (let i = 0; i < 6; i++) shape(ctx, [[x, y], corner(i, r * 1.32), corner(i + 1, r * 1.32)], silver([0.95, 1, 0.6, 0.3, 0.42, 0.72][i]));
        for (let i = 0; i < 6; i++) shape(ctx, [[x, y], corner(i, r), corner(i + 1, r)], blue([0.72, 0.4, 0.2, 0.05, 0.16, 0.42][i]));
      };

      // Bowl, with a lit rim.
      both(tone => {
        fill('M-1 206 H206 C214 300 196 420 152 502 C134 540 112 562 80 578 H-1Z', tone(0.5));
        fill('M-1 480 H112 C108 530 96 556 70 578 H-1Z', silver(0.52));
        fill('M-1 204 H209 L208 224 H-1Z', tone(0.92));
      });

      // Ornaments at the sides: the same orb, hooded figure and sapphire seen from the edge.
      both(tone => {
        fill('M206 212 C238 226 250 280 232 346 L200 372Z', tone(0.36));
        fill('M216 236 C236 262 236 306 220 344 L208 350 C220 306 220 270 212 238Z', tone(0.6, golden));
        plate(250, 252, 25, 55, 0.3, 0.62);
        plate(262, 252, 18, 43, 0.5, 0.95);
        plate(270, 253, 11, 29, 0.08, 0.42, blue);
        fill('M226 420 L262 410 L272 440 L262 482 L234 496 L212 470Z', tone(0.72));
        fill('M236 428 L260 422 L266 442 L258 474 L238 484Z', blue(0.1));
        fill('M250 425 L260 422 L266 442 L258 474Z', blue(0.45));
        fill('M184 378 C214 354 252 362 268 392 C276 410 262 424 246 418 L216 472 C206 502 196 516 184 514 L164 470Z', tone(0.4));
        fill('M216 366 C240 362 260 374 268 392 C276 410 262 424 246 418 L206 398Z', tone(0.9));
        fill('M204 342 C212 306 244 288 280 298 C272 312 272 322 280 334 C272 358 254 374 232 380 L204 376Z', tone(0.86));
        fill('M280 298 C264 302 256 316 258 332 C260 348 254 360 242 370 C262 366 274 352 280 334 C272 322 272 312 280 298Z', silver(0.22));
      });

      // Buttresses that run from the crown to the bottom of the bowl, in two planes.
      both(tone => {
        fill('M174 360 C186 420 168 516 140 576 L116 576 L132 440Z', tone(0.88));
        fill('M174 360 L132 440 L116 576 L95 576 L104 462Z', tone(0.4));
      });

      // Front of the bowl, with two rails under the rim.
      both(tone => {
        fill('M-1 206 H146 C144 300 124 384 92 440 H-1Z', tone(0.6));
        for (const y of [236, 256]) {
          fill(`M70 ${y} H144 V${y + 10} H70Z`, tone(0.98));
          fill(`M70 ${y + 10} H144 V${y + 15} H70Z`, tone(0.25));
        }
      });

      // Crown fins: overlapping blades with golden seams.
      both(tone => {
        fill('M170 366 C152 412 128 442 104 464 L88 428 L98 404 L172 350Z', tone(0.34));
        for (const [blade, inner, seam] of [
          ['M186 290 C184 318 180 336 172 356 L96 408 C106 382 114 362 118 340Z', 'M150 316 L138 379 L96 408 C106 382 114 362 118 340Z', 'M174 346 L172 358 L92 412 L98 398Z'],
          ['M190 234 C190 262 189 276 186 296 L116 346 C128 318 135 300 138 274Z', 'M162 254 L152 320 L116 346 C128 318 135 300 138 274Z', 'M187 284 L186 297 L112 350 L118 336Z'],
          ['M177 146 C190 176 193 206 190 240 L136 282 C138 236 144 190 160 164Z', 'M177 146 C166 184 162 224 162 262 L136 282 C138 236 144 190 160 164Z', 'M191 227 L190 241 L134 285 L136 271Z'],
        ]) {
          fill(blade, tone(0.86));
          fill(inner, tone(0.42));
          fill(seam, tone(0.62, golden));
        }
      });

      // V-shaped shield: a bevelled frame around a pale field with golden hollows.
      both(tone => {
        fill('M-1 380 H150 C96 456 46 498 -1 522Z', tone(0.36));
        fill('M176 356 C158 418 122 466 86 496 C56 520 26 542 -1 562 V512 C28 496 58 474 80 452 C108 424 138 394 176 356Z', tone(0.4));
        fill('M176 356 C158 418 122 466 86 496 C56 520 26 542 -1 562 V541 C28 522 54 500 80 476 C116 442 148 404 176 356Z', tone(0.94));
        fill('M48 438 C74 426 108 430 106 446 C102 468 84 490 66 490 C50 490 54 464 48 438Z', tone(0.24, golden));
        fill('M70 440 C92 432 108 434 106 446 C102 468 84 490 66 490 C78 476 82 458 70 440Z', tone(0.7, golden));
      });

      // Crescent that holds the orb.
      both(tone => {
        fill('M86 178 C104 208 108 244 98 280 C86 324 48 352 -1 354 V258 C36 258 66 232 86 178Z', tone(0.5));
        fill('M88 210 C98 240 95 270 82 294 C70 316 52 328 34 332 C34 308 42 292 56 276 C72 258 84 236 88 210Z', tone(0.3, golden));
        fill('M88 210 C98 240 95 270 82 294 C70 316 52 328 34 332 C58 316 78 280 88 210Z', tone(0.72, golden));
      });
      fill('M-14 132 H14 L18 156 H-18Z', silver(0.7));
      plate(0, 198, 62, 62, 0.2, 0.62);
      plate(0, 198, 50, 50, 0.52, 0.98);
      plate(0, 198, 38, 38, 0.04, 0.2);
      plate(0, 198, 32, 32, 0.06, 0.36, blue);
      plate(9, 187, 11, 8, 0.8, 0.95, blue);

      // Hooded figure: shoulders, forearms that reach in to the sapphire, a deep hood over a shaded face.
      both((tone, side) => {
        fill('M-1 330 H54 C92 336 120 362 134 398 C144 424 152 452 152 478 C150 504 118 512 100 494 L34 424 H-1Z', tone(0.66));
        fill('M-1 330 H54 C92 336 120 362 134 398 C142 419 149 441 151 462 C130 414 104 376 60 360 H-1Z', tone(0.96));
        fill('M20 386 L52 388 L140 470 C156 492 128 516 104 500 L24 432Z', tone(0.8));
        fill('M20 386 L52 388 L140 470 C143 474 145 478 145 482 L48 396 L20 394Z', tone(0.98));
        fill('M22 418 L112 502 C109 502 106 501 104 500 L24 432Z', tone(0.3));
        fill('M57 392 L66 401 L42 449 L31 439Z', tone(0.3));
        fill('M-0.5 240 C28 246 50 284 62 316 C68 332 82 342 80 354 C54 356 24 372 -0.5 402Z', tone(0.98));
        fill('M-0.5 240 C16 258 38 298 46 334 C34 350 14 368 -0.5 402Z', tone(side > 0 ? 0.6 : 0.4));
      });
      fill('M0 274 C20 284 36 308 39 334 C28 348 10 362 0 382 C-10 362 -28 348 -39 334 C-36 308 -20 284 0 274Z', silver(0));
      fill('M-14 313 C-6 317 6 317 14 313 C13 328 8 332 6 346 C3 351 -3 351 -6 346 C-8 332 -13 328 -14 313Z', silver(0.22));
      fill('M0 316 C6 316 10 315 14 313 C13 328 8 332 6 346 C4 349 2 350 0 350Z', silver(0.5));
      sapphire(0, 430, 38);
      if (night) for (const [y, r] of [[198, 110], [430, 100]]) halo(ctx, 0, y, r, c.core, 0.5);

      // Collar with golden knobs, then the stem.
      turned('M-1 618 H46 C44 650 38 668 36 694 H-1Z');
      turned('M-1 572 H74 V590 H-1Z', 0.05);
      turned('M-1 588 H84 C100 594 100 622 84 628 H-1Z', -0.12);
      for (const [x, rx] of [[-90, 13], [90, 13], [-54, 17], [54, 17]]) {
        plate(x, 607, rx + 4, 26, 0.3, 0.86);
        plate(x, 607, rx - 3, 18, 0.24, 0.62, golden);
      }
      turned('M-1 756 H62 C84 790 104 814 104 838 H-1Z');
      turned('M-1 698 H42 C44 726 50 744 60 760 H-1Z');
      turned('M-1 688 H48 V702 H-1Z', 0.12);
      turned('M-1 752 H64 V764 H-1Z', 0.12);
      for (const [x, rx] of [[-42, 9], [42, 9], [0, 16]]) {
        plate(x, 727, rx, 22, 0.2, 0.62, golden);
        plate(x, 727, rx * 0.56, 14, 0.4, 0.9);
      }
      // Tiers of the foot below the band of gems.
      turned('M-1 990 H116 C118 1006 126 1022 140 1036 H-1Z');
      turned('M-1 944 H92 C94 966 102 980 114 994 H-1Z');
      turned('M-1 902 H88 V948 H-1Z', -0.08);
      turned('M-1 984 H120 V998 H-1Z', 0.12);
      turned('M-1 938 H100 V950 H-1Z', 0.12);
      turned('M-1 896 H104 V910 H-1Z', 0.12);
      turned('M-1 830 H100 L112 858 L104 898 H-1Z', -0.06);
      both(tone => fill('M-1 852 H30 L62 828 L112 846 L110 858 L64 842 L34 866 H-1Z', tone(0.8, golden)));
      for (const way of [-1, 1]) sapphire(way * 66, 872, 20, 0.9);

      // Pentagonal base: medallions on the front and on the two receding faces, over a plinth.
      // What faces the viewer has one tone; only the receding faces differ from side to side.
      both((tone, side) => {
        fill('M-1 1018 H132 L188 1018 L156 1052 H-1Z', silver(0.5));
        fill('M156 1052 L188 1018 C208 1060 218 1110 222 1150 L178 1226 L150 1090Z', tone(side > 0 ? 0.92 : 0.36));
        ctx.save();
        ctx.translate(195, 1122);
        ctx.rotate(-0.08);
        plate(0, 0, 25, 78, 0.36, 0.72);
        plate(1, 0, 19, 60, 0.24, side > 0 ? 0.62 : 0.4, golden);
        plate(2, 0, 13, 42, 0.3, side > 0 ? 0.62 : 0.44);
        ctx.restore();
        fill('M-1 1044 H158 L152 1080 H-1Z', silver(0.9));
        fill('M-1 1080 H152 L180 1224 H-1Z', silver(0.62));
        fill('M112 1080 H152 L180 1224 H138Z', silver(0.36));
      });
      ctx.save();
      ctx.beginPath();
      ctx.rect(-130, 1000, 260, 224);
      ctx.clip();
      for (const [r, low, high, metal] of [[124, 0.34, 0.86, silver], [102, 0.2, 0.56, golden], [78, 0.44, 0.76, silver], [60, 0.12, 0.34, silver]]) plate(0, 1146, r, r, low, high, metal);
      ctx.restore();
      // The crest on the real cup: four petals of a tulip.
      both((_, side) => fill('M-0.5 1186 V1144 L18 1106 C20 1122 17 1134 12 1144 L34 1126 C36 1148 24 1168 -0.5 1186Z', golden(side > 0 ? 0.86 : 0.4)));
      both(tone => {
        fill('M-1 1200 H20 L34 1226 H-1Z', silver(0.8));
        fill('M-1 1220 H176 L240 1140 L246 1150 L182 1232 H-1Z', tone(0.98));
        fill('M-1 1220 H178 L182 1232 H-1Z', silver(0.98));
        fill('M-1 1231 H182 V1258 H-1Z', silver(0.6));
        fill('M181 1231 L246 1149 V1174 L181 1258Z', tone(0.84));
      });
    }

    // Round stage of dressed stone. Units: 1/92 of the cup's height, with the cup standing on y = 0.
    function paintDais(ctx) {
      const SQUASH = 0.21;
      const random = seeded(29);
      const rim = (r, y, a) => [Math.sin(a) * r, y + Math.cos(a) * r * SQUASH];
      const oval = (r, y, color) => {
        ctx.beginPath();
        ctx.ellipse(0, y, r, r * SQUASH, 0, 0, TAU);
        ctx.fillStyle = color;
        ctx.fill();
      };
      const lit = a => 0.42 + 0.42 * Math.sin(a - 0.12) + 0.1 * Math.cos(a);
      // A course of blocks around the drum, each one flat and a little different.
      const course = (r, top, bottom, blocks, turn, lift = 0) => {
        for (let i = 0; i < blocks; i++) {
          const [a, b] = [i, i + 1].map(k => clamp((k + turn) / blocks * Math.PI - Math.PI / 2, -Math.PI / 2, Math.PI / 2));
          const quad = [rim(r, top, a), rim(r, top, b), rim(r, bottom, b), rim(r, bottom, a)];
          const color = ramp('stone-dark', 'stone', 'stone-light', clamp(lit((a + b) / 2) + lift + (random() - 0.5) * 0.12));
          ctx.lineWidth = 0.12;
          ctx.strokeStyle = ctx.fillStyle = rgb(color);
          ctx.beginPath();
          quad.forEach(point => ctx.lineTo(...point));
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          if (b < Math.PI / 2) line(ctx, [quad[1], quad[2]], rgb(c['stone-dark'], 0.5), 0.2);
          line(ctx, [quad[3], quad[2]], rgb(c['stone-dark'], 0.55), 0.22);
        }
      };
      const hoop = (r, y, height, color) => {
        for (let i = 0; i < 40; i++) {
          const [a, b] = [i, i + 1.05].map(k => k / 40 * Math.PI - Math.PI / 2);
          shape(ctx, [rim(r, y, a), rim(r, y, b), rim(r, y + height, b), rim(r, y + height, a)], color(lit(a)));
        }
      };
      const marble = v => rgb(ramp('stone-dark', 'stone', 'stone-light', clamp(v + 0.12)));

      // Shade on the grass, falling away from the light.
      halo(ctx, -3, 11.5, 50, c['tree-dark'], 0.9, 0.25);
      oval(35.6, 11.6, rgb(c['tree-dark'], 0.55));
      course(35, 8.4, 11, 26, 0.5);
      oval(35, 8.4, marble(0.62));
      oval(32.8, 8.2, rgb(c['stone-dark'], 0.55));
      course(31.4, 4.6, 8, 20, 0);
      course(31.4, 1.6, 4.6, 20, 0.5);
      hoop(31.8, 0.9, 1, v => rgb(ramp('gold-dark', 'gold', 'gold-light', clamp(v))));
      hoop(32.4, -0.6, 1.5, marble);
      oval(32.4, -0.6, marble(0.74));
      oval(29.6, -0.6, rgb(c.gold));
      oval(29, -0.6, marble(0.6));
      // The cup's own shadow, crisp on the top and to the left.
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, -0.6, 32.4, 32.4 * SQUASH, 0, 0, TAU);
      ctx.clip();
      shape(ctx, [[13, 2.8], [15, -3], [-22, -8], [-40, -4], [-36, 3.6], [-15, 3.6]], rgb(c['stone-dark'], 0.6));
      ctx.restore();

      // Name plate: gold on the crystal's deep blue.
      const plaque = (x, top, bottom) => [rim(31.8, top, -x), rim(31.8, top, -x / 2), rim(31.8, top, 0), rim(31.8, top, x / 2), rim(31.8, top, x),
        rim(31.8, bottom, x), rim(31.8, bottom, x / 2), rim(31.8, bottom, 0), rim(31.8, bottom, -x / 2), rim(31.8, bottom, -x)];
      shape(ctx, plaque(0.3, 1.4, 8), rgb(c['gold-dark']));
      shape(ctx, plaque(0.29, 1.4, 7.7), rgb(c.gold));
      shape(ctx, plaque(0.27, 1.9, 7.2), rgb(mix(c['core-dark'], c['silver-dark'], 0.45)));
      ctx.save();
      ctx.translate(-3.3, 9.6);
      ctx.scale(3.2, 3.2);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgb(c['gold-light']);
      ctx.lineWidth = 0.15;
      for (const [x, path] of LETTERS) {
        ctx.save();
        ctx.translate(x, 0);
        ctx.stroke(path);
        ctx.restore();
      }
      ctx.restore();
    }
    function paintCup(ctx) {
      paintDais(ctx);
      const unit = 92 / 1126; // The trophy is drawn 1126 high.
      ctx.scale(unit, unit);
      ctx.translate(0, 34 - 1258);
      drawTrophy(ctx);
    }

    // The official Worlds emblem, unchanged, tinted from its own alpha.
    function tintEmblem() {
      const size = Math.round(place.emblem.size * (devicePixelRatio || 1));
      return layer(size, size, 1, l => {
        l.imageSmoothingQuality = 'high';
        l.drawImage(emblem, 0, 0, size, size);
        l.globalCompositeOperation = 'source-in';
        l.fillStyle = linear(l, 0, size * 0.14, 0, size * 0.9, night ? [[0, c['gold-light']], [1, c['core-light']]] : [[0.2, c['silver-light']], [1, mix(c.beam, c['gold-light'], 0.7)]]);
        l.fillRect(0, 0, size, size);
      });
    }

    // Ring of invented signs, laid on the ground.
    function paintRing(ctx) {
      const random = seeded(64);
      ctx.translate(100, 100);
      ctx.strokeStyle = rgb(c.ring);
      ctx.fillStyle = rgb(c.ring);
      ctx.lineJoin = 'miter';
      const circle = (r, width, from = 0, to = TAU) => { ctx.lineWidth = width; ctx.beginPath(); ctx.arc(0, 0, r, from, to); ctx.stroke(); };
      circle(97, 0.5);
      circle(94, 1.1);
      circle(76, 0.5);
      for (let i = 0; i < 3; i++) circle(70, 1.3, i * TAU / 3 + 0.2, (i + 1) * TAU / 3 - 0.2);
      for (let i = 0; i < 120; i++) {
        ctx.save();
        ctx.rotate(i * TAU / 120);
        ctx.globalAlpha = 0.7;
        ctx.fillRect(-0.2, -92.6, 0.4, i % 5 ? 1.6 : 3.4);
        ctx.restore();
      }
      const grid = [[-3, -4], [0, -5], [3, -4], [-3, 0], [0, 0], [3, 0], [-3, 4], [0, 5], [3, 4]];
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 24; i++) {
        ctx.save();
        ctx.rotate(i * TAU / 24);
        ctx.translate(0, -83.5);
        if (i % 8 === 0) {
          ctx.beginPath();
          [[0, -9], [5, 0], [0, 9], [-5, 0]].forEach(p => ctx.lineTo(...p));
          ctx.closePath();
          ctx.stroke();
          ctx.beginPath();
          [[0, -4.5], [2.4, 0], [0, 4.5], [-2.4, 0]].forEach(p => ctx.lineTo(...p));
          ctx.fill();
        } else {
          ctx.scale(0.86, 0.86);
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.lineTo(0, 5);
          for (let j = 0; j < 2; j++) {
            const from = grid[Math.floor(random() * 9)];
            const via = grid[4 * Math.floor(random() * 2) + 1];
            ctx.moveTo(...from);
            ctx.lineTo(...via);
            ctx.lineTo(...grid[Math.floor(random() * 9)]);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function paintArt(ctx) {
      const ratio = devicePixelRatio || 1;
      const { cup, nexus } = place;
      const fine = Math.max(2, ratio); // These are drawn finer than the screen.
      const beam = layer(100, 200, 1, b => {
        // Narrow at the foot, brightest near the source. Written as pixels because gradients are
        // dithered, and stretching that noise over the sky shows as fine lines.
        const image = b.createImageData(100, 200);
        for (let y = 0; y < 200; y++) {
          const v = 1 - y / 200;
          const half = 4 + 44 * v;
          const alpha = (1 - v) ** 0.9 * smooth(0, 0.06, 1 - v);
          for (let x = 0; x < 100; x++) {
            const k = clamp(1 - Math.abs(x + 0.5 - 50) / half);
            image.data.set([...c.beam, 255 * alpha * k * k], (y * 100 + x) * 4);
          }
        }
        b.putImageData(image, 0, 0);
      });
      const gradient = linear(ctx, nexus.x, 0, cup.x, 0, [[0, c.lane], [0.55, mix(c.lane, c['gold-light'], 0.35)], [0.85, night ? c['gold-light'] : c.gold], [1, night ? c['gold-light'] : c.gold]]);
      const top = Math.round(H * 0.2);
      return {
        beam, gradient, top,
        sky: layer(W, H, ratio, paintSky),
        land: layer(W, H - top, ratio, l => { l.translate(0, -top); paintLand(l); }),
        ring: layer(200, 200, Math.max(1, cup.s * 0.4 * ratio), paintRing),
        cup: layer(100 * cup.s, 132 * cup.s, fine, l => {
          l.scale(cup.s, cup.s);
          l.translate(50, 106);
          if (cup.s) paintCup(l);
        }),
        crystal: layer(24 * nexus.s, 48 * nexus.s, fine, l => { l.scale(nexus.s, nexus.s); if (nexus.s) crystal(l, 12, 24, 15, 44); }),
        mote: layer(24, 24, 1, l => { halo(l, 12, 12, 12, c.mote, 0.9); halo(l, 12, 12, 5, c['core-light'], 1); }),
        haze: layer(128, 128, 1, l => halo(l, 64, 64, 64, c.core, 1)),
        glow: layer(128, 128, 1, l => halo(l, 64, 64, 64, night ? c.core : c['core-light'], 1)),
      };
    }

    // ---- Moving parts ----

    const progress = SearcherSkins.opening();
    let arrived = null;  // When the lanes reached the cup.
    // Particles are functions of time, so any single frame is complete.
    const randomMote = seeded(8);
    const motes = Array.from({ length: 46 }, (_, i) => ({ from: i % 3, seed: randomMote(), x: randomMote() * 2 - 1, r: 0.7 + randomMote() ** 2 * 1.5, speed: 0.05 + randomMote() * 0.06, phase: randomMote() * TAU }));
    const confetti = Array.from({ length: 42 }, () => ({ x: randomMote() + randomMote() - 1, y: randomMote(), size: 2.4 + randomMote() * 3, fall: 0.018 + randomMote() * 0.018, spin: 0.7 + randomMote() * 1.3, phase: randomMote() * TAU, tone: Math.floor(randomMote() * 3) }));
    const wrapUnit = v => v - Math.floor(v);

    function drawRing(ctx, x, y, radius, angle, squash, alpha, part) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(radius, radius * squash);
      if (part < 1) {
        // Drawn around the circle like the hand of a clock.
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 1.1, -Math.PI / 2, -Math.PI / 2 + TAU * part);
        ctx.clip();
      }
      ctx.rotate(angle);
      ctx.globalAlpha = alpha;
      ctx.drawImage(art.ring, -1, -1, 2, 2);
      ctx.restore();
    }
    function drawBeams(ctx, t) {
      const { cup, ground, side, box } = place;
      const height = ground * 1.12;
      if (night) ctx.globalCompositeOperation = 'lighter';
      const right = W - side * 0.45;
      const left = box.left * 0.44; // Behind the keep, up to the emblem.
      for (const [x, lean, sway, alpha] of [[right, -0.52, 0.06, 0.5], [right, -0.2, 0.05, 0.62], [right, 0.12, 0.05, 0.6], [right, 0.4, 0.06, 0.45], [left, 0.34, 0.06, 0.38], [left, 0.03, 0.04, 0.55], [left, -0.27, 0.05, 0.36]]) {
        ctx.save();
        ctx.translate(x, cup.y - H * 0.06);
        ctx.rotate(lean + Math.sin(t * 0.17 + lean * 9) * sway);
        ctx.globalAlpha = alpha * (night ? 0.75 : 0.85) * (0.85 + 0.15 * Math.sin(t * 0.4 + lean * 17));
        ctx.drawImage(art.beam, -H * 0.13, -height, H * 0.26, height);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    // Light thrown on the haze: a soft glow, then the emblem, breathing slowly.
    function drawEmblem(ctx, t, part) {
      if (!place.emblem || !emblem) return;
      art.emblem ??= tintEmblem();
      const { x, y, size } = place.emblem;
      const alpha = part * (still.matches ? 1 : smooth(0, 350, performance.now() - emblemAt)) * (0.95 + 0.05 * Math.sin(t * 0.7));
      ctx.globalAlpha = alpha * (night ? 0.45 : 0.55);
      ctx.drawImage(art.haze, x - size * 0.75, y - size * 0.75, size * 1.5, size * 1.5);
      ctx.globalAlpha = alpha * 0.92;
      ctx.drawImage(art.emblem, x - size / 2, y - size / 2 - size * 0.018, size, size);
      ctx.globalAlpha = 1;
    }
    function drawLanes(ctx, t, part) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const size = place.depth / 172;
      for (const [i, lane] of lanes.entries()) {
        ctx.strokeStyle = art.gradient;
        ctx.setLineDash(part < 1 ? [lane.length * part, lane.length * 2] : []);
        for (const [width, alpha] of [[13, 0.13], [6.5, 0.25], [2.2, 0.95]]) {
          ctx.globalAlpha = alpha;
          ctx.lineWidth = Math.max(1, width * size);
          ctx.stroke(lane.path);
        }
        if (part < 1) continue;
        // Waves of light walk toward the cup. They fade in once the lanes are drawn.
        arrived ??= performance.now();
        const waves = still.matches ? 1 : smooth(0, 500, performance.now() - arrived);
        const gap = lane.length / 4;
        ctx.strokeStyle = night ? '#fff' : rgb(c['core-light']);
        for (const [length, width, alpha] of [[26, 2.6, 0.45], [9, 3.6, 0.95]]) {
          ctx.setLineDash([length * size, gap - length * size]);
          ctx.lineDashOffset = -(t * 26 * size + i * gap * 0.37 + (26 - length) * size);
          ctx.globalAlpha = alpha * waves;
          ctx.lineWidth = Math.max(1, width * size);
          ctx.stroke(lane.path);
        }
        ctx.lineDashOffset = 0;
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    function drawCup(ctx, t, part) {
      const { x, y, s } = place.cup;
      if (!s) return;
      ctx.drawImage(art.cup, x - 50 * s, y - 106 * s, 100 * s, 132 * s);
      // A star of light visits the fins and jewels in turn.
      const turn = still.matches ? 1.5 : t / 3.2;
      const flare = Math.sin(wrapUnit(turn) * Math.PI) ** 3 * part;
      const [dx, dy] = [[-14.5, 87.8], [0.8, 84.6], [14.5, 87.8], [21.7, 79.4], [0, 65]][Math.floor(turn) % 5];
      const long = 6.5 * s * flare;
      const thin = 0.42 * s * flare;
      ctx.globalAlpha = flare * 0.95;
      ctx.fillStyle = rgb(c['silver-light']);
      ctx.beginPath();
      [[0, -long], [thin, -thin], [long, 0], [thin, thin], [0, long], [-thin, thin], [-long, 0], [-thin, -thin]].forEach(([px, py]) => ctx.lineTo(x + dx * s + px, y - dy * s + py));
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    function drawNexus(ctx, t, part) {
      const { x, y, s } = place.nexus;
      const lift = y - (32 + 1.2 * Math.sin(t * 0.8)) * s;
      const r = s * 34;
      ctx.globalAlpha = part * (night ? 0.6 : 0.5);
      ctx.drawImage(art.glow, x - r, lift - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
      ctx.drawImage(art.crystal, x - 12 * s, lift - 24 * s, 24 * s, 48 * s);
    }
    function drawMotes(ctx, t, part) {
      const { nexus, cup, ground, depth, gate } = place;
      for (const mote of motes) {
        const life = wrapUnit(mote.seed + t * mote.speed);
        const [ox, oy, spread, rise] = [[nexus.x, nexus.y, nexus.s * 26, H * 0.36], [gate.x, ground + depth * 0.7, W * 0.3, depth * 0.9], [cup.x, cup.y - cup.s * 10, cup.s * 34, cup.s * 88]][mote.from];
        ctx.globalAlpha = part * Math.sin(life * Math.PI) ** 0.8 * (0.55 + 0.3 * Math.sin(t * 1.3 + mote.phase));
        const r = mote.r * 3.4;
        ctx.drawImage(art.mote, ox + mote.x * spread + Math.sin(t * 0.5 + mote.phase) * 9 - r, oy - life * rise - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    }
    function drawConfetti(ctx, t, part) {
      const { cup, ground, depth } = place;
      const tones = [c['gold-light'], c.gold, night ? c['core-light'] : c.lane];
      const span = Math.max(place.side * 0.62, 90);
      for (const bit of confetti) {
        const fall = wrapUnit(bit.y + t * bit.fall);
        const angle = t * bit.spin + bit.phase;
        const flip = Math.cos(angle);
        ctx.globalAlpha = part * smooth(0, 0.1, fall) * smooth(1, 0.8, fall) * (0.55 + 0.4 * Math.abs(flip));
        ctx.fillStyle = rgb(flip > 0 ? tones[bit.tone] : mix(tones[bit.tone], c['gold-dark'], 0.2));
        const x = cup.x + bit.x * span + Math.sin(t * 0.6 + bit.phase) * 14;
        const y = fall * (ground + depth * 0.5);
        const tilt = Math.sin(angle * 0.5) * 0.7;
        const w = bit.size;
        const h = bit.size * 0.62 * flip;
        const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
        ctx.beginPath();
        [[-w, -h], [w, -h], [w, h], [-w, h]].forEach(([dx, dy]) => ctx.lineTo(x + dx * cos - dy * sin, y + dx * sin + dy * cos));
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    let last = null; // The latest context and time, to redraw a still picture.
    function draw(ctx, t) {
      last = { ctx, t };
      if (pending && (!art || still.matches || performance.now() - pending.at > 160)) layout(pending.width, pending.height);
      if (!W || !H) return; // Nothing to paint, and shares of the size would divide by zero.
      art ??= paintArt(ctx);
      ctx.save();
      if (pending) ctx.scale(pending.width / W, pending.height / H);
      const part = progress();
      const { cup, nexus } = place;
      ctx.drawImage(art.sky, 0, 0, W, H);
      drawBeams(ctx, t);
      drawEmblem(ctx, t, part);
      ctx.drawImage(art.land, 0, art.top, W, H - art.top);
      drawRing(ctx, nexus.x, nexus.y, nexus.s * 38, t * 0.05, 0.3, 0.5, part);
      drawRing(ctx, cup.x, cup.y + cup.s * 11, cup.s * 44, -t * 0.04, 0.23, 0.55, part);
      drawLanes(ctx, t, part);
      drawNexus(ctx, t, part);
      drawConfetti(ctx, t, part); // Behind the cup, so nothing dirties its metal.
      drawCup(ctx, t, part);
      drawMotes(ctx, t, part);
      ctx.restore();
    }

    let mounted = true;
    const picture = new Image();
    picture.src = 'icons/worlds.png';
    picture.decode().then(() => {
      if (!mounted) return;
      emblem = picture;
      emblemAt = performance.now();
      // With reduced motion no further frame would come.
      if (still.matches && last) draw(last.ctx, last.t);
    }, () => {}); // Without the file the scene is simply complete without it.
    const remove = SearcherSkins.canvasLayer({ fps: 75, resize, colors: readColors, draw });
    return () => {
      mounted = false;
      remove();
    };
  },
});
