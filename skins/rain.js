"use strict";

// Rain on a window. A street that is far out of focus, seen through a misted pane that
// somebody has just wiped with a hand; one person waits there under a red umbrella.
//
// It is built the way a camera would see it. The street is painted once, sharp and small, in
// linear light (paintStreet). The lens turns every point of it into an equal disc, so distant
// lamps all have one size and only crowd together towards the vanishing point (focus). The
// drops are lenses of their own: each pixel looks up the sharp street upside down (drop).
// Mist, wipe and beads are cached sheets; each frame only the running drops are drawn again.
SearcherSkins.define('rain', {
  mount() {
    const TAU = Math.PI * 2;
    const TALL = 820;      // The scene is this many units high, however wide the page is.
    const BLUR = 25;       // Radius of the lens blur for the far lamps, in units.
    const NEAR = 16;       // And for the houses and the person, who stand closer.
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const opened = SearcherSkins.opening();
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    // Seeded, so a repaint gives the same picture.
    const seeded = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
    function sheet(width, height, options) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      return canvas.getContext('2d', options);
    }

    let W = 0;
    let H = 0;
    let U = 1;             // Pixels per scene unit.
    let D = 1440;          // Width of the scene in units.
    let c = {};            // Colors as [r, g, b].
    let night = false;
    let pane = null;       // Everything that is cached, see build().
    let haze = null;       // Stands in for it while the first one is built.
    let work = null;       // The pane being built.
    let stale = null;      // When the pane went out of date, or null.
    let former = null;     // The last picture of the pane before, while the new one fades in.
    let clock = 0;

    /* ---------- The street ---------- */

    // Looking along a street whose vanishing point lies left of the middle. x: -1 is the left
    // row of houses and 1 the right one; y is the height in units at distance 1.
    const eye = () => [D * 0.27, 462];
    const place = (x, y, z) => { const [ex, ey] = eye(); return [ex + (x < 0 ? 640 : 1130) * x / z, ey - y / z]; };
    const GROUND = -215;

    // [x, y, power, color]: power is the brightness of the finished disc.
    function lights() {
      const list = [];
      const add = (x, y, z, power, color) => list.push([...place(x, y, z), power, c[color]]);
      if (night) {
        // Lamps along the right pavement, then a shorter row across the road.
        [[1.17, 1.2], [1.5, 1.6], [2.1, 1.3], [2.9, 1.1], [4, 0.95], [5.4, 0.8], [7.4, 0.7], [10, 0.6]].forEach(([z, power]) => add(0.6, 475, z, power, 'lamp'));
        [[1.9, 1.3], [2.7, 1.1], [3.9, 0.9], [5.6, 0.75], [8.5, 0.6]].forEach(([z, power]) => add(-0.72, 400, z, power, 'lamp'));
        // Traffic: two cars waiting, one coming, and the far end of the road.
        [[-0.02, 2.5, 2.2], [0.13, 2.5, 2.2], [0.2, 4.2, 1.3], [0.32, 4.2, 1.3], [0.1, 7, 0.9]].forEach(([x, z, power]) => add(x, -110, z, power, 'tail'));
        [[-0.5, 2.9, 2], [-0.29, 2.9, 2.4], [-0.52, 5.6, 1.2], [-0.34, 5.6, 1.3], [-0.42, 9, 1]].forEach(([x, z, power]) => add(x, -115, z, power, 'head'));
        add(-0.83, 250, 2.15, 1.5, 'signal');
      } else {
        [[-0.02, 2.5, 1], [0.13, 2.5, 1], [0.2, 4.2, 0.5], [0.32, 4.2, 0.5]].forEach(([x, z, power]) => add(x, -110, z, power, 'tail'));
        [[-0.5, 2.9, 0.75], [-0.29, 2.9, 1], [-0.52, 5.6, 0.5], [-0.34, 5.6, 0.6]].forEach(([x, z, power]) => add(x, -115, z, power, 'head'));
      }
      return list;
    }

    // Two small paintings: what light falls on, and what shines by itself.
    function paintStreet(solid, glow) {
      const quad = (ctx, side, z0, z1, low, high, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (const [z, y] of [[z0, low], [z1, low], [z1, high], [z0, high]]) ctx.lineTo(...place(side, y, z));
        ctx.fill();
      };
      const rgb = (name, alpha = 1) => `rgb(${c[name]} / ${alpha})`;
      const [ex, ey] = eye();
      const sky = solid.createLinearGradient(0, 0, 0, ey);
      sky.addColorStop(0, rgb('sky'));
      sky.addColorStop(1, rgb('sky-low'));
      solid.fillStyle = sky;
      solid.fillRect(0, 0, D, ey + 2);
      // Houses fade into the wet air with distance.
      const fade = (from, name) => {
        const paint = solid.createLinearGradient(from, 0, ex, 0);
        paint.addColorStop(0, rgb(name));
        paint.addColorStop(0.55, `rgb(${c[name].map((v, i) => lerp(v, c.haze[i], 0.35))})`);
        paint.addColorStop(1, rgb('haze'));
        return paint;
      };
      const right = fade(D, 'wall');
      const left = fade(0, 'wall-left');
      quad(solid, 1, 0.7, 2.7, GROUND, 1500, right);
      quad(solid, 1, 2.7, 4.6, GROUND, 1130, right);
      quad(solid, 1, 4.6, 14, GROUND, 1400, right);
      quad(solid, -1, 0.9, 2.05, GROUND, 1250, left);
      quad(solid, -1, 2.05, 3.7, GROUND, 860, left);
      quad(solid, -1, 3.7, 14, GROUND, 1150, left);
      // Rows of windows upstairs, only a change of tone.
      for (let floor = 0; floor < 4; floor++) {
        for (let i = 0; i < 6; i++) {
          const z = 0.95 * 1.34 ** i;
          quad(solid, 1, z, z * 1.15, 430 + floor * 210, 555 + floor * 210, night ? 'rgb(0 0 0 / .35)' : 'rgb(35 50 56 / .3)');
          quad(solid, -1, z * 1.2, z * 1.38, 330 + floor * 190, 440 + floor * 190, night ? 'rgb(0 0 0 / .3)' : 'rgb(35 50 56 / .26)');
        }
      }
      // Road and pavement; their shine is added in develop().
      solid.fillStyle = rgb('road');
      solid.fillRect(0, ey, D, TALL - ey);
      quad(solid, -1, 0.7, 14, GROUND, GROUND, rgb('road'));
      solid.fillStyle = rgb('walk');
      solid.beginPath();
      for (const point of [place(0.62, GROUND, 14), place(1, GROUND, 14), place(1, GROUND, 0.6), place(0.62, GROUND, 0.6)]) solid.lineTo(...point);
      solid.fill();

      // Shops, each with its own light: brighter under the ceiling, dark goods in the window.
      const shop = (side, z0, z1, high, name, power) => {
        const [x0, y0] = place(side, high, z0);
        const [, y1] = place(side, GROUND, z0);
        const fill = glow.createLinearGradient(x0, y0, x0, y1);
        fill.addColorStop(0, rgb(name, power));
        fill.addColorStop(0.45, rgb(name, power * 0.62));
        fill.addColorStop(1, rgb(name, power * 0.2));
        quad(glow, side, z0, z1, GROUND + 45, high, fill);
        const random = seeded(Math.round(z0 * 97));
        for (let z = z0; z < z1; z *= 1.09) {
          quad(glow, side, z, z * lerp(1.02, 1.05, random()), GROUND + 45, lerp(-150, 30, random()), 'rgb(0 0 0 / .55)');
          if (random() < 0.4) quad(glow, side, z * 1.05, z * 1.065, GROUND + 45, high, 'rgb(0 0 0 / .8)');
        }
      };
      shop(1, 0.8, 1.52, 225, 'shop', 1);
      shop(1, 1.64, 1.88, 200, 'shop', 0.42);
      shop(1, 1.96, 2.6, 215, 'shop-cool', 0.6);
      shop(1, 2.85, 3.6, 190, 'shop', 0.75);
      shop(1, 4.2, 5.6, 200, 'shop', 0.5);
      shop(-1, 1.72, 2, 150, 'shop-cool', 0.5);
      shop(-1, 2.4, 3.1, 160, 'shop', 0.6);
      // Two parked cars across the road break the straight line of the kerb.
      for (const [x, z, size] of [[-0.9, 1.75, 250], [-0.92, 2.7, 230]]) {
        const [px, py] = place(x, GROUND + 6, z);
        for (const ctx of [solid, glow]) {
          ctx.fillStyle = ctx === glow ? '#000' : rgb('coat', 0.9);
          ctx.beginPath();
          ctx.roundRect(px - size / z, py - 74 / z, size * 2 / z, 70 / z, 24 / z);
          ctx.roundRect(px - size * 0.55 / z, py - 126 / z, size * 1.1 / z, 80 / z, 36 / z);
          ctx.fill();
        }
      }
      paintPerson(solid, glow, rgb);
    }
    const person = () => D - Math.max(212, D * 0.152);
    // Somebody waiting in front of the lit window; the light behind comes through the cloth.
    function paintPerson(solid, glow, rgb) {
      const x = person();
      for (const ctx of [solid, glow]) {
        const dark = ctx === glow;
        ctx.save();
        ctx.translate(x, 402);
        ctx.fillStyle = dark ? '#000' : rgb('coat');
        ctx.fill(new Path2D('M-26 88C-50 100-62 118-62 150L-72 288C-44 304 28 308 60 296L56 226C70 206 74 178 67 152L50 110C42 96 28 90 16 88ZM-48 290L-42 404H-12L-8 294ZM6 294L20 398H46L38 288ZM-34 60A28 36 6 1 0 23 66A28 36 6 1 0-34 60Z'));
        ctx.rotate(-0.13);
        const cloth = ctx.createLinearGradient(-120, -90, 130, 40);
        cloth.addColorStop(0, dark ? rgb('umbrella-light', 0.2) : rgb('umbrella-light'));
        cloth.addColorStop(0.5, dark ? rgb('umbrella-light', night ? 0.34 : 0.1) : rgb('umbrella'));
        cloth.addColorStop(1, dark ? rgb('umbrella', 0.12) : rgb('umbrella'));
        const canopy = new Path2D('M-168 34C-158-56-86-112 2-114C92-112 160-54 170 34C146 18 122 18 104 32C78 14 34 14 4 30C-28 14-72 14-100 32C-122 18-148 18-168 34Z');
        ctx.fillStyle = '#000';
        ctx.fill(canopy);
        ctx.fillStyle = cloth;
        ctx.fill(canopy);
        ctx.fillStyle = dark ? 'rgb(0 0 0 / .4)' : 'rgb(20 0 6 / .28)'; // The far panels, in shadow.
        ctx.fill(new Path2D('M2-114C60-90 96-30 104 32C122 18 146 18 170 34C160-54 92-112 2-114ZM2-114C-20-70-28-20-24 20C-14 20-4 24 4 30C12 24 20 21 28 20C28-30 20-80 2-114Z'));
        ctx.restore();
      }
    }

    // Reads the paintings as linear light, adds the lamps and lays the wet road.
    // Returns the surfaces alone and, for the drops, the street with its lamps.
    function* develop() {
      const w = Math.round(clamp(D * 0.27, 200, 640));
      const scale = w / D;
      const h = Math.round(TALL * scale);
      const [solid, glow] = [0, 1].map(() => {
        const ctx = sheet(w, h, { willReadFrequently: true });
        ctx.scale(scale, scale);
        return ctx;
      });
      glow.fillRect(0, 0, D, TALL);
      yield;
      paintStreet(solid, glow);
      yield;
      const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
      const [a, b] = [solid, glow].map(ctx => ctx.getImageData(0, 0, w, h).data);
      const shine = night ? 2.3 : 1;
      const street = new Float32Array(w * h * 3);
      for (let i = 0, k = 0; i < a.length; i += 4) for (let j = 0; j < 3; j++) street[k++] = linear[a[i + j]] + linear[b[i + j]] * shine;
      const lamps = lights();
      const lit = street.slice();
      const area = Math.PI * (BLUR * scale) ** 2;
      for (const [x, y, power, color] of lamps) {
        const [px, py] = [Math.round(x * scale), Math.round(y * scale)];
        for (let j = 0; j < 9; j++) {
          const [qx, qy] = [px + j % 3 - 1, py + Math.floor(j / 3) - 1];
          if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
          const share = (j === 4 ? 0.25 : j % 2 ? 0.125 : 0.0625) * area * power;
          for (let k = 0; k < 3; k++) lit[(qy * w + qx) * 3 + k] += linear[color[k]] * share;
        }
      }
      yield;
      // The wet road mirrors each column about the foot of the houses, drawn out downwards.
      const [ex, ey] = eye().map(value => value * scale);
      const random = seeded(5);
      const sums = new Float32Array((h + 1) * 3);
      let ripple = 0;
      for (let x = 0; x < w; x++) {
        const foot = ey + Math.abs(x - ex) * (x < ex ? 215 / 640 : 215 / 1130);
        for (let y = 0; y < h; y++) for (let k = 0; k < 3; k++) sums[(y + 1) * 3 + k] = sums[y * 3 + k] + lit[(y * w + x) * 3 + k];
        ripple = lerp(ripple, random() - 0.5, 0.12);
        if (x % 100 === 99) yield;
        for (let y = Math.ceil(foot); y < h; y++) {
          const down = y - foot;
          const middle = foot - down * 1.1;
          const reach = 1.5 + down * 0.85;
          const from = clamp(Math.round(middle - reach), 0, h);
          const to = clamp(Math.round(Math.min(middle + reach, foot)), from + 1, h);
          const gloss = (night ? 0.62 : 0.42) * (1 + ripple * 0.9) * ease(0, 3, down);
          for (let k = 0; k < 3; k++) {
            const add = (sums[to * 3 + k] - sums[from * 3 + k]) / (to - from) * gloss;
            const i = (y * w + x) * 3 + k;
            // The person stands in front of the road, so dark pixels there stay dark.
            const open = a[(y * w + x) * 4 + 1] < c.coat[1] + 6 ? 0.25 : 1;
            street[i] = street[i] * (night ? 1 : 0.8) + add * open;
            lit[i] = lit[i] * (night ? 1 : 0.8) + add * open;
          }
        }
      }
      yield;
      // Broken water spreads the reflections sideways too, or the drops would look striped.
      const reach = Math.round(w / 26);
      const row = new Float32Array((w + 1) * 3);
      for (let y = Math.ceil(ey); y < h; y++) {
        const edge = (y - ey) / 215;
        const from = Math.max(0, Math.ceil(ex - edge * 640));
        const to = Math.min(w, Math.floor(ex + edge * 1130));
        for (let i = from * 3; i < to * 3; i++) row[i + 3] = (i < from * 3 + 3 ? 0 : row[i]) + lit[y * w * 3 + i];
        for (let k = 0; k < 3; k++) row[from * 3 + k] = 0;
        for (let x = from; x < to; x++) {
          const [a, b] = [Math.max(from, x - reach), Math.min(to, x + reach + 1)];
          for (let k = 0; k < 3; k++) lit[(y * w + x) * 3 + k] = (row[b * 3 + k] - row[a * 3 + k]) / (b - a);
        }
      }
      return { w, h, scale, street, lit, lamps };
    }

    // Film: linear light to a screen value per channel, cool in the shadows, warm in the lights.
    function film() {
      const gain = night ? [1.12, 1, 0.92] : [1.02, 1.01, 0.98];
      const lift = night ? [0.012, 0.03, 0.034] : [0.05, 0.06, 0.064];
      return gain.map((g, k) => Float32Array.from({ length: 4097 }, (_, i) => {
        const x = i / 4097;
        const light = x / (1 - x) * g * (night ? 1.25 : 1.5);
        return 255 * lerp(lift[k], 1, (1 - Math.exp(-light)) ** (1 / 2.2) * (night ? 1 : 0.97));
      }));
    }
    const tone = (curve, value) => curve[value / (1 + value) * 4096 | 0];

    // The lens. Surfaces are averaged over a disc (row sums make that cheap); lamps are drawn
    // as discs at the final size, clipped like a cat's eye towards the corners.
    function* focus({ w, h, scale, street, lamps }, curve) {
      const radius = NEAR * scale;
      const rows = Math.ceil(radius);
      const sums = new Float32Array((w + 1) * h * 3);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
        const i = (y * (w + 1) + x) * 3 + k;
        sums[i + 3] = sums[i] + street[(y * w + x) * 3 + k];
      }
      const spans = [];
      for (let j = -rows; j <= rows; j++) spans.push(Math.round(Math.sqrt(Math.max(0, radius * radius - j * j))));
      const soft = new Float32Array(w * h * 3);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let [r, g, b, n] = [0, 0, 0, 0];
          for (let j = -rows; j <= rows; j++) {
            const span = spans[j + rows];
            const row = clamp(y + j, 0, h - 1) * (w + 1);
            const from = (row + Math.max(0, x - span)) * 3;
            const to = Math.min(w, x + span + 1);
            const end = (row + to) * 3;
            r += sums[end] - sums[from];
            g += sums[end + 1] - sums[from + 1];
            b += sums[end + 2] - sums[from + 2];
            n += to - Math.max(0, x - span);
          }
          const i = (y * w + x) * 3;
          soft[i] = r / n;
          soft[i + 1] = g / n;
          soft[i + 2] = b / n;
        }
        if (y % 10 === 0) yield;
      }

      const zoom = 3;
      const [fw, fh] = [w * zoom, h * zoom];
      const glow = new Float32Array(fw * fh * 3);
      const unit = scale * zoom;
      for (const [x, y, power, color] of lamps) {
        const [cx, cy, r] = [x * unit, y * unit, BLUR * unit];
        const [ox, oy] = [cx + (fw / 2 - cx) * 0.014, cy + (fh / 2 - cy) * 0.014];
        const light = color.map(value => (value / 255) ** 2.2 * power);
        for (let py = Math.max(0, Math.floor(cy - r - 1)); py < Math.min(fh, cy + r + 2); py++) {
          for (let px = Math.max(0, Math.floor(cx - r - 1)); px < Math.min(fw, cx + r + 2); px++) {
            const d = Math.hypot(px - cx, py - cy);
            const inside = clamp((r - d) / 1.6 + 0.5) * clamp((r - Math.hypot(px - ox, py - oy)) / 1.6 + 0.9);
            if (!inside) continue;
            const value = inside * (0.86 + 0.3 * ease(0.72, 0.98, d / r));
            const i = (py * fw + px) * 3;
            for (let k = 0; k < 3; k++) glow[i + k] += light[k] * value;
          }
        }
        yield;
      }
      yield;
      const ctx = sheet(fw, fh);
      const image = ctx.createImageData(fw, fh);
      const random = seeded(3);
      for (let y = 0; y < fh; y++) {
        const v = clamp((y + 0.5) / zoom - 0.5, 0, h - 1.001);
        const [y0, ty] = [v | 0, v % 1];
        for (let x = 0; x < fw; x++) {
          const u = clamp((x + 0.5) / zoom - 0.5, 0, w - 1.001);
          const x0 = u | 0;
          const tx = u - x0;
          const i = (y0 * w + x0) * 3;
          const o = (y * fw + x) * 4;
          const grain = (random() - 0.5) * 3.4;
          for (let k = 0; k < 3; k++) {
            const top = soft[i + k] + (soft[i + 3 + k] - soft[i + k]) * tx;
            const low = soft[i + w * 3 + k] + (soft[i + w * 3 + 3 + k] - soft[i + w * 3 + k]) * tx;
            image.data[o + k] = tone(curve[k], top + (low - top) * ty + glow[(y * fw + x) * 3 + k]) + grain;
          }
          image.data[o + 3] = 255;
        }
        if (y % 24 === 23) yield;
      }
      ctx.putImageData(image, 0, 0);
      return ctx.canvas;
    }
    // The street as a drop sees it, in four sizes so that small drops do not sparkle.
    function* lookups({ w, h, lit }, curve) {
      const levels = [];
      // A lamp must not outshine the whole drop once it is averaged.
      for (let i = 0; i < lit.length; i++) if (lit[i] > 14) lit[i] = 14;
      yield;
      let level = { w, h, data: lit };
      for (let n = 0; n < 4; n++) {
        if (n) {
          const next = { w: level.w >> 1, h: level.h >> 1 };
          next.data = new Float32Array(next.w * next.h * 3);
          for (let y = 0; y < next.h; y++) for (let x = 0; x < next.w; x++) for (let k = 0; k < 3; k++) {
            const i = (y * 2 * level.w + x * 2) * 3 + k;
            next.data[(y * next.w + x) * 3 + k] = (level.data[i] + level.data[i + 3] + level.data[i + level.w * 3] + level.data[i + level.w * 3 + 3]) / 4;
          }
          level = next;
        }
        const { data } = level;
        const shown = new Uint8ClampedArray(data.length);
        const gain = night ? 2.6 : 1.15;
        for (let i = 0; i < data.length; i += 3) for (let k = 0; k < 3; k++) shown[i + k] = tone(curve[k], data[i + k] * gain);
        levels.push({ w: level.w, h: level.h, data: shown });
        yield;
      }
      return levels;
    }

    /* ---------- Drops ---------- */

    // Writes one drop into a pixel buffer. A drop is one to three round bodies run together,
    // [x, y, radius] around its middle. The slope of the surface says which way a pixel looks:
    // straight on in the middle, far up at its lower edge.
    function drop(target, width, height, levels, x, y, bodies, scale, phase, sceneX, sceneY) {
      let [x0, y0, x1, y1, big] = [Infinity, Infinity, -Infinity, -Infinity, 0];
      for (const [bx, by, r] of bodies) {
        x0 = Math.min(x0, bx - r * 1.12);
        y0 = Math.min(y0, by - r * 1.12);
        x1 = Math.max(x1, bx + r * 1.12);
        y1 = Math.max(y1, by + r * 1.12);
        big = Math.max(big, r);
      }
      const size = big * scale;
      const map = levels[Math.min(3, (size > 26 ? 0 : size > 12 ? 1 : size > 5 ? 2 : 3) + (night ? 1 : 0))];
      // How much of the street it takes in; less at night, so a drop glows with what is near it.
      const field = night ? 0.34 : 0.62;
      const wave = 2.3 / big;
      const many = bodies.length;
      for (let py = Math.max(0, Math.floor(y + y0 * scale)); py < Math.min(height, y + y1 * scale + 1); py++) {
        for (let px = Math.max(0, Math.floor(x + x0 * scale)); px < Math.min(width, x + x1 * scale + 1); px++) {
          let dx = (px + 0.5 - x) / scale;
          let dy = (py + 0.5 - y) / scale;
          // Water never sits in a perfect circle.
          const bend = Math.sin(dy * wave + phase) * 0.09 * big;
          dy += Math.sin(dx * wave * 1.2 + phase * 1.7) * 0.08 * big;
          dx += bend;
          let [u, v, q] = [0, 0, 0];
          if (many === 1) {
            const [bx, by, r] = bodies[0];
            u = (dx - bx) / r;
            v = (dy - by) / r;
            q = 1 - u * u - v * v;
          } else {
            let sum = 0;
            for (let i = 0; i < many; i++) {
              const body = bodies[i];
              const a = (dx - body[0]) / body[2];
              const b = (dy - body[1]) / body[2];
              const share = Math.exp(4 * (1 - a * a - b * b));
              sum += share;
              u += a * share;
              v += b * share;
            }
            u /= sum;
            v /= sum;
            q = Math.log(sum) / 4;
          }
          const cover = clamp(q * size * 0.5 + 0.35);
          if (cover <= 0) continue;
          const slope = Math.min(1, u * u + v * v);
          const wide = field * (0.75 + 0.45 * slope);
          const sx = clamp((sceneX - u * wide) * map.w - 0.5, 0, map.w - 1.001);
          const sy = clamp((sceneY - v * wide * 1.05) * map.h - 0.5, 0, map.h - 1.001);
          const from = ((sy | 0) * map.w + (sx | 0)) * 3;
          const [tx, ty, below] = [sx % 1, sy % 1, from + map.w * 3];
          // Light that would have to bend too far is lost, so the rim is dark.
          const rim = 1 - (night ? 0.45 : 0.42) * ease(0.6, 1, slope);
          const to = (py * width + px) * 4;
          const alpha = Math.round(cover * 255);
          if (alpha <= target[to + 3]) continue;
          for (let k = 0; k < 3; k++) {
            const high = lerp(map.data[from + k], map.data[from + 3 + k], tx);
            target[to + k] = lerp(high, lerp(map.data[below + k], map.data[below + 3 + k], tx), ty) * rim;
          }
          target[to + 3] = alpha;
        }
      }
    }
    function bead(x, y, r, random) {
      const bodies = [[0, 0, r]];
      if (r > 2.2) {
        bodies[0][2] = r * 0.94;
        // Larger ones are drops that met: lopsided, and hanging a little.
        if (random() < 0.75) bodies.push([lerp(-0.5, 0.5, random()) * r, -lerp(0.25, 0.8, random()) * r, r * lerp(0.45, 0.8, random())]);
        if (r > 4 && random() < 0.4) bodies.push([lerp(-1, 1, random()) * r, lerp(-0.4, 0.3, random()) * r, r * lerp(0.4, 0.65, random())]);
      }
      return { x, y, r, bodies, phase: random() * TAU };
    }

    /* ---------- Mist ---------- */

    // The way the hand went: one long stroke across to the right edge, then to and fro on the
    // way down, to see the person better. Page pixels.
    function wipePath() {
      const points = [[-500, 236], [-270, 202], [0, 214], [250, 256], [336, 330], [210, 378], [-50, 384], [-168, 446], [-60, 520], [220, 500], [336, 580], [180, 640], [-60, 668], [-170, 676], [-260, 640]].map(([x, y]) => [(person() + x) * U, y * U]);
      const line = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [a, b, d, e] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
        for (let n = 0; n < 12; n++) {
          const t = n / 12;
          line.push([0, 1].map(k => 0.5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t * t + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t ** 3)));
        }
      }
      line.push(points.at(-1));
      return line.map(([x, y], i) => {
        const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [x, y, -(b[1] - a[1]) / long, (b[0] - a[0]) / long];
      });
    }
    const wipeWidth = () => 178 * U;
    // A line that runs beside the path, `off` to its side.
    function beside(ctx, path, off, from = 0, to = path.length) {
      ctx.beginPath();
      for (let i = from; i < to; i++) {
        const [x, y, nx, ny] = path[i];
        // A hand does not keep one width: it presses down, then eases off.
        const sway = off * (0.92 + 0.12 * Math.sin(i * 0.13 - 1.9)) + Math.sin(i * 0.16 + off * 0.01) * 5 * U;
        ctx.lineTo(x + nx * sway, y + ny * sway);
      }
      ctx.stroke();
    }
    function cloud(size, seed, contrast) {
      const ctx = sheet(size, size);
      const image = ctx.createImageData(size, size);
      const random = seeded(seed);
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 128 + (random() - 0.5) * 255 * contrast;
      ctx.putImageData(image, 0, 0);
      return ctx.canvas;
    }
    // Mist scatters what is behind it. This is the street blurred away, as light; it is ready
    // first and stands in for the pane until that is built.
    function* scatterLight({ w, h, lit }, curve) {
      const [sw, sh] = [Math.ceil(w / 5), Math.ceil(h / 5)];
      let light = new Float32Array(sw * sh * 3);
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let j = 0; j < 25; j++) sum += lit[(Math.min(h - 1, y * 5 + (j / 5 | 0)) * w + Math.min(w - 1, x * 5 + j % 5)) * 3 + k];
        light[(y * sw + x) * 3 + k] = sum / 25;
      }
      // Averaged as light, not as paint, so a lamp keeps a wide halo.
      for (let pass = 0; pass < 8; pass++) {
        const across = pass % 2 === 0;
        const reach = Math.max(1, Math.round((pass < 2 ? 28 : 20) / TALL * sh));
        const next = new Float32Array(light.length);
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) for (let k = 0; k < 3; k++) {
          const [at, end] = across ? [x, sw - 1] : [y, sh - 1];
          let [sum, n] = [0, 0];
          for (let j = Math.max(0, at - reach); j <= Math.min(end, at + reach); j++, n++) sum += light[(across ? y * sw + j : j * sw + x) * 3 + k];
          next[(y * sw + x) * 3 + k] = sum / n;
        }
        light = next;
        yield;
      }
      const small = sheet(sw, sh);
      const image = small.createImageData(sw, sh);
      for (let i = 0; i < sw * sh; i++) {
        for (let k = 0; k < 3; k++) image.data[i * 4 + k] = tone(curve[k], light[i * 3 + k] * (night ? 1.25 : 1));
        image.data[i * 4 + 3] = 255;
      }
      small.putImageData(image, 0, 0);
      return { canvas: small.canvas, at: performance.now() };
    }
    function drawHaze(ctx, canvas, width, height) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, width, height);
      ctx.fillStyle = `rgb(${c.mist} / ${night ? 0.2 : 0.5})`;
      ctx.fillRect(0, 0, width, height);
    }
    // The mist itself: that light under a pale veil of beads too small to see one by one, and
    // the same sheet with the wipe through it.
    function* fogUp(light, scale) {
      const full = sheet(W * scale, H * scale);
      full.scale(scale, scale);
      drawHaze(full, light, W, H);
      yield;
      // Uneven, thinner in places.
      full.globalCompositeOperation = 'destination-out';
      full.globalAlpha = 0.17;
      full.drawImage(cloud(7, 21, 1), 0, 0, W, H);
      full.globalAlpha = 0.1;
      full.drawImage(cloud(34, 22, 1), 0, 0, W, H);
      full.globalAlpha = 1;
      const ratio = Math.max(1, scale);
      const tile = sheet(320 * ratio, 320 * ratio);
      tile.scale(ratio, ratio);
      const random = seeded(31);
      for (let i = 0; i < 26000; i++) {
        const [x, y, r] = [random() * 320, random() * 320, lerp(0.3, 1.1, random() ** 2.6)];
        tile.fillStyle = `rgb(0 0 0 / ${lerp(0.05, 0.36, random())})`;
        tile.fillRect(x, y, r * 1.5, r * 1.5);
        if (i % 5000 === 4999) yield;
      }
      full.fillStyle = full.createPattern(tile.canvas, 'repeat');
      full.save();
      full.scale(1 / scale, 1 / scale);
      full.fillRect(0, 0, W * scale, H * scale);
      full.restore();
      yield;

      const home = sheet(W * scale, H * scale);
      home.drawImage(full.canvas, 0, 0);
      const path = wipePath();
      const wide = wipeWidth();
      // The hand: a few broad folds, painted small so that their edges come out soft, with
      // ragged ends where it was lifted.
      const cloth = sheet(W / 7, H / 7);
      cloth.scale(1 / 7, 1 / 7);
      cloth.lineJoin = 'round';
      for (let i = 0; i < 46; i++) {
        const side = lerp(-0.5, 0.5, (i + random()) / 46);
        const [from, to] = [Math.floor(random() * 12), path.length - Math.floor(random() * 16)];
        for (let n = 0; n < 3; n++) { // Pressure fades in and out at both ends.
          cloth.strokeStyle = `rgb(0 0 0 / ${lerp(0.14, 0.3, random()) * (1 - ease(0.38, 0.5, Math.abs(side)) * 0.5)})`;
          cloth.lineWidth = lerp(18, 44, random()) * U;
          beside(cloth, path, side * wide, from + n * 4, to - n * 5);
        }
      }
      home.globalCompositeOperation = 'destination-out';
      home.imageSmoothingQuality = 'high';
      home.drawImage(cloth.canvas, 0, 0, home.canvas.width, home.canvas.height);
      yield;
      // A few hairlines of water it dragged along.
      home.setTransform(scale, 0, 0, scale, 0, 0);
      home.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 9; i++) {
        const side = lerp(-0.42, 0.4, random());
        const from = Math.floor(lerp(6, 58, random()));
        const long = Math.floor(lerp(8, 22, random()));
        home.lineWidth = lerp(0.5, 2, random() ** 2) * U;
        for (let n = 0; n < 4; n++) {
          home.strokeStyle = `rgb(${c.mist} / ${lerp(0.02, night ? 0.045 : 0.11, random())})`;
          beside(home, path, side * wide, from + n * 2, Math.min(path.length - 6, from + long - n * 2));
        }
      }
      return { full, home, path };
    }

    /* ---------- Rain that runs ---------- */

    // Beads are kept in a coarse grid, so a running drop finds those in its way.
    const CELL = 24;
    const cellOf = (x, y) => (Math.floor(y / CELL) + 4) * 4096 + Math.floor(x / CELL) + 4;
    function keep(grid, item) {
      const key = cellOf(item.x, item.y);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(item);
    }
    function* near(grid, x, y, reach) {
      for (let gy = Math.floor((y - reach) / CELL); gy <= Math.floor((y + reach) / CELL); gy++) {
        for (let gx = Math.floor((x - reach) / CELL); gx <= Math.floor((x + reach) / CELL); gx++) {
          const list = grid.get((gy + 4) * 4096 + gx + 4);
          if (list) yield* list;
        }
      }
    }
    function forget(grid, item) {
      const list = grid.get(cellOf(item.x, item.y));
      const i = list ? list.indexOf(item) : -1;
      if (i >= 0) list.splice(i, 1);
    }
    function scatter({ path, grid, size, random }) {
      const free = (x, y, r) => {
        for (const other of near(grid, x, y, r + 12 * size)) if (Math.hypot(other.x - x, other.y - y) < (other.r + r) * 1.12) return false;
        return true;
      };
      const area = W * H / (size * size);
      // Rain comes in drifts, not evenly: a slow wave decides where the pane is wetter.
      const wet = (x, y) => 0.5 + 0.5 * Math.sin(x / W * 5.1 + 1.9 + Math.sin(y / H * 3.7) * 1.4) * Math.sin(y / H * 4.3 + x / W * 2.2 + 0.4);
      const add = (count, low, high, power, gather) => {
        for (let i = 0; i < count; i++) {
          const [x, y] = [random() * W, random() * H];
          if (random() > lerp(1 - gather, 1, wet(x, y))) continue;
          const r = lerp(low, high, random() ** power) * size;
          if (free(x, y, r)) keep(grid, bead(x, y, r, random));
        }
      };
      add(area / 9000, 5, 10, 2, 0.95);
      add(area / 2600, 2.4, 5, 2, 0.95);
      // Water the hand pushed aside stands along the outer edges of the wipe.
      const wide = wipeWidth();
      for (let i = 0; i < path.length * 5; i++) {
        const at = Math.floor(random() * (path.length - 1));
        const along = random();
        const [x, y, nx, ny] = path[at].map((value, k) => lerp(value, path[at + 1][k], along));
        const off = (random() < 0.7 ? -1 : 1) * wide * lerp(0.47, 0.54, random() + random() - 0.5);
        const r = lerp(1, 4.6, random() ** 2.5) * size;
        const [bx, by] = [x - nx * off, y - ny * off];
        if (free(bx, by, r)) keep(grid, bead(bx, by, r, random));
      }
      add(area / 420, 0.7, 2.2, 2.2, 0.95);
    }
    // One drop that will run. It swells first, then goes in fits and starts.
    function runner(x, y, r, random) {
      return { x, y, from: y, r, goal: r * lerp(1.5, 1.8, random()), speed: 0, wish: 0, wait: 0, lean: 0, drift: 0, next: 0, stretch: 0, phase: random() * TAU, going: false };
    }
    function pick(water) {
      const { random, size } = water;
      // Mostly from beads already heavy, high on the pane.
      let best = null;
      for (let i = 0; i < 60; i++) {
        const [x, y] = [lerp(0.02, 0.98, random()) * W, random() ** 1.5 * H * 0.72];
        for (const item of near(water.grid, x, y, 20)) {
          if (item.r > 3.6 * size && (!best || item.r > best.r) && water.runners.every(other => Math.abs(other.x - item.x) > 70)) best = item;
        }
        if (best && best.r > 6 * size) break;
      }
      if (!best) return;
      remove(water, best);
      const run = runner(best.x, best.y, best.r, random);
      water.runners.push(run);
    }
    function remove(water, item) {
      forget(water.grid, item);
      water.onRemove?.(item);
    }
    function leave(water, item) {
      keep(water.grid, item);
      water.onLeave?.(item);
    }
    function advance(water, run, dt) {
      const { random, size, trails } = water;
      if (!run.going) {
        run.r += (run.goal - run.r * 0.94) * dt * 0.35;
        run.stretch = clamp(run.r / run.goal) * 0.2;
        if (run.r >= run.goal) run.going = true;
        return true;
      }
      run.wait -= dt;
      if (run.wait < 0) {
        const mood = random();
        // A slow crawl most of the time, a pause, now and then a real run.
        [run.wish, run.wait] = mood < 0.3 ? [0, lerp(0.5, 2.6, random())] : mood < 0.8 ? [lerp(9, 34, random()), lerp(0.8, 2.8, random())] : [lerp(70, 150, random()), lerp(0.4, 1.1, random())];
        run.lean = lerp(-0.17, 0.17, random());
      }
      run.speed += (run.wish * size - run.speed) * (1 - Math.exp(-dt * (run.wish > run.speed ? 2.4 : 4.5)));
      run.drift += (run.lean - run.drift) * (1 - Math.exp(-dt * 1.8));
      run.stretch += (0.2 + clamp(run.speed / (90 * size)) * 0.9 - run.stretch) * (1 - Math.exp(-dt * 5));
      const step = run.speed * dt;
      if (step < 0.004) return true;
      const [x, y] = [run.x, run.y];
      run.x += run.drift * step + Math.sin(run.y / (17 * size) + run.phase) * step * 0.09;
      run.y += step;
      // Water left behind makes it lighter; beads in the way make it heavier.
      run.r -= step * 0.0062 * run.r / (6 * size);
      for (const item of [...near(water.grid, run.x, run.y, run.r + 12 * size)]) {
        if (Math.hypot(item.x - run.x, item.y - run.y) > run.r + item.r * 0.7 || item.y < run.y - run.r) continue;
        remove(water, item);
        run.r = Math.min(13 * size, Math.cbrt(run.r ** 3 + item.r ** 3 * 0.7));
        run.drift += clamp((item.x - run.x) / run.r, -1, 1) * 0.12;
      }
      // The film of water behind it narrows and widens; its edges mist over first.
      const film = run.r * lerp(0.35, 1, ease(0, 90 * size, run.y - run.from)) * (1.05 + 0.3 * Math.sin(run.y / (31 * size) + run.phase) + 0.15 * Math.sin(run.y / (11 * size)));
      for (const [width, alpha] of [[1.35, 0.3], [1, 0.45], [0.6, 0.5]]) {
        trails.lineWidth = film * width;
        trails.strokeStyle = `rgb(0 0 0 / ${alpha})`;
        trails.beginPath();
        trails.moveTo(x, y - run.r * 0.2);
        trails.lineTo(run.x, run.y - run.r * 0.2);
        trails.stroke();
      }
      run.next -= step;
      if (run.next < 0) {
        const r = run.r * lerp(0.13, 0.4, random() ** 1.8);
        run.next = r * lerp(3, 26, random());
        leave(water, bead(run.x + lerp(-0.4, 0.4, random()) * run.r, run.y - run.r * (1.5 + run.stretch * 1.5), r, random));
      }
      if (run.r < 3.1 * size) {
        leave(water, bead(run.x, run.y, run.r, random));
        return false;
      }
      return run.y < H + 40;
    }
    // Clears the mist along a trail for good, but it slowly comes back.
    function mistOver(trails, amount) {
      trails.save();
      trails.setTransform(1, 0, 0, 1, 0, 0);
      trails.globalCompositeOperation = 'destination-out';
      trails.fillStyle = `rgb(0 0 0 / ${amount})`;
      trails.fillRect(0, 0, trails.canvas.width, trails.canvas.height);
      trails.restore();
    }
    const crowd = () => Math.round(clamp(W * H / 300000, 3, 6));

    /* ---------- Putting it together ---------- */

    function* build() {
      const ratio = devicePixelRatio || 1;
      const next = { width: W, height: H };
      const curve = film();
      yield;
      const street = yield* develop();
      yield;
      const light = yield* scatterLight(street, curve);
      if (!pane) haze = light;
      yield;
      const levels = yield* lookups(street, curve);
      yield;
      next.street = yield* focus(street, curve);
      yield;
      const fogScale = Math.min(ratio, Math.sqrt(3.2e6 / (W * H)));
      const mist = yield* fogUp(light.canvas, fogScale);
      next.mist = mist;
      next.fog = sheet(mist.home.canvas.width, mist.home.canvas.height);
      yield;

      const scale = Math.min(ratio, Math.sqrt(6.5e6 / (W * H)));
      const trails = sheet(W * fogScale * 0.6, H * fogScale * 0.6);
      trails.scale(fogScale * 0.6, fogScale * 0.6);
      trails.lineCap = 'round';
      const size = clamp(U, 0.82, 1.45) * 1.3;
      const water = { path: mist.path, grid: new Map(), runners: [], trails, size, random: seeded(77), settle: 0 };
      yield;
      scatter(water);
      yield;
      // It has been raining for a while already.
      for (let i = 0; i < 1000; i++) {
        if (water.runners.length < crowd() && i % 12 === 0) pick(water);
        water.runners = water.runners.filter(run => advance(water, run, 1 / 25));
        if (i % 100 === 99) mistOver(trails, 0.07);
        if (i % 40 === 39) yield;
      }
      next.water = water;
      next.levels = levels;

      const [bw, bh] = [Math.round(W * scale), Math.round(H * scale)];
      const beads = sheet(bw, bh);
      const strip = 128;
      const all = [...water.grid.values()].flat();
      for (let top = 0; top < bh; top += strip) {
        const image = beads.createImageData(bw, Math.min(strip, bh - top));
        for (const item of all) {
          if ((item.y + item.r * 2.4) * scale < top || (item.y - item.r * 2.4) * scale > top + strip) continue;
          drop(image.data, bw, image.height, levels, item.x * scale, item.y * scale - top, item.bodies, scale, item.phase, item.x / W, item.y / H);
        }
        beads.putImageData(image, 0, top);
        yield;
      }
      next.beads = beads;
      water.onRemove = item => {
        beads.globalCompositeOperation = 'destination-out';
        beads.beginPath();
        for (const [x, y, r] of item.bodies) beads.roundRect((item.x + x - r * 1.2) * scale - 1, (item.y + y - r * 1.2) * scale - 1, r * 2.4 * scale + 2, r * 2.4 * scale + 2, r * 1.2 * scale + 1);
        beads.fill();
        beads.globalCompositeOperation = 'source-over';
      };
      const brush = sheet(32, 32, { willReadFrequently: true });
      water.onLeave = item => {
        const { canvas, w, h, x, y } = paintDrop(brush, item, item.bodies, scale);
        beads.drawImage(canvas, 0, 0, w, h, Math.round(item.x * scale) - x, Math.round(item.y * scale) - y, w, h);
      };
      return next;
    }
    // Paints one drop alone on a small sheet; [x, y] is where its middle falls on that sheet.
    function paintDrop(brush, { x, y, phase }, bodies, scale) {
      let [top, bottom, side] = [0, 0, 0];
      for (const [bx, by, r] of bodies) {
        top = Math.max(top, r * 1.15 - by);
        bottom = Math.max(bottom, r * 1.15 + by);
        side = Math.max(side, Math.abs(bx) + r * 1.15);
      }
      const half = Math.ceil(side * scale) + 2;
      const up = Math.ceil(top * scale) + 2;
      const [w, h] = [half * 2, up + Math.ceil(bottom * scale) + 2];
      const { canvas } = brush;
      // Setting a size also wipes the sheet, so nothing of an older drop is left around this one.
      canvas.width = Math.max(canvas.width, w);
      canvas.height = Math.max(canvas.height, h);
      const image = brush.createImageData(w, h);
      drop(image.data, w, h, pane.levels, half, up, bodies, scale, phase, x / pane.width, y / pane.height);
      brush.putImageData(image, 0, 0);
      return { canvas, w, h, x: half, y: up };
    }
    function readColors() {
      const names = ['sky', 'sky-low', 'wall', 'wall-left', 'haze', 'road', 'walk', 'shop', 'shop-cool', 'lamp', 'head', 'tail', 'signal', 'umbrella', 'umbrella-light', 'coat', 'mist'];
      c = Object.fromEntries(names.map(name => {
        const hex = SearcherSkins.cssVar(`--sk-${name}`);
        const color = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        color.toString = () => color.join(' ');
        return [name, color];
      }));
      night = SearcherSkins.cssVar('--sk-night') === '1';
      stale = 0;
      work = null;
    }
    // While the window edge is dragged the old pane is only stretched; draw() builds a new one
    // once the size has settled.
    function resize(width, height) {
      W = width;
      H = height;
      U = H / TALL;
      D = W / U;
      stale = pane ? performance.now() : 0;
      work = null;
    }

    // Now and then a car comes up the road and turns off to the left.
    function drawCar(ctx, t) {
      const age = (t + 34) % 58 / 15;
      if (still.matches || age >= 1) return;
      const z = 7 * (1.15 / 7) ** ease(-0.15, 1.1, age);
      const power = ease(0, 0.25, age) * (night ? 0.5 : 0.3);
      ctx.save();
      ctx.scale(U, U);
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgb(${c.head})`;
      for (const x of [-0.6, -0.39]) {
        const [px, py] = place(x - age * 0.25, -118, z);
        ctx.globalAlpha = power;
        ctx.beginPath();
        ctx.arc(px, py, BLUR, 0, TAU);
        ctx.fill();
        const shine = ctx.createLinearGradient(0, py + 20, 0, py + 260);
        shine.addColorStop(0, `rgb(${c.head} / .4)`);
        shine.addColorStop(1, `rgb(${c.head} / 0)`);
        ctx.fillStyle = shine;
        ctx.fillRect(px - BLUR, py + 20, BLUR * 2, 240);
        ctx.fillStyle = `rgb(${c.head})`;
      }
      ctx.restore();
    }
    function drawMist(ctx, part, shown) {
      const { mist, fog, water, width, height } = pane;
      const { canvas } = fog;
      fog.setTransform(1, 0, 0, 1, 0, 0);
      fog.globalCompositeOperation = 'copy';
      fog.drawImage(mist.home.canvas, 0, 0);
      fog.globalCompositeOperation = 'destination-out';
      fog.drawImage(water.trails.canvas, 0, 0, canvas.width, canvas.height);
      ctx.drawImage(canvas, 0, 0, width, height);
      if (part >= 1) return;
      // The part the hand has not reached yet is still under mist.
      fog.globalCompositeOperation = 'copy';
      fog.drawImage(mist.full.canvas, 0, 0);
      fog.globalCompositeOperation = 'destination-out';
      fog.scale(canvas.width / width, canvas.height / height);
      fog.lineCap = fog.lineJoin = 'round';
      const ahead = part * 1.12 * mist.path.length;
      for (let i = 0; i < 9; i++) {
        fog.strokeStyle = `rgb(0 0 0 / .34)`;
        fog.lineWidth = wipeWidth() * (0.7 + i * 0.075);
        beside(fog, mist.path, 0, 0, clamp(Math.round(ahead - i * 0.9), 1, mist.path.length));
      }
      ctx.globalAlpha = shown * (1 - ease(0.75, 1, part));
      ctx.drawImage(canvas, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    function drawRunners(ctx, dt) {
      const { water } = pane;
      const scale = Math.min(devicePixelRatio || 1, 1.5);
      water.settle += dt;
      if (water.settle > 4) {
        water.settle = 0;
        mistOver(water.trails, 0.07);
      }
      if (dt && water.runners.length < crowd() && water.random() < dt * 0.6) pick(water);
      // Fresh rain keeps the pane as wet as it was.
      if (dt && water.random() < dt * 5) {
        const [x, y] = [water.random() * pane.width, water.random() * pane.height];
        const r = lerp(0.8, 2.6, water.random() ** 2) * water.size;
        if ([...near(water.grid, x, y, 12)].every(item => Math.hypot(item.x - x, item.y - y) > (item.r + r) * 1.2)) leave(water, bead(x, y, r, water.random));
      }
      water.runners = water.runners.filter(run => {
        if (dt && !advance(water, run, dt)) return false;
        // Its picture is only painted again once the shape or the view through it has changed.
        const { r, stretch, drift, seen } = run;
        if (!seen || Math.abs(seen.r - r) > r * 0.012 || Math.abs(seen.stretch - stretch) > 0.02 || Math.abs(seen.drift - drift) > 0.025 || run.y - seen.y > 7) {
          const lean = -drift * r;
          const bodies = [[0, 0, r], [lean * 0.8, -r * (0.5 + stretch * 0.75), r * lerp(0.82, 0.66, stretch)], [lean * 1.7, -r * (0.9 + stretch * 1.7), r * lerp(0.6, 0.34, stretch)]];
          run.brush ??= sheet(32, 32, { willReadFrequently: true });
          run.picture = paintDrop(run.brush, run, bodies, scale);
          run.seen = { r, stretch, drift, y: run.y };
        }
        const { canvas, w, h, x, y } = run.picture;
        ctx.drawImage(canvas, 0, 0, w, h, run.x - x / scale, run.y - y / scale, w / scale, h / scale);
        return true;
      });
    }

    function paintPane(ctx, dt, shown, wiped) {
      ctx.save();
      ctx.scale(W / pane.width, H / pane.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = shown;
      ctx.drawImage(pane.street, 0, 0, pane.width, pane.height);
      if (shown === 1) drawCar(ctx, clock);
      drawMist(ctx, wiped, shown);
      ctx.globalAlpha = wiped;
      ctx.drawImage(pane.beads.canvas, 0, 0, pane.width, pane.height);
      drawRunners(ctx, dt);
      ctx.restore();
    }

    return SearcherSkins.canvasLayer({
      fps: 30,
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        if (!W || !H) return;
        const now = performance.now();
        if (stale !== null && (!stale || still.matches || now - stale > 180)) {
          stale = null;
          work = build();
        }
        // With reduced motion there is only this frame, so all of it is done now.
        let next = null;
        const budget = haze || pane ? 16 : 28; // In a hurry until there is something to see.
        while (work && (still.matches || performance.now() - now < budget)) {
          const step = work.next();
          if (step.done) [next, work] = [step.value, null];
        }
        const part = opened();
        if (next && pane && !still.matches) {
          // Keep one last picture of the old pane to fade out over the new one.
          paintPane(ctx, 0, 1, 1);
          former = { canvas: sheet(ctx.canvas.width, ctx.canvas.height).canvas, at: now };
          former.canvas.getContext('2d').drawImage(ctx.canvas, 0, 0);
        }
        if (next) {
          next.readyAt = pane ? 0 : now;
          pane = next;
        }
        // The misted street runs down the glass first, then the hand and the drops follow.
        if (haze) {
          drawHaze(ctx, haze.canvas, W, H);
          const film = still.matches ? 1 : Math.min(part, 1 - Math.exp((haze.at - now) / 110));
          if (film < 0.99) {
            const front = lerp(-0.7, 1, film) * H;
            const edge = ctx.createLinearGradient(0, front, 0, front + H * 0.7);
            edge.addColorStop(0, 'rgb(0 0 0 / 0)');
            edge.addColorStop(1, '#000');
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = edge;
            ctx.fillRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'source-over';
          }
        }
        if (!pane) return;
        clock += dt;
        const shown = pane.readyAt && !still.matches ? ease(0, 180, now - pane.readyAt) : 1;
        if (shown === 1) haze = null;
        // If the pane was ready late, the hand catches up instead of jumping.
        const caught = still.matches || !pane.readyAt ? 1 : 1 - Math.exp((pane.readyAt - now) / 170);
        paintPane(ctx, dt, shown, part * caught > 0.995 ? 1 : part * caught);
        if (!former) return;
        ctx.globalAlpha = 1 - ease(0, 420, now - former.at);
        if (ctx.globalAlpha > 0) ctx.drawImage(former.canvas, 0, 0, W, H);
        else former = null;
        ctx.globalAlpha = 1;
      },
    });
  },
});
