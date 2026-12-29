"use strict";

// Halloween: a storybook autumn night. A crooked mansion stands on a hill in front of a
// huge low moon; a path winds down from it to an iron gate, a small graveyard and a few
// jack-o'-lanterns; a gnarled tree with an owl and a lantern frames the left side.
// Dark mode is moonlit; light mode is a hazy dusk with the sun low behind the house.
//
// The disc is the one key light: every prop gets a bright edge on the side facing it
// (rimLight) and a long shadow falling away from it (stand). Everything still is painted
// once into cached sheets; per frame only sheets, bats, leaves, fog and glows are drawn.
SearcherSkins.define('halloween', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const lerp = (a, b, t) => a + (b - a) * t;

    // Deterministic randomness, so a repaint shows the same picture.
    const seeded = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let h = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h;
      return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
    };
    const hash = (x, y) => {
      const h = Math.imul((Math.imul(x, 374761393) + Math.imul(y, 668265263)) ^ 0x5bf03635, 1274126177);
      return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
    };
    function noise(x, y, wrap = 4096) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const u = (x - ix) ** 2 * (3 - 2 * (x - ix));
      const v = (y - iy) ** 2 * (3 - 2 * (y - iy));
      const x0 = ((ix % wrap) + wrap) % wrap;
      const x1 = (x0 + 1) % wrap;
      return lerp(lerp(hash(x0, iy), hash(x1, iy), u), lerp(hash(x0, iy + 1), hash(x1, iy + 1), u), v);
    }
    function fbm(x, y, octaves, wrap = 4096) {
      let sum = 0;
      let gain = 0.5;
      for (let i = 0; i < octaves; i++, gain /= 2) sum += gain * noise(x * 2 ** i, y * 2 ** i + i * 17, wrap * 2 ** i);
      return sum / (1 - gain * 2);
    }

    let W = 0;
    let H = 0;
    let c = {};           // Token name -> [r, g, b].
    let night = false;
    let place = null;     // Layout, computed in resize().
    let art = null;       // Cached sheets, painted on the next draw.
    let clock = 0;

    const mix = (a, b, t) => [0, 1, 2].map(i => Math.round(lerp(c[a][i], c[b][i], t)));
    const rgb = (color, alpha = 1) => `rgb(${(typeof color === 'string' ? c[color] : color).join(' ')} / ${alpha})`;

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sky-horizon', 'glow', 'moon', 'moon-low', 'moon-shade', 'cloud', 'cloud-lit',
        'ridge-far', 'ridge', 'hill', 'hill-lit', 'haze', 'wall', 'wall-lit', 'roof', 'roof-lit', 'trim', 'rim', 'pane', 'window', 'hot',
        'ground', 'ground-lit', 'ground-deep', 'grass', 'path', 'stone', 'stone-lit', 'stone-deep', 'moss', 'iron',
        'bark', 'bark-lit', 'bark-deep', 'pumpkin', 'pumpkin-lit', 'pumpkin-deep', 'stem', 'candle', 'shadow', 'fog',
        'leaf-1', 'leaf-2', 'leaf-3', 'bat', 'ghost'];
      c = Object.fromEntries(names.map(name => {
        const value = parseInt(SearcherSkins.cssVar(`--hw-${name}`).slice(1), 16);
        return [name, [value >> 16, (value >> 8) & 255, value & 255]];
      }));
      night = SearcherSkins.cssVar('--hw-night') === '1';
      art = null;
    }

    function resize(width, height) {
      W = width;
      H = height;
      art = null;
      const s = clamp(Math.min(W / 1440, H / 820), 0.45, 1.7);
      const box = SearcherSkins.searchBox();
      const side = W - box.right;
      const house = side < 150 ? null : { x: box.right + side * 0.53, y: H * 0.665, k: Math.min(s * 1.06, side / 330) };
      const moon = house
        ? { x: house.x - 44 * house.k, y: house.y - 218 * house.k, r: 188 * house.k }
        : { x: W * 0.8, y: Math.max(box.top * 0.42, 60), r: Math.min(W * 0.13, box.top * 0.36) };
      const gateX = W * 0.6;
      const gate = Math.min(104 * s, groundAt(gateX) - box.bottom - 8);
      place = {
        s, box, house, moon,
        gate: { x: gateX, y: groundAt(gateX) + 6 * s, h: gate < 46 * s ? 0 : gate },
        tree: { x: clamp(box.left * 0.27, 8, W * 0.085), y: H * 0.925, v: H / 820 },
      };
    }
    // Top edge of the foreground: higher at both sides, a dip where the path runs.
    function groundAt(x) {
      const u = x / W;
      return H * (0.85 - 0.028 * smooth(0.45, 0, u) - 0.03 * smooth(0.68, 1, u) + 0.005 * Math.sin(u * 17) + 0.003 * Math.sin(u * 41));
    }

    // ---- Painting helpers -------------------------------------------------------------

    // An offscreen canvas covering a rectangle of the page, painted in page coordinates.
    function sheet(x, y, w, h, paint) {
      const ratio = devicePixelRatio || 1;
      const image = document.createElement('canvas');
      image.width = Math.max(1, Math.ceil(w * ratio));
      image.height = Math.max(1, Math.ceil(h * ratio));
      const ctx = image.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.translate(-x, -y);
      paint(ctx);
      return { image, x, y, w: image.width / ratio, h: image.height / ratio };
    }
    // Canvas filters count device pixels. Only for cached sheets, never per frame.
    const blur = size => `blur(${(size * (devicePixelRatio || 1)).toFixed(2)}px)`;
    const put = (ctx, { image, x, y, w, h }) => ctx.drawImage(image, x, y, w, h);
    // A small per-pixel texture, meant to be stretched: pixel(u, v) returns [color, alpha].
    function texture(w, h, pixel) {
      const image = document.createElement('canvas');
      image.width = w;
      image.height = h;
      const ctx = image.getContext('2d');
      const data = ctx.createImageData(w, h);
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
          const [color, alpha] = pixel((x + 0.5) / w, (y + 0.5) / h);
          data.data[i] = color[0];
          data.data[i + 1] = color[1];
          data.data[i + 2] = color[2];
          data.data[i + 3] = alpha * 255;
        }
      }
      ctx.putImageData(data, 0, 0);
      return image;
    }
    function fade(ctx, x0, y0, x1, y1, stops) {
      const fill = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach(([at, color, alpha]) => fill.addColorStop(at, rgb(color, alpha)));
      return fill;
    }
    function halo(ctx, x, y, radius, color, alpha, squash = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, squash);
      const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      for (const [at, part] of [[0, 1], [0.2, 0.62], [0.45, 0.25], [0.72, 0.06], [1, 0]]) fill.addColorStop(at, rgb(color, alpha * part));
      ctx.fillStyle = fill;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }
    // Light catching the edge that faces (dx, dy): the shape minus itself moved the other way.
    function rimLight(part, dx, dy, color, alpha) {
      const edge = document.createElement('canvas');
      edge.width = part.image.width;
      edge.height = part.image.height;
      const ratio = devicePixelRatio || 1;
      const ctx = edge.getContext('2d');
      ctx.drawImage(part.image, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(part.image, -dx * ratio, -dy * ratio);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = rgb(color, alpha);
      ctx.fillRect(0, 0, edge.width, edge.height);
      const target = part.image.getContext('2d');
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.globalCompositeOperation = 'source-atop';
      target.drawImage(edge, 0, 0);
      target.restore();
    }
    // Paints a prop standing at (x, y) with its rim light and its shadow on the ground.
    function stand(ctx, x, y, w, h, paint, { shadow = 1, rim = 1, tall = h } = {}) {
      const { s, moon } = place;
      const part = sheet(-w / 2, -h, w, h + 14 * s, paint);
      const toLight = Math.sign(moon.x - x) * clamp(Math.abs(moon.x - x) / (W * 0.12), 0.25, 1);
      rimLight(part, 1.5 * s * toLight, -0.9 * s, 'rim', (night ? 0.55 : 0.8) * rim);
      const cast = sheet(-w / 2, -h, w, h, shade => {
        put(shade, part);
        shade.globalCompositeOperation = 'source-in';
        shade.fillStyle = fade(shade, 0, 0, 0, -tall * 1.05, [[0, 'shadow', 0.62], [0.5, 'shadow', 0.34], [1, 'shadow', 0]]);
        shade.fillRect(-w / 2, -h, w, h);
      });
      const length = night ? 0.62 : 0.95;
      ctx.save();
      ctx.globalAlpha = shadow;
      ctx.filter = blur(0.9 * s);
      ctx.transform(1, 0, clamp((moon.x - x) / (W * 0.5), -1.1, 1.1) * length, -length, x, y - 2 * s);
      ctx.imageSmoothingQuality = 'high';
      put(ctx, cast);
      ctx.restore();
      ctx.save();
      ctx.translate(x, y);
      put(ctx, part);
      ctx.restore();
    }
    // A tapered shape along a smooth curve through [x, y, width] points.
    function ribbon(points, rough = 0) {
      const line = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
        for (let k = i ? 1 : 0; k <= 12; k++) {
          const t = k / 12;
          line.push([0, 1, 2].map(n => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * t + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t +
            (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t ** 3)));
        }
      }
      const rows = line.map(([x, y, w], i) => {
        const [ax, ay] = line[Math.max(0, i - 1)];
        const [bx, by] = line[Math.min(line.length - 1, i + 1)];
        const angle = Math.atan2(by - ay, bx - ax);
        return { x, y, w: Math.max(0.4, w), angle, nx: -Math.sin(angle), ny: Math.cos(angle) };
      });
      const path = new Path2D();
      const edge = (row, side, i) => {
        const reach = side * row.w * (0.5 + rough * (noise(i * 0.42, side * 9) - 0.5));
        path.lineTo(row.x + row.nx * reach, row.y + row.ny * reach);
      };
      rows.forEach((row, i) => edge(row, 1, i));
      for (let i = rows.length - 1; i >= 0; i--) edge(rows[i], -1, i);
      path.closePath();
      return { path, rows };
    }
    // A bare branch: it wanders, thins out and sends smaller ones to alternating sides. Every
    // piece runs between midpoints, so it bends instead of kinking. Tips are added to `ends`.
    function sprout(ctx, x, y, angle, length, width, random, depth, ends) {
      const unit = Math.min(8 * place.s, length / 7);
      const steps = Math.max(3, Math.round(length / unit));
      const forks = 0.44 * Math.sqrt(unit / (8 * place.s));
      const curl = (random() - 0.5) * 0.2;
      let side = random() < 0.5 ? 1 : -1;
      let mx = x;
      let my = y;
      let run = null; // Pieces of about the same width form one stroke, which leaves no seams.
      let thick = 0;
      for (let i = 0; i < steps; i++) {
        const taper = 1 - (i / steps) * 0.85;
        angle += curl + (random() - 0.5) * 0.5;
        const nx = x + Math.cos(angle) * unit;
        const ny = y + Math.sin(angle) * unit;
        const wide = Math.max(0.5, width * taper);
        if (!run || wide < thick * 0.86) {
          if (run) ctx.stroke(run);
          run = new Path2D();
          run.moveTo(mx, my);
          ctx.lineWidth = thick = wide;
        }
        run.quadraticCurveTo(x, y, mx = (x + nx) / 2, my = (y + ny) / 2);
        if (depth && i > steps * 0.15 && random() < forks) {
          sprout(ctx, mx, my, angle + side * (0.45 + random() * 0.6), length * (0.35 + random() * 0.3) * (0.5 + taper / 2), width * taper * 0.66, random, depth - 1, ends);
          ctx.lineWidth = thick;
          side = -side;
        }
        x = nx;
        y = ny;
      }
      ctx.stroke(run);
      ends?.push([mx, my]);
    }
    // Grass blades rooted at (x, y), leaning with the wind.
    function tuft(ctx, x, y, size, count, random) {
      for (let i = 0; i < count; i++) {
        const root = x + (random() - 0.5) * size * 0.9;
        const tip = root + (random() - 0.62) * size * 0.9;
        const rise = size * (0.45 + random() * 0.6);
        ctx.moveTo(root - size * 0.035, y);
        ctx.quadraticCurveTo(root - size * 0.02, y - rise * 0.6, tip, y - rise);
        ctx.quadraticCurveTo(root + size * 0.05, y - rise * 0.5, root + size * 0.045, y);
      }
    }
    // A leaf about 2 units long, stem down: 0 is a maple, 1 an oval.
    const LEAF = [
      new Path2D('M0 1 L.04 .5 Q.3 .62 .5 .5 L.42 .32 Q.7 .3 .95 .02 L.7 -.06 L.78 -.42 L.45 -.3 L.34 -.42 L.2 -.62 L0 -1 L-.2 -.62 L-.34 -.42 L-.45 -.3 L-.78 -.42 L-.7 -.06 L-.95 .02 Q-.7 .3 -.42 .32 L-.5 .5 Q-.3 .62 -.04 .5 Z'),
      new Path2D('M0 1 L.03 .72 Q.62 .3 .42 -.35 Q.25 -.8 0 -1 Q-.25 -.8 -.42 -.35 Q-.62 .3 -.03 .72 Z'),
    ];
    const VEINS = new Path2D('M0 .7 V-.8 M0 .3 L.5 .05 M0 .3 L-.5 .05 M0 -.05 L.38 -.32 M0 -.05 L-.38 -.32');

    // ---- Sky, moon and distance -------------------------------------------------------

    function paintMoon(ctx) {
      const { x, y, r } = place.moon;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.clip();
      // The soft seas come from a small texture; only the crisp parts are drawn full size.
      ctx.drawImage(texture(300, 300, (u, v) => {
        const px = u * 2 - 1;
        const py = v * 2 - 1;
        const d = Math.min(1, Math.hypot(px, py));
        const bulge = 1 + 0.45 * d * d; // Features crowd toward the edge, as on a sphere.
        const seas = smooth(0.47, 0.68, fbm(px * bulge * 1.5 + 5.3, py * bulge * 1.5 + 2.1, 4));
        const grain = fbm(px * bulge * 7 + 40, py * bulge * 7, 3) - 0.5;
        const shade = clamp((seas * 0.54 + grain * 0.42) * (night ? 1 : 0.5) + d ** 6 * 0.18);
        const base = mix('moon', 'moon-low', smooth(-0.3, 1, py));
        return [base.map((value, i) => lerp(value, c['moon-shade'][i], shade)), 1];
      }), x - r, y - r, r * 2, r * 2);
      const random = seeded(31);
      const strength = night ? 1 : 0.5;
      const spot = d => { // Moves to a random place on the disc, foreshortened toward the edge.
        const angle = random() * TAU;
        ctx.translate(x + Math.cos(angle) * d * r, y + Math.sin(angle) * d * r);
        ctx.rotate(angle);
        ctx.scale(Math.sqrt(1 - d * d * 0.85), 1);
      };
      for (let i = 0; i < 30; i++) { // Shallow craters: a soft floor and one brighter wall.
        const size = (0.012 + random() ** 4 * 0.06) * r;
        ctx.save();
        spot(Math.sqrt(random()) * 0.92);
        halo(ctx, size * 0.5, 0, size * 2.4, 'moon', 0.5 * strength);
        halo(ctx, 0, 0, size * 2, 'moon-shade', 0.75 * strength);
        ctx.restore();
      }
      for (const [d, size] of [[0.62, 0.3], [0.4, 0.19], [0.74, 0.16]]) { // Young ones with bright rays.
        ctx.save();
        spot(d);
        for (let i = 0; i < 15; i++) {
          const long = size * r * (0.4 + random() * 0.6);
          ctx.rotate(TAU / 15 + (random() - 0.5) * 0.3);
          ctx.fillStyle = fade(ctx, 0, 0, long, 0, [[0, 'moon', 0.32 * strength], [1, 'moon', 0]]);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(long, -long * 0.055);
          ctx.lineTo(long, long * 0.055);
          ctx.fill();
        }
        halo(ctx, 0, 0, size * r * 0.4, 'moon', 0.9 * strength);
        halo(ctx, 0, 0, size * r * 0.09, 'moon-shade', 0.7 * strength);
        ctx.restore();
      }
      ctx.restore();
    }
    function paintSky(ctx) {
      const { moon } = place;
      const low = H * 0.8;
      ctx.fillStyle = fade(ctx, 0, 0, 0, low, [[0, 'sky-top'], [0.4, 'sky-mid'], [0.74, 'sky-low'], [1, 'sky-horizon']]);
      ctx.fillRect(0, 0, W, H);
      if (night) {
        const random = seeded(7);
        for (let i = 0; i < W * H / 6500; i++) {
          const x = random() * W;
          const y = random() ** 1.3 * H * 0.66;
          const size = 0.35 + random() ** 4 * 0.9;
          ctx.fillStyle = rgb('moon', (0.25 + random() * 0.6) * smooth(moon.r * 1.1, moon.r * 2.6, Math.hypot(x - moon.x, y - moon.y)) * smooth(low, 0, y));
          ctx.beginPath();
          ctx.arc(x, y, size, 0, TAU);
          ctx.fill();
        }
      }
      halo(ctx, moon.x, moon.y, moon.r * 4.2, 'glow', night ? 0.42 : 0.7);
      halo(ctx, moon.x, moon.y, moon.r * 1.9, 'glow', night ? 0.5 : 0.8);
      ctx.imageSmoothingQuality = 'high';
      paintMoon(ctx);
      // Long stratus clouds. Comparing the density a step nearer the moon gives a lit lining.
      const aspect = W / H;
      const mu = moon.x / W;
      const mv = moon.y / H;
      const density = (u, v) => fbm(u * aspect * 1.7 + fbm(u * 3, v * 4, 2) * 0.7, v * 8.5, 5);
      const clouds = texture(360, 205, (u, v) => {
        const band = 0.5 + 0.5 * smooth(0.28, 0.02, Math.abs(v - 0.46)) - 0.4 * smooth(0.62, 0.8, v);
        const d = density(u, v);
        const far = Math.hypot((u - mu) * aspect, v - mv);
        const near = smooth(0.95, 0.1, far);
        const lining = clamp((d - density(u + (mu - u) * 0.035, v + (mv - v) * 0.035 - 0.006)) * 5 + 0.3);
        const alpha = smooth(0.5, 0.72, d) * band * (night ? 0.88 : 0.72) * lerp(0.55, 1, smooth(0.1, 0.4, far));
        return [mix('cloud', 'cloud-lit', clamp(lining * (0.15 + near) + near * 0.12)), clamp(alpha)];
      });
      ctx.drawImage(clouds, 0, 0, W, H * 0.8);
      // Haze thickens toward the horizon and swallows the foot of the moon.
      ctx.fillStyle = fade(ctx, 0, H * 0.42, 0, low, [[0, 'sky-horizon', 0], [0.6, 'sky-horizon', night ? 0.3 : 0.42], [1, 'haze', 0.85]]);
      ctx.fillRect(0, H * 0.42, W, H);
    }
    // Barely visible per-pixel grain, which hides banding in the long gradients.
    function paintGrain(ctx) {
      const random = seeded(1);
      const tile = texture(160, 160, () => {
        const value = random();
        return [value < 0.5 ? [0, 0, 0] : [255, 255, 255], Math.abs(value - 0.5) * 0.036];
      });
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = ctx.createPattern(tile, 'repeat');
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
    // A wooded ridge fading into haze at its foot.
    function paintRidge(ctx, color, base, height, seed, trees) {
      const random = seeded(seed);
      const { s } = place;
      const edge = x => base - height * (0.25 + 1.1 * fbm(x / W * 3.4 + seed, seed, 3));
      const path = new Path2D();
      path.moveTo(-9, H);
      for (let x = -9; x < W + 20;) {
        const y = edge(x);
        path.lineTo(x, y);
        // Woods come in clumps; between them the ridge stays open.
        const wood = smooth(0.44, 0.64, noise(x / (110 * s) + seed * 3, seed));
        const step = trees * s * (0.45 + random() * 0.5);
        if (wood > 0.1) {
          const tall = trees * s * (0.45 + random() ** 1.6 * 1.7) * wood;
          if (random() < 0.45) { // A round-headed tree among the firs.
            path.bezierCurveTo(x - step * 0.3, y - tall * 0.7, x + step * 0.9, y - tall * 0.95, x + step * 0.9, y - tall * 0.12);
            x += step;
            continue;
          }
          // A fir: drooping tiers up one side and down the other.
          for (const [out, up] of [[0.02, 0.1], [0.27, 0.42], [0.14, 0.36], [0.36, 0.68], [0.27, 0.63], [0.5, 1], [0.73, 0.61], [0.64, 0.67], [0.88, 0.34], [0.74, 0.41], [0.99, 0.08]]) path.lineTo(x + step * out, y - tall * up);
        }
        x += step;
      }
      path.lineTo(W + 20, H);
      ctx.fillStyle = fade(ctx, 0, base - height * 1.2, 0, base + height * 0.9, [[0, color], [0.45, color], [1, mix(color, 'haze', 0.6)]]);
      ctx.fill(path);
    }
    // The village beyond the moor: a steeple and a few roofs, barely there.
    function paintVillage(ctx, x, y) {
      const { s } = place;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.fillStyle = rgb(mix('ridge-far', 'ridge', 0.8));
      ctx.fill(new Path2D('M-6 6 V-24 L-8 -24 L-1 -58 L-.6 -66 L0 -58 L6 -24 H4 V-14 L22 -14 L27 -4 V8 Z M34 10 V-6 L43 -15 L53 -6 V10 Z M58 10 V-2 L64 -9 H78 L84 -1 V10 Z M-46 10 V-3 L-38 -12 L-29 -4 V10 Z M-25 8 V-7 H-22 V-1 L-17 -5 L-9 2 V10 Z'));
      ctx.fillStyle = rgb('window', 0.85);
      for (const [wx, wy] of [[-2.4, -18], [41, -2], [46, -2], [68, 1], [-39, 0]]) ctx.fillRect(wx, wy, 2.2, 3.4);
      ctx.restore();
    }
    function hillAt(x) {
      const { house } = place;
      if (!house) return H * (0.77 - 0.07 * smooth(0.35, 1, x / W));
      const u = (x - house.x) / (W - house.x + 1);
      const v = (house.x - x) / (house.x - W * 0.28);
      const flat = 0.09; // Level ground for the house to stand on.
      return x > house.x
        ? lerp(house.y, H * 0.735, smooth(0.62, 1.5, u))
        : lerp(house.y, H * 0.8, smooth(flat * 2.6, 1, v) * 0.86 + 0.14 * smooth(flat * 2.6, 0.5, v)) + Math.sin(x / (47 * place.s)) * H * 0.004 * smooth(0.25, 0.5, v);
    }
    function paintHill(ctx) {
      const { house, gate, moon, s } = place;
      const path = new Path2D();
      path.moveTo(-5, H);
      for (let x = -5; x <= W + 5; x += 4) path.lineTo(x, hillAt(x));
      path.lineTo(W + 5, H);
      ctx.fillStyle = fade(ctx, 0, H * 0.655, 0, H * 0.86, [[0, mix('hill', 'hill-lit', 0.25)], [0.5, 'hill'], [1, mix('hill', 'haze', 0.42)]]);
      ctx.fill(path);
      ctx.save();
      ctx.clip(path);
      // Mottled heath, stretched along the slope.
      ctx.globalAlpha = 0.55;
      ctx.drawImage(texture(300, 60, (u, v) => {
        const d = fbm(u * 14, v * 9 + u * 3, 4);
        return d > 0.5 ? [c['hill-lit'], (d - 0.5) * 1.5] : [c.hill, (0.5 - d) * 1.6];
      }), 0, H * 0.64, W, H * 0.24);
      ctx.globalAlpha = 1;
      halo(ctx, moon.x - moon.r * 0.5, H * 0.7, W * 0.24, 'hill-lit', night ? 0.6 : 0.85, 0.3);
      if (house) {
        // The path from the front steps to the gate.
        const { x, y, k } = house;
        const { path: way } = ribbon([[x - 6 * k, y - 2, 7 * k], [x + 6 * k, y + 13 * k, 9 * k], [x - 6 * k, y + 31 * k, 12 * k], [x - 84 * k, y + 54 * k, 15 * k],
          [lerp(x, gate.x, 0.62), y + 76 * k, 19 * k], [gate.x + 20 * s, H * 0.81, 27 * k], [gate.x, H * 0.87, 40 * k]], 0.22);
        ctx.fillStyle = rgb('shadow', 0.25);
        ctx.translate(0, 1.6 * k);
        ctx.fill(way);
        ctx.translate(0, -1.6 * k);
        ctx.fillStyle = fade(ctx, 0, y, 0, H * 0.85, [[0, mix('hill', 'path', 0.75)], [1, mix('hill', 'path', 0.55)]]);
        ctx.fill(way);
      }
      ctx.restore();
      const random = seeded(12);
      const blades = new Path2D();
      for (let x = 0; x < W; x += 5 * s) if (random() < 0.7) tuft(blades, x, hillAt(x) + 1.5, (4 + random() * 5) * s, 3, random);
      ctx.fillStyle = rgb(mix('hill', 'hill-lit', 0.3));
      ctx.fill(blades);
    }

    // ---- The mansion ------------------------------------------------------------------
    // Drawn in its own units (about 270 wide, 320 high, feet at y = 0). bend() leans and
    // bows every outline by the same field, so the whole building is crooked as one piece.
    const bent = (x, y) => [x + 7 * Math.sin(y / 78 + 0.4) - y * 0.022 - 3, y + 2.6 * Math.sin(x / 34) * clamp(-y / 60)];
    function bend(points, close = true) {
      const path = new Path2D();
      let [px, py] = points[0];
      path.moveTo(...bent(px, py));
      for (const point of close ? [...points.slice(1), points[0]] : points.slice(1)) {
        const [x, y] = point.slice(-2);
        const [cx, cy] = point.length === 4 ? point : [(px + x) / 2, (py + y) / 2];
        for (let i = 1; i <= 8; i++) {
          const t = i / 8;
          path.lineTo(...bent((1 - t) ** 2 * px + 2 * t * (1 - t) * cx + t * t * x, (1 - t) ** 2 * py + 2 * t * (1 - t) * cy + t * t * y));
        }
        [px, py] = [x, y];
      }
      if (close) path.closePath();
      return path;
    }
    // [center x, sill y, width, height, kind]: 0 arched, 1 square, 2 round.
    const WINDOWS = [
      [-94, -144, 17, 30, 0], [-94, -88, 17, 27, 0], [-94, -26, 18, 28, 0], [-46, -78, 19, 29, 1], [30, -78, 19, 29, 1], [-8, -76, 22, 33, 0],
      [-46, -16, 21, 27, 1], [34, -16, 21, 27, 1], [-8, -140, 17, 17, 2], [92, -26, 26, 27, 1], [92, -84, 13, 18, 0], [47, -180, 10, 19, 0],
    ];
    const DARK = new Set([1, 4, 10]); // Not every room is in use.
    const WALKED = 5; // Someone passes this window now and then.
    function pane([x, y, w, h, kind], grow = 0) {
      const l = x - w / 2 - grow;
      const r = x + w / 2 + grow;
      const b = y + grow;
      const t = y - h - grow;
      if (kind === 1) return bend([[l, b], [l, t], [r, t], [r, b]]);
      if (kind === 0) return bend([[l, b], [l, t + w * 0.45], [l, t, x, t], [r, t, r, t + w * 0.45], [r, b]]);
      const m = y - h / 2;
      return bend([[l, m], [l, t, x, t], [r, t, r, m], [r, b, x, b], [l, b, l, m]]);
    }
    function bars(ctx, [x, y, w, h, kind]) {
      ctx.stroke(bend([[x, y], [x, y - h]], false));
      for (const part of kind === 2 ? [0.5] : [0.36, 0.68]) ctx.stroke(bend([[x - w / 2, y - h * part], [x + w / 2, y - h * part]], false));
    }
    function paintHouse(ctx) {
      const fillWall = (points, l, r, tone = 0) => {
        const shape = bend(points);
        ctx.fillStyle = fade(ctx, l, 0, r, 0, [[0, mix('wall', 'wall-lit', 0.95 - tone)], [0.35, mix('wall', 'wall-lit', 0.45 - tone * 0.4)], [1, 'wall']]);
        ctx.fill(shape);
        ctx.save();
        ctx.clip(shape);
        ctx.lineWidth = 0.7; // Weatherboards.
        for (let y = -2; y > -230; y -= 4.6) {
          ctx.strokeStyle = rgb('roof', 0.55);
          ctx.stroke(bend([[l - 6, y], [r + 6, y]], false));
          ctx.strokeStyle = rgb('wall-lit', 0.22);
          ctx.stroke(bend([[l - 6, y + 0.9], [r + 6, y + 0.9]], false));
        }
        // Dark under the eaves, damp at the foot.
        const top = Math.min(...points.map(p => p.at(-1)));
        const foot = Math.max(...points.map(p => p.at(-1)));
        ctx.fillStyle = fade(ctx, 0, top, 0, foot, [[0, 'roof', 0.85], [0.2, 'roof', 0.1], [0.7, 'roof', 0], [1, 'roof', 0.6]]);
        ctx.fillRect(l - 20, top - 10, r - l + 40, foot - top + 20);
        ctx.restore();
      };
      const fillRoof = (points, l, r, top, foot) => {
        const shape = bend(points);
        ctx.fillStyle = fade(ctx, l, top, r, foot, [[0, 'roof-lit'], [0.45, mix('roof', 'roof-lit', 0.4)], [1, 'roof']]);
        ctx.fill(shape);
        ctx.save();
        ctx.clip(shape);
        ctx.lineWidth = 0.75; // Fish-scale shingles, each row shifted by half.
        for (let y = foot, row = 0; y > top; y -= 5, row++) {
          const scales = new Path2D();
          for (let x = l - 6 + (row % 2) * 3; x < r + 6; x += 6) {
            scales.moveTo(...bent(x - 3, y - 2));
            scales.quadraticCurveTo(...bent(x, y + 2.4), ...bent(x + 3, y - 2));
          }
          ctx.strokeStyle = rgb('trim', 0.16 + 0.1 * noise(row * 0.7, 3));
          ctx.stroke(scales);
        }
        ctx.restore();
      };
      const trim = (points, width = 2) => {
        ctx.strokeStyle = rgb(mix('wall', 'trim', 0.75));
        ctx.lineWidth = width;
        ctx.stroke(bend(points, false));
        ctx.strokeStyle = rgb('roof', 0.7);
        ctx.lineWidth = 0.8;
        ctx.save();
        ctx.translate(0, width / 2 + 0.3);
        ctx.stroke(bend(points, false));
        ctx.restore();
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Back turret and chimneys first; the main block hides their feet.
      fillWall([[37, -130], [37, -208], [58, -208], [58, -130]], 37, 58);
      fillRoof([[31, -205], [44, -222, 48, -262], [51, -222, 65, -205]], 31, 65, -262, -205);
      for (const [x, y, h, w] of [[-52, -160, 48, 12], [109, -90, 74, 14]]) {
        fillWall([[x - w / 2, y], [x - w / 2 + 1, y - h], [x + w / 2 - 1, y - h - 1], [x + w / 2, y]], x - w / 2, x + w / 2);
        trim([[x - w / 2 - 1.5, y - h], [x + w / 2 + 1.5, y - h - 1]], 4);
        trim([[x - w / 2 + 1, y - h - 5], [x - w / 2 + 1, y - h - 1]], 3);
        trim([[x + w / 2 - 2, y - h - 7], [x + w / 2 - 2, y - h - 1]], 3);
      }
      // Right wing.
      fillWall([[60, 0], [60, -72], [92, -132], [124, -72], [124, 0]], 60, 124, 0.3);
      fillRoof([[52, -64], [92, -146], [132, -64], [126, -62], [92, -130], [58, -62]], 52, 132, -146, -62);
      trim([[58, -62], [92, -130], [126, -62]], 1.6);
      trim([[60, -56], [124, -56]], 1.6);
      // Main block under a flared mansard roof with iron cresting.
      fillWall([[-72, 0], [-72, -118], [62, -118], [62, 0]], -72, 62);
      trim([[-72, -60], [62, -60]], 2);
      fillRoof([[-84, -112], [-62, -122, -58, -176], [50, -178], [54, -122, 76, -112]], -84, 76, -178, -112);
      trim([[-84, -112], [76, -112]], 3.4);
      trim([[-60, -176], [52, -178]], 2.4);
      // Attic gable.
      fillWall([[-26, -112], [-26, -146], [-8, -178], [10, -146], [10, -112]], -26, 10);
      fillRoof([[-34, -138], [-10, -166, -8, -196], [-6, -166, 18, -138], [12, -137], [-8, -174], [-28, -137]], -34, 18, -196, -137);
      trim([[-29, -137], [-8, -176], [13, -137]], 1.6);
      // Corner tower with a tall bent hat.
      fillWall([[-117, 0], [-117, -160], [-123, -178], [-65, -178], [-71, -160], [-71, 0]], -120, -66);
      trim([[-119, -164], [-69, -164]], 2);
      trim([[-117, -112], [-71, -112]], 2);
      trim([[-117, -56], [-71, -56]], 2);
      fillRoof([[-133, -172], [-108, -196, -102, -240], [-99, -290, -84, -318], [-92, -280, -88, -240], [-82, -196, -55, -172]], -133, -55, -318, -172);
      trim([[-133, -172], [-55, -172]], 3);
      for (let x = -120; x <= -68; x += 8.6) trim([[x, -171], [x + 1.5, -165]], 1.4); // Brackets.
      // Windows: a lighter frame, then dark glass. paintLights() lays the lit rooms on top.
      WINDOWS.forEach((window, i) => {
        ctx.fillStyle = rgb(mix('wall', 'trim', 0.8));
        ctx.fill(pane(window, 2));
        ctx.fillStyle = rgb('pane');
        ctx.fill(pane(window));
        ctx.strokeStyle = rgb(mix('wall', 'trim', 0.6));
        ctx.lineWidth = 1.1;
        bars(ctx, window);
        const [x, y, w, h, kind] = window;
        if (kind !== 2) trim([[x - w / 2 - 3.5, y + 3], [x + w / 2 + 3.5, y + 3]], 2);
        if (kind === 1) { // Shutters, one of them hanging loose.
          for (const side of [-1, 1]) {
            const loose = i === 4 && side > 0 ? 3 : 0;
            const l = x + side * (w / 2 + 3);
            const r = l + side * 6.5;
            const slat = v => [[lerp(l, l + loose, v), y + 1 - v * (h + 2)], [lerp(r, r + loose, v), y + 1 + loose - v * (h + 2)]];
            ctx.fillStyle = rgb(mix('roof', 'roof-lit', 0.12));
            ctx.fill(bend([...slat(0), ...slat(1).reverse()]));
            ctx.strokeStyle = rgb('roof-lit', 0.7);
            ctx.lineWidth = 0.6;
            for (let v = 0.12; v < 0.95; v += 0.11) ctx.stroke(bend(slat(v), false));
          }
        }
      });
      // Porch: steps, door, posts, rail and a sagging roof.
      ctx.fillStyle = rgb('pane');
      ctx.fill(bend([[-17, 0], [-17, -30], [-17, -39, -8, -39], [1, -39, 1, -30], [1, 0]]));
      ctx.strokeStyle = rgb('trim', 0.8);
      ctx.lineWidth = 1.6;
      ctx.stroke(bend([[-17, 0], [-17, -30], [-17, -39, -8, -39], [1, -39, 1, -30], [1, 0]], false));
      fillRoof([[-66, -46], [-50, -58], [38, -59], [56, -46], [-5, -42]], -66, 56, -59, -42);
      trim([[-66, -46], [-5, -42, 56, -46]], 2.4);
      for (const x of [-60, -28, 12, 50]) {
        trim([[x, 0], [x, -45]], 2.6);
        trim([[x - 5, -44], [x, -41, x, -36]], 1.1);
        trim([[x + 5, -44], [x, -41, x, -36]], 1.1);
      }
      for (const [l, r] of [[-60, -28], [12, 50]]) {
        trim([[l, -13], [r, -13]], 1.6);
        for (let x = l + 4; x < r; x += 4) trim([[x, -12], [x, -1]], 0.8);
      }
      for (let i = 0; i < 3; i++) trim([[-22 - i * 3, 1.5 + i * 2.6], [6 + i * 3, 1.5 + i * 2.6]], 2.8);
    }
    // Fine ironwork stands dark against the moon, so it is added after the rim light.
    function paintIronwork(ctx) {
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.strokeStyle = ctx.fillStyle = rgb('roof');
      ctx.lineWidth = 1;
      for (let x = -54; x <= 28; x += 6.6) ctx.stroke(bend([[x - 3.3, -177], [x - 3, -183, x, -186], [x + 3, -183, x + 3.3, -177]], false));
      for (const [x, y, h] of [[48, -260, 12], [92, -145, 10], [-8, -194, 12]]) {
        const [bx, by] = bent(x, y);
        ctx.fillRect(bx - 0.7, by - h, 1.4, h + 3);
        ctx.beginPath();
        ctx.arc(bx, by - h * 0.45, 2, 0, TAU);
        ctx.fill();
      }
      // Weather vane: a crow on an arrow.
      const [vx, vy] = bent(-84, -316);
      ctx.save();
      ctx.translate(vx, vy);
      ctx.lineWidth = 1.1;
      ctx.stroke(new Path2D('M0 4 V-16 M-11 -11 H11 M7 -14 L11 -11 L7 -8'));
      ctx.fill(new Path2D('M-9 -18 Q-4 -19 -1 -22 Q1 -26 4 -25 L8 -23 L4.6 -22 Q4 -17 -1 -16 Z'));
      ctx.restore();
    }
    // The lit rooms, on their own sheet so they can come on with the opening and flicker.
    function paintLights(ctx) {
      const lit = WINDOWS.filter((_, i) => !DARK.has(i));
      for (const [x, y, w, h] of lit) halo(ctx, ...bent(x, y - h / 2), Math.max(w, h) * 1.7, 'window', night ? 0.5 : 0.28);
      halo(ctx, ...bent(-8, -16), 46, 'window', night ? 0.5 : 0.3);
      halo(ctx, ...bent(-10, 10), 80, 'window', night ? 0.42 : 0.2, 0.22);
      ctx.fillStyle = fade(ctx, 0, -39, 0, 0, [[0, 'hot'], [0.35, 'window'], [1, 'window', 0.35]]);
      ctx.fill(bend([[-14, -30], [-14, -36, -8, -36], [-2, -36, -2, -30]])); // Fanlight over the door.
      ctx.fillRect(...bent(-13, -25), 3.6, 10);
      ctx.fillRect(...bent(-6.6, -25), 3.6, 10);
      for (const window of lit) {
        const [x, y, w, h] = window;
        const [cx, cy] = bent(x, y - h * 0.36);
        const fill = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.8);
        fill.addColorStop(0, rgb('hot'));
        fill.addColorStop(0.45, rgb('window'));
        fill.addColorStop(1, rgb(mix('window', 'pumpkin', 0.65)));
        const shape = pane(window);
        ctx.fillStyle = fill;
        ctx.fill(shape);
        ctx.save();
        ctx.clip(shape);
        ctx.fillStyle = rgb('pumpkin-deep', 0.42); // Curtains drawn to the sides.
        for (const side of [-1, 1]) {
          const at = x + (side * w) / 2;
          ctx.fill(bend([[at, y - h - 2], [x + side * w * 0.12, y - h], [x + side * w * 0.2, y - h * 0.55, at - side * w * 0.12, y - h * 0.34], [at - side * w * 0.2, y], [at, y]]));
        }
        ctx.restore();
        ctx.strokeStyle = rgb(mix('wall', 'pumpkin-deep', 0.4));
        ctx.lineWidth = 1.1;
        bars(ctx, window);
      }
    }
    function paintBack(ctx) {
      const { house, moon } = place;
      paintSky(ctx);
      paintRidge(ctx, 'ridge-far', H * 0.755, H * 0.1, 3, 9);
      paintVillage(ctx, Math.max(W * 0.225, 60), H * 0.738);
      paintRidge(ctx, 'ridge', H * 0.79, H * 0.07, 8, 17);
      if (house) {
        const { x, y, k } = house;
        // Smoke leans with the wind, past the moon.
        const random = seeded(5);
        for (let i = 0; i < 26; i++) {
          const t = i / 26;
          halo(ctx, x + (112 + t * t * 105 + (random() - 0.5) * 16 * t) * k, y - (172 + t * 120) * k, (6 + t * 26) * k, night ? 'cloud-lit' : 'cloud', 0.2 * (1 - t) * smooth(0, 0.12, t));
        }
        const wood = sheet(x - 220 * k, y - 170 * k, 460 * k, 190 * k, trees => {
          const grow = seeded(21);
          trees.lineCap = 'round';
          trees.strokeStyle = rgb(mix('hill', 'roof', 0.6));
          for (const [dx, size, lean] of [[-150, 84, -0.1], [-182, 52, -0.14], [154, 62, -0.06], [174, 84, 0.1]]) {
            if (x + dx * k < W) sprout(trees, x + dx * k, hillAt(x + dx * k) + 3, -Math.PI / 2 + lean, size * k, 5.5 * k, grow, 3);
          }
        });
        put(ctx, wood);
        paintHill(ctx);
        const building = sheet(-150 * k, -350 * k, 300 * k, 362 * k, part => {
          part.scale(k, k);
          paintHouse(part);
        });
        rimLight(building, -1.1 * k, -0.8 * k, 'rim', night ? 0.6 : 0.7);
        rimLight(building, 0.7 * k, -0.6 * k, 'rim', night ? 0.2 : 0.25);
        paintIronwork(building.image.getContext('2d'));
        // The moon is behind the house, so its shadow runs down the slope toward us.
        const cast = sheet(-150 * k, -350 * k, 300 * k, 350 * k, shade => {
          put(shade, building);
          shade.globalCompositeOperation = 'source-in';
          shade.fillStyle = fade(shade, 0, 0, 0, -330 * k, [[0, 'shadow', 0.6], [0.45, 'shadow', 0.34], [1, 'shadow', 0]]);
          shade.fillRect(-150 * k, -350 * k, 300 * k, 350 * k);
        });
        ctx.save();
        ctx.filter = blur(3.2 * k);
        ctx.transform(1, 0, -0.42, -0.36, x, y);
        put(ctx, cast);
        ctx.restore();
        const shrubs = sheet(x - 190 * k, y - 60 * k, 380 * k, 90 * k, part => {
          const leafy = seeded(33);
          for (const [dx, wide, tall] of [[-140, 26, 19], [-116, 17, 12], [128, 22, 20], [146, 15, 11], [-40, 14, 9], [32, 15, 8]]) {
            part.fillStyle = rgb('roof');
            part.beginPath();
            part.ellipse(x + dx * k, y + 3 * k, wide * 0.92 * k, tall * 0.9 * k, 0, Math.PI, TAU);
            part.fill();
            for (let i = 0; i < wide * 13; i++) {
              const a = leafy() * Math.PI;
              const d = Math.sqrt(leafy());
              const px = Math.cos(a) * d;
              const py = Math.sin(a) * d;
              part.fillStyle = rgb(mix('roof', 'hill-lit', clamp(py * 0.55 - px * 0.18 + leafy() * 0.25 - 0.1)));
              part.beginPath();
              part.ellipse(x + (dx + px * wide) * k, y + (3 - py * tall) * k, (0.7 + leafy() * 1.1) * k, (0.4 + leafy() * 0.5) * k, leafy() * 3, 0, TAU);
              part.fill();
            }
          }
        });
        ctx.save();
        ctx.translate(x, y);
        // Contact shadow, then the house itself.
        halo(ctx, -4 * k, 5 * k, 160 * k, 'shadow', 0.7, 0.09);
        put(ctx, building);
        ctx.restore();
        put(ctx, shrubs);
        const blades = new Path2D();
        for (let i = -128; i < 134; i += 4) if (Math.abs(i + 8) > 24) tuft(blades, x + i * k, y + 4 * k, (6 + noise(i * 0.37, 9) * 7) * k, 4, random);
        ctx.fillStyle = rgb(mix('hill', 'roof', 0.35));
        ctx.fill(blades);
      } else {
        paintHill(ctx);
      }
      halo(ctx, moon.x, H * 0.72, W * 0.3, 'haze', night ? 0.16 : 0.3, 0.25);
      paintGrain(ctx);
    }

    // ---- Foreground -------------------------------------------------------------------

    function paintFence(ctx, from, to, seed) {
      const { s, moon } = place;
      const random = seeded(seed);
      const height = 56 * s;
      const gap = 11.5 * s;
      const cast = night ? 0.6 : 0.95;
      const base = x => groundAt(x) + 7 * s;
      const iron = new Path2D();
      ctx.lineCap = 'round';
      for (let x = from, i = 0; x < to; x += gap, i++) {
        const y = base(x);
        const lean = (noise(x / (150 * s), seed) - 0.5) * 11 * s + (random() - 0.5) * 1.4 * s;
        const post = i % 9 === 0;
        const h = height * (post ? 1.16 : 0.98 + random() * 0.05);
        if (!post && random() < 0.07) continue; // A bar has gone missing here and there.
        const w = (post ? 2.1 : 0.85) * s;
        const tx = x + lean;
        const ty = y - h;
        iron.moveTo(x - w, y);
        iron.lineTo(tx - w, ty + 9 * s);
        // Spear point with small shoulders.
        iron.lineTo(tx - w - 1.7 * s, ty + 7 * s);
        iron.quadraticCurveTo(tx - 0.6 * s, ty + 4 * s, tx, ty);
        iron.quadraticCurveTo(tx + 0.6 * s, ty + 4 * s, tx + w + 1.7 * s, ty + 7 * s);
        iron.lineTo(tx + w, ty + 9 * s);
        iron.lineTo(x + w, y);
        const shadow = -clamp((moon.x - x) / (W * 0.5), -1.1, 1.1) * cast * h;
        ctx.strokeStyle = fade(ctx, x, y, x + shadow, y + h * cast, [[0, 'shadow', 0.4], [1, 'shadow', 0]]);
        ctx.lineWidth = w * 1.8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + shadow, y + h * cast);
        ctx.stroke();
      }
      const top = Math.floor(H * 0.6);
      const bars = sheet(from - 10, top, to - from + 20, H - top, part => {
        part.fillStyle = part.strokeStyle = rgb('iron');
        part.fill(iron);
        part.lineWidth = 2 * s;
        for (const at of [0.2, 0.76]) {
          part.beginPath();
          for (let x = from; x <= to; x += 6) part.lineTo(x + (noise(x / (150 * s), seed) - 0.5) * 11 * s * at, base(x) - height * at);
          part.stroke();
        }
      });
      rimLight(bars, 0.7 * s, -0.6 * s, 'rim', night ? 0.4 : 0.7);
      put(ctx, bars);
    }
    function paintPillar(ctx, h, s) {
      const w = 25 * s;
      const top = -h + 20 * s;
      ctx.fillStyle = fade(ctx, -w / 2, 0, w / 2, 0, [[0, 'stone-deep'], [0.55, 'stone'], [1, 'stone-lit']]);
      ctx.fillRect(-w / 2, top, w, -top + 6 * s);
      const random = seeded(4);
      const rows = Math.round(-top / (10.5 * s));
      for (let r = 0; r < rows; r++) { // Coursed blocks, each a slightly different tone.
        const y = top + (r * -top) / rows;
        const tall = -top / rows;
        const cut = (r % 2 ? 0.36 : 0.62) * w;
        for (const [l, wide] of [[0, cut], [cut, w - cut]]) {
          ctx.fillStyle = rgb(random() < 0.5 ? 'stone-lit' : 'stone-deep', random() * 0.26);
          ctx.fillRect(-w / 2 + l, y, wide, tall);
          ctx.fillStyle = rgb('stone-deep', 0.75);
          ctx.fillRect(-w / 2 + l, y, 1 * s, tall);
          ctx.fillRect(-w / 2 + l, y, wide, 1 * s);
          ctx.fillStyle = rgb('stone-lit', 0.3);
          ctx.fillRect(-w / 2 + l + s, y + s, wide - s, 0.8 * s);
        }
      }
      for (const [grow, y, tall] of [[3, top - 5 * s, 6], [6, top - 9 * s, 4.5], [3, -7 * s, 12]]) {
        ctx.fillStyle = fade(ctx, -w / 2, 0, w / 2, 0, [[0, 'stone-deep'], [0.5, 'stone'], [1, 'stone-lit']]);
        ctx.fillRect(-w / 2 - grow * s, y, w + grow * 2 * s, tall * s);
        ctx.fillStyle = rgb('stone-deep', 0.6);
        ctx.fillRect(-w / 2 - grow * s, y + tall * s - s, w + grow * 2 * s, s);
      }
      const ball = ctx.createRadialGradient(2.5 * s, top - 20 * s, 0, 0, top - 17 * s, 9.5 * s);
      ball.addColorStop(0, rgb('stone-lit'));
      ball.addColorStop(0.55, rgb('stone'));
      ball.addColorStop(1, rgb('stone-deep'));
      ctx.fillStyle = ball;
      ctx.beginPath();
      ctx.arc(0, top - 16 * s, 8 * s, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgb('moss', 0.5);
      for (let i = 0; i < 16; i++) {
        ctx.beginPath();
        ctx.ellipse((random() - 0.5) * w, -(random() ** 2) * h * 0.4 + 4 * s, (1.5 + random() * 3) * s, (1 + random() * 1.6) * s, 0, 0, TAU);
        ctx.fill();
      }
    }
    // One wing of the gate, width w after foreshortening; it hangs from x = 0 on the pillar.
    function paintWing(ctx, w, h, drop, s) {
      ctx.strokeStyle = ctx.fillStyle = rgb('iron');
      ctx.lineCap = 'round';
      const at = (u, v) => [u * w, v * -h * (1 + 0.16 * u) * (1 - 0.2 * Math.sin(u * Math.PI / 2) * v) + drop * u];
      const line = (points, width) => {
        ctx.lineWidth = width * s;
        ctx.beginPath();
        points.forEach(([u, v]) => ctx.lineTo(...at(u, v)));
        ctx.stroke();
      };
      const row = v => Array.from({ length: 13 }, (_, i) => [i / 12, v]);
      line([[0, 0.02], [0, 1]], 2.4);
      line([[1, 0.02], [1, 1]], 2.4);
      line(row(0.08), 2);
      line(row(0.5), 1.6);
      line(row(0.86), 2);
      for (let i = 1; i < 6; i++) {
        line([[i / 6, 0.08], [i / 6, 1.02]], 1.2);
        const [x, y] = at(i / 6, 1.02);
        ctx.beginPath();
        ctx.moveTo(x - 2 * s, y + 1 * s);
        ctx.lineTo(x, y - 7 * s);
        ctx.lineTo(x + 2 * s, y + 1 * s);
        ctx.fill();
      }
      const curl = (u, v, turn) => { // A scroll unwinding from its centre.
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        for (let a = 0; a < 9; a += 0.35) ctx.lineTo(...at(u + (Math.cos(a * turn) * a * 0.021), v + Math.sin(a * turn) * a * 0.014));
        ctx.stroke();
      };
      for (const [u, v, turn] of [[0.25, 0.66, 1], [0.75, 0.66, -1], [0.25, 0.28, -1], [0.75, 0.28, 1]]) curl(u, v, turn);
    }
    const STONES = {
      round: 'M-21 4 V-44 Q-21 -66 0 -66 Q21 -66 21 -44 V4 Z',
      gothic: 'M-19 4 V-46 L-23 -48 V-53 Q-8 -56 0 -76 Q8 -56 23 -53 V-48 L19 -46 V4 Z',
      cross: 'M-6 4 V-38 H-21 V-51 H-6 V-70 Q0 -74 6 -70 V-51 H21 V-38 H6 V4 Z M-15 4 V-7 H15 V4 Z',
      broken: 'M-22 4 V-36 L-13 -41 L-8 -36 L1 -47 L8 -43 L22 -50 V4 Z',
      slab: 'M-25 4 V-31 Q-25 -39 -16 -39 Q-12 -46 0 -46 Q12 -46 16 -39 Q25 -39 25 -31 V4 Z',
    };
    function paintStone(ctx, kind, k, lean, seed) {
      const random = seeded(seed);
      const shape = new Path2D(STONES[kind]);
      ctx.rotate(lean);
      ctx.scale(k, k);
      // Thickness, seen from a little to the left.
      ctx.fillStyle = rgb('stone-deep');
      for (let i = 6; i > 0; i--) {
        ctx.save();
        ctx.translate(-i, -i * 0.25);
        ctx.fill(shape);
        ctx.restore();
      }
      ctx.fillStyle = fade(ctx, -22, 0, 22, -60, [[0, mix('stone', 'stone-deep', 0.55)], [0.6, 'stone'], [1, 'stone-lit']]);
      ctx.fill(shape);
      ctx.save();
      ctx.clip(shape);
      for (let i = 0; i < 90; i++) { // Weathering.
        ctx.fillStyle = rgb(random() < 0.5 ? 'stone-deep' : 'stone-lit', 0.05 + random() * 0.13);
        ctx.beginPath();
        ctx.ellipse((random() - 0.5) * 50, -random() * 74, 0.6 + random() ** 3 * 8, 0.5 + random() ** 3 * 5, random() * 3, 0, TAU);
        ctx.fill();
      }
      const carve = path => { // Cut lines: dark, with a lit lower lip.
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = rgb('stone-lit', 0.6);
        ctx.translate(0.7, 0.9);
        ctx.stroke(path);
        ctx.translate(-0.7, -0.9);
        ctx.strokeStyle = rgb('stone-deep', 0.9);
        ctx.stroke(path);
      };
      ctx.lineCap = 'round';
      if (kind === 'round') carve(new Path2D('M-15 -8 V-44 Q-15 -60 0 -60 Q15 -60 15 -44 V-8 M0 -52 V-38 M-5 -47 H5 M-9 -30 H9 M-9 -24.5 H7 M-9 -19 H4'));
      if (kind === 'gothic') carve(new Path2D('M0 -64 Q-2 -57 -9 -52 M0 -64 Q2 -57 9 -52 M4 -45 A6 6 0 1 0 4 -35 A7.5 7.5 0 0 1 4 -45 M-11 -26 H11 M-11 -20 H8 M-11 -14 H10'));
      if (kind === 'slab') carve(new Path2D('M-16 -28 H16 M-16 -22 H12 M-16 -16 H14 M-5 -36 Q0 -41 5 -36'));
      if (kind === 'broken') carve(new Path2D('M-14 -26 H12 M-14 -20 H15 M-14 -14 H6 M22 -34 L13 -30 L10 -35 L2 -31'));
      if (kind !== 'cross') carve(new Path2D('M21 -20 L15 -17 L16 -11 L9 -7'));
      ctx.fillStyle = fade(ctx, 0, 4, 0, -30, [[0, 'moss', 0.75], [1, 'moss', 0]]);
      ctx.fillRect(-40, -30, 80, 40);
      ctx.fillStyle = rgb('moss', 0.5);
      for (let i = 0; i < 22; i++) {
        ctx.beginPath();
        ctx.ellipse(-23 + random() ** 2 * 26, -random() * 50, 1 + random() * 3.5, 0.7 + random() * 2, random() * 3, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // Carved faces, in units of the pumpkin's radius around its middle.
    const EYES = 'M-.56 -.1 Q-.46 -.38 -.3 -.5 Q-.2 -.28 -.13 -.12 Q-.34 -.04 -.56 -.1 Z M.56 -.1 Q.46 -.38 .3 -.5 Q.2 -.28 .13 -.12 Q.34 -.04 .56 -.1 Z';
    const FACES = [
      `${EYES} M0 -.05 L.09 .1 Q0 .14 -.09 .1 Z M-.68 .05 Q-.5 .2 -.37 .23 L-.34 .37 L-.17 .4 L-.16 .27 Q0 .3 .15 .27 L.17 .4 L.33 .37 L.37 .23 Q.5 .2 .68 .05 Q.6 .42 .33 .57 L.3 .45 L.12 .49 L.11 .63 Q-.34 .68 -.55 .36 Q-.66 .22 -.68 .05 Z`,
      'M-.5 -.18 A.15 .2 0 1 1 -.2 -.18 A.15 .2 0 1 1 -.5 -.18 Z M.2 -.2 A.16 .22 0 1 1 .52 -.2 A.16 .22 0 1 1 .2 -.2 Z M-.06 .02 L.06 .02 L0 .13 Z M-.28 .38 Q-.24 .2 -.1 .19 L-.09 .3 L.07 .3 L.08 .19 Q.26 .22 .28 .4 Q.24 .62 0 .62 Q-.25 .6 -.28 .38 Z',
      'M-.58 -.36 Q-.32 -.3 -.12 -.1 Q-.38 -.02 -.54 -.14 Q-.6 -.24 -.58 -.36 Z M.6 -.42 Q.34 -.32 .14 -.12 Q.4 -.02 .56 -.16 Q.62 -.28 .6 -.42 Z M-.5 .3 Q-.24 .34 -.12 .28 L-.06 .4 L.02 .27 Q.36 .2 .62 -.02 Q.6 .3 .34 .46 L.28 .36 L.18 .52 Q-.2 .6 -.5 .3 Z',
    ].map(data => new Path2D(data));
    // Carving, seen from the front: the inner opening is smaller and shifted up toward the
    // middle, which leaves the cut wall of the rind visible below and outside each hole.
    function paintFace(ctx, r, face, lit) {
      const hole = FACES[face];
      ctx.save();
      ctx.scale(r, r);
      ctx.strokeStyle = rgb('pumpkin-deep', 0.6);
      ctx.lineWidth = 0.045;
      ctx.stroke(hole);
      ctx.clip(hole);
      ctx.fillStyle = lit ? fade(ctx, 0, -0.5, 0, 0.65, [[0, mix('candle', 'pumpkin', 0.75)], [0.6, mix('candle', 'pumpkin', 0.5)], [1, 'candle']]) : rgb(mix('pumpkin', 'pumpkin-deep', 0.35));
      ctx.fillRect(-1, -1, 2, 2);
      ctx.translate(0, -0.06);
      ctx.scale(0.9, 0.98);
      const glow = ctx.createRadialGradient(0, 0.36, 0, 0, 0.2, 0.95);
      if (lit) {
        glow.addColorStop(0, rgb('hot'));
        glow.addColorStop(0.4, rgb(mix('hot', 'candle', 0.35)));
        glow.addColorStop(1, rgb(mix('hot', 'candle', 0.85)));
      } else {
        glow.addColorStop(0, rgb('pumpkin-deep'));
        glow.addColorStop(1, rgb('bark-deep'));
      }
      ctx.fillStyle = glow;
      ctx.fill(hole);
      ctx.restore();
    }
    function paintPumpkin(ctx, { r, face, turn, seed }) {
      const random = seeded(seed);
      const tall = 0.8 * r;
      ctx.translate(0, -tall * 0.94);
      ctx.save();
      ctx.rotate(turn);
      // Ribs from the outside in, so nearer ones overlap; each is its own rounded volume.
      for (const a of [-1.38, 1.38, -1, 1, -0.62, 0.62, -0.28, 0.28, 0]) {
        const x = Math.sin(a) * r * 0.74;
        const w = r * (0.13 + 0.17 * Math.cos(a));
        const h = tall * (0.44 + 0.56 * Math.cos(a) ** 0.7 + (random() - 0.5) * 0.03);
        const fill = ctx.createRadialGradient(x + w * 0.22, -h * 0.42, w * 0.08, x, 0, h * 1.06);
        fill.addColorStop(0, rgb('pumpkin-lit'));
        fill.addColorStop(0.4, rgb(mix('pumpkin-lit', 'pumpkin', 0.75)));
        fill.addColorStop(0.75, rgb(mix('pumpkin', 'pumpkin-deep', 0.35)));
        fill.addColorStop(1, rgb('pumpkin-deep'));
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.ellipse(x, 0, w, h, 0, 0, TAU);
        ctx.fill();
        // The groove between ribs.
        const groove = ctx.createLinearGradient(x - w, 0, x + w, 0);
        for (const [at, alpha] of [[0, 0.75], [0.2, 0.16], [0.42, 0], [0.7, 0], [0.86, 0.14], [1, 0.6]]) groove.addColorStop(at, rgb('pumpkin-deep', alpha));
        ctx.fillStyle = groove;
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < 26; i++) { // Faint growth marks along the ribs.
        const x = (random() - 0.5) * 1.7 * r;
        ctx.strokeStyle = rgb(random() < 0.5 ? 'pumpkin-deep' : 'pumpkin-lit', 0.14);
        ctx.lineWidth = r * 0.012;
        ctx.beginPath();
        ctx.moveTo(x * 0.7, -tall * (0.3 + random() * 0.5));
        ctx.quadraticCurveTo(x * 1.1, 0, x * 0.82, tall * (0.2 + random() * 0.5));
        ctx.stroke();
      }
      // One form shadow over all ribs, on the side away from the moon.
      ctx.fillStyle = fade(ctx, r * 0.35, 0, -r * 1.05, tall * 0.25, [[0, 'shadow', 0], [0.55, 'shadow', 0.12], [1, 'shadow', 0.55]]);
      ctx.fillRect(-r * 1.2, -tall * 1.2, r * 2.4, tall * 2.4);
      ctx.fillStyle = fade(ctx, 0, -tall, 0, tall, [[0, 'pumpkin-lit', night ? 0.05 : 0.18], [0.45, 'pumpkin-deep', 0], [1, 'shadow', 0.6]]);
      ctx.fillRect(-r * 1.2, -tall * 1.2, r * 2.4, tall * 2.4);
      halo(ctx, 0, -tall * 0.94, r * 0.42, 'pumpkin-deep', 0.85, 0.4); // The dimple.
      ctx.globalCompositeOperation = 'source-over';
      if (face !== null) paintFace(ctx, r, face, false);
      ctx.restore();
      // A stem that curls over, with ridges.
      const reach = turn < 0 ? -1 : 1;
      const { path, rows } = ribbon([[0, -tall * 0.86, r * 0.27], [reach * r * 0.02, -tall * 1.02, r * 0.15], [reach * r * 0.09, -tall * 1.2, r * 0.13], [reach * r * 0.24, -tall * 1.32, r * 0.16]]);
      ctx.fillStyle = fade(ctx, -r * 0.1, 0, r * 0.24, 0, [[0, mix('stem', 'bark-deep', 0.7)], [0.6, 'stem'], [1, mix('stem', 'rim', 0.3)]]);
      ctx.fill(path);
      ctx.strokeStyle = rgb('bark-deep', 0.4);
      ctx.lineWidth = r * 0.016;
      for (const at of [-0.24, 0.04, 0.28]) {
        ctx.beginPath();
        rows.forEach(({ x, y, w, nx, ny }) => ctx.lineTo(x + nx * w * at, y + ny * w * at));
        ctx.stroke();
      }
    }
    // Candlelight of one lantern: the lit face, its bloom, and its pattern thrown on the grass.
    function pumpkinGlow({ x, y, r, face, turn }) {
      return sheet(x - r * 3.4, y - r * 3, r * 6.8, r * 5, ctx => {
        ctx.translate(x, y);
        halo(ctx, 0, r * 0.25, r * 3.2, 'candle', night ? 0.42 : 0.26, 0.3);
        ctx.save();
        ctx.filter = blur(r * 0.17);
        ctx.transform(1.35, 0, 0, 0.85, 0, r * 0.42);
        ctx.scale(r, r);
        const thrown = ctx.createLinearGradient(0, -0.5, 0, 0.7);
        thrown.addColorStop(0, rgb('candle', 0));
        thrown.addColorStop(1, rgb('candle', night ? 0.46 : 0.34));
        ctx.fillStyle = thrown;
        ctx.fill(FACES[face]);
        ctx.restore();
        ctx.globalCompositeOperation = 'destination-out'; // The ground right under it stays dark.
        halo(ctx, 0, r * 0.03, r * 1.15, 'shadow', 1, 0.2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.translate(0, -0.752 * r);
        halo(ctx, 0, r * 0.1, r * 2, 'candle', night ? 0.3 : 0.14);
        ctx.rotate(turn);
        paintFace(ctx, r, face, true);
      });
    }

    function pumpkins() {
      const { s, box } = place;
      const wide = W > 900;
      const at = (u, v, r, face, turn, seed) => ({ x: W * u, y: H * v, r: r * s, face, turn, seed });
      const left = Math.max(W * 0.335, 260 * s);
      const all = [
        { x: left - 74 * s, y: H * 0.925, r: 31 * s, face: 2, turn: -0.09, seed: 2 },
        { x: left + 66 * s, y: H * 0.932, r: 25 * s, face: null, turn: 0.12, seed: 3 },
        { x: left, y: H * 0.958, r: 52 * s, face: 0, turn: 0.03, seed: 1 },
        at(0.79, 0.915, 24, null, -0.1, 5),
        at(0.752, 0.945, 40, 1, -0.05, 4),
      ];
      return wide ? all : all.filter((_, i) => i !== 3 && box.bottom < H * 0.9);
    }
    function paintGround(ctx, group) {
      const { s, gate, tree, moon } = place;
      const random = seeded(77);
      const edge = new Path2D();
      edge.moveTo(-5, H + 5);
      for (let x = -5; x <= W + 5; x += 4) edge.lineTo(x, groundAt(x));
      edge.lineTo(W + 5, H + 5);
      const blades = new Path2D();
      for (let x = 0; x < W; x += 4.5 * s) tuft(blades, x, groundAt(x) + 2 * s, (6 + 9 * noise(x / (40 * s), 5)) * s, 4, random);
      ctx.fillStyle = rgb(mix('ground', 'ground-lit', 0.5));
      ctx.fill(blades);
      ctx.fillStyle = fade(ctx, 0, H * 0.815, 0, H, [[0, mix('ground', 'ground-lit', 0.75)], [0.3, 'ground'], [1, 'ground-deep']]);
      ctx.fill(edge);
      ctx.save();
      ctx.clip(edge);
      ctx.drawImage(texture(420, 60, (u, v) => {
        const d = fbm(u * 26, v * 5, 4);
        return d > 0.5 ? [c['ground-lit'], (d - 0.5) * (night ? 0.9 : 1.6) * (1 - v * 0.6)] : [c['ground-deep'], (0.5 - d) * (night ? 1.5 : 0.8)];
      }), 0, H * 0.8, W, H * 0.2);
      halo(ctx, moon.x, H * 0.85, W * 0.42, 'ground-lit', night ? 0.4 : 0.6, 0.18);
      // The path widens toward the viewer.
      // (u, v) runs across the path and down its courses of flagstones.
      const courses = 8;
      const flag = (u, v) => {
        const t = v / courses;
        return [gate.x - 108 * s * t ** 1.5 + u * lerp(27, 106, t) * s, lerp(gate.y, H * 1.02, t ** 1.4)];
      };
      const verge = [-1, 1].flatMap(side => Array.from({ length: 33 }, (_, i) => flag(side * (1.1 + 0.12 * noise(i * 0.6, side + 5)), i / 4)));
      const way = new Path2D();
      way.moveTo(...flag(-0.8, 0));
      [...verge.slice(0, 33), ...verge.slice(33).reverse()].forEach(point => way.lineTo(...point));
      way.lineTo(...flag(0.8, 0));
      ctx.fillStyle = fade(ctx, 0, gate.y, 0, H, [[0, mix('ground', 'path', 0.5)], [1, mix('ground', 'ground-deep', 0.45)]]);
      ctx.fill(way);
      ctx.clip(way);
      for (let row = 0; row < courses; row++) { // Worn slabs, deeper toward the viewer.
        const cuts = [-1.02, ...(row % 2 ? [-0.52, 0.02, 0.5] : [-0.3, 0.34]).map(u => u + (random() - 0.5) * 0.16), 1.02];
        const deep = lerp(0.8, 3.6, row / courses) * s; // Visible front edge of the slab.
        for (let i = 1; i < cuts.length; i++) {
          const [l, r] = [cuts[i - 1] + 0.035, cuts[i] - 0.035];
          const jog = () => (random() - 0.5) * 0.15;
          const corners = [flag(l, row + 0.08 + jog()), flag((l + r) / 2, row + 0.04 + jog() / 2), flag(r, row + 0.08 + jog()), flag(r - 0.02, row + 0.86 + jog()), flag((l + r) / 2, row + 0.93 + jog() / 2), flag(l + 0.02, row + 0.86 + jog())];
          const slab = new Path2D();
          const [first, last] = [corners[0], corners.at(-1)];
          slab.moveTo((first[0] + last[0]) / 2, (first[1] + last[1]) / 2);
          corners.forEach((corner, n) => slab.arcTo(...corner, ...corners[(n + 1) % corners.length], lerp(2, 8, row / courses) * s));
          slab.closePath();
          const tone = mix('path', 'ground', 0.12 + random() * 0.42);
          ctx.save();
          ctx.translate(0, deep);
          ctx.fillStyle = rgb('ground-deep', 0.85);
          ctx.fill(slab);
          ctx.restore();
          // Light skims in from the far side, so the back of each slab is brightest.
          ctx.fillStyle = rgb(tone);
          ctx.fill(slab);
          ctx.fillStyle = fade(ctx, 0, corners[1][1], 0, corners[4][1], [[0, 'path', 0.8], [0.35, 'path', 0.15], [1, 'ground-deep', 0.28]]);
          ctx.fill(slab);
          ctx.save();
          ctx.clip(slab);
          for (let n = 0; n < 9; n++) { // Pits and stains.
            const [px, py] = flag(lerp(l, r, random()), row + random());
            ctx.fillStyle = rgb(random() < 0.6 ? 'ground-deep' : 'path', 0.1 + random() * 0.14);
            ctx.beginPath();
            ctx.ellipse(px, py, deep * (0.6 + random() * 2.6), deep * (0.25 + random() * 0.8), 0, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.restore();
      const fringe = new Path2D(); // Grass creeping over both edges of the path.
      for (const [x, y] of verge) for (let i = 0; i < 2; i++) {
        if (y > gate.y + 6 * s) tuft(fringe, x + (random() - 0.5) * 16 * s, y + (random() - 0.3) * 10 * s, lerp(6, 15, smooth(gate.y, H, y)) * s, 5, random);
      }
      ctx.fillStyle = rgb(mix('ground', 'grass', 0.35));
      ctx.fill(fringe);
      // Tufts, sparser and larger toward the viewer, kept off the path.
      for (const [color, share] of [[mix('ground', 'ground-deep', 0.5), 0], [mix('ground', 'grass', 0.6), 1], ['grass', 2]]) {
        const patch = new Path2D();
        const spot = seeded(100 + share);
        for (let i = 0; i < W / (9 * s); i++) {
          const t = spot();
          const x = spot() * W;
          const y = lerp(groundAt(x) + 5 * s, H + 6 * s, t);
          const middle = gate.x - 108 * s * t ** 1.5;
          if (Math.abs(x - middle) > lerp(32, 100, t) * s && noise(x / (60 * s), y / (24 * s)) > 0.42) tuft(patch, x, y, lerp(8, 20, t) * s, 6, spot);
        }
        ctx.fillStyle = rgb(color, 0.8);
        ctx.fill(patch);
      }

      paintFence(ctx, Math.max(tree.x + 34 * s, 0), gate.h ? gate.x - 62 * s : W, 14);
      if (gate.h) {
        paintFence(ctx, gate.x + 64 * s, W + 12, 19);
        const { x, y, h } = gate;
        stand(ctx, x - 34 * s, y, 60 * s, h + 10 * s, part => { part.translate(-10 * s, 0); paintWing(part, 30 * s, h * 0.78, -9 * s, s); }, { shadow: 0.7, rim: 0.4 });
        stand(ctx, x + 36 * s, y, 84 * s, h + 10 * s, part => paintWing(part, -36 * s, h * 0.78, 7 * s, s), { shadow: 0.7, rim: 0.4 });
        stand(ctx, x - 50 * s, y + 3 * s, 48 * s, h + 4 * s, part => paintPillar(part, h, s));
        stand(ctx, x + 50 * s, y + 3 * s, 48 * s, h + 4 * s, part => paintPillar(part, h, s));
      }
      halo(ctx, tree.x, tree.y + 8 * s, 170 * s, 'shadow', 0.7, 0.2);
      ctx.fillStyle = fade(ctx, 0, tree.y, 0, tree.y + 90 * s, [[0, 'shadow', 0.5], [1, 'shadow', 0.12]]);
      ctx.fill(ribbon([[tree.x, tree.y, 74 * s], [tree.x - 80 * s, tree.y + 60 * s, 56 * s], [tree.x - 170 * s, tree.y + 130 * s, 60 * s]]).path);
      const start = tree.x + 78 * s;
      const stones = [
        ['cross', start + 8 * s, 0.875, 0.78, 0.07], ['round', start + 78 * s, 0.898, 1.02, -0.09], ['slab', W * 0.447, 0.884, 0.72, 0.06], ['broken', W * 0.7, 0.878, 0.66, -0.07],
        ['gothic', W * 0.872, 0.9, 1.02, 0.08], ['slab', W * 0.93, 0.872, 0.74, -0.1],
      ].filter(([, x], i) => (W > 900 || i === 1 || i === 4) && (i !== 2 || x > start + 250 * s));
      stones.forEach(([kind, x, v, k, lean], i) => {
        if (group.some(p => Math.abs(p.x - x) < p.r * 0.7)) return;
        const y = Math.max(H * v, groundAt(x) + 9 * s);
        halo(ctx, x - 3 * s, y + 2 * s, 44 * s * k, 'shadow', 0.6, 0.2);
        stand(ctx, x, y, 90 * s * k, 90 * s * k, part => paintStone(part, kind, k * s, lean, 40 + i), { tall: { round: 66, gothic: 76, cross: 72, broken: 50, slab: 46 }[kind] * k * s });
        const foot = new Path2D();
        for (let j = 0; j < 15; j++) tuft(foot, x + ((j + random()) / 15 - 0.5) * 60 * s * k, y + (3 + random() * 5) * s, (6 + random() ** 2 * 10) * s, 5, random);
        ctx.fillStyle = rgb(mix('ground', 'grass', 0.7));
        ctx.fill(foot);
      });
      for (const p of group) {
        halo(ctx, p.x, p.y, p.r * 1.35, 'shadow', 0.85, 0.2);
        halo(ctx, p.x, p.y + p.r * 0.02, p.r * 1.1, 'shadow', 0.9, 0.14);
        stand(ctx, p.x, p.y, p.r * 2.5, p.r * 2.3, part => paintPumpkin(part, p), { shadow: 0.8, rim: 0.8, tall: p.r * 1.75 });
      }
      // Leaf litter gathers around the props and under the tree.
      const heaps = [...group.map(p => [p.x, p.y, p.r * 1.7]), [tree.x + 40 * s, H * 0.95, 110 * s], [tree.x + 40 * s, H * 0.95, 200 * s], [W * 0.87, H * 0.92, 90 * s]];
      for (let i = 0; i < W / (7 * s); i++) {
        const heap = heaps[Math.floor(random() * heaps.length)];
        const loose = random() < 0.35;
        const x = loose ? random() * W : heap[0] + (random() + random() - 1) * heap[2];
        const y = loose ? lerp(H * 0.875, H, random()) : heap[1] + (random() * 0.36 - 0.06) * heap[2];
        if (y < groundAt(x) + 8 * s || group.some(p => Math.abs(x - p.x) < p.r * 0.95 && y < p.y + p.r * 0.06 && y > p.y - p.r * 1.7)) continue;
        paintLeaf(ctx, x, y, (3 + 4 * smooth(0.86, 1, y / H)) * s * (0.7 + random() * 0.5), random() * TAU, 1 + Math.floor(random() * 3), i % 2, 0.5, 0.35);
      }
      // A sunlit rise in the grass, wide enough to look natural, keeps the skin button legible.
      if (!night) for (const [wide, alpha] of [[330, 0.55], [170, 0.6]]) halo(ctx, W - 40, H - 26, wide * Math.max(s, 0.6), 'ground-lit', alpha, 0.42);
      const front = new Path2D(); // Blades over the feet of the pumpkins seat them in the grass.
      for (const p of group) for (let j = 0; j < 9; j++) tuft(front, p.x + (random() - 0.5) * p.r * 2.1, p.y + p.r * (0.04 + random() * 0.1), p.r * (0.2 + random() * 0.16), 5, random);
      ctx.fillStyle = rgb(mix('ground', 'grass', 0.55));
      ctx.fill(front);
    }
    function paintLeaf(ctx, x, y, size, angle, color, kind, flat = 1, dark = 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, flat);
      ctx.rotate(angle);
      ctx.scale(size, size);
      if (flat < 1) {
        ctx.save();
        ctx.translate(0.12, 0.28);
        ctx.fillStyle = rgb('shadow', 0.45);
        ctx.fill(LEAF[kind]);
        ctx.restore();
      }
      ctx.fillStyle = rgb(mix(`leaf-${color}`, 'shadow', night ? dark : dark * 0.3));
      ctx.fill(LEAF[kind]);
      ctx.strokeStyle = rgb('shadow', 0.3);
      ctx.lineWidth = 0.09;
      ctx.stroke(VEINS);
      ctx.restore();
    }

    // ---- The tree ---------------------------------------------------------------------

    // Limbs as [x, y, width] from the foot of the tree. The first is the trunk, painted over
    // the others so that they grow out from behind it.
    const LIMBS = [
      [[-4, 8, 88], [-3, -24, 66], [-10, -105, 50], [12, -215, 43], [-5, -325, 38], [-1, -410, 31], [-12, -510, 23], [22, -606, 17], [6, -700, 11], [30, -780, 5]],
      [[-4, -366, 16], [32, -452, 25], [82, -522, 22], [150, -548, 18], [226, -540, 14], [298, -572, 10], [362, -566, 6], [420, -590, 2]],
      [[-8, -318, 23], [-58, -392, 19], [-84, -486, 14], [-136, -560, 8], [-190, -580, 4]],
      [[-6, -520, 16], [52, -606, 13], [132, -640, 10], [196, -690, 6], [262, -700, 2]],
      [[4, -236, 17], [40, -268, 13], [58, -312, 9], [92, -334, 3]],
    ];
    const ROOTS = [
      [[-24, -30, 30], [-52, -4, 20], [-88, 14, 9], [-120, 18, 2]], [[10, -34, 18], [44, -3, 20], [84, 10, 11], [124, 22, 2]],
      [[4, -24, 30], [16, 12, 20], [44, 30, 10], [62, 40, 2]], [[-10, -20, 28], [-22, 16, 18], [-50, 34, 8], [-62, 46, 2]],
    ];
    const treePoint = ([x, y, w]) => [place.tree.x + x * place.s, place.tree.y + y * place.tree.v, w * place.s];
    // Where the owl and the lantern go: a point part-way along the long limb.
    function onLimb(at) {
      const { rows } = ribbon(LIMBS[1].map(treePoint));
      return rows[Math.round(at * (rows.length - 1))];
    }
    function paintTree(ctx) {
      const { s } = place;
      const random = seeded(63);
      const limbs = [...ROOTS, ...LIMBS].map(points => ribbon(points.map(treePoint)));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Bark: a rounded light toward the moon, then long broken ridges along each limb.
      const order = [...limbs.slice(ROOTS.length + 1), ...limbs.slice(0, 2), limbs[ROOTS.length], ...limbs.slice(2, ROOTS.length)];
      order.forEach(({ path, rows }, n) => {
        const trunk = rows === limbs[ROOTS.length].rows;
        // The roots in front of the trunk fade in from their first point, so no joint shows.
        const tone = (color, alpha = 1) => {
          if (n < order.length - 2) return rgb(color, alpha);
          const [{ x, y, w }] = rows;
          const fill = ctx.createRadialGradient(x, y, w * 0.35, x, y, w * 1.25);
          fill.addColorStop(0, rgb(color, 0));
          fill.addColorStop(1, rgb(color, alpha));
          return fill;
        };
        ctx.fillStyle = tone('bark');
        ctx.fill(path);
        ctx.save();
        ctx.clip(path);
        // How far the +normal side of a row faces the moon, -1 to 1. Light and shade slide
        // across a limb with it, so they never jump sides where the limb turns.
        const facing = ({ nx, ny }) => clamp((nx * 0.9 - ny * 0.5) * 1.9, -1, 1);
        const along = (offset, from, to, turning) => {
          ctx.beginPath();
          for (let i = from; i <= to && i < rows.length; i++) {
            const { x, y, w, nx, ny } = rows[i];
            const lit = turning ? facing(rows[i]) : 1;
            const wave = offset + 0.05 * Math.sin(i * 0.7 + offset * 40);
            ctx.lineTo(x + nx * lit * w * wave, y + ny * lit * w * wave);
          }
          ctx.stroke();
        };
        const thick = Math.max(...rows.slice(4).map(row => row.w));
        for (const [offset, width, color, alpha] of [[-0.42, 0.42, 'bark-deep', 0.5], [-0.5, 0.24, 'bark-deep', 0.6], [0.34, 0.42, 'bark-lit', 0.2], [0.42, 0.26, 'bark-lit', 0.28], [0.47, 0.12, 'bark-lit', 0.4]]) {
          ctx.strokeStyle = tone(color, alpha);
          ctx.lineWidth = thick * width;
          along(offset, 0, rows.length, true);
        }
        const ridges = trunk ? 190 : thick > 12 * s ? 26 : 8;
        for (let i = 0; i < ridges; i++) {
          const offset = random() - 0.5;
          const from = Math.floor(random() * rows.length);
          const light = random() < 0.35 + offset * facing(rows[from]);
          ctx.strokeStyle = tone(light ? 'bark-lit' : 'bark-deep', light ? 0.5 : 0.7);
          ctx.lineWidth = (0.6 + random() * 1.5) * s;
          along(offset, from, from + 3 + Math.floor(random() * 9), false);
        }
        ctx.restore();
      });
      // A hollow in the trunk, with a swollen lip.
      const [hx, hy] = treePoint([2, -176, 0]);
      for (const [grow, color, alpha, dx] of [[9, 'bark-lit', 0.3, 1], [6, 'bark', 1, 0], [3.4, 'bark-deep', 0.8, -0.6], [0, 'bark-deep', 1, -1]]) {
        ctx.fillStyle = rgb(color, alpha);
        ctx.beginPath();
        ctx.ellipse(hx + dx * s, hy, (6.5 + grow * 0.6) * s, (13 + grow) * s, 0.14, 0, TAU);
        ctx.fill();
      }
    }
    // Twigs go behind the finished limbs. They are thinner than the rim light, which would break
    // them into dashes, so they are added after it, as plain silhouettes.
    function paintTwigs(ctx) {
      const { s } = place;
      const random = seeded(63);
      ctx.globalCompositeOperation = 'destination-over';
      // At night they pale toward the dark top of the sky, where they would vanish otherwise.
      ctx.strokeStyle = fade(ctx, 0, 0, 0, H * 0.55, [[0, mix('bark', 'bark-lit', night ? 0.6 : 0.12)], [1, 'bark']]);
      const ends = [];
      LIMBS.forEach((points, n) => {
        const { rows } = ribbon(points.map(treePoint));
        let side = 1;
        for (let i = Math.floor(rows.length * (n ? 0.24 : 0.62)); i < rows.length; i += 3 + Math.floor(random() * 3)) {
          const { x, y, w, angle } = rows[i];
          side = -side;
          // Hanging twigs stay short, so they never tangle with the lantern.
          const down = Math.sin(angle + side) > 0.3;
          sprout(ctx, x, y, angle + side * (0.5 + random() * 0.6), (down ? 26 : 74) * s * (0.6 + random() * 0.7), Math.max(1.6 * s, w * 0.42), random, down ? 1 : 3, ends);
        }
        const end = rows.at(-1);
        sprout(ctx, end.x, end.y, end.angle, 46 * s, Math.max(1.4 * s, end.w), random, 2, ends);
      });
      ctx.globalCompositeOperation = 'source-over';
      // The last leaves still hold on.
      ends.filter(() => random() < 0.13).forEach(([x, y], i) => {
        const size = (4 + random() * 2.5) * s;
        paintLeaf(ctx, x, y + size * 0.8, size, Math.PI + (random() - 0.5) * 0.9, 1 + (i % 3), i % 2, 1, 0.25);
      });
    }
    // Grass between the roots. Painted after the rim light, which would turn it into a pale band.
    function paintTreeFoot(ctx) {
      const random = seeded(64);
      for (const [color, count, size] of [[mix('ground', 'ground-deep', 0.6), 90, 12], [mix('ground', 'ground-deep', 0.25), 50, 9], [mix('ground', 'grass', 0.45), 13, 11]]) {
        const blades = new Path2D();
        for (let i = 0; i < count; i++) {
          const x = ((i + random()) / count - 0.5) * 112;
          if ((x > -33 && x < -9) || (x > 9 && x < 35)) continue; // The two front roots stay clear.
          const [px, py] = treePoint([x, 11 + 7 * Math.cos(x / 26) + random() * 6, 0]);
          tuft(blades, px, py, size * (0.6 + random() * 0.7) * place.s, 5, random);
        }
        ctx.fillStyle = rgb(color);
        ctx.fill(blades);
      }
    }
    function paintOwl(ctx) {
      // About 30 wide and 46 high, feet at the origin.
      ctx.fillStyle = rgb('bark-deep');
      ctx.fill(new Path2D('M-6 -4 L-9 15 L-2 12 L3 16 L6 -4 Z')); // Tail behind the limb.
      const body = new Path2D('M0 3 Q-14 1 -15 -15 Q-16 -30 -11 -37 L-13 -47 L-5 -42 Q0 -43.5 5 -42 L13 -47 L11 -37 Q16 -30 15 -15 Q14 1 0 3 Z');
      ctx.fillStyle = fade(ctx, -14, 0, 14, 0, [[0, 'bark-deep'], [0.5, mix('bark', 'bark-lit', 0.5)], [1, 'bark-lit']]);
      ctx.fill(body);
      ctx.save();
      ctx.clip(body);
      ctx.fillStyle = rgb(mix('bark-lit', 'rim', 0.42)); // Pale breast with rows of feathers.
      ctx.beginPath();
      ctx.ellipse(1, -11, 9, 14, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgb('bark', 0.75);
      ctx.lineWidth = 1;
      for (let row = 0; row < 6; row++) {
        for (let x = -9 + (row % 2) * 2.2; x < 11; x += 4.4) {
          ctx.beginPath();
          ctx.arc(x, -21 + row * 4, 2.2, 0.2, Math.PI - 0.2);
          ctx.stroke();
        }
      }
      for (const side of [-1, 1]) { // Folded wings.
        ctx.fillStyle = rgb(side < 0 ? 'bark-deep' : mix('bark', 'bark-lit', 0.6));
        ctx.beginPath();
        ctx.moveTo(side * 16, -28);
        ctx.quadraticCurveTo(side * 5, -20, side * 7, 1);
        ctx.quadraticCurveTo(side * 16, -2, side * 18, -14);
        ctx.fill();
      }
      ctx.restore();
      for (const side of [-1, 1]) { // Facial discs.
        ctx.fillStyle = rgb(mix('bark-lit', 'rim', side > 0 ? 0.5 : 0.28));
        ctx.beginPath();
        ctx.ellipse(side * 5.4, -31, 6.2, 6.8, side * 0.2, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = rgb('bark-deep');
      ctx.fill(new Path2D('M-1.8 -30 L1.8 -30 L0 -25 Z M-12 -39.5 Q-5 -38 0 -33 Q5 -38 12 -39.5 Q5 -41 0 -37 Q-5 -41 -12 -39.5 Z'));
      ctx.strokeStyle = rgb('stem');
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.stroke(new Path2D('M-7 2 V5 M-4.5 2.5 V5.5 M4.5 2.5 V5.5 M7 2 V5'));
    }
    // A hand lantern on a chain; the hook is at the origin.
    function paintLantern(ctx, lit) {
      if (lit) {
        halo(ctx, 0, 56, 92, 'candle', night ? 0.42 : 0.3);
        ctx.fillStyle = fade(ctx, 0, 42, 0, 72, [[0, mix('candle', 'pumpkin', 0.4), 0.85], [0.6, 'candle', 0.9], [1, 'hot', 0.95]]);
        ctx.fill(new Path2D('M-9.5 43 H9.5 L12 71 H-12 Z'));
        halo(ctx, 0, 58, 15, 'hot', 1);
        ctx.fillStyle = rgb('hot');
        ctx.fill(new Path2D('M0 49 Q4.5 57 2.5 61 Q0 64 -2.5 61 Q-4.5 57 0 49 Z'));
        ctx.fillStyle = rgb(mix('hot', 'candle', 0.35));
        ctx.fillRect(-3, 63, 6, 8);
        return;
      }
      ctx.strokeStyle = ctx.fillStyle = rgb('iron');
      ctx.lineWidth = 1.2;
      for (let y = 0; y < 22; y += 4.4) {
        ctx.beginPath();
        ctx.ellipse(0, y + 2.4, y % 8.8 ? 1.5 : 0.8, 2.6, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.lineWidth = 1.5;
      ctx.stroke(new Path2D('M-9 40 Q-9 23 0 23 Q9 23 9 40 M-9.5 43 L-12 71 M9.5 43 L12 71 M0 43 V50 M-10.7 55 H10.7'));
      ctx.fill(new Path2D('M-4 31 H4 L5 34 Q13 37 14 43 H-14 Q-13 37 -5 34 Z M-14 71 H14 L12 76 H-12 Z M-2 28 H2 V32 H-2 Z'));
    }

    // ---- Moving things ----------------------------------------------------------------

    // Fog is a texture that repeats after half its width, so a window can slide along it
    // without a seam.
    const FOG = 360;
    function fogSheet(seed, stretch) {
      return texture(FOG * 2, 80, (half, v) => {
        const u = half * 2;
        const body = smooth(0, 0.45, v) * smooth(1, 0.6, v);
        return [c.fog, smooth(0.34, 0.86, fbm(u * 5, v * stretch + seed, 4, 5)) * body];
      });
    }
    function drawFog(ctx, image, t, y, h, speed, alpha) {
      const wide = Math.max(W * 1.3, 900);
      const from = (((still.matches ? 0 : t * speed * place.s) / wide + 0.3) % 1 + 1) % 1;
      ctx.globalAlpha = alpha;
      ctx.drawImage(image, from * FOG, 0, (W / wide) * FOG, 80, 0, y, W, h);
      ctx.globalAlpha = 1;
    }

    const random = seeded(909);
    // Offsets within the flock, wing rate and size.
    const BATS = Array.from({ length: 9 }, (_, i) => ({
      dx: Math.cos(i * 2.4) * 60 * Math.sqrt(i + 0.5), dy: Math.sin(i * 2.4) * 31 * Math.sqrt(i + 0.5), size: 7 + random() ** 2 * 11, rate: 7 + random() * 3.5, phase: random() * TAU, wander: random() * TAU,
    }));
    function drawBats(ctx, t) {
      const { moon, s } = place;
      // One slow crossing every 26 seconds, right to left, rising past the moon.
      const cycle = still.matches ? 0.36 : ((clock + 6.5) % 26) / 26;
      const travel = cycle / 0.72;
      if (travel > 1) return;
      const fx = lerp(W + 180 * s, moon.x - Math.max(moon.r * 3.4, 460 * s), travel);
      const fy = moon.y + moon.r * (0.1 - 0.95 * travel + 0.22 * Math.sin(travel * 7));
      ctx.fillStyle = rgb('bat', 0.94 * smooth(1, 0.82, travel));
      ctx.beginPath();
      for (const bat of BATS) {
        const size = bat.size * s;
        const x = fx + bat.dx * s + Math.sin(t * 0.7 + bat.wander) * 14 * s;
        const y = fy + bat.dy * s + Math.sin(t * 1.1 + bat.wander * 2) * 9 * s;
        const beat = Math.sin(t * bat.rate + bat.phase);
        const lift = -beat * 0.62;             // Height of the wrists.
        const tip = -beat * 0.5 + 0.42 * Math.cos(t * bat.rate + bat.phase); // Tips lag behind.
        const reach = 1 - 0.24 * Math.abs(beat); // Wings shorten as they swing out of plane.
        const px = (side, u) => x + side * u * size * reach;
        const py = v => y + v * size - beat * size * 0.12;
        ctx.moveTo(x, py(0.44));
        // Down one wing and back along its scalloped edge, over the head, then the other.
        for (const side of [1, -1]) {
          const wing = [[0.18, 0.12], [0.5, lift * 0.55 - 0.2], [0.86, lift - 0.12], [1.72, tip], [1.12, lift * 0.75 + 0.32], [0.62, lift * 0.4 + 0.42]];
          const [a, , wrist, end, f1, f2] = wing;
          if (side > 0) {
            ctx.quadraticCurveTo(px(1, 0.24), py(0.2), px(1, f2[0]), py(f2[1]));
            ctx.quadraticCurveTo(px(1, 0.8), py(lerp(f2[1], f1[1], 0.5) - 0.18), px(1, f1[0]), py(f1[1]));
            ctx.quadraticCurveTo(px(1, 1.3), py(lerp(f1[1], end[1], 0.45) - 0.14), px(1, end[0]), py(end[1]));
            ctx.quadraticCurveTo(px(1, 1.36), py(lerp(wrist[1], end[1], 0.25) - 0.1), px(1, wrist[0]), py(wrist[1]));
            ctx.quadraticCurveTo(px(1, 0.5), py(lift * 0.3), px(1, a[0]), py(-0.08));
            // Ears.
            ctx.lineTo(px(1, 0.16), py(-0.4));
            ctx.lineTo(px(1, 0.05), py(-0.25));
            ctx.lineTo(px(-1, 0.05), py(-0.25));
            ctx.lineTo(px(-1, 0.16), py(-0.4));
            ctx.lineTo(px(-1, a[0]), py(-0.08));
          } else {
            ctx.quadraticCurveTo(px(-1, 0.5), py(lift * 0.3), px(-1, wrist[0]), py(wrist[1]));
            ctx.quadraticCurveTo(px(-1, 1.36), py(lerp(wrist[1], end[1], 0.25) - 0.1), px(-1, end[0]), py(end[1]));
            ctx.quadraticCurveTo(px(-1, 1.3), py(lerp(f1[1], end[1], 0.45) - 0.14), px(-1, f1[0]), py(f1[1]));
            ctx.quadraticCurveTo(px(-1, 0.8), py(lerp(f2[1], f1[1], 0.5) - 0.18), px(-1, f2[0]), py(f2[1]));
            ctx.quadraticCurveTo(px(-1, 0.24), py(0.2), x, py(0.44));
          }
        }
      }
      ctx.fill();
    }

    // The ghost leans out from behind the trunk, looks around and slips back.
    function drawGhost(ctx, t) {
      const { s, tree } = place;
      const at = still.matches ? 6 : (clock + 4.4) % 24;
      const out = smooth(4, 6, at) * smooth(12.5, 10.8, at);
      if (out <= 0) return;
      const x = tree.x + (-6 + 50 * out) * s;
      const y = tree.y - 138 * tree.v + Math.sin(t * 1.3) * 3 * s;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(0.05 + 0.14 * out);
      ctx.scale(s, s);
      const body = new Path2D();
      body.moveTo(-21, 34);
      body.bezierCurveTo(-23, 8, -23, -34, 1, -35);
      body.bezierCurveTo(17, -34, 21, -20, 21.5, -8);
      const wave = 3 * Math.sin(t * 3) * out; // A stubby arm raised in greeting.
      body.bezierCurveTo(26, -8, 29, -13 + wave, 34, -13 + wave);
      body.bezierCurveTo(40, -11 + wave, 36, 6, 23, 8);
      body.quadraticCurveTo(23, 20, 24, 30);
      const sway = i => Math.sin(t * 1.9 + i * 1.3) * 2.4;
      body.quadraticCurveTo(20 + sway(0), 46, 13, 36 + sway(1));
      body.quadraticCurveTo(7 + sway(2), 54, 0, 40 + sway(3));
      body.quadraticCurveTo(-7 + sway(4), 52, -12, 37 + sway(5));
      body.quadraticCurveTo(-18 + sway(6), 44, -21, 34);
      halo(ctx, 0, 0, 62, 'ghost', (night ? 0.24 : 0.4) * out);
      const fill = ctx.createLinearGradient(-14, -36, 10, 50);
      fill.addColorStop(0, rgb('ghost', 0.7 * out));
      fill.addColorStop(0.5, rgb('ghost', 0.62 * out));
      fill.addColorStop(1, rgb('ghost', 0));
      ctx.fillStyle = fill;
      ctx.fill(body);
      const lit = ctx.createRadialGradient(12, -18, 0, 12, -18, 34); // Moonlight on its cheek.
      lit.addColorStop(0, rgb('ghost', 0.6 * out));
      lit.addColorStop(1, rgb('ghost', 0));
      ctx.fillStyle = lit;
      ctx.fill(body);
      const look = Math.sin(t * 0.8) * 1.4;
      const blink = !still.matches && t % 3.7 < 0.13 ? 0.1 : 1;
      ctx.fillStyle = rgb('bat', 0.85 * out);
      ctx.beginPath();
      ctx.ellipse(1 + look, -14, 2.7, 4.2 * blink, 0.05, 0, TAU);
      ctx.ellipse(13 + look, -14, 2.7, 4.2 * blink, 0.05, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(7 + look, -4, 2.4, 3, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgb('leaf-1', 0.24 * out);
      ctx.beginPath();
      ctx.ellipse(-4 + look, -7, 3.2, 1.8, 0, 0, TAU);
      ctx.ellipse(18 + look, -7, 3.2, 1.8, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    const FALLING = Array.from({ length: 15 }, (_, i) => ({
      u: random(), start: random(), speed: 0.028 + random() * 0.024, sway: 16 + random() * 34, phase: random() * TAU, spin: 0.5 + random() * 0.9, size: 5 + random() * 4.5, kind: i % 6,
    }));
    function drawLeaves(ctx, t) {
      const { s } = place;
      for (const leaf of FALLING) {
        const p = (leaf.start + (still.matches ? 0 : clock * leaf.speed)) % 1;
        const swing = Math.sin(t * leaf.spin + leaf.phase);
        const x = (((leaf.u + p * 0.22) % 1) * 1.1 - 0.05) * W + swing * leaf.sway * s;
        const y = lerp(-20, H * 0.98, p) - Math.abs(swing) * 7 * s;
        const size = leaf.size * s;
        ctx.save();
        ctx.globalAlpha = 0.9 * smooth(1, 0.93, p);
        ctx.translate(x, y);
        ctx.rotate(swing * 0.9 + leaf.phase);
        ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * leaf.spin * 0.8 + leaf.phase)));
        ctx.drawImage(art.leaves[leaf.kind], -size * 1.2, -size * 1.2, size * 2.4, size * 2.4);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    // A figure in a tall hat walks past the middle window, holding up a candle.
    function drawWalker(ctx) {
      const { house } = place;
      const p = still.matches ? 0.5 : ((clock + 6) % 17) / 4.2;
      if (p > 1) return;
      const window = WINDOWS[WALKED];
      ctx.save();
      ctx.translate(house.x, house.y);
      ctx.scale(house.k, house.k);
      ctx.clip(art.walked);
      const [x, y] = bent(window[0] + lerp(24, -24, p), window[1]);
      ctx.fillStyle = rgb('pane', 0.82);
      ctx.translate(x, y + Math.sin(p * 24) * 0.4);
      ctx.fill(art.walker);
      ctx.restore();
    }

    function paintAll() {
      const { s, tree, house } = place;
      const group = pumpkins();
      const top = Math.floor(H * 0.6);
      // Reaches past the page edges, which would otherwise catch the rim light.
      const treeSheet = sheet(-9, -9, Math.min(W, tree.x + 540 * s) + 9, H + 9, paintTree);
      rimLight(treeSheet, 1.2 * s, -0.7 * s, 'rim', night ? 0.42 : 0.62);
      for (const paint of [paintTwigs, paintTreeFoot]) paint(treeSheet.image.getContext('2d'));
      const owl = onLimb(0.4);
      const hook = onLimb(0.62);
      const owlSheet = sheet(owl.x - 24 * s, owl.y - 60 * s, 48 * s, 84 * s, ctx => {
        ctx.translate(owl.x, owl.y - owl.w * 0.42);
        ctx.scale(s, s);
        ctx.imageSmoothingQuality = 'high';
        paintOwl(ctx);
      });
      rimLight(owlSheet, 1.1 * s, -0.8 * s, 'rim', night ? 0.6 : 0.8);
      const hang = lit => sheet(-94 * s, -4, 188 * s, 156 * s, ctx => { ctx.scale(s, s); paintLantern(ctx, lit); });
      const frame = hang(false);
      rimLight(frame, 0.8 * s, -0.5 * s, 'rim', night ? 0.5 : 0.7);
      art = {
        back: sheet(0, 0, W, H, paintBack),
        ground: sheet(0, top, W, H - top, ctx => paintGround(ctx, group)),
        tree: treeSheet,
        owl: { sheet: owlSheet, x: owl.x, y: owl.y - owl.w * 0.42 },
        lantern: { frame, glow: hang(true), x: hook.x, y: hook.y + hook.w * 0.3 },
        glows: group.filter(p => p.face !== null).map((p, i) => ({ sheet: pumpkinGlow(p), phase: i * 2.4 })),
        lights: house && sheet(-160 * house.k, -270 * house.k, 320 * house.k, 330 * house.k, ctx => { ctx.scale(house.k, house.k); paintLights(ctx); }),
        walked: pane(WINDOWS[WALKED]),
        walker: new Path2D('M-6 2 Q-7 -10 -3 -14 Q-4.5 -17 -3 -19 L-7 -19.5 Q-2 -21 -1 -31 Q2 -22 6 -19.5 L3 -19 Q4 -16 2.5 -14 Q7 -10 6 2 Z M-5 -12 L-10 -15 L-10 -20 L-9 -20 L-9 -16 L-4 -14 Z'),
        fog: [fogSheet(3, 3), fogSheet(11, 2.2)],
        leaves: [0, 1, 2, 3, 4, 5].map(i => sheet(-12, -12, 24, 24, ctx => paintLeaf(ctx, 0, 0, 10, 0, 1 + (i % 3), i % 2)).image),
      };
    }

    const kindled = SearcherSkins.opening();
    return SearcherSkins.canvasLayer({
      fps: 75, // Every frame at 60 Hz, every second one at 120 Hz.
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        clock += dt;
        if (!art) paintAll();
        const { s, house } = place;
        // Windows and candles come alight while the page unrolls, and then flicker.
        const on = kindled();
        const flicker = phase => on * (still.matches ? 1 : 0.88 + 0.07 * Math.sin(t * 3.1 + phase) + 0.05 * Math.sin(t * 7.7 + phase * 3));
        put(ctx, art.back);
        if (house) {
          ctx.save();
          ctx.globalAlpha = on * (still.matches ? 1 : 0.97 + 0.03 * Math.sin(t * 1.7));
          ctx.translate(house.x, house.y);
          put(ctx, art.lights);
          ctx.restore();
          drawWalker(ctx);
        }
        drawBats(ctx, t);
        drawFog(ctx, art.fog[0], t, H * 0.71, H * 0.17, 9, night ? 0.6 : 0.8);
        put(ctx, art.ground);
        for (const { sheet: glow, phase } of art.glows) {
          ctx.globalAlpha = flicker(phase);
          put(ctx, glow);
        }
        drawFog(ctx, art.fog[1], t, H * 0.83, H * 0.2, -14, night ? 0.24 : 0.34);
        drawGhost(ctx, t);
        put(ctx, art.tree);
        put(ctx, art.owl.sheet);
        ctx.save(); // The owl blinks and glances about.
        ctx.translate(art.owl.x, art.owl.y);
        ctx.scale(s, s);
        const shut = !still.matches && (t % 5.3 < 0.14 || (t + 2.1) % 9.1 < 0.14) ? 0.12 : 1;
        const glance = still.matches ? 0 : 1.1 * Math.tanh(6 * Math.sin(t * 0.55));
        for (const [r, color] of [[3.9, 'candle'], [2, 'bat']]) {
          ctx.fillStyle = rgb(color);
          ctx.beginPath();
          for (const side of [-1, 1]) {
            ctx.moveTo(side * 5.4 + r, -31);
            ctx.ellipse(side * 5.4 + (r < 3 ? glance : 0), -31, r, r * shut, 0, 0, TAU);
          }
          ctx.fill();
        }
        ctx.restore();
        const { lantern } = art;
        ctx.save();
        ctx.translate(lantern.x, lantern.y);
        ctx.rotate(still.matches ? 0.03 : 0.06 * Math.sin(t * 1.15) + 0.02 * Math.sin(t * 2.3));
        ctx.globalAlpha = flicker(5);
        put(ctx, lantern.glow);
        ctx.globalAlpha = 1;
        put(ctx, lantern.frame);
        ctx.restore();
        drawLeaves(ctx, t);
      },
    });
  },
});
