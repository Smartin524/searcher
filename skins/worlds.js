"use strict";

// League of Legends Worlds 2027: the road to the final as one landscape.
// Nagoya's castle keep stands on the left, Suwon's seven-arched water gate and
// fortress wall cross the middle, and Seoul's ridges and Namsan tower rise on
// the right behind a silver cup. In front lies the battlefield: a nexus-like
// crystal, a river, and three lanes of light that converge on the cup.
//
// The sky, the land and the cup are painted once into cached canvases. The cup is the
// Summoner's Cup as redesigned in 2025, a small 3D model whose silver mirrors a made-up room.
SearcherSkins.define('worlds', {
  // The cup's geometry and what its metal reflects outlive a change of skin.
  kept: { cups: new Map() },
  mount() {
    const { kept } = this;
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
    let pending = null;  // A new window size that has not been laid out yet.

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sky-horizon', 'glow', 'beam', 'cloud', 'cloud-shade', 'ridge-1', 'ridge-2', 'ridge-3',
        'ridge-lit', 'mist', 'ground-far', 'ground-near', 'tree-light', 'tree', 'tree-dark', 'stone-light', 'stone', 'stone-dark', 'path',
        'river-far', 'river-near', 'plaster', 'plaster-shade', 'roof-light', 'roof', 'roof-dark', 'tile-light', 'tile', 'tile-dark', 'wood',
        'window', 'gold-light', 'gold', 'gold-dark', 'metal-low', 'metal-high', 'metal-sky', 'key', 'rim', 'core-light',
        'core', 'core-dark', 'enamel', 'enamel-light', 'enamel-dark', 'ring', 'lane', 'mote', 'letter'];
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
      const s = roomy ? Math.min(H * 0.0068, side / 78) : Math.max(0, (H - box.bottom) / 120);
      // In a narrow window it also stays left of the skin button.
      const cupX = roomy ? box.right + side * 0.53 : Math.min(W * 0.8, W - 54 - 35 * s);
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
    const daylight = (nx, ny, nz) => clamp(-nx * 0.5 + ny * 0.62 + nz * 0.36);
    const stone = (nx, ny, nz) => ramp('stone-dark', 'stone', 'stone-light', daylight(nx, ny, nz));
    const gilt = (nx, ny, nz) => ramp('gold-dark', 'gold', 'gold-light', daylight(nx, ny, nz));

    // Solid of revolution, bottom to top. Each part is a cubic profile [[radius, y] x 4].
    // Every row is an ellipse; the ones above cover the backs of the ones below.
    const TILT = 0.14;
    const LOOK = 1.5; // The cup is close, so its dais is seen from higher up.
    function revolve(ctx, parts, step) {
      for (const { curve: p, material, facets = 0, turn = 0 } of parts) {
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
          if (facets) {
            const size = TAU / facets;
            for (let a = -Math.PI / 2 - ((Math.PI / 2 + turn) % size); a < Math.PI / 2; a += size) {
              const from = Math.max(a, -Math.PI / 2);
              const to = Math.min(a + size, Math.PI / 2);
              const middle = a + size / 2;
              if (to <= from) continue;
              // Nearly flat facets, each with a touch of its own curve.
              stop(from + 1e-4, middle + (from - middle) * 0.3);
              stop((from + to) / 2, middle);
              stop(to - 1e-4, middle + (to - middle) * 0.3);
            }
          } else {
            for (let j = 0; j <= 30; j++) { const a = (j / 30 - 0.5) * Math.PI; stop(a, a); }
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
      const banks = [[0.07, 0.25, 300, 1], [0.33, 0.15, 190, 0.62], [0.73, 0.21, 230, 0.7], [0.985, 0.15, 260, 0.9], [0.3, 0.52, 250, 0.75]];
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
          const body = [[0, 1], [0.5, 0.86], [0.78, 0.4], [1, 0]];
          for (const { x, y, r } of lobes) {
            for (const [dx, dy, size, color, alpha] of [[0, 0, 1.12, c['cloud-shade'], night ? 0.5 : 0.34], [0.12 * r, -0.16 * r, 0.96, c.cloud, 0.66]]) {
              const fill = l.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r * size);
              body.forEach(([at, k]) => fill.addColorStop(at, rgb(color, k * alpha)));
              l.fillStyle = fill;
              l.fillRect(x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
            }
          }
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
      const body = [[0, c.plaster], [0.4, mix(c.plaster, c['plaster-shade'], 0.4)], [1, mix(c['plaster-shade'], c['ridge-2'], 0.4)]];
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
      const { ground, side, castle, tower, depth } = place;
      const sunX = W - side * 0.88;
      const u = 820 / H;
      const fold = x => 1 - Math.abs(2 * noise(x) - 1);
      const peaks = (x, seed) => fold(x * 0.0058 * u + seed) * 0.5 + fold(x * 0.0131 * u + seed * 2) * 0.27 + fold(x * 0.031 * u + seed) * 0.15 + fold(x * 0.083 * u) * 0.08;
      // Granite peaks behind Seoul, softer hills toward Nagoya.
      const far = x => ground - H * (0.06 + (0.05 + 0.2 * smooth(0.45, 0.95, x / W) + 0.06 * smooth(0.4, 0, x / W)) * peaks(x, 2.3));
      ridge(ctx, far, ground, c['ridge-1'], 0.35, sunX);
      mist(ctx, ground - H * 0.05, H * 0.13, night ? 0.25 : 0.6);
      if (side > 170) paintCity(ctx, sunX);
      ridge(ctx, hill, ground, c['ridge-2'], 0, sunX); // Rounded and wooded: no lit rock faces.
      if (tower) {
        paintTower(ctx);
        // Namsan is wooded all over.
        const random = seeded(3);
        const woods = Array.from({ length: 900 }, () => {
          const x = tower.x + (random() + random() - 1) * H * 0.42;
          return { x, y: hill(x) + 2 + random() ** 1.3 * H * 0.13, r: lerp(3.4, 6, random()) / u };
        }).sort((a, b) => a.y - b.y);
        for (const { x, y, r } of woods) if (Math.abs(x - tower.x) > tower.s * 8 || y > tower.y + tower.s * 1.2) tree(ctx, x, y, r, random, 0.62, mix(c['ridge-2'], c.mist, clamp((y - ground + H * 0.16) / H / 0.3)));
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

    // The Summoner's Cup of 2025 is a small 3D model with five-fold symmetry. Its parts are smooth
    // patches, drawn into a depth buffer that keeps the surface normal of every sample; the normal
    // then looks up what polished silver would reflect there. One ornament, turned around the
    // axis, gives the front of the cup and its knobbly outline alike.
    //
    // Points are [across, y, out]: across the face of the pentagon that is being modelled, up from
    // the foot, and out from the axis. The cup is 92 high. The eye is close and level with its neck,
    // so the bowl towers a little and the foot is seen from above, like the real one on its stage.
    const EYE = 46;
    const FAR = 200;
    const FIFTH = TAU / 5;
    const HALF = Math.tan(FIFTH / 2); // Half a side of a pentagon, per unit of its inner radius.
    const [SILVER, GOLD, GEM, SHADE, ONYX, FIN, PANEL, SATIN, CUT, CHROME] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // Which reflections a part gets; see the materials below.
    // Where copies of a part stand: [turn around the axis, 1 or -1 to mirror it]. The cup is its own
    // mirror image, so only the right half of it is modelled and drawn.
    const FRONT = [[0, 1]];
    const FACES = [[0, 1], [FIFTH, 1]];
    const PAIRS = [[0, 1], [FIFTH, 1], [FIFTH, -1]];
    const NEAR = [[0, 1], [FIFTH, -1]]; // What shows from the side of a figure is its near half.
    const CORNERS = [[FIFTH * 0.5, 1], [FIFTH * 1.5, 1]];

    // Smooth curve through [y, value] pairs.
    const through = pairs => y => {
      let i = 0;
      while (i < pairs.length - 2 && y > pairs[i + 1][0]) i++;
      const at = j => pairs[clamp(j, 0, pairs.length - 1)];
      const slope = j => (at(j + 1)[1] - at(j - 1)[1]) / (at(j + 1)[0] - at(j - 1)[0]);
      const span = at(i + 1)[0] - at(i)[0];
      const t = clamp((y - at(i)[0]) / span);
      const k = 1 - t;
      return k * k * (1 + 2 * t) * at(i)[1] + t * t * (3 - 2 * t) * at(i + 1)[1] + span * (k * k * t * slope(i) - t * t * k * slope(i + 1));
    };
    // Smooth curve through points, as a function of 0..1.
    const along = points => {
      const parts = points[0].map((_, j) => through(points.map((p, i) => [i / (points.length - 1), p[j]])));
      return t => parts.map(part => part(t));
    };
    // The front was traced from what the eye sees; this undoes the perspective at a given depth.
    const seen = (x, y, out) => { const k = (FAR - out) / FAR; return [x * k, EYE + (y - EYE) * k, out]; };
    // How far out the bowl's faces stand by height, and the shields in front of them by seen height.
    const wall = through([[58.2, 4.4], [59.2, 5.5], [60.4, 7.2], [61.8, 9.3], [65.6, 12.9], [70, 15.2], [76, 17], [82, 18], [88, 18.6]]);
    const shield = through([[60.2, 13.6], [61.8, 14.5], [64.1, 16.2], [67, 18], [72, 19.8], [78, 20.6], [95, 21.4]]);
    const on = (x, y, lift = 0) => seen(x, y, shield(y) + lift);

    // The model in patches: grids of points with their normals. Nothing in it depends on the size
    // of the window or the colors, so it is worked out once.
    function buildCup() {
      const patches = [];
      // One smooth surface: point(u, v) for u and v in 0..1, as nu x nv cells for every copy.
      function patch(point, nu, nv, copies, material = SILVER) {
        const row = nu + 1;
        const grid = new Float64Array(row * (nv + 1) * 6);
        for (let j = 0, k = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, k += 6) grid.set(point(i / nu, j / nv), k);
        // How the grid changes along a row or a column at its n-th of `count` points. The ends look at
        // two neighbors, or a dome would come to a point at its pole.
        const change = (k, step, n, count) => {
          if (count < 2) return grid[n ? k : k + step] - grid[n ? k - step : k];
          if (!n) return 4 * grid[k + step] - 3 * grid[k] - grid[k + 2 * step];
          return n < count ? grid[k + step] - grid[k - step] : 3 * grid[k] - 4 * grid[k - step] + grid[k - 2 * step];
        };
        const down = row * 6;
        for (let j = 0, k = 0; j <= nv; j++) {
          for (let i = 0; i <= nu; i++, k += 6) {
            const ux = change(k, 6, i, nu);
            const uy = change(k + 1, 6, i, nu);
            const uz = change(k + 2, 6, i, nu);
            const vx = change(k, down, j, nv);
            const vy = change(k + 1, down, j, nv);
            const vz = change(k + 2, down, j, nv);
            const nx = uy * vz - uz * vy;
            const ny = uz * vx - ux * vz;
            const nz = ux * vy - uy * vx;
            const l = Math.hypot(nx, ny, nz) || 1;
            grid[k + 3] = nx / l;
            grid[k + 4] = ny / l;
            grid[k + 5] = nz / l;
          }
        }
        patches.push({ grid, nu, nv, copies, material });
      }

      // Profiles are lists of [radius, height, bulge, material], with an edge at every entry.
      function profile(nodes, draw) {
        for (let i = 1; i < nodes.length; i++) {
          const [[r0, h0], [r1, h1, bulge = 0, material = SILVER]] = [nodes[i - 1], nodes[i]];
          const long = Math.hypot(r1 - r0, h1 - h0) || 1;
          const at = v => { const b = bulge * 4 * v * (1 - v) / long; return [lerp(r0, r1, v) + (h1 - h0) * b, lerp(h0, h1, v) - (r1 - r0) * b]; };
          draw(at, bulge ? 6 : 1, material);
        }
      }
      // The two entries of a dome that is level at its top, so that no dimple shows there.
      const crown = (r, h0, h1, material) => [[r, h0], [0.002, h1, (h1 - h0) / r * Math.hypot(r, h1 - h0) / 4, material]];
      // Turned around the axis of the cup; `wave` lifts it as a function of the angle. It starts a
      // little left of the middle, so that no seam shows there.
      const lathe = (nodes, wave = () => 0) => profile(nodes, (at, rows, material) => patch((u, v) => {
        const a = lerp(-0.17, 1.85, u);
        const [r, y] = at(v);
        return [Math.sin(a) * r, y + wave(a), Math.cos(a) * r];
      }, 32, rows, FRONT, material === SILVER ? CHROME : material));
      // Turned around an axis that points out of a face: jewels, bosses, medallions. `lean` tips it
      // back; `rim` gives another outline than a circle.
      const disc = ([x, y, out], size, nodes, copies, { sides = 0, lean = 0, tall = 1, rim = u => [Math.cos(u * TAU + Math.PI / 2), Math.sin(u * TAU + Math.PI / 2)] } = {}) => profile(nodes, (at, rows, material) => {
        const point = (u, v) => {
          const [r, h] = at(v);
          const [dx, dy] = rim(u).map(q => q * r * size);
          return [x + dx, y + dy * tall, out + h * size - dy * lean];
        };
        // A stone's facets stay flat because each is a patch of its own.
        if (sides) for (let i = 0; i < sides; i++) patch((u, v) => { const [p, q] = [point(i / sides, v), point((i + 1) / sides, v)]; return p.map((n, j) => lerp(n, q[j], u)); }, 1, rows, copies, material);
        else patch(point, Math.round(28 + size * 4), rows, copies, material);
      });
      // A band between two curves; `section` lists [share of the width, height, material, bulge],
      // and `swell` scales the heights along the way.
      const band = (left, right, section, rows, copies, swell = () => 1) => {
        for (let i = 1; i < section.length; i++) {
          const [[w0, h0], [w1, h1, material, bulge = 0]] = [section[i - 1], section[i]];
          patch((u, v) => {
            const [a, b, w] = [left(v), right(v), lerp(w0, w1, u)];
            return [lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w) + (lerp(h0, h1, u) + bulge * 4 * u * (1 - u)) * swell(v)];
          }, bulge ? 7 : 1, rows, copies, material);
        }
      };
      // A limb along a path; radius(v) gives [half width, half depth], and `bow` bends its rings
      // toward the end of the path, as they look on a round arm.
      const limb = (path, radius, copies, rows = 24, material = SILVER, bow = 0) => patch((u, v) => {
        const [p, q, [r, d]] = [path(Math.max(0, v - 0.01)), path(Math.min(1, v + 0.01)), radius(v)];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const a = u * TAU;
        const c0 = path(v);
        const [tx, ty] = [(q[0] - p[0]) / l * r, (q[1] - p[1]) / l * r];
        const ahead = bow * Math.sin(a);
        return [c0[0] - ty * Math.cos(a) + tx * ahead, c0[1] + tx * Math.cos(a) + ty * ahead, c0[2] + Math.sin(a) * d];
      }, 20, rows, copies, material);
      // Walls with a pentagonal plan. Corners are cut by `cut` and hollowed by `hollow`.
      const pentagon = (nodes, cut, hollow = 0) => profile(nodes, (at, rows, material) => {
        patch((u, v) => { const [r, y] = at(v); return [(2 * u - 1) * (r * HALF - cut), y, r]; }, 6, rows, FACES, material);
        patch((u, v) => {
          const [r, y] = at(v);
          const out = r / Math.cos(FIFTH / 2) - cut * Math.sin(FIFTH / 2);
          return [(2 * u - 1) * cut * Math.cos(FIFTH / 2), y, out - hollow * 4 * u * (1 - u)];
        }, hollow ? 8 : 1, rows, CORNERS, material);
      });

      const tools = { patch, lathe, disc, band, limb, pentagon, crown };
      buildBowl(tools);
      buildFigure(tools);
      buildStem(tools);
      buildBase(tools);
      return patches;
    }

    function buildBowl({ patch, band, limb }) {
      patch((u, v) => {
        const y = lerp(58.2, 87.8, v);
        const r = wall(y);
        const a = 2 * u - 1;
        return [a * r * HALF, y, r + 2 * (1 - a * a)];
      }, 14, 40, FACES, PANEL);
      // Rim: a rounded lip over two rails.
      for (const [y, h] of [[87.6, 0.5], [84.7, 0.55], [83.4, 0.55]]) limb(t => [lerp(-13, 13, t), y, wall(y) + 2.2 - 1.6 * (2 * t - 1) ** 2], () => [h, 0.8], FACES, 8);
      // A thin raised line around the crescent.
      limb(along([[11.6, 87], [10.9, 83.4], [9.2, 79.8], [6.6, 76.6]].map(([x, y]) => seen(x, y, wall(y) + 2.2 - x * x / 90))), () => [0.26, 0.4], FRONT, 20);

      // Straps: slabs down the front corners, cut off at a slant. The ones further back hide behind them.
      const edge = along([[15.6, 78.6], [15.3, 74], [14.6, 68], [13.7, 63], [12.7, 59]].map(([x, y]) => [x, y, lerp(14.6, 19.6, (y - 59) / 20)]));
      const strap = (inward, back) => t => { const [x, y, out] = edge(t * (1 - 0.014 * inward)); return seen(x - inward, y, out - back); };
      const face = u => (u < 0.7 ? strap(2.5 * u / 0.7, -0.7 * u / 0.7) : strap(lerp(2.5, 3.7, (u - 0.7) / 0.3), lerp(-0.7, 0.8, (u - 0.7) / 0.3)));
      band(strap(0, 3), strap(0, 0), [[0, 0], [1, 0]], 24, FRONT);
      band(strap(0, 0), strap(2.5, -0.7), [[0, 0], [0.09, 0.35], [1, 0, SILVER, 0.3]], 24, FRONT);
      band(strap(2.5, -0.7), strap(3.7, 0.8), [[0, 0], [1, 0, SILVER, 0.12]], 24, FRONT);
      patch((u, v) => { const [x, y, out] = face(u)(1); return [x, y - 0.4 * v, out - 0.9 * v]; }, 20, 1, FRONT);

      // Shield: a heavy chevron with a polished rim that runs up into the fins, and a plate inside.
      const outer = along([[0, 60.2], [4.5, 63], [8.8, 67.4], [12.3, 72.4], [15.5, 78.6]].map(p => on(...p)));
      const inner = along([[0, 64.3], [3.5, 67], [7.2, 70.9], [11.2, 75], [15.2, 79]].map(p => on(...p)));
      band(outer, inner, [[0, -3], [0, 0.5], [0.05, 1.2], [0.17, 1.25], [0.23, 0.55], [0.86, 1, ONYX, 0.35], [1, -0.2]], 28, FRONT, t => Math.min(1, (1 - t) * 3));
      patch((u, v) => { const [x, y, out] = inner(lerp(0.03, 0.75, v)); return [x * u, y + (1 - u) * v * 2, out - 0.3 + 0.8 * (1 - u)]; }, 6, 14, FRONT);
      // On the side faces only its near arm shows, which tapers down to the collar in the outline.
      const keel = along([[0, 60.3, 13], [4, 63, 15], [8, 67.4, 17], [11, 72.6, 19]].map(p => seen(...p)));
      const crease = along([[0, 63.4, 15], [3.5, 66.6, 16.6], [7.2, 70.9, 18.4], [10.7, 73, 19.1]].map(p => seen(...p)));
      band(keel, crease, [[0, -3], [0, 0.3], [0.1, 0.7], [0.2, 0.3], [1, 0, ONYX, 0.2]], 24, [[FIFTH, -1]]);

      // Fins: four overlapping feathers. Every one ends in a slanting lip of gold and steps out over
      // the next; a silver spine follows their inner edge.
      const feathers = [
        [[[15.9, 98.7], [16.9, 95.9], [17.5, 92.6], [17.6, 89.4]], [[15.7, 98.6], [14.4, 95.4], [13.5, 91], [13.3, 86.2]]],
        [[[17.1, 90.4], [17.1, 87], [16.9, 83.5]], [[12.9, 86.6], [12, 83.4], [11, 80]]],
        [[[16.4, 84.6], [16.4, 81.4], [16, 78.1]], [[10.5, 80.5], [10, 77.6], [9.4, 74.4]]],
        [[[14.7, 79], [13.9, 76.6], [12.9, 74.4]], [[9, 74.9], [9.2, 73.8], [9.6, 72.4]]],
      ];
      for (const [i, sides] of feathers.entries()) {
        const [far, near] = sides.map(along);
        // Every feather lies on the one below; the first is drawn out to a point.
        const thick = v => (i ? 1 : Math.min(1, v * 1.7) ** 0.7);
        const blade = (u, v, h) => {
          const [p, q] = [far(v), near(v)];
          const sag = i < 3 ? 1.3 * u * (1 - u) * v ** 4 : 0; // The lip is a shallow hollow curve.
          return seen(lerp(p[0], q[0], u), lerp(p[1], q[1], u) + sag, 20 + 2.1 * v + h * thick(v));
        };
        const dome = u => 0.9 * Math.sin(0.35 + 2 * u + 0.18 * i);
        patch((u, v) => blade(u, v, dome(u)), 10, 14, FRONT, FIN);
        patch((u, v) => blade(0, v, dome(0) - 3 * u), 1, 14, FRONT);
        patch((u, v) => { const [x, y, out] = blade(1, v, dome(1) - 1.6 * u); return [x - 0.5 * u * thick(v), y, out]; }, 1, 14, FRONT);
        limb(t => blade(1, lerp(0.1, 1, t), dome(1) - 0.1), t => [0.2 * thick(t), 0.25], FRONT, 14);
        if (i < 3) limb(t => { const [x, y, out] = blade(lerp(0.015, 0.99, t), 1, dome(t)); return [x, y - 0.1, out]; }, t => [lerp(0.13, 0.36, t), 0.35], FRONT, 14, GOLD);
      }
    }

    // The figure under the moon, on every face.
    function buildFigure({ patch, disc, band, limb, crown }) {
      const path = points => along(points.map(p => seen(...p)));
      // Crescent: a broad silver blade, hollowed and gilded inside.
      const outside = path([[0, 79.4, 21], [4.4, 80.3, 21], [7.9, 83.4, 21.3], [9.6, 88, 21.8], [9.2, 91.8, 22.2], [7.5, 95, 22.6]]);
      const inside = path([[0, 87.4, 23], [2.8, 87.9, 23], [4.9, 89.3, 23], [6.2, 91.3, 23], [6.9, 93.1, 22.8], [7.4, 94.9, 22.6]]);
      const across = (from, to, height, material, cells = 7) => patch((u, v) => { const [p, q, w] = [outside(v), inside(v), lerp(from(v), to(v), u)]; return [lerp(p[0], q[0], w), lerp(p[1], q[1], w), lerp(p[2], q[2], w) + height(u) * Math.min(1, (1 - v) * 5)]; }, cells, 44, PAIRS, material);
      const lip = t => lerp(0.2, 0.42, smooth(0.6, 0.92, t));
      const fold = t => lerp(0.66, 0.42, smooth(0.5, 0.92, t));
      across(() => 0, () => 0, u => 0.5 - 1.1 * u, SILVER, 1);
      across(() => 0, lip, u => 0.5 + 0.5 * Math.sin(u * Math.PI * 0.8), SILVER);
      across(lip, fold, u => 0.4 - 1.1 * Math.sin(u * Math.PI), GOLD, 10);
      across(fold, () => 1, u => 0.5 + 0.45 * Math.sin(u * Math.PI), ONYX);
      // Moon: a blue dome on stacked rings, with one notched block on top.
      const moon = seen(0, 93.4, 23.4);
      disc(moon, 5.1, [[1, -0.2], [1, 0.02], [0.96, 0.08], [0.82, 0.14, 0.03, ONYX], [0.82, 0.22], [0.78, 0.27], [0.68, 0.29, 0.02], [0.68, 0.36], [0.64, 0.39], [0.57, 0.33], [0.55, 0.4], [0.51, 0.42], [0.48, 0.34]], FACES);
      disc(moon, 5.1, crown(0.49, 0.35, 0.52, GEM), FACES);
      for (const [a, wide, long] of [[-0.6, 0.24, 5.12], [-0.34, 0.24, 5.12], [0, 0.78, 5.4], [0.34, 0.24, 5.12], [0.6, 0.24, 5.12]]) {
        const [sin, cos] = [Math.sin(a), Math.cos(a)];
        const spoke = way => t => { const r = lerp(4.2, long, t); return [sin * r + cos * way * wide, moon[1] + cos * r - sin * way * wide, 24.1]; };
        band(spoke(-1), spoke(1), [[0, -1.4], [0.12, 0.1], [0.88, 0.1], [1, -1.4]], 1, FACES);
      }

      // Hood: one shell from the peak around the cheeks to the neck.
      const hem = path([[0, 88.2, 23.6], [1.3, 87.1, 23.9], [2, 85.6, 24], [3.1, 84.1, 23.8], [4.4, 82.5, 23.4], [4.2, 81, 23.2], [3, 79.7, 23.3], [1.9, 78.5, 23.5], [1.5, 77, 23.7]]);
      const brim = path([[0, 85, 25.4], [0.8, 85, 25.3], [1.7, 84.4, 25.1], [2.7, 83.2, 24.9], [3.2, 82, 24.7], [2.8, 80.9, 24.6], [1.8, 79.7, 24.6], [0.7, 78.5, 24.5], [0, 77.2, 24.3]]);
      band(hem, brim, [[0, -1.4], [0.08, 0], [0.9, 0.1, SILVER, 0.75], [1, -0.7]], 48, PAIRS);
      // The face: a hollow under either cheek, and below them the chin.
      patch((u, v) => {
        const [x, y] = brim(lerp(0.08, 1, v));
        const dent = Math.exp(-(((x * u / 0.93 - 1.5) / 1.1) ** 2) - ((y - 77.4) / 1.5) ** 2);
        return [x * u, y, 24.8 - 1.7 * dent - 0.25 * u * u];
      }, 12, 26, PAIRS, SATIN);
      // Helmet: ridged down the middle, broad at the brow, and drawn down into the nose.
      const mask = through([[80.7, 0.25], [82, 0.55], [83.6, 0.85], [84.6, 1.2], [85.2, 1.85], [86.4, 1.7], [87.6, 1.15], [88.3, 0.1]]);
      const ridge = through([[80.7, 24.8], [82, 25.8], [84.2, 26.6], [85.2, 26.6], [87, 25.8], [88.3, 24.2]]);
      const helmet = (u, y) => seen(mask(y) * u, y, ridge(y) - mask(y) * u ** 1.25 * lerp(0.4, 0.9, smooth(83.5, 85.5, y)));
      const brow = u => 84.4 + 0.8 * u; // Above it the helmet is dark, below it the nose is bright.
      for (const [from, to, material] of [[() => 88.3, brow, ONYX], [brow, () => 80.7, SILVER]]) {
        const at = (u, v) => helmet(u, lerp(from(u), to(u), v));
        patch(at, 8, 18, PAIRS, material);
        patch((u, v) => { const [x, y, out] = at(1, v); return [x, y, out - 1.5 * u]; }, 1, 18, PAIRS, SHADE);
      }
      // The notch in its brow.
      limb(path([[0, 86.5, 26.2], [0.3, 86.65, 25.9], [0.6, 86.8, 25.6]]), () => [0.1, 0.2], PAIRS, 4, SHADE);

      // Arms: a full shoulder out of the neck, broad cuffs, the sleeve down to the elbow, and
      // the forearm and flat hand that come back to lie on the stone's upper corners.
      const arm = path([[2.9, 80.6, 22.4], [4.6, 78.7, 22.8], [6.1, 76.7, 22.7], [7.4, 74.8, 22.3], [8.6, 72.9, 21.8], [9.8, 71, 21]]);
      const thick = t => lerp(2.05, 1.4, smooth(0.15, 0.8, t)) * Math.sqrt(1.02 - Math.max(0, 1 - t / 0.24, (t - 0.82) / 0.18) ** 2);
      limb(arm, t => [thick(t), thick(t) * 0.85], NEAR, 28, SILVER, 0.5);
      for (const [from, to, swell] of [[0.3, 0.42, 0.34], [0.42, 0.53, 0.3], [0.53, 0.62, 0.2]]) {
        limb(t => arm(lerp(from, to, t)), t => { const r = thick(lerp(from, to, t)) + swell * Math.sin(t * Math.PI) ** 0.7; return [r, r * 0.85]; }, NEAR, 8, SATIN, 0.5);
      }
      const fore = path([[10.6, 69.9, 20.7], [9.5, 71.2, 21.6], [7.6, 72.8, 22.6], [5.4, 74.6, 23.4], [3.4, 75.9, 24], [1.9, 76.5, 24.2], [0.7, 76.5, 24.2]]);
      const flesh = through([[0, 0.12], [0.05, 0.75], [0.2, 1.35], [0.42, 1.3], [0.6, 0.9], [0.8, 0.8], [1, 0.35]]);
      limb(fore, t => [flesh(t), flesh(t) * 0.75], NEAR, 40);
      // Fingers, side by side over the back of the hand.
      for (const side of [-0.42, 0, 0.42]) limb(t => { const [x, y, out] = fore(lerp(0.78, 0.99, t)); return [x + side * 0.35, y + side * (1 - 0.35 * t), out + 0.42]; }, t => [0.24, 0.3 * Math.sin(0.3 + t * 2.6)], NEAR, 8);

      // Six-sided sapphire in a deep bezel that hangs forward, and the golden hollows beside it.
      const stone = seen(0, 72.3, 21.7);
      const hang = { sides: 6, lean: -0.5 };
      disc(stone, 3.6, [[0.94, -1.2], [1, -1], [1, 0.2], [0.95, 0.27], [0.83, 0.27], [0.8, 0.16, 0, SHADE]], FACES, hang);
      // Its facets meet above the middle, and those below are broken once more.
      const cut = (i, r, h, up = 0) => { const a = i * TAU / 6 + Math.PI / 2; const [dx, dy] = [Math.cos(a) * r, Math.sin(a) * r + up]; return [stone[0] + dx, stone[1] + dy, stone[2] + h + 0.5 * dy]; };
      const facet = (a, b, d, e) => patch((u, v) => a.map((n, j) => lerp(lerp(n, b[j], u), lerp(d[j], e[j], u), v)), 1, 1, FACES, CUT);
      const heart = cut(0, 0, 2.1, 0.35);
      const corner = Array.from({ length: 7 }, (_, i) => cut(i, 2.9, 0.6));
      const middle = [mix(corner[2], heart, 0.4), cut(3, 1.75, 1.75, -0.1), mix(corner[4], heart, 0.4)];
      for (const i of [0, 1, 4, 5]) facet(corner[i], corner[i + 1], heart, heart);
      for (const i of [0, 1]) {
        facet(corner[i + 2], corner[i + 3], middle[i], middle[i + 1]);
        facet(middle[i], middle[i + 1], heart, heart);
      }
      const petal = along([[1.3, 5], [-0.1, 4.6], [-0.2, 3.2], [-0.8, 1.6], [-1.6, 0.1], [-1.4, -1.2], [-0.1, -1.6], [1.4, -0.7], [2.9, 1.1], [3.9, 2.9], [3.2, 4.3], [1.3, 5]].map(([x, y]) => [(x - 0.9) / 1.12, (y - 0.6) / 1.12]));
      const [px, py, out] = seen(6, 68.2, 20.2);
      disc([px, py, out], 1, [[0.8, -1.6], [1.08, 0.4], [0.98, 0.75], [0.86, 0.6], [0.8, 0.3, 0, GOLD]], NEAR, { rim: petal, lean: -0.45 });
      patch((u, v) => { const [x, y] = petal(u).map(q => q * (1 - v) * 0.8); return [px + x, py + y, out + 0.45 * y + 0.3 - 0.9 * v * (2 - v)]; }, 32, 10, NEAR, GOLD);
    }

    function buildStem({ lathe, disc, limb, crown }) {
      // The bowl sits in a flared cap over the collar.
      lathe([[7.6, 60], [5.3, 59, 0.3], [5.7, 58.8], [5.8, 58], [5.3, 57.7], [6.3, 57.4], [6.4, 56.9], [5.9, 56.6], [5.9, 55.6], [6.4, 55.4], [6.5, 54.4, -0.4], [6, 54.1], [5.4, 53.9], [5.3, 53.4]]);
      // Scroll knobs: a silver roll between two golden ones.
      const knobs = [[0.56, 1], [1.42, 1]];
      for (const [x, r, out, material] of [[0, 1.15, 1.5, SILVER], [-1.25, 0.32, 1.5, GOLD], [1.25, 0.32, 1.5, GOLD], [-1.8, 0.6, 0.7, SILVER], [1.8, 0.6, 0.7, SILVER]]) {
        limb(t => [x * (0.5 + 0.5 * Math.sin(t * Math.PI)), 57.6 - 4.4 * t, 6.2 + out * 1.3 * Math.sin(t * Math.PI) ** 0.7], () => [r, r], knobs, 14, material);
      }
      // Neck: a small cup with a deep swag between two studs, then a double ring.
      lathe([[5.6, 53.6], [4.1, 48.6, 0.35], [4.45, 48.3], [4.45, 47.7], [4.1, 47.5], [4.4, 47.2], [4.4, 46.6], [3.95, 46.3]]);
      limb(t => { const s = 2 * t - 1; const y = 52.7 - 3.7 * (1 - s * s) ** 0.8; const r = lerp(4.1, 5.4, (y - 48.6) / 5) + 0.1; const a = s * 0.6; return [Math.sin(a) * r, y, Math.cos(a) * r]; }, t => { const r = 0.14 + 0.36 * Math.sin(t * Math.PI); return [r, r]; }, FACES, 24);
      disc([0, 52.8, 5.1], 0.62, [[1, -0.5], ...crown(1, 0, 0.8)], CORNERS);
      // Waist with oval bosses, a bell that ends in a ledge, a recess, and the drum with its brim.
      lathe([[3.95, 46.4], [5.1, 42.2, 0.12], [5.5, 41.9], [5.4, 41.2]]);
      disc([0, 44.5, 4.6], 1.2, [[1.1, -0.3], [1.05, 0.25, 0, GOLD], [0.85, 0.3, 0, GOLD], ...crown(0.8, 0.2, 0.75, CHROME)], FACES, { tall: 1.5, lean: 0.2 });
      lathe([[5.2, 41.3], [6.4, 36.9, 0.35], [6.9, 36.6], [6.9, 35.9], [6.2, 35.6], [6.1, 33.7, 0.2], [6.8, 33.4], [6.9, 33]]);
      lathe([[6.9, 33.4], [9.7, 31.7, 0.25], [10, 31.3], [9.6, 30.9], [9.2, 30.4, 0.05], [9.5, 28.9, 0.1], [9.8, 28.7], [9.9, 28], [9.3, 27.7], [8, 27.5]]);
      // A thin garland hangs in a shallow curve between the stones on the brim.
      limb(t => { const s = 2 * t - 1; const y = 31.4 + 1.6 * s * s; const a = s * FIFTH / 2; const r = lerp(10, 7.6, (y - 31.4) / 1.8) - 0.05; return [Math.sin(a) * r, y, Math.cos(a) * r]; }, () => [0.36, 0.4], FACES, 24);
      const set = { sides: 6, lean: 0.5 };
      disc([0, 31.4, 9.4], 2.2, [[1, -0.7], [1, 0.25], [0.88, 0.42], [0.76, 0.42], [0.72, 0.28]], CORNERS, set);
      disc([0, 31.4, 9.4], 2.2, [[0.74, 0.28], [0.002, 0.6, 0, CUT]], CORNERS, set);
      lathe([[8, 27.6], [8.1, 25.9, 0.15], [8.7, 25.5], [8.8, 24.9], [8.2, 24.6], [9.1, 21, 0.25], [10, 20.6], [10.1, 19.9], [9.6, 19.7], [11.2, 17.4, 0.3], [11.6, 16.8]]);
    }

    function buildBase({ patch, disc, pentagon, band, limb, crown }) {
      // Plinth: straight in front, its sides bowed and swept far back.
      const side = (u, inset) => { const bow = 1.3 * Math.sin(u * Math.PI); return [lerp(15.1, 24.2, u) + bow - inset, lerp(19.2, -19, u) + 0.24 * bow - inset * (1 - u)]; };
      const plinth = [[0.2, 0], [0, 2.6], [0.6, 3.1], [7, 3.6]];
      for (let i = 1; i < plinth.length; i++) {
        const at = v => [lerp(plinth[i - 1][0], plinth[i][0], v), lerp(plinth[i - 1][1], plinth[i][1], v)];
        patch((u, v) => { const [inset, y] = at(v); const [x, z] = side(0, inset); return [x * (2 * u - 1), y, z]; }, 6, 1, FRONT);
        patch((u, v) => { const [inset, y] = at(v); const [x, z] = side(u, inset); return [x, y, z]; }, 20, 1, FRONT);
      }
      pentagon([[16.8, 3], [14.9, 13.6, -0.8], [15.1, 14], [14.8, 17], [14.3, 17.6], [13.6, 17.7], [9, 18, 0, ONYX]], 3.2, 1);
      // Medallion: a flat slab, arched and almost upright so that its top stands clear of the body,
      // around a silver ring, a gilded bowl, steps and a boss.
      const lean = 0.05;
      const front = y => 18 - lean * y;
      const foot = [[7.5, -2.4], [11.4, -1.6], [11.5, 4]];
      const round = [[10.2, 9.6], [6.9, 13.8], [3.4, 15.4]];
      // Seen from the side the slab runs up to a corner, and its far edge is straight.
      const slabs = [[[...foot, ...round, [0, 15.9]], FRONT], [[...foot, ...round, [0, 17.6]], [[FIFTH, -1]]], [[...foot.slice(0, 2), [10.6, 4], [8.2, 10], [2, 17.5], [2, 17.5], [0, 17.6]], [[FIFTH, 1]]]];
      const dish = t => { const a = lerp(-1.4, Math.PI / 2, t); const y = 6 + 8.5 * Math.sin(a); return seen(8.5 * Math.cos(a), y, front(y)); };
      for (const [points, copies] of slabs) band(along(points.map(([x, y]) => seen(x, y, front(y)))), dish, [[0, -3.6], [0, 0], [0.1, 0.35], [0.9, 0.35, ONYX, 0.3], [1, 0]], 40, copies);
      const middle = seen(0, 6, front(6));
      disc(middle, 7.8, [[1, 0], [0.86, 0.02, 0.05], [0.68, -0.09, -0.03, GOLD], [0.66, -0.02], [0.61, 0], [0.54, -0.06, 0.02, GOLD], [0.52, 0], [0.47, 0.01], [0.43, -0.04], ...crown(0.43, -0.04, 0.1, ONYX)], FACES, { lean });
      // Our own mark: a bud of three leaves, drawn in raised gold lines on the boss.
      const boss = ([x, y]) => [x, middle[1] + y, middle[2] + 0.85 - 0.1 * (x * x + y * y) - lean * y];
      for (const leaf of [[[0.12, -2.1], [1.2, -1.1], [2.1, 0.1], [2.3, 1.5], [1.5, 0.7], [0.9, -0.4], [0.12, -2.1]], [[0, -1.2], [0.75, 0], [0.62, 1.2], [0, 2.4]]]) limb(along(leaf.map(boss)), () => [0.15, 0.2], PAIRS, 24, GOLD);
      const clasp = way => t => [way * lerp(2.1, 1.3, t), lerp(3.2, 5.4, t), lerp(19, 17.6, t)];
      band(clasp(-1), clasp(1), [[0, -1.6], [0.1, 0.3], [0.3, 0.7], [0.7, 0.7], [0.9, 0.3], [1, -1.6]], 1, FACES);
    }

    // What the metal mirrors, by its normal: 0 is black, 1 is light. The night of the final has tall
    // lamps left and right in a dark hall over a pale floor. By day the room is white, and black
    // screens stand in it, because silver only shows its shape when something dark is near.
    const between = (from, to, soft, v) => smooth(from - soft, from + soft, v) * smooth(to + soft, to - soft, v);
    function room(x, y, hall) {
      const bent = x + 0.08 * y + 0.025 * Math.sin(y * 5); // Nothing mirrored in a curve has a straight edge.
      const level = y + 0.12 * x + 0.04 * Math.sin(x * 6);
      if (hall) {
        let light = 0.07 + 0.12 * smooth(0.1, -0.2, level);
        light = lerp(light, 0.92 - 0.55 * smooth(-0.3, -0.95, y), smooth(-0.13, -0.19, level) * smooth(0.8, 0.7, Math.abs(x)));
        light = lerp(light, 0.98 - 0.35 * smooth(0.1, -0.5, y), between(-0.52, -0.19, 0.02, bent) * between(-0.55, 0.42, 0.025, level));
        light = lerp(light, 0.9 - 0.3 * smooth(0.3, -0.4, y), between(0.2, 0.5, 0.02, bent) * between(-0.55, 0.36, 0.025, level));
        light = lerp(light, 0.75, between(0.5, 0.6, 0.025, level) * smooth(0.6, 0.4, Math.abs(x)));
        return lerp(light, 0.95, Math.max(between(-0.81, -0.76, 0.02, x), 0.85 * between(0.77, 0.81, 0.02, x)) * smooth(0.6, 0.4, Math.abs(y)));
      }
      let light = 0.95 - 0.14 * smooth(-0.1, -0.7, y) - 0.12 * smooth(0.2, 0.9, Math.abs(x));
      light = lerp(light, 0.12 + 0.3 * smooth(0.2, -0.3, level), between(0.1, 0.34, 0.018, bent) * between(-0.3, 0.42, 0.025, level));
      light = lerp(light, 0.08 + 0.35 * smooth(0.1, -0.35, level), between(-0.54, -0.33, 0.018, bent) * between(-0.34, 0.5, 0.025, level));
      light = lerp(light, 0.15 + 0.3 * smooth(0.4, 0.62, level), between(0.42, 0.58, 0.02, level) * smooth(0.7, 0.6, Math.abs(x)));
      light = lerp(light, 0.32, between(-0.62, -0.5, 0.025, level) * smooth(0.6, 0.5, Math.abs(x)));
      return lerp(light, 0.2, between(0.72, 0.82, 0.03, Math.abs(x)));
    }
    function silver(x, y, hall = night) {
      const light = clamp(room(x, y, hall));
      const color = ramp('metal-low', 'metal-sky', 'metal-high', light);
      const warm = 0.5 * smooth(0.25, 0.6, light) * smooth(-0.3, 0.1, y);
      // The scene's own light catches the sides.
      const rim = (night ? 0.8 : 0.3) * between(0.73, 0.84, 0.03, Math.abs(x)) * smooth(0.6, 0.4, Math.abs(y));
      const lit = warm ? mix(color, c.key, warm) : color;
      return rim ? mix(lit, c.rim, rim) : lit;
    }
    // Gold mirrors broad shapes only: a dark side, a bronze one and one bright patch.
    function gilded(x, y) {
      const level = y + 0.35 * x + 0.05 * Math.sin(x * 4);
      let light = 0.66 - 0.56 * smooth(0.06, 0.34, level) + 0.2 * smooth(0.45, 0.7, level);
      light = lerp(light, 0.2, smooth(-0.3, -0.62, level));
      light = lerp(light, 1, Math.max(between(-0.4, -0.1, 0.1, x + 0.4 * y), between(0.2, 0.42, 0.08, x + 0.4 * y)) * between(-0.45, 0.16, 0.1, level));
      const deep = mix(c['gold-dark'], c['metal-low'], 0.72);
      return light < 0.35 ? mix(deep, c['gold-dark'], light / 0.35) : light < 0.7 ? mix(c['gold-dark'], c.gold, (light - 0.35) / 0.35) : mix(c.gold, c['gold-light'], (light - 0.7) / 0.3);
    }
    // The stem is turned, so one broad soft lamp stands in the middle of every tier and bends with
    // its slope; a thin streak follows on the right, and flared parts show a horizon.
    function chrome(x, y) {
      const wide = 1 + 0.5 * y;
      const middle = -0.06 + 0.3 * y;
      let light = (night ? 0.08 : 0.4) + (night ? 0.16 : 0.35) * smooth(0.55, 0.95, Math.abs(x));
      light = lerp(light, night ? 0.04 : 0.12, between(0.34, 0.58, 0.07, Math.abs(x - middle)) * (night ? 0.5 : 0.85));
      light = lerp(light, 0.97, between(middle - 0.36 * wide, middle + 0.32 * wide, 0.09, x));
      light = lerp(light, 0.8, between(middle + 0.58, middle + 0.66, 0.035, x));
      light = lerp(light, night ? 0.1 : 0.2, smooth(0.42, 0.5, y + 0.1 * x * x) * smooth(0.95, 0.75, y));
      light = lerp(light, night ? 0.4 : 0.55, smooth(-0.5, -0.62, y));
      const color = mix(ramp('metal-low', 'metal-sky', 'metal-high', clamp(light)), c.key, 0.4 * smooth(0.5, 0.9, light));
      return mix(color, c.rim, (night ? 0.85 : 0.3) * between(0.86, 0.95, 0.03, Math.abs(x)));
    }
    // Blue glass: deep above, lit from below, with one window in it.
    function sapphire(x, y) {
      const deep = ramp('enamel-dark', 'enamel', 'enamel-light', clamp(0.26 - 0.5 * y + 0.8 * smooth(-0.12, -0.5, y - 0.3 * x) + 0.1 * x));
      return mix(deep, c['metal-high'], 0.85 * smooth(0.16, 0.08, Math.hypot(x + 0.36, (y - 0.42) * 1.3)));
    }
    // Cut stones: every facet has one tone, from navy to pale. Those at the sides turn away from the
    // light, or they would wash out.
    function faceted(x, y) {
      const away = smooth(0.55, 0.85, Math.abs(x));
      return ramp('enamel-dark', 'enamel', 'enamel-light', clamp(0.4 + 0.9 * x * (1 - away) - 0.7 * y - 0.1 * away));
    }
    // Cuffs and cheeks are small and round, so they get one soft light from above and a dim one below.
    const satin = (x, y) => ramp('metal-low', 'metal-sky', 'metal-high', 0.24 + 0.72 * smooth(-0.05, 0.5, y + 0.25 * x) + 0.3 * smooth(-0.4, -0.75, y));
    // Parts turned to the dark hall even by day: black on the left, a lamp's light on the right.
    const onyx = (x, y) => silver(x * 0.6 + 0.15, y * 0.5 + 0.22, true);
    // The fins are black at night and silver by day.
    const fin = (x, y) => (night ? silver(x * 0.6, y * 0.5 + 0.1) : silver(x, y));
    // The bowl's wall is broad and calm: a pearl patch with a curved edge into slate.
    function panel(x, y) {
      const pearl = Math.max(between(0.12, 0.5, 0.07, Math.abs(x)) * smooth(-0.24, -0.1, y - 0.4 * x), between(-0.45, 0.1, 0.09, x) * smooth(-0.34, -0.46, y + 0.3 * x));
      const light = lerp(night ? 0.22 : 0.42, 0.96 - 0.3 * smooth(0.12, -0.3, y), pearl);
      const color = mix(ramp('metal-low', 'metal-sky', 'metal-high', light), c.key, 0.3 * pearl);
      return night ? mix(color, c.rim, 1.4 * pearl * (1 - pearl)) : color;
    }
    const hollow = (x, y) => mix(silver(x, y), c['metal-low'], 0.8);

    // Draws the model at `scale` pixels to a unit, its axis in the middle and its foot at `foot`.
    // Every pixel holds four samples: two rows of two, the odd rows shifted by half a step so that
    // steep edges get more tones. Both halves of the picture come from the same samples.
    function render(patches, width, height, scale, foot) {
      const fine = scale * 2;
      const across = width; // Samples in a row of the right half.
      const rows = height * 2;
      const depth = new Float32Array(across * rows).fill(-1e6);
      const leftward = new Float32Array(across * rows); // The normal, as the reflection sees it.
      const upward = new Float32Array(across * rows);
      const kind = new Uint8Array(across * rows);

      // Corners of the patch at hand, seven numbers each: x and y in samples, z toward the eye,
      // the normal's x and y, and how far its place shifts the reflection.
      const STRIDE = 7;
      const v = new Float64Array(patches.reduce((most, { grid }) => Math.max(most, grid.length), 0) / 6 * STRIDE);
      function triangle(a, b, d, side, material) {
        const ax = v[a];
        const ay = v[a + 1];
        const bx = v[b] - ax;
        const by = v[b + 1] - ay;
        const dx = v[d] - ax;
        const dy = v[d + 1] - ay;
        const area = bx * dy - by * dx;
        if (Math.abs(area) < 1e-6 || ax + Math.max(0, bx, dx) < 0) return;
        const top = Math.max(0, Math.ceil(ay + Math.min(0, by, dy)));
        const bottom = Math.min(rows - 1, Math.floor(ay + Math.max(0, by, dy)));
        // Weights of a, b and d grow by these per sample.
        const ux = dy / area;
        const uy = -dx / area;
        const wx = -by / area;
        const wy = bx / area;
        const sx = -ux - wx;
        const z = v[a + 2];
        const zu = v[b + 2] - z;
        const zw = v[d + 2] - z;
        const n = v[a + 3] * side + v[a + 5];
        const nu = v[b + 3] * side + v[b + 5] - n;
        const nw = v[d + 3] * side + v[d + 5] - n;
        const m = v[a + 4] * side + v[a + 6];
        const mu = v[b + 4] * side + v[b + 6] - m;
        const mw = v[d + 4] * side + v[d + 6] - m;
        const least = Math.min(0, bx, dx) + ax;
        const most = Math.max(0, bx, dx) + ax;
        for (let y = top; y <= bottom; y++) {
          const shift = y & 1 ? 0.25 : -0.25;
          const u0 = (shift - ax) * ux + (y - ay) * uy;
          const w0 = (shift - ax) * wx + (y - ay) * wy;
          const s0 = 1 - u0 - w0;
          // Where the row enters and leaves the triangle.
          let from = least - shift;
          let to = most - shift;
          if (ux > 0) from = Math.max(from, -u0 / ux); else if (ux < 0) to = Math.min(to, -u0 / ux); else if (u0 < 0) continue;
          if (wx > 0) from = Math.max(from, -w0 / wx); else if (wx < 0) to = Math.min(to, -w0 / wx); else if (w0 < 0) continue;
          if (sx > 0) from = Math.max(from, -s0 / sx); else if (sx < 0) to = Math.min(to, -s0 / sx); else if (s0 < 0) continue;
          const first = Math.max(0, Math.ceil(from - 1e-6));
          const last = Math.min(across - 1, Math.floor(to + 1e-6));
          for (let x = first, i = y * across + first; x <= last; x++, i++) {
            const u = u0 + x * ux;
            const w = w0 + x * wx;
            const near = z + u * zu + w * zw;
            if (near <= depth[i]) continue;
            depth[i] = near;
            leftward[i] = n + u * nu + w * nw;
            upward[i] = m + u * mu + w * mw;
            kind[i] = material;
          }
        }
      }
      for (const { grid, nu, nv, copies, material } of patches) {
        const row = nu + 1;
        const count = row * (nv + 1);
        const facing = new Float64Array(count);
        for (const [turn, way] of copies) {
          const sin = Math.sin(turn);
          const cos = Math.cos(turn);
          for (let i = 0; i < count; i++) {
            const k = i * 6;
            const o = i * STRIDE;
            const x = sin * grid[k + 2] + cos * grid[k] * way;
            const z = cos * grid[k + 2] - sin * grid[k] * way;
            const near = FAR / (FAR - z);
            const rise = (grid[k + 1] - EYE) * near;
            // Samples lie in the middle of their cells, and the axis on the edge of the first one.
            v[o] = x * near * fine - 0.5;
            v[o + 1] = (foot - (EYE + rise) * scale) * 2 - 0.5;
            v[o + 2] = z;
            v[o + 3] = sin * grid[k + 5] + cos * grid[k + 3] * way;
            v[o + 4] = grid[k + 4];
            // Seen from another spot, a flat face mirrors another part of the room.
            v[o + 5] = x * near * 0.01;
            v[o + 6] = rise * 0.004;
            facing[i] = (cos * grid[k + 5] - sin * grid[k + 3] * way) * (FAR - z) - v[o + 3] * x + v[o + 4] * (EYE - grid[k + 1]);
          }
          for (let j = 0; j < nv; j++) {
            for (let i = 0; i < nu; i++) {
              const p = j * row + i;
              // Either side of a patch may face us.
              const side = facing[p] + facing[p + 1] + facing[p + row] + facing[p + row + 1] < 0 ? -1 : 1;
              triangle(p * STRIDE, (p + 1) * STRIDE, (p + row + 1) * STRIDE, side, material);
              triangle(p * STRIDE, (p + row + 1) * STRIDE, (p + row) * STRIDE, side, material);
            }
          }
        }
      }

      // Whatever stands in front of its surroundings shades them: compare the depth with blurred
      // copies of itself, on a coarse grid because the shade is soft anyway.
      const cell = Math.max(1, Math.round(fine * 0.42));
      const [gw, gh] = [Math.ceil(across / cell) + 1, Math.ceil(rows / cell) + 1];
      const filled = new Float32Array(gw * gh);
      const sum = new Float32Array(gw * gh);
      for (let y = 0; y < rows; y += 2) {
        for (let x = 0, i = y * across; x < across; x += 2, i += 2) {
          if (!kind[i]) continue;
          const g = ((y / cell) | 0) * gw + ((x / cell) | 0);
          filled[g]++;
          sum[g] += depth[i];
        }
      }
      const blur = (source, radius) => {
        let from = source;
        for (const [step, count, lines, stride] of [[1, gw, gh, gw], [gw, gh, gw, 1], [1, gw, gh, gw], [gw, gh, gw, 1]]) {
          const to = new Float32Array(from.length);
          for (let n = 0; n < lines; n++) {
            let total = 0;
            for (let k = -radius; k < count; k++) {
              if (k + radius < count) total += from[n * stride + (k + radius) * step];
              if (k - radius > 0) total -= from[n * stride + (k - radius - 1) * step];
              if (k >= 0) to[n * stride + k * step] = total;
            }
          }
          from = to;
        }
        return from;
      };
      const surround = radius => { const weight = blur(filled, radius); return blur(sum, radius).map((value, i) => (weight[i] ? value / weight[i] : -1e3)); };
      const [close, wide] = [surround(1), surround(3)];
      // How much light a sample keeps from under the parts above it.
      const open = (mean, strength, lift, x, y, z) => {
        const gx = Math.max(0, x / cell - 0.5);
        const gy = Math.max(0, y / cell - 0.5 - lift); // Light comes from above.
        const x0 = gx | 0;
        const y0 = gy | 0;
        const g = y0 * gw + x0;
        const fx = gx - x0;
        const fy = gy - y0;
        const rise = (mean[g] * (1 - fx) + mean[g + 1] * fx) * (1 - fy) + (mean[g + gw] * (1 - fx) + mean[g + gw + 1] * fx) * fy - z - 0.1;
        return rise <= 0 ? 1 : 1 - Math.min(0.62, Math.min(1.6, rise) * strength);
      };

      // Colors by material and normal, worked out when first needed; -1 marks an empty entry.
      const SIZE = 192;
      const REACH = 1.5; // Normals plus the shift for their place stay within this.
      const materials = [silver, gilded, sapphire, hollow, onyx, fin, panel, satin, faceted, chrome];
      const colors = JSON.stringify(c);
      if (kept.colors !== colors) Object.assign(kept, { colors, mirrored: new Float32Array(SIZE * SIZE * 3 * materials.length).fill(-1) });
      const table = kept.mirrored;
      const entry = (material, tx, ty) => {
        const k = ((material * SIZE + ty) * SIZE + tx) * 3;
        if (table[k] < 0) table.set(materials[material]((tx / (SIZE - 1) * 2 - 1) * REACH, (ty / (SIZE - 1) * 2 - 1) * REACH), k);
        return k;
      };
      const place = value => Math.max(0, Math.min(SIZE - 1.001, (value / REACH + 1) / 2 * (SIZE - 1)));
      const dark = Float32Array.from(c['metal-low'], value => value * 0.55); // The deepest shade.
      const high = Float32Array.from(c['metal-high']);
      const image = new ImageData(width, height);
      const { data } = image;
      const half = width / 2;
      const step = Math.max(1, Math.round(fine * 0.07));
      const below = step * across;
      const tone = new Float64Array(6); // Right half's color, then the left half's.
      const add = (material, nx, ny, shade, glint, share) => {
        const py = place(ny);
        const ty = py | 0;
        const fy = py - ty;
        // tone += lerp(lerp(dark, color, shade), high, glint) * share, with what both halves have in
        // common worked out first.
        const dim = (1 - shade) * (1 - glint) * share;
        const lit = shade * (1 - glint) * share;
        const flash = glint * share;
        for (let o = 0; o < 6; o += 3) {
          const px = place(o ? -nx : nx);
          const tx = px | 0;
          const fx = px - tx;
          const p = entry(material, tx, ty);
          const q = entry(material, tx + 1, ty);
          const r = entry(material, tx, ty + 1);
          const s = entry(material, tx + 1, ty + 1);
          const w0 = (1 - fx) * (1 - fy) * lit;
          const w1 = fx * (1 - fy) * lit;
          const w2 = (1 - fx) * fy * lit;
          const w3 = fx * fy * lit;
          tone[o] += table[p] * w0 + table[q] * w1 + table[r] * w2 + table[s] * w3 + dark[0] * dim + high[0] * flash;
          tone[o + 1] += table[p + 1] * w0 + table[q + 1] * w1 + table[r + 1] * w2 + table[s + 1] * w3 + dark[1] * dim + high[1] * flash;
          tone[o + 2] += table[p + 2] * w0 + table[q + 2] * w1 + table[r + 2] * w2 + table[s + 2] * w3 + dark[2] * dim + high[2] * flash;
        }
      };
      // Sharp convex edges catch the light and creases lose it.
      const bend = (i, x) => {
        const back = x < step ? i : i - step; // The row ends at the axis.
        if (kind[i] === GEM || Math.abs(depth[back] + depth[i + step] - 2 * depth[i]) + Math.abs(depth[i - below] + depth[i + below] - 2 * depth[i]) > 0.5) return 0;
        return leftward[i + step] - leftward[back] + upward[i - below] - upward[i + below];
      };
      const inset = Math.ceil(step / 2);
      for (let y = inset; y < height - inset; y++) {
        for (let x = 0, a = y * 2 * across; x < half - inset; x++, a += 2) {
          const b = a + 1;
          const d = a + across;
          const e = d + 1;
          const covered = (kind[a] ? 1 : 0) + (kind[b] ? 1 : 0) + (kind[d] ? 1 : 0) + (kind[e] ? 1 : 0);
          if (!covered) continue;
          tone.fill(0);
          // Inside a smooth surface one look at the room serves all four samples.
          const calm = kind[a] === kind[e] && kind[b] === kind[d] && kind[a] === kind[b]
            && Math.abs(leftward[a] - leftward[e]) + Math.abs(leftward[b] - leftward[d]) + Math.abs(upward[a] - upward[e]) + Math.abs(upward[b] - upward[d]) < 0.12
            && Math.abs(depth[a] - depth[e]) + Math.abs(depth[b] - depth[d]) < 1;
          for (let j = 0; j < (calm ? 1 : 4); j++) {
            const o = (j < 2 ? a : d) + (j & 1);
            if (!kind[o]) continue;
            const z = depth[o];
            const turn = bend(o, x * 2 + (j & 1));
            const glint = turn > 0.25 ? Math.min(0.7, (turn - 0.25) * 0.9) : 0;
            const shade = open(close, 0.34, 0.5, x * 2, y * 2, z) * open(wide, 0.11, 1.8, x * 2, y * 2, z) * (turn < -0.25 ? Math.max(0.55, 1 + (turn + 0.25) * 0.6) : 1);
            const nx = calm ? (leftward[a] + leftward[b] + leftward[d] + leftward[e]) / 4 : leftward[o];
            const ny = calm ? (upward[a] + upward[b] + upward[d] + upward[e]) / 4 : upward[o];
            const share = calm ? 1 : 1 / covered;
            add(kind[o] - 1, nx, ny, shade, glint, share);
          }
          const to = (y * width + half + x) * 4;
          const mirror = (y * width + half - 1 - x) * 4;
          for (let j = 0; j < 3; j++) {
            data[to + j] = tone[j];
            data[mirror + j] = tone[j + 3];
          }
          data[to + 3] = data[mirror + 3] = covered * 63.75;
        }
      }
      return image;
    }

    // Units: the cup stands on y = 0; the dais goes down to 13.
    function paintDais(ctx, step) {
      const slab = (r0, y0, r1, y1) => ({ curve: [[r0, y0], [lerp(r0, r1, 0.33), lerp(y0, y1, 0.33)], [lerp(r0, r1, 0.67), lerp(y0, y1, 0.67)], [r1, y1]], material: stone });
      halo(ctx, 0, 13, 46, c['tree-dark'], 0.75, 0.24);
      ctx.save();
      ctx.scale(1, LOOK); // We look further down on this than on the battlefield's other rings.
      revolve(ctx, [slab(35, 8, 34.6, 6.4), slab(34.6, 6.4, 31.6, 6.4), slab(31.6, 6.4, 31, 0.5), slab(31, 0.5, 30.4, 0), slab(30.4, 0, 12, 0)], step);
      const hoop = (r, y, from, to) => Array.from({ length: 41 }, (_, i) => { const a = lerp(from, to, i / 40); return [Math.sin(a) * r, y + Math.cos(a) * r * TILT]; });
      for (const [r, y, from, to] of [[31.1, 1.4, -1.5, 1.5], [31.6, 5.4, -1.5, 1.5], [31.3, 3.4, -1.35, -0.2], [31.3, 3.4, 0.2, 1.35]]) {
        line(ctx, hoop(r, y + 0.2, from, to), rgb(c['stone-light'], 0.4), 0.18);
        line(ctx, hoop(r, y, from, to), rgb(c['stone-dark'], 0.6), 0.2);
      }
      line(ctx, hoop(30.6, 0.1, -1.5, 1.5), rgb(c['stone-light'], 0.8), 0.2);
      ctx.restore();
      ctx.save();
      ctx.translate(-3.7, 9.6);
      ctx.scale(3.6, 3.6);
      ctx.lineJoin = 'round';
      LETTERS.forEach(([x, path]) => {
        ctx.save();
        ctx.translate(x, 0);
        for (const [dy, color, width] of [[0.05, rgb(c['stone-light'], 0.3), 0.15], [-0.03, rgb(c['stone-dark']), 0.17], [0, rgb(c.letter), 0.12]]) {
          ctx.translate(0, dy);
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.stroke(path);
          ctx.translate(0, -dy);
        }
        ctx.restore();
      });
      ctx.restore();
      halo(ctx, 1.5, 0.8, 31, c['stone-dark'], 1, 0.22); // Contact shadow of the foot.
    }
    // `scale` is the number of pixels to a unit in the canvas behind ctx.
    function paintCup(ctx, scale) {
      paintDais(ctx, 2 / scale);
      kept.model ??= buildCup();
      const width = Math.ceil(30 * scale) * 2;
      const foot = Math.round(101 * scale);
      // The last two pictures are kept, so that a change of skin or a switch between light and dark
      // and back need not work them out again.
      const key = `${scale} ${JSON.stringify(c)}`;
      if (!kept.cups.has(key)) {
        const image = render(kept.model, width, Math.ceil(107 * scale), scale, foot);
        if (kept.cups.size > 1) kept.cups.delete(kept.cups.keys().next().value);
        kept.cups.set(key, layer(width, image.height, 1, l => l.putImageData(image, 0, 0)));
      }
      // Pixel on pixel, so nothing blurs the edges.
      const { e, f } = ctx.getTransform();
      ctx.setTransform(1, 0, 0, 1, Math.round(e) - width / 2, Math.round(f) - foot);
      ctx.drawImage(kept.cups.get(key), 0, 0);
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
          if (cup.s) paintCup(l, cup.s * fine);
        }),
        crystal: layer(24 * nexus.s, 48 * nexus.s, fine, l => { l.scale(nexus.s, nexus.s); if (nexus.s) crystal(l, 12, 24, 15, 44); }),
        mote: layer(24, 24, 1, l => { halo(l, 12, 12, 12, c.mote, 0.9); halo(l, 12, 12, 5, c['core-light'], 1); }),
        glow: layer(128, 128, 1, l => halo(l, 64, 64, 64, night ? c.core : c['core-light'], 1)),
      };
    }

    // ---- Moving parts ----

    const progress = SearcherSkins.opening();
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
      const left = box.left * 0.5;
      for (const [x, lean, sway, alpha] of [[right, -0.52, 0.06, 0.5], [right, -0.2, 0.05, 0.62], [right, 0.12, 0.05, 0.6], [right, 0.4, 0.06, 0.45], [left, 0.44, 0.06, 0.26], [left, 0.14, 0.05, 0.22], [left, -0.2, 0.05, 0.2]]) {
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
        // Waves of light walk toward the cup.
        const gap = lane.length / 4;
        ctx.strokeStyle = night ? '#fff' : rgb(c['core-light']);
        for (const [length, width, alpha] of [[26, 2.6, 0.45], [9, 3.6, 0.95]]) {
          ctx.setLineDash([length * size, gap - length * size]);
          ctx.lineDashOffset = -(t * 26 * size + i * gap * 0.37 + (26 - length) * size);
          ctx.globalAlpha = alpha;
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
      const [dx, dy] = [[-25.4, 90], [-15.8, 98.2], [-1.4, 94.2], [15.8, 98.2], [25.4, 90]][Math.floor(turn) % 5];
      const long = 6.5 * s * flare;
      const thin = 0.42 * s * flare;
      ctx.globalAlpha = flare * 0.95;
      ctx.fillStyle = rgb(c.key);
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

    return SearcherSkins.canvasLayer({
      fps: 75,
      resize,
      colors: readColors,
      draw(ctx, t) {
        if (pending && (!art || still.matches || performance.now() - pending.at > 160)) layout(pending.width, pending.height);
        if (!W || !H) return; // Nothing to paint, and shares of the size would divide by zero.
        art ??= paintArt(ctx);
        ctx.save();
        if (pending) ctx.scale(pending.width / W, pending.height / H);
        const part = progress();
        const { cup, nexus } = place;
        ctx.drawImage(art.sky, 0, 0, W, H);
        drawBeams(ctx, t);
        ctx.drawImage(art.land, 0, art.top, W, H - art.top);
        drawRing(ctx, nexus.x, nexus.y, nexus.s * 38, t * 0.05, 0.3, 0.5, part);
        drawRing(ctx, cup.x, cup.y + cup.s * 12, cup.s * 44, -t * 0.04, 0.2, 0.55, part);
        drawLanes(ctx, t, part);
        drawNexus(ctx, t, part);
        drawConfetti(ctx, t, part); // Behind the cup, so nothing dirties its metal.
        drawCup(ctx, t, part);
        drawMotes(ctx, t, part);
        ctx.restore();
      },
    });
  },
});
