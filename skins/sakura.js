"use strict";

// Cherry blossom (樱花) as a loose transparent watercolor on cold-pressed paper. A mature
// branch sweeps in from the upper left over a quiet river with trees receding on the far
// bank. Light mode leaves white paper as the light; dark mode floods it with indigo and
// lights the blossoms from below.
//
// There are no flat shapes: wash() simulates a glaze. A blurred mask says roughly where the
// brush went; noise breaks its outline, and the distance to that outline decides how much
// pigment settles there, so it pools at the edges, granulates in the paper's hollows and
// pushes backruns. Glazes accumulate in a float buffer and are cached. The paint functions
// are generators that yield after a glaze or two, so a picture is painted over several frames
// without a stall; after that each frame only places the cached sheets and the petals.
SearcherSkins.define('sakura', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    // Seeded, so a repaint gives the same picture.
    const noise = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };

    let W = 0;
    let H = 0;
    let s = 1;             // Pixels per design unit (the design is 1440 x 820).
    let c = {};            // Pigments as [r, g, b].
    let night = false;
    let art = null;        // Cached sheets, with the page size they were painted for.
    let work = null;       // The painting in progress.
    let stale = null;      // When the sheets went out of date, or null.
    let petals = [];
    let clock = 0;

    /* ---------- Paper and noise ---------- */

    const SIZE = 512;      // Side of the noise tiles, a power of two.
    // Tileable gradient noise, `cells` across, halving its scale each octave; 0..255.
    function noiseTile(cells, octaves, gain, seed) {
      const random = noise(seed);
      const sum = new Float32Array(SIZE * SIZE);
      for (let o = 0, amp = 1; o < octaves; o++, amp *= gain, cells *= 2) {
        const step = SIZE / cells;
        const gx = new Float32Array(cells * cells);
        const gy = new Float32Array(cells * cells);
        for (let i = 0; i < gx.length; i++) {
          const angle = random() * TAU;
          gx[i] = Math.cos(angle) * amp;
          gy[i] = Math.sin(angle) * amp;
        }
        const curve = Float32Array.from({ length: step }, (_, i) => ease(0, 1, i / step));
        for (let y = 0; y < SIZE; y++) {
          const v = (y % step) / step;
          const row = Math.floor(y / step) * cells;
          const below = (row + cells) % (cells * cells);
          const ky = curve[y % step];
          for (let cell = 0, at = y * SIZE; cell < cells; cell++) {
            const next = (cell + 1) % cells;
            const [a, b, d, e] = [row + cell, row + next, below + cell, below + next];
            for (let i = 0; i < step; i++, at++) {
              const u = i / step;
              const top = gx[a] * u + gy[a] * v;
              const low = gx[d] * u + gy[d] * (v - 1);
              const p = top + (gx[b] * (u - 1) + gy[b] * v - top) * curve[i];
              sum[at] += p + (low + (gx[e] * (u - 1) + gy[e] * (v - 1) - low) * curve[i] - p) * ky;
            }
          }
        }
      }
      let spread = 0;
      for (const value of sum) spread += value * value;
      spread = Math.sqrt(spread / sum.length);
      return Uint8ClampedArray.from(sum, value => 128 + value / spread * 52);
    }
    const { cloud, tooth } = this.tiles ??= { cloud: noiseTile(4, 6, 0.5, 3), tooth: noiseTile(64, 3, 0.75, 8) };

    /* ---------- The brush ---------- */

    // A buffer of premultiplied floats covering a rectangle given in design units;
    // `detail` is buffer pixels per unit.
    function buffer(x, y, width, height, detail) {
      const w = Math.max(1, Math.ceil(width * detail));
      const h = Math.max(1, Math.ceil(height * detail));
      return { x, y, w, h, detail, width: w / detail, height: h / detail, data: new Float32Array(w * h * 4) };
    }
    const [stencil, scratch] = [0, 1].map(() => document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
    const STEPS = 1024;
    // Pigment by depth inside the outline: a dark rim and a paler body, or a wet edge without a rim.
    const rims = Float32Array.from({ length: STEPS }, (_, i) => ease(0, 0.035, i / STEPS) * Math.exp(-i / STEPS * 9));
    const bodies = Float32Array.from({ length: STEPS }, (_, i) => ease(0, 0.045, i / STEPS));
    const melts = Float32Array.from({ length: STEPS }, (_, i) => ease(0, 0.62, i / STEPS));
    // Backruns: water pushed pigment outward into a crinkled dark line and left a pale pool.
    const runs = Float32Array.from({ length: 256 }, (_, i) => {
      const d = i / 255 - 0.6;
      return d < 0 ? 0.55 * Math.exp(d * 26) : -0.62 * Math.exp(-d * 9) * ease(0, 0.02, d);
    });
    const colorTables = new Map();
    function colorTable(name) {
      if (!colorTables.has(name)) {
        const [thin, deep] = [c[name], c[`${name}-deep`]];
        const table = new Float32Array(512 * 4); // By density 0..2.
        for (let i = 0; i < 512; i++) {
          const density = i / 256;
          const alpha = 1 - Math.exp(-density * 2.3);
          const t = ease(0.1, 1.35, density);
          for (let k = 0; k < 3; k++) table[i * 4 + k] = lerp(thin[k], deep[k], t) * alpha;
          table[i * 4 + 3] = alpha;
        }
        colorTables.set(name, table);
      }
      return colorTables.get(name);
    }

    // Lays one glaze. shape(ctx) paints the opaque mask in design units.
    //   load   amount of pigment         rim    pooling at the edges
    //   rough  how far noise moves them  wet    0..1, how much of the outline is lost
    //   blur   softness of the mask      grain  granulation
    //   run    strength of backruns      dry    skipped hollows, for a dry brush
    //   fall   [from, to] heights over which water thins it to nothing
    //   area   [x, y, w, h] to touch     cell   buffer pixels per mask pixel
    //   core   how much stays inside the rim
    function wash(target, pigment, shape, { load = 0.3, rim = 0.5, core = 1, rough = 0.5, wet = 0.2, blur = 5, grain = 0.4, run = 0.3, dry = 0, fall, area, cell = 4, seed = 0 } = {}) {
      const { w, h, detail, data } = target;
      const x0 = area ? clamp(Math.floor((area[0] - target.x) * detail), 0, w) : 0;
      const y0 = area ? clamp(Math.floor((area[1] - target.y) * detail), 0, h) : 0;
      const x1 = area ? clamp(Math.ceil((area[0] + area[2] - target.x) * detail), 0, w) : w;
      const y1 = area ? clamp(Math.ceil((area[1] + area[3] - target.y) * detail), 0, h) : h;
      if (x1 <= x0 || y1 <= y0) return;
      const k = detail / cell;
      const pad = Math.ceil(blur * k * 2.5); // Or the blur would fade the wash at the edge of the page.
      const mw = Math.ceil((x1 - x0) / cell) + 1 + pad * 2;
      const mh = Math.ceil((y1 - y0) / cell) + 1 + pad * 2;
      for (const { canvas } of [stencil, scratch]) {
        canvas.width = mw;
        canvas.height = mh;
      }
      stencil.setTransform(k, 0, 0, k, pad - target.x * k - x0 / cell, pad - target.y * k - y0 / cell);
      stencil.lineCap = 'round';
      stencil.lineJoin = 'round';
      shape(stencil);
      if (blur * k > 0.3) scratch.filter = `blur(${blur * k}px)`;
      scratch.drawImage(stencil.canvas, 0, 0);
      const mask = scratch.getImageData(0, 0, mw, mh).data;
      const colors = colorTable(pigment);
      // Noise is sampled in design units, so the picture is the same at every pixel density.
      // Both samples are turned, or edges would run along the axes of the noise grid.
      const ox = 1e4 + seed * 197 % SIZE;
      const oy = 1e4 + seed * 331 % SIZE;
      const [nc, ns] = [Math.cos(0.47) / detail, Math.sin(0.47) / detail];
      const [fc, fs] = [Math.cos(1.13) * 0.37 / detail, Math.sin(1.13) * 0.37 / detail];
      const sharp = bodies.map((body, i) => body * core + rims[i] * rim * 3);
      const losses = runs.map((_, f) => clamp(wet + (f - 128) / 128 * Math.min(wet, 1 - wet) * 2));
      const flows = runs.map((value, f) => 1 + (f - 128) * 0.0045 + value * run);
      const settle = grain * 0.0045;
      const shift = rough * 1.1 / 255;
      const dryBelow = Math.max(0.02, (0.5 - 127 * shift) / (1 + rough * 0.5)); // No noise reaches paint from here.
      for (let y = y0; y < y1; y++) {
        const my = (y - y0) / cell;
        const top = Math.floor(my) + pad;
        const fy = my + pad - top;
        const upper = top * mw * 4 + 3;
        const lower = Math.min(mh - 1, top + 1) * mw * 4 + 3;
        const wx = target.x * detail;
        const wy = y + target.y * detail;
        const [nx, ny] = [ox + wx * nc - wy * ns, oy + wx * ns + wy * nc];
        const [fx, fz] = [oy + wx * fc - wy * fs, ox + wx * fs + wy * fc];
        const strength = fall ? load * ease(fall[1], fall[0], y / detail + target.y) : load;
        const toothRow = (y & (SIZE - 1)) * SIZE;
        for (let col = pad, x = x0; x < x1; col++, x += cell) {
          const right = Math.min(col + 1, mw - 1);
          const a = lerp(mask[upper + col * 4], mask[lower + col * 4], fy) / 255;
          const b = lerp(mask[upper + right * 4], mask[lower + right * 4], fy) / 255;
          if (a < dryBelow && b < dryBelow) continue;
          const slope = (b - a) / cell;
          // Depth gained per pixel here; the first pixel or two inside the outline are partly covered.
          const drop = (mask[lower + col * 4] - mask[upper + col * 4]) / 255 / cell;
          const cover = 1 / (0.012 + Math.sqrt(slope * slope + drop * drop) * 1.7);
          const end = Math.min(x + cell, x1);
          for (let px = x, m = a; px < end; px++, m += slope) {
            const n = cloud[((ny + px * ns) & (SIZE - 1)) * SIZE + ((nx + px * nc) & (SIZE - 1))];
            const t = tooth[toothRow + (px & (SIZE - 1))];
            const depth = m * (1 + rough * 0.5) - 0.5 + (n - 128) * shift - dry * t / 255;
            if (depth <= 0 || m <= 0.02) continue;
            const at = Math.min(STEPS - 1, (depth * STEPS) | 0);
            const f = Math.max(0, Math.min(255, cloud[((fz + px * fs) & (SIZE - 1)) * SIZE + ((fx + px * fc) & (SIZE - 1))] + ((n - 128) >> 2)));
            const lost = losses[f];
            const density = strength * Math.min(1, depth * cover, (m - 0.02) * 9) * (sharp[at] * (1 - lost) + melts[at] * lost) * (flows[f] + (n - 128) * 0.002 + (128 - t) * settle);
            const i = Math.min(511, Math.max(0, density * 256) | 0) * 4;
            const keep = 1 - colors[i + 3];
            const o = (y * w + px) * 4;
            data[o] = data[o] * keep + colors[i];
            data[o + 1] = data[o + 1] * keep + colors[i + 1];
            data[o + 2] = data[o + 2] * keep + colors[i + 2];
            data[o + 3] = data[o + 3] * keep + colors[i + 3];
          }
        }
      }
    }
    // The buffer as a canvas; finish(ctx) adds fine lines in design units.
    function dryOff(source, finish) {
      const { w, h, data, detail } = source;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(w, h);
      const out = image.data;
      for (let i = 0; i < out.length; i += 4) {
        const alpha = data[i + 3];
        if (alpha < 0.002) continue;
        out[i] = data[i] / alpha;
        out[i + 1] = data[i + 1] / alpha;
        out[i + 2] = data[i + 2] / alpha;
        out[i + 3] = alpha * 255;
      }
      ctx.putImageData(image, 0, 0);
      if (finish) {
        ctx.scale(detail, detail);
        ctx.translate(-source.x, -source.y);
        ctx.lineCap = 'round';
        finish(ctx);
      }
      return { canvas, x: source.x, y: source.y, width: source.width, height: source.height };
    }

    /* ---------- Shapes ---------- */

    function blob(ctx, x, y, rx, ry = rx, turn = 0, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // A smooth line through [x, y, width] points, as [x, y, half width].
    function smooth(points, steps = 10) {
      const at = i => points[clamp(i, 0, points.length - 1)];
      const line = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = i ? 1 : 0; k <= steps; k++) {
          const t = k / steps;
          const spline = d => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t +
            (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t ** 3);
          line.push([spline(0), spline(1), lerp(p1[2], p2[2], t) / 2]);
        }
      }
      return line;
    }
    function ribbon(line, offset = 0, thin = 1) {
      const left = [];
      const right = [];
      line.forEach(([x, y, r], i) => {
        const [ax, ay] = line[Math.max(0, i - 1)];
        const [bx, by] = line[Math.min(line.length - 1, i + 1)];
        const d = Math.hypot(bx - ax, by - ay) || 1;
        const [nx, ny] = [-(by - ay) / d, (bx - ax) / d]; // Points down for a branch going right.
        left.push(`${x + nx * r * (offset - thin)} ${y + ny * r * (offset - thin)}`);
        right.unshift(`${x + nx * r * (offset + thin)} ${y + ny * r * (offset + thin)}`);
      });
      return new Path2D(`M${left.join('L')}L${right.join('L')}Z`);
    }
    // One petal of unit length, notched at the tip.
    const PETAL = new Path2D('M0 0C.2 -.1 .5 -.42 .43 -.74C.4 -.92 .24 -1.01 .12 -.99C.07 -.98 .03 -.95 0 -.91C-.04 -.95 -.09 -.98 -.15 -.98C-.28 -1 -.42 -.9 -.43 -.72C-.47 -.4 -.2 -.1 0 0Z');
    const corolla = petals => {
      const path = new Path2D();
      for (const i of petals) path.addPath(PETAL, new DOMMatrix().rotate(i * 72));
      return path;
    };
    const WHOLE = corolla([0, 1, 2, 3, 4]);
    // Neighbors go down in separate glazes, so their overlaps and edges stay visible.
    const GLAZES = [[0, 2], [1, 3], [4]];
    const PARTS = GLAZES.map(corolla);

    // Loose graphite under the paint: the pressure comes and goes along the line.
    function pencil(ctx, line, index) {
      const path = new Path2D(`M${line.map(([x, y]) => `${x} ${y}`).join('L')}`);
      ctx.save();
      ctx.strokeStyle = `rgb(${c.pencil} / 0.34)`;
      ctx.lineWidth = 0.75;
      ctx.stroke(path);
      ctx.lineWidth = 1.05;
      ctx.setLineDash([46, 21, 13, 34, 71, 17, 28, 9]);
      ctx.lineDashOffset = index * 53;
      ctx.stroke(path);
      ctx.restore();
    }

    /* ---------- The far side of the river ---------- */

    // x runs left from the right edge and y up from the bottom edge, in design units.
    const HORIZON = 176;
    // Trees in loose groups, nearer and larger toward the right: x, size, trunk.
    const TREES = [[4, 124, 2], [122, 78, 1], [214, 112, 3], [312, 50, 0], [386, 78, 2], [446, 40, 0], [548, 40, 1], [584, 26, 0], [668, 25, 3], [696, 16, 0], [744, 13, 0], [766, 9, 0]];
    // Trunks as [x, up, width] lines in tree sizes: none to be seen, leaning, split at the ground, forked high.
    const TRUNKS = [
      [],
      [[[0, -0.04, 0.075], [0.05, 0.2, 0.052], [0.19, 0.44, 0.036], [0.34, 0.66, 0.012]], [[0.09, 0.28, 0.03], [-0.03, 0.46, 0.02], [-0.16, 0.58, 0.008]]],
      [[[-0.02, -0.04, 0.062], [-0.1, 0.18, 0.046], [-0.17, 0.44, 0.03], [-0.34, 0.68, 0.01]], [[0.03, -0.04, 0.05], [0.09, 0.24, 0.036], [0.13, 0.52, 0.024], [0.26, 0.74, 0.008]]],
      [[[0, -0.04, 0.066], [-0.035, 0.26, 0.05], [0.02, 0.5, 0.034], [-0.03, 0.8, 0.01]], [[-0.02, 0.38, 0.03], [0.14, 0.54, 0.02], [0.32, 0.6, 0.008]]],
    ];
    function plantTrees() {
      const random = noise(21);
      return TREES.map(([left, size, trunk]) => {
        const flip = random() < 0.5 ? -1 : 1;
        // Two or three clumps of blossom with a gap between them: x, base, half width, height.
        const clumps = [[-0.04, 0.62, 0.46, 0.5], [0.44, 0.5, 0.27, 0.36], [-0.46, 0.44, 0.24, 0.3]].slice(0, size > 30 ? 3 : 2)
          .map(clump => clump.map(value => value * lerp(0.82, 1.18, random())));
        return { x: W / s - left, y: H / s - (HORIZON - 1 - 22 * (size / 110) ** 1.2), size, trunk, flip, clumps, seed: random() * 999 };
      });
    }
    // A crown is many small flattened dabs: broken along the top, flat and drooping below.
    // Tone 0 covers all of it, 1 its shaded undersides, 2 a few accents.
    function crown(ctx, { x, y, size, flip, clumps, seed }, tone) {
      const roll = noise(seed + tone);
      for (const [dx, base, rx, height] of clumps) {
        for (let i = 0; i < [20 + size * 0.7, 10 + size * 0.3, 4 + size * 0.1][tone]; i++) {
          const across = (roll() + roll() - 1) * 1.15;
          const top = Math.sqrt(Math.max(0.04, 1 - across * across));
          const up = roll() ** 1.15 * [1, 0.5, 0.9][tone] * top;
          const droop = roll() < 0.25 ? 0.11 * roll() : 0;
          const r = size * lerp(0.085, 0.022, Math.max(up, roll())) * [1, 0.8, 0.6][tone] + 0.8; // Finer toward the top.
          blob(ctx, x + (dx * flip + across * rx + (tone ? 0.04 : 0)) * size, y - (base + up * height - droop) * size, r, r * lerp(0.5, 0.75, roll()), lerp(-0.4, 0.4, roll()));
        }
      }
    }

    function* paintSky(land) {
      const [D, F] = [W / s, H / s];
      const y = up => F - up;
      const x = left => D - left;
      if (night) {
        // The whole sheet is flooded twice, wet into wet.
        yield wash(land, 'sky', ctx => ctx.fillRect(-90, -90, D + 180, F + 180), { load: 0.5, wet: 1, blur: 0, grain: 0.6, run: 0.35, cell: 8, seed: 2 });
        yield wash(land, 'blush', ctx => {
          blob(ctx, x(260), F * 0.42, 420, 190, -0.3, 0.9);
          blob(ctx, D * 0.36, F * 0.66, 380, 130, 0.1, 0.8);
        }, { load: 0.46, rim: 0.5, wet: 0.9, blur: 60, rough: 0.8, grain: 0.5, run: 1, cell: 8, seed: 5 });
        yield wash(land, 'sky', ctx => {
          blob(ctx, D * 0.62, 20, D * 0.5, 170, 0.05);
          blob(ctx, 30, F * 0.55, 190, 300, 0.1);
        }, { load: 0.6, rim: 0.4, wet: 0.92, blur: 60, rough: 0.8, grain: 0.5, run: 0.8, cell: 8, seed: 9 });
        // Darkest overhead, thinning to a glow above the far bank.
        yield wash(land, 'sky', ctx => ctx.fillRect(-90, -90, D + 180, F + 180), { load: 0.55, wet: 1, blur: 0, grain: 0.4, run: 0.5, fall: [0, F * 0.6], cell: 8, seed: 11, area: [0, 0, D, F * 0.6] });
        yield wash(land, 'blush', ctx => blob(ctx, x(330), y(HORIZON + 40), 640, 90), { load: 0.4, wet: 1, blur: 50, rough: 0.8, grain: 0.4, run: 0.7, cell: 8, seed: 13 });
      } else {
        // Three wet strokes of sky; everything between them stays paper.
        yield wash(land, 'sky', ctx => {
          blob(ctx, x(250), F * 0.17, 330, 84, -0.16);
          blob(ctx, x(70), F * 0.34, 180, 70, -0.3);
          blob(ctx, D * 0.4, F * 0.09, 260, 60, 0.06, 0.8);
          blob(ctx, 90, F * 0.5, 210, 130, -0.2);
        }, { load: 0.34, rim: 0.5, wet: 0.62, blur: 40, rough: 0.95, grain: 0.7, run: 1, cell: 8, seed: 2 });
        yield wash(land, 'blush', ctx => {
          blob(ctx, x(430), y(330), 260, 46, -0.05, 0.9);
          blob(ctx, 200, y(270), 320, 60, 0.08);
          blob(ctx, x(60), F * 0.24, 130, 60, 0.4, 0.8);
        }, { load: 0.26, wet: 0.95, blur: 40, rough: 0.9, grain: 0.5, run: 0.8, cell: 8, seed: 6 });
      }
      yield wash(land, 'warm', ctx => {
        blob(ctx, x(500), y(HORIZON + 14), 330, 34);
        blob(ctx, x(140), y(HORIZON + 24), 190, 46, 0, 0.8);
      }, { load: night ? 0.36 : 0.3, wet: 1, blur: 26, rough: 0.6, grain: 0.4, run: 0.3, cell: 8, seed: 12, area: [0, y(320), D, 260] });
    }

    // Two ranges of hills as [part of the width, height], sharp above and dissolving into mist below.
    const FAR_HILLS = [[-0.05, 232], [0.08, 262], [0.17, 246], [0.29, 284], [0.4, 246], [0.5, 226], [0.6, 238], [0.72, 268], [0.84, 306], [0.93, 288], [1.05, 318]];
    const NEAR_HILLS = [[-0.05, 236], [0.05, 246], [0.14, 220], [0.24, 206], [0.36, 214], [0.47, 196], [0.6, 194], [0.7, 204], [0.8, 226], [0.9, 238], [1.05, 262]];
    const skyline = points => smooth(points.map(([u, up]) => [W / s * u, H / s - up, 0]));
    // The far bank, a loose wedge that the river stays clear of.
    function farBank() {
      const y = up => H / s - up;
      const x = left => W / s - left;
      return new Path2D(`M${x(950)} ${y(HORIZON)}Q${x(500)} ${y(HORIZON + 7)} ${x(180)} ${y(HORIZON + 9)}T${x(-40)} ${y(HORIZON + 15)}V${y(HORIZON - 38)}Q${x(260)} ${y(HORIZON - 19)} ${x(560)} ${y(HORIZON - 7)}T${x(950)} ${y(HORIZON)}Z`);
    }
    function* paintBank(bank, trees) {
      const D = W / s;
      const y = up => H / s - up;
      const x = left => D - left;
      const ridge = (ctx, points) => {
        ctx.fill(new Path2D(`M${-60} ${y(HORIZON - 40)}L${skyline(points).map(([a, b]) => `${a} ${b}`).join('L')}V${y(HORIZON - 40)}Z`));
        // The brush goes around the blossoms, or their pink would turn muddy.
        ctx.globalCompositeOperation = 'destination-out';
        for (const tree of trees) crown(ctx, tree, 0);
      };
      yield wash(bank, 'hill', ctx => ridge(ctx, FAR_HILLS), { load: 0.34, rim: 0.7, wet: 0.4, blur: 2.4, rough: 0.3, grain: 0.7, run: 0.9, fall: [y(268), y(HORIZON + 6)], seed: 14 });
      yield wash(bank, 'hill', ctx => ridge(ctx, NEAR_HILLS), { load: 0.5, rim: 0.6, wet: 0.35, blur: 2.4, rough: 0.3, grain: 0.8, run: 1, fall: [y(226), y(HORIZON)], seed: 19, area: [0, y(275), D, 110] });

      yield wash(bank, 'green', ctx => {
        // Dry strokes along the grass and a darker foot at the water.
        for (const [left, up, length, thick] of [[60, -20, 150, 9], [250, -13, 120, 6], [430, -8, 110, 4], [150, 4, 90, 5], [330, 1, 60, 4], [620, -3, 90, 2.4]]) blob(ctx, x(left), y(HORIZON + up), length, thick, 0.03);
      }, { load: 0.42, rim: 0.3, wet: 0.5, blur: 1.6, rough: 1, grain: 0.8, run: 0.7, dry: 0.3, cell: 3, seed: 25, area: [x(960), y(200), 960, 70] });
      const crowns = [x(900), y(350), 900, 215];
      yield wash(bank, 'green', ctx => {
        ctx.fill(farBank());
        for (const { x: tx, y: foot, size, trunk } of trees) if (trunk === 0) blob(ctx, tx - size * 0.2, foot - size * 0.2, size * 0.6, size * 0.24);
        for (const left of [40, 74, 262, 430]) blob(ctx, x(left), y(HORIZON + 8 - left * 0.02), 26 - left * 0.03, 9);
      }, { load: 0.42, rim: 0.5, wet: 0.45, blur: 2.4, rough: 0.7, grain: 0.7, run: 0.6, seed: 23, area: [x(960), y(270), 960, 150] });
      yield wash(bank, 'tree', ctx => trees.forEach(tree => crown(ctx, tree, 0)), { load: night ? 0.3 : 0.24, rim: night ? 0.1 : 0.7, wet: night ? 0.8 : 0.4, blur: 1, rough: 0.75, grain: 0.4, run: 0.8, cell: 3, seed: 27, area: crowns });
      if (night) {
        // Lamps along the bank light the crowns from below.
        yield wash(bank, 'warm', ctx => trees.forEach(({ x: tx, y: foot, size }) => blob(ctx, tx, foot - size * 0.62, size * 0.62, size * 0.24)), { load: 0.42, wet: 1, blur: 15, rough: 0.7, grain: 0.4, run: 0.2, seed: 33, area: crowns });
      }
      yield wash(bank, 'bark', ctx => {
        for (const { x: tx, y: foot, size, trunk, flip } of trees) {
          for (const line of TRUNKS[trunk]) ctx.fill(ribbon(smooth(line.map(([dx, up, width]) => [tx + dx * flip * size, foot - up * size, width * size]), 6)));
        }
      }, { load: 0.42, rim: 0.3, wet: 0.4, blur: 0.5, rough: 0.5, grain: 0.4, run: 0.4, cell: 1, seed: 35, area: [x(720), y(300), 720, 165] });
      // Foliage over the branching, so only parts of it show.
      yield wash(bank, night ? 'blush' : 'tree', ctx => trees.forEach(tree => crown(ctx, tree, 1)), { load: night ? 0.2 : 0.34, rim: 0.4, wet: 0.55, blur: 1.2, rough: 0.9, grain: 0.5, run: 0.8, cell: 3, seed: 31, area: crowns });
      yield wash(bank, 'tree', ctx => trees.forEach(tree => crown(ctx, tree, 2)), { load: night ? 0.2 : 0.42, rim: 0.4, wet: 0.45, blur: 1, rough: 0.6, grain: 0.4, run: 0.6, cell: 2, seed: 37, area: crowns });
    }
    // A few searching strokes, lifted before they become an outline.
    function sketchHills(pen) {
      const [far, near] = [FAR_HILLS, NEAR_HILLS].map(skyline);
      [[far, 0.08, 0.34, -5], [far, 0.27, 0.4, 4], [far, 0.66, 0.8, 6], [near, 0.05, 0.24, 5]].forEach(([line, from, to, lift], index) => {
        const part = line.slice(Math.round(from * line.length), Math.round(to * line.length));
        pencil(pen, part.map(([px, py], i) => [px + 5, py + lift * (1 - i / part.length)]), index);
      });
    }

    // The near bank in the corner: loose strokes with paper between them, pooled at the waterline.
    function* paintShore(shore) {
      const D = W / s;
      const y = up => H / s - up;
      const random = noise(45);
      const stroke = (...points) => ribbon(smooth(points.map(([u, up, width]) => [D * u, y(up), width])));
      const load = night ? 0.7 : 0.3;
      yield wash(shore, 'green', ctx => {
        ctx.fill(stroke([-0.04, 58, 44], [0.06, 60, 46], [0.15, 44, 32], [0.23, 27, 16], [0.29, 20, 4]));
        ctx.fill(stroke([-0.04, 6, 58], [0.1, 10, 50], [0.22, 2, 40], [0.33, -7, 22], [0.4, -10, 6]));
      }, { load, rim: 0.7, wet: 0.45, blur: 4, rough: 0.9, grain: 0.7, run: 1.2, dry: 0.12, seed: 41 });
      yield wash(shore, 'green', ctx => {
        ctx.fill(stroke([-0.04, 32, 26], [0.08, 36, 30], [0.17, 25, 20], [0.27, 8, 8]));
        ctx.fill(stroke([0.02, 72, 8], [0.09, 67, 13], [0.16, 52, 8], [0.21, 39, 3]));
      }, { load: load * 1.1, rim: 0.4, wet: 0.35, blur: 2, rough: 1, grain: 0.9, run: 0.8, dry: 0.42, cell: 2, seed: 43 });
      yield wash(shore, 'green', ctx => {
        ctx.fill(stroke([0.12, 34, 3], [0.18, 25, 9], [0.25, 13, 7], [0.29, 8, 2]));
        ctx.fill(stroke([0.25, -2, 4], [0.32, -5, 10], [0.4, -13, 5]));
      }, { load: load * 1.2, rim: 0.3, wet: 0.8, blur: 2.4, rough: 0.8, grain: 0.6, run: 0.6, cell: 2, seed: 46 });
      // Tufts of tapered blades, each fanning its own way.
      const tufts = [[0.022, 66, 9, 62, 0.15], [0.058, 64, 6, 38, 0.35], [0.112, 50, 10, 54, 0.05], [0.186, 30, 5, 30, -0.15], [0.262, 6, 8, 40, 0.25]];
      yield wash(shore, 'green', ctx => {
        for (const [u, up, count, tall, lean] of tufts) {
          for (let i = 0; i < count; i++) {
            const fan = lean + lerp(-0.6, 0.6, (i + random()) / count);
            const length = tall * lerp(0.45, 1, random()) * (1 - Math.abs(fan - lean) * 0.4);
            const [px, py] = [D * u + lerp(-15, 15, (i + random()) / count), y(up - 5 * random())];
            const bend = fan + Math.sign(fan) * lerp(0.1, 0.6, random());
            ctx.fill(ribbon(smooth([[px, py, 1.6], [px + Math.sin(fan) * length * 0.5, py - Math.cos(fan) * length * 0.5, lerp(2.4, 4.4, random())], [px + Math.sin(bend) * length, py - Math.cos(bend) * length, 0.3]], 6)));
          }
        }
      }, { load: night ? 0.8 : 0.62, rim: 0.4, wet: 0.35, blur: 0.4, rough: 0.35, grain: 0.7, run: 0.8, cell: 1, seed: 44, area: [0, y(130), D * 0.32, 130] });
      yield wash(shore, 'petal', ctx => {
        for (let i = 0; i < 11; i++) {
          const u = random();
          blob(ctx, D * 0.3 * u, y(lerp(50, -4, u) + lerp(-26, 6, random())), lerp(2.4, 5, random()), lerp(1.2, 2.2, random()), lerp(-0.6, 0.6, random()));
        }
      }, { load: night ? 0.3 : 0.7, rim: 0.6, wet: 0.2, blur: 0.4, rough: 0.3, cell: 2, seed: 48 });
    }

    // Reflections and ripples; kept apart so the frame can let them drift.
    function* paintRiver(river, trees) {
      const [D, F] = [W / s, H / s];
      const y = up => F - up;
      const random = noise(52);
      yield wash(river, night ? 'blush' : 'tree', ctx => {
        for (const { x, y: foot, size } of trees) {
          blob(ctx, x, foot + size * 0.72, size * 0.62, size * 0.5, 0, 0.85);
          ctx.fillRect(x - size * 0.4, foot + size * 0.2, size * 0.8, size * 0.5);
        }
      }, { load: night ? 0.36 : 0.22, rim: 0, wet: 1, blur: 24, rough: 0.7, fall: [y(HORIZON - 30), y(10)], grain: 0.6, run: 0.6, seed: 55 });
      const ripple = (ctx, px, py, length, thick) => {
        const bow = lerp(-3, 3, random());
        ctx.fill(new Path2D(`M${px - length} ${py + bow}Q${px - length * 0.2} ${py - thick * 1.5} ${px + length} ${py - bow * 0.5}Q${px + length * 0.3} ${py + thick * 1.4} ${px - length} ${py + bow}Z`));
      };
      // One broad pale wash with paper left dry for the light, then darker ripples.
      yield wash(river, 'water', ctx => {
        // It ends on a ragged diagonal and runs off the bottom of the page.
        for (let i = 0; i < 11; i++) {
          const u = i / 10;
          const end = D * lerp(0.6, 0.36, u) + D * lerp(-0.05, 0.07, random());
          ripple(ctx, (end + D * 1.35) / 2, y(lerp(HORIZON - 15, -10, u)), (D * 1.35 - end) / 2, 12);
        }
        // Long strokes carry the water across to the near bank.
        for (const [u, up, length, thick] of [[0.31, 128, 0.3, 3.4], [0.4, 92, 0.2, 5], [0.36, 58, 0.13, 3]]) ripple(ctx, D * u, y(up), D * length, thick);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fill(farBank());
        for (let i = 0; i < 22; i++) {
          const near = random();
          blob(ctx, D * lerp(0.42, 1, random()), y(HORIZON - 22 - 130 * near), lerp(30, 170, random()), lerp(1.4, 7, near * random()), 0.01);
        }
      }, { load: 0.24, rim: 0.7, wet: 0.5, blur: 4, rough: 0.8, grain: 0.7, run: 1, seed: 57 });
      yield wash(river, 'water', ctx => {
        for (let i = 0; i < 34; i++) {
          const near = random() ** 1.2;
          ripple(ctx, D * lerp(0.42, 1.02, random() ** 0.8), y(HORIZON - 12 - 150 * near), lerp(24, 150, (0.2 + near) * random()), lerp(1.4, 7, near * random()));
        }
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fill(farBank());
      }, { load: 0.4, rim: 0.4, wet: 0.35, blur: 1.2, rough: 0.7, grain: 0.6, run: 0.8, dry: 0.22, cell: 2, seed: 58 });
      if (night) {
        yield wash(river, 'warm', ctx => {
          for (const { x, y: foot, size } of trees) {
            for (let i = 0; i < 4; i++) ripple(ctx, x + lerp(-0.4, 0.4, random()) * size, foot + size * (0.2 + i * 0.24), size * lerp(0.2, 0.6, random()), size * 0.035);
          }
        }, { load: 0.34, rim: 0, wet: 0.95, blur: 2, rough: 0.7, grain: 0.4, dry: 0.15, cell: 2, seed: 61 });
      }
    }

    /* ---------- The branch ---------- */

    const LIMBS = [
      [[-70, 214, 64], [20, 166, 52], [92, 146, 44], [180, 126, 38], [262, 142, 31], [352, 150, 25], [430, 134, 22], [540, 104, 17], [622, 104, 13], [716, 86, 10], [812, 96, 7], [900, 112, 5], [986, 146, 2.4]],
      [[232, 138, 22], [288, 96, 15], [360, 76, 11], [440, 46, 8], [520, 40, 4], [590, 18, 2.4]],
      [[96, 146, 28], [150, 196, 19], [186, 258, 14], [218, 306, 10], [226, 366, 7], [262, 420, 4.6], [276, 470, 2.2]],
      [[424, 136, 13], [476, 164, 8], [520, 172, 5.4], [566, 204, 2.4]],
      [[2, 176, 24], [36, 246, 16], [46, 318, 11], [30, 388, 7], [48, 456, 4], [44, 506, 2.2]],
      [[700, 89, 8], [748, 58, 5], [812, 44, 2.4]],
      [[196, 276, 7], [252, 292, 5], [306, 330, 3.4], [344, 338, 2]],
    ];
    // Drifts of blossom: x, y, half width, half height, turn, flowers, flower size. Some overlap
    // into one long drift; in between the twigs are left bare.
    const MASSES = [
      [20, 112, 74, 36, 0.1, 15, 19], [118, 128, 34, 24, 0.5, 5, 15],
      [150, 206, 58, 38, 0.7, 13, 19], [204, 282, 72, 44, 0.9, 18, 20], [262, 338, 50, 32, 0.3, 9, 17],
      [250, 108, 60, 30, -0.4, 12, 17], [332, 76, 54, 26, -0.35, 10, 15],
      [40, 300, 52, 46, 1.3, 14, 18], [34, 414, 30, 32, 1.5, 6, 15],
      [446, 50, 26, 17, -0.2, 4, 12], [472, 156, 36, 20, 0.3, 6, 14], [612, 98, 60, 21, 0.05, 10, 14], [752, 66, 24, 14, -0.4, 3, 12],
      [246, 408, 22, 25, 1, 4, 13], [876, 108, 20, 12, 0.2, 3, 11],
    ];
    // The few flowers drawn in full: x, y, size, turn, squash, tilt.
    const FLOWERS = [
      [206, 256, 44, 0.2, 0.92, 0.3], [276, 304, 37, 1.1, 0.7, -0.5], [176, 334, 36, 0.6, 0.82, 0.9], [122, 262, 31, 2, 0.74, 0.2], [300, 356, 25, 0.1, 0.62, 0.6],
      [92, 190, 30, 0.9, 0.8, -0.4], [352, 112, 24, 0.4, 0.8, 0.5], [520, 128, 22, 1.4, 0.76, -0.2], [62, 372, 29, 0.5, 0.7, 0.4], [716, 98, 20, 0.3, 0.72, 0.2], [264, 82, 23, 1.7, 0.8, 0.1],
    ];
    // Buds and young leaves hang at the tips: x, y, angle from straight down.
    const BUDS = [[276, 478, 0.2], [270, 456, -0.5], [344, 344, -0.6], [328, 345, 0.1], [566, 212, 0.1], [552, 206, 0.6], [988, 152, -0.3], [964, 147, 0.3], [812, 50, -0.8], [44, 514, 0.1], [46, 490, -0.6], [900, 124, 0.2], [592, 24, -0.5]];
    const LEAVES = [[812, 44, -0.5, 24], [806, 46, -1.3, 18], [986, 146, 0.5, 26], [980, 144, -0.4, 20], [592, 18, 0.1, 22], [344, 338, 0.35, 24], [566, 204, 0.5, 22], [640, 100, -0.9, 20], [276, 470, 1.1, 20], [900, 112, -0.5, 19]];

    // On a small window the twigs that would run into the search box end short of it.
    function growBranch() {
      const box = SearcherSkins.searchBox();
      const clear = ([x, y]) => x * s < box.left - 14 || y * s < box.top - 26;
      const limbs = LIMBS.map(points => {
        const end = points.findIndex(point => !clear(point));
        if (end < 0) return smooth(points);
        return smooth(points.slice(0, end).map(([x, y, width], i) => [x, y, width * lerp(1, 0.3, i / (end - 1))]));
      });
      const held = ([x, y]) => limbs.some(line => line.some(([a, b]) => Math.hypot(a - x, b - y) < 16));
      return { limbs, masses: MASSES.filter(clear), flowers: FLOWERS.filter(clear), buds: BUDS.filter(clear).filter(held), leaves: LEAVES.filter(clear).filter(held) };
    }
    function* paintBranch(sheet, { limbs, masses, flowers, buds, leaves }) {
      const random = noise(71);
      yield wash(sheet, 'bark', ctx => limbs.forEach(line => ctx.fill(ribbon(line))), { load: 0.42, rim: 0.8, wet: 0.25, blur: 0.8, rough: 0.5, grain: 0.45, run: 1.2, cell: 2, seed: 73 });
      // Shadow along the underside, then a few dry strokes that follow the bark.
      yield wash(sheet, 'bark', ctx => limbs.forEach(line => ctx.fill(ribbon(line, 0.5, 0.55))), { load: 0.62, rim: 0.4, wet: 0.5, blur: 1.4, rough: 0.8, grain: 0.45, run: 1, cell: 2, seed: 77 });
      yield wash(sheet, 'bark', ctx => {
        for (const [limb, from, to, offset, thin] of [[0, 14, 34, -0.35, 0.13], [0, 30, 47, 0.1, 0.1], [0, 43, 62, -0.2, 0.12], [0, 60, 78, 0.2, 0.14], [2, 4, 20, 0.1, 0.16], [4, 3, 19, -0.1, 0.16], [1, 2, 16, 0, 0.16]]) {
          ctx.fill(ribbon(limbs[limb].slice(from, to), offset, thin));
        }
        for (const [x, y, turn] of [[112, 150, 0.3], [122, 152, 0.1], [306, 148, -0.2], [404, 140, 0.2], [414, 137, 0]]) blob(ctx, x, y, 1.5, 7, turn);
      }, { load: 0.7, rim: 0.2, wet: 0.35, blur: 0.5, rough: 0.8, grain: 0.8, dry: 0.4, cell: 1, seed: 79, area: [0, 60, 620, 330] });

      // Flower heads keep a little distance from each other, so single ones can be made out.
      const heads = [];
      const accents = [];
      for (const [mx, my, rx, ry, turn, count, size] of masses) {
        const mass = [];
        for (let i = 0; i < count * 9 && mass.length < count * 1.5; i++) {
          const angle = random() * TAU;
          const reach = Math.sqrt(random());
          const [u, v] = [Math.cos(angle) * reach * rx, Math.sin(angle) * reach * ry];
          const item = { x: mx + u * Math.cos(turn) - v * Math.sin(turn), y: my + u * Math.sin(turn) + v * Math.cos(turn), r: size * lerp(0.62, 1.12, random()), turn: random() * TAU, squash: lerp(0.62, 1, random()), pick: random(), reach };
          item.low = clamp((item.y - my) / Math.max(ry, 24) * 0.5 + 0.5); // 0 at the top of its drift, 1 at the bottom.
          item.out = Math.atan2(item.y - my, item.x - mx);
          if (mass.every(({ x, y, r }) => Math.hypot(x - item.x, y - item.y) > (r + item.r) * 0.58)) mass.push(item);
        }
        heads.push(...mass);
        // The deepest color sits in gaps between two flowers.
        for (let i = 0; i < Math.min(3, mass.length / 3); i++) {
          const [a, b] = [mass[i * 2], mass[i * 2 + 1]];
          if (b && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) accents.push([(a.x + b.x) / 2, (a.y + b.y) / 2 + 2, Math.atan2(b.y - a.y, b.x - a.x)]);
        }
      }
      const bloom = (ctx, { x, y, r, turn, squash }, path, size = 1) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, squash);
        ctx.rotate(turn);
        ctx.scale(r * size, r * size);
        ctx.fill(path);
        ctx.restore();
      };
      // First value: a very wet pale wash that bleeds into the sky, then the pale mass with its paper holes.
      yield wash(sheet, night ? 'blush' : 'petal', ctx => masses.forEach(([x, y, rx, ry, turn]) => blob(ctx, x, y, rx * 1.3, ry * 1.4, turn)), { load: night ? 0.3 : 0.2, rim: 0, wet: 1, blur: 19, rough: 0.9, grain: 0.4, run: 0.7, cell: 6, seed: 81 });
      yield wash(sheet, 'body', ctx => heads.forEach(item => { bloom(ctx, item, WHOLE); blob(ctx, item.x, item.y, item.r * 0.5); }), { load: night ? 0.72 : 1.1, rim: 0, wet: night ? 0.3 : 0.12, blur: 1.2, rough: 0.6, grain: 0.3, run: 0.4, cell: 2, seed: 83 });
      if (night) {
        // Violet above melts into lamplit pink below, across each whole drift.
        for (const [pigment, load, tone] of [['shade', 0.32, low => low], ['blush', 0.3, low => 1 - low]]) {
          yield wash(sheet, pigment, ctx => heads.forEach(item => { ctx.globalAlpha = tone(item.low); bloom(ctx, item, WHOLE); }), { load, rim: 0, wet: 1, blur: 4, rough: 0.4, grain: 0.3, run: 0.5, cell: 3, seed: 90 });
        }
      }
      // Single petals in three glazes, their pooled edges overlapping.
      for (const [i, path] of PARTS.entries()) {
        yield wash(sheet, night ? 'petal' : 'shade', ctx => heads.forEach(item => { if (item.pick < 0.8 || i === 1) bloom(ctx, item, path); }), { load: night ? 0.19 : 0.2, core: night ? 0.8 : 0.3, rim: night ? 1.5 : 1.35, wet: 0.24, blur: 1.4, rough: 0.35, grain: 0.3, run: 1, cell: 2, seed: 85 + i });
      }
      // Between two flowers the pigment gathers, soft and deep.
      yield wash(sheet, night ? 'blush' : 'shade', ctx => { for (const [x, y, turn] of accents) blob(ctx, x, y, 4.5, 8, turn); }, { load: night ? 0.36 : 0.55, rim: 0, wet: 1, blur: night ? 4 : 2.6, rough: 0.9, grain: 0.4, run: 0.3, cell: 3, seed: 88 });
      // Second value: petals facing outward on the rim, more of them on the shaded side.
      yield wash(sheet, night ? 'petal' : 'shade', ctx => {
        for (const item of heads) if (item.reach > 0.55 && item.pick < lerp(0.2, 0.8, item.low)) bloom(ctx, { ...item, turn: item.out + TAU / 4 + lerp(-0.5, 0.5, item.pick * 7 % 1) }, PETAL, 1.02);
      }, { load: night ? 0.3 : 0.27, rim: 1, wet: 0.5, blur: 1.4, rough: 0.55, grain: 0.4, run: 1.1, cell: 2, seed: 89 });
      // Third value: stamens on the flowers that face us, and splatter off the brush.
      yield wash(sheet, 'heart', ctx => {
        for (const { x, y, r, turn, squash, pick, low } of heads) {
          if (pick < 0.66 || pick > 0.8 || low > 0.7) continue;
          // A loose fan, as if seen from the side.
          ctx.lineWidth = 0.8;
          for (let i = 0; i < 5; i++) {
            const angle = turn + (i + random() * 0.5) * 0.5;
            const reach = r * lerp(0.32, 0.66, random());
            const [ex, ey] = [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach * squash];
            ctx.stroke(new Path2D(`M${x} ${y}L${ex} ${ey}`));
            blob(ctx, ex, ey, 1);
          }
        }
        for (let i = 0; i < 16; i++) blob(ctx, 330 + lerp(-1, 1, random()) * 130 * random(), 200 + lerp(-1, 1, random()) * 60, lerp(0.5, 2.1, random() ** 3));
      }, { load: 0.32, rim: 0.3, wet: 0.5, blur: 0.5, rough: 0.5, grain: 0.3, run: 0.4, cell: 1, seed: 91 });

      yield wash(sheet, 'leaf', ctx => {
        for (const [x, y, angle, size] of leaves) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(angle);
          ctx.scale(size, size);
          ctx.fill(new Path2D('M0 0C.2 -.26 .66 -.28 1.1 .04C.7 .22 .24 .22 0 0Z'));
          ctx.restore();
        }
      }, { load: 0.5, rim: 0.5, wet: 0.35, blur: 0.5, rough: 0.3, grain: 0.4, run: 0.6, cell: 2, seed: 93 });
      yield wash(sheet, 'shade', ctx => {
        for (const [x, y, angle] of buds) blob(ctx, x - Math.sin(angle) * 13, y + Math.cos(angle) * 13, 4.2, 6.8, angle);
      }, { load: 0.6, rim: 0.6, wet: 0.2, blur: 0.5, rough: 0.3, cell: 2, seed: 95 });
      for (const [i, flower] of flowers.entries()) yield paintFlower(sheet, flower, i);
    }
    function paintFlower(sheet, [x, y, size, turn, squash, tilt], index) {
      const random = noise(index * 31 + 7);
      const bend = Array.from({ length: 5 }, () => [lerp(-0.12, 0.12, random()), lerp(0.9, 1.08, random()), lerp(0.88, 1.12, random())]);
      const area = [x - size * 1.3, y - size * 1.3, size * 2.6, size * 2.6];
      const petal = (ctx, i) => {
        const [angle, wide, long] = bend[i];
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.scale(1, squash);
        ctx.rotate(turn + i * TAU / 5 + angle);
        ctx.scale(size * wide * 0.92, size * long);
        ctx.fill(PETAL);
        ctx.restore();
      };
      const heart = night ? 0.56 : 0.34; // At night the glow reaches further into the petals.
      const base = { blur: size * 0.045, cell: 2, area };
      wash(sheet, 'body', ctx => bend.forEach((_, i) => petal(ctx, i)), { ...base, load: night ? 0.95 : 1.1, rim: 0, wet: 0, rough: 0.12, grain: 0.2, run: 0.3 });
      GLAZES.forEach((group, i) => wash(sheet, night ? 'petal' : 'shade', ctx => group.forEach(n => petal(ctx, n)), { ...base, load: night ? 0.3 : 0.19, core: night ? 0.7 : 0.35, rim: 1.5, wet: 0.1, rough: 0.2, grain: 0.3, run: 1, seed: index * 5 + i }));
      wash(sheet, 'shade', ctx => blob(ctx, x, y, size * heart, size * heart * squash, tilt), { load: night ? 0.6 : 0.42, rim: 0, wet: 1, blur: size * 0.13, rough: 0.9, grain: 0.3, run: 0, cell: 2, area, seed: index });
    }
    // Pen work: a wandering pencil line behind the paint, stalks and stamens over it.
    function inkBranch(ctx, { limbs, flowers, buds }) {
      ctx.globalCompositeOperation = 'destination-over';
      limbs.forEach((line, i) => pencil(ctx, line.map(([x, y, r]) => [x + 2, y - r - 1.8]), i));
      ctx.globalCompositeOperation = 'source-over';
      for (const [x, y, angle] of buds) {
        ctx.strokeStyle = `rgb(${c.leaf})`;
        ctx.lineWidth = 1.2;
        ctx.stroke(new Path2D(`M${x + 1} ${y - 10}Q${x} ${y} ${x - Math.sin(angle) * 9} ${y + Math.cos(angle) * 9}`));
      }
      flowers.forEach(([x, y, size, turn, squash, tilt], index) => {
        const random = noise(index * 17 + 3);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.scale(1, squash);
        for (let i = 0; i < 15; i++) {
          const angle = turn + i / 15 * TAU + lerp(-0.15, 0.15, random());
          const reach = size * lerp(0.26, 0.5, random());
          const [ex, ey] = [Math.cos(angle) * reach, Math.sin(angle) * reach - size * 0.05];
          ctx.strokeStyle = `rgb(${c.heart} / 0.62)`;
          ctx.lineWidth = 0.65;
          ctx.stroke(new Path2D(`M0 0Q${ex * 0.4} ${ey * 0.7} ${ex} ${ey}`));
          ctx.fillStyle = `rgb(${i % 3 ? c.anther : c['heart-deep']})`;
          blob(ctx, ex, ey, 1.15);
        }
        ctx.restore();
      });
    }

    /* ---------- Water at work ---------- */

    // How a wash creeps over wet paper: for each coarse cell, the moment (0..1) the pigment
    // reaches it from the nearest touch of the brush. Seeds are [x, y, delay] in design units.
    const COARSE = 8;
    function creep(width, height, seeds, reach) {
      const w = Math.ceil(width / COARSE) + 1;
      const h = Math.ceil(height / COARSE) + 1;
      const arrival = new Float32Array(w * h);
      for (let j = 0, i = 0; j < h; j++) {
        for (let k = 0; k < w; k++, i++) {
          let first = 1;
          for (const [x, y, delay] of seeds) first = Math.min(first, delay + Math.hypot(k * COARSE - x * s, j * COARSE - y * s) / (reach * s));
          arrival[i] = clamp(first * 0.8 + (cloud[(j * 3 & (SIZE - 1)) * SIZE + (k * 3 & (SIZE - 1))] - 128) / 128 * 0.17, 0, 1);
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      return { canvas, ctx, arrival, image: ctx.createImageData(w, h), width: w * COARSE, height: h * COARSE };
    }
    // Repaints the coarse canvas: dry paper still covering the wash, or the part already wet.
    function soak(front, part, dry) {
      const { arrival, image: { data } } = front;
      for (let i = 0; i < arrival.length; i++) {
        const wet = clamp((part * 1.22 - arrival[i]) / 0.22);
        const flow = dry ? wet * (1 - wet) * 1.6 : 0; // Pigment carried by the moving edge.
        for (let k = 0; k < 3; k++) data[i * 4 + k] = lerp(c.paper[k], c['blush-deep'][k], flow);
        data[i * 4 + 3] = 255 * (dry ? 1 - wet : wet);
      }
      front.ctx.putImageData(front.image, 0, 0);
      return front.canvas;
    }
    // The wash and the branch each come in on their own clock, as either may be painted first.
    function drawVeil(ctx, part) {
      const { width, height } = art;
      art.veil ??= creep(width, height, [[120, 260, 0], [width / s - 300, 190, 0.08], [width / s - 160, height / s - 230, 0.16], [width / s * 0.45, height / s - 150, 0.3]], 720);
      ctx.drawImage(soak(art.veil, part, true), 0, 0, art.veil.width, art.veil.height);
    }
    function growing(part) {
      const { canvas, width, height } = art.branch;
      if (!art.grown) {
        art.stem = creep(width * art.s, height * art.s, [[0, 170, 0]], 1080);
        art.grown = document.createElement('canvas').getContext('2d');
        art.grown.canvas.width = canvas.width;
        art.grown.canvas.height = canvas.height;
      }
      const { grown, stem } = art;
      const fit = canvas.width / (width * art.s);
      grown.globalCompositeOperation = 'copy';
      grown.drawImage(canvas, 0, 0);
      grown.globalCompositeOperation = 'destination-in';
      grown.drawImage(soak(stem, part, false), 0, 0, stem.width * fit, stem.height * fit);
      return grown.canvas;
    }
    function drawBranch(ctx, t, picture) {
      const sway = still.matches ? 0 : Math.sin(t * 0.62) * 0.6 + Math.sin(t * 0.97 + 1) * 0.4 + windAt(0, t) * 0.9;
      const swing = still.matches ? 0 : Math.sin(t * 0.8 - 0.9) * 0.7 + windAt(0, t - 0.5) * 1.3;
      const { s, branch: sheet } = art;
      ctx.save();
      // Held at the trunk: the tip rides up and down, the hanging twigs swing.
      ctx.translate(0, 170 * s);
      ctx.transform(1, sway * 0.0034, swing * 0.0062, 1, 0, 0);
      ctx.drawImage(picture, sheet.x * s, (sheet.y - 170) * s, sheet.width * s, sheet.height * s);
      ctx.restore();
    }
    // The river's reflections slide in thin bands, further where the water is nearer.
    function drawRiver(ctx, t) {
      const { s, river: { canvas, x, y, width, height } } = art;
      const ratio = devicePixelRatio || 1;
      const [top, bottom] = [y * s, (y + height) * s];
      const bands = 24;
      const edge = i => Math.round(lerp(top, bottom, i / bands) * ratio) / ratio;
      const scale = canvas.height / (bottom - top);
      for (let i = 0; i < bands; i++) {
        const [a, b] = [edge(i), Math.min(edge(i + 1), bottom)];
        const shift = still.matches ? 0 : (Math.sin(t * 0.55 + i * 0.5) + 0.5 * Math.sin(t * 0.9 - i * 0.83)) * lerp(0.6, 4, i / bands) * s;
        ctx.drawImage(canvas, 0, Math.max(0, a - top) * scale, canvas.width, (b - a) * scale, x * s + shift, a, width * s, b - a);
      }
    }
    // Now and then a drop falls on the damp sky: it spreads, pales and dries away.
    const DROPS = [[0.8, 0.2, 0], [0.93, 0.42, 1], [0.13, 0.62, 0], [0.7, 0.09, 1], [0.86, 0.56, 0]];
    function drawDrops(ctx, t) {
      if (still.matches) return;
      for (let lane = 0; lane < 2; lane++) {
        const clockwork = t / 17 + lane * 0.5;
        const age = clockwork % 1;
        const [x, y, tone] = DROPS[(Math.floor(clockwork) * 2 + lane) % DROPS.length];
        const size = 330 * art.s * (0.3 + 0.7 * (1 - (1 - age) ** 3));
        ctx.globalAlpha = ease(0, 0.12, age) * ease(1, 0.3, age) * 0.75;
        ctx.drawImage(art.drops[tone].canvas, x * art.width - size / 2, y * art.height - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }
    function paintDrop(pigment, seed) {
      const sheet = buffer(-165, -165, 330, 330, clamp(s, 0.5, 1.2));
      wash(sheet, pigment, ctx => blob(ctx, 0, 0, 96, 84, 0.4), { load: 0.2, rim: 0.45, wet: 0.7, blur: 30, rough: 1.3, grain: 0.5, run: 1.2, seed });
      return dryOff(sheet);
    }

    /* ---------- Loose petals ---------- */

    function paintPetal(index) {
      const sheet = buffer(-16, -16, 32, 32, Math.max(1, s * (devicePixelRatio || 1)));
      const back = index % 2;
      const shape = ctx => {
        ctx.save();
        ctx.translate(0, 11);
        ctx.scale(17, 24);
        ctx.fill(PETAL);
        ctx.restore();
      };
      wash(sheet, 'body', shape, { load: 0.9, rim: 0, wet: 0, blur: 0.3, rough: 0.1, grain: 0, run: 0, cell: 1 });
      wash(sheet, back ? 'petal' : 'shade', shape, { load: back ? 0.34 : 0.3, rim: 0.8, wet: 0.2, blur: 0.3, rough: 0.16, run: 1, cell: 1, seed: index * 7 + 2 });
      wash(sheet, 'shade', ctx => blob(ctx, 0, 10, 4, 7), { load: 0.4, rim: 0, wet: 1, blur: 3, rough: 0.6, run: 0, cell: 1, seed: index });
      return dryOff(sheet);
    }
    function scatterPetals() {
      const random = noise(131);
      petals = Array.from({ length: 46 }, (_, i) => {
        const near = random();
        return { x: random() * W, y: random() * H, near, size: lerp(0.42, 1.05, near ** 1.6), art: i % 4, spin: random() * TAU, roll: random() * TAU, turn: random() * TAU, rate: lerp(0.7, 1.5, random()), vx: 0, vy: 0, phase: random() * TAU };
      });
    }
    // Wind at a place and time: long lulls, then a gust that crosses the page from the left.
    function windAt(x, t) {
      const front = t - x / W * 1.6;
      const gust = Math.max(0, Math.sin(front * 0.41) * 0.6 + Math.sin(front * 0.23 + 1.3) * 0.6 - 0.15);
      return 0.22 + gust * gust * 1.5 + 0.1 * Math.sin(front * 1.7);
    }
    function drawPetals(ctx, t, dt, part) {
      const count = Math.round(clamp(W * H / 42000, 12, petals.length));
      for (const petal of petals.slice(0, count)) {
        const wind = windAt(petal.x, t);
        const pace = lerp(0.55, 1.25, petal.near) * clamp(s, 0.6, 1.5);
        // Broad side to the air a petal hangs and slides; edge on, it drops.
        const flat = Math.abs(Math.cos(petal.roll));
        const follow = 1 - Math.exp(-dt * 1.6);
        petal.vx += ((14 + wind * 105 + Math.sin(petal.roll) * 24) * pace - petal.vx) * follow;
        petal.vy += ((lerp(46, 22, flat) - wind * 12 + Math.sin(t * 0.9 + petal.phase) * 8) * pace - petal.vy) * follow;
        petal.x += petal.vx * dt;
        petal.y += petal.vy * dt;
        petal.roll += petal.rate * (0.7 + wind * 2.1) * dt;
        petal.turn += petal.rate * (0.5 + wind * 1.1) * dt * 0.8;
        petal.spin += Math.sin(t * 0.6 + petal.phase) * 0.6 * dt;
        if (petal.x > W + 30) petal.x = -30;
        if (petal.y > H + 30) {
          petal.y = -30;
          petal.x = (petal.x + W * 0.61) % W;
        }
        const flip = Math.cos(petal.roll);
        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(petal.spin);
        // Rotation about two axes, flattened onto the page.
        ctx.transform(1, Math.sin(petal.turn) * 0.32, 0, 1, 0, 0);
        const size = petal.size * clamp(s, 0.7, 1.5);
        ctx.scale(size * lerp(0.62, 1, Math.abs(Math.cos(petal.turn))), size * (Math.abs(flip) < 0.12 ? 0.12 * (Math.sign(flip) || 1) : flip));
        ctx.globalAlpha = part * lerp(0.62, 0.95, petal.near);
        const sprite = art.petals[petal.art & 2 | (flip > 0 ? 0 : 1)];
        ctx.drawImage(sprite.canvas, sprite.x, sprite.y, sprite.width, sprite.height);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    /* ---------- Putting it together ---------- */

    function readColors() {
      const names = ['paper', 'tooth', 'pencil', 'anther'];
      for (const name of ['sky', 'blush', 'warm', 'hill', 'tree', 'green', 'water', 'bark', 'body', 'petal', 'shade', 'heart', 'leaf']) names.push(name, `${name}-deep`);
      c = Object.fromEntries(names.map(name => {
        const hex = SearcherSkins.cssVar(`--sk-${name}`);
        return [name, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))];
      }));
      for (const color of Object.values(c)) color.toString = () => color.join(' ');
      night = SearcherSkins.cssVar('--sk-night') === '1';
      colorTables.clear();
      stale = 0; // Repaint at once.
      work = null;
    }
    // While the window edge is dragged the old picture is only stretched; draw() starts a new
    // one once the size has settled.
    function resize(width, height) {
      for (const petal of petals) {
        petal.x *= width / W;
        petal.y *= height / H;
      }
      W = width;
      H = height;
      s = clamp(Math.min(W / 1440, H / 820), 0.36, 2.4);
      if (!petals.length) scatterPetals();
      stale = art ? performance.now() : 0;
      work = null;
    }
    // Paper tooth as a translucent tile laid over everything, moving paint included.
    function paintTooth() {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(SIZE, SIZE);
      for (let i = 0; i < tooth.length; i++) {
        // Lit from the upper left: the difference across a bump is its shading.
        const slope = tooth[i] - tooth[(i + SIZE + 1) & (SIZE * SIZE - 1)];
        const light = slope < 0;
        for (let k = 0; k < 3; k++) image.data[i * 4 + k] = light ? 255 : c.tooth[k];
        image.data[i * 4 + 3] = Math.abs(slope) * (light ? (night ? 0.07 : 0.4) : night ? 0.24 : 0.17);
      }
      ctx.putImageData(image, 0, 0);
      return canvas;
    }
    // Paints a new set of sheets. A first picture appears as its sheets dry, a later one
    // replaces the old picture when all are ready.
    function* paint(ctx) {
      const ratio = devicePixelRatio || 1;
      const [D, F] = [W / s, H / s];
      const first = !art?.done;
      const sheets = { width: W, height: H, s };
      if (first) art = sheets;
      sheets.tooth = ctx.createPattern(paintTooth(), 'repeat');
      sheets.petals = [0, 1, 2, 3].map(paintPetal);
      yield;
      // Large soft washes hide a lower resolution; the paper tooth on top stays sharp.
      const land = buffer(0, 0, D, F, Math.min(ratio, night ? 0.8 : 1.15, Math.sqrt(Math.max(0.9e6, W * H * 0.42) / (W * H))) * s);
      for (let i = 0; i < land.data.length; i += 4) {
        land.data[i] = c.paper[0];
        land.data[i + 1] = c.paper[1];
        land.data[i + 2] = c.paper[2];
        land.data[i + 3] = 1;
      }
      yield* paintSky(land);
      const sky = dryOff(land);
      yield;
      const detail = Math.min(ratio, 1.8, Math.max(1, Math.sqrt(1.3e6 / (W * 230 * s)))) * s;
      const trees = plantTrees();
      const bank = buffer(0, F - 350, D, 230, detail);
      yield* paintBank(bank, trees);
      const banked = dryOff(bank, sketchHills);
      yield;
      const river = buffer(-8, F - HORIZON - 6, D + 16, HORIZON + 6, detail); // Wider than the page, as it slides.
      yield* paintRiver(river, trees);
      const rippled = dryOff(river);
      yield;
      const shore = buffer(0, F - 130, D * 0.46, 130, detail);
      yield* paintShore(shore);
      Object.assign(sheets, { sky, bank: banked, river: rippled, shore: dryOff(shore), washed: first ? performance.now() : 0 });
      yield;
      const branch = buffer(-20, 0, 1050, 540, Math.min(ratio, 1.5) * s);
      const growth = growBranch();
      yield* paintBranch(branch, growth);
      sheets.branch = dryOff(branch, pen => inkBranch(pen, growth));
      sheets.grewAt = first ? performance.now() : 0;
      yield;
      sheets.drops = [paintDrop('blush', 101), paintDrop(night ? 'blush' : 'sky', 104)];
      sheets.done = true;
      art = sheets;
    }
    function place(ctx, { canvas, x, y, width, height }) {
      ctx.drawImage(canvas, x * art.s, y * art.s, width * art.s, height * art.s);
    }

    const opened = SearcherSkins.opening();
    return SearcherSkins.canvasLayer({
      fps: 75,
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        if (!W || !H) return;
        const now = performance.now();
        if (stale !== null && (!stale || still.matches || now - stale > 160)) {
          stale = null;
          work = paint(ctx);
        }
        // With reduced motion there is only this frame, so all of it is painted now.
        while (work && (still.matches || performance.now() - now < 22)) if (work.next().done) work = null;
        const part = opened();
        clock += dt;
        // A sheet that dried during the opening catches up with it instead of popping in.
        const shown = since => {
          const value = still.matches ? 1 : part * (1 - Math.exp((since - now) / 80));
          return value > 0.995 ? 1 : value;
        };
        ctx.save();
        ctx.scale(W / art.width, H / art.height);
        if (art.sky) {
          place(ctx, art.sky);
          if (art.drops) drawDrops(ctx, clock);
          place(ctx, art.bank);
          drawRiver(ctx, clock);
          place(ctx, art.shore);
          const wet = shown(art.washed);
          if (wet < 1) drawVeil(ctx, wet);
          else art.veil = null;
        } else {
          ctx.fillStyle = `rgb(${c.paper})`;
          ctx.fillRect(0, 0, art.width, art.height);
        }
        if (art.branch) {
          const grown = shown(art.grewAt);
          if (grown === 1) art.stem = art.grown = null;
          drawBranch(ctx, clock, grown < 1 ? growing(grown) : art.branch.canvas);
        }
        ctx.restore();
        drawPetals(ctx, clock, dt, part);
        ctx.fillStyle = art.tooth;
        ctx.fillRect(0, 0, W, H);
      },
    });
  },
});
