"use strict";

// Chinese New Year 2027, reunion at home (团圆). The viewer sits at the family's round
// table, laid for the reunion dinner, in front of a big moon window. Outside lies a
// snowy courtyard; on the sill a vase of plum blossom, a dozing cat and a pot of
// narcissus. Light mode is New Year's morning; dark mode is New Year's Eve, with
// lantern light inside and soft fireworks over the roofs.
//
// One light (upper left) and one camera: every circle on the table is an ellipse
// squashed by K. The room is painted once in daylight colours and then graded, so
// night falls on all of it alike. Each frame only moves snow, fireworks, steam,
// the lantern, and the cat's breath and tail.
SearcherSkins.define('spring-home', {
  mount() {
    const TAU = Math.PI * 2;
    const K = 0.45; // Height of a horizontal circle divided by its width.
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
    let s = 1;           // Scale of all props; 1 at 1440x820.
    let v = 1;           // Vertical scale of the table's depth.
    let room = {};       // Layout, filled in by resize().
    let night = false;
    let c = {};
    let layers = null;   // Cached pictures, painted on demand.
    let flakes = [];
    let shells = [];
    let nextShell = 0.4;
    let side = 1;

    /* ---------- Brushes ---------- */

    function mix(a, b, t) {
      const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
      const [p, q] = [parse(a), parse(b)];
      return `#${p.map((n, i) => Math.round(lerp(n, q[i], t)).toString(16).padStart(2, '0')).join('')}`;
    }
    const alpha = (hex, a) => hex + Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0');
    const shade = a => `rgb(${c.shadow} / ${a})`;
    const path = d => new Path2D(d);

    function sheet(x, y, width, height, paint, graded = false) {
      const ratio = devicePixelRatio || 1;
      const make = () => {
        const canvas = document.createElement('canvas');
        // A hidden window can be 0 px wide, and an empty canvas cannot be drawn.
        canvas.width = Math.max(1, Math.ceil(width * ratio));
        canvas.height = Math.max(1, Math.ceil(height * ratio));
        const ctx = canvas.getContext('2d');
        ctx.scale(ratio, ratio);
        ctx.translate(-x, -y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        return ctx;
      };
      const ctx = make();
      paint(ctx);
      if (graded) {
        // Multiplying a half-transparent pixel would let the tint itself show through as a
        // pale halo. So grade a copy made opaque by stacking, and keep the original's alpha.
        const solid = make();
        solid.setTransform(1, 0, 0, 1, 0, 0);
        solid.drawImage(ctx.canvas, 0, 0);
        for (let i = 0; i < 4; i++) solid.drawImage(solid.canvas, 0, 0);
        solid.setTransform(ratio, 0, 0, ratio, -x * ratio, -y * ratio);
        solid.globalCompositeOperation = 'multiply';
        solid.drawImage(layers.grade, 0, 0, W, H);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-atop';
        ctx.drawImage(solid.canvas, 0, 0);
      }
      return { canvas: ctx.canvas, x, y, width: ctx.canvas.width / ratio, height: ctx.canvas.height / ratio };
    }
    const show = (ctx, layer) => ctx.drawImage(layer.canvas, layer.x, layer.y, layer.width, layer.height);
    // Lamplight falls off from the lantern and from the laid table. It is all soft, so it
    // is painted small and enlarged.
    function paintGrade() {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(W / 6);
      canvas.height = Math.ceil(H / 6);
      const ctx = canvas.getContext('2d');
      ctx.scale(canvas.width / W, canvas.height / H);
      ctx.fillStyle = `rgb(${c['grade-far']})`;
      ctx.fillRect(0, 0, W, H);
      const pools = night ? [[room.lantern.x, room.lantern.y + 60 * s, 620 * s, 1], [W / 2, H - 70 * v, W * 0.74, 1], [W * 0.95, H * 0.42, 460 * s, 0.6]]
        : [[W / 2, H * 0.55, Math.max(W, H) * 0.62, 1], [W * 0.2, H * 0.2, W * 0.5, 0.8]];
      for (const [x, y, r, a] of pools) glow(ctx, x, y, r, c['grade-near'], a);
      return canvas;
    }
    function linear(ctx, x0, y0, x1, y1, ...stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((stop, i) => (Array.isArray(stop) ? fill.addColorStop(...stop) : fill.addColorStop(i / (stops.length - 1), stop)));
      return fill;
    }
    const vertical = (ctx, y0, y1, ...stops) => linear(ctx, 0, y0, 0, y1, ...stops);
    function radial(ctx, x, y, r, ...stops) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, Math.max(0.01, r));
      stops.forEach((stop, i) => (Array.isArray(stop) ? fill.addColorStop(...stop) : fill.addColorStop(i / (stops.length - 1), stop)));
      return fill;
    }
    function glow(ctx, x, y, r, rgb, a) {
      ctx.fillStyle = radial(ctx, x, y, r, [0, `rgb(${rgb} / ${a})`], [0.3, `rgb(${rgb} / ${a * 0.62})`], [0.6, `rgb(${rgb} / ${a * 0.2})`], [1, `rgb(${rgb} / 0)`]);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function at(ctx, x, y, size, paint, turn = 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(size, size);
      paint(ctx);
      ctx.restore();
    }
    // Draw seen from above: circles become the table's ellipses.
    function flat(ctx, x, y, paint, turn = 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, K);
      ctx.rotate(turn);
      paint(ctx);
      ctx.restore();
    }
    function inside(ctx, shape, paint) {
      ctx.save();
      ctx.clip(shape);
      paint(ctx);
      ctx.restore();
    }
    function oval(x, y, rx, ry = rx * K, turn = 0) {
      const shape = new Path2D();
      shape.ellipse(x, y, rx, ry, turn, 0, TAU);
      return shape;
    }
    function fill(ctx, shape, style) {
      ctx.fillStyle = style;
      ctx.fill(shape);
    }
    function line(ctx, shape, style, width) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.stroke(shape);
    }
    // Contact shadow: tight and dark under the object, soft and long away from the light.
    function grounded(ctx, x, y, rx, a = 0.5, ry = rx * K) {
      for (const [dx, dy, grow, k] of [[0.22, 0.4, 1.35, 0.55], [0.05, 0.14, 1.1, 0.9]]) {
        ctx.save();
        ctx.translate(x + rx * dx, y + ry * dy);
        ctx.scale(rx * grow, ry * grow);
        ctx.fillStyle = radial(ctx, 0, 0, 1, [0, shade(a * k)], [0.6, shade(a * k * 0.75)], [0.82, shade(a * k * 0.3)], [1, shade(0)]);
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    }
    // A Catmull-Rom line through [x, y] points, as [x, y, half width].
    function smooth(points, widths, steps = 8) {
      const get = i => points[clamp(i, 0, points.length - 1)];
      const out = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [p0, p1, p2, p3] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
        for (let k = i ? 1 : 0; k <= steps; k++) {
          const t = k / steps;
          const spline = d => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t +
            (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t ** 3);
          out.push([spline(0), spline(1), lerp(widths[i], widths[i + 1], t) / 2]);
        }
      }
      return out;
    }
    // A ribbon of varying width along such a line: branches, tails, brush strokes.
    function ribbon(points, widths, steps) {
      const spine = smooth(points, widths, steps);
      const left = [];
      const right = [];
      spine.forEach(([x, y, r], i) => {
        const [ax, ay] = spine[Math.max(0, i - 1)];
        const [bx, by] = spine[Math.min(spine.length - 1, i + 1)];
        const d = Math.hypot(bx - ax, by - ay) || 1;
        left.push(`${x + (by - ay) / d * r} ${y - (bx - ax) / d * r}`);
        right.unshift(`${x - (by - ay) / d * r} ${y + (bx - ax) / d * r}`);
      });
      const r0 = widths[0] / 2;
      const r1 = widths.at(-1) / 2;
      return path(`M${left.join('L')}A${r1} ${r1} 0 0 1 ${right[0]}L${right.join('L')}A${r0} ${r0} 0 0 1 ${left[0]}Z`);
    }
    // Something turned on a wheel: `profile` lists [radius, height] from the foot up.
    // Returns its silhouette; the mouth is left to the caller.
    function turned(x, y, profile) {
      const wall = smooth(profile, profile.map(() => 0), 6);
      const [r0, h0] = profile[0];
      const [r1, h1] = profile.at(-1);
      const shape = path(`M${wall.map(([r, h]) => `${x - r} ${y - h}`).join('L')}`);
      shape.ellipse(x, y - h1, r1, r1 * K, 0, Math.PI, TAU);
      wall.reverse().forEach(([r, h]) => shape.lineTo(x + r, y - h));
      shape.ellipse(x, y - h0, r0, r0 * K, 0, 0, Math.PI);
      return shape;
    }
    // Light wrapping around it: highlight left of center, core shadow right, then bounce.
    const wrap = (ctx, x, r, [light, base, dark]) => linear(ctx, x - r, 0, x + r, 0,
      [0, mix(base, dark, 0.45)], [0.12, base], [0.28, light], [0.46, base], [0.84, dark], [1, mix(dark, base, 0.45)]);
    const tone = name => [c[`${name}-light`], c[name], c[`${name}-dark`]];
    function wheel(ctx, x, y, profile, colors, foot = 0.35) {
      const shape = turned(x, y, profile);
      const r = Math.max(...profile.map(p => p[0]));
      fill(ctx, shape, wrap(ctx, x, r, colors));
      // Undersides turn away from the light.
      const top = y - profile.at(-1)[1];
      inside(ctx, shape, () => {
        ctx.fillStyle = vertical(ctx, top, y + profile[0][0] * K, shade(0), shade(0), shade(foot));
        ctx.fillRect(x - r, top - r, r * 2, y - top + r * 2);
      });
      return shape;
    }
    // The mouth of a bowl: lip, inner wall lit on the far side, and its filling.
    function mouth(ctx, x, y, r, lip, colors, content, depth = 0.86) {
      fill(ctx, oval(x, y, r), linear(ctx, x - r, 0, x + r, 0, colors[0], mix(colors[0], colors[1], 0.5), mix(colors[1], colors[2], 0.35)));
      const inner = oval(x, y + lip * 0.3, r - lip, (r - lip) * K);
      fill(ctx, inner, linear(ctx, x - r, 0, x + r, 0, mix(colors[1], colors[2], 0.75), mix(colors[1], colors[2], 0.25), colors[0]));
      if (content) {
        inside(ctx, inner, () => {
          const level = oval(x, y + r * (1 - depth) * 0.9, r * depth);
          fill(ctx, level, content);
          line(ctx, level, shade(0.25), r * 0.02);
        });
      }
      return inner;
    }

    /* ---------- Colors and layout ---------- */

    const NAMES = `shadow glow sun grade-near grade-far sky-top sky-mid sky-low hill hill-near snow snow-shade roof roof-dark brick pane tree
      wall wall-low wood-light wood wood-dark table-light table table-dark silk red-light red red-dark gold-light gold gold-dark
      copper-light copper copper-dark bamboo-light bamboo bamboo-dark dough-light dough dough-dark china-light china china-dark cobalt
      fish-light fish fish-dark sauce orange-light orange orange-dark leaf-light leaf leaf-dark clay-light clay clay-dark
      celadon-light celadon celadon-dark fur-light fur fur-dark white-fur petal-light petal petal-dark ink`.split(/\s+/);
    function readColors() {
      c = Object.fromEntries(NAMES.map(name => [name, SearcherSkins.cssVar(`--home-${name}`)]));
      night = SearcherSkins.cssVar('--home-night') === '1';
      layers = null;
      shells = [];
      if (still.matches && W) poseFireworks();
    }
    function resize(width, height) {
      W = width;
      H = height;
      layers = null;
      const box = SearcherSkins.searchBox();
      const half = (box.right - box.left) / 2;
      const below = Math.max(0, H - box.bottom);
      s = clamp(Math.min(below / 239, W / 1440), 0.12, 2.6);
      const dishes = below > 52;
      v = dishes ? clamp(below / 239, s, s * 1.3) : 0.3; // Tall windows show more wall, not a longer table.
      const sill = H - 231 * v;
      const R = Math.max(510 * s, half + 92, (sill - 60) / 1.32);
      const cy = sill - 0.367 * R;
      const reach = y => Math.sqrt(Math.max(0, R * R - (y - cy) ** 2)); // Half width of the window at y.
      const margin = W / 2 - half;
      room = {
        half, box, sill, R, cy, margin,
        table: H - 192 * v,
        dishes,
        // Radius of the round table. A sliver of it is left almost straight, to reach the corners.
        round: W * (dishes ? 1.12 : 8),
        wall: W / 2 - R,
        lantern: { x: Math.max(86 * s, Math.min(112 * s, (W / 2 - R) * 0.55)), y: 62, show: s > 0.3 && W / 2 - reach(62 + 235 * s) > 172 * s },
        scroll: { x: W - Math.max(0, W / 2 - R) / 2 + 2 * s, y: 84 * s + 6, show: s > 0.3 && W / 2 - R > 158 * s },
        // Sill props need the space beside the search box.
        sides: margin > 290 * s && s > 0.3,
      };
      // With no room for the lantern, its light comes from out of view.
      if (!room.lantern.show) room.lantern.x = -160 * s;
      room.cat = { x: Math.max(tableX(1112), box.right + 112 * s), y: sill + 17 * v };
      room.narcissus = Math.max(tableX(1330), room.cat.x + 172 * s);
      // The scroll must clear the narcissus below it.
      room.scroll.length = clamp((sill - room.scroll.y) / s - 174, 0, 360);
      room.scroll.show &&= room.scroll.length > 180;
      const random = noise(5);
      flakes = Array.from({ length: Math.round(clamp(R * R / 4200, 24, 110)) }, () => {
        const near = random();
        return { x: random(), y: random(), near, r: lerp(0.7, 2.3, near ** 2) * clamp(s, 0.7, 1.5), fall: lerp(12, 30, near), sway: lerp(5, 18, random()), rate: lerp(0.2, 0.6, random()), phase: random() * TAU };
      });
      shells = [];
      if (still.matches) poseFireworks();
    }

    /* ---------- Outside the window ---------- */

    function paintSky(ctx) {
      const { sill, R, cy } = room;
      const top = Math.max(0, cy - R);
      ctx.fillStyle = vertical(ctx, top, sill, [0, c['sky-top']], [0.5, c['sky-mid']], [0.86, c['sky-low']], [1, c['sky-low']]);
      ctx.fillRect(W / 2 - R, 0, R * 2, sill);
      const random = noise(17);
      if (night) {
        ctx.fillStyle = c['white-fur'];
        for (let i = 0; i < R * R / 2600; i++) {
          ctx.globalAlpha = lerp(0.15, 0.8, random() ** 2);
          ctx.fill(oval(W / 2 + lerp(-R, R, random()), lerp(top, sill * 0.7, random() ** 1.3), 0.9, 0.9));
        }
        ctx.globalAlpha = 1;
      } else {
        glow(ctx, W / 2 - R * 0.62, sill * 0.42, R * 1.35, c.sun, 0.8);
        // High, thin morning cloud.
        for (let i = 0; i < 9; i++) {
          const [x, y, r] = [W / 2 + lerp(-0.8, 0.9, random()) * R, lerp(80 * s, sill * 0.52, random()), lerp(90, 210, random()) * s];
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(1, 0.1);
          ctx.fillStyle = radial(ctx, 0, 0, r, '#ffffffb0', '#ffffff50', '#ffffff00');
          ctx.fillRect(-r, -r, r * 2, r * 2);
          ctx.restore();
        }
      }
    }

    // A hall with a sweeping, snow-laden roof. (x, y) is the middle of its foot.
    function hall(ctx, x, y, w, h, size, lit = 1) {
      const roofH = h * 0.5;
      const eave = y - h + roofH;
      const hw = w / 2;
      const wallW = hw * 0.8;
      fill(ctx, path(`M${x - wallW} ${eave - 4}H${x + wallW}V${y}H${x - wallW}Z`), vertical(ctx, eave, y, c['roof-dark'], mix(c.brick, c['roof-dark'], 0.45), c.brick));
      // Paper windows between the columns.
      const bays = Math.max(3, Math.round(w / (34 * size)));
      const step = wallW * 2 / bays;
      const wallH = y - eave;
      for (let i = 0; i < bays; i++) {
        const wx = x - wallW + step * (i + 0.16);
        const [ww, wy, wh] = [step * 0.68, eave + wallH * 0.26, wallH * (i === bays >> 1 ? 0.72 : 0.5)];
        ctx.globalAlpha = lit;
        ctx.fillStyle = vertical(ctx, wy, wy + wh, mix(c.pane, '#ffffff', 0.35), c.pane);
        ctx.fillRect(wx, wy, ww, wh);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = alpha(c['roof-dark'], 0.75);
        ctx.lineWidth = 0.9 * size;
        ctx.beginPath();
        for (const k of [0.25, 0.5, 0.75]) {
          ctx.moveTo(wx + ww * k, wy);
          ctx.lineTo(wx + ww * k, wy + wh);
        }
        for (const k of [0.33, 0.66]) {
          ctx.moveTo(wx, wy + wh * k);
          ctx.lineTo(wx + ww, wy + wh * k);
        }
        ctx.stroke();
        ctx.strokeRect(wx, wy, ww, wh);
      }
      // Eaves in shadow, then the tiled slope and its thick blanket of snow.
      const lip = roofH * 0.14;
      const tip = hw * 1.1;
      fill(ctx, path(`M${x - tip} ${eave - lip}Q${x - hw * 0.8} ${eave + lip * 0.9} ${x} ${eave + lip * 0.8}Q${x + hw * 0.8} ${eave + lip * 0.9} ${x + tip} ${eave - lip}L${x + hw * 0.8} ${eave + lip * 1.9}H${x - hw * 0.8}Z`), c['roof-dark']);
      const ridge = hw * 0.62;
      const outline = (drop, wave) => {
        // The roof's sweep, cut off at `drop` of its height; the snow's edge is wavy.
        const y1 = eave - lip * 1.5 - roofH * (1 - drop);
        const y2 = eave + lip * 0.7 - roofH * (1 - drop);
        const tx = lerp(ridge, tip, drop ** 1.5);
        const shape = path(`M${x - ridge} ${eave - roofH}H${x + ridge}C${x + ridge * 1.08} ${eave - roofH * 0.42} ${x + lerp(ridge, hw, drop) * 0.9} ${y1 + lip * 0.5} ${x + tx} ${y1}`);
        const steps = wave ? Math.round(w / (15 * size)) : 24;
        const random = noise(Math.round(w * 7 + h));
        for (let i = 1; i <= steps; i++) {
          const at = k => [x + tx * (1 - 2 * k), lerp(y1, y2, Math.min(1, Math.sin(Math.PI * k) * 1.5))];
          const [mx, my] = at((i - 0.5) / steps);
          const [px, py] = at(i / steps);
          shape.quadraticCurveTo(mx, my + (wave ? lerp(0.4, 2.6, random()) * lip * 0.55 : 0), px, py);
        }
        shape.bezierCurveTo(x - lerp(ridge, hw, drop) * 0.9, y1 + lip * 0.5, x - ridge * 1.08, eave - roofH * 0.42, x - ridge, eave - roofH);
        return shape;
      };
      const slope = outline(1);
      const ribs = Math.round(w / (8 * size));
      const drawRibs = (color, width) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let i = 0; i <= ribs; i++) {
          const k = i / ribs * 2 - 1;
          ctx.moveTo(x + k * ridge, eave - roofH);
          ctx.quadraticCurveTo(x + k * ridge * 1.12, eave - roofH * 0.3, x + k * tip, eave + lip);
        }
        ctx.stroke();
      };
      fill(ctx, slope, vertical(ctx, eave - roofH, eave, c['roof-dark'], c.roof));
      inside(ctx, slope, () => {
        drawRibs(c['roof-dark'], 3.4 * size);
        drawRibs(mix(c.roof, c.snow, 0.3), 1.2 * size);
      });
      // A thick blanket of snow, thinning out before the eaves.
      const blanket = outline(0.72, true);
      ctx.save();
      ctx.clip(slope);
      ctx.translate(0, 3 * size);
      fill(ctx, blanket, alpha(c['roof-dark'], 0.55));
      ctx.restore();
      fill(ctx, blanket, vertical(ctx, eave - roofH, eave, c.snow, mix(c.snow, c['snow-shade'], 0.35), c['snow-shade']));
      inside(ctx, blanket, () => {
        drawRibs(alpha(c['snow-shade'], 0.6), 2.4 * size);
        ctx.fillStyle = linear(ctx, x - hw, 0, x + hw, 0, alpha(c.snow, 0.6), alpha(c.snow, 0), alpha(c['roof-dark'], 0.26));
        ctx.fillRect(x - tip, eave - roofH, tip * 2, roofH + lip);
        ctx.translate(0, -1.6 * size);
        line(ctx, blanket, c.snow, 2 * size);
      });
      // Snow lip hanging over the eaves, and the ridge with raised ends.
      line(ctx, path(`M${x - tip} ${eave - lip * 1.5}Q${x - hw * 0.8} ${eave + lip * 0.7} ${x} ${eave + lip * 0.7}Q${x + hw * 0.8} ${eave + lip * 0.7} ${x + tip} ${eave - lip * 1.5}`), c.snow, 3.4 * size);
      const top = eave - roofH;
      line(ctx, path(`M${x - ridge - 5 * size} ${top - 6 * size}Q${x - ridge + 4 * size} ${top} ${x - ridge + 14 * size} ${top}H${x + ridge - 14 * size}Q${x + ridge - 4 * size} ${top} ${x + ridge + 5 * size} ${top - 6 * size}`), c['roof-dark'], 5 * size);
      line(ctx, path(`M${x - ridge - 5 * size} ${top - 9 * size}Q${x - ridge + 4 * size} ${top - 3.4 * size} ${x - ridge + 14 * size} ${top - 3.4 * size}H${x + ridge - 14 * size}Q${x + ridge - 4 * size} ${top - 3.4 * size} ${x + ridge + 5 * size} ${top - 9 * size}`), c.snow, 3.6 * size);
    }
    function smallLantern(ctx, x, y, r) {
      line(ctx, path(`M${x} ${y - r * 2}V${y + r * 2.2}`), c['red-dark'], r * 0.16);
      if (night) glow(ctx, x, y, r * 5, c.glow, 0.45);
      fill(ctx, oval(x, y, r, r * 0.84), radial(ctx, x - r * 0.2, y, r * 1.1, night ? '#ffd07a' : c['red-light'], night ? '#f0592e' : c.red, c['red-dark']));
      ctx.fillStyle = c.gold;
      ctx.fillRect(x - r * 0.45, y - r * 1.02, r * 0.9, r * 0.24);
      ctx.fillRect(x - r * 0.45, y + r * 0.78, r * 0.9, r * 0.24);
    }
    // A bare tree with snow along the upper side of every branch.
    function snowTree(ctx, x, y, size, seed) {
      const random = noise(seed);
      const twigs = [];
      const grow = (px, py, angle, length, width, depth) => {
        const bend = lerp(-0.35, 0.35, random());
        const mid = [px + Math.cos(angle) * length * 0.5, py + Math.sin(angle) * length * 0.5];
        const end = [mid[0] + Math.cos(angle + bend) * length * 0.5, mid[1] + Math.sin(angle + bend) * length * 0.5];
        twigs.push([[px, py], mid, end, width]);
        if (!depth) return;
        const forks = depth > 2 ? 3 : 2;
        for (let i = 0; i < forks; i++) grow(...end, angle + bend + lerp(-0.75, 0.75, (i + 0.15 + random() * 0.7) / forks), length * lerp(0.62, 0.84, random()), width * 0.62, depth - 1);
      };
      grow(x, y, -Math.PI / 2 - 0.08, 62 * size, 9 * size, 5);
      for (const [color, dy, k] of [[c.tree, 0, 1], [c.snow, -0.34, 0.5]]) {
        ctx.strokeStyle = color;
        for (const [a, b, d, width] of twigs) {
          const lift = dy * width;
          ctx.lineWidth = Math.max(0.5, width * k);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1] + lift);
          ctx.quadraticCurveTo(b[0], b[1] + lift, d[0], d[1] + lift);
          ctx.stroke();
        }
      }
    }
    function paintTown(ctx) {
      const { sill, R } = room;
      const mid = W / 2;
      const u = R / 510; // The view is composed for a window of radius 510.
      const ground = sill - 34 * u;
      const hills = (color, low, base, height, seed) => {
        const shape = new Path2D();
        shape.moveTo(mid - R, sill);
        for (let x = -R; x <= R + 6; x += 6) {
          const k = x / u;
          shape.lineTo(mid + x, base - height * (0.6 + 0.26 * Math.sin(k * 0.0085 + seed) + 0.14 * Math.sin(k * 0.021 + seed * 2.7) + 0.035 * Math.sin(k * 0.07 + seed)));
        }
        shape.lineTo(mid + R, sill);
        fill(ctx, shape, vertical(ctx, base - height, base, color, low));
      };
      hills(c.hill, mix(c.hill, c['sky-low'], 0.75), ground - 96 * u, 190 * u, 1.1);
      hills(c['hill-near'], mix(c['hill-near'], c['sky-low'], 0.6), ground - 40 * u, 150 * u, 3.9);
      for (const [x, y, w, h] of [[-120, -74, 150, 62], [40, -82, 170, 70], [210, -70, 160, 66], [-255, -78, 140, 60]]) hall(ctx, mid + x * u, ground + y * u, w * u, h * u, 0.55 * u, 0.85);
      fill(ctx, path(`M${mid - R} ${ground - 72 * u}Q${mid - 100 * u} ${ground - 84 * u} ${mid + 120 * u} ${ground - 82 * u}T${mid + R} ${ground - 66 * u}V${sill}H${mid - R}Z`), vertical(ctx, ground - 84 * u, sill, mix(c['snow-shade'], c['hill-near'], 0.3), mix(c['snow-shade'], c.snow, 0.5), c.snow));
      // Drifts across the courtyard.
      for (const [x0, x1, y] of [[-250, 40, -46], [-60, 250, -28], [-190, 130, -8]]) {
        fill(ctx, path(`M${mid + x0 * u} ${ground + (y + 9) * u}Q${mid + (x0 + x1) / 2 * u} ${ground + (y - 11) * u} ${mid + x1 * u} ${ground + (y + 9) * u}Q${mid + (x0 + x1) / 2 * u} ${ground + (y + 3) * u} ${mid + x0 * u} ${ground + (y + 9) * u}Z`), alpha(c.snow, 0.6));
      }
      snowTree(ctx, mid + 452 * u, ground + 6 * u, 1.08 * u, 31);
      // Right: a two-storey pavilion. Left: the hall across the courtyard.
      hall(ctx, mid + 366 * u, ground - 92 * u, 128 * u, 100 * u, 0.8 * u);
      hall(ctx, mid + 366 * u, ground - 6 * u, 190 * u, 124 * u, 0.9 * u);
      hall(ctx, mid - 372 * u, ground, 300 * u, 200 * u, u);
      for (const x of [-452, -404, -340, -292]) smallLantern(ctx, mid + x * u, ground - 82 * u, 8.5 * u);
      for (const x of [322, 410]) smallLantern(ctx, mid + x * u, ground - 50 * u, 6.5 * u);
      fill(ctx, path(`M${mid - R} ${ground - 2 * u}Q${mid - 230 * u} ${ground - 12 * u} ${mid - 40 * u} ${ground + 10 * u}T${mid + R} ${ground + 2 * u}V${sill}H${mid - R}Z`), vertical(ctx, ground - 6 * u, sill, c.snow, mix(c.snow, c['snow-shade'], 0.6)));
      if (night) glow(ctx, mid - 372 * u, ground - 20 * u, 210 * u, c.glow, 0.3);
      else {
        // Morning haze between the roofs and the hills.
        ctx.fillStyle = vertical(ctx, ground - 190 * u, sill, `rgb(${c.sun} / 0)`, `rgb(${c.sun} / 0.22)`);
        ctx.fillRect(mid - R, ground - 190 * u, R * 2, 230 * u);
      }
    }

    /* ---------- The room ---------- */

    function windowHole(r = room.R) {
      const shape = new Path2D();
      const { cy, sill } = room;
      const a = Math.asin(clamp((sill - cy) / r, -1, 1));
      shape.arc(W / 2, cy, r, a, Math.PI - a, true);
      shape.closePath();
      return shape;
    }
    // A bar of turned wood: dark edge, body, and a light line on the upper left.
    function bar(ctx, shape, width) {
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.translate(width * 0.18, width * 0.3);
      line(ctx, shape, shade(0.28), width * 1.1);
      ctx.translate(-width * 0.18, -width * 0.3);
      line(ctx, shape, c['wood-dark'], width);
      ctx.translate(-width * 0.08, -width * 0.08);
      line(ctx, shape, c.wood, width * 0.68);
      ctx.translate(-width * 0.12, -width * 0.12);
      line(ctx, shape, c['wood-light'], width * 0.22);
      ctx.restore();
    }
    function paintWall(ctx) {
      const { sill, R, cy } = room;
      const wall = new Path2D();
      wall.rect(0, 0, W, sill + 2);
      wall.addPath(windowHole());
      ctx.fillStyle = vertical(ctx, 0, sill, c.wall, c.wall, c['wall-low']);
      ctx.fill(wall, 'evenodd');
      ctx.save();
      ctx.clip(wall, 'evenodd');
      // Uneven plaster: wide, barely visible clouds of light and shade.
      const random = noise(23);
      for (let i = 0; i < 26; i++) {
        const [x, y, r] = [random() * W, random() * sill, lerp(70, 210, random()) * Math.max(s, 0.8)];
        ctx.fillStyle = i % 2 ? radial(ctx, x, y, r, '#ffffff24', '#ffffff00') : radial(ctx, x, y, r, shade(0.045), shade(0));
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // The deep ring throws a soft shadow on the wall.
      const [cx, sy, near, far] = [W / 2 + 7 * s, cy + 10 * s, R - 6 * s, R + 46 * s];
      const cast = ctx.createRadialGradient(cx, sy, near, cx, sy, far);
      for (const [stop, a] of [[0, 0.34], [0.25, 0.2], [0.55, 0.075], [1, 0]]) cast.addColorStop(stop, shade(a));
      ctx.fillStyle = cast;
      ctx.fillRect(0, 0, W, sill);
      ctx.restore();
    }
    function paintWindow(ctx) {
      const { R, cy, sill } = room;
      const mid = W / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, sill + 1);
      ctx.clip();
      const ring = r => oval(mid, cy, r, r);
      const [outer, inner] = [R - 24 * s, R - 72 * s];
      // Lattice between two rings: linked squares and bars, turned around the circle.
      const count = Math.round(TAU * R / (62 * s) / 4) * 4;
      const bars = new Path2D();
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU;
        const y = cy + Math.sin(a) * R;
        if (y < -80 * s || y > sill + 60 * s) continue;
        const turn = new DOMMatrix().translate(mid, cy).rotate(a * 360 / TAU);
        const reach = TAU / count * (outer + inner) / 2 - 5 * s; // Arms meet the neighboring bars.
        const [m, q] = [(outer + inner) / 2, 10 * s];
        bars.addPath(path(i % 2 ? `M${inner} 0H${m - q}M${m + q} 0H${outer}M${m - q} ${-q}H${m + q}V${q}H${m - q}ZM${m} ${-q}V${-reach}M${m} ${q}V${reach}` : `M${inner} ${-5 * s}H${outer}M${inner} ${5 * s}H${outer}`), turn);
      }
      bar(ctx, bars, 4.6 * s);
      for (const k of [-0.37, 0.37]) {
        const x = mid + k * R;
        const h = Math.sqrt(Math.max(0, inner ** 2 - (x - mid) ** 2));
        bar(ctx, path(`M${x} ${cy - h}V${sill}`), 5 * s);
      }
      bar(ctx, ring(inner), 7 * s);
      bar(ctx, ring(outer), 5 * s);
      bar(ctx, ring(R - 6 * s), 25 * s);
      line(ctx, ring(R - 16 * s), c['wood-dark'], 1.6 * s);
      line(ctx, ring(R + 1 * s), alpha(c['gold-light'], 0.55), 1.3 * s);
      ctx.restore();
    }
    // Morning sun through the panes, lying in soft slanted patches on the table. Painted
    // tiny and enlarged, which blurs the edges for free.
    function paintSunlight(ctx) {
      if (night) return;
      const small = document.createElement('canvas');
      const shrink = 9 * s;
      small.width = Math.max(2, Math.ceil(W / shrink));
      small.height = Math.max(2, Math.ceil((H - room.table) / shrink));
      const pen = small.getContext('2d');
      pen.scale(1 / shrink, 1 / shrink);
      const depth = H - room.table;
      pen.fillStyle = vertical(pen, 0, depth, 'rgb(255 244 208 / .75)', 'rgb(255 238 190 / .3)');
      for (const [x, w] of [[0.27, 0.075], [0.355, 0.075], [0.47, 0.1], [0.58, 0.1], [0.72, 0.075], [0.805, 0.075]]) {
        for (const [a, b] of [[0.03, 0.27], [0.33, 0.62], [0.7, 1.1]]) {
          const edge = (u, k) => `${W * (0.5 + (u - 0.5) * (1 + k * 0.22)) + k * depth * 0.55} ${depth * k}`;
          pen.fill(path(`M${edge(x, a)}L${edge(x + w, a)}L${edge(x + w, b)}L${edge(x, b)}Z`));
        }
      }
      ctx.save();
      ctx.clip(tableTop());
      ctx.globalCompositeOperation = 'soft-light';
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small, 0, room.table, small.width * shrink, small.height * shrink);
      ctx.restore();
    }
    function paintSill(ctx) {
      const { sill } = room;
      const [back, front, low] = [sill, sill + 21 * v, sill + 34 * v];
      ctx.fillStyle = vertical(ctx, back, front, mix(c.wood, c['wood-dark'], 0.25), c.wood, c['wood-light']);
      ctx.fillRect(0, back, W, front - back);
      const random = noise(9);
      for (let i = 0; i < W / 16; i++) line(ctx, path(`M${random() * W} ${lerp(back + 2, front - 2, random())}h${lerp(40, 190, random())}`), random() < 0.6 ? alpha(c['wood-dark'], 0.2) : alpha(c['wood-light'], 0.35), lerp(0.6, 1.4, random()));
      ctx.fillStyle = vertical(ctx, back, back + 9 * v, shade(0.4), shade(0));
      ctx.fillRect(0, back, W, 9 * v);
      ctx.fillStyle = vertical(ctx, front, low, c['wood-light'], c.wood, c['wood-dark']);
      ctx.fillRect(0, front, W, low - front);
      ctx.fillStyle = alpha(c['gold-light'], 0.5);
      ctx.fillRect(0, front - 0.8, W, 1.4 * s);
      // Panelling below the sill, mostly in the table's shade.
      ctx.fillStyle = vertical(ctx, low, low + 80 * v, mix(c['wood-dark'], '#000000', night ? 0.35 : 0.1), night ? c['wood-dark'] : mix(c['wood-dark'], c.wood, 0.4));
      ctx.fillRect(0, low, W, H - low);
    }
    // The near end of a big round table: only the far part of its rim is in view.
    function tableTop(lift = 0, grow = 1) {
      return oval(W / 2, room.table + room.round * K + lift, room.round * grow);
    }
    function paintTable(ctx) {
      const y = room.table;
      line(ctx, tableTop(-1 * s), shade(0.35), 12 * s);
      fill(ctx, tableTop(-3 * s, 1.002), c['table-dark']);
      const top = tableTop();
      fill(ctx, top, vertical(ctx, y, H, mix(c.table, c['table-light'], 0.55), c.table, mix(c.table, c['table-dark'], 0.45)));
      inside(ctx, top, () => {
        // Grain follows the turned rim, so it bends with the table's edge.
        const random = noise(41);
        const bend = W * 1.12 / room.round;
        for (let i = 0; i < 110; i++) {
          const k = 1 - random() ** 1.4 * 0.36;
          const rx = room.round - (1 - k) * W * 1.12;
          const a = lerp(-0.56, 0.56, random()) * bend - Math.PI / 2;
          const arc = new Path2D();
          arc.ellipse(W / 2, y + room.round * K, rx, rx * K, 0, a, a + lerp(0.03, 0.22, random()) * bend);
          line(ctx, arc, random() < 0.6 ? alpha(c['table-dark'], lerp(0.05, 0.2, random())) : alpha(c['table-light'], 0.28), lerp(0.8, 3.4, random()) * s);
        }
        line(ctx, tableTop(1.5 * s), alpha(c['gold-light'], 0.75), 2.4 * s);
        line(ctx, tableTop(12 * s, 0.999), alpha(c['table-dark'], 0.55), 3 * s);
        line(ctx, tableTop(13.4 * s, 0.999), c.gold, 1.5 * s);
        // The window mirrored in the varnish.
        ctx.save();
        ctx.translate(W / 2, y);
        ctx.scale(1, 0.26 * v / s);
        ctx.fillStyle = radial(ctx, 0, 0, room.R * 0.95, [0, night ? '#8fa8ff30' : '#fffaf0a0'], [0.55, night ? '#8fa8ff1c' : '#fffaf050'], [1, night ? '#8fa8ff00' : '#fffaf000']);
        ctx.fillRect(-room.R, 0, room.R * 2, room.R);
        ctx.restore();
      });
    }

    /* ---------- Dishes. Units are pixels at 1440x820; y = 0 is the middle of the foot. ---------- */

    function blueBand(ctx, x, y, r, size) {
      // A scrolling vine around the belly of a bowl, foreshortened toward its sides.
      ctx.strokeStyle = c.cobalt;
      ctx.fillStyle = c.cobalt;
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.42;
        const px = x + Math.sin(a) * r;
        const py = y + Math.cos(a) * r * K;
        const k = Math.cos(a);
        at(ctx, px, py, size, () => {
          ctx.scale(Math.max(0.2, k), 1);
          ctx.lineWidth = 1.5;
          ctx.stroke(path(i % 2 ? 'M-8 2C-4 -6 4 -6 5 -1C5 3 0 3 0 0M5 -1C7 3 9 3 11 0' : 'M-8 -1C-4 5 4 5 6 1'));
          ctx.fill(path(i % 2 ? 'M-3 -5q-3 -4 -7 -2q3 4 7 2' : 'M0 -6c3 1 4 4 0 7c-4 -3 -3 -6 0 -7M-6 -2q3 0 4 4q-4 0 -4 -4M6 -2q-3 0 -4 4q4 0 4 -4'));
        });
      }
    }
    function bowl(ctx, x, y, r, h, content) {
      const lip = r * 0.07;
      const china = tone('china');
      grounded(ctx, x, y, r * 0.72, 0.5);
      const body = wheel(ctx, x, y, [[r * 0.46, 0], [r * 0.45, h * 0.12], [r * 0.72, h * 0.3], [r * 0.93, h * 0.66], [r, h]], china, 0.3);
      inside(ctx, body, () => {
        blueBand(ctx, x, y - h * 0.68, r * 0.9, r / 52);
        // Window glint on the glaze.
        fill(ctx, path(`M${x - r * 0.72} ${y - h * 0.46}Q${x - r * 0.64} ${y - h * 0.1} ${x - r * 0.42} ${y + h * 0.02}Q${x - r * 0.52} ${y - h * 0.18} ${x - r * 0.6} ${y - h * 0.4}Z`), '#ffffffd0');
      });
      mouth(ctx, x, y - h, r, lip, china, content, 0.84);
      line(ctx, oval(x, y - h, r - lip * 0.5, (r - lip * 0.5) * K), alpha(c.cobalt, 0.75), r * 0.025);
    }
    function plate(ctx, x, y, rx, depth = K, pattern = null) {
      const ry = rx * depth;
      grounded(ctx, x, y + 3, rx * 0.94, 0.42, ry * 0.94);
      fill(ctx, oval(x, y + 6, rx * 0.985, ry), wrap(ctx, x, rx, tone('china')));
      fill(ctx, oval(x, y, rx, ry), linear(ctx, x - rx, y - ry, x + rx, y + ry, c['china-light'], c.china, mix(c.china, c['china-dark'], 0.55)));
      pattern?.();
      // The well: its far-left wall is in shade, its near-right wall catches light.
      const well = oval(x, y + ry * 0.03, rx * 0.72, ry * 0.7);
      fill(ctx, well, linear(ctx, x - rx * 0.7, y - ry * 0.7, x + rx * 0.7, y + ry * 0.7, mix(c.china, c['china-dark'], 0.6), c.china, c['china-light']));
      line(ctx, well, alpha(c['china-dark'], 0.6), 0.8);
      line(ctx, oval(x, y - 0.4, rx - 1.1, ry - 0.9), '#ffffffe0', 1.3);
    }

    function dumpling(ctx, x, y, size, turn, seed) {
      const random = noise(seed);
      at(ctx, x, y, size, () => {
        fill(ctx, oval(2.5, 9, 28, 11), alpha(c['bamboo-dark'], 0.5));
        const body = path('M-28 6C-30 -8 -17 -19 1 -19C18 -19 30 -8 28 6C26 15 14 18.5 0 18.5C-14 18.5 -26 15 -28 6Z');
        fill(ctx, body, radial(ctx, -8, -5, 38, [0, c['dough-light']], [0.42, mix(c['dough-light'], c.dough, 0.7)], [0.8, mix(c.dough, c['dough-dark'], 0.42)], [1, c['dough-dark']]));
        inside(ctx, body, () => {
          // Filling shows faintly through the thin skin.
          fill(ctx, oval(3, 9, 17, 8), radial(ctx, 3, 8, 17, alpha(c['leaf-light'], 0.34), alpha(c['leaf-light'], 0)));
          fill(ctx, oval(8, 17, 26, 5), alpha(c['dough-dark'], 0.4));
        });
        // The pinched seam: a wavy crest with folds running into the belly.
        const crest = [];
        for (let i = 0; i <= 8; i++) {
          const a = Math.PI * (1.04 + 0.92 * i / 8);
          crest.push([Math.cos(a) * 28.5, 5 + Math.sin(a) * 25.5]);
        }
        const lobes = crest.slice(1).map(([px, py], i) => {
          const [ax, ay] = crest[i];
          const [mx, my] = [(ax + px) / 2, (ay + py) / 2];
          const d = Math.hypot(mx, my - 5) || 1;
          return `Q${mx + mx / d * 6.5} ${my + (my - 5) / d * 6.5} ${px} ${py}`;
        });
        const seam = path(`M${crest[0]}${lobes.join('')}Q16 -13 0 -13Q-16 -13 ${crest[0]}Z`);
        fill(ctx, seam, vertical(ctx, -26, 4, c['dough-light'], c.dough));
        line(ctx, path('M-27 3Q-16 -12.5 0 -12.5Q16 -12.5 27 3'), alpha(c['dough-dark'], 0.55), 1.5);
        for (let i = 1; i < 8; i++) {
          const [px, py] = crest[i];
          const reach = lerp(0.42, 0.56, random());
          const fold = path(`M${px} ${py}Q${px * 0.86 + 2} ${py * 0.72} ${px * reach} ${py * reach + 4}`);
          line(ctx, fold, alpha(c['dough-dark'], 0.75), 1.25);
          ctx.save();
          ctx.translate(-1.6, 0);
          line(ctx, fold, '#ffffffb0', 1.1);
          ctx.restore();
        }
        // Wet shine.
        fill(ctx, path('M-20 1C-19 -5 -13 -9 -7 -9.5C-12 -6 -15 -2 -16 3C-17 6 -20.5 5 -20 1Z'), '#ffffffe0');
      }, turn);
    }
    function steamer(ctx, x, y) {
      const r = 122;
      const wood = tone('bamboo');
      grounded(ctx, x, y, r, 0.55);
      const tier = (h0, h1) => {
        const shape = turned(x, y, [[r, h0], [r, h1]]);
        fill(ctx, shape, wrap(ctx, x, r, wood));
        inside(ctx, shape, () => {
          // Two bent hoops with a gap, pinned by split cane.
          const hoop = (h, width, color) => {
            const arc = new Path2D();
            arc.ellipse(x, y - h, r - 0.5, r * K, 0, 0, Math.PI);
            line(ctx, arc, color, width);
          };
          hoop(h0 + 1, 3, alpha(c['bamboo-dark'], 0.9));
          hoop(h0 + 7, 1, alpha(c['bamboo-dark'], 0.55));
          hoop((h0 + h1) / 2, 2.4, alpha(c['bamboo-dark'], 0.62));
          hoop((h0 + h1) / 2 - 2, 1, alpha(c['bamboo-light'], 0.8));
          hoop(h1 - 6, 1, alpha(c['bamboo-dark'], 0.4));
          for (const a of [0.72, 1.62, 2.5]) {
            const [px, py] = [x + Math.cos(a) * r, y + Math.sin(a) * r * K];
            for (const dx of [-5, 0, 5]) line(ctx, path(`M${px + dx} ${py - h0 - 7}v${-(h1 - h0) * 0.6}`), dx ? c['bamboo-dark'] : c['bamboo-light'], 2.6);
          }
        });
      };
      tier(0, 28);
      line(ctx, oval(x, y - 28, r - 1), c['bamboo-dark'], 2.5);
      tier(29, 60);
      const top = y - 60;
      fill(ctx, oval(x, top, r), linear(ctx, x - r, 0, x + r, 0, c['bamboo-light'], c.bamboo, mix(c.bamboo, c['bamboo-dark'], 0.4)));
      line(ctx, oval(x, top, r - 4), alpha(c['bamboo-dark'], 0.55), 1.1);
      line(ctx, oval(x, top, r - 0.8), alpha(c['bamboo-light'], 0.9), 1.2);
      const inner = oval(x, top + 1, r - 9);
      fill(ctx, inner, linear(ctx, x - r, 0, x + r, 0, c['bamboo-dark'], mix(c['bamboo-dark'], c.bamboo, 0.5), c.bamboo));
      inside(ctx, inner, () => {
        const floor = oval(x, top + 10, r - 10);
        fill(ctx, floor, c.bamboo);
        inside(ctx, floor, () => {
          for (let i = -11; i <= 11; i++) line(ctx, path(`M${x + i * 11 - 16} ${top - 60}L${x + i * 11 + 16} ${top + 80}`), alpha(c['bamboo-dark'], 0.6), 2);
          // Cabbage leaves keep the dumplings from sticking.
          for (const [dx, dy, k, turn] of [[-46, 6, 1, -0.3], [50, 18, 1, 0.5], [0, -14, 1, 0], [4, 40, 1.1, 0.2]]) {
            at(ctx, x + dx, top + dy, k, () => {
              const leaf = path('M-52 4C-56 -10 -40 -20 -26 -18C-16 -26 4 -26 14 -20C32 -24 52 -12 52 2C54 14 36 22 22 19C8 27 -12 26 -22 20C-38 23 -52 16 -52 4Z');
              fill(ctx, leaf, radial(ctx, 0, 0, 56, mix(c['leaf-light'], '#ffffff', 0.62), c['leaf-light'], c.leaf));
              for (const q of [-14, -6, 4, 12]) line(ctx, path(`M-40 2Q0 ${q * 0.4} 40 ${q}`), '#ffffff70', 1.1);
            }, turn);
          }
        });
        ctx.fillStyle = vertical(ctx, top - r * K, top, shade(0.42), shade(0));
        ctx.fillRect(x - r, top - r * K, r * 2, r * K);
      });
      // Back to front, so each one overlaps the last.
      [[-33, -29, 0.86, -0.1], [31, -30, 0.86, 0.12], [-77, -9, 0.92, -0.28], [1, -11, 0.94, 0.03], [78, -8, 0.92, 0.25], [-42, 12, 1, -0.12], [40, 13, 1, 0.14]]
        .forEach(([dx, dy, k, turn], i) => dumpling(ctx, x + dx, top + dy, k, turn, 60 + i));
      // The near wall of the basket hides their feet.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - r - 2, top, r * 2 + 4, r);
      ctx.clip();
      const near = oval(x, top, r);
      near.addPath(oval(x, top + 1, r - 9));
      ctx.fillStyle = linear(ctx, x - r, 0, x + r, 0, c['bamboo-light'], c.bamboo, mix(c.bamboo, c['bamboo-dark'], 0.4));
      ctx.fill(near, 'evenodd');
      line(ctx, oval(x, top, r - 4), alpha(c['bamboo-dark'], 0.55), 1.1);
      line(ctx, oval(x, top + 0.6, r - 9), alpha(c['bamboo-dark'], 0.8), 1);
      ctx.restore();
    }

    function hotPot(ctx, x, y) {
      const metal = tone('copper');
      grounded(ctx, x, y, 78, 0.6);
      const stand = wheel(ctx, x, y, [[62, 0], [60, 5], [45, 12], [39, 26], [42, 34]], metal, 0.5);
      // Air holes glow with charcoal.
      inside(ctx, stand, () => {
        for (const a of [-0.8, 0, 0.8]) {
          const hole = oval(x + Math.sin(a) * 42, y - 15 + Math.cos(a) * 18, 7 * Math.cos(a), 5);
          fill(ctx, hole, c['red-dark']);
          fill(ctx, oval(x + Math.sin(a) * 42, y - 13 + Math.cos(a) * 18, 5 * Math.cos(a), 3), '#ff9a3c');
        }
      });
      const BELLY = [[42, 30], [70, 38], [99, 58], [110, 82], [111, 102]];
      const R0 = 114;
      wheel(ctx, x, y, BELLY, metal, 0.35);
      const belly = turned(x, y, BELLY);
      inside(ctx, belly, () => {
        // Hammer marks catch the light in rows; a chased band runs under the rim.
        const random = noise(77);
        for (let row = 0; row < 4; row++) {
          for (let i = -9; i <= 9; i++) {
            const a = (i + (row % 2) / 2) * 0.17 + lerp(-0.02, 0.02, random());
            const r = 109 - row * 5;
            fill(ctx, oval(x + Math.sin(a) * r, y - 80 + row * 11 + Math.cos(a) * r * K, 5.4 * Math.cos(a) + 0.6, 3.1), row % 2 ? alpha(c['copper-light'], 0.2) : alpha(c['copper-dark'], 0.18));
          }
        }
        const arc = h => { const p = new Path2D(); p.ellipse(x, y - h, 111, 111 * K, 0, 0, Math.PI); return p; };
        line(ctx, arc(93), alpha(c['copper-dark'], 0.7), 1.4);
        line(ctx, arc(91.6), alpha(c['copper-light'], 0.75), 1);
      });
      // Ring handles held by bosses.
      for (const dir of [-1, 1]) {
        const hx = x + dir * 110;
        line(ctx, oval(hx + dir * 6, y - 66, 9, 14, dir * -0.25), c['copper-dark'], 5.4);
        line(ctx, oval(hx + dir * 6 - 0.8, y - 66.8, 9, 14, dir * -0.25), dir < 0 ? c['copper-light'] : c.copper, 2.6);
        fill(ctx, oval(hx, y - 79, 6.5, 6), radial(ctx, hx - 2, y - 81, 8, c['copper-light'], c.copper, c['copper-dark']));
      }
      const top = y - 102;
      fill(ctx, oval(x, top + 2.4, R0), c['copper-dark']);
      mouth(ctx, x, top, R0, 9, metal, linear(ctx, x - 90, top - 30, x + 90, top + 40, '#f7d9a0', '#eaae5e', '#c9773a'), 0.88);
      line(ctx, oval(x, top - 0.4, R0 - 1.4), alpha(c['copper-light'], 0.95), 1.6);
      paintBroth(ctx, x, top + 6);
    }
    // What simmers in the moat, sorted back to front around the chimney.
    function paintBroth(ctx, x, y) {
      const ball = (r, light, base, dark) => () => {
        fill(ctx, oval(0, 0, r, r * 0.88), radial(ctx, -r * 0.35, -r * 0.4, r * 1.45, light, base, dark));
        fill(ctx, oval(-r * 0.35, -r * 0.42, r * 0.22, r * 0.14, -0.5), '#ffffffc0');
      };
      const greens = () => {
        for (const [a, k] of [[-0.9, 0.9], [-0.35, 1.05], [0.25, 1], [0.8, 0.85]]) {
          at(ctx, 0, 6, k, () => {
            const leaf = path('M0 0C-8 -6 -11 -16 -6 -22C-3 -26 3 -26 6 -22C11 -16 8 -6 0 0Z');
            fill(ctx, leaf, linear(ctx, -9, -20, 9, 0, c['leaf-light'], c.leaf, c['leaf-dark']));
            line(ctx, path('M0 0Q-1 -10 0 -21M0 -7L-5 -13M0 -7L5 -13M0 -13L-4 -18M0 -13L4 -18'), alpha(c['celadon-light'], 0.75), 0.9);
          }, a);
        }
      };
      const tofu = () => {
        const face = (d, color) => fill(ctx, path(d), color);
        face('M-12 -5L1 -10L13 -5L0 1Z', '#fffdf2');
        face('M-12 -5L0 1V9L-12 3Z', '#f3e6c8');
        face('M13 -5L0 1V9L13 3Z', '#d9c094');
      };
      const shiitake = () => {
        fill(ctx, oval(0, 1.5, 13, 9), '#4a2413');
        fill(ctx, oval(0, 0, 13, 8.6), radial(ctx, -4, -4, 17, '#b9794a', '#8a4d2a', '#54290f'));
        for (const a of [0, 1.05, 2.1]) flat(ctx, 0, -0.5, () => {
          ctx.scale(1, 1.35);
          ctx.rotate(a);
          fill(ctx, path('M-9 0Q0 -2.6 9 0Q0 2.6 -9 0Z'), '#f6dfb6');
        });
      };
      const shrimp = () => {
        const arc = [[-10, 5], [-11, -4], [-3, -10], [7, -7], [11, 1]];
        fill(ctx, ribbon(arc, [4, 9, 10, 8, 4]), linear(ctx, -10, -10, 10, 6, '#ffc9a0', '#f58552', '#d9512f'));
        for (const [a, b] of [['-12 -1', '-6 0'], ['-9 -8', '-4 -4'], ['-1 -13', '0 -6'], ['6 -11', '4 -4'], ['11 -5', '7 -2']]) line(ctx, path(`M${a}L${b}`), '#fff0e0c0', 1.5);
        fill(ctx, path('M10 0L17 -1L15 4L19 7L10 5Z'), '#e2562f');
      };
      const corn = () => {
        fill(ctx, oval(0, 3, 10, 7), '#b9771a');
        fill(ctx, oval(0, 0, 10, 7), '#fff0b8');
        for (let i = 0; i < 12; i++) fill(ctx, oval(Math.cos(i / 12 * TAU) * 8, Math.sin(i / 12 * TAU) * 5.4, 2.2, 1.8), i % 2 ? '#ffcf4a' : '#f6b52c');
      };
      const items = [[-1.95, greens, 1], [-1.3, ball(9, '#e2a279', '#a5613f', '#6b3620'), 1], [-0.85, tofu, 0.9], [-0.45, shiitake, 0.9], [-0.05, corn, 1], [0.32, shrimp, 0.95], [0.72, tofu, 1.05],
        [1.08, ball(10, '#e8a880', '#a5613f', '#6b3620'), 1], [1.4, ball(10.5, '#ffffff', '#f3e3cd', '#c79d78'), 1], [1.8, greens, 1.05], [2.2, shiitake, 1], [2.58, shrimp, 1], [2.95, tofu, 1], [3.38, corn, 1], [3.75, greens, 0.85], [4.1, ball(9, '#ffffff', '#f3e3cd', '#c79d78'), 0.95]];
      const put = back => items.map(([a, paint, k]) => ({ x: x + Math.cos(a) * 69, y: y + Math.sin(a) * 69 * K, paint, k })).filter(item => (item.y < y) === back)
        .sort((a, b) => a.y - b.y).forEach(item => {
          fill(ctx, oval(item.x + 1, item.y + 5, 15, 6), 'rgb(120 50 12 / .35)');
          at(ctx, item.x, item.y, item.k, item.paint);
        });
      put(true);
      // The chimney rises out of the moat.
      const metal = tone('copper');
      fill(ctx, oval(x + 3, y + 3, 42), 'rgb(110 44 12 / .4)');
      const pipe = [[37, 0], [31, 12], [25, 36], [23, 52]];
      const shape = wheel(ctx, x, y, pipe, metal, 0.2);
      inside(ctx, shape, () => {
        for (const h of [16, 19]) {
          const arc = new Path2D();
          arc.ellipse(x, y - h, 31, 31 * K, 0, 0, Math.PI);
          line(ctx, arc, h === 16 ? alpha(c['copper-dark'], 0.65) : alpha(c['copper-light'], 0.8), 1.1);
        }
      });
      wheel(ctx, x, y, [[23, 50], [29, 54], [29, 59]], metal, 0.2);
      fill(ctx, oval(x, y - 59, 29), linear(ctx, x - 29, 0, x + 29, 0, c['copper-light'], c.copper, c['copper-dark']));
      fill(ctx, oval(x, y - 58.6, 21), '#2c0d07');
      fill(ctx, oval(x + 1, y - 56, 17, 6), radial(ctx, x, y - 55, 17, '#ffcf6a', '#ff7a2a', '#7a1c0a'));
      put(false);
      // Oil beads and scallion rings.
      const random = noise(12);
      for (let i = 0; i < 26; i++) {
        const a = random() * TAU;
        const r = lerp(46, 92, random());
        const [px, py] = [x + Math.cos(a) * r, y + Math.sin(a) * r * K];
        if (i % 3) fill(ctx, oval(px, py, 2.2, 1.2), '#fff2c890');
        else line(ctx, oval(px, py, 2.8, 1.7), c.leaf, 1.3);
      }
    }

    function fish(ctx, x, y) {
      const [rx, depth] = [172, 0.375]; // An oval platter: longer than it is deep.
      const ry = rx * depth;
      plate(ctx, x, y, rx, depth, () => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, depth);
        // Painted border, drawn from above: waves, then lotus heads with leaves.
        line(ctx, oval(0, 0, 163, 163), c.cobalt, 2.6);
        line(ctx, oval(0, 0, 130, 130), c.cobalt, 2.2);
        const count = 28;
        for (let i = 0; i < count; i++) {
          ctx.save();
          ctx.rotate(i / count * TAU);
          ctx.translate(0, -146);
          if (i % 2) {
            fill(ctx, path('M0 -11C5 -6 6 3 0 9C-6 3 -5 -6 0 -11ZM-3 8C-10 7 -13 0 -12 -7C-6 -5 -3 1 -3 8ZM3 8C10 7 13 0 12 -7C6 -5 3 1 3 8Z'), c.cobalt);
          } else {
            line(ctx, path('M-15 4C-9 -10 6 -9 6 0C6 7 -3 6 -2 0M6 0C9 7 14 6 17 2'), c.cobalt, 2.6);
          }
          ctx.restore();
        }
        ctx.restore();
      });
      const sauce = oval(x + 2, y + 6, rx * 0.68, ry * 0.62);
      fill(ctx, sauce, linear(ctx, x - 110, y - 30, x + 110, y + 40, mix(c.sauce, c['fish-light'], 0.35), c.sauce, mix(c.sauce, '#000000', 0.25)));
      line(ctx, oval(x + 1, y + 5, rx * 0.67, ry * 0.6), '#ffd9a060', 1.4);
      at(ctx, x + 4, y - 4, 1.02, () => {
        fill(ctx, path('M-120 10C-80 36 40 40 100 16L146 28L100 4Z'), 'rgb(50 14 4 / .5)');
        const glaze = vertical(ctx, -46, 28, c['fish-light'], c.fish, mix(c.fish, c['fish-dark'], 0.5), c['fish-dark']);
        const fin = (d, rays) => {
          fill(ctx, path(d), glaze);
          line(ctx, path(d), alpha(c['fish-dark'], 0.7), 1);
          for (const ray of rays) line(ctx, path(ray), alpha(c['fish-dark'], 0.6), 1.1);
        };
        fin('M-50 -38C-40 -56 -20 -62 2 -58C20 -57 38 -50 56 -34L40 -26Z', ['M-36 -40L-28 -57', 'M-22 -40L-14 -59', 'M-8 -40L1 -57', 'M8 -38L17 -54', 'M24 -34L34 -47']);
        fin('M94 -14C108 -20 124 -38 148 -46C142 -28 138 -14 142 0C146 14 150 20 146 27C126 22 108 14 94 6Z', ['M104 -10L140 -36', 'M106 -6L138 -20', 'M106 -3L139 -4', 'M106 1L140 10', 'M104 4L140 21']);
        fin('M22 20C32 30 44 34 56 30C56 24 58 18 62 13Z', ['M34 22L44 30', 'M44 19L53 28']);
        const body = path('M-132 -4C-126 -20 -98 -40 -52 -43C-6 -46 46 -36 78 -20C90 -14 96 -14 102 -13V6C86 12 46 25 -8 26C-62 27 -106 20 -126 7C-129 5 -124 2 -122 1C-127 1 -133 0 -132 -4Z');
        fill(ctx, body, glaze);
        inside(ctx, body, () => {
          // Belly in shade, back glossy with sauce.
          ctx.fillStyle = vertical(ctx, -8, 24, alpha(c['fish-dark'], 0), alpha(c['fish-dark'], 0.75));
          ctx.fillRect(-134, -8, 240, 40);
          // Rows of scales, fading toward the belly.
          for (let row = 0; row < 8; row++) for (let i = 0; i < 24; i++) {
            const [px, py] = [-72 + i * 7.4 + (row % 2) * 3.7, -42 + row * 7];
            line(ctx, path(`M${px} ${py - 3.4}q4.6 3.4 0 7`), alpha(row < 4 ? c['fish-light'] : c['fish-dark'], row < 4 ? 0.5 : 0.32), 1);
          }
          // Scored to the bone: white flesh opens between crisp edges.
          for (const px of [-52, -24, 5, 34, 60]) {
            const k = 1 - Math.abs(px + 6) / 150;
            const cutShape = path(`M${px - 5 * k} ${-34 * k - 3}C${px + 7} ${-20 * k} ${px + 12} ${-4 * k} ${px + 9} ${17 * k}C${px + 1} ${6 * k} ${px - 7} ${-14 * k} ${px - 5 * k} ${-34 * k - 3}Z`);
            fill(ctx, cutShape, linear(ctx, px - 6, 0, px + 12, 0, '#fff1d6', '#f4cf9d', '#c9824a'));
            line(ctx, cutShape, alpha(c['fish-dark'], 0.85), 1.5);
          }
        });
        line(ctx, path('M-78 -39C-66 -24 -66 2 -80 21'), c['fish-dark'], 2.4);
        line(ctx, path('M-81 -37C-70 -24 -70 2 -83 19'), alpha(c['fish-light'], 0.85), 1.4);
        line(ctx, path('M-122 1Q-114 1 -108 5'), c['fish-dark'], 1.8);
        fill(ctx, oval(-103, -13, 6.4, 5.8), c['fish-dark']);
        fill(ctx, oval(-103, -13.2, 5, 4.4), radial(ctx, -104, -14.5, 6, '#fff6dc', '#f2d3a0', '#a86a35'));
        fill(ctx, oval(-103.2, -13, 3.1, 2.9), '#2a0e06');
        fill(ctx, oval(-104.4, -14.4, 1, 0.9), '#ffffff');
        fin('M-62 0C-50 -6 -38 -4 -28 6C-38 14 -52 14 -62 8Z', ['M-58 3L-34 3', 'M-58 5L-36 8']);
        // Long wet highlights along the back.
        for (const [d, w] of [['M-108 -24Q-98 -31 -88 -34', 2.4], ['M-62 -36Q-28 -40 -2 -37', 3], ['M14 -34Q40 -30 62 -21', 2.6], ['M112 -17Q124 -24 134 -34', 1.8]]) line(ctx, path(d), '#fff3d6c8', w);
        // Shredded scallion, ginger and chilli.
        const random = noise(19);
        for (let i = 0; i < 46; i++) {
          const a = random() * TAU;
          const d = random() ** 0.7;
          const [px, py] = [2 + Math.cos(a) * d * 52, -22 + Math.sin(a) * d * 14];
          const turn = lerp(-0.7, 0.7, random());
          const l = lerp(13, 25, random());
          const strand = path(`M${px - Math.cos(turn) * l / 2} ${py - Math.sin(turn) * l / 2}q${l * 0.4} ${lerp(-9, 5, random())} ${Math.cos(turn) * l} ${Math.sin(turn) * l}`);
          const kind = random();
          ctx.save();
          ctx.translate(0.7, 1.7);
          line(ctx, strand, 'rgb(60 18 6 / .45)', 2.3);
          ctx.restore();
          line(ctx, strand, kind < 0.52 ? mix(c.leaf, c['leaf-light'], random()) : kind < 0.8 ? '#f7eccb' : c.red, lerp(1.6, 2.5, random()));
        }
      });
    }

    function orange(ctx, x, y, r, seed, leafy) {
      const random = noise(seed);
      const ball = oval(x, y, r, r * 0.93);
      fill(ctx, ball, radial(ctx, x - r * 0.34, y - r * 0.38, r * 1.5, [0, c['orange-light']], [0.38, c.orange], [0.8, c['orange-dark']], [1, mix(c['orange-dark'], c.orange, 0.4)]));
      inside(ctx, ball, () => {
        for (let i = 0; i < 46; i++) {
          const a = random() * TAU;
          const d = Math.sqrt(random()) * r * 0.95;
          fill(ctx, oval(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.028, r * 0.024), random() < 0.5 ? alpha(c['orange-dark'], 0.4) : alpha(c['orange-light'], 0.55));
        }
      });
      fill(ctx, oval(x - r * 0.4, y - r * 0.48, r * 0.24, r * 0.13, -0.6), '#ffffffa0');
      const [sx, sy] = [x + r * 0.14, y - r * 0.6];
      fill(ctx, oval(sx, sy + 1, r * 0.24, r * 0.12), alpha(c['orange-dark'], 0.6));
      if (leafy) for (const [turn, k] of leafy) {
        at(ctx, sx, sy, r / 24 * k, () => {
          const leaf = path('M0 0C6 -11 20 -15 34 -9C27 3 12 8 0 0Z');
          fill(ctx, leaf, linear(ctx, 0, -12, 14, 6, c['leaf-light'], c.leaf, c['leaf-dark']));
          line(ctx, path('M0 0Q16 -6 33 -9'), alpha(c['celadon-light'], 0.7), 0.9);
        }, turn);
      }
      fill(ctx, oval(sx, sy, r * 0.12, r * 0.08), c['leaf-dark']);
    }
    function oranges(ctx, x, y) {
      const glaze = tone('celadon');
      grounded(ctx, x, y, 44, 0.55);
      wheel(ctx, x, y, [[32, 0], [27, 6], [18, 13], [20, 19], [50, 24], [68, 32], [74, 40]], glaze, 0.4);
      mouth(ctx, x, y - 40, 74, 4.5, glaze, null);
      const ty = y - 42;
      orange(ctx, x - 2, ty - 17, 23, 1);
      orange(ctx, x - 40, ty - 7, 23, 2, [[-2.5, 0.7]]);
      orange(ctx, x + 40, ty - 8, 23, 3, [[-0.35, 0.8]]);
      orange(ctx, x - 20, ty + 8, 25, 4);
      orange(ctx, x + 23, ty + 8, 25, 5, [[0.1, 0.7]]);
      orange(ctx, x + 1, ty - 28, 25, 6, [[-0.45, 1.05], [-2.55, 0.95]]);
      // The near lip closes over the fruit.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 80, y - 40, 160, 60);
      ctx.clip();
      const lip = oval(x, y - 40, 74);
      lip.addPath(oval(x, y - 41, 69, 69 * K));
      ctx.fillStyle = linear(ctx, x - 74, 0, x + 74, 0, ...glaze);
      ctx.fill(lip, 'evenodd');
      ctx.restore();
    }

    function tangyuan(ctx, x, y) {
      const [r, h] = [54, 38];
      bowl(ctx, x, y, r, h, linear(ctx, x - 40, 0, x + 40, 0, '#f6e4c0', '#f3d9a4', '#e4bd80'));
      [[-19, -9, 0], [5, -11, 1], [26, -5, 0], [-31, 1, 0], [-7, 3, 0], [17, 6, 1], [-16, 12, 1], [5, 14, 0]].forEach(([dx, dy, pink]) => {
        const [px, py] = [x + dx, y - h + 3 + dy];
        fill(ctx, oval(px + 1.5, py + 4, 11.5, 7), 'rgb(150 90 40 / .32)');
        fill(ctx, oval(px, py, 11.4, 10.4), radial(ctx, px - 4, py - 4, 17, '#ffffff', pink ? '#ffd3cc' : '#fbf3e6', pink ? '#d98a86' : '#cfb497'));
        fill(ctx, oval(px - 4, py - 4.5, 2.8, 1.7, -0.5), '#ffffff');
      });
      const random = noise(8);
      for (let i = 0; i < 16; i++) fill(ctx, oval(x + lerp(-36, 36, random()), y - h + lerp(-9, 16, random()), 1.4, 1), c.gold);
    }
    // Spring rolls, stacked three on two.
    function rolls(ctx, x, y) {
      plate(ctx, x, y, 72, K, () => {
        line(ctx, oval(x, y, 67), c.red, 2);
        line(ctx, oval(x, y, 61), alpha(c.gold, 0.9), 1.1);
      });
      const roll = (dx, dy) => at(ctx, x + dx, y + dy, 1, () => {
        fill(ctx, path('M-30 9Q0 16 32 5Q36 10 30 12Q4 19 -27 14Z'), 'rgb(90 40 10 / .34)');
        const body = path('M-34 -4C-36 4 -33 10 -28 11L30 7C37 6 38 -9 31 -10L-27 -9C-31 -9 -33 -8 -34 -4Z');
        fill(ctx, body, vertical(ctx, -11, 12, '#ffdf97', '#eeaa49', '#b9651f', '#8a4114'));
        inside(ctx, body, () => {
          line(ctx, path('M-14 -12C-4 -4 -2 4 -8 14M16 -12C22 -4 23 2 18 12'), '#8a411470', 1.6);
          const random = noise(Math.round(dx * 13 + dy * 7 + 500));
          for (let i = 0; i < 16; i++) fill(ctx, oval(lerp(-30, 32, random()), lerp(-7, 9, random()), 1.8, 1.1), random() < 0.5 ? '#fff0b890' : '#9a4a1650');
        });
        line(ctx, path('M-26 -6L26 -7'), '#fff4cca8', 2);
        fill(ctx, oval(31.5, -1.5, 4.6, 8), '#c97a2c');
        fill(ctx, oval(32, -1.5, 2.6, 5), '#6f8f3a');
      }, -0.1);
      roll(-6, -11);
      roll(4, 1);
      roll(-8, 13);
      roll(2, -20);
      roll(-3, -7);
      const garnish = path('M-52 6C-60 0 -58 -8 -50 -8C-50 -16 -38 -16 -38 -8C-30 -8 -32 2 -40 4C-42 10 -50 10 -52 6Z');
      at(ctx, x + 6, y + 14, 0.72, () => {
        fill(ctx, garnish, radial(ctx, -48, -5, 16, c['leaf-light'], c.leaf, c['leaf-dark']));
      });
    }

    function teaSet(ctx, x, y) {
      // Tray: a dark lacquer disc.
      grounded(ctx, x, y + 4, 104, 0.5);
      fill(ctx, oval(x, y + 6, 104), c['wood-dark']);
      fill(ctx, oval(x, y, 104), linear(ctx, x - 104, y, x + 104, y, c['wood-light'], c.wood, c['wood-dark']));
      fill(ctx, oval(x, y + 1.6, 97), linear(ctx, x - 100, y - 40, x + 80, y + 40, mix(c['wood-dark'], c.wood, 0.25), mix(c.wood, c['wood-light'], 0.12)));
      line(ctx, oval(x, y, 101), alpha(c['gold-light'], 0.55), 1.1);
      const clay = tone('clay');
      const [px, py] = [x - 22, y - 10];
      grounded(ctx, px, py, 40, 0.55);
      // Handle and spout sit behind the body.
      const handle = path(`M${px - 38} ${py - 50}C${px - 74} ${py - 62} ${px - 78} ${py - 18} ${px - 40} ${py - 16}`);
      line(ctx, handle, c['clay-dark'], 10);
      line(ctx, handle, c.clay, 7);
      ctx.save();
      ctx.translate(-1.5, -1.6);
      line(ctx, handle, alpha(c['clay-light'], 0.8), 2);
      ctx.restore();
      const spout = ribbon([[px + 34, py - 18], [px + 54, py - 28], [px + 62, py - 46], [px + 74, py - 57]], [24, 17, 11, 9]);
      fill(ctx, spout, linear(ctx, px + 40, py - 50, px + 62, py - 22, c['clay-light'], c.clay, c['clay-dark']));
      fill(ctx, oval(px + 74.5, py - 58, 5, 2.4, -0.5), c['clay-dark']);
      wheel(ctx, px, py, [[27, 0], [30, 3], [46, 16], [49, 32], [40, 48], [26, 56]], clay, 0.45);
      wheel(ctx, px, py, [[28, 55], [26, 60], [14, 66], [5, 68]], clay, 0.12);
      fill(ctx, oval(px, py - 74, 7, 6.4), radial(ctx, px - 2, py - 76, 9, c['clay-light'], c.clay, c['clay-dark']));
      const seam = new Path2D();
      seam.ellipse(px, py - 55, 28, 28 * K, 0, 0, Math.PI);
      line(ctx, seam, alpha(c['clay-dark'], 0.85), 1.4);
      fill(ctx, path(`M${px - 30} ${py - 42}C${px - 39} ${py - 34} ${px - 39} ${py - 22} ${px - 34} ${py - 16}C${px - 34} ${py - 28} ${px - 30} ${py - 36} ${px - 30} ${py - 42}Z`), '#ffe2c8a8');
      // A sprig of plum carved into the clay.
      line(ctx, path(`M${px - 4} ${py - 8}q10 -12 6 -24M${px + 4} ${py - 20}q8 -2 12 -9`), alpha(c['clay-light'], 0.6), 1.5);
      for (const [dx, dy] of [[2, -34], [17, -30], [-4, -20]]) for (let i = 0; i < 5; i++) fill(ctx, oval(px + dx + Math.cos(i * TAU / 5) * 2.7, py + dy + Math.sin(i * TAU / 5) * 2.7, 1.9, 1.9), alpha(c['clay-light'], 0.75));
      for (const [dx, dy] of [[62, 4], [26, 25]]) {
        const [qx, qy] = [x + dx, y + dy];
        grounded(ctx, qx, qy, 14, 0.5);
        wheel(ctx, qx, qy, [[9, 0], [10, 2], [17, 9], [20, 19]], tone('celadon'), 0.3);
        mouth(ctx, qx, qy - 19, 20, 1.8, tone('celadon'), linear(ctx, qx - 16, 0, qx + 16, 0, '#d08a34', '#b1621b', '#8a4311'), 0.86);
        fill(ctx, oval(qx - 6, qy - 19, 4.5, 1.4), '#fff1cba0');
      }
    }

    // One place at the table: plate, bowl, spoon-rest and a pair of chopsticks.
    function setting(ctx, x, y) {
      flat(ctx, x, y, () => {
        // Woven red mat.
        ctx.shadowColor = shade(0.4);
        ctx.shadowBlur = 8 * s;
        ctx.shadowOffsetY = 3 * s;
        fill(ctx, oval(0, 0, 88, 88), c.red);
        ctx.shadowColor = shade(0);
        fill(ctx, oval(0, 0, 88, 88), radial(ctx, -30, -40, 150, c['red-light'], c.red, c['red-dark']));
        for (let r = 82; r > 60; r -= 4) line(ctx, oval(0, 0, r, r), alpha(c['red-dark'], 0.4), 1.1);
        line(ctx, oval(0, 0, 84, 84), c.gold, 2);
      });
      plate(ctx, x, y - 2, 68, K, () => {
        line(ctx, oval(x, y - 2, 63), c.cobalt, 1.6);
        for (let i = 0; i < 24; i++) {
          const a = i / 24 * TAU;
          fill(ctx, oval(x + Math.cos(a) * 57, y - 2 + Math.sin(a) * 57 * K, 2.6, 1.5), alpha(c.cobalt, 0.8));
        }
      });
      bowl(ctx, x, y - 3, 44, 25, null);
    }
    function chopsticks(ctx, x, y, turn) {
      flat(ctx, x, y, () => {
        for (const dx of [0, 11]) {
          const stick = path(`M${dx - 3.4} 78L${dx - 2} -92Q${dx} -95 ${dx + 2} -92L${dx + 3.4} 78Z`);
          ctx.save();
          ctx.translate(5, 9);
          fill(ctx, stick, shade(0.35));
          ctx.restore();
          fill(ctx, stick, linear(ctx, dx - 3, 0, dx + 3.4, 0, c['red-light'], c.red, c['red-dark']));
          ctx.fillStyle = linear(ctx, dx - 3, 0, dx + 3.4, 0, c['gold-light'], c.gold, c['gold-dark']);
          ctx.fillRect(dx - 3.3, 52, 6.6, 26);
          ctx.fillRect(dx - 3, 44, 6, 4);
        }
      }, turn);
      // The rest lies under the tips: a little porcelain pillow.
      const [tx, ty] = [x + Math.sin(turn) * 62 + 4, y - Math.cos(turn) * 62 * K];
      fill(ctx, oval(tx + 2, ty + 5, 16, 5), shade(0.35));
      const pillow = path(`M${tx - 15} ${ty + 4}Q${tx - 17} ${ty - 4} ${tx - 9} ${ty - 4}Q${tx} ${ty} ${tx + 9} ${ty - 4}Q${tx + 17} ${ty - 4} ${tx + 15} ${ty + 4}Q${tx} ${ty + 7} ${tx - 15} ${ty + 4}Z`);
      fill(ctx, pillow, vertical(ctx, ty - 5, ty + 6, c['china-light'], c.china, c['china-dark']));
      line(ctx, path(`M${tx - 11} ${ty + 2}Q${tx} ${ty + 5} ${tx + 11} ${ty + 2}`), c.cobalt, 1.2);
      flat(ctx, x, y, () => {
        for (const dx of [0, 11]) fill(ctx, path(`M${dx - 2.3} -40L${dx - 2} -92Q${dx} -95 ${dx + 2} -92L${dx + 2.3} -40Z`), linear(ctx, dx - 3, 0, dx + 3, 0, c['red-light'], c.red, c['red-dark']));
      }, turn);
    }
    function envelopes(ctx, x, y) {
      [[-26, -8, -0.42], [22, -10, 0.3], [-3, 5, -0.08]].forEach(([dx, dy, turn], i) => {
        flat(ctx, x + dx, y + dy, () => {
          const [w, h] = [66, 128];
          const card = path(`M${-w / 2} ${-h / 2 + 4}q0 -4 4 -4h${w - 8}q4 0 4 4v${h - 8}q0 4 -4 4h${-w + 8}q-4 0 -4 -4z`);
          ctx.shadowColor = shade(0.5);
          ctx.shadowBlur = 9 * s;
          ctx.shadowOffsetX = 3 * s;
          ctx.shadowOffsetY = 4 * s;
          fill(ctx, card, c.red);
          ctx.shadowColor = shade(0);
          fill(ctx, card, linear(ctx, -w / 2, -h / 2, w / 2, h / 2, c['red-light'], c.red, mix(c.red, c['red-dark'], 0.6)));
          const flap = path(`M${-w / 2} ${-h / 2 + 4}q0 -4 4 -4h${w - 8}q4 0 4 4v8Q0 ${-h / 2 + 46} ${-w / 2} ${-h / 2 + 12}z`);
          fill(ctx, flap, linear(ctx, 0, -h / 2, 0, -h / 2 + 34, c['red-light'], c.red));
          line(ctx, path(`M${-w / 2} ${-h / 2 + 12}Q0 ${-h / 2 + 46} ${w / 2} ${-h / 2 + 12}`), c.gold, 1.6);
          const gold = linear(ctx, -20, -20, 24, 40, c['gold-light'], c.gold, c['gold-dark']);
          line(ctx, path(`M${-w / 2 + 6} ${h / 2 - 7}H${w / 2 - 6}`), gold, 1.8);
          if (i === 2) at(ctx, -23, -10, 0.46, () => fill(ctx, glyph(FU), linear(ctx, 0, 0, 100, 100, c['gold-light'], c.gold, c['gold-light'])));
          else {
            line(ctx, oval(0, 18, 20, 20), gold, 2);
            for (let k = 0; k < 5; k++) fill(ctx, oval(Math.cos(k * TAU / 5 - 1.57) * 8, 18 + Math.sin(k * TAU / 5 - 1.57) * 8, 6, 6), gold);
            fill(ctx, oval(0, 18, 3, 3), c.red);
          }
        }, turn);
      });
    }

    /* ---------- Brush lettering, in boxes of 100 ---------- */

    // Each stroke: points and the brush's width along them.
    const FU = [
      [[[21, 4], [27, 9], [31, 17]], [3, 9, 7]],
      [[[8, 31], [24, 28], [38, 25], [31, 42], [19, 57], [5, 68]], [7, 6, 10, 8, 6, 2]],
      [[[25, 48], [25.5, 70], [25, 97]], [8, 7.5, 5]],
      [[[29, 50], [35, 54], [41, 62]], [3, 6, 8]],
      [[[48, 14], [68, 11], [92, 10]], [8, 5.5, 8]],
      [[[55, 25], [56, 34], [58, 45]], [8, 6.5, 6]],
      [[[56, 26], [72, 24.5], [86, 23], [84, 33], [81, 44]], [5, 5, 9, 7, 6]],
      [[[58, 42], [70, 41], [82, 40.5]], [5, 5, 5]],
      [[[49, 55], [50, 74], [52, 97]], [9, 7, 6]],
      [[[50, 56], [70, 54], [91, 52], [90, 73], [88, 97]], [5, 5, 10, 8, 7]],
      [[[52, 74], [70, 73], [88, 72]], [5, 5, 5]],
      [[[70, 55], [70, 74], [70, 92]], [6, 6, 6]],
      [[[52, 94], [70, 93], [88, 92]], [5.5, 5.5, 5.5]],
    ];
    const CHUN = [
      [[[27, 16], [48, 13.5], [73, 11]], [8, 6, 9]],
      [[[21, 30], [48, 27], [78, 24]], [8, 6, 9]],
      [[[6, 45], [48, 41], [94, 37]], [9, 7, 11]],
      [[[50, 1], [47, 26], [36, 49], [20, 64], [3, 74]], [8, 9, 8, 6, 2]],
      [[[55, 40], [68, 55], [82, 65], [98, 71]], [4, 8, 13, 3]],
      [[[34, 57], [34.5, 76], [35, 99]], [8, 7, 6]],
      [[[34, 58], [50, 57], [67, 55.5], [67, 76], [66, 99]], [5, 5, 9, 8, 7]],
      [[[36, 76], [50, 75.5], [65, 75]], [5, 5, 5]],
      [[[36, 95], [50, 94.5], [65, 94]], [5.5, 5.5, 5.5]],
    ];
    function glyph(strokes) {
      const shape = new Path2D();
      for (const [points, widths] of strokes) shape.addPath(ribbon(points, widths, 7));
      return shape;
    }

    /* ---------- On the sill ---------- */

    function blossom(ctx, x, y, r, turn) {
      at(ctx, x, y, r / 10, () => {
        fill(ctx, oval(1, 2, 9, 9), shade(0.12));
        for (let i = 0; i < 5; i++) {
          at(ctx, 0, 0, 1, () => {
            const petal = path('M0 -1C-4 -3 -6.4 -6 -5.6 -9C-4.8 -11.6 4.8 -11.6 5.6 -9C6.4 -6 4 -3 0 -1Z');
            fill(ctx, petal, radial(ctx, 0, 0, 11.5, c['petal-dark'], c.petal, c['petal-light']));
            line(ctx, petal, alpha(c['petal-dark'], 0.28), 0.5);
          }, i * TAU / 5);
        }
        for (let i = 0; i < 9; i++) {
          const a = i * TAU / 9 + 0.2;
          const l = i % 2 ? 4.6 : 6;
          line(ctx, path(`M0 0L${Math.cos(a) * l} ${Math.sin(a) * l}`), alpha(c['gold-light'], 0.85), 0.55);
          fill(ctx, oval(Math.cos(a) * l, Math.sin(a) * l, 0.95, 0.95), c['gold-light']);
        }
        fill(ctx, oval(0, 0, 1.5, 1.5), c.gold);
      }, turn);
    }
    function vase(ctx, x, y) {
      const glaze = tone('china');
      const branches = [
        [[[-4, -122], [-2, -162], [22, -204], [62, -232], [98, -262], [150, -282]], [9, 9, 7.5, 6, 4, 1.5]],
        [[[16, -196], [8, -226], [22, -258], [16, -288]], [6, 4.5, 3, 1.2]],
        [[[58, -230], [94, -226], [126, -206], [168, -206]], [5, 4, 2.6, 1.1]],
        [[[2, -124], [-8, -156], [-38, -182], [-50, -214]], [6, 5, 3.4, 1.2]],
        [[[92, -258], [98, -284], [92, -304]], [3.4, 2.2, 1]],
        [[[8, -122], [28, -150], [66, -166], [94, -160]], [5, 4, 2.6, 1.1]],
      ];
      grounded(ctx, x, y, 34, 0.55);
      const profile = [[27, 0], [26, 4], [31, 14], [47, 50], [50, 76], [38, 100], [17, 114], [13, 124], [16, 136], [20, 140]];
      const body = wheel(ctx, x, y, profile, glaze, 0.35);
      inside(ctx, body, () => {
        const ring = (h, r, width) => {
          const arc = new Path2D();
          arc.ellipse(x, y - h, r, r * K, 0, 0, Math.PI);
          line(ctx, arc, c.cobalt, width);
        };
        ring(130, 14, 1.6);
        ring(112, 20, 2.4);
        ring(106, 29, 1);
        ring(8, 29, 1);
        ring(4, 28, 2.4);
        // Lotus petals around the foot and a cloud collar on the shoulder.
        for (let i = -4; i <= 4; i++) {
          const a = i * 0.36;
          const k = Math.cos(a);
          at(ctx, x + Math.sin(a) * 34, y - 14 + k * 15, 1, () => {
            ctx.scale(k, 1);
            line(ctx, path('M-6 0C-6 -12 -3 -16 0 -20C3 -16 6 -12 6 0'), c.cobalt, 1.5);
            fill(ctx, path('M-2.6 -2C-2.6 -9 -1 -11 0 -13C1 -11 2.6 -9 2.6 -2Z'), alpha(c.cobalt, 0.8));
          });
          at(ctx, x + Math.sin(a) * 38, y - 98 + k * 15, 1, () => {
            ctx.scale(k, 1);
            line(ctx, path('M-7 -3C-7 6 -2 4 0 10C2 4 7 6 7 -3'), c.cobalt, 1.5);
          });
        }
        // The painting on the belly: a peony between two leaves.
        ctx.strokeStyle = c.cobalt;
        at(ctx, x - 1, y - 46, 1, () => {
          for (let i = 0; i < 7; i++) at(ctx, 0, 0, 1, () => {
            fill(ctx, path('M0 -3C-6 -6 -7 -12 -3 -14.5C-1 -13 1 -13 3 -14.5C7 -12 6 -6 0 -3Z'), alpha(c.cobalt, 0.42));
            line(ctx, path('M0 -3C-6 -6 -7 -12 -3 -14.5C-1 -13 1 -13 3 -14.5C7 -12 6 -6 0 -3Z'), c.cobalt, 1.1);
          }, i * TAU / 7);
          fill(ctx, oval(0, 0, 3.4, 3.4), c.cobalt);
          for (const dir of [-1, 1]) {
            ctx.save();
            ctx.scale(dir, 1);
            line(ctx, path('M12 8C22 14 32 6 34 -6C36 -14 28 -18 25 -11'), c.cobalt, 1.5);
            fill(ctx, path('M17 11C22 4 30 6 33 12C27 16 21 16 17 11ZM22 -2C22 -10 28 -13 34 -12C33 -5 29 -1 22 -2Z'), alpha(c.cobalt, 0.7));
            ctx.restore();
          }
        });
        // Glaze: a tall window highlight, and warm bounce on the shaded side.
        fill(ctx, path(`M${x - 34} ${y - 92}C${x - 44} ${y - 78} ${x - 43} ${y - 60} ${x - 38} ${y - 44}C${x - 35} ${y - 42} ${x - 33} ${y - 45} ${x - 34} ${y - 50}C${x - 38} ${y - 66} ${x - 36} ${y - 80} ${x - 28} ${y - 91}C${x - 28} ${y - 95} ${x - 32} ${y - 95} ${x - 34} ${y - 92}Z`), '#ffffffe8');
      });
      mouth(ctx, x, y - 140, 20, 2.6, glaze, '#40302c', 0.8);
      const spray = points => points.forEach(([dx, dy, r, turn]) => blossom(ctx, x + dx, y + dy, r, turn));
      const bark = linear(ctx, x - 40, 0, x + 150, 0, '#7c4a34', '#5a3024', '#7c4a34');
      // Stems pass in front of the far lip and behind the near one.
      ctx.save();
      const open = oval(x, y - 139.2, 17.4);
      open.rect(x - 90, y - 400, 300, 260);
      ctx.clip(open);
      for (const [points, widths] of branches) {
        const twig = ribbon(points.map(([dx, dy]) => [x + dx, y + dy]), widths);
        fill(ctx, twig, bark);
        ctx.save();
        ctx.clip(twig);
        ctx.translate(1.4, 1.6);
        line(ctx, twig, 'rgb(255 214 170 / .34)', 1.6);
        ctx.restore();
      }
      ctx.restore();
      const random = noise(29);
      // Buds along the twigs.
      for (const [dx, dy] of [[20, -272], [13, -290], [150, -283], [129, -275], [168, -206], [146, -207], [-51, -215], [-44, -196], [92, -306], [95, -160], [80, -164], [112, -214]]) {
        fill(ctx, oval(x + dx, y + dy, 4, 4.4, random()), radial(ctx, x + dx - 1, y + dy - 1.5, 5, c['petal-light'], c.petal, c['petal-dark']));
      }
      spray([[2, -170, 13, 0.4], [22, -208, 16, 0.1], [47, -220, 11, 1], [66, -238, 15, 0.7], [97, -266, 13.5, 0.2], [120, -270, 10, 0.9], [18, -244, 12, 0.5], [-26, -172, 12, 0.3], [-42, -186, 9.5, 0.8], [40, -156, 12, 0.6], [66, -168, 14, 0.1], [98, -224, 14, 0.4], [128, -206, 11.5, 0.9], [96, -290, 9, 0.2]]);
    }

    function narcissus(ctx, x, y) {
      const glaze = [mix(c.cobalt, '#ffffff', 0.5), c.cobalt, mix(c.cobalt, '#0a0f30', 0.55)];
      const random = noise(52);
      const base = y - 26;
      const body = () => {
        const pot = wheel(ctx, x, y, [[40, 0], [42, 4], [54, 14], [59, 26]], glaze, 0.35);
        inside(ctx, pot, () => fill(ctx, path(`M${x - 46} ${y + 1}Q${x - 41} ${y + 11} ${x - 30} ${y + 15}Q${x - 35} ${y + 9} ${x - 37} ${y + 4}Z`), '#ffffffa0'));
      };
      grounded(ctx, x, y, 44, 0.5);
      body();
      const well = oval(x, base, 56);
      fill(ctx, oval(x, base, 59), c['celadon-light']);
      fill(ctx, well, '#4a3a34');
      // Strap leaves, dark ones behind.
      const leaves = [];
      for (let i = 0; i < 24; i++) {
        const px = lerp(-34, 34, (i % 12 + random()) / 12);
        leaves.push([px, px * 0.9 + lerp(-22, 22, random()), lerp(62, 104, random()), i < 12]);
      }
      const drawLeaves = back => leaves.filter(leaf => leaf[3] === back).forEach(([px, lean, h]) => {
        const blade = ribbon([[x + px, base], [x + px + lean * 0.25, base - h * 0.55], [x + px + lean, base - h]], [5, 6.4, 1]);
        fill(ctx, blade, vertical(ctx, base - h, base, back ? c.leaf : c['leaf-light'], back ? c['leaf-dark'] : c.leaf, '#d9e6a8'));
        line(ctx, path(`M${x + px} ${base}Q${x + px + lean * 0.25} ${base - h * 0.55} ${x + px + lean * 0.9} ${base - h * 0.92}`), alpha(c['celadon-light'], back ? 0.2 : 0.5), 0.8);
      });
      drawLeaves(true);
      const heads = [[-34, 98, 1], [-15, 116, 1.1], [8, 104, 1.05], [29, 114, 1], [44, 90, 0.9], [-48, 78, 0.85], [-4, 84, 0.95], [22, 84, 0.85]];
      for (const [px, h] of heads) line(ctx, path(`M${x + px * 0.5} ${base}Q${x + px * 0.6} ${base - h * 0.6} ${x + px} ${base - h}`), c.leaf, 2.2);
      drawLeaves(false);
      for (const [i, [px, h, k]] of heads.entries()) at(ctx, x + px, base - h, k, () => {
        for (let n = 0; n < 6; n++) at(ctx, 0, 0, 1, () => {
          const petal = path('M0 0C-5 -4 -5 -10 0 -14C5 -10 5 -4 0 0Z');
          fill(ctx, petal, linear(ctx, 0, -14, 0, 0, '#ffffff', '#f3f0e4', '#d5d3b8'));
          line(ctx, petal, alpha(c['china-dark'], 0.5), 0.5);
        }, n * TAU / 6);
        fill(ctx, oval(0, 0, 5, 4.6), radial(ctx, -1, -1, 6, '#fff1a0', '#ffc93c', '#e08a16'));
        fill(ctx, oval(0.3, 0.5, 2.3, 2), '#b9680e');
      }, i * 0.4);
      for (const px of [-28, -9, 10, 29]) {
        const bulb = path(`M${x + px} ${base - 17}C${x + px - 6} ${base - 9} ${x + px - 15} ${base - 6} ${x + px - 13} ${base + 6}H${x + px + 13}C${x + px + 15} ${base - 6} ${x + px + 6} ${base - 9} ${x + px} ${base - 17}Z`);
        fill(ctx, bulb, radial(ctx, x + px - 5, base - 6, 20, '#fff6e0', '#e2c08c', '#9a693a'));
        for (const q of [-5, 0, 5]) line(ctx, path(`M${x + px} ${base - 14}Q${x + px + q * 1.5} ${base - 4} ${x + px + q * 1.6} ${base + 6}`), '#9a693a70', 0.9);
      }
      const pebbles = noise(6);
      const stones = Array.from({ length: 60 }, () => {
        const a = pebbles() * Math.PI;
        const d = lerp(0.35, 0.95, pebbles());
        return [x + Math.cos(a) * 54 * d, base + 3 + Math.sin(a) * 54 * K * d];
      }).sort((a, b) => a[1] - b[1]);
      for (const [qx, qy] of stones) fill(ctx, oval(qx, qy, 5.4, 3.9), radial(ctx, qx - 1.5, qy - 1.5, 6.4, '#ffffff', '#ded6ca', '#978c86'));
      // The near half of the pot closes over them.
      ctx.save();
      const front = path(`M${x - 90} ${y + 40}V${y - 26}H${x - 59}`);
      front.ellipse(x, y - 26, 55.5, 55.5 * K, 0, Math.PI, 0, true);
      front.lineTo(x + 90, y - 26);
      front.lineTo(x + 90, y + 40);
      front.closePath();
      ctx.clip(front);
      body();
      line(ctx, oval(x, y - 26, 57.4), c['celadon-light'], 3.4);
      ctx.restore();
    }

    // The cat: asleep with its chin on its paws. Units: 200 wide, feet at y = 0.
    function paintCat(ctx) {
      const fur = [c['fur-light'], c.fur, c['fur-dark']];
      const body = path('M-62 0C-74 -18 -64 -48 -40 -64C-16 -82 24 -90 56 -80C90 -69 108 -42 104 -16C102 -5 96 0 86 0Z');
      fill(ctx, body, linear(ctx, -20, -90, 70, 4, fur[0], fur[1], mix(fur[1], fur[2], 0.7)));
      inside(ctx, body, () => {
        // Tabby bars follow the ribs, thick at the spine and tapering down.
        for (const [px, py, l, lean] of [[-14, -80, 34, -6], [6, -86, 42, -2], [27, -88, 44, 3], [49, -86, 38, 8], [70, -78, 32, 13], [88, -62, 26, 14]]) {
          fill(ctx, path(`M${px - 5} ${py - 4}Q${px + lean * 0.4 - 4} ${py + l * 0.5} ${px + lean} ${py + l}Q${px + lean * 0.7 + 6} ${py + l * 0.5} ${px + 6} ${py - 4}Z`), alpha(c['fur-dark'], 0.72));
        }
        // Haunch: a round mass over the belly, with its own shade and light.
        const haunch = path('M34 4C20 -20 34 -52 64 -54C92 -55 108 -34 106 -10L100 6Z');
        line(ctx, path('M36 4C20 -20 34 -52 64 -54'), alpha(c['fur-dark'], 0.75), 5);
        fill(ctx, haunch, radial(ctx, 56, -40, 60, fur[0], fur[1], mix(fur[1], fur[2], 0.55)));
        for (const [a, b] of [['M58 -52Q62 -40 56 -30', 5], ['M76 -51Q82 -38 76 -26', 5.4], ['M92 -42Q98 -30 92 -18', 5]]) line(ctx, path(a), alpha(c['fur-dark'], 0.62), b);
        fill(ctx, path('M-70 4C-40 -16 10 -10 40 4Z'), alpha(c['white-fur'], 0.9));
        ctx.fillStyle = vertical(ctx, -24, 4, shade(0), shade(0.24));
        ctx.fillRect(-90, -24, 210, 30);
      });
      // Soft fur: a few short hairs break the lit outline of the back.
      const random = noise(33);
      const spine = smooth([[-36, -66], [-10, -80], [24, -84.5], [58, -79], [86, -61], [102, -34]], [0, 0, 0, 0, 0, 0], 14);
      for (let i = 0; i < spine.length - 1; i++) {
        const [px, py] = spine[i];
        const a = Math.atan2(spine[i + 1][1] - py, spine[i + 1][0] - px) - lerp(0.25, 0.6, random());
        const l = lerp(4, 7, random());
        line(ctx, path(`M${px} ${py + 2}l${Math.cos(a) * l} ${Math.sin(a) * l}`), alpha(mix(fur[0], fur[1], random() * 0.8), 0.7), 1.3);
      }
      // Hind paw and front paws.
      const paw = (px, py, w, h) => {
        const shape = oval(px, py, w, h);
        fill(ctx, oval(px + 2, py + h * 0.55, w, h * 0.6), shade(0.3));
        fill(ctx, shape, radial(ctx, px - w * 0.3, py - h * 0.5, w * 1.5, '#ffffff', c['white-fur'], mix(c['white-fur'], c['fur-dark'], 0.4)));
        for (const q of [-0.62, -0.3]) line(ctx, path(`M${px + w * q} ${py + h * 0.75}q-2.4 ${-h * 0.4} 0 ${-h * 0.7}`), alpha(c['fur-dark'], 0.5), 1.1);
      };
      paw(52, -6, 19, 7);
      paw(-32, -7, 21, 8);
      // A red collar with a bell, just visible under the chin.
      line(ctx, path('M-38 -9Q-28 -14 -24 -24'), c.red, 5.4);
      line(ctx, path('M-39 -11Q-30 -15 -26 -24'), alpha(c['red-light'], 0.9), 1.4);
      // Head, resting: ears, cap markings, white muzzle.
      at(ctx, -58, -33, 1, () => {
        fill(ctx, oval(6, 14, 37, 22), shade(0.26));
        const ear = (d, inner) => {
          fill(ctx, path(d), linear(ctx, -30, -46, 20, -10, fur[0], fur[1], fur[2]));
          fill(ctx, path(inner), linear(ctx, 0, -40, 0, -14, '#e59a86', '#f6c4ae'));
        };
        ear('M-35 -8C-38 -26 -36 -39 -32 -43C-23 -40 -13 -32 -8 -23Z', 'M-31 -13C-33 -25 -32 -32 -30 -36C-24 -33 -17 -27 -14 -22Z');
        ear('M35 -8C39 -26 38 -39 34 -43C25 -40 14 -32 8 -23Z', 'M31 -13C34 -25 33 -32 31 -36C25 -33 18 -27 15 -22Z');
        const head = path('M0 -27C20 -28 38 -16 40 2C41 17 27 27 0 27C-27 27 -41 17 -40 2C-38 -16 -20 -28 0 -27Z');
        fill(ctx, head, radial(ctx, -12, -16, 58, fur[0], fur[1], mix(fur[1], fur[2], 0.6)));
        inside(ctx, head, () => {
          for (const d of ['M-3 -30Q-3 -20 -1 -11Q3 -20 4 -30Z', 'M-15 -30Q-12 -20 -8 -13Q-7 -22 -7 -30Z', 'M16 -30Q13 -20 10 -13Q8 -22 9 -30Z', 'M-44 -4Q-32 -4 -25 1Q-34 2 -44 2ZM-44 7Q-33 6 -27 9Q-34 12 -43 13Z', 'M44 -4Q32 -4 25 1Q34 2 44 2ZM44 7Q33 6 27 9Q34 12 43 13Z']) fill(ctx, path(d), alpha(c['fur-dark'], 0.78));
          fill(ctx, path('M0 -8C5 0 9 5 19 9C24 20 14 30 0 30C-14 30 -24 20 -19 9C-9 5 -5 0 0 -8Z'), vertical(ctx, -8, 28, c['white-fur'], c['white-fur'], mix(c['white-fur'], c['fur-dark'], 0.28)));
          for (const px of [-25, 25]) fill(ctx, oval(px, 11, 8, 5), 'rgb(240 110 90 / .28)');
        });
        // Contented eyes, nose and mouth.
        line(ctx, path('M-25 1Q-17.5 8.5 -10 2'), c.ink, 2.4);
        line(ctx, path('M10 2Q17.5 8.5 25 1'), c.ink, 2.4);
        line(ctx, path('M-25 1l-3.4 -1M25 1l3.4 -1'), c.ink, 1.4);
        fill(ctx, path('M-4 8.4Q0 6.6 4 8.4Q3 12 0 13Q-3 12 -4 8.4Z'), '#e27f78');
        line(ctx, path('M0 13V15.5M0 15.5Q-4 20 -8.4 16.6M0 15.5Q4 20 8.4 16.6'), alpha(c.ink, 0.8), 1.4);
        for (const [d] of [['M-17 12Q-34 9 -50 12'], ['M-17 15Q-34 16 -48 21'], ['M17 12Q34 9 50 12'], ['M17 15Q34 16 48 21']]) line(ctx, path(d), '#fffdf6d0', 0.9);
      });
      paw(-76, -6, 20, 7.6);
      fill(ctx, oval(-33, -11, 5.6, 5.6), radial(ctx, -35, -13, 8, c['gold-light'], c.gold, c['gold-dark']));
      line(ctx, path('M-37 -10.4H-29'), c['gold-dark'], 1);
    }
    function drawTail(ctx, t) {
      const sway = still.matches ? 0.4 : Math.sin(t * 0.85) * 0.7 + Math.sin(t * 0.37 + 1) * 0.5;
      const points = [[88, -13], [105, -6], [112, 14], [110 + sway * 4, 36], [104 + sway * 10, 55], [92 + sway * 17, 62 - sway * 2.5]];
      const widths = [17, 16, 15, 14, 12, 7];
      const tail = ribbon(points, widths, 6);
      const spine = smooth(points, widths, 6);
      ctx.save();
      ctx.translate(3, 3);
      fill(ctx, tail, shade(0.25));
      ctx.restore();
      fill(ctx, tail, room.fur);
      ctx.save();
      ctx.clip(tail);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = room.furDark;
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (const i of [7, 12, 17, 22]) {
        const [[ax, ay], [x, y, r], [bx, by]] = [spine[i - 1], spine[i], spine[i + 1]];
        const d = Math.hypot(bx - ax, by - ay) || 1;
        ctx.moveTo(x - (by - ay) / d * r, y + (bx - ax) / d * r);
        ctx.lineTo(x + (by - ay) / d * r, y - (bx - ax) / d * r);
      }
      ctx.stroke();
      ctx.translate(-4, 1);
      ctx.strokeStyle = room.furLight;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      spine.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- On the walls ---------- */

    // A palace lantern (宫灯): rosewood frame, painted silk panes. Origin: its hook.
    function paintLantern(ctx) {
      const gold = tone('gold');
      line(ctx, path('M0 -90V20'), c['gold-dark'], 2.4);
      line(ctx, path('M-0.6 -90V20'), c['gold-light'], 0.9);
      const wood = (d, y0, y1) => {
        fill(ctx, path(d), vertical(ctx, y0, y1, c['wood-light'], c.wood, c['wood-dark']));
        line(ctx, path(d), alpha(c['wood-dark'], 0.8), 0.8);
      };
      fill(ctx, path('M-5 14H5L8 24H-8Z'), linear(ctx, -8, 0, 8, 0, ...gold));
      // Roof with six horns; the outer pair carries tassels.
      wood('M-14 24H14C20 36 40 42 74 36C70 44 62 50 52 52H-52C-62 50 -70 44 -74 36C-40 42 -20 36 -14 24Z', 22, 54);
      line(ctx, path('M-66 40Q-30 47 0 47Q30 47 66 40'), c.gold, 1.4);
      const y0 = 54;
      const y1 = 156;
      // Three faces of the hexagon: the middle one square-on, the others turned away.
      for (const [x0, x1, d0, d1, dim] of [[-50, -27, -3, 0, 0.42], [-27, 27, 0, 0, 0], [27, 50, 0, -3, 0.6]]) {
        const pane = path(`M${x0} ${y0 + d0}L${x1} ${y0 + d1}V${y1 + d1}L${x0} ${y1 + d0}Z`);
        fill(ctx, pane, night ? radial(ctx, 0, 112, 84, '#fffbe0', '#ffe39a', '#ffab4e', '#d9652c') : vertical(ctx, y0, y1, '#fff8e6', '#fdeac4', '#f3cf96'));
        if (!night) fill(ctx, pane, shade(dim * 0.35));
        line(ctx, pane, c['wood-dark'], 5.4);
        line(ctx, pane, c.wood, 3.2);
        line(ctx, pane, alpha(c['wood-light'], 0.8), 0.9);
        const [w, mid] = [x1 - x0, (x0 + x1) / 2];
        // Carved fret at the corners of each pane.
        for (const [sy, dy] of [[y0, 1], [y1, -1]]) {
          const fret = path(`M${mid - w * 0.36} ${sy + 5 * dy}v${9 * dy}h${w * 0.18}v${-5 * dy}M${mid + w * 0.36} ${sy + 5 * dy}v${9 * dy}h${-w * 0.18}v${-5 * dy}`);
          line(ctx, fret, c['wood-dark'], 1.8);
        }
      }
      // Plum sprig on the middle pane.
      fill(ctx, ribbon([[-20, 142], [-8, 122], [4, 110], [14, 86]], [3.4, 2.8, 2, 0.8]), '#6b2c1c');
      fill(ctx, ribbon([[-6, 120], [-13, 104], [-8, 88]], [2.2, 1.6, 0.7]), '#6b2c1c');
      for (const [x, y, r] of [[5, 109, 7], [-13, 103, 6], [13, 88, 5], [-5, 124, 5.4], [-8, 87, 3.6], [15, 112, 4]]) blossom(ctx, x, y, r, x);
      wood('M-54 156H54L46 168Q0 173 -46 168Z', 154, 172);
      line(ctx, path('M-50 159H50'), c.gold, 1.4);
      const tassel = (x, y, k) => at(ctx, x, y, k, () => {
        line(ctx, path('M0 -14V0'), c['red-dark'], 1.6);
        fill(ctx, oval(0, 2, 4.6, 4.6), radial(ctx, -1.5, 0, 7, ...tone('celadon')));
        fill(ctx, path('M-4 6H4L5 13H-5Z'), linear(ctx, -5, 0, 5, 0, ...gold));
        fill(ctx, path('M-5 13H5C7 28 7 42 6.4 56L3 53L0 57L-3 53L-6.4 56C-7 42 -7 28 -5 13Z'), linear(ctx, -7, 0, 7, 0, ...tone('red')));
        for (const q of [-3, -0.6, 2]) line(ctx, path(`M${q} 15Q${q * 1.4} 34 ${q * 1.3} 53`), alpha(c['red-dark'], 0.55), 0.7);
      });
      tassel(-71, 54, 0.62);
      tassel(71, 54, 0.62);
      tassel(0, 186, 1.05);
    }

    function paintScroll(ctx, length) {
      const w = 122;
      const x0 = -w / 2;
      // Cord and nail.
      line(ctx, path('M-46 4L0 -22L46 4'), c['red-dark'], 1.8);
      fill(ctx, oval(0, -22, 3.6, 3.6), radial(ctx, -1, -23, 5, ...tone('gold')));
      ctx.save();
      ctx.shadowColor = shade(0.42);
      ctx.shadowBlur = 13 * s;
      ctx.shadowOffsetX = 5 * s;
      ctx.shadowOffsetY = 7 * s;
      ctx.fillStyle = c.silk;
      ctx.fillRect(x0, 4, w, length);
      ctx.restore();
      // Woven silk mount with a small repeating cloud.
      ctx.fillStyle = linear(ctx, x0, 0, -x0, 0, mix(c.silk, '#ffffff', 0.16), c.silk, mix(c.silk, '#000000', 0.16));
      ctx.fillRect(x0, 4, w, length);
      ctx.strokeStyle = alpha(c['gold-light'], 0.32);
      ctx.lineWidth = 0.9;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 4, w, length);
      ctx.clip();
      const cloud = path('M-7 2C-9 -3 -3 -5 -2 -1C-1 -6 6 -6 6 -1C10 -2 10 3 6 3H-5');
      for (let row = 0; row * 15 < length; row++) for (let i = 0; i < 6; i++) at(ctx, x0 + i * 25 + (row % 2) * 12.5, 12 + row * 15, 0.8, () => ctx.stroke(cloud));
      ctx.restore();
      const [px, py, pw, ph] = [x0 + 13, 38, w - 26, length - 68];
      ctx.fillStyle = c.gold;
      ctx.fillRect(px - 2.4, py - 2.4, pw + 4.8, ph + 4.8);
      ctx.fillStyle = linear(ctx, px, py, px + pw, py + ph, mix(c.red, c['red-light'], 0.35), c.red, mix(c.red, c['red-dark'], 0.4));
      ctx.fillRect(px, py, pw, ph);
      // Gold flecks in the paper.
      const random = noise(71);
      for (let i = 0; i < 120; i++) fill(ctx, oval(px + random() * pw, py + random() * ph, lerp(0.4, 1.3, random()), lerp(0.4, 1, random()), random() * 3), alpha(c['gold-light'], lerp(0.2, 0.7, random())));
      const ink = linear(ctx, -40, 50, 40, 150, c['gold-light'], c.gold, mix(c.gold, c['gold-light'], 0.4));
      at(ctx, -43, 60, 0.86, () => {
        ctx.save();
        ctx.translate(1.4, 2);
        fill(ctx, glyph(FU), alpha(c['red-dark'], 0.6));
        ctx.restore();
        fill(ctx, glyph(FU), ink);
      });
      // Below the character, a plum branch in gold line.
      const foot = py + ph;
      const art = ph - 122;
      if (art > 60) at(ctx, 0, foot, Math.min(1, art / 130), () => {
        fill(ctx, ribbon([[-42, -4], [-28, -34], [-4, -56], [10, -86], [30, -108]], [6, 5, 3.6, 2.4, 1]), ink);
        fill(ctx, ribbon([[-26, -36], [-32, -62], [-24, -84]], [3.4, 2.4, 0.9]), ink);
        fill(ctx, ribbon([[-4, -56], [20, -60], [36, -48]], [3, 2, 0.8]), ink);
        for (const [x, y, r] of [[-3, -58, 10], [-31, -62, 8], [12, -88, 9], [22, -60, 8], [-24, -86, 5], [30, -108, 5], [-24, -30, 7]]) {
          for (let i = 0; i < 5; i++) {
            const a = i * TAU / 5 + x;
            const petal = oval(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.46, r * 0.46);
            fill(ctx, petal, c.red);
            line(ctx, petal, c['gold-light'], 1);
          }
          fill(ctx, oval(x, y, r * 0.2, r * 0.2), c['gold-light']);
        }
      });
    }
    function paintRod(ctx) {
      fill(ctx, path('M-66 4H66V12H-66Z'), shade(0.3));
      fill(ctx, path('M-66 -4H66V6H-66Z'), vertical(ctx, -4, 6, c['wood-light'], c.wood, c['wood-dark']));
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.scale(dir, 1);
        fill(ctx, path('M65 -6H71V8H65Z'), vertical(ctx, -6, 8, ...tone('gold')));
        fill(ctx, path('M71 -4.6Q80 -5 80 1Q80 7 71 6.6Z'), vertical(ctx, -5, 7, ...tone('celadon')));
        ctx.restore();
      }
    }

    // Window paper-cuts (窗花): red paper on the glass, daylight around every cut.
    function paperCut(ctx, x, y, r, { solids, cuts }) {
      at(ctx, x, y, r / 60, () => {
        const paper = new Path2D();
        // Scalloped rim.
        const lobes = 20;
        for (let i = 0; i < lobes; i++) {
          const [a, b] = [i / lobes * TAU, (i + 1) / lobes * TAU];
          const m = (a + b) / 2;
          if (!i) paper.moveTo(56, 0);
          paper.quadraticCurveTo(Math.cos(m) * 65, Math.sin(m) * 65, Math.cos(b) * 56, Math.sin(b) * 56);
        }
        paper.closePath();
        const add = (shape, matrix = new DOMMatrix()) => paper.addPath(shape, matrix);
        for (let i = 0; i < lobes; i++) add(path('M0 -58.6C1.6 -57 1.6 -55 0 -53.4C-1.6 -55 -1.6 -57 0 -58.6Z'), new DOMMatrix().rotate((i + 0.5) * 360 / lobes));
        // A ring of leaf-shaped cuts, then the open field the motif stands in.
        for (let i = 0; i < 24; i++) add(path('M-4.4 -49C-1 -52 3 -51 4.6 -47.4C1 -46 -3 -46 -4.4 -49Z'), new DOMMatrix().rotate(i * 15));
        add(oval(0, 0, 43, 43));
        const red = linear(ctx, -40, -50, 40, 50, c['red-light'], c.red, mix(c.red, c['red-dark'], 0.45));
        const pierced = new Path2D(cuts);
        pierced.rect(-70, -70, 140, 140);
        for (const [offset, style] of [[2, shade(0.16)], [0, red]]) {
          ctx.save();
          ctx.translate(offset * 0.8, offset * 1.2);
          ctx.fillStyle = style;
          ctx.fill(paper, 'evenodd');
          ctx.clip(pierced, 'evenodd');
          for (const solid of solids) ctx.fill(solid);
          ctx.restore();
        }
      });
    }
    // A goat pawing the ground under its curled horn, in a circle of radius 43. The hill
    // ties it to the ring, as real cut paper has to hang together.
    function goatMotif() {
      const solids = [path('M-18 -23C-22 -21 -27 -14 -33 -10C-36 -8 -36 -4 -32 -3C-28 -2 -25 -3 -22 -4C-20 2 -21 8 -17 13C-12 18 -5 15 2 14.5C9 14 13 18 20 18C29 17 34 9 33 0C32 -7 25 -10 17 -9.5C9 -9 3 -8 -2 -11C-6 -14 -8 -21 -13 -23.5Q-16 -24.6 -18 -23Z')];
      const cuts = new Path2D();
      const add = (d, x = 0, y = 0, turn = 0) => cuts.addPath(path(d), new DOMMatrix().translate(x, y).rotate(turn));
      for (const [points, widths] of [
        [[[-15, -21], [-16, -31], [-8, -38], [3, -36], [7, -28], [2, -21.5], [-3, -25]], [8, 7.6, 7, 6.2, 5, 3.6, 1.6]], // Horn.
        [[[-13, 8], [-25, 11], [-31, 17], [-27, 25]], [12, 7, 4.4, 5]], // Raised foreleg.
        [[[-9, 10], [-9, 22], [-10, 35]], [12, 5.4, 5]],
        [[[17, 11], [12, 21], [16, 27], [13, 35]], [13, 7, 4.4, 5]],
        [[[26, 9], [24, 20], [28, 26], [25, 35]], [13, 7, 4.4, 5]],
        [[[31, -2], [36, -8], [34, -15]], [5.5, 5, 1]], // Tail.
        [[[-27, -4], [-28, 3], [-24, 11]], [6.4, 5, 0.8]], // Beard.
      ]) solids.push(ribbon(points, widths));
      solids.push(path('M-29 34Q-14 31 0 33Q15 31 29 34Q18 44.5 0 44.5Q-18 44.5 -29 34Z'));
      add('M-28 -10.6C-26.6 -13.4 -23 -13.6 -21.6 -11.4C-23.6 -9.4 -26.4 -9 -28 -10.6Z'); // Eye.
      add('M-14 -17C-10 -18.6 -5.6 -15 -4.6 -10.6C-8 -10.6 -12.6 -12.6 -14 -17Z'); // Ear.
      for (const [x, y, turn] of [[-15.6, -27, 8], [-13, -33.4, 45], [-7, -37, 85], [-0.4, -36.6, 115], [5, -32.4, 155]]) add('M-2.4 0Q0 -1.3 2.4 0Q0 1.3 -2.4 0Z', x, y, turn);
      add('M-14 1C-12 -7 -1 -7 0 1C0 8 -9 9 -9 3C-9 -1 -4 -1 -4 2C-5 1 -7 1.4 -6.6 3.4C-6 5.6 -2.4 5 -2.6 1C-3.4 -4 -10 -4 -14 1Z'); // Shoulder scroll.
      for (let i = 0; i < 5; i++) add('M0 -1.5C-2.3 -2.8 -2.3 -6 0 -6.8C2.3 -6 2.3 -2.8 0 -1.5Z', 23.5, 3, i * 72);
      for (const [x, y] of [[5, -4], [11, -5], [8, 1], [14, 1], [5, 6], [11, 7]]) add('M-2.6 0Q0 -1.9 3.2 0Q0 1.3 -2.6 0Z', x, y, 18);
      for (const x of [-18, -6, 6, 18]) add('M-3.6 0.6Q0 -3 3.6 0.6Q0 -0.4 -3.6 0.6Z', x, 39 - Math.abs(x) * 0.08);
      return { solids, cuts };
    }
    function springMotif() {
      const solid = new Path2D();
      solid.addPath(glyph(CHUN), new DOMMatrix().scale(0.66).translate(-51, -50));
      return { solids: [solid], cuts: new Path2D() };
    }

    /* ---------- Putting it together ---------- */

    const tableX = x => W / 2 + (x - 720) * W / 1440;
    const tableY = y => H - (820 - y) * v;
    // Steam sources, set by paintDishes: x, y, spread, height, strength.
    let steam = [];

    // A saucer under the skin button, so its icon stays readable on the dark wood.
    function paintSaucer(ctx, r) {
      plate(ctx, W - 32, H - 30, r, K, () => line(ctx, oval(W - 32, H - 30, r * 0.9), c.cobalt, 1.5 * Math.max(s, 0.7)));
    }
    function paintDishes(ctx) {
      const saucer = Math.max(58 * s, 42);
      if (!room.dishes) return paintSaucer(ctx, saucer);
      const put = (paint, x, y, ...rest) => at(ctx, tableX(x), tableY(y), s, () => paint(ctx, 0, 0, ...rest));
      put(rolls, 588, 660);
      put(tangyuan, 868, 662);
      put(teaSet, 142, 716);
      put(hotPot, 366, 762);
      put(steamer, 1072, 752);
      put(fish, 720, 736);
      put(setting, 206, 813);
      put(chopsticks, 312, 818, -0.25);
      put(setting, 480, 813);
      put(chopsticks, 586, 820, -0.25);
      put(setting, 900, 818);
      put(chopsticks, 1006, 838, -0.25);
      const free = W - 32 - saucer;
      const cards = Math.min(tableX(1276), free - 72 * s);
      if (cards - 84 * s > tableX(1072) + 112 * s) at(ctx, cards, tableY(790), s, () => envelopes(ctx, 0, 0));
      const fruit = Math.min(tableX(1318), tableY(730) + 26 * s < H - 30 - saucer * K ? W : free - 44 * s);
      if (fruit - 74 * s > tableX(1072) + 112 * s) at(ctx, fruit, tableY(730), s, () => oranges(ctx, 0, 0));
      paintSaucer(ctx, saucer);
      const source = (x, y, dy, spread, height, strength) => ({ x: tableX(x), y: tableY(y) - dy * s, spread: spread * s, height: height * s, strength });
      steam = [source(1006, 752, 74, 30, 230, 0.65), source(1142, 752, 74, 30, 190, 0.5), source(300, 762, 112, 26, 230, 0.8), source(434, 762, 112, 26, 130, 0.6),
        source(868, 663, 46, 18, 80, 0.5), source(170, 741, 30, 8, 60, 0.6)];
    }
    function paint() {
      const { sill, R, cy, scroll, lantern } = room;
      layers = { grade: paintGrade() };
      const [left, top] = [Math.max(0, W / 2 - R), Math.max(0, cy - R)];
      layers.sky = sheet(left, top, Math.min(W, R * 2), sill - top + 2, paintSky);
      const hills = Math.max(0, sill - R * 0.68);
      layers.town = sheet(left, hills, Math.min(W, R * 2), sill - hills + 2, paintTown);
      layers.room = sheet(0, 0, W, room.table + W * 0.08, ctx => {
        paintWall(ctx);
        paintWindow(ctx);
        // Paper-cuts go between the mullions and the lattice, where there is clear glass.
        const cutY = Math.max(cy - R * 0.45, 100 * s);
        const [inner, outer] = [R * 0.37, Math.sqrt(Math.max(0, (R - 74 * s) ** 2 - (cy - cutY + 24 * s) ** 2))];
        const size = Math.min(60 * s, (outer - inner) / 2 - 8 * s);
        if (size > 24 && cutY - size > 36 && cutY + size < room.box.top - 8) {
          const shift = (inner + outer) / 2;
          paperCut(ctx, W / 2 - shift, cutY, size, goatMotif());
          paperCut(ctx, W / 2 + shift, cutY, size, springMotif());
        }
        paintSill(ctx);
        if (room.sides) {
          at(ctx, tableX(196), sill + 15 * v, s, () => vase(ctx, 0, 0));
          if (room.narcissus + 74 * s < W) at(ctx, room.narcissus, sill + 15 * v, s, () => narcissus(ctx, 0, 0));
        }
      }, true);
      const tableTopY = room.table - 110 * s;
      layers.table = sheet(0, tableTopY, W, H - tableTopY, ctx => {
        paintTable(ctx);
        paintSunlight(ctx);
        paintDishes(ctx);
      }, true);
      if (room.sides) {
        const { x, y } = room.cat;
        layers.cat = sheet(x - 125 * s, y - 105 * s, 260 * s, 115 * s, ctx => at(ctx, x, y, s, () => {
          grounded(ctx, 14, -4, 88, 0.5, 14);
          paintCat(ctx);
        }), true);
        // The tail is drawn live, so its colors are graded here.
        const graded = name => {
          const [near, far] = [c['grade-near'], c['grade-far']].map(rgb => rgb.split(' ').map(Number));
          const hex = c[name];
          return `rgb(${[1, 3, 5].map((at, i) => Math.round(parseInt(hex.slice(at, at + 2), 16) * lerp(far[i], near[i], 0.72) / 255)).join(' ')})`;
        };
        room.fur = graded('fur');
        room.furDark = graded('fur-dark');
        room.furLight = graded('fur-light');
      }
      if (scroll.show) {
        const { x, y, length } = scroll;
        layers.scroll = sheet(x - 90 * s, y - 32 * s, 180 * s, (length + 60) * s, ctx => at(ctx, x, y, s, () => paintScroll(ctx, length)), true);
        layers.rod = sheet(x - 90 * s, y - 12 * s, 180 * s, 30 * s, ctx => at(ctx, x, y, s, () => paintRod(ctx)), true);
      }
      if (lantern.show) layers.lantern = sheet(-90 * s, -92 * s, 180 * s, 350 * s, ctx => at(ctx, 0, 0, s, () => paintLantern(ctx)));
      if (night) layers.halo = sheet(-340 * s, -340 * s, 680 * s, 680 * s, ctx => glow(ctx, 0, 0, 340 * s, c.glow, 0.42));
      if (night) layers.ember = sheet(-32, -32, 64, 64, ctx => glow(ctx, 0, 0, 32, '255 128 40', 0.7));
      layers.puff = sheet(-32, -32, 64, 64, ctx => {
        ctx.fillStyle = radial(ctx, 0, 0, 32, '#ffffff55', '#ffffff38', '#ffffff12', '#ffffff00');
        ctx.fillRect(-32, -32, 64, 64);
      });
    }

    /* ---------- What moves ---------- */

    const SPARKS = () => [c.gold, c['petal-light'], '#7fa8ff', c['orange-light'], '#ff7d92'];
    function burst(x, y, age = 0, hue = Math.floor(Math.random() * 5)) {
      const power = lerp(125, 205, Math.random()) * clamp(room.R / 510, 0.7, 1.6);
      const count = 72;
      return {
        x, y, age, power, life: 2.2, color: SPARKS()[hue],
        sparks: Array.from({ length: count }, (_, i) => {
          // Points on a sphere, seen from the side.
          const z = 1 - 2 * (i + 0.5) / count;
          const r = Math.sqrt(1 - z * z) * power * lerp(0.9, 1.05, Math.random());
          return [Math.cos(i * 2.39996) * r, Math.sin(i * 2.39996) * r];
        }),
      };
    }
    function poseFireworks() {
      if (night) shells = [[-0.3, 0.26, 0.9], [0.2, 0.16, 0.6], [0.6, 0.45, 1.1]].map(([x, y, age], i) => burst(W / 2 + x * room.R, room.sill * y, age, [4, 0, 2][i]));
    }
    function drawFireworks(ctx, dt) {
      if (dt) {
        nextShell -= dt;
        if (nextShell <= 0) {
          side = -side;
          shells.push(burst(W / 2 + side * lerp(0.1, 0.68, Math.random()) * room.R, room.sill * lerp(0.13, 0.36, Math.random())));
          nextShell = lerp(1.6, 3.4, Math.random());
        }
        shells.forEach(shell => { shell.age += dt; });
        shells = shells.filter(shell => shell.age < shell.life);
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const { x, y, age, life, power, color, sparks } of shells) {
        const fade = clamp((life - age) / (life * 0.45), 0, 1) * Math.min(1, age / 0.3) ** 2;
        // Trails burn up as the sparks slow down; a dying shell is points of light, not rain.
        const trail = 0.36 * clamp((life - age) / 1.6, 0.15, 1);
        const reach = t => (1 - Math.exp(-1.9 * Math.max(0, t))) / 1.9;
        const rgb = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)).join(' ');
        ctx.strokeStyle = color;
        for (let i = 0; i < 3; i++) {
          const [a, b] = [age - trail * (1 - i / 3), age - trail * (1 - (i + 1) / 3)];
          const [r0, r1, f0, f1] = [reach(a), reach(b), 9 * Math.max(0, a) ** 2, 9 * Math.max(0, b) ** 2];
          ctx.beginPath();
          for (const [dx, dy] of sparks) {
            ctx.moveTo(x + dx * r0, y + dy * r0 + f0);
            ctx.lineTo(x + dx * r1, y + dy * r1 + f1);
          }
          ctx.globalAlpha = fade * [0.14, 0.4, 0.9][i];
          ctx.lineWidth = (0.9 + i * 0.55) * clamp(s, 0.8, 1.6);
          ctx.stroke();
        }
        if (fade > 0.02) glow(ctx, x, y + 6 * age * age, power * reach(age) * 1.9 * 1.25, rgb, fade * 0.16);
        ctx.globalAlpha = 1;
        const flash = clamp(1 - age / 0.8, 0, 1) ** 2;
        if (flash > 0.01) glow(ctx, x, y, power, c.glow, flash * 0.4);
      }
      ctx.restore();
    }
    function drawSnow(ctx, t) {
      const { sill, R } = room;
      ctx.fillStyle = '#ffffff';
      for (const near of [false, true]) {
        ctx.globalAlpha = near ? 0.92 : 0.6;
        ctx.beginPath();
        for (const flake of flakes) {
          if (flake.near > 0.5 !== near) continue;
          const x = W / 2 - R + ((flake.x * R * 2 + Math.sin(t * flake.rate + flake.phase) * flake.sway - t * 5 * flake.near) % (R * 2) + R * 2) % (R * 2);
          const y = (flake.y * sill + t * flake.fall) % sill;
          ctx.moveTo(x + flake.r, y);
          ctx.arc(x, y, flake.r, 0, TAU);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Each source is one curling thread of overlapping puffs that widens as it rises.
    function drawSteam(ctx, t) {
      const PUFFS = 18;
      steam.forEach(({ x, y, spread, height, strength }, n) => {
        for (let i = 0; i < PUFFS; i++) {
          const p = (t * 0.11 + i / PUFFS + n * 0.37) % 1;
          const curl = Math.sin(p * 7 - t * 0.55 + n * 1.9) * spread * (0.25 + p * 0.95) + Math.sin(p * 3 + t * 0.3 + n) * spread * 0.4;
          const r = spread * lerp(0.42, 1.15, p);
          ctx.globalAlpha = Math.sin(Math.PI * p ** 0.7) * strength * (night ? 0.62 : 0.9);
          ctx.drawImage(layers.puff.canvas, x + curl - r, y - p * height - r * 1.35, r * 2, r * 2.7);
        }
      });
      ctx.globalAlpha = 1;
    }
    // Charcoal in the hot pot: its own light, so it is added after the night grade.
    function drawEmbers(ctx, t) {
      const flicker = 0.8 + 0.12 * Math.sin(t * 3.1) + 0.08 * Math.sin(t * 7.3);
      const [x, y] = [tableX(366), tableY(762)];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const [dx, dy, rx, ry, a] of [[1, -156, 20, 9, 1], [0, -160, 60, 42, 0.75], [-31, -1, 13, 10, 0.9], [0, 4, 15, 11, 0.9], [31, -1, 13, 10, 0.9], [0, 22, 105, 34, 0.5]]) {
        ctx.globalAlpha = a * flicker;
        ctx.drawImage(layers.ember.canvas, x + (dx - rx) * s, y + (dy - ry) * s, rx * 2 * s, ry * 2 * s);
      }
      ctx.restore();
    }
    // The scroll unrolls while the page does.
    const unrolled = SearcherSkins.opening();
    function drawScroll(ctx) {
      const { x, y, length } = room.scroll;
      const part = unrolled();
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 90 * s, y - 32 * s, 180 * s, (32 + 4 + length * part + (part < 1 ? 0 : 30)) * s);
      ctx.clip();
      show(ctx, layers.scroll);
      ctx.restore();
      show(ctx, layers.rod);
      ctx.save();
      ctx.translate(0, (length * part + 2) * s);
      show(ctx, layers.rod);
      ctx.restore();
    }

    return SearcherSkins.canvasLayer({
      fps: 75, // Every frame at 60 Hz, every second one at 120 Hz.
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        if (W < 2 || H < 2) return;
        if (!layers) paint();
        show(ctx, layers.sky);
        if (night) drawFireworks(ctx, dt);
        show(ctx, layers.town);
        drawSnow(ctx, t);
        show(ctx, layers.room);
        if (layers.scroll) drawScroll(ctx);
        if (layers.lantern) {
          const { x, y } = room.lantern;
          const swing = Math.sin(t * 0.7) * 0.022 + Math.sin(t * 0.43 + 1) * 0.012;
          if (night) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.9 + 0.06 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 5.1);
            ctx.translate(x - Math.sin(swing) * 110 * s, y + 108 * s);
            show(ctx, layers.halo);
            ctx.restore();
          }
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(swing);
          show(ctx, layers.lantern);
          ctx.restore();
        }
        if (layers.cat) {
          const { x, y } = room.cat;
          at(ctx, x, y, s, () => drawTail(ctx, t));
          // Slow breathing: the back rises, the paws stay put.
          const breath = still.matches ? 0 : Math.sin(t * 1.25);
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(1 + breath * 0.002, 1 + breath * 0.012);
          ctx.translate(-x, -y);
          show(ctx, layers.cat);
          ctx.restore();
        }
        show(ctx, layers.table);
        if (room.dishes) {
          if (night) drawEmbers(ctx, t);
          drawSteam(ctx, t);
        }
      },
    });
  },
});
