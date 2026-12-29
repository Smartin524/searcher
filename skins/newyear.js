"use strict";

// New Year 2027: smooth vector art. A wide bay with "2027" written in light on
// the horizon and slow fireworks mirrored in the water. Dark mode is midnight;
// light mode is the first sunrise of the year.
//
// Sparks follow a closed-form path (position is a function of age), so trails
// need no history, and all sparks of a shell share a few batched strokes.
SearcherSkins.define('newyear', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const random = (min, max) => min + Math.random() * (max - min);
    const clamp = value => Math.max(0, Math.min(1, value));

    // Digits in a box 0.62 wide and 1 high, each a single stroke.
    const DIGIT_WIDTH = 0.62;
    const DIGIT_GAP = 0.36;
    const DIGITS = {
      2: new Path2D('M.02 .29 A.29 .29 0 1 1 .53 .495 L.02 1 H.62'),
      0: new Path2D('M.31 0 A.31 .31 0 0 0 0 .31 V.69 A.31 .31 0 0 0 .62 .69 V.31 A.31 .31 0 0 0 .31 0 Z'),
      7: new Path2D('M0 0 H.62 L.2 1'),
    };
    const YEAR = [2, 0, 2, 7];
    const YEAR_WIDTH = YEAR.length * DIGIT_WIDTH + (YEAR.length - 1) * DIGIT_GAP;
    const LENGTHS = { 2: 2.5, 0: 2.72, 7: 1.71 }; // Stroke lengths, rounded up.

    let W = 0;
    let H = 0;
    let horizon = 0;
    let boxBottom = 0;     // Lower edge of the search box.
    let year = null;       // { x, y, size }, or null when there is no room.
    let night = false;
    let c = {};
    let backdrop = null;   // Cached sky, hills and water.
    let stars = [];
    let glints = [];
    let shells = [];
    let clock = 0;
    let nextShell = 0.5;
    let side = 1;

    function readColors() {
      const names = ['sky-top', 'sky-mid', 'sky-low', 'sky-horizon', 'hill-far', 'hill-near', 'water-top', 'water-bottom',
        'glow', 'sun', 'year-a', 'year-b', 'year-shine', 'glint', 'spark-1', 'spark-2', 'spark-3', 'spark-4'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--ny-${name}`)]));
      night = SearcherSkins.cssVar('--ny-night') === '1';
      backdrop = null;
    }

    function resize(width, height) {
      W = width;
      H = height;
      horizon = Math.round(H * 0.87);
      backdrop = null;
      // The year stands between the search box and the horizon.
      boxBottom = SearcherSkins.searchBox().bottom;
      const size = Math.min(horizon - boxBottom - 42, (W * 0.5) / YEAR_WIDTH, 170);
      year = size < 26 ? null : { size, x: (W - YEAR_WIDTH * size) / 2, y: horizon - size - Math.max(8, size * 0.1) };
      stars = Array.from({ length: Math.round(W * H / 11000) }, () => ({
        x: random(0, W), y: random(0, 1) ** 1.4 * horizon * 0.85, r: random(0.4, 1.2), rate: random(0.4, 1.4), phase: random(0, TAU),
      }));
      // Light on the water: short strokes, longer and further apart toward the viewer.
      glints = Array.from({ length: 46 }, () => {
        const depth = random(0, 1) ** 1.3;
        return { depth, offset: random(-1, 1) * random(0.2, 1), length: 8 + depth * 40, rate: random(0.4, 1.1), phase: random(0, TAU) };
      });
      if (still.matches) {
        shells = [[0.16, 0.3, 1], [0.85, 0.24, 0], [0.73, 0.5, 2]].map(([x, y, kind]) => burst(W * x, H * y, kind, 1));
      }
    }

    function gradient(ctx, y0, y1, stops) {
      const fill = ctx.createLinearGradient(0, y0, 0, y1);
      stops.forEach(([at, color]) => fill.addColorStop(at, color));
      return fill;
    }
    function halo(ctx, x, y, radius, color, alpha) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
      fill.addColorStop(0, `rgb(${color} / ${alpha})`);
      fill.addColorStop(0.35, `rgb(${color} / ${alpha * 0.38})`);
      fill.addColorStop(1, `rgb(${color} / 0)`);
      ctx.fillStyle = fill;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    function paintBackdrop() {
      const ratio = devicePixelRatio || 1;
      backdrop = document.createElement('canvas');
      backdrop.width = Math.round(W * ratio);
      backdrop.height = Math.round(H * ratio);
      const ctx = backdrop.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.fillStyle = gradient(ctx, 0, horizon, [[0, c['sky-top']], [0.45, c['sky-mid']], [0.8, c['sky-low']], [1, c['sky-horizon']]]);
      ctx.fillRect(0, 0, W, horizon);
      halo(ctx, W / 2, horizon, Math.max(W * 0.42, 320), c.glow, night ? 0.34 : 0.75);
      if (!night) {
        ctx.fillStyle = c.sun;
        ctx.beginPath();
        ctx.arc(W / 2, horizon, Math.max(0, Math.min(W * 0.12, H * 0.17, horizon - boxBottom - 14)), Math.PI, TAU);
        ctx.fill();
      }
      // Two ranges of hills, open in the middle of the bay.
      const range = (color, height, seed) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, horizon);
        for (let x = 0; x <= W + 8; x += 8) {
          const edge = Math.abs(x / W - 0.5) * 2;
          const open = clamp((edge - 0.3) / 0.7);
          const wave = 0.62 + 0.24 * Math.sin(x * 0.0061 + seed) + 0.14 * Math.sin(x * 0.0147 + seed * 2.3);
          ctx.lineTo(x, horizon - height * wave * open * open * (3 - 2 * open));
        }
        ctx.lineTo(W + 8, horizon);
        ctx.fill();
      };
      range(c['hill-far'], H * 0.13, 1.2);
      range(c['hill-near'], H * 0.07, 4.1);
      ctx.fillStyle = gradient(ctx, horizon, H, [[0, c['water-top']], [1, c['water-bottom']]]);
      ctx.fillRect(0, horizon, W, H - horizon);
      // Glow reflected in the water.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizon, W, H - horizon);
      ctx.clip();
      ctx.translate(W / 2, horizon);
      ctx.scale(1, 0.42);
      halo(ctx, 0, 0, Math.max(W * 0.3, 260), c.glow, night ? 0.3 : 0.7);
      ctx.restore();
    }

    // Shell kinds: 0 peony (round), 1 willow (long, falling gold), 2 ring around a small peony.
    function burst(x, y, kind, age = 0) {
      const scale = Math.max(0.62, Math.min(1.25, Math.min(W, H * 1.5) / 1200));
      const count = [84, 60, 92][kind];
      const power = [215, 180, 200][kind] * scale * random(0.85, 1.15);
      const tilt = random(0.35, 0.8);
      const turn = random(0, TAU);
      const sparks = Array.from({ length: count }, (_, i) => {
        const angle = i * 2.39996; // Golden angle: even spread without visible rows.
        if (kind === 2 && i % 2) {
          const a = (i / count) * TAU;
          const px = Math.cos(a);
          const py = Math.sin(a) * tilt;
          return { vx: (px * Math.cos(turn) - py * Math.sin(turn)) * power, vy: (px * Math.sin(turn) + py * Math.cos(turn)) * power };
        }
        // Points on a sphere, seen from the side.
        const z = 1 - (2 * (i + 0.5)) / count;
        const r = Math.sqrt(1 - z * z) * power * random(0.92, 1.05) * (kind === 2 ? 0.5 : 1);
        return { vx: Math.cos(angle) * r, vy: Math.sin(angle) * r };
      });
      const palette = kind === 1 ? c['spark-1'] : c[`spark-${1 + Math.floor(random(0, 4))}`];
      return {
        x, y, kind, age, sparks, color: palette, core: c[`spark-${kind === 1 ? 1 : 2}`],
        life: [2.5, 3.6, 2.3][kind], drag: [1.7, 1.35, 1.8][kind], fall: [15, 24, 13][kind] * scale, trail: [0.3, 0.8, 0.2][kind], radius: power,
      };
    }
    function launch() {
      // Alternate sides, keeping the brightest part of a burst off the search box.
      side = -side;
      const x = W / 2 + side * W * random(0.24, 0.43);
      return { rise: 0, climb: random(1, 1.25), x, x0: x - side * random(10, 50), y: H * random(0.14, 0.42), kind: [0, 1, 0, 2][Math.floor(random(0, 4))] };
    }

    // One pass over a shell's sparks per trail section, from tail to head.
    function drawShell(ctx, shell, strength) {
      const { age, life, drag, fall, trail } = shell;
      const fade = clamp((life - age) / (life * 0.6));
      const alpha = strength * fade * fade * (3 - 2 * fade);
      if (alpha < 0.01) return;
      const reach = t => (1 - Math.exp(-drag * t)) / drag;
      const SECTIONS = 4;
      ctx.strokeStyle = `rgb(${shell.color})`;
      for (let s = 0; s < SECTIONS; s++) {
        const t0 = Math.max(0, age - trail * (1 - s / SECTIONS));
        const t1 = Math.max(0, age - trail * (1 - (s + 1) / SECTIONS));
        const r0 = reach(t0);
        const r1 = reach(t1);
        const f0 = fall * t0 * t0;
        const f1 = fall * t1 * t1;
        ctx.beginPath();
        for (const { vx, vy } of shell.sparks) {
          ctx.moveTo(shell.x + vx * r0, shell.y + vy * r0 + f0);
          ctx.lineTo(shell.x + vx * r1, shell.y + vy * r1 + f1);
        }
        const head = (s + 1) / SECTIONS;
        ctx.globalAlpha = alpha * head * head;
        ctx.lineWidth = 0.6 + head * 1.1;
        ctx.stroke();
        if (night && s === SECTIONS - 1) {
          ctx.globalAlpha = alpha * 0.16;
          ctx.lineWidth = 6;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      const flash = clamp(1 - age / 0.7);
      if (flash > 0) halo(ctx, shell.x, shell.y, shell.radius * 0.8, shell.core, strength * (night ? 0.5 : 0.2) * flash * flash);
    }
    function drawRocket(ctx, rocket, strength) {
      const p = clamp(rocket.rise / rocket.climb);
      const place = q => {
        const e = 1 - (1 - q) ** 2;
        return [rocket.x0 + (rocket.x - rocket.x0) * q, horizon + (rocket.y - horizon) * e];
      };
      ctx.strokeStyle = `rgb(${c['spark-1']})`;
      for (let s = 0; s < 5; s++) {
        ctx.beginPath();
        ctx.moveTo(...place(Math.max(0, p - 0.2 * (1 - s / 5))));
        ctx.lineTo(...place(Math.max(0, p - 0.2 * (1 - (s + 1) / 5))));
        ctx.globalAlpha = strength * 0.7 * ((s + 1) / 5) ** 2 * clamp((1 - p) * 6);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function drawFireworks(ctx) {
      for (const shell of shells) {
        if (shell.sparks) drawShell(ctx, shell, 1);
        else drawRocket(ctx, shell, 1);
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizon, W, H - horizon);
      ctx.clip();
      ctx.translate(0, horizon);
      ctx.scale(1, -0.3);
      ctx.translate(0, -horizon);
      for (const shell of shells) if (shell.sparks) drawShell(ctx, shell, 0.3);
      ctx.restore();
    }

    // The year is written while the search box unrolls.
    const written = SearcherSkins.opening();
    function drawYear(ctx, t) {
      if (!year) return;
      const { x, y, size } = year;
      const part = written();
      if (part <= 0) return;
      const paint = strength => {
        // A soft shine crosses the year every nine seconds.
        const shine = still.matches ? -9 : ((clock + 5) % 9) / 9 * 10 - 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        YEAR.forEach((digit, i) => {
          ctx.save();
          const left = i * (DIGIT_WIDTH + DIGIT_GAP);
          ctx.translate(left, 0);
          const fill = ctx.createLinearGradient(-left, 0, YEAR_WIDTH - left, 0.5);
          fill.addColorStop(0, c['year-a']);
          fill.addColorStop(1, c['year-b']);
          ctx.strokeStyle = fill;
          if (part < 1) ctx.setLineDash([part * LENGTHS[digit], 9]);
          for (const [width, alpha] of night ? [[0.34, 0.05], [0.2, 0.09], [0.075, 1]] : [[0.075, 1]]) {
            ctx.globalAlpha = alpha * strength;
            ctx.lineWidth = width;
            ctx.stroke(DIGITS[digit]);
          }
          if (Math.abs(shine - left - 0.31) < 1.2) {
            const gleam = ctx.createLinearGradient(shine - left - 0.7, 0, shine - left + 0.7, 0.4);
            gleam.addColorStop(0, `rgb(${c['year-shine']} / 0)`);
            gleam.addColorStop(0.5, `rgb(${c['year-shine']})`);
            gleam.addColorStop(1, `rgb(${c['year-shine']} / 0)`);
            ctx.strokeStyle = gleam;
            ctx.stroke(DIGITS[digit]);
          }
          ctx.restore();
        });
      };
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      paint(1);
      ctx.restore();
      // Reflection, cut into slices that sway with the water.
      const depth = H - horizon;
      const slice = 3;
      const squash = 0.6;
      for (let d = 0; d < Math.min(depth, size * squash + 12); d += slice) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, horizon + d, W, slice);
        ctx.clip();
        ctx.translate(x + Math.sin(d * 0.32 - t * 1.5) * (0.4 + d * 0.022), horizon + (horizon - y) * squash);
        ctx.scale(size, -size * squash);
        paint(0.42 * (1 - d / (size * squash + 12)));
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    function drawGlints(ctx, t) {
      ctx.strokeStyle = c.glint;
      ctx.lineCap = 'round';
      const depth = H - horizon;
      for (const glint of glints) {
        const x = W / 2 + glint.offset * W * (0.12 + glint.depth * 0.2) + Math.sin(t * 0.3 + glint.phase) * 6;
        const y = horizon + 3 + glint.depth * (depth - 6);
        const length = glint.length * (0.75 + 0.25 * Math.sin(t * glint.rate + glint.phase));
        ctx.globalAlpha = 0.34 * (0.5 + 0.5 * Math.sin(t * glint.rate + glint.phase * 2)) * (1 - Math.abs(glint.offset) * 0.6);
        ctx.lineWidth = 0.8 + glint.depth;
        ctx.beginPath();
        ctx.moveTo(x - length / 2, y);
        ctx.lineTo(x + length / 2, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function advance(dt) {
      clock += dt;
      if (!dt) return;
      nextShell -= dt;
      if (nextShell <= 0) {
        shells.push(launch());
        // Two quick shells to open, then an easy pace.
        nextShell = clock < 1.2 ? 0.55 : random(1.7, 3.4);
      }
      shells = shells.flatMap(shell => {
        if (shell.sparks) {
          shell.age += dt;
          return shell.age < shell.life ? [shell] : [];
        }
        shell.rise += dt;
        return shell.rise < shell.climb ? [shell] : [burst(shell.x, shell.y, shell.kind)];
      });
    }

    return SearcherSkins.canvasLayer({
      fps: 75, // Every frame at 60 Hz, every second one at 120 Hz.
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        advance(dt);
        if (!backdrop) paintBackdrop();
        ctx.drawImage(backdrop, 0, 0, W, H);
        if (night) {
          ctx.fillStyle = '#fff';
          for (const star of stars) {
            ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * star.rate + star.phase);
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.r, 0, TAU);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'lighter';
        }
        drawFireworks(ctx);
        ctx.globalCompositeOperation = 'source-over';
        drawGlints(ctx, t);
        drawYear(ctx, t);
      },
    });
  },
});
