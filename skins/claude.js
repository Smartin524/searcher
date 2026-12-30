"use strict";

// Claude: a person with a pencil behind the ear has picked an idea and holds it up to take it
// in, the way you hold a dandelion. The idea is the Claude spark, the only one in the picture.
//
// The drawing follows Anthropic's editorial illustrations: flat paper, cut with scissors and
// laid down without matching the drawing, and a few blunt ink lines on top.
// The paper and the finished ink are cached; per frame only the stem and the spark are drawn.
SearcherSkins.define('claude', {
  mount() {
    const TAU = Math.PI * 2;
    // Outline of icons/claude.png, traced so that it stays sharp when large.
    const SPARK = new Path2D('M355 55l-31 40-4 10 2 20 10 40 95 160 83 150-5 9-10-4-110-82-150-116-20-11-40-2-10 3-21 23-6' +
      ' 10 4 40 11 20 12 13 110 79 220 146 16 12 6 10-12 5-30-2-40-6-100-8-110-6-150-11-10 3-10 8-7' +
      ' 7-1 10 3 10 15 21 10 9 20 5 130 8 230 6 50 3 11 8-5 10-6 5-220 122-100 69-13 14-2 30 4 10 2' +
      '1 16 50-4 20-10 280-185 20-8-3 11-51 60-179 230-20 30-3 30 16 13 20 8 20-8 10-10 84-93 166-2' +
      '26 8 6-10 50-15 100-45 210 12 28 8 12 22 16 10 1 30-12 14-15 2-10 31-340 3-11 10 1 58 100 59' +
      ' 90 73 101 10 4 20 3 30-8 9-10 4-10-7-50-4-10-134-200 2-2 10-3 133 115 97 74 20 10 10-2 14-2' +
      '2-4-19-5-11-218-200-52-50 5-10 330 79 20-5 44-24 4-20-2-10-15-20-31-24-20-9-140-11-120-1-50-' +
      '4-10-3-1-8 11-4 30-4 140-34 80-15 90-22 20-8 11-23 3-10-2-20-22-14-20-8-170 28-120 28-20 3-1' +
      '0-7 28-50 19-30 147-190 19-60-33-50-10-6-40-1-10 3-20 17-81 87-134 170-5 6-10 2-4-8 6-20 15-' +
      '90 25-120 15-110-2-10-15-22-10-10-20-9-20 8-17 13-8 10-8 20-9 30-31 340-7 12-13-32-5-20-102-' +
      '200-76-170-24-23-50-5z');
    const SPARK_SIZE = 1280;

    // The drawing is in units of 1/820 page height, with the search box's left edge at x = 440.
    // The scissor cut: long easy curves, and a corner wherever the scissors were turned.
    const PAPER = new Path2D('M-700 236C-420 176-180 140 14 150C104 155 178 172 212 226L222 262C214 330 198 392 202 462' +
      'C206 540 232 604 292 650L318 664C400 700 494 694 566 738L590 760C634 812 648 890 650 1000H-700Z');
    // The pencil is a second scrap of paper, and the ear covers it.
    const EAR = new Path2D('M88 352L90 326L70 304L42 304L24 328L26 364L40 394L90 390Z');
    const PENCIL = new Path2D('M-196 414L-184 440L108 288L150 246L92 260Z');
    // Ink lines: [x, y, weight], in the order and direction they are drawn. `from` and `to`
    // are the part of the opening in which the pen makes them; `dry` are the stretches, as
    // shares of the line, where the brush runs out and splits.
    const HEAD = {
      width: 15, seed: 3, from: 0, to: 0.72, start: 0.3, dry: [[0.41, 0.49], [0.86, 0.95]], // The back of the head is usually off the page.
      points: [
        [-130, 900, 1.1], [-124, 760, 1.05], [-132, 640, 0.9], [-160, 530, 0.8], [-166, 390, 0.75], [-126, 260, 0.7],
        [-42, 160, 0.75], [58, 98, 0.95], [150, 104, 1.15], [214, 154, 1], [240, 218, 0.8], [246, 258, 0.75],
        [266, 296, 0.95], [298, 344, 1.2], [302, 366, 1.15], [286, 382, 0.85], [266, 390, 0.7], [265, 407, 0.75],
        [278, 424, 1], [277, 438, 0.85], [264, 446, 0.6], [276, 458, 0.9], [274, 472, 0.95], [258, 484, 0.7],
        [260, 500, 0.8], [272, 524, 1.05], [262, 556, 1.25], [226, 576, 1.2], [180, 580, 0.95], [148, 594, 0.85],
        [132, 624, 0.95], [132, 690, 1.05], [148, 770, 0.95], [152, 900, 1],
      ],
    };
    // A `detail` is left out when the search box covers the face, or it would be a loose scrap.
    const FACE = [
      { // Closed eye.
        width: 12, seed: 9, from: 0.5, to: 0.68,
        points: [[164, 288, 0.6], [178, 304, 1], [200, 311, 1.15], [222, 304, 0.75]],
      },
      { // Corner of the mouth.
        detail: true, width: 9, seed: 15, from: 0.6, to: 0.74,
        points: [[262, 446, 0.9], [244, 446, 1], [228, 436, 0.7]],
      },
      { // Ear.
        width: 12, seed: 27, from: 0.42, to: 0.7,
        points: [[88, 352, 0.7], [90, 326, 0.95], [70, 304, 1.1], [42, 304, 1], [24, 328, 0.8], [26, 364, 0.85],
          [40, 394, 1], [52, 418, 1.1], [72, 420, 1], [82, 400, 0.7]],
      },
      { // The fold inside it.
        width: 9, seed: 31, from: 0.62, to: 0.76,
        points: [[68, 336, 0.7], [50, 342, 1], [52, 366, 0.9], [62, 382, 0.65]],
      },
      { // Pencil: round the point and back, not quite closed.
        detail: true, width: 9, seed: 39, from: 0.55, to: 0.9, dry: [[0.12, 0.36]],
        points: [[-198, 414, 0.9], [-60, 340, 1], [88, 261, 0.95], [122, 251, 0.8], [156, 242, 1.05], [134, 268, 0.8],
          [108, 291, 0.9], [96, 298, 1]],
      },
      { detail: true, width: 8, seed: 41, from: 0.8, to: 0.92, points: [[90, 258, 0.8], [98, 274, 1], [110, 290, 0.8]] },
    ];
    // The hand is one line, from the wrist round every finger and back.
    const HAND = [
      {
        width: 13, seed: 21, from: 0.3, to: 0.96, dry: [[0.03, 0.1], [0.9, 0.98]],
        points: [
          [342, 920, 1.1], [340, 860, 1], [326, 812, 0.85], [328, 772, 0.85], [350, 728, 0.95], [374, 694, 1],
          [392, 684, 1.05], [402, 698, 0.95], [396, 728, 0.8], [394, 762, 0.9], [408, 782, 1.1], [426, 768, 0.95], // Thumb.
          [437, 740, 0.8], [438, 718, 0.75], [425, 703, 0.85], [402, 692, 1], [410, 674, 0.9], [436, 654, 0.85],
          [462, 652, 1], [478, 676, 1], [484, 712, 0.8], [490, 732, 0.95], // Index finger, bent to meet the thumb.
          [500, 712, 0.8], [510, 660, 0.85], [524, 622, 1], [542, 616, 1.1], [550, 636, 0.95], [542, 684, 0.8],
          [534, 734, 0.85], [542, 746, 1], // Middle.
          [556, 724, 0.8], [578, 680, 0.85], [598, 656, 1], [615, 660, 1.1], [614, 684, 0.9], [592, 730, 0.8],
          [572, 770, 0.85], [578, 782, 1], // Ring.
          [600, 764, 0.8], [630, 736, 0.9], [650, 730, 1.05], [656, 746, 1], [636, 778, 0.85], [600, 822, 0.95],
          [566, 862, 1.05], [548, 920, 1.1], // Little finger, heel of the hand.
        ],
      },
      { width: 10, seed: 63, from: 0.6, to: 0.72, points: [[405, 708, 0.7], [412, 752, 0.9], [424, 806, 1.15]] }, // End of the stem.
    ];
    // The stem swings from the pinch of finger and thumb; the spark sits at its top.
    const PINCH = [400, 682];
    const TOP = [366, 212];
    const RADIUS = 70;
    const STEM = {
      width: 10, seed: 83, dry: [[0.3, 0.46]],
      points: [[...PINCH, 0.8], [403, 560, 0.85], [398, 430, 1], [384, 310, 0.85], [...TOP, 0.9]],
    };

    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const opened = SearcherSkins.opening();
    const clamp = value => Math.max(0, Math.min(1, value));
    const glide = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
    const part = (value, from, to) => glide((value - from) / (to - from));
    const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

    let W = 0;
    let H = 0;
    let place = {};          // { s, x, whole } scale, left edge, and whether the face is in view.
    let c = {};
    let sheet = null;        // Finished paper and ink.
    let clock = 0;

    // Walks a smooth curve through the points in even steps and gives each step the width a
    // brush leaves: heavier and lighter by plan, uneven by hand, split where it runs dry.
    function inkLine({ points, width, seed, dry = [] }) {
      const rnd = seeded(seed * 7919);
      const at = i => points[Math.max(0, Math.min(points.length - 1, i))];
      const line = [];
      let left = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        const steps = Math.max(2, Math.ceil(Math.hypot(d[0] - b[0], d[1] - b[1]) / 1.5));
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const spline = n => 0.5 * (2 * b[n] + (d[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * d[n] - e[n]) * t * t +
            (3 * b[n] - a[n] - 3 * d[n] + e[n]) * t * t * t);
          const x = spline(0);
          const y = spline(1);
          const last = line.at(-1);
          if (last && Math.hypot(x - last.x, y - last.y) < 3) continue;
          line.push({ x, y, w: b[2] + (d[2] - b[2]) * t * t * (3 - 2 * t) });
        }
      }
      // Both edges wander on their own, turning every few steps.
      let edges = [0, 0];
      let next = [0, 0];
      let span = 1;
      line.forEach((p, i) => {
        const before = line[Math.max(0, i - 1)];
        const after = line[Math.min(line.length - 1, i + 1)];
        const angle = Math.atan2(after.y - before.y, after.x - before.x);
        if (left <= 0) {
          edges = next;
          next = [(rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2];
          span = left = 6 + Math.floor(rnd() * 9);
        }
        const t = glide(1 - left-- / span);
        p.nx = -Math.sin(angle);
        p.ny = Math.cos(angle);
        p.a = width * p.w * (0.5 + edges[0] + (next[0] - edges[0]) * t);
        p.b = width * p.w * (0.5 + edges[1] + (next[1] - edges[1]) * t);
      });
      // A dry stretch is two or three hair-thin gaps between the bristles, each with its own ends.
      for (const [from, to] of dry) {
        for (let n = 0; n < 3; n++) {
          const side = (n - 1) * 0.42 + (rnd() - 0.5) * 0.16;
          const first = Math.round((from + (to - from) * rnd() * 0.45) * line.length);
          const last = Math.round((to - (to - from) * rnd() * 0.45) * line.length);
          const thin = 0.05 + rnd() * 0.05;
          for (let i = first; i <= last && i < line.length; i++) {
            const open = Math.sin((i - first) / (last - first) * Math.PI) ** 0.6 * (0.6 + rnd() * 0.4);
            (line[i].gaps ??= []).push({ n, at: side, half: thin * open });
          }
        }
      }
      return line;
    }

    // Adds the first `share` of a line to the path. Each step is its own piece, all wound the
    // same way, so a line may cross itself.
    function trace(path, line, share) {
      const end = Math.floor(share * (line.length - 1));
      const band = (p, q, pa, pb, qa, qb) => {
        path.moveTo(p.x + p.nx * pb, p.y + p.ny * pb);
        path.lineTo(q.x + q.nx * qb, q.y + q.ny * qb);
        path.lineTo(q.x + q.nx * qa, q.y + q.ny * qa);
        path.lineTo(p.x + p.nx * pa, p.y + p.ny * pa);
        path.closePath();
      };
      for (let i = 0; i <= end; i++) {
        const p = line[i];
        const q = line[i + 1];
        if (!p.gaps) {
          const r = (p.a + p.b) / 2;
          const off = (p.a - p.b) / 2;
          path.moveTo(p.x + p.nx * off + r, p.y + p.ny * off);
          path.arc(p.x + p.nx * off, p.y + p.ny * off, r, 0, TAU);
        }
        if (i === end) break;
        let pa = -p.b;
        let qa = -q.b;
        // Gaps run from one edge of the line to the other; one that starts or stops here is closed.
        for (const gap of p.gaps ?? []) {
          const other = q.gaps?.find(item => item.n === gap.n);
          const half = other?.half ?? 0;
          const wide = p.a + p.b;
          const wideQ = q.a + q.b;
          band(p, q, (gap.at - gap.half) * wide / 2, pa, (gap.at - half) * wideQ / 2, qa);
          pa = (gap.at + gap.half) * wide / 2;
          qa = (gap.at + half) * wideQ / 2;
        }
        band(p, q, p.a, pa, q.a, qa);
      }
    }

    const strokes = [HEAD, ...FACE, ...HAND].map(stroke => ({ ...stroke, line: inkLine(stroke) }));
    const stem = inkLine(STEM);

    function layout(width, height) {
      W = width;
      H = height;
      sheet = null;
      const box = SearcherSkins.searchBox();
      const s = H / 820;
      // On a wide page the person moves in from the edge, towards the box.
      // On a narrow one they lean out of it, so that the spark clears the shortcuts.
      const shortcuts = (box.left + box.right) / 2 - 134;
      const x = Math.min(Math.max(0, (box.left - 440 * s) * 0.55), shortcuts - 14 - 440 * s);
      place = { s, x, whole: x + 300 * s < box.left };
    }

    // Paper and ink, as far as the opening has got.
    function paint(ctx, open) {
      const { s, x, whole } = place;
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(s, s);
      // The sheet is slid in from the corner.
      const slide = (1 - clamp(open / 0.75)) ** 3;
      ctx.save();
      ctx.translate(-420 * slide, 160 * slide);
      ctx.fillStyle = c.paper;
      ctx.fill(PAPER);
      ctx.restore();
      const tuck = 1 - part(open, 0.4, 0.75);
      if (whole && tuck < 1) {
        ctx.save();
        ctx.translate(-380 * tuck, 200 * tuck); // Along its own length.
        ctx.fillStyle = c.pencil;
        ctx.fill(PENCIL);
        ctx.restore();
        ctx.fillStyle = c.paper;
        ctx.fill(EAR);
      }
      const ink = new Path2D();
      for (const { line, detail, start = 0, from, to } of strokes) {
        if (detail && !whole) continue;
        const drawn = part(open, from, to);
        if (drawn) trace(ink, line, start + (1 - start) * drawn);
      }
      ctx.fillStyle = c.ink;
      ctx.fill(ink);
      ctx.restore();
    }

    function cache() {
      const ratio = devicePixelRatio || 1;
      sheet = document.createElement('canvas');
      // The drawing ends at the little finger; the rest of the page is empty.
      sheet.width = Math.ceil(Math.min(W, place.x + 690 * place.s) * ratio);
      sheet.height = Math.round(H * ratio);
      const ctx = sheet.getContext('2d');
      ctx.scale(ratio, ratio);
      paint(ctx, 1);
    }

    function flower(ctx, open) {
      const { s, x } = place;
      const grow = part(open, 0.5, 0.86);
      if (!grow) return;
      const idle = still.matches ? 0 : 1;
      // Two slow swings that never line up; the spark follows a little late.
      const lean = idle * (Math.sin(clock * 0.62) * 7 + Math.sin(clock * 0.27 + 1) * 5);
      const late = idle * (Math.sin(clock * 0.62 - 0.6) * 0.035 + Math.sin(clock * 0.27 + 0.6) * 0.03);
      const breath = 1 + idle * 0.035 * Math.sin(clock * 1.15);
      const top = [TOP[0] + lean, TOP[1] + Math.abs(lean) * 0.04];
      const bent = stem.map(p => {
        const up = Math.max(0, (PINCH[1] - p.y) / (PINCH[1] - TOP[1]));
        return { ...p, x: p.x + lean * up * up };
      });
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(s, s);
      const ink = new Path2D();
      trace(ink, bent, grow);
      ctx.fillStyle = c.ink;
      ctx.fill(ink);
      const bloom = part(open, 0.76, 1);
      if (bloom) {
        const size = RADIUS * 2 / SPARK_SIZE * breath * bloom;
        ctx.translate(top[0], top[1]);
        ctx.rotate(late - (1 - bloom) * 0.9);
        ctx.scale(size, size);
        ctx.translate(-SPARK_SIZE / 2, -SPARK_SIZE / 2);
        ctx.fillStyle = c.spark;
        ctx.fill(SPARK);
      }
      ctx.restore();
    }

    return SearcherSkins.canvasLayer({
      fps: 30,
      resize: layout,
      colors() {
        c = Object.fromEntries(['paper', 'pencil', 'ink', 'spark'].map(name => [name, SearcherSkins.cssVar(`--sk-${name}`)]));
        sheet = null;
      },
      draw(ctx, time, dt) {
        clock += dt;
        // Undo most of the opening's easing: a pen needs an even pace, and has its own here.
        const open = 1 - (1 - opened()) ** 0.36;
        if (open < 1) paint(ctx, open);
        else {
          if (!sheet) cache();
          const ratio = devicePixelRatio || 1;
          ctx.drawImage(sheet, 0, 0, sheet.width / ratio, sheet.height / ratio);
        }
        flower(ctx, open);
      },
    });
  },
});
