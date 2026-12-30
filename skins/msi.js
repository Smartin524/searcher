"use strict";

// League of Legends Mid-Season Invitational 2027, Valencia.
//
// One idea: the emblem hit the page. The sheet, with its type already printed on it, has
// broken around the point of impact; red shows through the gaps, ink marks the thickness of
// the broken edges, and the pieces have slipped, so the lettering no longer lines up.
// The emblem is the official artwork (icons/msi.png), only tinted. The heavy lettering is
// drawn here.
SearcherSkins.define('msi', {
  mount() {
    const TAU = Math.PI * 2;
    const RING = 255 / 300; // Radius of the icon's ring, as a share of half the image.
    const DISC = 1.05;       // Radius of the disc behind it, as a share of the ring's.
    const LANDED = 0.15;     // Share of the opening after which the emblem is down.
    const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const opened = SearcherSkins.opening();
    const clamp = value => Math.max(0, Math.min(1, value));
    const mix = (a, b, t) => a + (b - a) * t;
    // Repeatable noise, so a repaint gives the same picture.
    const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

    // Smooth 0..1 noise along a line, one new value per unit.
    function wander(seed) {
      const rnd = seeded(seed);
      const values = Array.from({ length: 256 }, rnd);
      return x => {
        const i = Math.floor(x);
        const t = x - i;
        return mix(values[i & 255], values[(i + 1) & 255], t * t * (3 - 2 * t));
      };
    }

    // Extended heavy grotesque, capitals 100 units high: [width, outline].
    const GLYPHS = {
      M: [172, 'M0 0H63L86 47L109 0H172V100H128V41L104 100H68L44 41V100H0Z'],
      S: [146, 'M142 35C140 10 114-3 73-3C30-3 4 9 4 32C4 52 23 58 61 62C89 65 98 66.5 98 72C98 78 88 80 75 80C58 80 47 77 45 66H0C1 91 28 103 74 103C119 103 145 92 145 68C145 47 125 41 87 37C58 34 50 33 50 28C50 22 59 20 73 20C88 20 95 24 97 35Z'],
      I: [47, 'M0 0H47V100H0Z'],
      2: [139, 'M2 38C3 12 28-3 71-3C113-3 137 9 137 33C137 51 122 58 99 65C85 69 77 71 71 75H139V100H0V93C0 71 16 62 47 53C75 45 90 41 90 31C90 23 83 20 71 20C56 20 49 26 48 38Z'],
      7: [134, 'M0 0H134V22C107 43 91 67 89 100H38C40 71 55 46 82 27H0Z'],
      V: [148, 'M0 0H50L76 64L102 0H148L103 100H45Z'],
      A: [150, 'M0 100L47 0H103L150 100H101L93 82H53L46 100ZM73 32L61 61H85Z'],
      L: [108, 'M0 0H46V74H108V100H0Z'],
      E: [114, 'M0 0H112V24H46V38H105V61H46V76H114V100H0Z'],
      N: [148, 'M0 0H55L104 57V0H148V100H94L44 42V100H0Z'],
      C: [146, 'M144 37C140 11 117-3 74-3C26-3 0 16 0 50C0 84 26 103 74 103C117 103 142 89 146 62H100C97 74 89 80 74 80C56 80 47 70 47 50C47 30 56 20 74 20C88 20 96 26 99 37Z'],
    };
    for (const glyph of Object.values(GLYPHS)) glyph[1] = new Path2D(glyph[1]);
    const KERN = { MS: 5, SI: 9, I2: 7, 27: 6, VA: -27, AL: 4, LE: 6, EN: 7, NC: 5, CI: 5, IA: 1 };
    const advance = (text, i) => GLYPHS[text[i]][0] + (KERN[text.slice(i, i + 2)] ?? 0);

    // The cracks, clockwise from the upper left. `to` is where one leaves the page, in page
    // sizes; `out` how far the hole flares into it, in emblem radii; `w` its width near the
    // core and `slab` the thickest broken edge, in units of u; `red` the share of its length
    // that opens far enough to show red. One hardly opened, and at the lower right the sheet held.
    const CRACKS = [
      { to: [0.13, -0.1], out: 1.7, w: 30, slab: 14, red: 0.9, side: -1, seed: 11 },
      { to: [0.67, -0.12], out: 1.32, w: 5, slab: 9, red: 0.3, side: 1, seed: 29 },
      { to: [0.945, -0.14], out: 1.5, w: 88, slab: 26, red: 1.3, side: -1, seed: 41 },
      { to: [1.06, 0.64], out: 1.6, w: 30, slab: 18, red: 1, side: 1, seed: 61 },
      { to: [0.85, 1.12], out: 1.6, w: 30, slab: 22, red: 0.75, side: 1, seed: 83 },
      { through: 'S', out: 1.5, w: 66, slab: 11, red: 1.12, side: 1, seed: 137 }, // See aim().
    ];
    const BREAK = 5;        // The one that breaks the lettering.
    // Side cracks: they leave crack `on` at share `at`, turned by `turn`, `long` of its length.
    // Those marked `creep` are still running on.
    const BRANCHES = [
      { on: 0, at: 0.5, turn: -0.42, long: 0.5, w: 8, slab: 10, red: 0.45, side: -1, seed: 103, creep: true },
      { on: 0, at: 0.3, turn: 0.75, long: 0.16, w: 3, slab: 12, red: 0, side: 1, seed: 113 },
      { on: 4, at: 0.24, turn: -0.5, long: 0.28, w: 5, slab: 16, red: 0.4, side: -1, seed: 131, creep: true },
    ];

    let W = 0;
    let H = 0;
    let u = 1;               // Size of the marks.
    let hit = null;          // { x, y, r } the emblem.
    let type = null;         // { x, y, size } of the big lettering, and of the place name.
    let place = null;
    let c = {};
    let layers = null;
    let settleAt = 0;        // While the window is being dragged the old picture is stretched.
    let fronts = [];         // The way each crack runs, for the opening.
    let creeps = [];         // Hairlines that slowly run on from the tips.
    let specks = [];
    let clock = still.matches ? 60 : 0;
    let icon = null;         // Loaded image.
    let shown = 0;           // 0..1, fades the icon in once it has arrived.
    let context = null;

    function readColors() {
      const names = ['paper', 'scratch', 'ink', 'crack', 'core', 'type', 'disc', 'shard', 'emblem', 'marker', 'on-marker'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--msi-${name}`)]));
      layers = null;
    }
    function resize() {
      if (layers && !still.matches) settleAt = performance.now() + 140;
      else layers = null;
    }
    function layout() {
      // A tab can open in a window with no size yet; lay out for at least a tiny one.
      W = Math.max(innerWidth, 320);
      H = Math.max(innerHeight, 240);
      const box = SearcherSkins.searchBox();
      const side = W - box.right;
      const below = H - box.bottom;
      u = Math.max(0.42, Math.min(1.7, Math.sqrt(W * H) / Math.sqrt(1440 * 820)));
      if (side > 200) {
        // Closer to the edge of the page than to the search box, so the page crops the hole.
        const r = Math.min(side * 0.395, H * 0.25);
        const disc = r * DISC;
        hit = { r, x: box.right + disc + (side - disc * 2) * 0.66, y: Math.max(44 + disc, H * 0.325) };
      } else {
        // No room beside the search box: use the corner next to the shortcuts.
        const r = Math.max(20, Math.min((W / 2 - 150) * 0.44, (box.top - 46) * 0.46));
        hit = { r, x: W - r * 1.2, y: 40 + (box.top - 40) / 2 };
      }
      const wide = measure('MSI27');
      const column = box.left > 210;
      const size = Math.min(below * (column ? 0.77 : 0.62), W * 0.8 / wide);
      type = { size, x: -size * 0.03, y: H - size * 0.975 };
      const small = column ? Math.min(size * 0.17, (box.left - 60) / measure('VALENCIA')) : size * 0.2;
      place = { size: small, x: Math.max(14, 24 * u), y: type.y - small * 1.95, caption: column };
    }

    // Lettering.
    const measure = text => [...text].reduce((sum, letter, i) => sum + advance(text, i), 0) / 100;
    function set(g, text, { x, y, size }) {
      g.save();
      g.translate(x, y);
      g.scale(size / 100, size / 100);
      for (let i = 0; i < text.length; i++) {
        g.fill(GLYPHS[text[i]][1]);
        g.translate(advance(text, i), 0);
      }
      g.restore();
    }

    // Adds a torn line from the last point to (x, y): a drifting edge with small chips.
    function tear(points, x, y, rough, rnd) {
      const [x0, y0] = points.at(-1);
      const length = Math.hypot(x - x0, y - y0);
      const steps = Math.floor(length / (5 * u));
      let off = 0;
      for (let i = 1; i < steps; i++) {
        const t = (i + (rnd() - 0.5) * 0.8) / steps;
        off = off * 0.72 + (rnd() - 0.5) * rough;
        if (rnd() < 0.05) off += (rnd() - 0.5) * rough * 4;
        const d = off * Math.min(1, 4 * t, 4 * (1 - t));
        points.push([mix(x0, x, t) - (y - y0) / length * d, mix(y0, y, t) + (x - x0) / length * d]);
      }
      points.push([x, y]);
    }
    function fill(g, points, color) {
      g.beginPath();
      for (const [x, y] of points) g.lineTo(x, y);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    }
    // A sliver left by a nearly dry brush.
    function sliver(g, x, y, angle, length, width, color, rnd) {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const at = (t, d) => [x + dx * t * length - dy * d, y + dy * t * length + dx * d];
      fill(g, [at(0, 0), at(0.2 + rnd() * 0.2, width * rnd()), at(0.6 + rnd() * 0.2, width * (0.3 + rnd() * 0.7)),
        at(1, 0), at(0.5 + rnd() * 0.3, -width * rnd() * 0.6)], color);
    }

    // The line a crack follows: long straight runs, sudden short jogs, and a heading it keeps
    // returning to. Every point has the share t of the length and the direction there.
    function route(x0, y0, x1, y1, rnd) {
      const length = Math.hypot(x1 - x0, y1 - y0);
      const nx = -(y1 - y0) / length;
      const ny = (x1 - x0) / length;
      const line = [];
      const add = (t, offset) => {
        const off = offset * Math.min(1, t * 4); // It leaves straight.
        line.push({ t, x: mix(x0, x1, t) + nx * off, y: mix(y0, y1, t) + ny * off });
      };
      add(0, 0);
      let t = 0;
      let off = 0;
      while (t < 0.86) {
        if (rnd() < 0.32) {
          t += (6 + rnd() * 12) * u / length;
          off += (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 16) * u;
        } else {
          t += (45 + rnd() * 130) * u / length;
          off = off * 0.7 + (rnd() - 0.5) * 40 * u;
        }
        if (t < 0.88) add(t, off);
      }
      add(1, 0);
      line.forEach((p, i) => {
        const a = line[Math.max(0, i - 1)];
        const b = line[Math.min(line.length - 1, i + 1)];
        p.angle = Math.atan2(b.y - a.y, b.x - a.x);
      });
      return { line, length };
    }
    // One edge of a crack: `offset(point, i)` is the distance from its line.
    function edge(line, offset, rough, rnd) {
      const at = (p, i) => {
        const d = offset(p, i);
        return [p.x - Math.sin(p.angle) * d, p.y + Math.cos(p.angle) * d];
      };
      const points = [at(line[0], 0)];
      for (let i = 1; i < line.length; i++) tear(points, ...at(line[i], i), rough, rnd);
      return points;
    }
    function planCrack(spec, path) {
      const rnd = seeded(spec.seed * 7919);
      const { line } = path;
      for (const p of line) {
        // Wide at the root and tapering, but never evenly.
        const open = Math.max(0, 1 - p.t / Math.max(spec.red, 0.01));
        p.left = spec.w * u * 0.5 * open ** 0.75 * (0.45 + rnd() * 1.1);
        p.right = spec.w * u * 0.5 * open ** 0.75 * (0.45 + rnd() * 1.1);
        const heavy = rnd() < 0.4 ? 0.6 + rnd() * 0.7 : rnd() * 0.2;
        p.slab = (spec.slab * heavy * (1 - p.t * 0.6) + 1) * u * Math.min(1, (1 - p.t) * 5);
      }
      return { ...spec, ...path };
    }
    // The red inside a crack, down to a point at share `end` of its length (beyond 1 it is
    // still open where it leaves the page).
    function paintRed(g, { line, seed }, end, color) {
      const rnd = seeded(seed * 7307);
      const last = Math.min(end, 1);
      const next = line.findIndex(p => p.t >= last);
      const a = line[next - 1];
      const b = line[next];
      const t = (last - a.t) / (b.t - a.t);
      const narrow = p => Math.max(0, 1 - Math.max(0, p.t) / end) ** 0.3;
      const open = [...line.slice(0, next), { ...a, x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), t: last }];
      const right = edge(open, p => p.right * narrow(p), 1.5 * u, rnd);
      fill(g, [...edge(open, p => -p.left * narrow(p), 1.5 * u, rnd), ...right.reverse()], color);
    }
    // The ink on one side of it: how thick the sheet is where it broke.
    function paintEdge(g, crack) {
      const { line, side } = crack;
      const rnd = seeded(crack.seed * 104729);
      const thin = 0.9 * u;
      const lit = edge(line, p => -side * ((side > 0 ? p.left : p.right) + Math.min(thin, p.slab)), 1.4 * u, rnd);
      const shaded = edge(line, p => side * ((side > 0 ? p.right : p.left) + p.slab), 2.4 * u, rnd);
      const ink = [...lit, ...shaded.reverse()];
      // Torn paper shows bare along the lifted side: an uneven lip that often vanishes, and
      // there the ink of the break runs into the ink of the lettering.
      const torn = wander(crack.seed * 31);
      const lip = [];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (4 * u));
        for (let k = 0; k < steps; k++) {
          const p = k / steps;
          const bare = Math.max(0, torn(lip.length / 7) * 15 - 5.5) * (0.6 + rnd() * 0.5) * u;
          const reach = side * (mix(side > 0 ? a.right : a.left, side > 0 ? b.right : b.left, p) + mix(a.slab, b.slab, p) + bare);
          const angle = mix(a.angle, b.angle, p);
          lip.push([mix(a.x, b.x, p) - Math.sin(angle) * reach, mix(a.y, b.y, p) + Math.cos(angle) * reach]);
        }
      }
      fill(g, [...lip, ...line.map(p => [p.x, p.y]).reverse()], c.paper);
      fill(g, ink, c.ink);
      // Where the edge is heavy the brush drags out in a few dry hairs.
      for (const p of line) {
        if (p.slab < crack.slab * 0.42 * u || p.t < 0) continue;
        const reach = side * ((side > 0 ? p.right : p.left) + p.slab);
        for (let i = 0; i < 6; i++) {
          const d = reach + side * (rnd() * 7 - 2.5) * u;
          const along = (rnd() - 0.4) * 46 * u;
          sliver(g, p.x - Math.sin(p.angle) * d + Math.cos(p.angle) * along, p.y + Math.cos(p.angle) * d + Math.sin(p.angle) * along,
            p.angle + (rnd() - 0.5) * 0.12, (10 + rnd() * 34) * u, (0.6 + rnd() * 1.5) * u, i % 3 ? c.ink : c.paper, rnd);
        }
      }
    }

    // The hole: between two cracks its rim is pulled in towards the emblem.
    function rim(cracks, extra, rnd) {
      const points = [];
      cracks.forEach((crack, i) => {
        const next = cracks[(i + 1) % cracks.length];
        const from = crack.angle + crack.line[1].right / crack.out;
        let to = next.angle - next.line[1].left / next.out;
        if (to < from) to += TAU;
        // The sheet gave way furthest towards the corner of the page.
        const lean = 0.13 * (1 + Math.cos((from + to) / 2 + 0.7));
        const valley = hit.r * (1.12 + 0.08 * crack.dent + lean);
        const steps = Math.max(4, Math.round((to - from) * 4));
        for (let k = 0; k <= steps; k++) {
          const t = clamp((k + (k % steps ? (rnd() - 0.5) * 0.7 : 0)) / steps);
          const end = t < 0.5 ? crack.out : next.out;
          const bump = k % steps ? (rnd() - 0.4) * 30 * u : 0;
          // Points crowd towards the cracks, which makes the long thin flare at their roots.
          const e = 2 * t - 1;
          const radius = mix(valley, end, Math.abs(e) ** 3.2) + bump * (1 - Math.abs(e)) ;
          const angle = mix(from, to, 0.5 + Math.sign(e) * 0.5 * (1 - (1 - Math.abs(e)) ** 1.5));
          const reach = radius + extra(angle, k);
          const x = hit.x + Math.cos(angle) * reach;
          const y = hit.y + Math.sin(angle) * reach;
          if (points.length) tear(points, x, y, 1.7 * u, rnd);
          else points.push([x, y]);
        }
      });
      return points;
    }

    // Where a crack leaves the page. The one that breaks the lettering is aimed at a letter
    // that stays readable when it is cut across, at any size of window.
    function aim({ to, through }) {
      if (to) return [to[0] * W, to[1] * H];
      const x = type.x + (advance('MS', 0) + GLYPHS[through][0] * (place.caption ? 0.5 : 0.1)) * type.size / 100;
      const y = type.y + type.size * 0.4;
      const far = (H * 1.12 - hit.y) / (y - hit.y);
      return [mix(hit.x, x, far), H * 1.12];
    }

    function plan() {
      const cracks = CRACKS.map(spec => {
        const rnd = seeded(spec.seed);
        const [x, y] = aim(spec);
        const out = hit.r * spec.out;
        const angle = Math.atan2(y - hit.y, x - hit.x);
        // Small lettering would not survive the full width.
        const w = spec.through && !place.caption ? spec.w * 0.55 : spec.w;
        const crack = planCrack({ ...spec, w }, route(hit.x + Math.cos(angle) * out, hit.y + Math.sin(angle) * out, x, y, rnd));
        // The root reaches in under the rim, so the two join without a seam.
        crack.line.unshift({ ...crack.line[0], t: -0.01, angle, x: hit.x + Math.cos(angle) * out * 0.8, y: hit.y + Math.sin(angle) * out * 0.8 });
        return { ...crack, angle, out, dent: rnd() };
      });
      const sides = BRANCHES.map(spec => {
        const parent = cracks[spec.on];
        const start = parent.line.find(p => p.t >= spec.at) || parent.line.at(-2);
        const angle = parent.angle + spec.turn;
        const long = spec.long * parent.length;
        return planCrack(spec, route(start.x, start.y, start.x + Math.cos(angle) * long, start.y + Math.sin(angle) * long, seeded(spec.seed)));
      });
      // One that never opened comes out from behind the search box.
      const box = SearcherSkins.searchBox();
      const start = box.left + 24;
      const hair = planCrack({ w: 0, slab: 7, red: 0, side: -1, seed: 211 }, route(start, box.top + 28 * u, start * 0.18, box.top + H * 0.11, seeded(151)));
      return { cracks, fine: [hair, ...sides] };
    }

    function layer(x, y, w, h, paint) {
      const ratio = devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w * ratio));
      canvas.height = Math.max(1, Math.ceil(h * ratio));
      const g = canvas.getContext('2d');
      g.scale(ratio, ratio);
      g.translate(-x, -y);
      paint(g);
      return canvas;
    }

    // Fibre and grain of the sheet, one tile for paper and ink alike.
    const grain = (() => {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 320;
      const g = tile.getContext('2d');
      const data = g.createImageData(320, 320);
      const rnd = seeded(8191);
      for (let i = 0; i < 320 * 320; i++) {
        const weave = (i % 320 + Math.floor(i / 320)) % 4 < 2 ? 4 : 0;
        const light = rnd() < 0.5;
        data.data.fill(light ? 255 : 0, i * 4, i * 4 + 3);
        data.data[i * 4 + 3] = rnd() * 14 + weave;
      }
      g.putImageData(data, 0, 0);
      return tile;
    })();
    function addGrain(g) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = g.createPattern(grain, 'repeat');
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      g.restore();
    }

    function paintPaper(g) {
      g.fillStyle = c.paper;
      g.fillRect(0, 0, W, H);
    }
    // Scratches from handling: a few passes, each some near-parallel lines that skip. They
    // cross paper and lettering alike.
    function paintScratches(g) {
      const rnd = seeded(83);
      g.strokeStyle = c.scratch;
      for (const [px, py, turn, count] of [[0.03, 0.27, -0.42, 3], [0.1, 0.97, -0.3, 4], [0.45, 0.93, -0.5, 3], [0.8, 0.95, -0.36, 3]]) {
        for (let i = 0; i < count; i++) {
          const x = px * W + (rnd() - 0.5) * 0.08 * W;
          const y = py * H + (rnd() - 0.5) * 0.08 * W;
          const angle = turn + (rnd() - 0.5) * 0.1;
          const long = mix(0.06, 0.3, rnd() ** 1.5) * W;
          g.lineWidth = mix(0.35, 1.1, rnd() ** 2) * u;
          g.setLineDash(Array.from({ length: 10 }, (_, k) => (k % 2 ? mix(1, 22, rnd() ** 2) : mix(2, 90, rnd() ** 2)) * u));
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(angle) * long, y + Math.sin(angle) * long);
          g.stroke();
        }
      }
      g.setLineDash([]);
    }

    // One pull of a marker from left to right: wet and closed, then single bristles that
    // touch down for shorter and shorter stretches. It rises a little on the way.
    function pull(g, x, y, wet, length, height, seed) {
      const rnd = seeded(seed);
      const edge = wander(seed + 2);
      const hairs = Math.ceil(height / (1.25 * u));
      g.fillStyle = c.marker;
      for (let i = 0; i < hairs; i++) {
        const v = i / (hairs - 1);
        const top = y + v * height;
        const thick = height / hairs * 1.4;
        const wave = t => (edge(t * 7 + v * 1.2 + 80) - 0.5) * height * 0.1 - t * height * 0.16;
        const hair = (from, to) => {
          g.beginPath();
          for (let k = 0; k <= 12; k++) { const t = mix(from, to, k / 12); g.lineTo(x + length * t, top + wave(t)); }
          for (let k = 12; k >= 0; k--) { const t = mix(from, to, k / 12); g.lineTo(x + length * t, top + wave(t) + thick * mix(1, 0.8, t)); }
          g.fill();
        };
        const dryAt = (wet + edge(i / 3 + 30) * (length - wet) * 0.55) / length;
        hair(0, dryAt);
        for (let t = dryAt + rnd() * 0.02; t < 1;) {
          const dry = clamp((t * length - wet) / (length - wet));
          const run = mix(0.1, 0.015, dry) * rnd();
          if (rnd() > dry * 0.75) hair(t, Math.min(1.02, t + run));
          t += run + mix(0.002, 0.03, dry) * rnd();
        }
      }
    }
    // The stroke starts beyond the page; a second, shorter one goes over its beginning.
    function paintMarker(g) {
      const { x, y, size } = place;
      const long = x + measure('VALENCIA') * size;
      pull(g, -10, y - size * 0.1, long + size * 0.2, long + size * 2.1, size * 1.4, 311);
      pull(g, -10, y + size * 0.8, long * 0.42, long * 0.62, size * 0.72, 677);
    }
    function paintType(g) {
      g.fillStyle = c.type;
      set(g, 'MSI27', type);
      if (!place.caption) return;
      const small = Math.max(10, Math.round(11 * u));
      g.font = `${small}px ${MONO}`;
      g.textBaseline = 'top';
      ['MID-SEASON', 'INVITATIONAL'].forEach((text, i) => g.fillText(text, place.x, place.y + (i * 1.15 - 4.4) * small));
    }
    function paintPlace(g) {
      paintMarker(g);
      g.fillStyle = c['on-marker'];
      set(g, 'VALENCIA', place);
    }

    // The lettering as the two pieces of the sheet carry it: the lower one has slid along the break.
    function paintSplitType(g, cracks) {
      const line = [[hit.x, hit.y], ...cracks[BREAK].line.map(p => [p.x, p.y])];
      const pieces = [
        [[...line, [-W, H * 2], [-W, -H], [hit.x, -H]], 0, 0, 0],
        [[...line, [W * 2, H * 2], [W * 2, -H], [hit.x, -H]], 25, -20, 0.014],
      ];
      for (const [outline, dx, dy, turn] of pieces) {
        g.save();
        g.beginPath();
        for (const [x, y] of outline) g.lineTo(x, y);
        g.clip();
        g.translate(type.x + dx * u, H + dy * u);
        g.rotate(turn);
        g.translate(-type.x, -H);
        paintType(g);
        g.restore();
      }
    }

    // Loose bits next to the search box or the skin button would look like dirt on them.
    function clear(x, y) {
      const { left, top, right, bottom } = SearcherSkins.searchBox();
      if (x > W - 70 && y > H - 70) return false;
      return x < left - 40 || x > right + 40 || y < top - 130 || y > bottom + 40;
    }
    // Debris: dense at the rim, thinning with distance, most of it along the two big cracks.
    function paintDebris(g) {
      const rnd = seeded(919);
      for (let i = 0; i < 34; i++) {
        const angle = [2.6, 2.6, 3.45, 4.5, 1.7][i % 5] + (rnd() + rnd() - 1) * 0.55;
        const far = rnd() ** 2.6;
        const radius = hit.r * (1.25 + far * 1.7);
        const size = (1 - far * 0.7) * (2.2 + rnd() ** 3 * 9) * u;
        const x = hit.x + Math.cos(angle) * radius;
        const y = hit.y + Math.sin(angle) * radius;
        const turn = angle + (rnd() - 0.5) * 0.5;
        const long = size * (1.5 + rnd() * 2.5);
        if (clear(x, y)) sliver(g, x, y, turn, long, size, i % 6 ? c.ink : c.crack, rnd);
      }
    }

    // Pieces of the sheet that broke off and still lie in the hole: three shards.
    function paintChips(g) {
      const rnd = seeded(1609);
      for (const [angle, far, size] of [[3.72, 1.3, 27], [2.05, 1.24, 22], [5.05, 1.36, 34]]) {
        const x = hit.x + Math.cos(angle) * hit.r * far;
        const y = hit.y + Math.sin(angle) * hit.r * far;
        const outline = [];
        for (const [turn, reach] of [[0.1, 1.15], [1.7, 0.42], [3, 0.95], [4.1, 0.6], [5.2, 0.5]]) {
          const a = angle + 1.35 + turn + (rnd() - 0.5) * 0.4;
          const d = size * reach * (0.8 + rnd() * 0.4) * u;
          const point = [x + Math.cos(a) * d, y + Math.sin(a) * d];
          if (outline.length) tear(outline, ...point, 1.2 * u, rnd);
          else outline.push(point);
        }
        fill(g, outline.map(([px, py]) => [px + size * 0.1 * u, py + size * 0.24 * u]), c.shard);
        fill(g, outline, c.paper);
      }
    }

    function paintStruck(g) {
      const { cracks, fine } = plan();
      paintPaper(g);
      paintPlace(g);
      paintSplitType(g, cracks);
      paintScratches(g);
      paintDebris(g);
      const all = [...fine, ...cracks];
      for (const crack of all) paintEdge(g, crack);
      // The broken edge of the hole is seen from one side only, in uneven slabs.
      const thick = wander(4099);
      const slab = (angle, k) => (1 + 30 * clamp(Math.cos(angle - 2) * 1.4) * thick(angle * 3 + k * 0.6) ** 1.5) * u;
      fill(g, rim(cracks, slab, seeded(577)), c.ink);
      for (const crack of all) if (crack.red) paintRed(g, crack, crack.red, c.crack);
      // The fresh red of the hole runs a little way into the cracks.
      cracks.forEach(crack => paintRed(g, crack, crack.red * (0.2 + 0.25 * crack.dent), c.core));
      fill(g, rim(cracks, () => 0, seeded(577)), c.core);
      paintChips(g);
      addGrain(g);
      planLife(cracks, fine);
    }

    function planLife(cracks, fine) {
      const rnd = seeded(367);
      // From the hit along each crack: [distance, direction] of its bends.
      fronts = cracks.map(({ angle, line }, i) => ({
        angle,
        pace: 1.1 + (i * 5 % 4) * 0.3,
        bends: line.map(({ x, y }) => [Math.hypot(x - hit.x, y - hit.y), Math.atan2(y - hit.y, x - hit.x)]),
      }));
      creeps = fine.filter(crack => crack.creep).map(({ line }) => {
        const p = line.at(-1);
        const long = (50 + rnd() * 40) * u;
        const bend = p.angle + (rnd() - 0.5) * 0.5;
        const middle = { x: p.x + Math.cos(p.angle) * long * 0.4, y: p.y + Math.sin(p.angle) * long * 0.4, angle: bend };
        const way = [p, middle, { x: middle.x + Math.cos(bend) * long * 0.6, y: middle.y + Math.sin(bend) * long * 0.6, angle: bend }];
        return {
          points: edge(way, () => 0, 1.8 * u, rnd).map(([x, y]) => [x, y, 0.4 + rnd(), 0.2 + rnd() * 0.5]),
          nx: -Math.sin(p.angle) * 1.7 * u,
          ny: Math.cos(p.angle) * 1.7 * u,
          pace: 5 + rnd() * 3,
        };
      });
      specks = Array.from({ length: 9 }, (_, i) => ({ angle: [2.6, 4.3, 1.7][i % 3] + (rnd() - 0.5) * 0.8, size: (1 + rnd() * 2) * u, life: 16 + rnd() * 14, offset: rnd() * 28, reach: 0.4 + rnd() * 1.2, turn: rnd() * 6 }));
    }

    function paint() {
      layout();
      const half = hit.r / RING;
      layers = {
        whole: layer(0, 0, W, H, g => { paintPaper(g); paintPlace(g); paintType(g); paintScratches(g); addGrain(g); }),
        struck: layer(0, 0, W, H, paintStruck),
        disc: layer(-half, -half, half * 2, half * 2, g => {
          g.fillStyle = c.disc;
          g.arc(0, 0, hit.r * DISC, 0, TAU);
          g.fill();
          g.globalCompositeOperation = 'source-atop';
          addGrain(g);
        }),
        icon: null,
      };
    }
    function tintIcon() {
      const half = hit.r / RING;
      layers.icon = layer(-half, -half, half * 2, half * 2, g => {
        g.imageSmoothingQuality = 'high';
        g.drawImage(icon, -half, -half, half * 2, half * 2);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = c.emblem;
        g.fillRect(-half, -half, half * 2, half * 2);
        g.globalCompositeOperation = 'source-atop';
        addGrain(g);
      });
    }

    function drawLife(ctx) {
      ctx.fillStyle = c.ink;
      for (const { points, nx, ny, pace } of creeps) {
        // Stick and slip: it holds, then gives way, each time a little less. In the end only
        // the tip still works to and fro.
        const slip = Math.floor(clock / 2.4) + clamp((clock / 2.4 % 1) * 6);
        const front = (1 - Math.exp(-slip / pace)) * (0.98 + 0.02 * Math.sin(clock * 0.7 + pace));
        const last = front * (points.length - 1);
        const n = Math.floor(last);
        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
          const [x, y, left] = points[i];
          const w = left * (1 - i / (last + 1));
          ctx.lineTo(x + nx * w, y + ny * w);
        }
        const [a, b] = [points[n], points[Math.min(n + 1, points.length - 1)]];
        ctx.lineTo(mix(a[0], b[0], last - n), mix(a[1], b[1], last - n));
        for (let i = n; i >= 0; i--) {
          const [x, y, , right] = points[i];
          const w = right * (1 - i / (last + 1));
          ctx.lineTo(x - nx * w, y - ny * w);
        }
        ctx.fill();
      }
      for (const { angle, size, life, offset, reach, turn } of specks) {
        const age = ((clock + offset) % life) / life;
        const radius = hit.r * (1.2 + reach * (1 - (1 - age) ** 2));
        const spin = turn + age * 1.5;
        const x = hit.x + Math.cos(angle) * radius;
        const y = hit.y + Math.sin(angle) * radius;
        ctx.globalAlpha = clamp(age * 8) * clamp((1 - age) * 3);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(spin) * size, y + Math.sin(spin) * size);
        ctx.lineTo(x + Math.cos(spin + 2.4) * size * 0.8, y + Math.sin(spin + 2.4) * size * 0.8);
        ctx.lineTo(x + Math.cos(spin + 3.6) * size, y + Math.sin(spin + 3.6) * size);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // How far the break has come: a spike along every crack, each at its own pace, while the
    // sheet between them still holds.
    function clipToBreak(ctx, progress) {
      const reach = Math.hypot(W, H) * 1.35;
      const at = (angle, radius) => ctx.lineTo(hit.x + Math.cos(angle) * radius, hit.y + Math.sin(angle) * radius);
      const hold = hit.r * 0.9 + reach * progress ** 3.2;
      ctx.beginPath();
      fronts.forEach(({ angle, pace, bends }, i) => {
        const front = Math.max(hold, hit.r + reach * progress ** pace);
        const heading = radius => (bends.find(([far]) => far >= radius) || bends.at(-1))[1];
        for (const [share, turn] of [[0.55, -0.1], [0.8, -0.05], [1, 0], [0.8, 0.05], [0.55, 0.1]]) {
          const radius = Math.max(hold, front * share);
          at(heading(radius) + turn, radius);
        }
        const next = i + 1 < fronts.length ? fronts[i + 1].angle : fronts[0].angle + TAU;
        at((angle + (next < angle ? next + TAU : next)) / 2, hold);
      });
      ctx.clip();
    }

    function render(ctx, t, dt) {
      context = ctx;
      clock += dt;
      if (settleAt && performance.now() >= settleAt) {
        settleAt = 0;
        layers = null;
      }
      if (!layers) paint();
      if (icon && !layers.icon) tintIcon();
      if (icon) shown = still.matches ? 1 : Math.min(1, shown + dt / 0.2);
      const progress = opened();
      ctx.save();
      ctx.scale(innerWidth / W, innerHeight / H);
      if (progress < 1) {
        ctx.drawImage(layers.whole, 0, 0, W, H);
        ctx.save();
        clipToBreak(ctx, clamp((progress - LANDED) / (1 - LANDED)));
        ctx.drawImage(layers.struck, 0, 0, W, H);
        ctx.restore();
      } else {
        ctx.drawImage(layers.struck, 0, 0, W, H);
        drawLife(ctx);
      }
      // The emblem comes down on the page and stops dead; only then does the sheet break.
      const half = hit.r / RING * mix(1.3, 1, clamp(progress / LANDED));
      ctx.drawImage(layers.disc, hit.x - half, hit.y - half, half * 2, half * 2);
      ctx.globalAlpha = shown;
      if (layers.icon) ctx.drawImage(layers.icon, hit.x - half, hit.y - half, half * 2, half * 2);
      ctx.restore();
    }

    let mounted = true;
    const image = new Image();
    image.onload = () => {
      if (!mounted) return;
      icon = image;
      // Without motion there is no next frame to show it in.
      if (still.matches && context) {
        context.clearRect(0, 0, innerWidth, innerHeight);
        render(context, 0, 0);
      }
    };
    image.src = 'icons/msi.png';

    const stop = SearcherSkins.canvasLayer({ fps: 60, resize, colors: readColors, draw: render });
    return () => {
      mounted = false;
      stop();
    };
  },
});
