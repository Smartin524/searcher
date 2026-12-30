"use strict";

// High summer by the sea, as a 1980s airbrushed record sleeve: flat planes of saturated color,
// smooth sprayed gradients and shadows cut with a knife. Light mode is blazing noon under a huge
// cumulonimbus, dark mode a magenta dusk with a glowing pool and quiet fireworks.
//
// The terrace is a small 3D model in metres (x right, y up, z away) seen in one-point perspective
// through project(). Shadows are the same points moved along the sunlight by cast(), so they fall
// truly on wall and floor. Everything still is cached; each frame moves the cached palm fronds
// and their shadows, and redraws the light in the water, the glints and the fireworks.
SearcherSkins.define('summer', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    // Seeded, so a repaint gives the same picture.
    const seeded = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
    const hash = n => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

    const EYE = 2.9;                         // Eye height above the terrace.
    const FOCAL = 560;                       // Pixels per metre at one metre, before scaling.
    const WALL = -6.5;                       // The house front.
    const HOUSE = { near: 2.5, far: 9, top: 6.1 };
    const POOL = { left: -3.6, right: 3.1, near: 2, far: 18, water: -0.16 };

    let W = 0;
    let H = 0;
    let s = 1;                               // Pixels per design pixel (the design is 1440 x 820).
    let vx = 0;                              // Vanishing point.
    let horizon = 0;
    let box = null;                          // The search box.
    let side = 0;                            // Width of the column beside it.
    let roomy = true;
    let glow = 0;                            // Where the light lies on the sea.
    let night = false;
    let sun = [0.75, 0.25];                  // How far a shadow moves left and away per metre of height.
    let c = {};
    let art = null;                          // Cached paint, or null when it needs repainting.
    let pending = null;                      // A new window size that has not been laid out yet.
    let glints = [];                         // On the sea.
    let ripples = [];                        // On the pool.
    let clock = 0;

    /* ---------- Camera and light ---------- */

    const project = ([x, y, z]) => [vx + x * FOCAL * s / z, horizon - (y - EYE) * FOCAL * s / z];
    // Where the shadow of a point falls: on the house front (or a wall at another x), or else on
    // the terrace (or a floor at another height).
    function cast([x, y, z], wall = WALL, floor = 0) {
      const reach = z < HOUSE.far + 2 ? Math.max(0, (x - wall) / sun[0]) : Infinity;
      const drop = Math.min(y - floor, reach);
      return [x - drop * sun[0], y - drop, z + drop * sun[1]];
    }

    /* ---------- Paint helpers ---------- */

    function sheet(width, height, paint, x = 0, y = 0) {
      const ratio = devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      // A hidden window can be 0 px wide, and an empty canvas cannot be drawn.
      canvas.width = Math.max(1, Math.ceil(width * ratio));
      canvas.height = Math.max(1, Math.ceil(height * ratio));
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.translate(-x, -y);
      ctx.lineJoin = 'round';
      paint(ctx);
      return { canvas, x, y, width: canvas.width / ratio, height: canvas.height / ratio };
    }
    const stamp = (ctx, layer, dx = 0, dy = 0) => ctx.drawImage(layer.canvas, layer.x + dx, layer.y + dy, layer.width, layer.height);
    const fade = (hex, alpha) => hex + Math.round(clamp(alpha) * 255).toString(16).padStart(2, '0');
    function mix(a, b, t) {
      const [p, q] = [a, b].map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
      return `#${p.map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join('')}`;
    }
    function gradient(ctx, x0, y0, x1, y1, stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach(([at, color]) => fill.addColorStop(at, color));
      return fill;
    }
    function outline(points, path = new Path2D()) {
      points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      path.closePath();
      return path;
    }
    // A flat plane given by its corners in metres.
    function plane(ctx, corners, fill) {
      ctx.fillStyle = fill;
      ctx.fill(outline(corners.map(project)));
    }
    // A soft spray of paint.
    function spray(ctx, x, y, radius, color, alpha) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
      [[0, 1], [0.25, 0.62], [0.55, 0.2], [0.8, 0.04], [1, 0]].forEach(([at, k]) => fill.addColorStop(at, fade(color, alpha * k)));
      ctx.fillStyle = fill;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    // Fine print grain over whatever is already on the sheet.
    function grain(ctx, x, y, width, height, alpha) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ctx.createPattern(art.grain, 'repeat');
      ctx.fillRect(x, y, width, height);
      ctx.restore();
    }
    function paintGrain() {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 192;
      const ctx = canvas.getContext('2d');
      const data = ctx.createImageData(192, 192);
      const random = seeded(3);
      for (let i = 0; i < data.data.length; i += 4) {
        const v = random() + random() - 1;
        data.data.fill(v > 0 ? 255 : 0, i, i + 3);
        data.data[i + 3] = Math.abs(v) * 255;
      }
      ctx.putImageData(data, 0, 0);
      return canvas;
    }

    /* ---------- Sky, cloud, sea ---------- */

    function paintSky(ctx) {
      ctx.fillStyle = gradient(ctx, 0, 0, 0, horizon, night
        ? [[0, c['sky-top']], [0.36, c['sky-high']], [0.8, c['sky-low']], [1, c['sky-horizon']]]
        : [[0, c['sky-top']], [0.38, c['sky-high']], [0.8, c['sky-low']], [1, c['sky-horizon']]]);
      ctx.fillRect(0, 0, W, H);
      if (night) spray(ctx, glow, horizon, 420 * s, c['sky-horizon'], 0.55);
      grain(ctx, 0, 0, W, H, 0.035);
    }

    // The thundercloud, laid out by hand: masses from back to front, each a few heads
    // [x, y, radius, turn], where turn is how far the head is turned away from the light;
    // without one it lies in the shade altogether.
    const MASSES = [
      [[8, -372, 40], [118, -372, 40, 0.2], [66, -402, 50, 0.45]],
      [[352, -74, 40, 0.6], [292, -124, 58, 0.5], [214, -176, 74, 0.45]],
      [[-58, -238, 66], [126, -258, 78, 0.5], [32, -288, 102, 0.62]],
      [[-4, -150, 62], [182, -96, 64, 0.62], [98, -138, 92, 0.72]],
      [[-142, -62, 52], [-28, -74, 58, 1.05], [-88, -122, 72, 0.95]],
      [[388, -26, 24, 0.7], [330, -42, 36, 0.7], [262, -54, 52, 0.7]],
      [[-10, -30, 34], [112, -34, 36, 0.8], [50, -48, 48, 0.85]],
    ];
    const BASE = -20;                        // Its flat underside.
    function paintCloud(ctx, scale) {
      const random = seeded(29);
      // Noon light comes from above, dusk light from low on the right.
      const [lx, ly] = night ? [0.9, -0.44] : [0.66, -0.75];
      const sunward = Math.atan2(ly, lx);
      // Small heads of very different sizes along one side of a big one.
      const beads = ([x, y, r], middle, reach, count) => Array.from({ length: count }, (_, i) => {
        const a = middle + lerp(-reach, reach, (i + 0.2 + random() * 0.6) / count);
        const small = r * lerp(0.13, 0.46, random() ** 1.7);
        return [x + Math.cos(a) * (r - small * 0.45), y + Math.sin(a) * (r - small * 0.45), small];
      });
      const shape = heads => {
        const path = new Path2D();
        for (const [x, y, r] of heads) {
          path.moveTo(x + r, y);
          path.arc(x, y, r, 0, TAU);
        }
        return path;
      };
      const blur = scale * (devicePixelRatio || 1); // Canvas shadows ignore the transform.
      ctx.beginPath();
      ctx.rect(-400, -470, 880, 470 + BASE);
      ctx.clip();
      const shade = gradient(ctx, 0, -450, 0, 0, [[0, c['cloud-shade']], [0.55, mix(c['cloud-shade'], c['cloud-deep'], 0.7)], [1, c['cloud-shade']]]);
      ctx.fillStyle = shade;
      ctx.fillRect(-164, -62, 560, 62);
      for (const heads of MASSES) {
        const crowds = heads.map(head => beads(head, sunward - 0.3, 1.5, 6));
        ctx.save();
        // Shade sprayed on whatever stands behind the mass.
        ctx.globalCompositeOperation = 'source-atop';
        ctx.shadowColor = fade(c['cloud-deep'], 0.8);
        ctx.shadowBlur = 40 * blur;
        ctx.shadowOffsetX = -lx * 12 * blur;
        ctx.fill(shape([...heads, ...crowds.flat()]));
        ctx.restore();
        heads.forEach((head, i) => {
          const [x, y, r, turn] = head;
          const whole = shape([head, ...crowds[i]]);
          ctx.fillStyle = shade;
          ctx.fill(whole);
          if (!turn) return;
          // The same head moved towards the light, with a knobbly edge of its own, is what the sun reaches.
          const [mx, my, mr] = [x + lx * r * turn, y + ly * r * turn, r * 0.98];
          ctx.save();
          ctx.clip(whole);
          ctx.fillStyle = gradient(ctx, x + lx * r, y + ly * r, mx - lx * mr, my - ly * mr,
            [[0, c['cloud-lit']], [0.35, c['cloud-lit']], [0.72, c.cloud], [1, mix(c.cloud, c['cloud-shade'], 0.6)]]);
          ctx.fill(shape([[mx, my, mr], ...crowds[i].filter(([bx, by]) => (bx - x) * lx + (by - y) * ly > r * 0.3), ...beads([mx, my, mr], sunward + Math.PI, 1.35, 6)]));
          ctx.restore();
        });
      }
      // The heads sink into the shaded underside, with warm haze towards the horizon.
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = gradient(ctx, 0, BASE - 46, 0, BASE, [[0, fade(c['cloud-shade'], 0)], [1, c['cloud-shade']]]);
      ctx.fillRect(-400, BASE - 46, 880, 46);
      ctx.fillStyle = gradient(ctx, 0, -170, 0, BASE, [[0, fade(c['cloud-warm'], 0)], [1, fade(c['cloud-warm'], night ? 0.35 : 0.6)]]);
      ctx.fillRect(-400, -170, 880, 170);
    }

    function paintSea(ctx) {
      const depth = 110 * s;
      ctx.fillStyle = gradient(ctx, 0, horizon, 0, horizon + depth, [[0, c['sea-far']], [0.45, c.sea], [1, c['sea-near']]]);
      ctx.fillRect(0, horizon, W, H - horizon);
      if (night) {
        ctx.save();
        ctx.translate(glow, horizon);
        ctx.scale(1, 0.3);
        spray(ctx, 0, 0, 340 * s, c['sky-horizon'], 0.75);
        ctx.restore();
      }
      // Long flat swells, each one plane of color.
      const random = seeded(8);
      for (let i = 0; i < 34; i++) {
        const v = random() ** 1.6;
        const [x, y, w] = [random() * W, horizon + 3 * s + v * depth, lerp(60, 300, random()) * s * (0.4 + v)];
        lens(ctx, x, y, w, (0.7 + v * 2.2) * s, fade(i % 3 ? c['sea-far'] : c['sea-near'], 0.55));
      }
      ctx.fillStyle = fade(c['sky-horizon'], 0.8);
      ctx.fillRect(0, horizon - 0.5, W, Math.max(1, 1.1 * s));
      grain(ctx, 0, horizon, W, H - horizon, 0.03);
    }
    // A thin horizontal sliver, pointed at both ends.
    function lens(ctx, x, y, w, h, fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y);
      ctx.quadraticCurveTo(x, y - h, x + w / 2, y);
      ctx.quadraticCurveTo(x, y + h, x - w / 2, y);
      ctx.fill();
    }

    /* ---------- The terrace and the house ---------- */

    // Openings in the house front: z from, z to, bottom, top.
    const DOORS = [5.35, 8.3, 0.05, 2.45];
    const WINDOW = [6.95, 7.8, 3.7, 4.95];
    const onWall = (z0, z1, y0, y1, x = WALL) => [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]];

    function paintDeck(ctx) {
      const { left, right, far, near, water } = POOL;
      const [, edge] = project([0, 0, far]);
      // The floor, cut off against the sea.
      ctx.fillStyle = gradient(ctx, 0, edge, 0, H, [[0, c['deck-far']], [0.5, c.deck], [1, c.deck]]);
      ctx.fillRect(0, edge, W, H - edge);
      ctx.strokeStyle = c.joint;
      ctx.lineWidth = Math.max(0.8, s);
      ctx.beginPath();
      const line = (a, b) => { ctx.moveTo(...project(a)); ctx.lineTo(...project(b)); };
      for (let z = 4; z < far; z += 2) line([-30, 0, z], [30, 0, z]);
      for (let x = -14; x <= 30; x += 2) line([x + 0.9, 0, near], [x + 0.9, 0, far]);
      ctx.stroke();

      // Coping, then the inside of the pool.
      const rim = 0.42;
      plane(ctx, [[left - rim, 0, near], [left - rim, 0, far], [right + rim, 0, far], [right + rim, 0, near]], c.coping);
      ctx.beginPath();
      line([left - rim, 0, near], [left - rim, 0, far]);
      line([right + rim, 0, near], [right + rim, 0, far]);
      ctx.stroke();
      plane(ctx, [[left, 0, near], [left, 0, far], [left, water, far], [left, water, near]], mix(c.tile, c['pool-light'], night ? 0.2 : 0.45));
      plane(ctx, [[right, 0, near], [right, 0, far], [right, water, far], [right, water, near]], c['pool-shade']);

      if (night) {
        // Lamplight lies on the floor in the shape of each pane.
        for (let i = 0; i < 3; i++) {
          const [a, b] = [i + 0.04, i + 0.96].map(u => lerp(DOORS[0], DOORS[1], u / 3));
          const [skewA, skewB] = [a - 6.8, b - 6.8].map(d => d * 0.28);
          plane(ctx, [[WALL, 0, a], [WALL, 0, b], [WALL + 2.3, 0, b + skewB], [WALL + 2.3, 0, a + skewA]], gradient(ctx, ...project([WALL, 0, 7]), ...project([WALL + 2.3, 0, 7]), [[0, c.lamp], [1, c['lamp-far']]]));
        }
      }
      grain(ctx, 0, 0, W, H, 0.025);
    }
    function paintHouse(ctx) {
      // The low wall that runs on from the house.
      const low = 1.05;
      const from = HOUSE.far;
      const end = POOL.far;
      plane(ctx, [[WALL, 0, from], [WALL, low, from], [WALL, low, end], [WALL, 0, end]], c['wall-far']);
      plane(ctx, [[WALL, low, from], [WALL - 0.35, low, from], [WALL - 0.35, low, end], [WALL, low, end]], c['wall-edge']);

      ctx.strokeStyle = c.joint;
      ctx.lineWidth = Math.max(0.8, s);
      ctx.beginPath();
      ctx.moveTo(...project([WALL, 0, from]));
      ctx.lineTo(...project([WALL, 0, end]));
      ctx.stroke();

      // The house: one bright plane, a deep roof and its shadow.
      const { top } = HOUSE;
      const [x0] = project([WALL, 0, HOUSE.near]);
      const [x1] = project([WALL, 0, HOUSE.far]);
      plane(ctx, onWall(HOUSE.near, HOUSE.far, 0, top), gradient(ctx, Math.max(0, x0), 0, x1, 0, [[0, c.wall], [1, c['wall-far']]]));
      paintOpening(ctx, DOORS, 3);
      paintOpening(ctx, WINDOW, 1);
      const eave = WALL + 0.35;
      const shade = top - 0.35 / sun[0];
      if (!night) plane(ctx, onWall(HOUSE.near, HOUSE.far, shade, top), c.shadow);
      plane(ctx, [[WALL, top, HOUSE.near], [eave, top, HOUSE.near], [eave, top, HOUSE.far + 0.05], [WALL, top, HOUSE.far + 0.05]], c.soffit);
      plane(ctx, onWall(HOUSE.near, HOUSE.far + 0.05, top, top + 0.34, eave), c['wall-edge']);
      grain(ctx, 0, 0, W, H, 0.025);
    }
    function paintOpening(ctx, [z0, z1, y0, y1], panes) {
      const deep = 0.3;
      const back = WALL - deep;
      ctx.save();
      ctx.clip(outline(onWall(z0, z1, y0, y1).map(project)));
      // The far jamb and the head are in shade, the sill catches the sun.
      plane(ctx, onWall(z0, z1, y0, y1), c['shadow-deep']);
      const [, high] = project([back, y1, z0]);
      const [, deepest] = project([back, y0, z0]);
      plane(ctx, onWall(z0, z1, y0, y1, back), gradient(ctx, 0, high, 0, deepest, night ? [[0, c.glass], [0.55, c['glass-light']], [1, c.glass]] : [[0, c.glass], [1, c['glass-light']]]));
      if (night && panes > 1) {
        // A pendant lamp over the room, and a curtain drawn half across.
        const at = (z, y) => project([back, y, z]);
        plane(ctx, onWall(z0, z0 + 0.62, y0, y1, back), fade(c.glass, 0.55));
        const [lx, ly] = at(6.75, 1.72);
        spray(ctx, lx, ly, 74 * s, c.white, 0.35);
        spray(ctx, lx, ly, 46 * s, c['glass-light'], 1);
        ctx.fillStyle = c.frame;
        ctx.fill(outline([at(6.745, 1.9), at(6.745, y1), at(6.755, y1), at(6.755, 1.9)]));
        ctx.fill(outline([at(6.55, 1.72), at(6.68, 1.92), at(6.82, 1.92), at(6.95, 1.72)]));
      }
      if (!night) {
        // Two knife-cut reflections.
        for (const [a, b] of [[0.12, 0.3], [0.36, 0.42]]) {
          const at = (u, v) => [back, lerp(y0, y1, v), lerp(z0, z1, u)];
          plane(ctx, [at(a, 0), at(b, 0), at(b + 0.25, 1), at(a + 0.25, 1)], fade(c.white, 0.28));
        }
      }
      for (let i = 0; i <= panes; i++) {
        const z = lerp(z0, z1, i / panes);
        plane(ctx, onWall(z - 0.045, z + 0.045, y0, y1, back + 0.02), c.frame);
      }
      plane(ctx, [[back, y0, z0], [WALL, y0, z0], [WALL, y0, z1], [back, y0, z1]], c['wall-edge']);
      if (!night) {
        // The near palm's trunk shadow climbs over the sill and on up the glass and frames.
        const { trunk } = art.palms[0].plant;
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = mix(c.shadow, c.white, 0.35);
        ctx.fill(trunkShape(trunk, p => project(cast(p, back))));
      }
      ctx.restore();
    }

    /* ---------- Palms ---------- */

    // Base and crown in metres, the frond length and a seed.
    const PALMS = [
      { base: [-4.75, 0, 6], crown: [-5.45, 6.5, 6.1], bend: 0.5, size: 2.25, fronds: 17, seed: 5 },
      { base: [14.1, 0, 13], crown: [13.5, 8.5, 13], bend: -0.6, size: 3.2, girth: 1.34, fronds: 15, seed: 12 },
    ];
    function growPalm({ base, crown, bend, size, girth = 1, fronds, seed }) {
      const random = seeded(seed);
      const trunk = Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        const p = [0, 1, 2].map(d => lerp(base[d], crown[d], t));
        p[0] += Math.sin(t * Math.PI) * bend;
        return [...p, girth * (lerp(0.145, 0.085, t ** 0.7) + 0.07 * (1 - t) ** 8)];
      });
      const crownFronds = Array.from({ length: fronds }, (_, i) => {
        const u = i / (fronds - 1);
        const heading = i * 2.39996 + random() * 0.35;
        const grow = length => growFrond(crown, heading, lerp(1.25, -0.28, u ** 0.85), length, lerp(1.5, 1.15, u));
        let length = size * lerp(0.82, 1.06, random()) * (u < 0.15 ? 0.8 : 1);
        let frond = grow(length);
        // Beside the search box a frond stays short enough to leave its corner free.
        while (roomy && length > size * 0.4 && crowds(frond)) frond = grow(length *= 0.94);
        return frond;
      });
      return { trunk, crown, fronds: crownFronds.sort((a, b) => b.depth - a.depth) };
    }
    const crowds = frond => frond.blades.some(({ points }) => {
      const [x, y] = project(points[2]);
      return x > box.left - 18 && x < box.right + 18 && y > box.top - 18;
    });
    // A midrib that arches over, with blades hanging from both sides. Returns blade polygons.
    function growFrond(crown, heading, rise, length, droop) {
      const steps = 23;
      const [fx, fz] = [Math.cos(heading), Math.sin(heading)];
      const rib = [[...crown]];
      for (let i = 1; i <= steps; i++) {
        const angle = rise - droop * (i / steps) ** 1.15;
        const [x, y, z] = rib[i - 1];
        const step = length / steps;
        rib.push([x + fx * Math.cos(angle) * step, y + Math.sin(angle) * step, z + fz * Math.cos(angle) * step]);
      }
      const blades = [];
      for (let i = 3; i <= steps; i++) {
        const t = i / steps;
        const angle = rise - droop * t ** 1.15;
        const forward = lerp(0.45, 1.5, t * t);
        const long = length * 0.36 * Math.sin(Math.PI * (0.14 + 0.8 * t)) ** 0.75;
        for (const hand of [-1, 1]) {
          // Sideways, forward along the rib, and down.
          const way = [-fz * hand * 0.85 + fx * Math.cos(angle) * forward, Math.sin(angle) * forward - 0.42, fx * hand * 0.85 + fz * Math.cos(angle) * forward];
          const k = long / Math.hypot(...way);
          const root = rib[i];
          const middle = root.map((v, d) => v + way[d] * k * 0.55);
          const tip = root.map((v, d) => v + way[d] * k - (d === 1 ? long * 0.3 : 0));
          const w = length * 0.0175;
          const along = p => [p[0] + fx * w, p[1] + Math.sin(angle) * w, p[2] + fz * w];
          const before = p => [p[0] - fx * w, p[1] - Math.sin(angle) * w, p[2] - fz * w];
          blades.push({ hand, points: [before(root), before(middle), tip, along(middle), along(root)] });
        }
      }
      // The side turned to the sun is light, the other dark.
      const lit = -fz > 0.15 ? 1 : fz > 0.15 ? -1 : fx > 0 ? 1 : -1;
      return { rib, blades, lit, base: crown, heading, depth: crown[2] + fz * length * 0.5 };
    }
    function blade([a, b, tip, d, e]) {
      const path = new Path2D();
      path.moveTo(...a);
      path.quadraticCurveTo(...b, ...tip);
      path.quadraticCurveTo(...d, ...e);
      path.closePath();
      return path;
    }
    // One sprite per frond, painted in screen space so that it only needs to turn a little.
    function paintFrond(frond, shadow) {
      const see = shadow ? p => project(cast(p)) : project;
      const blades = frond.blades.map(({ hand, points }) => ({ hand, points: points.map(see) }));
      const rib = frond.rib.map(see);
      const all = [...rib, ...blades.map(b => b.points[2])];
      const [x0, y0, x1, y1] = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))];
      const pad = 6 * s;
      const layer = sheet(x1 - x0 + pad * 2, y1 - y0 + pad * 2, ctx => {
        const back = frond.depth > frond.base[2] + 0.25;
        for (const hand of [-frond.lit, frond.lit]) {
          const bright = hand === frond.lit;
          ctx.fillStyle = shadow ? c.shadow : bright
            ? gradient(ctx, ...rib[0], ...rib[rib.length - 1], [[0, c['leaf-dark']], [0.35, back ? c['leaf-dark'] : c.leaf], [1, back ? c.leaf : c['leaf-light']]])
            : back ? c['leaf-deep'] : c['leaf-dark'];
          // A hairline keeps blades that are seen edge-on from breaking up.
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = 0.6 * s;
          for (const b of blades) {
            if (b.hand !== hand) continue;
            const path = blade(b.points);
            ctx.fill(path);
            if (!shadow) ctx.stroke(path);
          }
        }
        ctx.strokeStyle = shadow ? c.shadow : back ? c['leaf-dark'] : c['leaf-light'];
        ctx.lineWidth = (shadow ? 2.4 : 1.7) * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        rib.forEach(p => ctx.lineTo(...p));
        ctx.stroke();
      }, x0 - pad, y0 - pad);
      const [px, py] = rib[0];
      return { layer, px, py, phase: frond.heading * 1.7, give: 0.012 + 0.014 * Math.abs(Math.cos(frond.heading)) };
    }
    function trunkShape(trunk, see, inner = -1, outer = 1) {
      const wide = trunk.map(([x, y, z, r]) => [see([x + r * inner, y, z]), see([x + r * outer, y, z])]);
      return outline([...wide.map(w => w[0]), ...wide.map(w => w[1]).reverse()]);
    }
    function paintTrunk(ctx, { trunk }) {
      const [x, , z, r] = trunk[0];
      ctx.fillStyle = c['trunk-dark'];
      ctx.fill(outline(ring(x, 0, z, r, 28, 0.25).map(project))); // Its foot is round.
      ctx.fillStyle = c.trunk;
      ctx.fill(trunkShape(trunk, project));
      ctx.fillStyle = c['trunk-dark'];
      ctx.fill(trunkShape(trunk, project, -1, -0.25));
      ctx.fillStyle = c['trunk-light'];
      ctx.fill(trunkShape(trunk, project, 0.42, 1));
      // Leaf scars, closer together towards the crown.
      ctx.strokeStyle = fade(c['trunk-dark'], 0.55);
      ctx.lineWidth = Math.max(0.7, 1.1 * s);
      ctx.beginPath();
      for (let i = 1; i < 34; i++) {
        const u = (i / 34) ** 0.9 * 24;
        const [a, b] = [trunk[Math.floor(u)], trunk[Math.min(24, Math.floor(u) + 1)]];
        const [x, y, z, r] = a.map((v, d) => lerp(v, b[d], u % 1));
        const [l, m, n] = [project([x - r, y, z]), project([x, y - 0.05, z]), project([x + r, y, z])];
        ctx.moveTo(...l);
        ctx.quadraticCurveTo(...m, ...n);
      }
      ctx.stroke();
    }

    /* ---------- Parasol, lounger, table ---------- */

    const PARASOL = { x: 5.9, z: 9.6, height: 2.75, radius: 1.75 }; // layout() moves x clear of the search box.
    function canopy() {
      const { x, z, height, radius } = PARASOL;
      // Tilted towards the sun and the viewer.
      const up = [0.06, 0.96, -0.26];
      const size = Math.hypot(...up);
      const n = up.map(v => v / size);
      const a = [n[1], -n[0], 0].map(v => v / Math.hypot(n[1], n[0]));
      const b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
      // A point on the dome: turn 0..1 around, out 0..1 from the hub to the rim.
      const at = (turn, out, slack = 0) => {
        const t = turn * TAU + 0.22;
        const r = radius * out * (1 - slack);
        return [x, height, z].map((v, d) => v + (a[d] * Math.cos(t) + b[d] * Math.sin(t)) * r - n[d] * 0.62 * out ** 1.9);
      };
      return { at, n, a, b };
    }
    // The cloth hangs in a little between the ribs.
    const scallop = turn => 0.07 * Math.sin((turn * 8 % 1) * Math.PI);
    function canopyRim() {
      const { at } = canopy();
      return Array.from({ length: 64 }, (_, i) => at(i / 64, 1));
    }
    function box3(ctx, at, [u0, u1], [v0, v1], [h0, h1], tones) {
      // Only the top and the two sides that face the viewer.
      plane(ctx, [at(u0, v0, h0), at(u1, v0, h0), at(u1, v0, h1), at(u0, v0, h1)], tones[1]);
      plane(ctx, [at(u0, v0, h0), at(u0, v1, h0), at(u0, v1, h1), at(u0, v0, h1)], tones[2]);
      plane(ctx, [at(u0, v0, h1), at(u1, v0, h1), at(u1, v1, h1), at(u0, v1, h1)], tones[0]);
    }
    // The lounger stands at an angle: u runs along it from the feet, v across, h up.
    const recline = (u, v, h) => {
      const [cos, sin] = [Math.cos(-0.42), Math.sin(-0.42)];
      return [4.92 + u * cos - v * sin, h, 7.55 + u * sin + v * cos];
    };
    const TABLE = [7.58, 7.8];               // layout() keeps it inside the window.
    const backrest = [[1.32, 0.42], [1.98, 0.95]];

    function paintFloorShadows(ctx) {
      // At dusk only the faint light of the sky is left, and it falls from above.
      const fall = night ? ([x, y, z]) => [x - y * 0.25, 0, z] : cast;
      const shape = points => { ctx.fill(outline(points.map(p => project(fall(p))))); };
      ctx.fillStyle = night ? c['shadow-deep'] : c.shadow;
      if (roomy) shape(canopyRim());
      const { x, z, height } = PARASOL;
      if (roomy) shape([[x - 0.035, 0, z], [x - 0.035, height, z], [x + 0.035, height, z], [x + 0.035, 0, z]]);
      shape([recline(0, 0, 0.4), recline(0, 0.66, 0.4), recline(1.32, 0.66, 0.4), recline(1.98, 0.66, 0.95), recline(1.98, 0, 0.95), recline(1.32, 0, 0.4)]);
      shape([recline(0, 0, 0), recline(1.9, 0, 0), recline(1.9, 0.66, 0), recline(0, 0.66, 0)]);
      shape(ring(TABLE[0], 0.5, TABLE[1], 0.3));
      if (night) return;
      const { trunk, fronds } = art.palms[1].plant;
      ctx.fill(trunkShape(trunk, p => project(cast(p))));
      for (const f of fronds) stamp(ctx, paintFrond(f, true).layer);
    }
    const ring = (x, y, z, r, count = 28, flat = 1) => Array.from({ length: count }, (_, i) => [x + Math.cos(i / count * TAU) * r, y, z + Math.sin(i / count * TAU) * r * flat]);

    function paintPole(ctx) {
      const { x, z, height } = PARASOL;
      const pole = (r0, r1, tone) => plane(ctx, [[x + r0, 0, z], [x + r0, height, z], [x + r1, height, z], [x + r1, 0, z]], tone);
      pole(-0.035, 0.035, c['white-shade']);
      pole(0, 0.035, c.white);
    }
    function paintCanopy(ctx) {
      // Canopy: eight gores, each one flat tone set by its angle to the sun.
      const { at, n, a: across, b: along } = canopy();
      const gores = Array.from({ length: 8 }, (_, i) => {
        const turn = (i + 0.5) / 8 * TAU + 0.22;
        const face = n.map((v, d) => v * 0.8 + (across[d] * Math.cos(turn) + along[d] * Math.sin(turn)) * 0.6);
        return { i, face, depth: at((i + 0.5) / 8, 1)[2] };
      }).sort((p, q) => q.depth - p.depth);
      for (const { i, face } of gores) {
        const points = [];
        for (let k = 0; k <= 8; k++) points.push(at(i / 8, k / 8));
        for (let k = 1; k < 8; k++) points.push(at((i + k / 8) / 8, 1, scallop(k / 64)));
        for (let k = 8; k >= 0; k--) points.push(at((i + 1) / 8, k / 8));
        const light = face[0] * 0.6 + face[1] * 0.75 - face[2] * 0.28;
        const tones = i % 2 ? [c['white-shade'], c.white, c.white] : [c['canopy-dark'], c.canopy, c['canopy-light']];
        const tone = light > 0.95 ? 2 : light > 0.42 ? 1 : 0;
        plane(ctx, points, tones[tone]);
        if (face[2] > -0.35) continue;
        // The valance hangs from the near rim, in scallops and a tone darker.
        const hem = [];
        for (let k = 0; k <= 8; k++) hem.push(at((i + k / 8) / 8, 1, scallop(k / 64)));
        for (let k = 24; k >= 0; k--) {
          const [px, py, pz] = at((i + k / 24) / 8, 1, scallop(k / 192));
          hem.push([px, py - 0.09 - 0.05 * Math.abs(Math.sin(k / 8 * Math.PI)), pz]);
        }
        plane(ctx, hem, i % 2 ? c['white-shade'] : tones[Math.max(0, tone - 1)]);
      }
      const [tx, ty] = project(at(0, 0));
      ctx.fillStyle = c.white;
      ctx.fillRect(tx - 1.6 * s, ty - 7 * s, 3.2 * s, 8 * s);
    }
    // Chrome handrails where the steps go down into the pool.
    function paintRails(ctx) {
      for (const z of [8.1, 7.5]) {
        const rail = [[0.42, 0], [0.42, 0.5], [0.34, 0.78], [0.12, 0.86], [-0.1, 0.74], [-0.2, 0.4], [-0.22, POOL.water]].map(([x, y]) => project([POOL.right + x, y, z]));
        const path = new Path2D();
        path.moveTo(...rail[0]);
        for (let i = 1; i < rail.length - 1; i++) {
          const end = i === rail.length - 2 ? rail[i + 1] : rail[i].map((v, d) => (v + rail[i + 1][d]) / 2);
          path.quadraticCurveTo(...rail[i], ...end);
        }
        const wide = 0.055 * FOCAL * s / z;
        ctx.lineCap = 'butt';
        for (const [color, width, shift] of [[c['chrome-dark'], 1, 0], [c['white-shade'], 0.66, 0.1], [c.chrome, 0.3, 0.16]]) {
          ctx.save();
          ctx.translate(shift * wide, -shift * wide);
          ctx.strokeStyle = color;
          ctx.lineWidth = wide * width;
          ctx.stroke(path);
          ctx.restore();
        }
      }
    }
    function paintFurniture(ctx) {
      paintRails(ctx);
      if (roomy) paintPole(ctx);
      const white = [c.white, c['white-shade'], c['shadow-deep']];
      // Lounger: legs, a white frame, a thick cushion and the raised back.
      for (const [u, v] of [[1.8, 0.62], [0.1, 0.62], [1.8, 0.02], [0.1, 0.02]]) box3(ctx, recline, [u, u + 0.06], [v, v + 0.05], [0, 0.3], white);
      box3(ctx, recline, [0, 1.95], [0, 0.68], [0.27, 0.34], white);
      const cushion = [c.cushion, c['cushion-dark'], mix(c['cushion-dark'], c['shadow-deep'], 0.45)];
      const [[u0, h0], [u1, h1]] = backrest;
      plane(ctx, [recline(u0, 0, h0 - 0.08), recline(u0 + 0.55, 0, 0.34), recline(u1, 0, h1 - 0.12)], c['shadow-deep']);
      box3(ctx, recline, [0.03, u0], [0.03, 0.65], [0.34, h0], cushion);
      plane(ctx, [recline(u0, 0.03, h0), recline(u1, 0.03, h1), recline(u1, 0.65, h1), recline(u0, 0.65, h0)], mix(c.cushion, c.white, 0.35));
      plane(ctx, [recline(u0, 0.03, h0 - 0.08), recline(u0, 0.03, h0), recline(u1, 0.03, h1), recline(u1 + 0.05, 0.03, h1 - 0.07)], cushion[1]);

      if (roomy) paintCanopy(ctx);

      // A little table with an iced soda.
      const [a, b] = TABLE;
      plane(ctx, [[a - 0.03, 0, b], [a - 0.03, 0.5, b], [a + 0.03, 0.5, b], [a + 0.03, 0, b]], c['white-shade']);
      ctx.fillStyle = c['white-shade'];
      ctx.fill(outline(ring(a, 0.47, b, 0.31).map(project)));
      ctx.fillStyle = c.white;
      ctx.fill(outline(ring(a, 0.51, b, 0.31).map(project)));
      const glass = (r0, r1, y0, y1, tone) => plane(ctx, [[a + r0, y0, b], [a + r0 * 1.15, y1, b], [a + r1 * 1.15, y1, b], [a + r1, y0, b]], tone);
      plane(ctx, [[a, 0.6, b], [a + 0.1, 0.98, b], [a + 0.125, 0.98, b], [a + 0.025, 0.6, b]], c.canopy);
      glass(-0.075, 0.075, 0.53, 0.84, fade(c.white, 0.55));
      glass(-0.065, 0.065, 0.54, 0.75, c.soda);
      glass(0.025, 0.05, 0.54, 0.82, fade(c.white, 0.85));
    }

    /* ---------- Water that moves ---------- */

    // The net of light in the pool: a lattice of six-sided cells that glides while its corners
    // wander. At each corner three arms of light meet; they thin out and part company where the
    // water is calm, so that the light gathers in slow bands.
    const CELL = { w: 0.62, d: 0.92 };
    function drawPool(ctx, t, rise) {
      const { left, right, far, water } = POOL;
      const z0 = (EYE - water) * FOCAL * s / (H - horizon + 4) * 0.98;
      ctx.save();
      ctx.translate(0, rise);
      ctx.beginPath();
      for (const p of [[left, water, z0 * 0.8], [left, water, far], [right, water, far], [right, water, z0 * 0.8]]) ctx.lineTo(...project(p));
      ctx.clip();
      ctx.fillStyle = art.poolWater;
      ctx.fillRect(0, horizon, W, H - horizon + 80);
      const drift = t * 0.045;
      const shift = Math.floor(drift / (CELL.w * 2));
      const cols = Math.ceil((right - left) / CELL.w) + 6;
      const rows = Math.ceil((far - z0) / CELL.d) + 2;
      const nodes = [];
      const light = [];
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= cols; i++) {
          const id = i - shift * 2;
          const [a, b] = [hash(id * 3.1 + j * 17.3), hash(id * 7.7 + j * 5.9)];
          const x = left - CELL.w * 4 + (i + (drift / CELL.w - shift * 2) + (a - 0.5) * 0.5) * CELL.w + Math.sin(t * (0.35 + a * 0.3) + b * TAU) * 0.09;
          const z = z0 - CELL.d + (j + ((i + j) & 1 ? 0.17 : -0.17) + (b - 0.5) * 0.4) * CELL.d + Math.sin(t * (0.3 + b * 0.3) + a * TAU) * 0.1;
          const k = FOCAL * s / Math.max(z, 1.5);
          nodes.push([vx + x * k, horizon + (EYE - water) * k]);
          light.push(clamp(0.5 + 0.75 * Math.sin(z * 0.85 + x * 0.55 - t * 0.09) + 0.35 * Math.sin(x * 1.3 - z * 0.4 + t * 0.07)));
        }
      }
      ctx.beginPath();
      for (let j = 1; j < rows; j++) {
        for (let i = 1; i < cols; i++) {
          const o = j * (cols + 1) + i;
          if (light[o] < 0.04) continue;
          const [nx, ny] = nodes[o];
          // Half of each edge belongs to this corner: its end, and the two sides of the arm there.
          const arms = [o - 1, (i + j) & 1 ? o + cols + 1 : o - cols - 1, o + 1].map(to => {
            const both = Math.min(light[o], light[to]);
            const reach = 0.5 * Math.min(1, light[o] * 1.6) * lerp(0.94, 1, clamp((both - 0.5) / 0.2));
            const [dx, dy] = [nodes[to][0] - nx, nodes[to][1] - ny];
            const w = Math.max(0, both - 0.25) * 0.03 * (ny - horizon) / (EYE - water) / (Math.hypot(dx, dy) || 1);
            return [nx + dx * reach, ny + dy * reach, -dy * w, dx * w * 0.6];
          });
          const turn = (i + j) & 1 ? 1 : -1;
          arms.forEach(([x, y, ox, oy], k) => {
            const [x2, y2, ox2, oy2] = arms[(k + 1) % 3];
            if (!k) ctx.moveTo(x + ox * turn, y + oy * turn);
            const f = 0.84;
            ctx.bezierCurveTo(lerp(x, nx, f), lerp(y, ny, f), lerp(x2, nx, f), lerp(y2, ny, f), x2 - ox2 * turn, y2 - oy2 * turn);
            ctx.lineTo(x2 + ox2 * turn, y2 + oy2 * turn);
          });
        }
      }
      ctx.fillStyle = art.poolLight;
      ctx.fill();
      ctx.fillStyle = art.poolHaze;
      ctx.fillRect(0, horizon, W, H - horizon + 80);
      // The shadow of the sunny edge, bent by the ripples.
      if (!night) {
        ctx.beginPath();
        ctx.moveTo(...project([right, water, far]));
        ctx.lineTo(...project([right, water, z0 * 0.8]));
        for (let i = 0; i <= 40; i++) {
          const z = z0 * 0.8 * (far / (z0 * 0.8)) ** (i / 40);
          ctx.lineTo(...project([right - 0.42 - 0.07 * Math.sin(z * 3.1 + t * 0.9) - 0.05 * Math.sin(z * 5.3 - t * 0.7), water, z]));
        }
        // The parasol's shadow carries on across the water.
        if (roomy) {
          art.canopyShadow.forEach(([x, z], i) => {
            const p = project([x - 0.06 * Math.sin(z * 3.1 + t * 0.9) - 0.04 * Math.sin(z * 5.3 - t * 0.7), water, z]);
            if (i) ctx.lineTo(...p);
            else ctx.moveTo(...p);
          });
          ctx.closePath();
        }
        ctx.fillStyle = fade(c['pool-shade'], 0.62);
        ctx.fill();
      }
      // Slivers of sky on the surface.
      ctx.beginPath();
      for (const g of ripples) {
        const open = Math.max(0, Math.sin(t * g.rate + g.phase)) ** 2;
        if (open < 0.05) continue;
        const [x, y] = project([g.x + Math.sin(t * 0.11 + g.phase) * 0.35, water, g.z]);
        const k = FOCAL * s / g.z;
        const [w, h] = [g.w * k * open, 0.022 * k * open];
        ctx.moveTo(x - w, y);
        ctx.quadraticCurveTo(x, y - h, x + w, y);
        ctx.quadraticCurveTo(x, y + h, x - w, y);
      }
      ctx.fillStyle = c['pool-glint'];
      ctx.fill();
      ctx.restore();
    }
    function plantGlints() {
      const random = seeded(41);
      ripples = Array.from({ length: 30 }, () => ({ x: lerp(POOL.left + 0.5, POOL.right - 1, random()), z: lerp(5.3, 15, random() ** 1.3), w: lerp(0.12, 0.42, random()), rate: lerp(0.25, 0.6, random()), phase: random() * TAU }));
      glints = Array.from({ length: 90 }, () => {
        const v = random() ** 1.5;
        const spread = (random() + random() - 1) * lerp(night ? 60 : 210, night ? 130 : 330, v) * s;
        return { x: glow + spread, y: horizon + (3 + v * 88) * s, w: lerp(8, 44, random()) * (0.35 + v) * s, h: (0.7 + v * 1.7) * s, rate: lerp(0.35, 0.9, random()), phase: random() * TAU };
      });
    }
    function drawGlints(ctx, t, part) {
      ctx.fillStyle = c.glint;
      ctx.beginPath();
      for (const g of glints) {
        const open = Math.sin(t * g.rate + g.phase) * 0.5 + 0.5;
        const w = g.w * open * open * part;
        if (w < 1) continue;
        const x = g.x + Math.sin(t * 0.13 + g.phase) * 9 * s;
        ctx.moveTo(x - w, g.y);
        ctx.quadraticCurveTo(x, g.y - g.h, x + w, g.y);
        ctx.quadraticCurveTo(x, g.y + g.h, x - w, g.y);
      }
      ctx.fill();
    }
    // Lens stars on polished things, one after another.
    function drawStars(ctx, t, part, rise) {
      const spots = [[POOL.right + 0.12, 0.83, 7.5], [POOL.left, 0, 7], [POOL.right - 1.6, POOL.water, 9.5], [POOL.left + 1.7, POOL.water, 6.3]];
      spots.forEach((spot, i) => {
        const turn = still.matches ? (i === 0 ? 0.5 : 0) : ((t / 9 + i / spots.length) % 1) * 3.2;
        if (turn <= 0 || turn >= 1) return;
        const flare = Math.sin(turn * Math.PI) ** 2 * part;
        const [x, y] = project(spot);
        const r = 42 * s * (0.6 + 0.4 * flare);
        ctx.globalAlpha = flare;
        ctx.drawImage(art.star.canvas, x - r, y - r + rise, r * 2, r * 2);
      });
      ctx.globalAlpha = 1;
    }
    function paintStar(ctx) {
      spray(ctx, 0, 0, 24, c['pool-light'], 0.6);
      ctx.fillStyle = c['spark-1'];
      for (const [long, thin, turn] of [[46, 1.5, 0], [30, 1.3, Math.PI / 2], [12, 1.1, Math.PI / 4], [12, 1.1, -Math.PI / 4]]) {
        ctx.save();
        ctx.rotate(turn);
        ctx.fill(outline([[-long, 0], [0, -thin], [long, 0], [0, thin]]));
        ctx.restore();
      }
    }
    function drawSail(ctx, t, part) {
      const span = Math.max(40, side - 90 * s);
      const x = box.right + side * 0.69 + Math.sin(t * 0.006) * span * 0.08;
      const y = horizon + 2.5 * s;
      ctx.save();
      ctx.translate(x + 30 * s * (1 - part), y);
      ctx.scale(s, s);
      ctx.rotate(Math.sin(t * 0.5) * 0.015);
      const piece = (points, fill) => { ctx.fillStyle = fill; ctx.fill(outline(points)); };
      piece([[1, -4], [1, -40], [17, -5]], c.white);
      piece([[-1, -4], [-1, -36], [-12, -5]], c['canopy-light']);
      piece([[-14, -3], [17, -3], [12, 2], [-10, 2]], night ? c['leaf-dark'] : c['sea-far']);
      ctx.restore();
    }

    /* ---------- Fireworks ---------- */

    // Two launch slots, half a period apart, so no more than two are ever open.
    const PERIOD = 11;
    function drawFireworks(ctx, sea) {
      for (const slot of [0, 1]) {
        const time = still.matches ? (slot ? 1.5 : -1) : clock + 8 - slot * PERIOD / 2;
        const turn = Math.floor(time / PERIOD);
        const age = still.matches ? time : time - turn * PERIOD;
        if (age < 0 || age > 3.9) continue;
        const random = seeded(turn * 7 + slot * 91 + 3);
        const x = box.right + side * (slot ? lerp(0.5, 0.78, random()) : lerp(0.2, 0.42, random()));
        const size = lerp(66, 104, random()) * s;
        const y = Math.max(size + 44, horizon * (slot ? lerp(0.2, 0.26, random()) : lerp(0.27, 0.34, random())));
        const color = c[`spark-${1 + (turn * 2 + slot) % 3}`];
        const life = clamp((3.9 - age) / 2.6) ** 2;
        if (sea) {
          const k = size * 0.75;
          ctx.globalAlpha = life * clamp(age * 2) * 0.55;
          ctx.drawImage(art.flash[(turn * 2 + slot) % 3].canvas, x - k / 2, horizon, k, 90 * s);
          continue;
        }
        ctx.globalAlpha = life * clamp(1.6 - age) * 0.8 + life * 0.18;
        ctx.drawImage(art.flash[(turn * 2 + slot) % 3].canvas, x - size * 1.7, y - size * 1.7, size * 3.4, size * 3.4);
        const spread = a => 1 - Math.exp(-2.1 * Math.max(0, a));
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineCap = 'round';
        const count = 64;
        for (let part = 0; part < 3; part++) {
          const [a, b] = [age - 0.75 * (1 - part / 3), age - 0.75 * (1 - (part + 1) / 3)];
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
            const z = 1 - 2 * (i + 0.5) / count;
            const r = size * Math.sqrt(1 - z * z);
            const [dx, dy] = [Math.cos(i * 2.39996) * r, Math.sin(i * 2.39996) * r];
            ctx.moveTo(x + dx * spread(a), y + dy * spread(a) + 1.8 * a * a * s);
            ctx.lineTo(x + dx * spread(b), y + dy * spread(b) + 1.8 * b * b * s);
          }
          ctx.globalAlpha = life * [0.16, 0.42, 0.95][part];
          ctx.lineWidth = [0.7, 1, 1.5][part] * Math.max(0.8, s);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    /* ---------- Putting it together ---------- */

    function readColors() {
      const names = ['sky-top', 'sky-high', 'sky-low', 'sky-horizon', 'cloud-lit', 'cloud', 'cloud-shade', 'cloud-deep', 'cloud-warm', 'sea-far', 'sea',
        'sea-near', 'glint', 'wall-far', 'wall', 'wall-edge', 'soffit', 'shadow', 'shadow-deep', 'glass', 'glass-light', 'lamp', 'lamp-far',
        'frame', 'deck-far', 'deck', 'joint', 'coping', 'pool-far', 'pool', 'pool-near', 'pool-light', 'pool-shade', 'pool-glint', 'tile', 'leaf-light', 'leaf',
        'leaf-dark', 'leaf-deep', 'trunk-light', 'trunk', 'trunk-dark', 'canopy', 'canopy-light', 'canopy-dark', 'white', 'white-shade', 'cushion',
        'cushion-dark', 'soda', 'chrome', 'chrome-dark', 'spark-1', 'spark-2', 'spark-3'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--su-${name}`)]));
      night = SearcherSkins.cssVar('--su-night') === '1';
      sun = night ? [2.2, -0.5] : [0.75, 0.25];
      art = null;
    }
    // Repainting takes several frames, so while the window edge is dragged the old picture is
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
      box = SearcherSkins.searchBox();
      side = W - box.right;
      roomy = side >= 200;
      s = clamp(H / 820, 0.3, 2.4);
      vx = W * 0.555;
      // The horizon hides behind the search box, so that only calm sky and sea touch it.
      horizon = Math.round(Math.min(H * 0.64, box.bottom - 44));
      TABLE[0] = Math.min(7.58, (W - 12 - vx) * TABLE[1] / (FOCAL * s) - 0.31);
      if (roomy) {
        // Keep the parasol beside the search box, and the light path on the widest free sea.
        const metre = FOCAL * s / PARASOL.z;
        const reach = PARASOL.radius * metre + 14;
        PARASOL.x = (Math.max(vx + 5.9 * metre, box.right + reach) - vx) / metre;
        const x = vx + PARASOL.x * metre;
        const [before, after] = [x - reach - box.right, W - x - reach];
        glow = before > 90 * s || before > after ? box.right + side * 0.14 : W - after / 2;
      } else glow = box.right + side / 2;
    }
    function paintArt() {
      art = { grain: paintGrain() };
      plantGlints(); // Their spread differs by night.
      art.sky = sheet(W, horizon + 2, paintSky);
      const cloud = Math.min(s, Math.max(0.5, side / 350)) * (night ? 0.72 : 1); // Lower at dusk, to leave the sky to the fireworks.
      art.cloud = sheet(780 * cloud, 460 * cloud, ctx => {
        ctx.scale(cloud, cloud);
        paintCloud(ctx, cloud);
      }, -350 * cloud, -458 * cloud);
      art.sea = sheet(W, H - horizon, paintSea, 0, horizon);
      art.deck = sheet(W, H, paintDeck);
      art.palms = PALMS.map((palm, i) => {
        const plant = growPalm(palm);
        return { plant, fronds: plant.fronds.map(f => paintFrond(f, false)), shadows: i ? [] : plant.fronds.map(f => paintFrond(f, true)) };
      });
      art.house = sheet(W, H, paintHouse);
      art.trunks = sheet(W, H, ctx => art.palms.forEach(p => paintTrunk(ctx, p.plant)));
      art.trunkShadow = trunkShape(art.palms[0].plant.trunk, p => project(cast(p)));
      art.shade = sheet(W, H, ctx => {
        if (!night) {
          // The near palm's shadow, only as far as the house; the rest falls on its front.
          ctx.fillStyle = c.shadow;
          ctx.fill(art.trunkShadow);
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fill(outline(onWall(HOUSE.near, HOUSE.far, 0, HOUSE.top).map(project)));
          ctx.globalCompositeOperation = 'source-over';
        }
        paintFloorShadows(ctx);
      });
      art.canopyShadow = canopyRim().map(p => cast(p, WALL, POOL.water)).map(([x, , z]) => [x, z]);
      art.furniture = sheet(W, H, paintFurniture);
      art.star = sheet(96, 96, paintStar, -48, -48);
      art.flash = [1, 2, 3].map(i => sheet(128, 128, ctx => spray(ctx, 64, 64, 64, c[`spark-${i}`], 0.6)));
      // The house front without its openings, where the palm's shadow plays.
      art.front = new Path2D();
      const { near, far, top } = HOUSE;
      for (const part of [onWall(near, far, 0, top - (night ? 0 : 0.35 / sun[0] - 0.04)), onWall(...DOORS), onWall(...WINDOW)]) outline(part.map(project), art.front);
      const ctx = art.star.canvas.getContext('2d');
      const [, y0] = project([0, POOL.water, POOL.far]);
      art.poolWater = gradient(ctx, 0, y0, 0, H, [[0, c['pool-far']], [0.4, c.pool], [1, c['pool-near']]]);
      art.poolLight = gradient(ctx, 0, y0, 0, H, [[0, mix(c['pool-far'], c['pool-light'], 0.5)], [0.4, mix(c.pool, c['pool-light'], 0.6)], [1, mix(c['pool-near'], c['pool-light'], 0.55)]]);
      art.poolHaze = gradient(ctx, 0, y0, 0, H, [[0, c['pool-far']], [0.16, fade(c['pool-far'], 0.7)], [0.45, fade(c['pool-far'], 0)], [1, fade(c['pool-far'], 0)]]);
    }
    function drawFronds(ctx, fronds, t, dx, dy, spread) {
      for (const f of fronds) {
        const gust = 0.6 + 0.4 * Math.sin(t * 0.23);
        const angle = still.matches ? 0 : f.give * gust * (Math.sin(t * 0.9 + f.phase) + 0.4 * Math.sin(t * 1.7 + f.phase * 2.3));
        ctx.save();
        ctx.translate(f.px + dx, f.py + dy);
        ctx.rotate(angle);
        ctx.scale(spread, spread);
        stamp(ctx, f.layer, -f.px, -f.py);
        ctx.restore();
      }
    }

    const opened = SearcherSkins.opening();
    return SearcherSkins.canvasLayer({
      fps: 75,
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        clock += dt;
        if (pending && (!art || still.matches || performance.now() - pending.at > 160)) layout(pending.width, pending.height);
        if (!W || !H) return; // Nothing to paint in a hidden window.
        if (!art) paintArt();
        ctx.save();
        if (pending) ctx.scale(pending.width / W, pending.height / H);
        const part = opened();
        const away = 1 - part;
        // Each plane slides in from its own side of the sleeve.
        const rise = away * 70 * s;
        const left = -away * 120 * s;
        stamp(ctx, art.sky);
        const grow = still.matches ? 1 : 1 + 0.02 * Math.sin(t * 0.021);
        ctx.save();
        ctx.translate(box.right + side * 0.42, horizon + 1 + away * 90 * s);
        ctx.scale(grow, grow);
        stamp(ctx, art.cloud);
        ctx.restore();
        if (night) drawFireworks(ctx, false);
        stamp(ctx, art.sea);
        if (night) drawFireworks(ctx, true);
        drawGlints(ctx, t, part);
        drawSail(ctx, t, part);
        stamp(ctx, art.deck, 0, rise);
        // Shadows swing to their place as the sun would move them.
        stamp(ctx, art.shade, -away * 60 * s, rise);
        stamp(ctx, art.house, left, rise);
        ctx.save();
        ctx.translate(left, rise);
        ctx.clip(art.front, 'evenodd');
        ctx.fillStyle = c.shadow;
        ctx.fill(art.trunkShadow);
        drawFronds(ctx, art.palms[0].shadows, t - 0.25, -away * 90 * s, away * 60 * s, 1);
        ctx.restore();
        drawPool(ctx, t, rise);
        stamp(ctx, art.furniture, away * 90 * s, rise);
        stamp(ctx, art.trunks, 0, rise);
        for (const palm of art.palms) drawFronds(ctx, palm.fronds, t, 0, rise, lerp(0.8, 1, part));
        drawStars(ctx, t, part, rise);
        ctx.restore();
      },
    });
  },
});
