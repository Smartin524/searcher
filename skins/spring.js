"use strict";

// Chinese New Year 2027, year of the Goat: a layered paper-cut (剪纸) world.
// A goat stands on a ledge in front of the sun, facing a town of upswept eaves
// under a plum branch; ridges and auspicious clouds roll through the valley
// between them, and silk lanterns hang from the top. Dark mode is New Year's
// Eve: a gold moon, lit windows and sky lanterns.
//
// Every shape is a sheet of paper: cut() gives it a cast shadow and a lit top
// edge, always from the same light above. Sheets are painted once into a few
// depth groups; each frame only moves the groups, the lanterns and the petals.
SearcherSkins.define('spring', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    // Seeded noise: repaints must not move anything.
    const noise = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };

    let W = 0;
    let H = 0;
    let s = 1;             // Scale of everything standing in the side columns.
    let place = null;      // Where the hero, town, branch and lanterns go.
    let night = false;
    let c = {};
    let groups = null;     // Cached paper, back to front.
    let lanterns = [];
    let petals = [];
    let skyLanterns = [];
    let sprites = {};

    /* ---------- Paper ---------- */

    function sheet(width, height, paint, x = 0, y = 0) {
      const ratio = devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      // A hidden window can be 0 px wide, and an empty canvas cannot be drawn.
      canvas.width = Math.max(1, Math.ceil(width * ratio));
      canvas.height = Math.max(1, Math.ceil(height * ratio));
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.translate(-x, -y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      paint(ctx);
      return { canvas, x, y, width: canvas.width / ratio, height: canvas.height / ratio };
    }
    function vertical(ctx, y0, y1, ...stops) {
      const fill = ctx.createLinearGradient(0, y0, 0, y1);
      stops.forEach((color, i) => fill.addColorStop(i / (stops.length - 1), color));
      return fill;
    }
    // One piece of paper. `lift` is its height above the sheet behind it.
    function cut(ctx, path, fill, edge, { lift = 5, rim = 1.1, dark = night ? 0.6 : 0.34, rule = 'nonzero' } = {}) {
      const { a, b } = ctx.getTransform();
      const scale = Math.hypot(a, b); // Canvas shadows ignore the transform.
      ctx.save();
      ctx.shadowColor = `rgb(${c.shadow} / ${dark})`;
      ctx.shadowBlur = lift * 2.2 * scale;
      ctx.shadowOffsetY = lift * 0.7 * scale;
      ctx.fillStyle = fill;
      ctx.fill(path, rule);
      ctx.restore();
      if (!edge) return;
      ctx.save();
      ctx.clip(path, rule);
      ctx.translate(0, rim);
      ctx.strokeStyle = edge;
      ctx.lineWidth = rim * 2;
      ctx.stroke(path);
      ctx.restore();
    }
    // A smooth line through points, as [x, y, half width].
    function smooth(points, widths, steps = 8) {
      const at = i => points[clamp(i, 0, points.length - 1)];
      const line = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = i ? 1 : 0; k <= steps; k++) {
          const t = k / steps;
          const spline = d => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t +
            (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t ** 3);
          line.push([spline(0), spline(1), lerp(widths[i], widths[i + 1], t) / 2]);
        }
      }
      return line;
    }
    // A ribbon of varying width along such a line: branches, horns, scrolls.
    function ribbon(points, widths, steps) {
      const line = smooth(points, widths, steps);
      const left = [];
      const right = [];
      line.forEach(([x, y, r], i) => {
        const [ax, ay] = line[Math.max(0, i - 1)];
        const [bx, by] = line[Math.min(line.length - 1, i + 1)];
        const d = Math.hypot(bx - ax, by - ay) || 1;
        left.push(`${x + (by - ay) / d * r} ${y - (bx - ax) / d * r}`);
        right.unshift(`${x - (by - ay) / d * r} ${y + (bx - ax) / d * r}`);
      });
      const r0 = widths[0] / 2;
      const r1 = widths.at(-1) / 2;
      return new Path2D(`M${left.join('L')}A${r1} ${r1} 0 0 1 ${right[0]}L${right.join('L')}A${r0} ${r0} 0 0 1 ${left[0]}Z`);
    }
    function moved(path, x, y, turn = 0, size = 1) {
      const out = new Path2D();
      out.addPath(path, new DOMMatrix().translate(x, y).rotate(turn * 360 / TAU).scale(size));
      return out;
    }
    function spiral(cx, cy, r0, r1, from, turns, points = 40) {
      return Array.from({ length: points + 1 }, (_, i) => {
        const t = i / points;
        const a = from + turns * TAU * t;
        const r = lerp(r0, r1, t ** 0.85);
        return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      });
    }
    function trace(ctx, points) {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }

    /* ---------- Colors and layout ---------- */

    function readColors() {
      const names = ['shadow', 'sky-top', 'sky-mid', 'sky-low', 'relief', 'relief-low', 'relief-edge', 'relief-line', 'ring-1', 'ring-2',
        'disc-top', 'disc-low', 'disc-edge', 'ridge-1', 'ridge-1-low', 'ridge-2', 'ridge-2-low', 'ridge-3', 'ridge-3-low',
        'ledge', 'ledge-low', 'edge', 'cloud-back', 'cloud-back-low', 'cloud-back-line', 'cloud', 'cloud-low', 'cloud-edge', 'cloud-line',
        'gold-light', 'gold', 'gold-deep', 'goat', 'goat-low', 'goat-far', 'goat-edge', 'hoof', 'eye', 'collar', 'pine', 'pine-low', 'roof', 'roof-low', 'roof-edge',
        'wall', 'wall-low', 'pillar', 'window', 'window-hot', 'branch', 'branch-low', 'branch-edge', 'petal-a', 'petal-a-deep',
        'petal-b', 'petal-b-deep', 'silk', 'silk-hot', 'silk-deep', 'glow'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--cny-${name}`)]));
      night = SearcherSkins.cssVar('--cny-night') === '1';
      groups = null;
    }
    function resize(width, height) {
      W = width;
      H = height;
      groups = null;
      const box = SearcherSkins.searchBox();
      const side = Math.min(box.left, W - box.right);
      const below = H - box.bottom;
      const tall = side >= 190; // Otherwise the figures shrink to fit under the box.
      s = tall ? Math.min(side / 440, H / 820, 1.75) : clamp((below - 44) / 285, 0.16, 0.42);
      const ground = tall ? H - 168 * s : H - 34;
      place = {
        side, tall, ground,
        hero: { x: tall ? W - Math.max(side * 0.5, 215 * s) : W * 0.8, y: ground },
        town: { x: tall ? Math.max(side * 0.44, 190 * s) : W * 0.2, y: ground + (tall ? 34 : 8) * s },
      };
      // In a narrow window the branch must end above the shortcuts.
      const headroom = (box.top - 90) / 292;
      place.branch = tall ? s * 0.98 : headroom < 0.26 ? 0 : Math.min(headroom, 0.42, W / 1650);
      const random = noise(11);
      petals = Array.from({ length: Math.round(clamp(W / 90, 7, 22)) }, () => ({
        x: random() * W, y: random() * H, size: lerp(7, 12, random()) * clamp(s, 0.7, 1.3), fall: lerp(11, 24, random()),
        sway: lerp(14, 40, random()), rate: lerp(0.3, 0.7, random()), phase: random() * TAU, white: random() < 0.35,
      }));
      skyLanterns = Array.from({ length: tall ? 9 : 5 }, (_, i) => ({
        x: (i + 0.2 + random() * 0.6) / (tall ? 9 : 5) * W, y: random(), size: lerp(0.4, 1, random()), phase: random() * TAU,
      }));
    }

    /* ---------- Sky, ridges, clouds ---------- */

    // An auspicious cloud: lobes along an arch over a flat, rounded foot. `lobes` are
    // [x, y] joints in a box about 200 wide with the foot at y = 0.
    const CLOUDS = [
      [[-100, -12], [-78, -44], [-34, -66], [24, -62], [66, -40], [104, -12]],
      [[-96, -10], [-62, -36], [-14, -48], [30, -76], [80, -46], [110, -10]],
      [[-84, -10], [-50, -40], [6, -54], [52, -32], [88, -10]],
    ];
    function cloud(ctx, x, y, size, kind, fill, edge, line, lift, flip = 1, bank = false) {
      const joints = CLOUDS[kind];
      const lobes = [];
      let d = `M${joints[0]}`;
      for (let i = 1; i < joints.length; i++) {
        const [ax, ay] = joints[i - 1];
        const [bx, by] = joints[i];
        const chord = Math.hypot(bx - ax, by - ay);
        const r = chord * 0.505;
        d += `A${r} ${r} 0 0 1 ${bx} ${by}`;
        // The lobe's center, just outside the chord.
        const h = Math.sqrt(r * r - chord * chord / 4);
        lobes.push([(ax + bx) / 2 + (by - ay) / chord * h, (ay + by) / 2 - (bx - ax) / chord * h, r]);
      }
      const end = joints.at(-1)[0];
      // Free clouds trail off in wisps; in a bank the foot is hidden by the next row.
      if (bank) d += `C${end + 6} 14 ${end + 24} 30 ${end + 60} 38V90H${joints[0][0] - 60}V38C${joints[0][0] - 24} 30 ${joints[0][0] - 6} 14 ${joints[0]}Z`;
      else d += `C${end + 26} -8 ${end + 40} 2 ${end + 58} 0C${end + 40} 14 ${end} 12 ${end - 30} 12L${joints[0][0] + 20} 12C${joints[0][0] - 10} 12 ${joints[0][0] - 40} 14 ${joints[0][0] - 56} 0C${joints[0][0] - 36} 2 ${joints[0][0] - 24} -8 ${joints[0]}Z`;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size * flip, size);
      // Shadows ignore the flip, so only the size matters.
      const path = new Path2D(d);
      cut(ctx, path, vertical(ctx, -100, 12, ...fill), edge, { lift, rim: 0.9 });
      if (bank && line) {
        // Banked clouds are stacks of paper: each inner sheet steps in and warms a little.
        ctx.clip(path);
        for (const [k, tone] of [[0.86, 0.34], [0.72, 0.68]]) {
          cut(ctx, moved(path, 4 * (1 - k), 22 * (1 - k), 0, k), vertical(ctx, -90 * k, 26, mix(...fill, tone * 0.7), mix(...fill, tone)), mix(fill[1], edge, night ? 0.4 : 0.75), { lift: lift * 0.35, rim: 0.7, dark: night ? 0.4 : 0.2 });
        }
        ctx.translate(4 * 0.28, 22 * 0.28);
        ctx.scale(0.72, 0.72);
      }
      if (line) {
        if (!bank) ctx.clip(path);
        ctx.strokeStyle = line;
        // In a bank only the crown lobes carry a scroll, so the eye can rest.
        const largest = Math.max(...lobes.map(lobe => lobe[2]));
        lobes.forEach(([lx, ly, r], i) => {
          if (bank && r < largest * 0.93) return;
          const hand = i < lobes.length / 2 ? 1 : -1;
          ctx.lineWidth = bank ? 2.2 : 1.7;
          trace(ctx, spiral(lx, ly + r * 0.06, r * 0.74, r * 0.14, hand > 0 ? Math.PI * 0.75 : Math.PI * 0.25, hand * 1.55));
        });
      }
      ctx.restore();
    }

    // A range of peaks, each built from nested sheets that lighten into the mist.
    function range(ctx, base, height, step, seed, top, low, dip) {
      const random = noise(seed);
      const peaks = [];
      for (let x = -step * 0.4; x < W + step; x += step * lerp(0.62, 1.05, random())) {
        const edge = clamp(Math.abs(x / W - 0.5) * 2, 0, 1);
        // Keep the disc behind the goat open.
        const near = clamp(1 - Math.abs(x - place.hero.x) / ((place.tall ? 330 : 560) * s), 0, 1) ** 0.4;
        const h = height * lerp(0.6, 1, random()) * lerp(dip, 1, edge ** 1.4);
        const low = Math.min(h, Math.max(12, base - place.hero.y + lerp(20, 64, random()) * s));
        peaks.push({ x, h: lerp(h, low, near), w: step * lerp(0.75, 1.1, random()), lean: lerp(-0.22, 0.22, random()) });
      }
      // Tall peaks stand behind low ones.
      peaks.sort((a, b) => b.h - a.h);
      for (const { x, h, w, lean } of peaks) {
        for (let n = 0; n < 4; n++) {
          const k = 1 - n * 0.2;
          const [hw, hh, px] = [w * (1 - n * 0.11), h * k, x + lean * w * k];
          const path = new Path2D(`M${x - hw * 2} ${base + 60}C${x - hw * 1.5} ${base + 40} ${x - hw * 1.3} ${base + hh * 0.07} ${x - hw} ${base}C${x - hw * 0.5} ${base - hh * 0.12} ${px - hw * 0.42} ${base - hh} ${px} ${base - hh}C${px + hw * 0.34} ${base - hh} ${x + hw * 0.42} ${base - hh * 0.2} ${x + hw} ${base}C${x + hw * 1.3} ${base + hh * 0.12} ${x + hw * 1.5} ${base + 40} ${x + hw * 2} ${base + 60}Z`);
          ctx.globalAlpha = 1;
          const fill = ctx.createLinearGradient(0, base - hh, 0, base - hh + h * 0.95);
          fill.addColorStop(0, mix(top, low, n * 0.2));
          fill.addColorStop(1, low);
          cut(ctx, path, fill, mix(low, c.edge, n ? 0.25 : 0.75), { lift: n ? 2 : 6, rim: n ? 0.6 : 0.9, dark: n ? 0.16 : night ? 0.5 : 0.26 });
        }
      }
    }
    function mix(a, b, t) {
      const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
      const [p, q] = [parse(a), parse(b)];
      return `#${p.map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join('')}`;
    }
    function halo(ctx, x, y, radius, alpha) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
      [[0, 1], [0.3, 0.5], [0.6, 0.16], [1, 0]].forEach(([at, k]) => fill.addColorStop(at, `rgb(${c.glow} / ${alpha * k})`));
      ctx.fillStyle = fill;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    function circle(x, y, r) {
      const path = new Path2D();
      path.arc(x, y, r, 0, TAU);
      return path;
    }

    function paintSky(ctx) {
      ctx.fillStyle = vertical(ctx, 0, H, c['sky-top'], c['sky-mid'], c['sky-low']);
      ctx.fillRect(0, 0, W, H);
      // Clouds in relief, paper on paper: the sky itself has depth.
      if (night) {
        // Stars pricked through the paper.
        const random = noise(17);
        ctx.fillStyle = c['gold-light'];
        for (let i = 0; i < W * H / 9000; i++) {
          ctx.globalAlpha = lerp(0.25, 0.85, random());
          ctx.fill(circle(random() * W, random() ** 1.3 * H * 0.6, lerp(0.4, 1.2, random() ** 2)));
        }
        ctx.globalAlpha = 1;
      }
      const relief = [[0.355, 0.185, 1.05, 0, 1], [0.44, 0.215, 0.7, 2, -1], [0.655, 0.17, 0.95, 1, -1], [0.04, 0.45, 1, 1, 1], [0.985, 0.37, 0.95, 0, -1], [0.265, 0.53, 0.8, 2, -1], [0.735, 0.4, 0.62, 2, 1]];
      const size = clamp(Math.min(W / 1440, H / 820), 0.5, 1.7);
      for (const [x, y, k, kind, flip] of relief) {
        cloud(ctx, W * x, H * y, k * size, kind, [c.relief, c['relief-low']], c['relief-edge'], c['relief-line'], 6, flip);
      }
      const { x, y } = place.hero;
      const cy = y - 130 * s;
      if (night) halo(ctx, x, cy, 430 * s, 0.5);
      cut(ctx, circle(x, cy, 232 * s), c['ring-1'], c['relief-edge'], { lift: 8 * s, dark: 0.2 });
      cut(ctx, circle(x, cy, 208 * s), c['ring-2'], c['ring-1'], { lift: 7 * s, dark: 0.22 });
      const disc = ctx.createLinearGradient(0, cy - 184 * s, 0, cy + 150 * s);
      disc.addColorStop(0, c['disc-top']);
      disc.addColorStop(1, c['disc-low']);
      cut(ctx, circle(x, cy, 184 * s), disc, c['disc-edge'], { lift: 8 * s, rim: 1.4 });
    }

    /* ---------- The goat ---------- */

    // Drawn in a box 400 wide with the ground at y = 400, facing left.
    const GOAT = {
      body: 'M118 88C106 86 97 92 91 102C84 114 72 126 57 138C46 145 43 152 47 158C49 163 54 165 60 165C63 171 72 172 82 168C93 164 102 160 110 154C114 168 112 184 106 198C98 214 95 232 100 246C106 264 118 276 131 283C139 296 142 310 142 322C141 330 142 338 145 345L146 374C142 380 139 386 138 390L156 390C157 384 156 380 155 376L156 345C160 336 159 329 158 321C162 308 169 299 182 292C210 300 244 292 270 272C272 292 280 306 292 318C300 327 301 334 300 343L294 374C291 382 288 386 286 390L305 390C307 384 306 380 305 376L314 346C321 338 327 332 328 325C327 313 331 300 340 284C350 262 352 236 344 214C338 200 328 192 314 188C288 180 262 187 238 188C214 189 196 180 184 164C172 146 164 126 150 110C142 97 132 89 118 88Z',
      farFore: 'M112 254C99 263 87 269 77 278C69 285 69 295 74 303L87 335C89 341 88 346 86 350L101 356C104 350 104 345 103 340L95 302C112 299 130 294 142 284Z',
      farHind: 'M226 284C229 298 234 309 242 318C250 327 251 334 250 343L244 374C241 382 238 386 236 390L255 390C257 384 256 380 255 376L264 346C271 338 277 332 278 325C277 313 282 300 292 280L276 262L240 266Z',
      tail: 'M326 206C328 188 340 170 357 159C366 153 377 154 375 160C369 164 370 171 370 180C368 197 354 212 335 220Z',
      ear: 'M118 114C131 103 154 106 172 124C156 134 132 134 117 126Z',
      beard: 'M62 166C56 184 58 206 71 226C73 217 75 211 78 205C82 213 87 218 94 222C91 211 91 203 94 194C99 184 101 174 101 160Z',
      hooves: ['M138 389L156 389L160 400L149 400L148 395L146 400L133 400Z', 'M286 389L305 389L309 400L298 400L296 395L294 400L282 400Z'],
      farHooves: ['M236 389L255 389L259 400L248 400L246 395L244 400L232 400Z', 'M86 349L101 355L101 367L93 364L92 359L88 362L79 358Z'],
    };
    // The horn rises from the brow, sweeps over the neck and curls forward again.
    const HORN = [
      [[114, 98], [113, 66], [130, 36], [162, 20], [196, 26], [218, 52], [217, 84], [196, 103], [173, 97], [165, 78], [176, 65], [190, 71]],
      [31, 30, 28, 26, 23.5, 21, 18, 15, 12, 9, 6, 2],
    ];
    const crescent = (x, y, length, width, turn) =>
      moved(new Path2D(`M${-length / 2} 0Q0 ${-width * 2} ${length / 2} 0Q0 ${-width * 0.4} ${-length / 2} 0Z`), x, y, turn);
    const sliver = (x, y, length, width, turn) =>
      moved(new Path2D(`M0 0C${length * 0.3} ${-width} ${length * 0.7} ${-width * 0.7} ${length} 0C${length * 0.7} ${width * 0.4} ${length * 0.3} ${width * 0.5} 0 0Z`), x, y, turn);
    // One round petal: plum blossom, unlike cherry, has no notch.
    const PETAL = new Path2D('M0 -3.5C-3.4 -5 -7.4 -9 -7.4 -13.5C-7.4 -17.6 -3.8 -19.6 0 -19.6C3.8 -19.6 7.4 -17.6 7.4 -13.5C7.4 -9 3.4 -5 0 -3.5Z');

    function goatCuts() {
      const holes = new Path2D();
      const add = path => holes.addPath(path);
      const flower = (x, y, size, turn) => {
        for (let i = 0; i < 5; i++) add(moved(PETAL, x, y, turn + i * TAU / 5, size));
      };
      const curl = (x, y, r, from, turns, width) => add(ribbon(spiral(x, y, r, r * 0.12, from, turns, 26), Array.from({ length: 27 }, (_, i) => width * Math.sin(Math.PI * (0.12 + 0.84 * i / 26))), 1));
      // Sawtooth fans (锯齿纹) and crescents (月牙纹), the marks of a real paper-cut.
      const teeth = (x, y, r, from, to, count, length) => {
        for (let i = 0; i < count; i++) {
          const a = lerp(from, to, i / (count - 1));
          add(sliver(x + Math.cos(a) * r, y + Math.sin(a) * r, length * (0.72 + 0.28 * Math.sin(Math.PI * i / (count - 1))), 2.7, a));
        }
      };
      // Shoulder and haunch turn on a cloud scroll inside a fan of fur.
      curl(153, 238, 17, -0.6, -1.5, 6);
      teeth(153, 238, 23, 1.0, 4.0, 11, 14);
      curl(309, 236, 18, Math.PI + 0.6, 1.5, 6);
      teeth(309, 236, 24, -1.15, 2.2, 12, 14);
      // A plum blossom medallion on the flank.
      flower(231, 237, 1.12, 0);
      for (let i = 0; i < 10; i++) {
        const a = (i + 0.5) * TAU / 10;
        add(crescent(231 + Math.cos(a) * 29.5, 237 + Math.sin(a) * 29.5, 13, 2.4, a + Math.PI / 2));
      }
      for (const [x, y, length, turn] of [[188, 214, 17, 1.9], [190, 262, 17, -1.9], [274, 212, 17, 1.25], [272, 259, 15, -1.25]]) add(sliver(x, y, length, 3.4, turn));
      add(crescent(211, 280, 46, 3, Math.PI - 0.06));
      add(crescent(284, 195, 34, 2.6, 0.04));
      add(crescent(206, 194, 22, 2.4, 0.22));
      // Neck fur, falling in rows.
      for (const [x, y] of [[119, 142], [121, 155], [122, 168], [135, 146], [137, 159], [139, 172], [151, 144], [154, 157]]) add(sliver(x, y, 13, 2.8, 0.85));
      // Legs.
      for (const [x, y] of [[143, 288], [148, 300]]) add(sliver(x, y, 12, 2.4, 1.0));
      for (const [x, y] of [[293, 283], [299, 295], [306, 307]]) add(sliver(x, y, 14, 2.8, 0.75));
      // Face: lid, nostril, mouth, cheek.
      add(crescent(94, 112, 17, 1.9, -0.25));
      add(sliver(52, 151, 7, 2, -0.5));
      add(sliver(55, 160, 17, 1.5, -0.22));
      add(crescent(101, 143, 20, 3, 1.9));
      return holes;
    }

    function paintGoat(ctx) {
      const { x, y } = place.hero;
      ctx.save();
      ctx.translate(x - 200 * 0.72 * s, y - 400 * 0.72 * s);
      ctx.scale(0.72 * s, 0.72 * s);
      const far = vertical(ctx, 240, 400, c['goat-far'], c['goat-low']);
      const gold = ctx.createLinearGradient(110, 20, 200, 120);
      gold.addColorStop(0, c['gold-light']);
      gold.addColorStop(0.45, c.gold);
      gold.addColorStop(1, c['gold-deep']);
      const path = d => new Path2D(d);
      const horn = (points, fill, edge, ring, lift) => {
        const line = smooth(points, HORN[1], 6);
        cut(ctx, ribbon(points, HORN[1], 6), fill, edge, { lift, rim: 1.2 });
        // Growth rings, bowed toward the tip and closer together as the horn thins.
        ctx.strokeStyle = ring;
        let walked = 0;
        for (let i = 4; i < line.length - 6; i++) {
          const [px, py, r] = line[i];
          const [ax, ay] = line[i - 1];
          const d = Math.hypot(px - ax, py - ay);
          walked += d;
          if (walked < r * 0.8) continue;
          walked = 0;
          const [ux, uy] = [(px - ax) / d, (py - ay) / d];
          ctx.lineWidth = Math.max(0.8, r * 0.13);
          ctx.beginPath();
          ctx.moveTo(px + uy * r * 0.86, py - ux * r * 0.86);
          ctx.quadraticCurveTo(px + ux * r * 0.7, py + uy * r * 0.7, px - uy * r * 0.86, py + ux * r * 0.86);
          ctx.stroke();
        }
      };
      // The far one ends out of sight behind the near one.
      horn(HORN[0].slice(0, 5).map(([hx, hy]) => [hx * 0.92 - 5, hy * 0.92 - 1]), c['gold-deep'], c.gold, mix(c['gold-deep'], c.gold, 0.45), 3);
      GOAT.farHooves.forEach(d => cut(ctx, path(d), c.hoof, null, { lift: 2 }));
      cut(ctx, path(GOAT.farFore), far, c['goat-edge'], { lift: 3 });
      cut(ctx, path(GOAT.farHind), far, c['goat-edge'], { lift: 3 });
      cut(ctx, path(GOAT.tail), c['goat-low'], c['goat-edge'], { lift: 3 });
      GOAT.hooves.forEach(d => cut(ctx, path(d), c.hoof, null, { lift: 3 }));
      cut(ctx, path(GOAT.beard), c['goat-low'], c['goat-edge'], { lift: 3 });
      for (const [tx, ty, turn] of [[339, 201, -0.95], [345, 205, -0.6]]) cut(ctx, sliver(tx, ty, 20, 2.6, turn), c['goat-far'], null, { lift: 0 });
      const body = path(GOAT.body);
      body.addPath(goatCuts());
      cut(ctx, body, vertical(ctx, 90, 380, c.goat, c.goat, c['goat-low']), c['goat-edge'], { lift: 7, rim: 1.2, rule: 'evenodd' });
      for (const [bx, by, turn] of [[69, 178, 1.75], [80, 176, 1.65], [91, 172, 1.6]]) cut(ctx, sliver(bx, by, 24, 2.4, turn), c['goat-far'], null, { lift: 0 });
      // An inlaid eye with a glint: a cut-out would let the disc shine through.
      cut(ctx, path('M84 124C88 115 98 113 105 119C100 127 91 129 84 124Z'), c.eye, null, { lift: 0 });
      cut(ctx, circle(94.5, 118.6, 1.5), '#ffffff', null, { lift: 0 });
      horn(HORN[0], gold, c['gold-light'], c['gold-deep'], 5);
      // A curly forelock covers the root of the horn.
      cut(ctx, path('M92 101C86 95 90 85 99 87C100 78 112 76 117 83C125 79 134 85 132 94C139 98 137 109 128 109C124 115 115 114 112 109C104 113 93 110 92 101Z'), c.goat, c['goat-edge'], { lift: 3 });
      ctx.strokeStyle = c['goat-far'];
      ctx.lineWidth = 1.6;
      for (const [cx, cy, hand] of [[102, 98, 1], [116, 93, -1], [125, 101, 1]]) trace(ctx, spiral(cx, cy, 6, 1, Math.PI, hand * 1.2, 16));
      cut(ctx, path(GOAT.ear), c.goat, c['goat-edge'], { lift: 4 });
      cut(ctx, crescent(144, 121, 32, 3, 0.24), c['goat-far'], null, { lift: 0 });
      // A ribbon with a bell, for the holiday.
      const collar = new Path2D('M111 176C130 188 158 180 176 153L184 163C166 192 132 200 107 189Z');
      cut(ctx, collar, c.collar, c['gold-light'], { lift: 2.5, rim: 0.9 });
      const brass = ctx.createLinearGradient(105, 0, 133, 0);
      [c.gold, c['gold-light'], c.gold, c['gold-deep']].forEach((color, i) => brass.addColorStop(i / 3, color));
      cut(ctx, new Path2D('M119 190C108 193 104 205 105 212L133 212C134 205 130 193 119 190Z'), brass, c['gold-light'], { lift: 3, rim: 1 });
      cut(ctx, circle(119, 214, 3.6), c['gold-deep'], null, { lift: 1 });
      cut(ctx, rect(102, 209, 34, 4.6, 2.3), c.gold, c['gold-light'], { lift: 1, rim: 0.7 });
      ctx.restore();
    }

    /* ---------- The town ---------- */

    function roof(ctx, x, y, w, h, beam) {
      const [r, e] = [w * 0.27, w / 2];
      // Tips sweep up past the eave line; the slopes are concave.
      const path = new Path2D(`M${x - r} ${y - h}C${x - r * 1.25} ${y - h * 0.42} ${x - e * 0.8} ${y - h * 0.12} ${x - e} ${y - h * 0.36}C${x - e * 0.9} ${y + h * 0.08} ${x - e * 0.62} ${y} ${x - e * 0.4} ${y}L${x + e * 0.4} ${y}C${x + e * 0.62} ${y} ${x + e * 0.9} ${y + h * 0.08} ${x + e} ${y - h * 0.36}C${x + e * 0.8} ${y - h * 0.12} ${x + r * 1.25} ${y - h * 0.42} ${x + r} ${y - h}Z`);
      cut(ctx, path, vertical(ctx, y - h, y, c.roof, c['roof-low']), c['roof-edge'], { lift: 5, rim: 0.8 });
      ctx.save();
      ctx.clip(path);
      // Tile ribs, fanning out to the eave and ending in round tile caps.
      const ribs = Math.max(6, Math.round(w / 9));
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = c['roof-edge'];
      for (let i = 0; i <= ribs; i++) {
        const t = i / ribs * 2 - 1;
        ctx.globalAlpha = 0.38;
        ctx.beginPath();
        ctx.moveTo(x + t * r, y - h);
        ctx.quadraticCurveTo(x + t * r * 1.15, y - h * 0.4, x + t * e * 0.92, y);
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - e, y - h * 0.36);
      ctx.bezierCurveTo(x - e * 0.9, y + h * 0.08, x - e * 0.62, y, x - e * 0.4, y);
      ctx.lineTo(x + e * 0.4, y);
      ctx.bezierCurveTo(x + e * 0.62, y, x + e * 0.9, y + h * 0.08, x + e, y - h * 0.36);
      ctx.stroke();
      if (!beam) return;
      // Ridge beam with curled ends.
      cut(ctx, new Path2D(`M${x - r - 5} ${y - h - 6}C${x - r - 1} ${y - h - 6} ${x - r + 1} ${y - h - 2} ${x - r + 6} ${y - h - 2}L${x + r - 6} ${y - h - 2}C${x + r - 1} ${y - h - 2} ${x + r + 1} ${y - h - 6} ${x + r + 5} ${y - h - 6}C${x + r + 4} ${y - h} ${x + r + 2} ${y - h + 3} ${x + r - 1} ${y - h + 3}L${x - r + 1} ${y - h + 3}C${x - r - 2} ${y - h + 3} ${x - r - 4} ${y - h} ${x - r - 5} ${y - h - 6}Z`), c.gold, c['gold-light'], { lift: 2, rim: 0.7 });
    }
    function rect(x, y, w, h, r = 0) {
      const path = new Path2D();
      path.roundRect(x, y, w, h, r);
      return path;
    }
    function hall(ctx, x, y, w, h, bays) {
      cut(ctx, rect(x - w / 2, y - h, w, h), vertical(ctx, y - h, y, c.wall, c['wall-low']), null, { lift: 3 });
      const bay = w / bays;
      for (let i = 0; i < bays; i++) {
        const [bx, bw, by, bh] = [x - w / 2 + i * bay + bay * 0.2, bay * 0.6, y - h * 0.74, h * 0.62];
        const window = rect(bx, by, bw, bh, [bw * 0.45, bw * 0.45, 0.5, 0.5]);
        ctx.fillStyle = vertical(ctx, by, by + bh, c.window, c['window-hot'], c.window);
        ctx.fill(window);
        ctx.save();
        ctx.clip(window);
        ctx.strokeStyle = c.pillar;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (let k = 1; k < 3; k++) {
          ctx.moveTo(bx + bw * k / 3, by);
          ctx.lineTo(bx + bw * k / 3, by + bh);
        }
        for (let k = 1; k < 4; k++) {
          ctx.moveTo(bx, by + bh * k / 4);
          ctx.lineTo(bx + bw, by + bh * k / 4);
        }
        ctx.stroke();
        ctx.restore();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = c.pillar;
        ctx.stroke(window);
      }
      ctx.fillStyle = c.pillar;
      for (let i = 0; i <= bays; i++) ctx.fillRect(x - w / 2 + i * bay - 1.6, y - h, 3.2, h);
      // The eave above shades the top of the wall.
      const shade = ctx.createLinearGradient(0, y - h, 0, y - h * 0.4);
      shade.addColorStop(0, `rgb(${c.shadow} / ${night ? 0.6 : 0.4})`);
      shade.addColorStop(1, `rgb(${c.shadow} / 0)`);
      ctx.fillStyle = shade;
      ctx.fillRect(x - w / 2, y - h, w, h * 0.6);
    }
    function terrace(ctx, x, y, w, h) {
      cut(ctx, rect(x - w / 2, y - h, w, h, 1), vertical(ctx, y - h, y, c['wall-low'], c['roof-low']), c.edge, { lift: 3, rim: 0.7 });
    }
    function house(ctx, x, y, w, floors) {
      terrace(ctx, x, y, w * 1.02, 7);
      let foot = y - 7;
      floors.forEach(([k, wall, top, bays], i) => {
        hall(ctx, x, foot, w * k * 0.8, wall, bays);
        roof(ctx, x, foot - wall + 5, w * k * 1.24, top, i === floors.length - 1);
        foot -= wall + top - 8;
      });
      return foot;
    }
    function paintTown(ctx) {
      const { x, y } = place.town;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      // Back row first; the pagoda is the tall accent.
      house(ctx, 118, -34, 84, [[1, 30, 24, 3], [0.62, 18, 20, 2]]);
      house(ctx, -150, -26, 90, [[1, 30, 26, 3]]);
      const top = house(ctx, -62, -16, 104, [[1, 34, 24, 3], [0.88, 28, 22, 3], [0.76, 26, 21, 3], [0.64, 23, 20, 2], [0.52, 20, 24, 2]]);
      // Finial: stacked gold beads and a spire.
      for (const [dy, r] of [[-1, 5], [-9, 4], [-15.5, 3], [-20.5, 2.2]]) cut(ctx, circle(-62, top + dy - 6, r), c.gold, c['gold-light'], { lift: 1.5, rim: 0.7 });
      cut(ctx, new Path2D(`M-64 ${top - 27}L-62 ${top - 46}L-60 ${top - 27}Z`), c.gold, null, { lift: 1 });
      // Steps down from the main hall.
      for (let i = 4; i >= 0; i--) terrace(ctx, 40, 6 + i * 5.5, 30 + i * 5, 6);
      house(ctx, 40, 0, 118, [[1, 34, 30, 5], [0.6, 20, 24, 3]]);
      house(ctx, 160, 8, 82, [[1, 28, 25, 3]]);
      house(ctx, -128, 8, 100, [[1, 30, 27, 4]]);
      ctx.restore();
    }

    // A pine with flat, layered crowns; 100 tall, leaning to one side.
    function pine(ctx, x, y, size, flip) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size * flip, size);
      const bark = [c.branch, c['branch-edge'], { lift: 3, rim: 0.8 }];
      cut(ctx, ribbon([[0, 6], [-3, -18], [6, -42], [0, -64], [10, -88]], [11, 8, 6.5, 5, 2.5]), ...bark);
      cut(ctx, ribbon([[3, -34], [18, -44], [34, -48]], [5, 3.5, 2]), ...bark);
      cut(ctx, ribbon([[2, -54], [-14, -60], [-26, -62]], [4.5, 3, 2]), ...bark);
      // Lower crowns first, so each one shades the one below.
      for (const [px, py, w] of [[36, -46, 27], [-26, -60, 25], [20, -72, 25], [6, -90, 27]]) {
        const h = w * 0.62;
        const crown = new Path2D(`M${px - w} ${py}A${w * 0.34} ${w * 0.32} 0 0 1 ${px - w * 0.62} ${py - h * 0.55}A${w * 0.36} ${w * 0.34} 0 0 1 ${px - w * 0.08} ${py - h * 0.92}A${w * 0.36} ${w * 0.34} 0 0 1 ${px + w * 0.55} ${py - h * 0.58}A${w * 0.36} ${w * 0.32} 0 0 1 ${px + w} ${py}Q${px} ${py + h * 0.34} ${px - w} ${py}Z`);
        cut(ctx, crown, vertical(ctx, py - h, py, c.pine, c['pine-low']), c['roof-edge'], { lift: 3.5, rim: 0.8 });
        ctx.save();
        ctx.clip(crown);
        ctx.strokeStyle = c['roof-edge'];
        ctx.lineWidth = 0.7;
        ctx.globalAlpha = 0.6;
        // Needles fan out from the foot of each lobe.
        for (const [cx, r] of [[-0.6, 0.38], [0, 0.6], [0.56, 0.4]]) {
          for (let i = 0; i < 7; i++) {
            const a = -Math.PI * (0.12 + 0.76 * i / 6);
            trace(ctx, [[px + cx * w + Math.cos(a) * 2, py + Math.sin(a) * 2], [px + cx * w + Math.cos(a) * r * w, py + Math.sin(a) * r * w * 0.8]]);
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }

    /* ---------- Ledges and foreground ---------- */

    function paintLedges(ctx) {
      const { hero, town, tall, side } = place;
      const u = s;
      const fill = y => vertical(ctx, y, y + 190 * u, c.ledge, c['ledge-low']);
      const contour = (paths, y) => paths.forEach((d, i) => cut(ctx, new Path2D(d), i ? vertical(ctx, y, y + 170 * u, mix(c.ledge, c['ledge-low'], 0.35 * i), c['ledge-low']) : fill(y), i ? mix(c['ledge-low'], c.edge, 0.2) : c.edge, { lift: (i ? 3 : 8) * u, dark: i ? 0.25 : 0.45 }));
      // Rooted behind the ledges, so their feet are hidden.
      pine(ctx, hero.x + 178 * u, hero.y + 16 * u, 1.25 * u, -1);
      pine(ctx, town.x + 206 * u, town.y - 6 * u, 0.86 * u, 1);
      if (town.x > 260 * u) pine(ctx, town.x - 210 * u, town.y - 24 * u, u, -1);
      // A rise in the ground carries the back row of houses.
      ctx.save();
      ctx.translate(town.x, town.y);
      ctx.scale(u, u);
      cut(ctx, new Path2D(`M${-town.x / u - 20} 70V-26C-250 -40 -220 -36 -190 -34C-140 -32 -110 -24 -62 -24C0 -24 30 -42 92 -43C150 -44 190 -40 214 -22C232 -8 250 12 290 40V70Z`), vertical(ctx, -44, 30, c['ridge-3'], c.ledge), c.edge, { lift: 6, dark: 0.4 });
      ctx.restore();
      // The goat's rock: flat on top, stepping down toward the valley.
      const g = hero.y;
      contour([0, 1, 2].map(i => {
        const q = i * 17 * u;
        const l = hero.x - (176 - i * 26) * u;
        return `M${W + 20} ${H + 20}L${W + 20} ${g + q + 16 * u}C${W - side * 0.1} ${g + q + 6 * u} ${hero.x + 110 * u} ${g + q - 3 * u} ${hero.x} ${g + q - 2 * u}C${l + 70 * u} ${g + q - 1 * u} ${l + 10 * u} ${g + q + 2 * u} ${l} ${g + q + 18 * u}C${l - 6 * u} ${g + q + 34 * u} ${l - 40 * u} ${g + q + 34 * u} ${l - 58 * u} ${g + q + 50 * u}C${l - 74 * u} ${g + q + 66 * u} ${l - 120 * u} ${g + q + 70 * u} ${l - 170 * u} ${g + q + 104 * u}L${l - 200 * u} ${H + 20}Z`;
      }), g);
      // The town's terrace, on the other side of the valley.
      const t = town.y;
      const end = town.x + 226 * u;
      contour([0, 1, 2].map(i => {
        const q = i * 15 * u;
        const r = end - i * 24 * u;
        return `M-20 ${H + 20}L-20 ${t + q - 18 * u}C${town.x - 120 * u} ${t + q - 8 * u} ${town.x} ${t + q - 6 * u} ${r - 40 * u} ${t + q + 2 * u}C${r} ${t + q + 6 * u} ${r + 6 * u} ${t + q + 24 * u} ${r + 40 * u} ${t + q + 34 * u}C${r + 90 * u} ${t + q + 44 * u} ${r + 130 * u} ${t + q + 60 * u} ${r + 170 * u} ${t + q + 96 * u}L${r + 190 * u} ${H + 20}Z`;
      }), t);
    }
    // A bank of clouds across the page: a few big ones among small ones, higher at the sides.
    function bank(ctx, y, size, seed, fill, line, lift, corner = false) {
      const random = noise(seed);
      for (let row = 0; row < 2; row++) {
        let x = (row * 90 - 70) * size;
        while (x < W + 160 * size) {
          const side = Math.min(1, Math.abs(x / W - 0.5) * 2);
          const k = lerp(0.85, 1.6, random() ** 1.6) * lerp(0.85, 1.05, side) * (row ? 0.85 : 1);
          cloud(ctx, x, y - side ** 2 * 18 * size + (row * 40 + random() * 14) * size, k * size, Math.floor(random() * 3), fill, c['cloud-edge'], line, lift, random() < 0.5 ? -1 : 1, true);
          x += lerp(125, 175, random()) * k * size;
        }
      }
      // One plain sheet in the corner, for the skin button to sit on.
      if (corner) cloud(ctx, W - 24, H + 2, Math.max(0.62, size * 1.1), 0, fill, c['cloud-edge'], null, lift, 1, true);
    }

    /* ---------- Plum branch ---------- */

    function blossom(ctx, x, y, size, turn, white) {
      const [light, deep] = white ? [c['petal-b'], c['petal-b-deep']] : [c['petal-a'], c['petal-a-deep']];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(size, size);
      const fill = ctx.createRadialGradient(0, 0, 1, 0, 0, 19);
      fill.addColorStop(0, deep);
      fill.addColorStop(0.42, mix(deep, light, 0.62));
      fill.addColorStop(1, light);
      const petal = new Path2D('M0 0C-6 -3 -12.4 -8.5 -11.8 -14.6C-11.2 -20 -5.4 -21.6 0 -21.6C5.4 -21.6 11.2 -20 11.8 -14.6C12.4 -8.5 6 -3 0 0Z');
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate(i * TAU / 5);
        cut(ctx, petal, fill, white ? '#ffffff' : mix(light, '#ffffff', 0.4), { lift: 1.6, rim: 0.6, dark: 0.35 });
        ctx.restore();
      }
      ctx.strokeStyle = c.gold;
      ctx.fillStyle = c['gold-light'];
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 10; i++) {
        const [a, r] = [i * TAU / 10 + 0.2, i % 2 ? 7 : 9.6];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.15, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = c.gold;
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // The branch grows in from the top-left corner, in a box about 420 wide.
    const LIMBS = [
      [[[232, 176], [262, 160], [286, 134], [318, 122]], [6, 5, 3.4, 1.4]],
      [[[118, 142], [138, 176], [132, 214], [152, 252], [150, 282]], [9, 7, 5.5, 3.6, 1.6]],
      [[[136, 206], [112, 232], [106, 262]], [5, 3.4, 1.4]],
      [[[176, 160], [196, 128], [226, 112], [238, 92]], [7, 5, 3.4, 1.4]],
      [[[60, 112], [66, 160], [48, 196], [54, 236]], [9, 6.6, 4.4, 1.6]],
      [[[300, 200], [330, 188], [352, 194], [376, 184]], [5, 4, 3, 1.3]],
      [[[-24, 74], [22, 96], [64, 112], [116, 142], [168, 152], [212, 178], [262, 182], [304, 204], [346, 224], [372, 252]], [30, 25, 21, 17, 14, 11, 9, 6.6, 4, 1.6]],
    ];
    const BLOSSOMS = [
      [118, 134, 1.25, 0.3, 0], [146, 158, 0.95, 1.1, 1], [92, 122, 0.8, 0.8, 1], [240, 92, 0.95, 0.1, 0], [222, 114, 0.7, 0.9, 1],
      [214, 176, 1.15, 0.6, 0], [240, 190, 0.8, 0.2, 1], [318, 120, 0.9, 0.5, 0], [288, 136, 0.65, 1.2, 0], [304, 204, 0.95, 0.9, 1],
      [330, 190, 0.7, 0.3, 0], [352, 230, 0.85, 0.7, 0], [140, 214, 0.85, 0.2, 0], [152, 256, 1, 0.8, 1], [106, 258, 0.8, 0.4, 0],
      [54, 200, 0.95, 0.9, 0], [66, 156, 0.7, 0.1, 1], [28, 92, 1, 0.5, 0],
    ];
    const BUDS = [[376, 184, 1.2], [372, 252, 2.4], [150, 282, 3.1], [54, 236, 2.9], [262, 160, -0.3], [138, 230, 1.6], [187, 141, -1], [203, 124, 1.9], [268, 182, 0.4], [340, 190, 0.1], [50, 224, -1.4], [286, 133, -0.4]];
    function paintBranch(ctx) {
      ctx.save();
      ctx.scale(place.branch, place.branch);
      const fill = ctx.createLinearGradient(0, 60, 300, 260);
      fill.addColorStop(0, c.branch);
      fill.addColorStop(1, c['branch-low']);
      for (const [points, widths] of LIMBS) cut(ctx, ribbon(points, widths), fill, c['branch-edge'], { lift: 5, rim: 0.9 });
      // Bark: short cuts along the main limb.
      ctx.strokeStyle = c['branch-edge'];
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.55;
      for (const [x, y, dx, dy] of [[-4, 90, 26, 11], [34, 104, 20, 8], [72, 120, 18, 10], [96, 128, 12, 8], [158, 150, 18, 4], [190, 165, 12, 7]]) trace(ctx, [[x, y], [x + dx * 0.5, y + dy * 0.5 - 1.5], [x + dx, y + dy]]);
      ctx.globalAlpha = 1;
      for (const [x, y, turn] of BUDS) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(turn);
        cut(ctx, circle(0, -6, 4.6), c['petal-a'], mix(c['petal-a'], '#ffffff', 0.45), { lift: 2, dark: 0.3 });
        cut(ctx, new Path2D('M-3.6 -3C-2.6 2 2.6 2 3.6 -3C1.8 -3.6 1 -2.4 0 -4.4C-1 -2.4 -1.8 -3.6 -3.6 -3Z'), c.branch, null, { lift: 0 });
        ctx.restore();
      }
      for (const [x, y, size, turn, white] of BLOSSOMS) blossom(ctx, x, y, size, turn, white);
      ctx.restore();
    }

    /* ---------- Lanterns ---------- */

    // 春 in regular script, as brush strokes in a 100 x 100 box. A level stroke starts with a
    // slanted entry, thins in the middle and closes with a pressed shoulder.
    const level = (x0, y0, x1, y1, w) => {
      const l = Math.hypot(x1 - x0, y1 - y0);
      return moved(new Path2D(`M${-0.1 * w} ${-0.75 * w}Q${0.6 * w} ${-0.8 * w} ${1.3 * w} ${-0.34 * w}Q${l * 0.5} ${-0.16 * w} ${l - 1.7 * w} ${-0.42 * w}Q${l - 1.05 * w} ${-0.95 * w} ${l - 0.6 * w} ${-0.8 * w}Q${l + 0.25 * w} ${-0.4 * w} ${l + 0.1 * w} ${0.1 * w}Q${l - 0.5 * w} ${0.72 * w} ${l - 1.5 * w} ${0.44 * w}Q${l * 0.5} ${0.3 * w} ${1.1 * w} ${0.5 * w}Q${0.3 * w} ${0.72 * w} ${0.1 * w} ${0.2 * w}Z`), x0, y0, Math.atan2(y1 - y0, x1 - x0));
    };
    const SPRING = [
      level(27, 20, 73, 14.5, 6), level(24, 33, 75, 27.5, 5.6), level(7, 48.5, 94, 40.5, 6.6),
      ...['M43 3Q50 1 56 7C55 28 48 48 34 62C24 71 13 77 3 80Q1 79.5 3 78C18 69 28 58 35 46C42 33 45 21 45 12Q45 7 43 3Z',
        'M54 43C61 54 71 61 83 66Q90 69 99 70Q100 71.5 98 72.5C91 74 85 77 80 80.5Q77 82 74.5 79C66 69 57 57 51 45Z',
        'M31 58Q37 57 40 62C39 74 39 84 40.5 95Q38 101 33.5 97.5C33.5 84 34 72 31 58Z',
        'M37 61.5C45 60.5 53 59.5 59 57.5Q64 53.5 69.5 58.5Q70.5 62 68.5 65C67.5 76 67.5 86 68.5 96.5Q65 102 61 97C61.5 86 61.5 75 61 64C54 64.5 46 65.5 38 66.5Z'].map(d => new Path2D(d)),
      level(38, 79, 63, 77.5, 3.8), level(38, 94, 63, 92.5, 4),
    ];
    // Body centered on x = 0 with the cord at y = 0; `round` is wide, otherwise tall.
    function lanternSprite(size, round, character) {
      const [rx, ry] = round ? [54, 43] : [35, 49];
      const cy = 17 + ry;
      const body = sheet(160 * size, (cy + ry + 30) * size, ctx => {
        ctx.scale(size, size);
        const silk = new Path2D(`M-20 ${cy - ry}C${-rx * 0.86} ${cy - ry * 0.98} ${-rx} ${cy - ry * 0.45} ${-rx} ${cy}C${-rx} ${cy + ry * 0.45} ${-rx * 0.86} ${cy + ry * 0.98} -20 ${cy + ry}L20 ${cy + ry}C${rx * 0.86} ${cy + ry * 0.98} ${rx} ${cy + ry * 0.45} ${rx} ${cy}C${rx} ${cy - ry * 0.45} ${rx * 0.86} ${cy - ry * 0.98} 20 ${cy - ry}Z`);
        const fill = ctx.createRadialGradient(-rx * 0.16, cy - ry * 0.12, 2, 0, cy, rx * 1.12);
        fill.addColorStop(0, c['silk-hot']);
        fill.addColorStop(0.5, c.silk);
        fill.addColorStop(1, c['silk-deep']);
        cut(ctx, silk, fill, mix(c.silk, '#ffffff', 0.35), { lift: 6, rim: 0.9 });
        ctx.save();
        ctx.clip(silk);
        // Ribs: meridians of the globe, each with a dark seam and a lit side.
        for (const [color, shift, alpha, width] of [[c['silk-deep'], 0, 0.6, 1.1], [c['silk-hot'], 1.3, 0.5, 0.9]]) {
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = width;
          for (let i = -5; i <= 5; i++) {
            const k = Math.sin(i / 6 * Math.PI / 2);
            const [a, b] = [k * 20 + shift, k * rx * 1.02 + shift];
            ctx.beginPath();
            ctx.moveTo(a, cy - ry);
            ctx.bezierCurveTo(b * 0.9, cy - ry * 0.96, b, cy - ry * 0.45, b, cy);
            ctx.bezierCurveTo(b, cy + ry * 0.45, b * 0.9, cy + ry * 0.96, a, cy + ry);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
        ctx.restore();
        const gold = ctx.createLinearGradient(-24, 0, 24, 0);
        [c['gold-deep'], c['gold-light'], c.gold, c['gold-deep']].forEach((color, i) => gold.addColorStop([0, 0.32, 0.6, 1][i], color));
        for (const way of [-1, 1]) {
          const y = cy + way * ry;
          // Scalloped collar over the silk, then the cap.
          let d = `M-25 ${y}`;
          for (let i = 0; i < 5; i++) d += `A5 6 0 0 ${way < 0 ? 0 : 1} ${-15 + i * 10} ${y}`;
          cut(ctx, new Path2D(`${d}L22 ${y + way * 4}L-22 ${y + way * 4}Z`), gold, null, { lift: 2 });
          cut(ctx, rect(-21, way < 0 ? y - 8 : y, 42, 8, 2.5), gold, c['gold-light'], { lift: 2, rim: 0.7 });
          ctx.fillStyle = c['gold-deep'];
          ctx.globalAlpha = 0.5;
          ctx.fillRect(-20, way < 0 ? y - 3 : y + 2, 40, 1);
          ctx.globalAlpha = 1;
        }
        cut(ctx, circle(0, 5, 3.4), gold, c['gold-light'], { lift: 1, rim: 0.6 });
        if (character) {
          ctx.translate(-32, cy - 32.5);
          ctx.scale(0.64, 0.64);
          const glyph = new Path2D();
          SPRING.forEach(stroke => glyph.addPath(stroke));
          cut(ctx, glyph, vertical(ctx, 0, 100, mix(c['gold-light'], '#ffffff', 0.45), c['gold-light'], c.gold), null, { lift: 2, dark: 0.55 });
        } else {
          ctx.translate(0, cy);
          ctx.fillStyle = c['gold-light'];
          for (let i = 0; i < 5; i++) cut(ctx, moved(PETAL, 0, 0, i * TAU / 5, round ? 1.05 : 0.9), c['gold-light'], null, { lift: 1, dark: 0.4 });
          ctx.beginPath();
          ctx.arc(0, 0, 2, 0, TAU);
          ctx.fill();
        }
      }, -80 * size, 0);
      const foot = (cy + ry + 7) * size;
      const tassel = sheet(40 * size, 96 * size, ctx => {
        ctx.scale(size, size);
        ctx.strokeStyle = c.gold;
        ctx.lineWidth = 1.4;
        trace(ctx, [[0, 0], [0, 14]]);
        cut(ctx, new Path2D('M0 10L6 17L0 24L-6 17Z'), c.gold, c['gold-light'], { lift: 1.5, rim: 0.7 });
        cut(ctx, circle(0, 28, 4.4), c.silk, c['silk-hot'], { lift: 1.5, rim: 0.7 });
        // Silk threads, slightly flared.
        for (let i = -6; i <= 6; i++) {
          ctx.strokeStyle = i % 2 ? c.silk : c['silk-deep'];
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(i * 0.55, 34);
          ctx.bezierCurveTo(i * 1.1, 46, i * 0.9, 62, i * 1.25, 84 - Math.abs(i) * 0.7);
          ctx.stroke();
        }
        cut(ctx, rect(-5, 31, 10, 6, 2), c.gold, c['gold-light'], { lift: 1, rim: 0.6 });
      }, -20 * size, 0);
      return { body, tassel, foot, middle: cy * size, glow: rx * 3.6 * size };
    }
    function hangLanterns() {
      const { side, tall, branch } = place;
      const list = tall ? [
        // [x, length of the cord, size, round, character]; the first two hang from the branch.
        [352 * branch, 262 * branch, 0.5 * s, false, false, 234 * branch],
        [240 * branch, 200 * branch + 46 * s, 0.62 * s, true, false, 186 * branch],
        [W - side * 0.86, 104 * s, 0.6 * s, false, false, 0],
        [W - side * 0.56, 66 * s, 0.5 * s, true, false, 0],
        [W - side * 0.2, 96 * s, 1.02 * s, true, true, 0],
      ] : [[W - 92, 44, 0.4, true, false, 0], [W - 38, 62, 0.52, true, true, 0]];
      const random = noise(5);
      lanterns = list.map(([x, y, size, round, character, from]) => ({
        x, from, cord: y - from, ...lanternSprite(size, round, character), size,
        rate: lerp(0.62, 0.8, random()) / Math.sqrt(size + 0.4), phase: random() * TAU, sway: lerp(0.016, 0.026, random()),
      }));
    }
    const SLIDE = 60; // How far the branch comes in from the side, with its lanterns.
    const settled = SearcherSkins.opening();
    function drawLanterns(ctx, t, part) {
      for (const lamp of lanterns) {
        const swing = Math.sin(t * lamp.rate + lamp.phase) * lamp.sway * 1.6;
        const trail = Math.sin(t * lamp.rate + lamp.phase - 0.9) * lamp.sway * 2.4;
        ctx.save();
        // They are let down while the page unrolls.
        ctx.translate(lamp.x - (lamp.from ? SLIDE * (1 - part) : 0), lamp.from);
        ctx.rotate(swing);
        const drop = lamp.cord - (1 - part) * (lamp.from ? lamp.cord * 0.7 : lamp.cord + lamp.foot);
        ctx.strokeStyle = c.gold;
        ctx.lineWidth = Math.max(0.8, 1.5 * lamp.size);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, drop + 4 * lamp.size);
        ctx.stroke();
        ctx.translate(0, drop);
        if (night) {
          ctx.globalAlpha = 0.8 + 0.12 * Math.sin(t * 0.9 + lamp.phase * 3);
          ctx.drawImage(sprites.glow, -lamp.glow, lamp.middle - lamp.glow, lamp.glow * 2, lamp.glow * 2);
          ctx.globalAlpha = 1;
        }
        ctx.save();
        ctx.translate(0, lamp.foot);
        ctx.rotate(trail - swing);
        ctx.drawImage(lamp.tassel.canvas, lamp.tassel.x, 0, lamp.tassel.width, lamp.tassel.height);
        ctx.restore();
        ctx.drawImage(lamp.body.canvas, lamp.body.x, 0, lamp.body.width, lamp.body.height);
        ctx.restore();
      }
    }

    /* ---------- Drifting things ---------- */

    function paintSprites() {
      sprites.glow = sheet(128, 128, ctx => halo(ctx, 64, 64, 64, 0.62)).canvas;
      sprites.petals = [false, true].map(white => sheet(28, 28, ctx => {
        const [light, deep] = white ? [c['petal-b'], c['petal-b-deep']] : [c['petal-a'], c['petal-a-deep']];
        ctx.translate(14, 23);
        cut(ctx, new Path2D('M1 1C-7 -2 -11 -9 -8 -15C-5 -20 3 -21 7 -17C11 -12 8 -3 1 1Z'), vertical(ctx, 2, -18, deep, light, light), mix(light, '#ffffff', 0.5), { lift: 1, rim: 0.7, dark: 0.25 });
      }).canvas);
      if (night) sprites.sky = sheet(60, 60, ctx => {
        halo(ctx, 30, 32, 28, 0.6);
        const paper = new Path2D('M22 22C22 16 38 16 38 22L36 40L24 40Z');
        ctx.fillStyle = vertical(ctx, 16, 40, c.silk, c['silk-hot'], c['window-hot']);
        ctx.fill(paper);
      }).canvas;
    }
    function drawPetals(ctx, t, dt) {
      for (const petal of petals) {
        petal.y += petal.fall * dt;
        petal.x += petal.fall * 0.35 * dt;
        if (petal.y > H + 20) petal.y = -20;
        if (petal.x > W + 50) petal.x = -50;
        const turn = t * petal.rate + petal.phase;
        ctx.save();
        ctx.translate(petal.x + Math.sin(turn) * petal.sway, petal.y);
        ctx.rotate(turn * 0.8);
        // Turning over in the air.
        ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(turn * 1.1)));
        ctx.drawImage(sprites.petals[petal.white ? 1 : 0], -petal.size, -petal.size, petal.size * 2, petal.size * 2);
        ctx.restore();
      }
    }
    function drawSkyLanterns(ctx, t) {
      const span = H * 0.78;
      for (const lamp of skyLanterns) {
        const up = (lamp.y + t * 0.006 * lamp.size) % 1;
        const size = 46 * lamp.size * clamp(s, 0.6, 1.4);
        ctx.globalAlpha = Math.min(1, up * 6, (1 - up) * 5) * lerp(0.55, 1, lamp.size);
        ctx.drawImage(sprites.sky, lamp.x + Math.sin(t * 0.12 + lamp.phase) * 16 - size / 2, span * (1 - up) - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }

    function paintAll() {
      const size = clamp(Math.min(W / 1440, H / 820), 0.5, 1.6);
      const puff = place.tall ? size : 0.34; // Size of the cloud banks.
      // In a narrow window the hills drop, so the disc still rises behind the goat.
      const horizon = place.tall ? H * 0.8 : place.ground - 22;
      const from = H * 0.36;
      const top = Math.max(0, place.ground - 330 * s); // Nothing on the ledges is taller.
      const back = [c['cloud-back'], c['cloud-back-low']];
      const front = [c.cloud, c['cloud-low']];
      groups = [
        // `rise` is how far a group comes up while the page unrolls, `drift` its slow sway.
        { ...sheet(W, H, paintSky), rise: 0, drift: 0 },
        { ...sheet(W, H - from, ctx => {
          range(ctx, horizon, H * 0.3, 210 * size, 3, c['ridge-1'], c['ridge-1-low'], 0.5);
          range(ctx, horizon + 36 * size, H * 0.21, 180 * size, 8, c['ridge-2'], c['ridge-2-low'], 0.5);
          range(ctx, horizon + 74 * size, H * 0.13, 170 * size, 21, c['ridge-3'], c['ridge-3-low'], 0.7);
        }, 0, from), rise: 24, drift: 0 },
        { ...sheet(W + 80, 200 * size, ctx => bank(ctx, H - 72 * puff, 0.62 * puff, 4, back, c['cloud-back-line'], 5), -40, H - 170 * size), rise: 34, drift: 7 },
        { ...sheet(W, H - top, ctx => {
          paintLedges(ctx);
          paintTown(ctx);
          paintGoat(ctx);
        }, 0, top), rise: 44, drift: 0 },
        { ...sheet(W + 80, 200 * size, ctx => bank(ctx, H - 22 * puff, 0.8 * puff, 9, front, c['cloud-line'], 8, true), -40, H - 170 * size), rise: 52, drift: -9 },
      ];
      const room = place.branch > 0;
      groups.push({ ...sheet(room ? 430 * place.branch : 1, room ? 320 * place.branch : 1, ctx => room && paintBranch(ctx)), slide: SLIDE, rise: 0, drift: 0, front: true });
      hangLanterns();
      paintSprites();
    }

    return SearcherSkins.canvasLayer({
      fps: 75,
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        if (!groups) paintAll();
        const part = settled();
        groups.forEach((group, i) => {
          if (group.front) drawLanterns(ctx, t, part); // Their cords pass behind the blossoms.
          const x = group.x + (still.matches ? 0 : Math.sin(t * 0.16) * group.drift) - (group.slide || 0) * (1 - part);
          ctx.drawImage(group.canvas, x, group.y + group.rise * (1 - part), group.width, group.height);
          if (!i && night) drawSkyLanterns(ctx, t);
        });
        drawPetals(ctx, t, dt);
      },
    });
  },
});
