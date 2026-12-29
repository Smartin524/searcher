"use strict";

// Chinese New Year 2027, Jiangnan water town (江南水乡) under fresh snow, in fine ink line
// and pale washes. White houses with horse-head gables (马头墙) recede along the left bank;
// an arched stone bridge closes the basin on the right and its reflection completes the
// circle; a black-awning boat (乌篷船) glides past, framed by a red plum tree. Light mode is
// a pearly morning, dark mode a blue New Year's Eve with lamps on the water.
//
// The town is a small 3D model in metres, seen in one-point perspective through project().
// Painting it a second time with heights negated gives an exact reflection. Both are cached;
// each frame only shifts slices of the reflection and moves the boat, lanterns, birds,
// smoke and snow.
SearcherSkins.define('spring-town', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    // Seeded noise: repaints must not move anything.
    const noise = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };

    let W = 0;
    let H = 0;
    let s = 1;             // Pixels per design pixel (the design is 1440 x 820).
    let vx = 0;            // Vanishing point.
    let horizon = 0;
    let bank = -18;        // X of the left quay's edge, in metres.
    let mirror = 1;        // -1 while painting the reflection.
    let roomy = true;      // False when the window has no side columns.
    let night = false;
    let c = {};
    let layers = null;     // Cached paint.
    let lanterns = [];
    let flakes = [];
    let chimney = null;
    let clock = 0;

    /* ---------- Paint helpers ---------- */

    function sheet(width, height, paint, x = 0, y = 0, detail = 1) {
      const ratio = (devicePixelRatio || 1) * detail;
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
      return { canvas, x, y, width: canvas.width / ratio, height: canvas.height / ratio, ratio };
    }
    const stamp = (ctx, art, x = art.x, y = art.y) => ctx.drawImage(art.canvas, x, y, art.width, art.height);
    const tones = new Map();
    function mix(a, b, t) {
      const key = `${a}${b}${t.toFixed(2)}`;
      if (!tones.has(key)) {
        const [p, q] = [a, b].map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
        tones.set(key, `#${p.map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join('')}`);
      }
      return tones.get(key);
    }
    const fade = (hex, alpha) => hex + Math.round(clamp(alpha) * 255).toString(16).padStart(2, '0');
    function blend(ctx, x0, y0, x1, y1, ...stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((color, i) => fill.addColorStop(i / (stops.length - 1), color));
      return fill;
    }
    function halo(ctx, x, y, radius, alpha, color = c.glow) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
      [[0, 1], [0.25, 0.5], [0.55, 0.15], [1, 0]].forEach(([at, k]) => fill.addColorStop(at, `rgb(${color} / ${alpha * k})`));
      ctx.fillStyle = fill;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    function trace(ctx, points) {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    function fillOn(ctx, d, fill, line, width = 1) {
      const path = typeof d === 'string' ? new Path2D(d) : d;
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill(path);
      }
      if (line) {
        ctx.strokeStyle = line;
        ctx.lineWidth = width;
        ctx.stroke(path);
      }
      return path;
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
    function ribbon(line) {
      const left = [];
      const right = [];
      line.forEach(([x, y, r], i) => {
        const [ax, ay] = line[Math.max(0, i - 1)];
        const [bx, by] = line[Math.min(line.length - 1, i + 1)];
        const d = Math.hypot(bx - ax, by - ay) || 1;
        left.push(`${x + (by - ay) / d * r} ${y - (bx - ax) / d * r}`);
        right.unshift(`${x - (by - ay) / d * r} ${y + (bx - ax) / d * r}`);
      });
      return new Path2D(`M${left.join('L')}L${right.join('L')}Z`);
    }

    /* ---------- The camera ---------- */

    const EYE = 2.7;       // Eye height above the water.
    const GROUND = 0.9;    // Quay height above the water.
    const BRIDGE = { x: 8.33, z: 31.7, r: 4.1, crown: 4.95, half: 10.6, deep: 3.6 };
    const scaleAt = z => 760 * s / z;
    const project = (x, h, z) => {
      const k = scaleAt(z);
      return [vx + x * k, horizon + (EYE - h * mirror) * k];
    };
    // Colors pale into the mist with distance.
    const air = (color, z) => mix(color, c.mist, clamp((z - 22) / 80, 0, 0.86));
    const pen = z => clamp(0.95 * Math.sqrt(20 / z) * Math.sqrt(s), 0.4, 1.4);

    function outline(points, open) {
      const path = new Path2D();
      points.forEach((point, i) => {
        const [x, y] = project(...point);
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
      });
      if (!open) path.closePath();
      return path;
    }
    function shape(ctx, points, fill, line, width) {
      return fillOn(ctx, outline(points), fill, line, width);
    }
    // Vertical gradient between two heights at one depth.
    const wash = (ctx, z, h0, h1, ...stops) => blend(ctx, 0, project(0, h0, z)[1], 0, project(0, h1, z)[1], ...stops);

    // A wall seen from the front or along its length: f(u, h, out) is u metres along it,
    // h high and `out` metres in front of it. All facade art is drawn through such a face.
    const frontFace = (x0, z) => Object.assign((u, h, out = 0) => [x0 + u, h, z - out], { z });
    const sideFace = (x, z0, way) => Object.assign((u, h, out = 0) => [x + way * out, h, z0 + u], { z: z0 });
    const panel = (f, u0, h0, u1, h1, out = 0) => [f(u0, h0, out), f(u1, h0, out), f(u1, h1, out), f(u0, h1, out)];

    // Stone block: top, front and the side turned to the camera.
    function block(ctx, x0, x1, h0, h1, z0, z1, tone, top) {
      const line = fade(air(c.ink, z0), 0.45);
      if (mirror > 0) shape(ctx, [[x0, h1, z0], [x1, h1, z0], [x1, h1, z1], [x0, h1, z1]], top, line, pen(z0) * 0.6);
      const x = x1 < 0 ? x1 : x0;
      shape(ctx, [[x, h0, z0], [x, h1, z0], [x, h1, z1], [x, h0, z1]], mix(tone, c.ink, night ? 0.35 : 0.24), line, pen(z0) * 0.6);
      shape(ctx, [[x0, h0, z0], [x1, h0, z0], [x1, h1, z0], [x0, h1, z0]], tone, line, pen(z0) * 0.6);
    }

    /* ---------- Roofs ---------- */

    // Tiled slope along a face, from the eave (out0, h0) up to (out1, h1), under snow that
    // has slid a little and lets the tile rows show along the eave.
    function slope(ctx, f, u0, u1, h0, out0, h1, out1, seed, cover = 0.8) {
      const random = noise(seed);
      const z = f(u0, 0, 0)[2];
      const at = (u, t) => f(u, lerp(h0, h1, t) - Math.sin(t * Math.PI) * 0.09, lerp(out0, out1, t));
      const tile = air(c.tile, z);
      if (!out1) {
        // A hood on a wall needs its shaded underside and closed ends, or it would float.
        const wood = air(c['wood-deep'], z);
        shape(ctx, [f(u0, h0, 0), f(u1, h0, 0), f(u1, h0, out0), f(u0, h0, out0)], wood);
        for (const u of [u0, u1]) shape(ctx, [f(u, h0, 0), at(u, 0), at(u, 0.5), at(u, 1)], air(c['wall-shade'], z), air(c.ink, z), pen(z) * 0.7);
      }
      shape(ctx, [at(u0, 0), at(u1, 0), at(u1, 0.5), at(u1, 1), at(u0, 1), at(u0, 0.5)], tile, air(c.ink, z), pen(z) * 0.8);
      const pitch = scaleAt(z) > 22 * s ? 0.24 : 0.4;
      const rows = new Path2D();
      const seams = new Path2D();
      const ends = new Path2D();
      const edge = [];
      // On a face seen at a slant the slope is sheared, and small dips would turn into spikes.
      const dip = f(u0, 0)[0] === f(u1, 0)[0] ? 0 : 0.02;
      const [bare, turn] = [0.09 + (1 - cover) * 0.35, random() * TAU];
      for (let u = u0 + pitch / 2; u < u1; u += pitch) {
        rows.addPath(outline([at(u, 0), at(u, 0.6)], true));
        seams.addPath(outline([at(u, 0.05), at(u, 1)], true));
        const [x, y] = project(...at(u, 0));
        const r = Math.max(0.5, pitch * 0.3 * scaleAt(f(u, 0)[2]));
        ends.moveTo(x + r, y);
        ends.arc(x, y, r, 0, TAU);
        // The edge of the snow wanders, and hangs lower between two tile rows.
        const depth = Math.max(0.03, bare * (1 + 0.45 * Math.sin(u * 0.9 + turn) + dip * 12 * Math.sin(u * 3.1 + turn * 2)) + (random() - 0.5) * dip);
        edge.push(at(u - pitch * 0.35, depth + dip), at(u, Math.max(0.02, depth - dip)), at(u + pitch * 0.35, depth + dip));
      }
      ctx.strokeStyle = air(c['tile-light'], z);
      ctx.lineWidth = Math.max(0.5, pitch * 0.3 * scaleAt(z));
      ctx.stroke(rows);
      const [, yTop] = project(...at(u0, 1));
      const [, yLow] = project(...at(u0, 0));
      const snow = shape(ctx, [at(u0, 0.99), ...edge, at(u1, 0.99)], blend(ctx, 0, yTop, 0, yLow, air(c.snow, z), air(mix(c.snow, c['snow-shade'], 0.65), z)));
      ctx.save();
      ctx.clip(snow);
      ctx.strokeStyle = fade(air(c['snow-shade'], z), 0.75);
      ctx.lineWidth = pen(z) * 0.8;
      ctx.stroke(seams);
      ctx.restore();
      fillOn(ctx, ends, tile, air(c['tile-light'], z), pen(z) * 0.5);
    }

    // One step of a horse-head wall: a little tiled cap that kicks up at its outer end.
    // `tip` is -1 or 1 for the end that kicks up, 0 for both.
    function cap(ctx, x0, x1, h, z, tip, seed) {
      const random = noise(seed);
      const lift = x => {
        const far = tip < 0 ? (x1 - x) / (x1 - x0) : tip > 0 ? (x - x0) / (x1 - x0) : Math.abs((x - x0) / (x1 - x0) * 2 - 1);
        return 0.34 * clamp((far - 0.55) / 0.45) ** 2.2;
      };
      const n = Math.max(4, Math.round((x1 - x0) / 0.22));
      const xs = Array.from({ length: n + 1 }, (_, i) => lerp(x0, x1, i / n));
      const under = xs.map(x => [x, h + lift(x) * 0.8, z]);
      const over = xs.map(x => [x, h + 0.24 + lift(x), z]).reverse();
      // Painted border and brick courses under the tiles.
      shape(ctx, [[x0 + 0.12, h - 0.2, z], [x1 - 0.12, h - 0.2, z], [x1 - 0.12, h, z], [x0 + 0.12, h, z]], air(c['tile-light'], z), null);
      shape(ctx, [[x0 + 0.08, h - 0.09, z], [x1 - 0.08, h - 0.09, z], [x1 - 0.06, h, z], [x0 + 0.06, h, z]], air(c['wall-low'], z), fade(air(c.ink, z), 0.6), pen(z) * 0.5);
      shape(ctx, [...under, ...over], air(c.tile, z), air(c.ink, z), pen(z) * 0.7);
      ctx.fillStyle = air(c['tile-light'], z);
      const drips = new Path2D();
      for (let x = x0 + 0.11; x < x1 - 0.05; x += 0.22) {
        const [px, py] = project(x, h + 0.05 + lift(x) * 0.8, z);
        const r = 0.075 * scaleAt(z);
        drips.moveTo(px + r, py);
        drips.arc(px, py, r, 0, TAU);
      }
      ctx.fill(drips);
      // Snow lying on the cap, thickest in the middle.
      const crest = xs.map((x, i) => [x + (i ? (i === n ? -0.05 : 0) : 0.05), h + 0.2 + lift(x) + Math.sin(i / n * Math.PI) ** 0.5 * lerp(0.2, 0.27, random()), z]);
      const foot = xs.map(x => [x, h + 0.13 + lift(x) + random() * 0.07, z]).reverse();
      shape(ctx, [...crest, ...foot], wash(ctx, z, h + 0.5, h + 0.12, air(c.snow, z), air(c['snow-shade'], z)), fade(air(c.ink, z), 0.35), pen(z) * 0.5);
    }

    // The stepped gable wall, facing the viewer.
    function gable(ctx, x0, x1, z, eave, ridge, seed, gate) {
      const random = noise(seed);
      const mid = (x0 + x1) / 2;
      const half = (x1 - x0) / 2;
      const top = ridge + 0.65;
      const low = eave + 0.55;
      const steps = [[1, low], [0.68, (low + top) / 2], [0.32, top]]; // Reach from the middle, height.
      const right = steps.flatMap(([k, h], i) => [[mid + half * k, i ? steps[i - 1][1] : GROUND, z], [mid + half * k, h, z]]);
      const left = right.map(([x, h]) => [mid * 2 - x, h, z]).reverse();
      // The wall's thickness, on the side turned to the camera.
      const way = x1 < 0 ? 1 : -1;
      steps.forEach(([k, h], i) => {
        const x = mid + way * half * k;
        const from = i ? steps[i - 1][1] : GROUND;
        shape(ctx, [[x, from, z], [x, h, z], [x, h, z + 0.4], [x, from, z + 0.4]], air(c['wall-shade'], z), fade(air(c.ink, z), 0.6), pen(z) * 0.6);
      });
      const wall = shape(ctx, [...right, ...left], wash(ctx, z, top, GROUND, air(c.wall, z), air(c.wall, z), air(c['wall-low'], z)), air(c.ink, z), pen(z) * 0.8);
      ctx.save();
      ctx.clip(wall);
      // Years of rain: washes running down from the caps, and damp rising from the ground.
      const m = scaleAt(z);
      for (let i = 0; i < 26; i++) {
        const x = lerp(x0, x1, random());
        const from = steps[Math.abs(x - mid) < half * 0.32 ? 2 : Math.abs(x - mid) < half * 0.68 ? 1 : 0][1];
        const [px, py] = project(x, from - 0.15, z);
        const [w, l] = [lerp(0.04, 0.34, random() ** 2) * m, lerp(0.5, 2.6, random() ** 1.6) * m * mirror];
        ctx.fillStyle = blend(ctx, 0, py, 0, py + l, fade(air(c.stain, z), lerp(0.1, 0.24, random())), fade(air(c.stain, z), 0));
        ctx.fillRect(px - w / 2, Math.min(py, py + l), w, Math.abs(l));
      }
      const [gx, gy] = project(x0, GROUND, z);
      ctx.fillStyle = blend(ctx, 0, gy, 0, gy - 2 * m * mirror, fade(air(c.stain, z), 0.4), fade(air(c.stain, z), 0));
      ctx.fillRect(gx, Math.min(gy, gy - 2 * m * mirror), half * 2 * m, 2 * m);
      // Plaster fallen off a corner, with the grey bricks bare.
      const [bx, bh] = [mid - half * lerp(0.5, 0.75, random()) * way, GROUND + lerp(1.2, 1.9, random())];
      const rim = Array.from({ length: 11 }, (_, i) => project(bx + Math.cos(i / 11 * TAU) * lerp(0.42, 0.7, random()), bh + Math.sin(i / 11 * TAU) * lerp(0.26, 0.46, random()), z));
      const halfway = i => [0, 1].map(d => (rim[i % 11][d] + rim[(i + 1) % 11][d]) / 2);
      const patch = new Path2D(`M${halfway(0)}${rim.map((_, i) => `Q${rim[(i + 1) % 11]} ${halfway(i + 1)}`).join('')}Z`);
      ctx.save();
      ctx.clip(fillOn(ctx, patch, air(c.stone, z), fade(air(c.ink, z), 0.4), pen(z) * 0.6));
      ctx.strokeStyle = fade(air(c['wall-low'], z), 0.8);
      ctx.lineWidth = pen(z) * 0.7;
      for (let j = -5; j < 6; j++) {
        ctx.stroke(outline([[bx - 1, bh + j * 0.11, z], [bx + 1, bh + j * 0.11, z]], true));
        for (let i = -4; i < 5; i++) ctx.stroke(outline([[bx + i * 0.26 + (j & 1) * 0.13, bh + j * 0.11, z], [bx + i * 0.26 + (j & 1) * 0.13, bh + j * 0.11 + 0.11, z]], true));
      }
      ctx.restore();
      ctx.restore();
      const f = frontFace(x0, z);
      plinth(ctx, f, half * 2, seed);
      // Small high windows with tiled hoods.
      for (const [k, h] of gate ? [[0.27, 4.95], [0.73, 4.95]] : [[0.5, 4.8], [0.24, 2.7]]) {
        const u = half * 2 * k;
        const hh = Math.min(h, eave - 0.6);
        lattice(ctx, f, u - 0.36, hh, u + 0.36, hh + 0.85, seed + k * 10);
        slope(ctx, f, u - 0.58, u + 0.58, hh + 0.98, 0.3, hh + 1.2, 0, seed + 3, 0.95);
      }
      if (gate) gateway(ctx, f, half);
      for (let i = 0; i < 3; i++) {
        const [k, h] = steps[i];
        const inner = i < 2 ? steps[i + 1][0] : 0;
        if (i === 2) cap(ctx, mid - half * k - 0.2, mid + half * k + 0.2, h, z, 0, seed + 9);
        else {
          cap(ctx, mid + half * inner, mid + half * k + 0.24, h, z, 1, seed + i);
          cap(ctx, mid - half * k - 0.24, mid - half * inner, h, z, -1, seed + i + 4);
        }
      }
    }

    /* ---------- Walls, windows, doors ---------- */

    function plinth(ctx, f, length, seed) {
      const random = noise(seed + 77);
      const z = f.z;
      shape(ctx, panel(f, 0, GROUND, length, GROUND + 0.5), air(c.stone, z), fade(air(c.ink, z), 0.6), pen(z) * 0.6);
      for (let u = 0; u < length;) {
        const next = Math.min(length, u + lerp(0.7, 1.3, random()));
        shape(ctx, panel(f, u, GROUND, next, GROUND + 0.5), fade(random() < 0.5 ? air(c['stone-deep'], z) : air(c['stone-light'], z), 0.3), fade(air(c.ink, z), 0.4), pen(z) * 0.5);
        u = next;
      }
      // Snow blown against its foot.
      const drift = [];
      for (let u = 0; u <= length + 0.01; u += length / 14) drift.push(f(u, GROUND + 0.05 + random() * 0.14, 0.05));
      shape(ctx, [...drift, f(length, GROUND, 0.1), f(0, GROUND, 0.1)], air(c.snow, z));
    }
    // Latticed window (花窗); by night there is a lamp behind the paper.
    function lattice(ctx, f, u0, h0, u1, h1, seed) {
      const z = f(u0, 0)[2];
      const random = noise(Math.round(seed));
      const [x0, y0] = project(...f(u0, h0));
      const [x1, y1] = project(...f(u1, h1));
      const glow = ctx.createRadialGradient((x0 + x1) / 2, lerp(y0, y1, 0.4), 0, (x0 + x1) / 2, lerp(y0, y1, 0.4), Math.hypot(x1 - x0, y1 - y0) * 0.65 + 0.1);
      const dim = night ? random() * 0.3 : 0;
      glow.addColorStop(0, air(mix(c['window-hot'], c.window, dim), z));
      glow.addColorStop(1, air(mix(c.window, c['wood-deep'], dim), z));
      shape(ctx, panel(f, u0 - 0.07, h0 - 0.07, u1 + 0.07, h1 + 0.07), air(c['wood-deep'], z));
      shape(ctx, panel(f, u0, h0, u1, h1), glow);
      const bars = new Path2D();
      const add = (...points) => bars.addPath(outline(points.map(([u, h]) => f(lerp(u0, u1, u), lerp(h0, h1, h))), true));
      for (const t of [0.25, 0.5, 0.75]) { // Step-in lattice: a frame in a frame, tied to the edges.
        add([t, 0], [t, t === 0.5 ? 0.3 : 1]);
        if (t === 0.5) add([t, 0.7], [t, 1]);
        add([0, t === 0.5 ? 0.5 : t * 1.1 - 0.05], [t === 0.5 ? 0.25 : 1, t === 0.5 ? 0.5 : t * 1.1 - 0.05]);
      }
      add([0.75, 0.5], [1, 0.5]);
      ctx.strokeStyle = air(c['wood-deep'], z);
      ctx.lineWidth = pen(z) * 0.9;
      ctx.stroke(bars);
    }
    // Characters as brush strokes in a 10 x 10 box.
    const GLYPHS = Object.fromEntries(Object.entries({
      春: 'M1 2H9M2 4H8M.4 5.8H9.6M5 .4C5 4 3 7.4 .4 8.8M5.6 5.8Q7.4 8 9.6 8.6M3.4 7V10M3.4 7H6.8V10M3.4 8.4H6.8M3.4 9.8H6.8',
      回: 'M1.4 1H8.6V9.6H1.4ZM3.6 3.5H6.4V7H3.6Z',
      大: 'M1 3.6H9M5 .6C5 5 3.6 8 .8 9.6M5 3.8Q6.4 8 9.4 9.6',
      地: 'M.5 3.6H3.7M2.2 1V7.4M.4 8.2L3.8 7M4.4 4.8L9 3L8.7 6.6L8 6.6M6.8 .6V7.4M5.4 2.2V8.8H9.6V7.4',
      福: 'M1.8 .5L2.5 1.5M.6 2.6H3.6L.6 6M2.2 4.4V9.8M2.9 5L3.7 5.8M4.6 1.1H9.5M5.2 2.6H8.8V4.4H5.2ZM4.8 5.6H9.2V9.6H4.8ZM7 5.6V9.6M4.8 7.6H9.2',
      满: 'M.8 .9L1.8 1.8M.3 3.8L1.4 4.6M.4 9.5L2 6.4M3 2H9.7M4.8 .7V3M7.6 .7V3M3 4.2H9.7M3.3 5.6V9.9M3.3 5.6H9.3V9.7L8.4 9.6M5.2 4.2Q5.2 7 4.1 8.5M5.2 6.8L6 8M7.4 4.2Q7.4 7 6.3 8.5M7.4 6.8L8.4 8',
      人: 'M5 .6C5 5 3.6 8 .6 9.6M4.9 4Q6.4 8 9.5 9.6',
      间: 'M1.6 .5L2.4 1.5M1.5 2.6V9.8M3.6 1.3H8.7V9.6L7.7 9.3M3.5 3.8H6.6V7.9H3.5ZM3.5 5.8H6.6',
      吉: 'M1 2.2H9M5 .4V4.4M2.4 4.4H7.6M2.6 6H7.4V9.6H2.6Z',
    }).map(([glyph, d]) => [glyph, new Path2D(d)]));
    function write(ctx, f, text, u, h, size, step, fall = 0) {
      [...text].forEach((glyph, i) => {
        const [x, y] = project(...f(u + (step ? i * step : 0), h - i * fall));
        const [x1] = project(...f(u + (step ? i * step : 0) + size, h));
        ctx.save();
        ctx.translate(x, y);
        ctx.scale((x1 - x) / 10, size * scaleAt(f(u, h)[2]) / 10 * mirror);
        ctx.strokeStyle = c.letter;
        ctx.lineWidth = 1.25;
        ctx.stroke(GLYPHS[glyph]);
        ctx.restore();
      });
    }
    const redPaper = (ctx, z, h0, h1) => wash(ctx, z, h1, h0, air(c.red, z), air(mix(c.red, c['red-deep'], 0.35), z));
    // Two door leaves between their couplets, with 福 on the diamond.
    function door(ctx, f, u, width, height, near) {
      const z = f(u, 0)[2];
      const top = GROUND + 0.12 + height;
      shape(ctx, panel(f, u - 0.1, GROUND, u + width + 0.1, top + 0.12), air(c['wood-deep'], z), air(c.ink, z), pen(z) * 0.7);
      for (const k of [0, 0.5]) {
        shape(ctx, panel(f, u + width * k + 0.02, GROUND + 0.12, u + width * (k + 0.5) - 0.02, top), wash(ctx, z, top, GROUND, air(c['wood-deep'], z), air(c.wood, z)), fade(air(c.ink, z), 0.8), pen(z) * 0.6);
        const [mu, mh, r] = [u + width * (k + 0.25), GROUND + height * 0.62, width * 0.17];
        shape(ctx, [f(mu, mh + r), f(mu + r, mh), f(mu, mh - r), f(mu - r, mh)], redPaper(ctx, z, mh - r, mh + r));
        if (near) write(ctx, f, '福', mu - r * 0.52, mh + r * 0.5, r * 1.02, 0);
        // Ring handle.
        const [rx, ry] = project(...f(u + width * (k ? 0.57 : 0.43), GROUND + height * 0.4));
        ctx.strokeStyle = air(c.gold, z);
        ctx.lineWidth = pen(z) * 0.9;
        ctx.beginPath();
        ctx.arc(rx, ry, 0.055 * scaleAt(z), 0, TAU);
        ctx.stroke();
      }
      const strip = [height * 0.88, width * 0.23];
      [[u - 0.16 - strip[1], '春回大地'], [u + width + 0.16, '福满人间']].forEach(([from, text]) => {
        const h1 = GROUND + 0.34 + strip[0];
        shape(ctx, panel(f, from, h1 - strip[0], from + strip[1], h1), redPaper(ctx, z, h1 - strip[0], h1), fade(c['red-deep'], 0.7), pen(z) * 0.5);
        const size = Math.min(strip[1] * 0.78, strip[0] / 5.2);
        write(ctx, f, text, from + (strip[1] - size) / 2, h1 - strip[0] * 0.07, size, 0, strip[0] * 0.235);
      });
      const half = width * 0.34;
      shape(ctx, panel(f, u + width / 2 - half, top + 0.2, u + width / 2 + half, top + 0.2 + strip[1]), redPaper(ctx, z, top, top + 0.5), fade(c['red-deep'], 0.7), pen(z) * 0.5);
      write(ctx, f, '大吉', u + width / 2 - strip[1] * 0.95, top + 0.2 + strip[1] * 0.86, strip[1] * 0.72, strip[1] * 1.1);
      if (night) lampOn(ctx, f, u + width / 2, GROUND + height * 0.8, 2.2, 0.3);
    }
    function lampOn(ctx, f, u, h, radius, alpha) {
      const point = f(u, h);
      const [x, y] = project(...point);
      ctx.globalCompositeOperation = 'lighter';
      halo(ctx, x, y, radius * scaleAt(point[2]), alpha);
      ctx.globalCompositeOperation = 'source-over';
    }
    // The stone gate in the nearest gable, with its own tiled hood.
    function gateway(ctx, f, half) {
      const z = f.z;
      const width = 1.5;
      const u = half - width / 2;
      const stone = air(c['stone-light'], z);
      shape(ctx, panel(f, u - 0.7, GROUND, u + width + 0.7, GROUND + 3.05), stone, air(c.ink, z), pen(z) * 0.7);
      shape(ctx, panel(f, u - 0.6, GROUND + 0.1, u + width + 0.6, GROUND + 2.95), null, fade(air(c['stone-deep'], z), 0.7), pen(z) * 0.6);
      door(ctx, f, u, width, 2.15, true);
      // Carved brackets under the hood.
      for (const k of [-0.62, width / 2 - 0.12, width + 0.38]) shape(ctx, panel(f, u + k, GROUND + 2.98, u + k + 0.24, GROUND + 3.24), air(c.stone, z), fade(air(c.ink, z), 0.7), pen(z) * 0.5);
      slope(ctx, f, u - 1.4, u + width + 1.4, GROUND + 3.24, 0.5, GROUND + 3.8, 0, 31, 0.85);
      // Two worn steps in front.
      for (const [h, out] of [[0.24, 0.5], [0.12, 0.85]]) {
        const [x] = f(u - 0.6, 0);
        block(ctx, x, x + width + 1.2, GROUND, GROUND + h, z - out, z, stone, c.snow);
      }
      for (const k of [-1.02, width + 1.18]) hang(ctx, f, u + k, GROUND + 3.2, 0.6, 0.12, true); // Clear of the couplets.
    }

    // A two-storey canal front: shop shutters and doors below, latticed windows above.
    function facade(ctx, f, length, eave, seed, doors = true) {
      const random = noise(seed + 40);
      const z = f.z;
      const mid = 3.75;
      shape(ctx, panel(f, 0, GROUND, length, eave), wash(ctx, z, eave, GROUND, air(mix(c['wall-shade'], c.ink, 0.12), z), air(c['wall-shade'], z)), air(c.ink, z), pen(z) * 0.7);
      const count = Math.max(1, Math.round(length / 2.3));
      const bay = length / count;
      const pick = Math.floor(random() * count);
      for (let i = 0; i < count; i++) {
        const u = i * bay;
        // Upper floor: a wooden bay with a pair of windows and a rail.
        shape(ctx, panel(f, u + 0.12, mid + 0.35, u + bay - 0.12, eave - 0.25), air(c.wood, z), fade(air(c.ink, z), 0.7), pen(z) * 0.6);
        for (const k of [0.09, 0.53]) lattice(ctx, f, u + bay * k + 0.06, mid + 0.95, u + bay * (k + 0.38) + 0.02, eave - 0.45, seed + i * 7 + k * 20);
        for (let k = 0; k < 6; k++) shape(ctx, panel(f, u + bay * (0.1 + k * 0.137), mid + 0.42, u + bay * (0.17 + k * 0.137), mid + 0.8), air(c['wood-deep'], z));
        if (i === pick && doors) door(ctx, f, u + bay * 0.5 - 0.5, 1, 1.95, z < 40);
        else if (random() < 0.6) {
          // Shop shutters, one or two taken out to let the lamplight through.
          const open = Math.floor(random() * 5);
          for (let k = 0; k < 6; k++) {
            const [a, b] = [u + bay * (0.07 + k * 0.145), u + bay * (0.07 + (k + 1) * 0.145)];
            const lit = k === open || k === open + 1;
            shape(ctx, panel(f, a, GROUND + 0.35, b, 3.05), lit ? wash(ctx, z, 3, 1.4, air(c['window-hot'], z), air(c.window, z)) : air(mix(c.wood, c['wood-deep'], random() * 0.6), z), air(c['wood-deep'], z), pen(z) * 0.8);
          }
          if (night) lampOn(ctx, f, u + bay * (0.2 + open * 0.145), 2, 1.8, 0.28);
        } else lattice(ctx, f, u + bay * 0.24, 1.9, u + bay * 0.76, 2.95, seed + i * 3);
      }
      plinth(ctx, f, length, seed);
      for (let i = 0; i <= count; i++) shape(ctx, panel(f, clamp(i * bay - 0.08, 0, length - 0.16), GROUND + 0.4, clamp(i * bay + 0.08, 0.16, length), eave), air(c['wood-deep'], z));
      slope(ctx, f, 0, length, mid - 0.45, 0.95, mid + 0.25, 0, seed + 5, 0.85);
      // The deep shade under the eaves.
      shape(ctx, panel(f, 0, eave - 0.45, length, eave), fade(air(c.ink, z), 0.4));
    }

    // House with its ridge running away from us: gable in front, canal front on the side.
    function house(ctx, { x0, x1, z, long, eave, seed, gate, smoke, hidden }) {
      const half = (x1 - x0) / 2;
      const ridge = eave + half * 0.62;
      const way = x1 < 0 ? 1 : x0 > 0 ? -1 : 0; // The side turned to the camera, if any.
      gable(ctx, x0, x1, z + long, eave, ridge, seed + 100);
      if (way) {
        const f = sideFace(way > 0 ? x1 : x0, z, way);
        facade(ctx, f, long, eave, seed);
        slope(ctx, f, 0.2, long, eave - 0.34, 0.6, ridge, -half, seed + 21, 0.85);
        if (smoke) {
          const [cx, cz, top] = [f(0, 0, -1.7)[0], z + long * 0.62, ridge + 0.45];
          // Its foot follows the pitch of the roof.
          const pitch = x => lerp(eave - 0.34, ridge, (0.6 + Math.abs(f(0, 0)[0] - x)) / (0.6 + half)) - 0.12;
          const [a, b] = [cx - 0.24, cx + 0.24];
          const line = fade(air(c.ink, cz), 0.6);
          shape(ctx, [[b, pitch(b), cz], [b, top, cz], [b, top, cz + 0.36], [b, pitch(b), cz + 0.36]], air(c['wall-shade'], cz), line, pen(cz) * 0.6);
          shape(ctx, [[a, pitch(a), cz], [b, pitch(b), cz], [b, top, cz], [a, top, cz]], wash(ctx, cz, top, eave, air(c.wall, cz), air(c['wall-low'], cz)), line, pen(cz) * 0.7);
          shape(ctx, [[a, pitch(a) - 0.02, cz], [a, pitch(a) + 0.12, cz], [cx, pitch(cx) + 0.09, cz], [b, pitch(b) + 0.1, cz], [b, pitch(b) - 0.04, cz]], air(c.snow, cz));
          cap(ctx, cx - 0.36, cx + 0.36, top, cz, 0, seed + 2);
          if (mirror > 0) chimney = project(cx, top + 0.45, cz);
        }
      }
      gable(ctx, x0, x1, z, eave, ridge, seed, gate);
      if (way && !hidden) {
        // Lanterns under the canal-side eave.
        const f = sideFace(way > 0 ? x1 : x0, z, way);
        for (let u = 1; u < long; u += 2.3) hang(ctx, f, u, 3.3, 0.5, 0.85, z < 40);
      }
    }
    // House facing us across the water: roof slope in front, stepped walls at both ends.
    function row(ctx, { x0, x1, z, eave, seed, doors }) {
      const f = frontFace(x0, z);
      const long = x1 - x0;
      const ridge = eave + 2;
      facade(ctx, f, long, eave, seed, doors);
      slope(ctx, f, 0, long, eave - 0.3, 0.6, ridge, -3.4, seed + 1, 0.85);
      for (const x of [x0, x1]) {
        // Each end wall steps up toward the ridge as it runs back.
        for (const [back, h] of [[3.2, ridge + 0.7], [1.5, eave + 1.5], [-0.4, eave + 0.5]]) {
          const foot = back > 0 ? eave - 0.4 + (back + 0.6) * 0.575 : GROUND; // It rises out of the roof.
          shape(ctx, [[x - 0.2, foot, z + back], [x + 0.2, foot, z + back], [x + 0.2, h, z + back], [x - 0.2, h, z + back]], wash(ctx, z, h, GROUND, air(c.wall, z), air(c['wall-low'], z)), air(c.ink, z), pen(z) * 0.7);
          cap(ctx, x - 0.42, x + 0.42, h, z + back, 0, seed + back * 10);
        }
      }
      for (let u = 1.2; u < long - 0.6; u += 2.4) hang(ctx, f, u, 3.3, 0.5, 0.8, true);
    }

    /* ---------- Lanterns ---------- */

    // Hung `out` metres before a face. The upright ones are kept to be moved each frame.
    function hang(ctx, f, u, h, size, out, moving) {
      const point = f(u, h, out);
      const [x, y] = project(...point);
      const lamp = { x, y, size: size * scaleAt(point[2]), phase: u * 2.1 + point[2], dim: clamp((point[2] - 22) / 80, 0, 0.8) };
      if (mirror > 0 && moving) lanterns.push(lamp);
      else drawLantern(ctx, lamp, 0, 1);
      if (!night || !moving) return;
      // By night each lamp warms the wall and snow around it, and trails a long glow in the water.
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(x, y + lamp.size * mirror);
      if (mirror < 0) ctx.scale(0.55, 1.7);
      halo(ctx, 0, 0, lamp.size * 4.2, mirror < 0 ? 0.34 : 0.3);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }
    // Sprite: 100 wide, with the hook at (50, 6) and the silk body about 72 wide.
    function paintLantern(ctx) {
      ctx.strokeStyle = c['wood-deep'];
      ctx.lineWidth = 2;
      trace(ctx, [[50, 0], [50, 16]]);
      const silk = ctx.createRadialGradient(42, 44, 3, 50, 50, 44);
      [c['red-light'], c.red, c['red-deep']].forEach((color, i) => silk.addColorStop([0, 0.5, 1][i], color));
      const body = fillOn(ctx, 'M36 20C16 24 12 40 12 50C12 60 16 76 36 80H64C84 76 88 60 88 50C88 40 84 24 64 20Z', silk, c['red-deep'], 1.6);
      ctx.save();
      ctx.clip(body);
      for (const k of [0.24, 0.55, 0.84]) for (const way of [-1, 1]) fillOn(ctx, `M50 20C${50 + way * k * 44} 26 ${50 + way * k * 44} 74 50 80`, null, fade(c['red-deep'], 0.55), 1.5);
      fillOn(ctx, 'M50 20V80', null, fade(c['red-deep'], 0.4), 1.4);
      ctx.restore();
      for (const y of [15, 78]) fillOn(ctx, `M35 ${y}H65V${y + 7}H35Z`, blend(ctx, 35, 0, 65, 0, c['red-deep'], c.gold, c.gold, c['red-deep']), fade(c.ink, 0.5), 1);
      ctx.strokeStyle = c.red;
      ctx.lineWidth = 1.8;
      for (let i = -3; i <= 3; i++) trace(ctx, [[50 + i * 2, 86], [50 + i * 2.7, 118 - Math.abs(i) * 1.5]]);
      fillOn(ctx, 'M44 84H56V90H44Z', c.gold);
      // Fresh snow on its crown.
      if (!night) fillOn(ctx, 'M33 21C34 12 44 11 50 11C57 11 66 12 67 21C62 17 57 21 50 18C43 21 38 17 33 21Z', c.snow, fade(c['snow-shade'], 0.9), 1);
    }
    function drawLantern(ctx, lamp, swing, lit) {
      const k = lamp.size / 76;
      ctx.save();
      ctx.translate(lamp.x, lamp.y);
      ctx.rotate(swing);
      ctx.scale(k, k * mirror);
      if (night) {
        ctx.globalAlpha = lit * (1 - lamp.dim * 0.5);
        ctx.drawImage(layers.glow.canvas, -110, -60, 220, 220);
      }
      ctx.globalAlpha = 1 - lamp.dim * 0.6;
      ctx.drawImage(layers.lantern.canvas, -50, -6, 100, 124);
      ctx.restore();
    }

    /* ---------- Stone: quays, steps, the bridge ---------- */

    // Courses of worn blocks along a face, each with its own tone.
    function masonry(ctx, f, u0, u1, h0, h1, course, seed) {
      const random = noise(seed);
      const z = f(u0, 0)[2];
      for (let h = h0, j = 0; h < h1 - 0.01; h += course, j++) {
        for (let u = u0 - (j & 1) * 0.5; u < u1;) {
          const next = u + course * lerp(1.7, 3.1, random());
          const tone = random();
          const fill = tone < 0.4 ? air(c['stone-light'], z) : air(c['stone-deep'], z);
          shape(ctx, panel(f, Math.max(u, u0), h, Math.min(next, u1), Math.min(h + course, h1)), fade(fill, tone < 0.4 ? tone : (tone - 0.4) * 0.6), fade(air(c.ink, z), 0.42), pen(z) * 0.55);
          u = next;
        }
      }
    }
    // Quay wall with a soft lip of snow and a dark tide line.
    function quayWall(ctx, f, u0, u1, seed) {
      const random = noise(seed);
      const z = f(u0, 0)[2];
      shape(ctx, panel(f, u0, 0, u1, GROUND), wash(ctx, z, GROUND, 0, air(c.stone, z), air(c['stone-deep'], z)));
      masonry(ctx, f, u0, u1, 0, GROUND, 0.3, seed);
      shape(ctx, panel(f, u0, 0, u1, 0.17), fade(air(c.ink, z), 0.4));
      const edge = [];
      let drop = 0.12;
      for (let u = u0; u < u1; u += 0.28) {
        drop = clamp(drop + (random() - 0.5) * 0.12, 0.05, 0.26);
        edge.push(f(u, GROUND - drop, 0.05));
      }
      shape(ctx, [f(u0, GROUND + 0.09), ...edge, f(u1, GROUND - 0.1, 0.05), f(u1, GROUND + 0.09)], wash(ctx, z, GROUND + 0.05, GROUND - 0.22, air(c.snow, z), air(c['snow-shade'], z)), fade(air(c.ink, z), 0.3), pen(z) * 0.5);
    }

    function paintBridge(ctx) {
      const { x, z, r, crown, half, deep } = BRIDGE;
      const line = air(c.ink, z);
      const arc = (radius, depth, from = 0, to = Math.PI, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
        const a = lerp(from, to, i / n);
        return [x + Math.cos(a) * radius, Math.sin(a) * radius, z + depth];
      });
      // Underside of the vault: between the near arch and the smaller far one.
      ctx.fillStyle = blend(ctx, project(x - r, 0, z)[0], 0, project(x + r, 0, z)[0], 0, air(c['stone-deep'], z), mix(air(c['stone-deep'], z), c.ink, 0.45));
      ctx.fill(outline([...arc(r, 0), ...arc(r, deep).reverse()]));
      ctx.strokeStyle = fade(line, 0.35);
      ctx.lineWidth = pen(z) * 0.6;
      for (const k of [0.25, 0.5, 0.75]) ctx.stroke(outline(arc(r, deep * k), true));

      // The deck climbs in steps to a level crown.
      const flat = 1.3;
      const stairs = 13;
      const rise = (crown - GROUND) / stairs;
      const run = (half - flat) / stairs;
      const deck = [];
      for (let i = 0; i < stairs; i++) deck.push([x - half + i * run, GROUND + (i + 1) * rise, z], [x - half + (i + 1) * run, GROUND + (i + 1) * rise, z]);
      const climb = u => { // Smooth height of the deck, u metres from the middle.
        const t = clamp((half - Math.abs(u)) / (half - flat));
        return lerp(GROUND, crown, t);
      };
      const profile = [...deck, ...deck.map(([px, h]) => [x * 2 - px, h, z]).reverse()];
      const body = new Path2D();
      body.addPath(outline([[x - half, 0, z], ...profile, [x + half, 0, z]]));
      body.addPath(outline(arc(r, 0)));
      paintWalkers(ctx, x - 1.75, climb(1.75), z + 1.4); // Before the wall, which hides their feet.
      ctx.fillStyle = wash(ctx, z, crown, 0, air(c['stone-light'], z), air(c.stone, z), air(c['stone-deep'], z));
      ctx.fill(body, 'evenodd');
      ctx.save();
      ctx.clip(body, 'evenodd');
      masonry(ctx, frontFace(x - half, z), 0, half * 2, 0, crown + 0.2, 0.42, 61);
      // Damp stains under the deck and vines in the joints.
      const random = noise(8);
      for (let i = 0; i < 22; i++) {
        const u = lerp(-half * 0.8, half * 0.8, random());
        const [px, py] = project(x + u, climb(u) - 0.1, z);
        const l = lerp(0.5, 1.8, random()) * scaleAt(z) * mirror;
        ctx.fillStyle = blend(ctx, 0, py, 0, py + l, fade(air(c.stain, z), 0.4), fade(air(c.stain, z), 0));
        ctx.fillRect(px, Math.min(py, py + l), lerp(1, 7, random()) * s, Math.abs(l));
      }
      ctx.restore();
      // Voussoirs, with a proud keystone.
      const stones = 17;
      for (let i = 0; i < stones; i++) {
        const [a, b] = [i / stones * Math.PI, (i + 1) / stones * Math.PI];
        shape(ctx, [...arc(r, 0, a, b, 4), ...arc(r + 0.46, 0, a, b, 4).reverse()], air(mix(c['stone-light'], c.stone, random() * 0.8), z), line, pen(z) * 0.6);
      }
      ctx.lineWidth = pen(z);
      ctx.strokeStyle = line;
      ctx.stroke(outline(arc(r, 0), true));
      shape(ctx, [[x - 0.3, r - 0.04, z], [x + 0.3, r - 0.04, z], [x + 0.36, r + 0.56, z], [x - 0.36, r + 0.56, z]], air(c['stone-light'], z), line, pen(z) * 0.8);
      ctx.stroke(outline([[x - half, GROUND, z], ...profile], true));

      // Parapet: panels between posts, following the climb, all under snow.
      const post = 1.36;
      const posts = Array.from({ length: 15 }, (_, i) => (i - 7) * post);
      posts.slice(1).forEach((b, i) => {
        const a = posts[i];
        const [ha, hb] = [climb(a), climb(b)];
        const rail = (lo, hi) => [[x + a, ha + lo, z], [x + b, hb + lo, z], [x + b, hb + hi, z], [x + a, ha + hi, z]];
        shape(ctx, rail(0.02, 0.62), air(mix(c['stone-light'], c.stone, 0.3), z), line, pen(z) * 0.7);
        const inset = (ha + hb) / 2;
        const [u0, u1] = [a + post * 0.2, b - post * 0.2];
        const tilt = (hb - ha) / post;
        shape(ctx, [[u0, 0.16], [u1, 0.16], [u1, 0.46], [u0, 0.46]].map(([u, h]) => [x + u, inset + (u - (a + b) / 2) * tilt + h, z]), fade(air(c['stone-deep'], z), 0.35), fade(line, 0.5), pen(z) * 0.5);
        shape(ctx, rail(0.6, 0.76), air(c.snow, z), fade(line, 0.4), pen(z) * 0.5);
      });
      for (const u of posts) {
        const h = climb(u);
        shape(ctx, panel(frontFace(x + u - 0.12, z), 0, h - 0.05, 0.24, h + 0.86), wash(ctx, z, h + 0.9, h, air(c['stone-light'], z), air(c.stone, z)), line, pen(z) * 0.7);
        const [px, py] = project(x + u, h + 0.92, z);
        const m = scaleAt(z) * mirror;
        fillOn(ctx, `M${px - 0.17 * m} ${py + 0.08 * m}Q${px - 0.17 * m} ${py - 0.17 * m} ${px} ${py - 0.18 * m}Q${px + 0.17 * m} ${py - 0.17 * m} ${px + 0.17 * m} ${py + 0.08 * m}Z`, air(c.snow, z), fade(line, 0.45), pen(z) * 0.5);
      }
      for (const u of [-3 * post, 3 * post]) {
        // Lamp brackets on two of the posts.
        const h = climb(u);
        const f = frontFace(x + u, z);
        shape(ctx, panel(f, -0.05, h + 0.8, 0.05, h + 2.2), air(c['wood-deep'], z), line, pen(z) * 0.4);
        const out = Math.sign(u) * 0.5;
        shape(ctx, [f(0, h + 2.18), f(out, h + 2.26), f(out, h + 2.18), f(0, h + 2.08)], air(c['wood-deep'], z));
        hang(ctx, f, out * 0.9, h + 2.2, 0.56, 0, true);
      }
    }
    // Two people crossing under an oil-paper umbrella, home for New Year's Eve dinner.
    function paintWalkers(ctx, x, h, z) {
      const [px, py] = project(x, h, z);
      const k = scaleAt(z) / 50; // Drawn at 50 units a metre.
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(k, k * mirror);
      const ink = fade(c.ink, 0.8);
      fillOn(ctx, 'M-11 0C-13 -26 -12 -48 -7 -62L7 -62C12 -46 13 -24 12 0Z', blend(ctx, -12, 0, 12, 0, c.cloth, mix(c.cloth, c.ink, 0.4)), ink, 1.4);
      fillOn(ctx, 'M-8 -62C-3 -57 4 -57 8 -62L7 -54C2 -51 -4 -51 -8 -54Z', c.red);
      fillOn(ctx, 'M-6 -70A6.4 6.8 0 1 1 6.6 -70A6.4 6.8 0 1 1 -6 -70Z', mix('#e8c4a4', c['wall-shade'], night ? 0.55 : 0.1), ink, 1);
      fillOn(ctx, 'M-7 -71C-8 -80 7 -82 8 -71C4 -76 -2 -75 -7 -71Z', c.ink);
      // A child in red, holding a hand.
      fillOn(ctx, 'M-32 0C-34 -16 -31 -30 -27 -36H-19C-15 -28 -14 -14 -15 0Z', c.red, ink, 1.2);
      fillOn(ctx, 'M-29 -41A5.8 6 0 1 1 -17.4 -41A5.8 6 0 1 1 -29 -41Z', mix('#e8c4a4', c['wall-shade'], night ? 0.55 : 0.1), ink, 1);
      fillOn(ctx, 'M-30 -42C-30 -51 -16 -51 -16 -42C-20 -45 -26 -45 -30 -42Z', c['red-deep']);
      trace(ctx, [[-16, -26], [-9, -34]]);
      ctx.strokeStyle = c['wood-deep'];
      ctx.lineWidth = 1.8;
      trace(ctx, [[9, -40], [2, -108]]);
      const dome = fillOn(ctx, 'M-42 -80C-32 -100 -14 -108 1 -110C18 -110 36 -102 46 -84C39 -88 34 -87 29 -83C22 -88 13 -87 8 -82C0 -87 -8 -86 -13 -81C-20 -86 -28 -85 -32 -80C-36 -82 -39 -82 -42 -80Z', blend(ctx, -40, -104, 40, -80, mix(c.gold, c.straw, 0.4), mix(c.straw, c['wood-deep'], 0.35)), ink, 1.2);
      ctx.save();
      ctx.clip(dome);
      for (const u of [-32, -13, 8, 29]) fillOn(ctx, `M2 -110Q${u * 0.8} -100 ${u} -80`, null, fade(c['wood-deep'], 0.6), 1.1);
      fillOn(ctx, 'M-44 -92C-28 -106 -10 -100 4 -103C20 -103 34 -100 50 -90L46 -120H-44Z', fade(c.snow, 0.92));
      ctx.restore();
      ctx.restore();
    }

    // Snowy winter willow by the bridge head.
    function paintWillow(ctx, x, z, height) {
      const [px, py] = project(x, GROUND, z);
      const m = scaleAt(z);
      const random = noise(23);
      const u = v => v * m;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(1, mirror);
      const bark = air(mix(c.bark, c.stone, 0.25), z);
      const limbs = [
        [[[0, 0.1], [0.12, -height * 0.25], [-0.15, -height * 0.5], [0.1, -height * 0.72]], [0.62, 0.42, 0.36, 0.26]],
        [[[-0.12, -height * 0.5], [-0.9, -height * 0.7], [-1.7, -height * 0.84], [-2.5, -height * 0.84]], [0.26, 0.18, 0.12, 0.05]],
        [[[0.1, -height * 0.7], [0.8, -height * 0.86], [1.7, -height * 0.95], [2.5, -height * 0.9]], [0.24, 0.17, 0.11, 0.04]],
        [[[0.1, -height * 0.7], [-0.2, -height * 0.88], [-0.7, -height]], [0.2, 0.13, 0.05]],
        [[[0.04, -height * 0.62], [0.7, -height * 0.7], [1.3, -height * 0.7]], [0.14, 0.1, 0.04]],
      ];
      const strands = new Path2D();
      const snow = new Path2D();
      for (const [points, widths] of limbs) {
        const line = smooth(points.map(p => p.map(u)), widths.map(u));
        fillOn(ctx, ribbon(line), bark, fade(air(c.ink, z), 0.6), pen(z) * 0.5);
        line.forEach(([a, b, r], i) => (i ? snow.lineTo(a, b - r * 0.8) : snow.moveTo(a, b - r * 0.8)));
        if (points[0][1] > -1) continue;
        for (let i = 4; i < line.length; i++) {
          const [a, b] = line[i];
          for (let n = 0; n < 2; n++) {
            const l = u(lerp(1.2, 3.6, random()));
            const drift = u(lerp(-0.2, 0.5, random()));
            strands.moveTo(a, b);
            strands.bezierCurveTo(a + drift, b - l * 0.08, a + drift * 1.4, b + l * 0.4, a + drift * 1.1, b + l);
          }
        }
      }
      fillOn(ctx, strands, null, fade(air(mix(c.bark, c.gold, night ? 0.05 : 0.18), z), 0.6), pen(z) * 0.65);
      fillOn(ctx, snow, null, air(c.snow, z), u(0.09));
      ctx.restore();
    }

    /* ---------- The town ---------- */

    function paintTown(ctx) {
      const homes = bank - 1.7; // The street between the houses and the water.
      const back = BRIDGE.z + 0.8;
      const left = -(vx / s) / 24 - 2;               // X at the left edge, at the bridge's depth.
      const right = ((W - vx) / s) / 24 + 2;

      // Beyond the bridge: both sides of the canal, paling into the mist.
      const canal = [BRIDGE.x - 5.2, BRIDGE.x + 5.6];
      for (const [z, eave, seed] of [[92, 5.4, 5], [72, 6.2, 8], [55, 5.2, 11], [42, 5.8, 14]]) {
        house(ctx, { x0: canal[0] - 8.6, x1: canal[0] - 1.8, z, long: 9, eave, seed });
        house(ctx, { x0: canal[1] + 1.4, x1: canal[1] + 8.4, z: z + 3, long: 9, eave: eave + 0.6, seed: seed + 1 });
        if (z > 60) continue;
        house(ctx, { x0: canal[1] + 11, x1: canal[1] + 18, z: z - 1, long: 8, eave: eave - 0.4, seed: seed + 2 });
      }
      for (const [x, way] of [[canal[0], 1], [canal[1], -1]]) {
        quayWall(ctx, sideFace(x, 36, way), 0, 80, 91);
      }

      // The far bank, left of the bridge.
      const start = Math.max(left - 8, homes - 4);
      const stop = BRIDGE.x - 9.4;
      for (let x = stop, i = 0; x > start; i++) {
        const long = [6.4, 5.2, 7.2][i % 3];
        row(ctx, { x0: x - long, x1: x, z: back + 2.4, eave: [5.6, 6.3, 5.2][i % 3], seed: 130 + i * 9, doors: i % 2 === 1 });
        x -= long + 0.4;
      }
      for (let x = BRIDGE.x + 10.8, i = 0; x < right; i++, x += 6.8) row(ctx, { x0: x, x1: x + 6.4, z: back + 2.6, eave: [5.4, 6.1][i % 2], seed: 170 + i * 7 });
      paintWillow(ctx, BRIDGE.x - 7.2, back + 1, 8.6);
      const ends = [[start, BRIDGE.x - 6], [BRIDGE.x + 6, Math.max(right, BRIDGE.x + 12)]];
      for (const [a, b] of ends) {
        if (mirror > 0) shape(ctx, [[a, GROUND, back], [b, GROUND, back], [b, GROUND, back + 2.4], [a, GROUND, back + 2.4]], wash(ctx, back, GROUND + 0.1, GROUND, air(c['snow-shade'], back), air(c.snow, back)));
        quayWall(ctx, frontFace(a, back), 0, b - a, 44);
      }
      paintBridge(ctx);

      // The left bank, far to near.
      const x1 = homes;
      house(ctx, { x0: x1 - 7.4, x1: x1 + 0.3, z: 27.6, long: 4.6, eave: 6.7, seed: 210 });
      const reach = -(vx / s) / 38 - 1;
      // Neighbours further left, outermost first: each gable hides the side of the next.
      for (let i = Math.min(8, Math.ceil((x1 - 7.9 - reach) / 7.8)) - 1; i >= 0; i--) {
        const x = x1 - 7.9 - i * 7.8;
        house(ctx, { x0: x - 6.8, x1: x, z: 21.5 - (i & 1) * 0.8, long: 6, eave: [6.4, 5.4][i & 1], seed: 230 + i * 10, hidden: true });
      }
      house(ctx, { x0: x1 - 7, x1, z: 20, long: 7.2, eave: 5.6, seed: 220, gate: true, smoke: true });
      paintStreet(ctx, bank, homes);
    }

    // The near street, its quay wall, the landing steps and what stands on it.
    function paintStreet(ctx, edge, homes) {
      const near = 9.4;
      if (mirror > 0) {
        const inland = edge - 40;
        shape(ctx, [[edge, GROUND, near], [edge, GROUND, 32.5], [homes, GROUND, 32.5], [homes, GROUND, 20], [inland, GROUND, 20], [inland, GROUND, near]],
          blend(ctx, 0, project(0, GROUND, 24)[1], 0, project(0, GROUND, 12)[1], c['snow-shade'], c.snow, mix(c.snow, c['snow-shade'], 0.35)));
        // Swept drifts, footprints from the gate to the steps, and scraps of firecracker paper.
        const random = noise(71);
        ctx.fillStyle = fade(c['snow-shade'], 0.7);
        for (let i = 0; i < 26; i++) {
          const [x, y] = project(edge - 0.8 - random() * 9, GROUND, lerp(12, 19.4, random()));
          ctx.beginPath();
          ctx.ellipse(x, y, lerp(10, 44, random()) * s, lerp(0.7, 2, random()) * s, 0, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = fade(mix(c['snow-shade'], c.stain, 0.5), 0.75);
        for (let i = 0; i < 17; i++) {
          const t = i / 16;
          const [x, y] = project(lerp(homes - 3.5, edge - 0.5, t ** 0.8) + (i & 1) * 0.16, GROUND, lerp(18.8, 16.2, Math.sin(t * 1.5)) + (i & 1) * 0.22);
          ctx.beginPath();
          ctx.ellipse(x, y, 3.8 * s, 1.35 * s, -0.12, 0, TAU);
          ctx.fill();
        }
        for (let i = 0; i < 90; i++) {
          const a = random() * TAU;
          const d = random() ** 0.7;
          const [x, y] = project(homes - 3.4 + Math.cos(a) * d * 3, GROUND, 17.6 + Math.sin(a) * d * 1.5);
          ctx.fillStyle = random() < 0.7 ? c.red : c['red-light'];
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(random() * 3);
          ctx.fillRect(-1.6 * s, -0.6 * s, lerp(1.4, 3.6, random()) * s, 1.2 * s);
          ctx.restore();
        }
      }
      const wall = sideFace(edge, near, 1);
      quayWall(ctx, wall, 0, 32.5 - near, 52);
      // Landing steps (河埠) going down along the wall, far to near.
      const [top, tread] = [19.8, 0.42];
      block(ctx, edge, edge + 1.5, -0.1, GROUND - 0.02, top, top + 1.2, c.stone, c.snow);
      for (let i = 0; i < 6; i++) {
        const h = GROUND - 0.02 - i * 0.16;
        block(ctx, edge, edge + 1.5, -0.1, h, top - (i + 1) * tread, top - i * tread, c.stone, mix(c.snow, c['snow-shade'], i * 0.1));
      }
      // Mooring posts with rope, and a water jar by the gate.
      for (const z of [22.6, 14.6]) post(ctx, edge - 0.4, z);
      jar(ctx, homes - 7.6, 19.2, 1);
      bamboo(ctx, homes - 0.86, 19.6);
      jar(ctx, homes - 0.42, 19.2, 0.62);
    }
    function post(ctx, x, z) {
      block(ctx, x - 0.13, x + 0.13, GROUND, GROUND + 0.75, z, z + 0.26, c['stone-light'], c.snow);
      const [px, py] = project(x, GROUND + 0.42, z);
      const m = scaleAt(z);
      for (const k of [-0.06, 0, 0.06]) fillOn(ctx, `M${px - 0.15 * m} ${py + k * m}Q${px} ${py + (k + 0.06 * mirror) * m} ${px + 0.15 * m} ${py + k * m}`, null, c.straw, 0.05 * m);
      const [tx, ty] = project(x, GROUND + 0.75, z);
      fillOn(ctx, `M${tx - 0.17 * m} ${ty}Q${tx - 0.14 * m} ${ty - 0.2 * m * mirror} ${tx} ${ty - 0.2 * m * mirror}Q${tx + 0.2 * m} ${ty - 0.18 * m * mirror} ${tx + 0.18 * m} ${ty}Z`, c.snow, fade(c.ink, 0.4), 0.7);
    }
    function jar(ctx, x, z, size) {
      const [px, py] = project(x, GROUND, z);
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(scaleAt(z) * size / 60, scaleAt(z) * size / 60 * mirror);
      const clay = mix(c['wood-deep'], c.wood, 0.35);
      fillOn(ctx, 'M-18 0C-34 -14 -36 -36 -25 -47H25C36 -36 34 -14 18 0Z', blend(ctx, -34, 0, 34, 0, mix(clay, c['wall-low'], 0.4), clay, mix(clay, c.ink, 0.5)), c.ink, 1.4);
      fillOn(ctx, 'M-31 -30Q0 -22 31 -30M-32 -24Q0 -16 32 -24', null, fade(c.ink, 0.4), 1.2);
      fillOn(ctx, 'M-28 -47C-30 -58 -12 -61 2 -60C18 -60 31 -57 28 -46C20 -41 10 -46 0 -43C-10 -40 -20 -44 -28 -47Z', blend(ctx, 0, -60, 0, -42, c.snow, c['snow-shade']), fade(c.ink, 0.4), 1);
      ctx.restore();
    }

    // Bamboo bowed with snow against the white wall.
    function bamboo(ctx, x, z) {
      const random = noise(37);
      const [px, py] = project(x, GROUND, z);
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(scaleAt(z) / 38, scaleAt(z) / 38 * mirror);
      const leaf = mix(c.bamboo, c.ink, 0.15);
      for (const [from, height, lean] of [[-7, 74, -5], [-3, 118, 3], [1, 98, 12], [5, 134, 17], [9, 78, 21]]) {
        const at = t => [from + lean * t ** 2.2, -height * (t - 0.06 * t ** 4)];
        ctx.strokeStyle = blend(ctx, 0, 0, 0, -height, mix(c.bamboo, c.ink, 0.3), c.bamboo);
        ctx.lineWidth = 2.6;
        trace(ctx, Array.from({ length: 13 }, (_, i) => at(i / 12)));
        ctx.strokeStyle = c['snow-shade'];
        ctx.lineWidth = 0.8;
        for (let t = 0.12; t < 0.95; t += 0.13) {
          const [a, b] = at(t);
          trace(ctx, [[a - 1.6, b], [a + 1.6, b]]);
        }
        for (let t = 0.4; t <= 1; t += 0.1) {
          const [a, b] = at(t);
          for (let i = 0; i < 4; i++) {
            const turn = lerp(0.25, Math.PI - 0.25, random());
            const l = lerp(9, 18, random());
            ctx.save();
            ctx.translate(a + (random() - 0.5) * 12, b + (random() - 0.5) * 6);
            ctx.rotate(turn);
            fillOn(ctx, `M0 0Q${l * 0.4} -2.6 ${l} 0Q${l * 0.4} 1.7 0 0Z`, random() < 0.3 ? mix(leaf, c['tile-light'], 0.4) : leaf);
            ctx.restore();
          }
          if (random() < 0.62) fillOn(ctx, `M${a - 8} ${b + 1}Q${a - 5} ${b - 5} ${a} ${b - 4.6}Q${a + 7} ${b - 5} ${a + 9} ${b + 2}Q${a + 3} ${b - 0.6} ${a - 8} ${b + 1}Z`, c.snow, fade(c['snow-shade'], 0.8), 0.6);
        }
      }
      ctx.restore();
    }

    /* ---------- Sky, hills, water ---------- */

    function paintSky(ctx) {
      ctx.fillStyle = blend(ctx, 0, 0, 0, horizon, c['sky-top'], c['sky-mid'], c['sky-low']);
      ctx.fillRect(0, 0, W, H);
      const [sx, sy] = [W * 0.2, H * 0.24];
      const random = noise(17);
      if (night) {
        ctx.fillStyle = c.snow;
        for (let i = 0; i < W * H / 8000; i++) {
          ctx.globalAlpha = lerp(0.2, 0.8, random());
          ctx.beginPath();
          ctx.arc(random() * W, random() ** 1.4 * horizon * 0.75, lerp(0.35, 1.1, random() ** 2), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else {
        // A pale sun behind high mist lights the whole morning.
        halo(ctx, sx, sy, 420 * Math.max(s, 0.5), 0.75, '255 250 240');
        ctx.fillStyle = blend(ctx, 0, sy - 34 * s, 0, sy + 34 * s, c.sun, fade(c.sun, 0.25));
        ctx.beginPath();
        ctx.arc(sx, sy, 34 * s, 0, TAU);
        ctx.fill();
      }
      // Ranges in wash: dark at the crest, dissolving into mist at the foot.
      const span = Math.max(W / 1440, s);
      const range = (color, height, seed, base, trees) => {
        const crest = x => {
          const u = x / span / 1440;
          const wave = 0.5 + 0.24 * Math.sin(u * 7.3 + seed) + 0.15 * Math.sin(u * 15.7 + seed * 2.1) + 0.05 * Math.sin(u * 39 + seed * 3.7) + 0.02 * Math.sin(u * 91 + seed);
          return base - height * s * Math.max(0.05, wave) * lerp(0.55, 1, Math.abs(x / W - 0.5) * 2);
        };
        const line = [];
        for (let x = -4; x <= W + 6; x += 6) line.push([x, crest(x)]);
        const path = new Path2D(`M${line.join('L')}V${base + 40 * s}H-4Z`);
        const top = base - height * s * 0.95;
        fillOn(ctx, path, blend(ctx, 0, top, 0, base + 10 * s, color, fade(color, 0.72), fade(color, 0)));
        ctx.save();
        ctx.clip(path);
        // Dry-brush folds (皴) run down from the crest, darker on the side away from the light.
        for (let i = 0; i < W / span / 3; i++) {
          const x = random() * W;
          const steep = clamp((crest(x + 16) - crest(x - 16)) / (32 * s), -1.2, 1.2);
          const y = crest(x) + random() ** 1.5 * 70 * s;
          const l = lerp(8, 34, random()) * s;
          ctx.strokeStyle = steep < 0 ? fade(c.snow, night ? 0.04 : 0.17) : fade(c.ink, night ? 0.12 : 0.05);
          ctx.lineWidth = lerp(0.8, 5, random() ** 2) * s;
          ctx.beginPath();
          ctx.moveTo(x, y + 2);
          ctx.quadraticCurveTo(x + steep * l * 0.4 + (random() - 0.5) * 8 * s, y + l * 0.45, x + steep * l * 1.1 + (random() - 0.5) * 10 * s, y + l);
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = fade(c.snow, night ? 0.16 : 0.55);
        ctx.lineWidth = 0.9 * s;
        trace(ctx, line);
        if (!trees) return;
        ctx.strokeStyle = fade(mix(color, c.ink, 0.35), 0.6);
        ctx.lineWidth = 1.1 * s;
        ctx.beginPath();
        for (let i = 0; i < W / span / 3.4; i++) {
          const x = (0.5 + 0.5 * Math.sin(i * 2.4 + Math.sin(i * 0.31) * 3)) * W;
          const l = lerp(3, 9, random()) * s;
          ctx.moveTo(x, crest(x) + 1);
          ctx.lineTo(x + 0.4, crest(x) - l);
        }
        ctx.stroke();
      };
      range(c['hill-1'], 380, 1.1, horizon - 40 * s);
      range(c['hill-2'], 270, 3.9, horizon - 20 * s);
      range(c['hill-3'], 160, 5.6, horizon + 6 * s, true);
      ctx.fillStyle = blend(ctx, 0, horizon - 120 * s, 0, horizon, fade(c.mist, 0), fade(c.mist, 0.85));
      ctx.fillRect(0, horizon - 120 * s, W, 120 * s);
      ctx.fillStyle = c.mist;
      ctx.fillRect(0, horizon - 1, W, H);
    }

    const MARGIN = 16; // The water's slices move sideways, so it is painted wider than the page.
    function paintWater(ctx) {
      ctx.save();
      ctx.translate(0, horizon * 2);
      ctx.scale(1, -1);
      ctx.drawImage(layers.sky.canvas, -MARGIN, 0, W + MARGIN * 2, H);
      ctx.restore();
      mirror = -1;
      paintTown(ctx);
      mirror = 1;
      const deep = H - horizon;
      ctx.fillStyle = blend(ctx, 0, horizon, 0, H, fade(c.water, night ? 0.12 : 0.22), fade(mix(c.water, c['water-deep'], 0.5), night ? 0.3 : 0.4), fade(c['water-deep'], night ? 0.62 : 0.6));
      ctx.fillRect(-MARGIN, horizon, W + MARGIN * 2, deep);
      // Fine ripple lines, closer together with distance.
      const random = noise(33);
      for (let i = 0; i < 150; i++) {
        const t = random() ** 1.6;
        const [x, y, l] = [random() * W, horizon + lerp(44 * s, deep, t), lerp(16, 90, random()) * lerp(0.4, 1.3, t) * s];
        ctx.fillStyle = random() < 0.55 ? fade(c.glint, night ? 0.12 : 0.36) : fade(c['water-deep'], 0.34);
        ctx.beginPath();
        ripple(ctx, x - l / 2, x + l / 2, y, lerp(0.8, 2, t) * s);
        ctx.fill();
      }
    }
    // A ripple catching the light: thin in the middle distance, tapering to nothing at both ends.
    function ripple(path, x0, x1, y, thick, bow = 0) {
      const x = (x0 + x1) / 2;
      path.moveTo(x0, y);
      path.quadraticCurveTo(x, y + bow - thick, x1, y);
      path.quadraticCurveTo(x, y + bow + thick, x0, y);
    }
    function drawWater(ctx, t, part) {
      const { canvas, ratio, y: top, width } = layers.water;
      const calm = still.matches ? 0 : 1;
      for (let y = 0; y < H - top;) {
        const near = clamp((top + y - horizon) / (220 * s));
        const shift = Math.sin(y * 0.34 / s - t * 1.25 * calm) * lerp(0.3, 1.5, near) * s + Math.sin(y * 0.12 / s + t * 0.7 * calm) * lerp(0.2, 2.2, near) * s;
        // It settles as the page unrolls.
        const stir = shift * (1 + (1 - part) * 3);
        const rows = Math.min(ratio + 1, canvas.height - y * ratio);
        if (rows < 1) break;
        ctx.drawImage(canvas, 0, y * ratio, canvas.width, rows, -MARGIN + clamp(stir, -MARGIN, MARGIN), top + y, width, rows / ratio);
        y += 1; // Thinner than a ripple's slope, so that edges bend instead of stepping.
      }
    }

    /* ---------- The boat ---------- */

    // Side view, heading right, at 52 units a metre with the waterline at y = 0.
    const BOAT = { z: 760 / 57, lamp: [150, -88] };
    function paintBoat(ctx) {
      const ink = c.ink;
      const wood = blend(ctx, 0, -34, 0, 8, mix(c.wood, c['wood-deep'], 0.3), c['wood-deep'], mix(c['wood-deep'], c.ink, 0.6));
      // The far gunwale and the hollow of the boat.
      fillOn(ctx, 'M-208 -35C-150 -25 -60 -22 0 -22C80 -22 150 -26 212 -40L190 -20H-190Z', mix(c['wood-deep'], c.ink, 0.5), ink, 1);
      boatman(ctx);
      // Wine jars sealed with red paper, for New Year's Eve.
      for (const [x, k] of [[101, 0.92], [121, 1]]) {
        ctx.save();
        ctx.translate(x, -15);
        ctx.scale(k, k);
        fillOn(ctx, 'M-6 0C-12 -8 -11 -19 -5 -23H5C11 -19 12 -8 6 0Z', blend(ctx, -10, 0, 10, 0, mix(c.straw, c.wood, 0.4), c['wood-deep']), ink, 1);
        fillOn(ctx, 'M-7 -20C-7 -29 7 -29 7 -20L8.5 -16H-8.5Z', c.red, c['red-deep'], 0.8);
        ctx.restore();
      }
      // Lamp pole at the bow.
      fillOn(ctx, 'M138 -20C137 -50 134 -76 138 -94Q143 -99 150 -92', null, c['wood-deep'], 2.6);
      // Three barrel awnings of black-oiled bamboo matting, the middle one on top.
      const mat = (x0, x1, top) => {
        const path = new Path2D(`M${x0} -15C${x0 - 3} -34 ${x0 - 2} ${top + 12} ${x0 + 5} ${top}Q${(x0 + x1) / 2} ${top - 3} ${x1 - 5} ${top}C${x1 + 2} ${top + 12} ${x1 + 3} -34 ${x1} -15Z`);
        fillOn(ctx, path, blend(ctx, 0, top, 0, -14, c['awning-light'], mix(c['awning-light'], c.awning, 0.45), c.awning, mix(c.awning, c.ink, 0.5)), ink, 1.3);
        ctx.save();
        ctx.clip(path);
        ctx.strokeStyle = fade(c['awning-light'], 0.55);
        ctx.lineWidth = 0.7;
        ctx.beginPath(); // Woven mesh.
        for (let x = x0 - 60; x < x1 + 60; x += 7) {
          ctx.moveTo(x, -14);
          ctx.lineTo(x + 34, top - 4);
          ctx.moveTo(x, -14);
          ctx.lineTo(x - 34, top - 4);
        }
        ctx.stroke();
        for (const x of [x0 + 4, (x0 + x1) / 2, x1 - 4]) fillOn(ctx, `M${x} -14Q${x + (x < (x0 + x1) / 2 ? -3 : x > (x0 + x1) / 2 ? 3 : 0)} ${top / 2} ${x} ${top}`, null, mix(c.straw, c.awning, 0.45), 2.4);
        ctx.restore();
        // Snow on the crown, sagging over the shoulder.
        const n = 8;
        let d = `M${x0 + 1} ${top + 9}C${x0 + 1} ${top - 6} ${x0 + 14} ${top - 9} ${(x0 + x1) / 2} ${top - 9}S${x1 - 1} ${top - 6} ${x1 - 1} ${top + 9}`;
        for (let i = 1; i <= n; i++) d += `Q${lerp(x1 - 1, x0 + 1, (i - 0.5) / n)} ${top + 4 + (i * 7 % 5) * 1.7} ${lerp(x1 - 1, x0 + 1, i / n)} ${top + 7 + (i * 5 % 4)}`;
        fillOn(ctx, `${d}Z`, blend(ctx, 0, top - 9, 0, top + 12, c.snow, c['snow-shade']), fade(ink, 0.35), 0.9);
      };
      mat(-104, -38, -57);
      mat(22, 84, -57);
      mat(-46, 32, -64);
      // A lifted flap, with the kettle on inside.
      const pane = fillOn(ctx, 'M-25 -41H11V-22H-25Z', blend(ctx, 0, -42, 0, -20, c['window-hot'], c.window), c['wood-deep'], 2);
      ctx.save();
      ctx.clip(pane);
      fillOn(ctx, 'M-14 -22V-28Q-7 -34 0 -28V-22ZM-8 -31V-35M0 -27L4 -30', mix(c['wood-deep'], c.window, 0.15), c['wood-deep'], 1.2);
      ctx.restore();
      fillOn(ctx, 'M-28 -42L-31 -52L17 -52L14 -42Z', c.awning, ink, 1);
      // Hull: a slim crescent with worn strakes and an upswept bow.
      const hull = fillOn(ctx, 'M-212 -38C-160 -19 -70 -15 0 -15C80 -15 155 -20 216 -43C206 -22 180 -2 150 8H-152C-178 0 -200 -18 -212 -38Z', wood, ink, 1.5);
      ctx.save();
      ctx.clip(hull);
      fillOn(ctx, 'M-205 -27C-150 -10 -70 -7 0 -7C80 -7 150 -11 206 -31M-190 -16C-140 -2 -70 0 0 0C80 0 140 -2 188 -17', null, fade(c.ink, 0.55), 1.1);
      fillOn(ctx, 'M-212 -36C-160 -17 -70 -13 0 -13C80 -13 155 -18 216 -41', null, mix(c.wood, c['wall-low'], 0.35), 2);
      for (const x of [-150, -96, -40, 18, 76, 134]) fillOn(ctx, `M${x} -14V-3`, null, fade(c.ink, 0.4), 1);
      ctx.restore();
      // Snow on the fore and after decks.
      fillOn(ctx, 'M150 -22C165 -30 190 -36 215 -46C216 -42 214 -40 211 -39C190 -29 170 -22 150 -18Z', c.snow, fade(ink, 0.35), 0.8);
      fillOn(ctx, 'M-211 -41C-196 -32 -184 -28 -170 -26C-172 -21 -186 -24 -211 -36Z', c.snow, fade(ink, 0.35), 0.8);
    }
    function boatman(ctx) {
      // Straw cape and wide hat, leaning into the oar with both hands on its grip.
      const ink = c.ink;
      const skin = mix('#dcb393', c['wall-shade'], night ? 0.6 : 0.1);
      const straw = blend(ctx, -160, 0, -114, 0, mix(c.straw, c.snow, 0.2), c.straw, mix(c.straw, ink, 0.45));
      const trousers = blend(ctx, -154, 0, -122, 0, c.cloth, mix(c.cloth, ink, 0.5));
      fillOn(ctx, 'M-150 -46C-153 -36 -154 -28 -153 -18H-145C-144 -28 -141 -36 -138 -44Z', trousers, ink, 1);
      fillOn(ctx, 'M-142 -46C-137 -38 -134 -29 -133 -18H-125C-124 -30 -125 -40 -129 -48Z', trousers, ink, 1);
      fillOn(ctx, 'M-154 -19H-145Q-139 -17 -138 -14H-154ZM-134 -19H-125Q-119 -17 -118 -14H-134Z', mix(c.cloth, ink, 0.7), ink, 0.8);
      // A layered straw skirt under the cape, both with a ragged hem.
      const thatch = (d, from, to, top, low, n) => {
        const path = fillOn(ctx, d, straw, ink, 1.1);
        ctx.save();
        ctx.clip(path);
        ctx.strokeStyle = fade(c['wood-deep'], 0.5);
        ctx.lineWidth = 0.7;
        for (let i = 0; i <= n; i++) trace(ctx, [[lerp(from[0], from[1], i / n), top], [lerp(to[0], to[1], i / n), low - (i % 3) * 3]]);
        ctx.restore();
      };
      thatch('M-149 -62C-154 -52 -157 -44 -157 -36L-153 -38L-150 -34L-146 -37L-142 -33L-138 -37L-134 -34L-130 -37L-125 -35L-122 -38C-122 -48 -124 -56 -127 -62Z', [-147, -128], [-157, -121], -62, -34, 15);
      // Far sleeve and hand, then the cape, then the near arm over it.
      const hand = (x, y) => fillOn(ctx, `M${x - 3.6} ${y + 1}C${x - 4} ${y - 3} ${x + 1} ${y - 4.4} ${x + 3.4} ${y - 2}C${x + 4.6} ${y + 1} ${x + 1} ${y + 4} ${x - 1.4} ${y + 3.6}Z`, skin, ink, 0.8);
      fillOn(ctx, 'M-130 -79C-122 -77 -115 -73 -109 -69L-112 -64C-119 -67 -126 -69 -132 -70Z', mix(c.cloth, ink, 0.4), ink, 1);
      hand(-108, -65);
      thatch('M-138 -87C-149 -82 -157 -68 -160 -53L-155 -55L-152 -50L-147 -54L-143 -49L-138 -53L-133 -49L-128 -54L-123 -51L-120 -55C-121 -68 -125 -82 -131 -87Z', [-137, -132], [-161, -119], -87, -49, 18);
      fillOn(ctx, 'M-140 -77C-133 -73 -127 -67 -121 -64L-119 -58C-127 -59 -136 -64 -143 -70Z', mix(c.cloth, c['wall-low'], 0.12), ink, 1);
      hand(-118, -59.5);
      // Face in three-quarter profile, half hidden by the brim.
      fillOn(ctx, 'M-141 -95C-141 -88 -138 -83 -132 -83C-128 -83.4 -126.6 -86 -126.8 -88.4L-125 -90L-126.8 -92V-96Z', skin, ink, 0.9);
      fillOn(ctx, 'M-133 -82.6C-129 -82 -126.6 -84 -126.6 -86.6C-129 -86.4 -130 -87 -132 -86Z', mix(c.snow, c.stain, 0.25));
      fillOn(ctx, 'M-139 -87C-136 -82 -131 -82 -129 -84L-128 -79C-133 -76 -140 -78 -142 -83Z', c.red, fade(ink, 0.7), 0.7);
      fillOn(ctx, 'M-159 -89Q-135 -98 -111 -91Q-123 -100 -133 -109Q-147 -100 -159 -89Z', blend(ctx, -160, 0, -112, 0, mix(c.straw, c.snow, 0.35), mix(c.straw, ink, 0.3)), ink, 1.1);
      fillOn(ctx, 'M-133 -109L-150 -92.5M-133 -109L-138 -94.5M-133 -109L-124 -93.6', null, fade(c['wood-deep'], 0.45), 0.7);
      fillOn(ctx, 'M-151 -96.5Q-144 -103 -133 -110Q-124 -102 -117 -96Q-124 -98 -129 -96.6Q-135 -100 -140 -96.8Q-146 -98.4 -151 -96.5Z', c.snow, fade(ink, 0.35), 0.7);
    }
    function drawOar(ctx, t) {
      // The oar pivots on the stern in a slow, regular stroke.
      ctx.save();
      ctx.translate(-158, -30);
      ctx.rotate(Math.sin(t * 0.9) * 0.03); // The hands are painted, so the grip may only stir.
      fillOn(ctx, 'M57 -38L-58 34', null, c.ink, 4.4);
      fillOn(ctx, 'M57 -38L-58 34', null, mix(c.wood, c.straw, 0.4), 2.6);
      ctx.restore();
    }
    function drawBoat(ctx, t, part) {
      const k = scaleAt(BOAT.z) / 52;
      const half = 235 * k;
      const water = horizon + EYE * scaleAt(BOAT.z);
      // Always there on opening, then out past the plum tree and round again from the left.
      const lap = W + half * 2;
      const start = roomy ? SearcherSkins.searchBox().left + W * 0.09 : W * 0.42;
      const x = (start + half + clock * 7 * s) % lap - half - (1 - part) * 70 * s;
      const bob = still.matches ? 0 : Math.sin(t * 0.8) * 0.9;
      const boat = layers.boat;
      const calm = still.matches ? 0 : t;
      // Reflection, in slices like the water's.
      const mirrored = layers.boatMirror;
      const ratio = devicePixelRatio || 1;
      const from = Math.round(water * ratio); // Whole device pixels, or seams would show.
      const rows = Math.max(1, Math.round(ratio));
      const n = Math.min(mirrored.canvas.height, Math.ceil((H - water) * ratio));
      for (let d = 0; d < n; d += rows) {
        const high = Math.min(rows, mirrored.canvas.height - d);
        const shift = Math.sin(d / ratio * 0.26 / s - calm * 1.5) * (0.5 + d / ratio * 0.022) * s;
        ctx.drawImage(mirrored.canvas, 0, d, mirrored.canvas.width, high, x + mirrored.x + shift, (from + d) / ratio, mirrored.width, high / ratio);
      }
      ctx.globalAlpha = 1;
      if (night) ctx.drawImage(layers.glow.canvas, x + (BOAT.lamp[0] - 34) * k, water - 8 * k, 68 * k, 120 * k);
      ctx.save();
      ctx.translate(x, water + bob * k);
      ctx.scale(k, k);
      ctx.rotate(Math.sin(calm * 0.62) * 0.004);
      drawOar(ctx, calm);
      ctx.beginPath(); // Only what is above the water.
      ctx.rect(-260, -160, 520, 163 - bob);
      ctx.clip();
      stamp(ctx, boat);
      drawLantern(ctx, { x: BOAT.lamp[0], y: BOAT.lamp[1], size: 27, dim: 0 }, Math.sin(calm * 1.1) * 0.07, part * (0.9 + 0.1 * Math.sin(calm * 2.1)));
      ctx.restore();
      // Wake: ripples opening behind the stern and one curling off the bow.
      ctx.fillStyle = fade(c.glint, night ? 0.26 : 0.55);
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const pull = (i + (calm * 0.16) % 1) / 5;
        const end = x - (120 + pull * 150) * k;
        ripple(ctx, end - (50 + Math.sin(pull * Math.PI) * 90) * k, end + (30 + 50 * pull) * k, water + (5 + pull * 30) * k, 1.9 * Math.sin(pull * Math.PI) * k, 2 * k);
      }
      ripple(ctx, x - 168 * k, x + 186 * k, water + 4 * k, 1.5 * k, 5 * k);
      ripple(ctx, x + 60 * k, x + 200 * k, water + 11 * k, 1.6 * k, 5 * k);
      ctx.fill();
    }

    /* ---------- The plum tree and its bank ---------- */

    // Design pixels, measured from the bottom-right corner of the page.
    const TREE = [
      [[[-66, -36], [-60, -92], [-88, -140], [-80, -196], [-44, -244], [-42, -300], [-82, -352], [-96, -412], [-70, -470], [-74, -530], [-46, -588], [-52, -650]], [62, 45, 40, 37, 35, 29, 27, 21, 16, 11, 7, 2.5]],
      [[[-80, -348], [-130, -386], [-172, -374], [-218, -416], [-262, -410], [-302, -450], [-346, -446], [-388, -472]], [22, 17, 14, 11, 8.5, 6, 4, 1.4]],
      [[[-94, -410], [-126, -462], [-130, -520], [-176, -556], [-190, -606], [-236, -632]], [16, 12, 9.5, 7, 4.4, 1.4]],
      [[[-172, -374], [-204, -352], [-246, -356], [-276, -330]], [8, 6, 4, 1.4]],
      [[[-218, -416], [-232, -466], [-270, -500], [-276, -540]], [7, 5, 3.4, 1.2]],
      [[[-48, -262], [-18, -300], [-14, -356], [8, -400]], [19, 14, 10, 7]],
      [[[-72, -476], [-34, -504], [-26, -548]], [9, 6, 2]],
      [[[-84, -180], [-118, -204], [-130, -240]], [13, 8, 2]],
    ];
    function blossom(ctx, x, y, size, turn, open = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(size, size * open);
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate(i * TAU / 5);
        const petal = ctx.createRadialGradient(0, -12, 1, 0, -5, 13);
        petal.addColorStop(0, c['petal-light']);
        petal.addColorStop(0.5, c.petal);
        petal.addColorStop(1, c['petal-deep']);
        fillOn(ctx, 'M0 0C-6 -2 -8.5 -7 -7 -11C-5.4 -15 5.4 -15 7 -11C8.5 -7 6 -2 0 0Z', petal, fade(c['petal-deep'], 0.8), 0.7);
        ctx.restore();
      }
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 9; i++) {
        const a = i * TAU / 9 + 0.3;
        const r = i % 2 ? 5 : 7;
        trace(ctx, [[0, 0], [Math.cos(a) * r, Math.sin(a) * r]]);
        ctx.fillStyle = c['window-hot'];
        ctx.fillRect(Math.cos(a) * r - 0.8, Math.sin(a) * r - 0.8, 1.6, 1.6);
      }
      ctx.restore();
    }
    // Seen from the side, still opening, with its calyx.
    function halfOpen(ctx, x, y, size, turn) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(size, size);
      const petal = blend(ctx, 0, -15, 0, 0, c['petal-light'], c.petal, c['petal-deep']);
      for (const k of [-0.62, 0.62, 0]) {
        ctx.save();
        ctx.rotate(k);
        fillOn(ctx, 'M0 0C-5 -3 -7.5 -8 -5.6 -12C-3.6 -15.4 3.6 -15.4 5.6 -12C7.5 -8 5 -3 0 0Z', petal, fade(c['petal-deep'], 0.8), 0.7);
        ctx.restore();
      }
      fillOn(ctx, 'M-4.4 -3.4Q0 -1.4 4.4 -3.4Q3 2.6 0 3Q-3 2.6 -4.4 -3.4Z', c['bark-light'], c.bark, 0.6);
      ctx.restore();
    }
    function paintTree(ctx) {
      const random = noise(52);
      const flowers = [];
      const limb = (points, widths, trunk) => {
        const line = smooth(points, widths, trunk ? 7 : 6).map(([x, y, r]) => [x + (random() - 0.5) * r * 0.12, y, r * lerp(0.92, 1.1, random())]);
        const path = ribbon(line);
        fillOn(ctx, path, trunk ? blend(ctx, -110, 0, -20, 0, c['bark-light'], c.bark, mix(c.bark, c.ink, 0.5)) : blend(ctx, 0, points[0][1] - 40, 0, points[0][1] + 30, c['bark-light'], c.bark), c.ink, 1);
        ctx.save();
        ctx.clip(path);
        // Dry-brush bark along the grain, and a few old knots.
        for (let i = 0; i < line.length * (trunk ? 5 : 1.6); i++) {
          const at = Math.floor(random() * (line.length - 4));
          const off = (random() - 0.5) * 1.7;
          ctx.strokeStyle = random() < 0.6 ? fade(c.ink, 0.55) : fade(c['bark-light'], 0.75);
          ctx.lineWidth = lerp(0.5, 1.7, random());
          trace(ctx, line.slice(at, at + 4).map(([x, y, r]) => [x + off * r * (trunk ? 1 : 0.4), y + (trunk ? 0 : off * r)]));
        }
        if (trunk) for (const [x, y, r] of [[-80, -168, 7], [-46, -272, 6], [-86, -380, 5]]) {
          for (const k of [1, 0.6, 0.25]) {
            ctx.beginPath();
            ctx.ellipse(x, y, r * k, r * k * 1.5, 0.3, 0, TAU);
            ctx.strokeStyle = fade(c.ink, 0.7);
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }
        ctx.restore();
        // Snow rests where a limb runs level, on its upper side.
        ctx.fillStyle = c.snow;
        for (let i = 1; i < line.length - 1; i++) {
          const [x, y, r] = line[i];
          const [dx, dy] = [line[i + 1][0] - line[i - 1][0], line[i + 1][1] - line[i - 1][1]];
          const run = Math.hypot(dx, dy) || 1;
          const level = Math.abs(dx) / run;
          if (level < 0.62) continue;
          ctx.beginPath();
          ctx.ellipse(x, y - r * 0.9, run * 0.62, Math.min(4, r * 0.55 + 0.8) * level, Math.atan(dy / dx), 0, TAU);
          ctx.fill();
        }
        return line;
      };
      // Outer limbs first, so that each one's root is hidden inside the wood it grows from.
      const limbs = TREE.map(([points, widths], n) => [points, widths, !n]).reverse().map(args => limb(...args)).reverse();
      // Young shoots break upward from the old wood; the flowers sit on them in loose groups.
      limbs.forEach((line, n) => {
        for (let i = n ? 5 : 48; i < line.length - 1; i += 2 + Math.floor(random() * 4)) {
          const [x, y, r] = line[i];
          const angle = -Math.PI / 2 + (random() < 0.5 ? -1 : 1) * lerp(0.15, 1.05, random());
          const l = lerp(20, 74, random() ** 1.4);
          const bend = (random() - 0.5) * 16;
          const at = t => [x + Math.cos(angle) * l * t + bend * t * (1 - t) * 1.6, y + Math.sin(angle) * l * t];
          ctx.strokeStyle = mix(c.bark, c['petal-deep'], 0.25);
          for (let k = 0; k < 4; k++) {
            ctx.lineWidth = lerp(Math.min(3, r + 0.8), 0.9, k / 3);
            trace(ctx, [at(k / 4), at((k + 1) / 4)]);
          }
          for (let t = lerp(0.2, 0.5, random()); t <= 1.01; t += lerp(9, 26, random()) / l) flowers.push([...at(Math.min(1, t)), t, angle]);
        }
        const [x, y] = line.at(-1);
        if (n) flowers.push([x, y, 1, Math.PI]);
        for (let i = 6; n && i < line.length - 2; i++) if (line[i][2] < 5 && random() < 0.28) flowers.push([line[i][0], line[i][1] - 2, 0.3, -1]);
      });
      for (const [x, y, t, angle] of flowers) {
        const pick = random();
        const turn = angle + Math.PI / 2 + (random() - 0.5) * 1.6;
        if (pick < (t > 0.8 ? 0.6 : 0.24)) {
          const r = lerp(1.8, 3.3, random());
          fillOn(ctx, `M${x - r} ${y}A${r} ${r * 1.1} 0 1 1 ${x + r} ${y}A${r} ${r * 1.1} 0 1 1 ${x - r} ${y}Z`, blend(ctx, 0, y - r, 0, y + r, c['petal-light'], c.petal), c['petal-deep'], 0.6);
        } else if (pick < 0.66) halfOpen(ctx, x, y, lerp(0.5, 0.78, random()), turn);
        else blossom(ctx, x, y, lerp(0.55, 0.92, random()), random() * TAU, lerp(0.72, 1, random()));
      }
    }
    // A snowy rock shelf in the corner that carries the tree and an egret.
    function paintShelf(ctx, scale) {
      const random = noise(58);
      const rock = fillOn(ctx, 'M-330 14C-322 -2 -300 -6 -286 -20C-262 -26 -240 -22 -222 -34C-196 -52 -166 -48 -144 -60C-112 -74 -84 -66 -56 -78C-34 -88 -14 -86 14 -92V20H-330Z', blend(ctx, 0, -90, 0, 14, c.stone, c['stone-deep'], mix(c['stone-deep'], c.ink, 0.4)), c.ink, 1.3);
      ctx.save();
      ctx.clip(rock);
      // Axe-cut strokes (斧劈皴), all falling the same way.
      for (let i = 0; i < 70; i++) {
        const [x, y, l] = [lerp(-320, 10, random()), lerp(-50, 8, random()), lerp(8, 26, random())];
        const tone = random();
        fillOn(ctx, `M${x} ${y}L${x + l * 0.55} ${y + 2}L${x - l * 0.25} ${y + l}Z`, tone < 0.7 ? fade(c.ink, tone * 0.45) : fade(c['stone-light'], 0.3));
      }
      ctx.restore();
      const snow = fillOn(ctx, 'M-333 12C-324 -6 -301 -10 -287 -25C-262 -32 -240 -27 -222 -40C-196 -58 -166 -54 -144 -66C-112 -81 -84 -73 -56 -85C-34 -95 -14 -93 14 -99V-14C-10 -17 -26 -9 -44 -12C-58 -19 -70 -13 -84 -20C-98 -40 -112 -31 -130 -30C-150 -40 -160 -14 -184 -20C-204 -34 -214 -12 -236 -10C-256 -20 -268 -4 -290 -4C-304 -10 -318 0 -333 12Z',
        blend(ctx, 0, -96, 0, -8, c.snow, mix(c.snow, c['snow-shade'], 0.3), c['snow-shade']), fade(c.ink, 0.4), 1);
      if (night) {
        // The tree's shadow falls on the corner, where the pale skin button needs a darker ground.
        // The button keeps its size, so the shadow is measured in page pixels.
        const [x, reach] = [-32 / scale, clamp(150, 70 / scale, 150 / scale)];
        const shade = ctx.createRadialGradient(x, x, 14 / scale, x, x, reach);
        [[0, 0.9], [0.35, 0.62], [1, 0]].forEach(([at, alpha]) => shade.addColorStop(at, fade(c['stone-deep'], alpha)));
        fillOn(ctx, snow, shade);
      }
      // Dry reeds through the snow.
      for (let i = 0; i < 13; i++) {
        const x = -176 - i * 6.4 - random() * 5;
        const [y, l, lean] = [-34 + i * 1.8, lerp(22, 52, random()), lerp(-14, 12, random())];
        fillOn(ctx, `M${x} ${y}Q${x} ${y - l * 0.6} ${x + lean} ${y - l}`, null, mix(c.straw, c.ink, 0.25), 1.1);
        if (i % 3 === 0) fillOn(ctx, `M${x + lean} ${y - l + 2}q${lean * 0.3} -6 ${lean * 0.8} -10`, null, c.straw, 2.6);
      }
      egret(ctx, -262, -26, 0.92);
    }
    function egret(ctx, x, y, size) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      const ink = fade(c.ink, 0.75);
      const white = blend(ctx, -14, -90, 24, -30, c.snow, c.snow, c['snow-shade']);
      fillOn(ctx, 'M4 -34L3 0M3 0L-4 1M3 0L8 2M10 -34L12 -18L9 -16', null, c.ink, 1.7);
      // One long S from the bill to the drooping back plumes.
      fillOn(ctx, 'M-14 -88C-9 -94 0 -93 1 -86C2 -78 -6 -73 -6 -66C-6 -58 6 -58 16 -52C26 -46 33 -36 38 -20C30 -26 24 -28 18 -30C8 -27 -4 -32 -9 -44C-14 -56 -15 -64 -10 -72C-6 -78 -5 -83 -9 -84Z', white, ink, 1.1);
      fillOn(ctx, 'M0 -50C10 -48 22 -40 30 -28M4 -44C12 -42 18 -36 24 -29', null, fade(c['snow-shade'], 1), 1.3);
      fillOn(ctx, 'M-12 -89L-34 -82L-12 -84.5Z', c.ink);
      fillOn(ctx, 'M-1 -91C6 -90 11 -85 14 -79C8 -83 4 -85 0 -86Z', c.snow, ink, 0.8);
      ctx.fillStyle = c.ink;
      ctx.fillRect(-8.6, -88.6, 1.9, 1.9);
      ctx.restore();
    }

    /* ---------- Air: birds, smoke, snow, a far firework ---------- */

    function drawEgrets(ctx, t) {
      // Two egrets crossing the pale sun, wings in slow beats.
      for (const [dx, dy, size, lag] of [[0, 0, 1, 0], [-66, 30, 0.8, 1.7]]) {
        const k = size * Math.max(0.55, s) * 0.92;
        const beat = still.matches ? 0.75 : Math.sin(t * 2.1 + lag);
        const tip = still.matches ? 0.7 : Math.sin(t * 2.1 + lag - 0.75);
        const x = W * 0.225 + dx * s + Math.sin(t * 0.07 + lag) * 26 * s;
        const y = H * 0.225 + dy * s + Math.sin(t * 0.21 + lag) * 6 * s - beat * 2 * k;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(k, k);
        ctx.rotate(-0.1);
        const ink = fade(c.ink, 0.6);
        // Seen from well above, as cranes are painted on silk: one wing to each side of the
        // body. Beats stay under 26 degrees, so neither wing ever turns edge-on and vanishes.
        const wing = (side, fill) => {
          const reach = angle => side * Math.cos(angle) - Math.sin(angle);
          const [up, bend] = [beat * 0.38, tip * 0.44];
          const wrist = [10, reach(up) * 17];
          const end = [-9, wrist[1] + reach(bend) * 21];
          const path = new Path2D(`M10 -1Q15 ${wrist[1] * 0.55} ${wrist}Q5 ${lerp(wrist[1], end[1], 0.7)} ${end}`);
          // Long outer quills first, then shorter feathers back to the body.
          const edge = u => [lerp(end[0], -10, u) + Math.sin(u * Math.PI) * 4, lerp(end[1], 0, u)];
          for (let i = 1; i <= 7; i++) {
            const [qx, qy] = edge((i - 0.45) / 7);
            path.quadraticCurveTo(qx - 3.4, qy, ...edge(i / 7));
          }
          fillOn(ctx, path, fill, ink, 0.75);
          // The line where the coverts end, and a few quills beyond it.
          const quills = new Path2D(`M-3 ${wrist[1] * 0.2}Q3 ${wrist[1] * 0.7} 4 ${wrist[1]}`);
          for (const u of [0.2, 0.36, 0.52, 0.68]) {
            const [ex, ey] = edge(u);
            quills.moveTo(ex, ey);
            quills.lineTo(ex + 6, lerp(ey, wrist[1], 0.32));
          }
          fillOn(ctx, quills, null, fade(c.stain, 0.45), 0.6);
        };
        wing(-1, c['snow-shade']);
        fillOn(ctx, 'M-14 2L-38 5M-14 3L-37 8', null, c.ink, 1.1);
        wing(1, c.snow);
        fillOn(ctx, 'M-19 3C-10 -3 4 -5 13 -3C17 -1 22 -1 23 -4C24 -8 30 -8 31 -4C31 -1 26 4 18 4.6C6 7 -8 7 -19 3Z', c.snow, ink, 0.8);
        fillOn(ctx, 'M30 -5L43 -2.6L30 -2.6Z', c.ink);
        ctx.restore();
      }
    }
    function drawSmoke(ctx, t, part) {
      if (!chimney) return;
      const [x, y] = chimney;
      for (let i = 0; i < 16; i++) {
        const age = (i / 16 + t * 0.035) % 1;
        const size = lerp(7, 70, age) * s;
        ctx.globalAlpha = Math.min(1, age * 6) * (1 - age) ** 1.5 * (night ? 0.42 : 0.7) * part;
        ctx.drawImage(layers.puff.canvas, x + (age ** 1.4 * 74 + Math.sin(age * 7 - t * 0.2) * 8 * age) * s - size / 2, y - age ** 0.85 * 190 * s - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }
    function drawSnow(ctx, t, dt) {
      ctx.fillStyle = c.snow;
      for (let depth = 0; depth < 3; depth++) {
        ctx.beginPath();
        for (const flake of flakes[depth]) {
          flake.y += flake.fall * dt;
          flake.x += flake.fall * 0.22 * dt;
          if (flake.y > H + 5) flake.y = -5;
          if (flake.x > W + 20) flake.x = -20;
          const x = flake.x + Math.sin(t * flake.rate + flake.phase) * flake.sway;
          ctx.moveTo(x + flake.r, flake.y);
          ctx.arc(x, flake.y, flake.r, 0, TAU);
        }
        ctx.globalAlpha = [0.6, 0.8, 0.9][depth] * (night ? 0.7 : 1);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // One small, silent peony far behind the hills, every nine seconds.
    function drawFirework(ctx) {
      const period = 9;
      const turn = Math.floor((clock + 8.4) / period);
      const age = still.matches ? 0.9 : (clock + 8.4) % period;
      if (age > 3) return;
      const random = noise(turn * 13 + 5);
      const [x, y] = [W * lerp(0.13, 0.27, still.matches ? 0.5 : random()), H * lerp(0.19, 0.27, random())];
      const size = lerp(62, 84, random()) * Math.max(s, 0.5);
      const spread = a => 1 - Math.exp(-2.4 * Math.max(0, a));
      const alpha = clamp((3 - age) / 2.2) ** 2.2;
      halo(ctx, x, y, size * 1.9, 0.34 * clamp(1 - age / 1.4));
      ctx.lineCap = 'round';
      for (const heart of [false, true]) {
        const count = heart ? 34 : 90;
        ctx.strokeStyle = heart ? c['window-hot'] : [c['red-light'], c.gold, c['petal-light']][turn % 3];
        for (let part = 0; part < 4; part++) {
          const [a, b] = [age - 0.5 * (1 - part / 4), age - 0.5 * (1 - (part + 1) / 4)];
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
            // Points on a sphere, seen from the side.
            const z = 1 - 2 * (i + 0.5) / count;
            const r = size * Math.sqrt(1 - z * z) * (heart ? 0.42 : 1);
            const [dx, dy] = [Math.cos(i * 2.39996) * r, Math.sin(i * 2.39996) * r];
            ctx.moveTo(x + dx * spread(a), y + dy * spread(a) + 5 * a * a * s);
            ctx.lineTo(x + dx * spread(b), y + dy * spread(b) + 5 * b * b * s);
          }
          ctx.globalAlpha = alpha * ((part + 1) / 4) ** 2;
          ctx.lineWidth = (0.6 + part * 0.3) * Math.max(0.8, s);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    /* ---------- Putting it together ---------- */

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sun', 'mist', 'hill-1', 'hill-2', 'hill-3', 'ink', 'wall', 'wall-low', 'wall-shade',
        'stain', 'tile', 'tile-light', 'snow', 'snow-shade', 'stone', 'stone-light', 'stone-deep', 'wood', 'wood-deep', 'window', 'window-hot',
        'water', 'water-deep', 'glint', 'red', 'red-light', 'red-deep', 'gold', 'letter', 'bark', 'bark-light', 'bamboo', 'petal', 'petal-light',
        'petal-deep', 'awning', 'awning-light', 'cloth', 'straw', 'glow'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--jn-${name}`)]));
      night = SearcherSkins.cssVar('--jn-night') === '1';
      tones.clear();
      layers = null;
    }
    function resize(width, height) {
      W = width;
      H = height;
      layers = null;
      const box = SearcherSkins.searchBox();
      const side = Math.min(box.left, W - box.right);
      roomy = side >= 230;
      // Without side columns the whole scene shrinks to stand under the search box.
      s = roomy ? clamp(Math.min(side / 440, H / 820), 0.3, 1.9) : clamp(Math.min((H - box.bottom) / 300, W / 1100), 0.2, 1);
      horizon = H - 220 * s;
      const bridge = roomy ? box.right + side * 0.46 : W * 0.72;
      vx = bridge - BRIDGE.x * 24 * s;
      bank = -(vx / s + 40) / 57; // Off the page at the boat's depth, so the boat can enter.
      const random = noise(11);
      flakes = [[1, 0.9], [1.5, 0.6], [2.3, 0.28]].map(([r, share], depth) => Array.from({ length: Math.round(clamp(W * H / 14000, 12, 170) * share) }, () => ({
        x: random() * W, y: random() * H, r: r * lerp(0.75, 1.25, random()), fall: lerp(13, 20, random()) * (1 + depth * 0.55),
        sway: lerp(5, 18, random()), rate: lerp(0.3, 0.8, random()), phase: random() * TAU,
      })));
    }
    function paintAll() {
      layers = {};
      lanterns = [];
      chimney = null;
      layers.glow = sheet(110, 110, ctx => halo(ctx, 55, 55, 55, 0.6));
      layers.puff = sheet(64, 64, ctx => {
        const fill = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        [[0, 0.8], [0.5, 0.34], [1, 0]].forEach(([at, a]) => fill.addColorStop(at, fade(night ? c['snow-shade'] : c.snow, a)));
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, 64, 64);
      });
      layers.lantern = sheet(100, 124, paintLantern);
      layers.sky = sheet(W, H, paintSky);
      const top = horizon + 6 * s;
      // The reflection is softer than the town, so half the detail is enough.
      layers.water = sheet(W + MARGIN * 2, Math.max(1, H - top), paintWater, -MARGIN, top, devicePixelRatio > 1 ? 0.5 : 1);
      const high = Math.max(0, horizon - 290 * s);
      layers.town = sheet(W, Math.max(1, H - high), paintTown, 0, high);
      const k = scaleAt(BOAT.z) / 52;
      layers.boat = sheet(450, 124, paintBoat, -225, -114, k);
      layers.boatMirror = sheet(450 * k, 112 * k, ctx => {
        ctx.save();
        ctx.scale(k, -k);
        stamp(ctx, layers.boat);
        drawLantern(ctx, { x: BOAT.lamp[0], y: BOAT.lamp[1], size: 27, dim: 0 }, 0, 0);
        ctx.restore();
        // Sinks into the color of the water.
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = blend(ctx, 0, 0, 0, 110 * k, fade(c['water-deep'], 0.35), fade(c['water-deep'], 0.6));
        ctx.fillRect(-225 * k, 0, 450 * k, 112 * k);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = blend(ctx, 0, 0, 0, 112 * k, fade(c.ink, 0.85), fade(c.ink, 0.35));
        ctx.fillRect(-225 * k, 0, 450 * k, 112 * k);
      }, -225 * k, 0);
      const tree = Math.min(s, 1.5);
      const [w, h] = [470 * tree, Math.min(H, 730 * tree)];
      layers.tree = sheet(w, h, ctx => {
        ctx.translate(W, H);
        ctx.scale(tree, tree);
        paintTree(ctx);
        paintShelf(ctx, tree);
      }, W - w, H - h);
    }

    const opened = SearcherSkins.opening();
    return SearcherSkins.canvasLayer({
      fps: 75,
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        clock += dt;
        if (!layers) paintAll();
        const part = opened();
        stamp(ctx, layers.sky);
        if (night) drawFirework(ctx);
        else drawEgrets(ctx, t);
        drawWater(ctx, t, part);
        stamp(ctx, layers.town);
        drawSmoke(ctx, t, part);
        for (const lamp of lanterns) {
          drawLantern(ctx, lamp, still.matches ? 0 : Math.sin(t * 0.9 + lamp.phase) * 0.05, part * (0.92 + 0.08 * Math.sin(t * 1.3 + lamp.phase * 3)));
        }
        drawBoat(ctx, t, part);
        // The plum branch leans in while the page unrolls.
        stamp(ctx, layers.tree, layers.tree.x + 56 * s * (1 - part));
        drawSnow(ctx, t, dt);
      },
    });
  },
});
