"use strict";

// Christmas: a fine-grained pixel-art winter scene. Snow-capped mountains and pine
// woods, a cottage, decorated trees, a snowman and street lamps, with Santa's
// sleigh crossing the sky now and then and snow falling in front.
//
// Everything sits on a grid of G-pixel squares, so the art stays sharp. What never
// moves is painted once into two cached layers (behind and in front of Santa);
// only lights, smoke, stars, Santa and snow are drawn every frame.
SearcherSkins.define('christmas', {
  mount() {
    const FPS = 30;
    const G = 2;              // One art pixel, in CSS pixels.
    // Sprites face right, one character per art pixel; '.' is empty.
    const SLEIGH = [
      '...............ww.........................',
      '...............wwrrrr.....................',
      '................rrrrrrr...................',
      '.................rrrrrrR..................',
      '.................rrrrrrrR.................',
      '.....ttytt......wwwwwwwwwW................',
      '.....yyyyy......wwwwwwwwwW................',
      '.....ttytt.......wkkekkek.................',
      '...pppppppp......wkkkknnk.................',
      '..pppppppppP.....wwwkwwwww................',
      '.ppppppppppP.....wwwwwwwwW................',
      '.pppppppppPP....rrwwwwwwWr................',
      '.pppppppppPP...rrrrwwwwWrrr...............',
      '.pppppppppPP...rrrrrwwWrrrrrrrwmm.........',
      '.pppppppppPP...rRrrrrwrrrrrrrrwmm....SSSS.',
      'S.ppppppppPP...rRRrrrwrrRRRRRR......SS..SS',
      'SS.pppppppPP...xxxxxyyxxxx..........S....S',
      'SSSwwwwwwwwwwwwwwwwwwwwwwwwwww......SS....',
      'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS...SSS....',
      '.LLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLS.....',
      '.SSSSySSSSSSySSSSSSySSSSSSySSSSSSSSS......',
      '..SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS.......',
      '...DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD........',
      '......y........y........y......y.......y..',
      '......y........y........y......y......yy..',
      '.yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy...',
    ];
    const DEER_BODY = [
      '...............a...a....',
      '...............a.a.a..a.',
      '................aa..aa..',
      '.................a.a....',
      '.................aaa....',
      '...............dlllb....',
      '................lllebb..',
      '................bbbbbbn.',
      '................bbbbww..',
      '...............lbbb.....',
      '..w...........lbbbd.....',
      '.ww.lllllllllllhhbd.....',
      '..bllllllllllllbhbd.....',
      '...bbbbbbbbbbbbbhg......',
      '...bbbbbbbbbbbbbhbd.....',
      '...bbbbbbbbbbbbbbbd.....',
      '...dbbbdddddddbbbd......',
    ];
    // Two gallop frames: legs stretched, then gathered.
    const REINDEER = [
      [...DEER_BODY,
        '..bbbdd.......dbbbb.....',
        '.bbb..dd.....dd..bbb....',
        '.bb....dd...dd.....bb...',
        'bb......dd.dd.......bb..',
        'xx......xx.xx........xx.',
      ],
      [...DEER_BODY,
        '...bbbdd......ddbbb.....',
        '....bbbdd....dd.bbb.....',
        '......bbdd..dd..bb......',
        '.......bbdd.dd.bb.......',
        '........xxxx.xxxx.......',
      ],
    ];
    let c = {};
    let ctx = null;
    let W = 0;                // Canvas size in art pixels.
    let H = 0;
    let ground = [];          // Heights in art pixels, one per column.
    let backLayer = null;     // Sky, moon and mountains.
    let frontLayer = null;    // Hills, woods, buildings and ground.
    let unit = G;             // Canvas pixels per art pixel; 1 while painting a layer.
    let ridge = [];           // Top of the mountains, one per column.
    let bulbs = [];           // Animated lights, collected while painting the front layer.
    let glows = [];
    let panes = [];
    let chimney = null;
    let hillNear = [];
    let hillFar = [];
    let flakes = [];
    let stars = [];
    let smoke = [];
    let smokeClock = 0;
    let sparkles = [];
    let gifts = [];
    const moonRadius = 15;
    const moonX = () => Math.round(W * 0.13);
    const moonY = () => Math.round(Math.max(34, H * 0.17));
    let santa = null;
    let santaWait = 3;        // Seconds until the next flight.

    function readColors() {
      backLayer = frontLayer = null;
      const names = ['sky-mid', 'alpine', 'alpine-light', 'alpine-snow', 'alpine-snow-shade', 'sky-top', 'sky-bottom', 'stars', 'star-color', 'moon', 'moon-shade', 'moon-halo',
        'snow', 'hill-far', 'hill', 'ground-top', 'ground', 'ground-shade', 'pine-far', 'pine-near', 'tint',
        'tree-high', 'tree-light', 'tree-dark', 'tree-deep', 'trunk', 'trunk-dark', 'star', 'light-1', 'light-2', 'light-3',
        'red', 'red-dark', 'white', 'skin', 'gold', 'deer-light', 'deer', 'deer-dark', 'antler', 'nose', 'eye',
        'wall-light', 'wall', 'wall-dark', 'roof-light', 'roof', 'roof-dark', 'window', 'window-hot', 'frame', 'door', 'brick', 'brick-dark',
        'smoke', 'snowman', 'snowman-shade', 'carrot', 'sack', 'stick'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--xmas-${name}`)]));
    }
    const lights = () => [c['light-1'], c['light-2'], c['light-3']];
    const at = (list, x) => list[Math.max(0, Math.min(list.length - 1, Math.round(x)))] || 0;
    const groundTop = x => H - at(ground, x);

    // Drawing primitives, in art pixels.
    const dot = (x, y, w = 1, h = 1) => ctx.fillRect(Math.round(x) * unit, Math.round(y) * unit, w * unit, h * unit);
    function paint(color, x, y, w = 1, h = 1) {
      ctx.fillStyle = color;
      dot(x, y, w, h);
    }
    function sprite(rows, colors, left, top, flip = false) {
      left = Math.round(left);
      top = Math.round(top);
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const color = colors[row[x]];
          if (color) paint(color, left + (flip ? row.length - 1 - x : x), top + y);
        }
      });
    }
    function disc(color, cx, cy, radius) {
      ctx.fillStyle = color;
      const r = Math.ceil(radius);
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) if (x * x + y * y < radius * (radius + 0.8)) dot(cx + x, cy + y);
      }
    }

    // Stable noise in 0..1, so textures look the same after every repaint.
    function noise(x, y = 0) {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return n - Math.floor(n);
    }
    // A soft round light, cached per color.
    const glowImages = new Map();
    function glow(color, x, y, radius, alpha) {
      if (!glowImages.has(color)) {
        const image = document.createElement('canvas');
        image.width = image.height = 64;
        const brush = image.getContext('2d');
        const fill = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
        for (const [stop, opacity] of [[0, 'ff'], [0.25, '8c'], [0.55, '33'], [1, '00']]) fill.addColorStop(stop, color + opacity);
        brush.fillStyle = fill;
        brush.fillRect(0, 0, 64, 64);
        glowImages.set(color, image);
      }
      ctx.globalAlpha = alpha;
      ctx.drawImage(glowImages.get(color), (x - radius) * unit, (y - radius) * unit, radius * 2 * unit, radius * 2 * unit);
      ctx.globalAlpha = 1;
    }

    function newFlake(y) {
      const roll = Math.random();
      return {
        x: Math.random() * W,
        y,
        size: roll < 0.03 ? 3 : roll < 0.2 ? 2 : 1, // 3 = a small cross.
        speed: roll < 0.2 ? 14 + Math.random() * 7 : 6 + Math.random() * 6,
        alpha: roll < 0.2 ? 0.95 : 0.4 + Math.random() * 0.45,
        sway: 3 + Math.random() * 7,
        rate: 0.3 + Math.random() * 0.5,
        phase: Math.random() * 6.283,
      };
    }
    function resize(width, height) {
      backLayer = frontLayer = null;
      gifts = [];
      W = Math.ceil(width / G);
      H = Math.ceil(height / G);
      const wave = (base, parts) => Array.from({ length: W + 1 }, (_, x) =>
        Math.round(base + parts.reduce((sum, [amp, freq, shift]) => sum + amp * Math.sin(x * freq + shift), 0)));
      hillFar = wave(H * 0.16, [[13, 0.0075, 0.4], [6, 0.019, 2]]);
      hillNear = wave(H * 0.1, [[9, 0.0105, 2.6], [4, 0.029, 0.7]]);
      ground = wave(17, [[3.5, 0.014, 1.1], [1.5, 0.038, 0.3]]);
      flakes = Array.from({ length: Math.round((width * height) / 6500) }, () => newFlake(Math.random() * H));
      stars = Array.from({ length: Math.round((width * height) / 9000) }, () => ({
        x: Math.round(Math.random() * W),
        y: Math.round(12 + Math.random() * H * 0.55),
        bright: Math.random() < 0.07,
        rate: 0.6 + Math.random() * 1.6,
        phase: Math.random() * 6.283,
      }));
    }

    function paintLayer(paintAll) {
      const layer = document.createElement('canvas');
      layer.width = W;
      layer.height = H;
      const screen = ctx;
      ctx = layer.getContext('2d');
      unit = 1;
      paintAll();
      ctx = screen;
      unit = G;
      return layer;
    }
    function showLayer(layer) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(layer, 0, 0, W * G, H * G);
      ctx.imageSmoothingEnabled = true;
    }

    function paintSky() {
      const sky = ctx.createLinearGradient(0, 0, 0, H * 0.85);
      sky.addColorStop(0, c['sky-top']);
      sky.addColorStop(0.5, c['sky-mid']);
      sky.addColorStop(1, c['sky-bottom']);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      const R = moonRadius;
      const mx = moonX();
      const my = moonY();
      glow(c['moon-halo'], mx + 0.5, my + 0.5, R * 4, Number(c.stars) ? 0.32 : 0.75);
      disc(c.moon, mx, my, R);
      if (!Number(c.stars)) return;
      const craters = [[-6, -5, 3], [4, 3, 4], [5, -7, 2], [-4, 7, 2.4], [-9, 2, 1.6], [0, -1, 1.3]];
      for (let y = -R; y <= R; y++) {
        for (let x = -R; x <= R; x++) {
          if (x * x + y * y >= R * (R + 0.8)) continue;
          const edge = Math.hypot(x + 5, y + 5) - R;
          // Checkered pixels soften the edge of the shadow.
          const shaded = edge > 1.5 || (edge > -0.5 && (x + y) % 2 === 0) ||
            craters.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) < r);
          if (shaded) paint(c['moon-shade'], mx + x, my + y);
        }
      }
    }

    // Peaks lit from the left, with snow caps that run down the ribs.
    function paintMountains() {
      const peaks = [];
      for (let x = -20, i = 0; x < W + 60; i++) {
        peaks.push({ x, top: H * (0.62 + 0.1 * noise(i, 3) + (i % 2 ? 0.055 : 0)), slope: 0.5 + 0.22 * noise(i, 7) });
        x += 48 + 46 * noise(i, 11);
      }
      // Far (taller) peaks first, so nearer ones overlap them along a natural slope.
      peaks.sort((a, b) => a.top - b.top);
      ridge = Array(W + 1).fill(H);
      for (const peak of peaks) {
        for (let x = 0; x <= W; x++) {
          const top = Math.round(peak.top + Math.abs(x - peak.x) * peak.slope + 3 * noise(Math.floor(x / 4), peak.x) + noise(x, 5));
          if (top > H * 0.88) continue;
          ridge[x] = Math.min(ridge[x], top);
          const cap = H * 0.045 + 5 * Math.sin(x * 0.55) + 6 * noise(Math.floor(x / 3), 9);
          for (let y = top; y < H * 0.88; y++) {
            const depth = y - peak.top;
            const lit = x < peak.x + depth * 0.3 + (noise(Math.floor(y / 5), peak.x) - 0.5) * Math.min(12, depth * 0.4);
            const snow = depth < cap || y - top < 1;
            paint(c[snow ? (lit ? 'alpine-snow' : 'alpine-snow-shade') : lit ? 'alpine-light' : 'alpine'], x, y);
          }
        }
      }
      // Mist gathers at the foot of the range.
      const mist = ctx.createLinearGradient(0, H * 0.7, 0, H * 0.86);
      mist.addColorStop(0, c['hill-far'] + '00');
      mist.addColorStop(1, c['hill-far'] + 'd9');
      ctx.fillStyle = mist;
      ctx.fillRect(0, Math.round(H * 0.7), W, H);
    }

    function drawStars(t) {
      const alpha = Number(c.stars) || 0;
      if (!alpha) return;
      ctx.fillStyle = c['star-color'];
      for (const star of stars) {
        if (star.y >= ridge[star.x] - 2 || Math.hypot(star.x - moonX(), star.y - moonY()) < moonRadius + 4) continue;
        const shine = 0.5 + 0.5 * Math.sin(t * star.rate + star.phase);
        ctx.globalAlpha = alpha * (0.3 + 0.7 * shine);
        dot(star.x, star.y);
        if (star.bright) {
          ctx.globalAlpha *= 0.5;
          dot(star.x - 1, star.y, 3, 1);
          dot(star.x, star.y - 1, 1, 3);
        }
      }
      ctx.globalAlpha = 1;
    }

    function drawSanta(t, dt) {
      if (!santa) {
        santaWait -= dt;
        if (santaWait > 0) return;
        const dir = Math.random() < 0.5 ? 1 : -1;
        const deerWidth = REINDEER[0][0].length;
        const span = SLEIGH[0].length + 6 + 3 * (deerWidth + 3);
        santa = { dir, span, deerWidth, dropIn: 0.4, x: dir > 0 ? -span - 6 : W + 6 };
      }
      santa.x += santa.dir * 42 * dt;
      if (santa.dir > 0 ? santa.x > W + 12 : santa.x < -santa.span - 12) {
        santa = null;
        santaWait = 18 + Math.random() * 20;
        return;
      }
      const flip = santa.dir < 0;
      // Lay out facing right, then mirror the whole team when flying left.
      const place = (localX, spriteWidth) => santa.x + (flip ? santa.span - localX - spriteWidth : localX);
      const sleighWidth = SLEIGH[0].length;
      // A level lane below the disc keeps even the antlers clear in both directions.
      const flightY = moonY() + moonRadius + 7;
      const sleighY = Math.round(flightY + Math.sin(t * 1.1) * 0.65);
      const deer = [0, 1, 2].map(i => ({
        i,
        x: Math.round(place(sleighWidth + 6 + i * (santa.deerWidth + 3), santa.deerWidth)),
        y: Math.round(flightY - 1 + Math.sin(t * 2.2 + i * 1.3) * 1.2),
      }));
      const parcelX = place(sleighWidth / 2, 0);
      if (dt && parcelX > 7 && parcelX < W - 7) {
        santa.dropIn -= dt;
        if (santa.dropIn <= 0) {
          gifts.push({ x: parcelX, y: sleighY + SLEIGH.length, vx: santa.dir * 16,
            vy: 3, angle: 0, grounded: false, rest: 0, color: Math.random() < 0.5 ? 'red' : 'tree-light' });
          santa.dropIn = 1.8 + Math.random() * 0.8;
        }
      }
      // Stardust trail from the back of the sleigh.
      if (dt) {
        for (let k = 0; k < 2; k++) {
          sparkles.push({ x: place(0, 0) + (flip ? 1 : -1) * Math.random() * 3, y: sleighY + 18 + Math.random() * 8, life: 1 });
        }
      }
      // Reins run from Santa's mitten through each collar, sagging a little between them.
      ctx.fillStyle = c.gold;
      let from = [place(32, 1), sleighY + 13];
      for (const d of deer) {
        const to = [d.x + (flip ? santa.deerWidth - 17 : 16), d.y + 12];
        const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
        for (let s = 0; s <= steps; s++) {
          const q = s / steps;
          dot(from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q + 8 * q * (1 - q));
        }
        from = to;
      }
      for (const d of deer) {
        const frame = REINDEER[Math.floor(t * 6 + d.i) % 2];
        // The lead reindeer's red nose glows.
        const lead = d.i === 2;
        sprite(frame, { a: c.antler, l: c['deer-light'], b: c.deer, d: c['deer-dark'], w: c.white, e: c.eye, x: c.eye,
          n: lead ? c.nose : c.eye, h: c.red, g: c.gold }, d.x, d.y, flip);
        if (lead) glow(c.nose, d.x + (flip ? santa.deerWidth - 22.5 : 22.5), d.y + 7.5, 7, 0.45 + 0.25 * Math.sin(t * 4));
      }
      sprite(SLEIGH, { w: c.white, W: c['snowman-shade'], r: c.red, R: c['red-dark'], k: c.skin, n: c['roof-light'], e: c.eye, x: c.eye,
        m: c['tree-light'], p: c.sack, P: c['trunk-dark'], t: c['tree-light'], y: c.gold,
        L: c['roof-light'], S: c.roof, D: c['roof-dark'] }, place(0, sleighWidth), sleighY, flip);
    }
    function stepGift(gift, dt) {
      if (gift.grounded) {
        const slope = (groundTop(gift.x + 4) - groundTop(gift.x - 4)) / 8;
        gift.vx += 26 * slope * dt;
        // Snow slows the box, even on the gentle inclines of this scene.
        gift.vx = Math.sign(gift.vx) * Math.max(0, Math.abs(gift.vx) - 8 * dt);
      } else {
        gift.vy += 26 * dt;
        gift.y += gift.vy * dt;
      }
      gift.x += gift.vx * dt;
      gift.angle += gift.vx * dt / (gift.grounded ? 3.5 : 18);
      if (gift.grounded && gift.vx === 0) {
        const flat = Math.round(gift.angle / (Math.PI / 2)) * Math.PI / 2;
        gift.angle += (flat - gift.angle) * (1 - Math.exp(-7 * dt));
        gift.rest += dt;
      }
      const extent = 3.5 * Math.abs(Math.sin(gift.angle)) + 2.5 * Math.abs(Math.cos(gift.angle));
      const floor = groundTop(gift.x) - extent;
      if (gift.grounded || gift.y >= floor) {
        gift.y = floor;
        if (!gift.grounded && gift.vy > 12) {
          gift.vy *= -0.24;
          gift.vx *= 0.9;
        } else {
          gift.grounded = true;
          gift.vy = 0;
        }
      }
    }

    function drawGifts(dt) {
      // Small time steps keep collisions stable after a delayed animation frame.
      const steps = Math.ceil(dt * 60);
      for (const gift of gifts) {
        for (let i = 0; i < steps; i++) stepGift(gift, dt / steps);
        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0, 6 - gift.rest));
        ctx.translate(gift.x * G, gift.y * G);
        ctx.rotate(gift.angle);
        ctx.translate(-3.5 * G, -2.5 * G);
        paint(c[gift.color], 0, 0, 7, 5);
        paint(c.gold, 3, 0, 1, 5);
        paint(c.gold, 0, 1, 7);
        paint(c.gold, 1, -1, 2);
        paint(c.gold, 4, -1, 2);
        ctx.restore();
      }
      gifts = gifts.filter(gift => gift.rest < 6 && gift.x > -6 && gift.x < W + 6);
    }

    // A small pine silhouette with snow on its left side.
    function paintPine(color, x, base, height) {
      for (let r = 0; r < height; r++) {
        const half = Math.floor(r * 0.2 + (r % 4) * 0.7);
        paint(color, x - half, base - height + r, half * 2 + 1);
        if (r % 4 === 2) paint(c['ground-top'], x - half, base - height + r, Math.max(1, half - 1));
      }
      paint(color, x, base, 1, 2);
    }
    // Pines stand in groves with clearings between them.
    function paintWoods(list, color, minHeight, spread, seed) {
      for (let x = 2, i = 0; x < W; i++) {
        const dense = Math.sin(x * 0.021 + seed) + 0.5 * Math.sin(x * 0.057 + seed * 2);
        if (dense > -0.25) paintPine(color, x, H - at(list, x) + 1, Math.round(minHeight + spread * noise(i, seed)));
        x += Math.round(5 + 7 * noise(i, seed + 1));
      }
    }

    function paintLamps() {
      const from = 142;
      const to = W - 150;
      const count = Math.floor((to - from) / 95) + 1;
      if (to < from) return;
      for (let i = 0; i < count; i++) {
        const x = Math.round(from + (count > 1 ? ((to - from) * i) / (count - 1) : 0));
        const y = groundTop(x);
        paint(c['trunk-dark'], x, y - 19, 1, 20);
        paint(c['trunk-dark'], x - 1, y - 2, 3, 3);
        paint(c.frame, x - 2, y - 26, 5, 7);
        paint(c.frame, x - 1, y - 27, 3);
        paint(c['ground-top'], x - 2, y - 28, 5);
        paint(c['ground-top'], x - 1, y - 29, 3);
        // A ribbon in the shape of a bow.
        paint(c.red, x - 1, y - 17, 3);
        paint(c['red-dark'], x, y - 16);
        panes.push({ x: x - 1, y: y - 25, w: 3, h: 5, phase: i * 2.1 });
        glows.push({ x: x + 0.5, y: y - 22, radius: 24, phase: i * 2.1 });
      }
    }
    function drawSparkles(dt) {
      sparkles = sparkles.filter(spark => (spark.life -= dt * 0.8) > 0);
      for (const spark of sparkles) {
        spark.y += 3 * dt;
        ctx.globalAlpha = spark.life;
        paint(spark.life > 0.6 && Math.random() < 0.3 ? c.white : c.gold, spark.x, spark.y);
      }
      ctx.globalAlpha = 1;
    }

    function paintLand(list, color, top) {
      list.forEach((height, x) => {
        paint(color, x, H - height, 1, height);
        if (top) paint(top, x, H - height, 1, 2 + Math.round(noise(x >> 2, 4)));
      });
    }
    function paintShadow(x, width) {
      for (let i = 0; i < width; i++) {
        const inset = i < 3 || i >= width - 3;
        paint(c['ground-shade'], x + i, groundTop(x + i) + (inset ? 2 : 1), 1, inset ? 1 : 3);
      }
    }
    function paintGift(x, width, height, color, dark) {
      const y = groundTop(x + width / 2) + 2 - height;
      const mid = Math.floor(width / 2);
      paint(c[color], x, y, width, height);
      paint(c[dark], x + width - 2, y, 2, height);
      paint(c.gold, x + mid, y, 1, height);
      paint(c.gold, x, y + 2, width);
      paint(c.gold, x + mid - 2, y - 2, 2);
      paint(c.gold, x + mid + 1, y - 2, 2);
      paint(c.gold, x + mid - 1, y - 1, 3);
    }

    // tiers, top to bottom: [rows, half width at the bottom].
    function paintTree(cx, tiers, seed) {
      const OVERLAP = 4;
      const trunk = Math.round(tiers.length * 1.6) + 2;
      const base = groundTop(cx) + 2;
      const height = tiers.reduce((sum, [rows]) => sum + rows - OVERLAP, OVERLAP);
      const top = base - trunk - height;
      paint(c.trunk, cx - 2, base - trunk - 2, 5, trunk + 2);
      paint(c['trunk-dark'], cx + 1, base - trunk - 2, 2, trunk + 2);
      const starts = [];
      tiers.reduce((y, [rows]) => { starts.push(y); return y + rows - OVERLAP; }, top);
      // Bottom tier first, so each tier hangs over the one below.
      for (let tier = tiers.length - 1; tier >= 0; tier--) {
        const [rows, half] = tiers[tier];
        const y0 = starts[tier];
        const crown = tier ? 2 : 0;
        const slope = (half - crown) / (rows - 1);
        for (let x = -half; x <= half; x++) {
          const first = Math.max(0, Math.ceil((Math.abs(x) - crown) / slope));
          const last = rows - 1 + [0, 1, 2, 1][(x + half + seed) % 4] - Math.round(2 * (x / half) ** 2);
          for (let row = first; row <= last; row++) {
            const width = Math.max(2, crown + row * slope);
            // Lit from the left; darker right under the tier above and along the lower edge.
            let shade = x / width + (noise(x + seed * 9, row + tier * 31) - 0.5) * 0.7;
            if (tier && row < OVERLAP + 3) shade += 0.7;
            if (row === last) shade += 0.6;
            let color = shade < -0.6 ? c['tree-high'] : shade < 0.05 ? c['tree-light'] : shade < 0.75 ? c['tree-dark'] : c['tree-deep'];
            // Snow rests on the outer boughs.
            const depth = row - first;
            if (Math.abs(x) > half * 0.42 && depth < 1 + 2 * noise(x >> 1, tier + seed)) color = x < 0 ? c.white : c['snowman-shade'];
            paint(color, cx + x, y0 + row);
          }
        }
        // A garland of gold beads, with a light at every fifth pixel.
        const line = Math.round(rows * 0.66);
        const reach = Math.floor(crown + line * slope) - 2;
        for (let x = -reach; x <= reach; x++) {
          const y = y0 + line + Math.round(3 * (1 - (x / reach) ** 2)) - 1;
          const spot = (x + reach) % 5;
          if (spot === 2) bulbs.push({ x: cx + x, y, k: bulbs.length, rate: 0.8 + noise(x, tier) });
          else if (spot % 2 === 0) paint(c.gold, cx + x, y);
          // Baubles hang below the garland.
          if (rows > 13 && (x + reach) % 11 === 6 && y + 4 < y0 + rows) {
            const color = ['red', 'gold', 'light-3'][(x + reach + tier) % 3];
            paint(c[color], cx + x, y + 2, 2, 2);
            paint(c.white, cx + x, y + 2);
          }
        }
      }
      // Star.
      ['...y...', '...y...', 'yyyyyyy', '.yyyyy.', '..yyy..', '.yy.yy.', '.y...y.'].forEach((row, y) =>
        [...row].forEach((mark, x) => { if (mark === 'y') paint(c.star, cx - 3 + x, top - 6 + y); }));
      paint(c.white, cx, top - 4, 1, 2);
      glows.push({ x: cx + 0.5, y: top - 3, radius: 12 + tiers.length * 2, phase: seed });
    }

    function paintWindow(x, y, w, h, phase) {
      paint(c['tree-dark'], x - 4, y, 2, h);
      paint(c['tree-dark'], x + w + 2, y, 2, h);
      paint(c.frame, x - 1, y - 1, w + 2, h + 2);
      paint(c.white, x - 2, y + h + 1, w + 4);
      panes.push({ x, y, w, h, phase, cross: true });
      glows.push({ x: x + w / 2, y: y + h / 2, radius: 17, phase });
    }
    function paintCottage(left) {
      const wallWidth = 48;
      const wallHeight = 23;
      const cx = left + wallWidth / 2;
      const base = groundTop(cx) + 2;
      const wallTop = base - wallHeight;
      const roofRows = 25;
      const roofTop = wallTop - roofRows;
      // Chimney, painted first so the roof covers its base.
      const stack = left + 34;
      for (let y = roofTop - 2; y < wallTop - 4; y++) {
        for (let x = 0; x < 7; x++) {
          const joint = y % 3 === 0 || (x + (Math.floor(y / 3) % 2) * 2) % 4 === 0;
          paint(joint || x > 5 ? c['brick-dark'] : c.brick, stack + x, y);
        }
      }
      paint(c.white, stack - 1, roofTop - 4, 9, 2);
      paint(c.white, stack, roofTop - 5, 6);
      chimney = { x: stack + 3, y: roofTop - 7 };
      // Log walls with round highlights and dark joints; the eave casts a shadow.
      for (let y = wallTop; y < base; y++) {
        const row = (y - wallTop) % 4;
        for (let x = 0; x < wallWidth; x++) {
          const color = y < wallTop + 3 || row === 3 ? 'wall-dark' : row === 0 && noise(x >> 2, y) > 0.25 ? 'wall-light' : 'wall';
          paint(c[color], left + x, y);
        }
      }
      for (const x of [left - 1, left + wallWidth - 2]) {
        for (let y = wallTop + 1; y < base; y += 4) paint(c['wall-light'], x, y, 3, 2);
      }
      // Shingles in staggered rows under a thick, uneven layer of snow.
      for (let row = 0; row < roofRows; row++) {
        const half = Math.round(2 + row * 1.12);
        for (let x = -half; x <= half; x++) {
          const depth = row - Math.max(0, (Math.abs(x) - 2) / 1.12);
          const snow = 4 + 1.6 * Math.sin(x * 0.5) + noise(x >> 1, 2);
          const course = Math.floor(row / 4);
          let color = x > 0 ? 'roof' : 'roof-light';
          if (row % 4 === 3 || (((x + (course % 2) * 3) % 6) + 6) % 6 === 0) color = 'roof-dark';
          if (depth < snow) color = depth > snow - 1.3 ? 'snowman-shade' : 'white';
          paint(c[color], cx + x, roofTop + row);
        }
      }
      const eave = Math.round(2 + (roofRows - 1) * 1.12);
      paint(c.frame, cx - eave + 1, wallTop, eave * 2 - 1);
      for (let x = -eave + 1; x < eave; x += 3) {
        if (noise(x, 8) > 0.4) paint(c.white, cx + x, wallTop + 1, 1, 1 + Math.round(noise(x, 6) * 2));
        else bulbs.push({ x: cx + x, y: wallTop + 1, k: bulbs.length, rate: 1.1 });
      }
      // Round attic window.
      disc(c.frame, cx, roofTop + 16, 4);
      disc(c.window, cx, roofTop + 16, 2.6);
      paint(c.frame, cx, roofTop + 13, 1, 7);
      paint(c.frame, cx - 3, roofTop + 16, 7);
      glows.push({ x: cx + 0.5, y: roofTop + 16.5, radius: 11, phase: 4 });
      paintWindow(left + 6, wallTop + 7, 7, 8, 0);
      paintWindow(left + wallWidth - 13, wallTop + 7, 7, 8, 2);
      // Door: planks, a wreath and a snowy step.
      paint(c.frame, cx - 6, base - 18, 12, 18);
      paint(c['red-dark'], cx - 5, base - 17, 10, 17);
      for (const x of [-5, -2, 1, 4]) paint(c.red, cx + x, base - 17, 1, 17);
      disc(c['tree-light'], cx - 0.5, base - 11, 2.6);
      paint(c['red-dark'], cx - 1, base - 12, 2, 2);
      paint(c.star, cx - 1, base - 9, 2);
      paint(c.gold, cx + 3, base - 7);
      paint(c.white, cx - 8, base - 2, 16, 2);
    }

    function paintSnowman(cx) {
      const base = groundTop(cx) + 2;
      const ball = (y, radius) => {
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (dx * dx + dy * dy >= radius * (radius + 0.8)) continue;
            const shade = (dx + dy * 0.7) / radius + ((dx + dy) % 2 ? 0.12 : 0);
            paint(c[shade > 0.62 ? 'snowman-shade' : 'snowman'], cx + dx, y + dy);
          }
        }
      };
      // Twig arms.
      for (let i = 0; i < 7; i++) {
        paint(c.stick, cx - 6 - i, base - 18 - Math.round(i * 0.7));
        paint(c.stick, cx + 6 + i, base - 18 - Math.round(i * 0.5));
      }
      paint(c.stick, cx - 11, base - 24, 1, 2);
      paint(c.stick, cx + 11, base - 23, 1, 2);
      ball(base - 7, 8);
      ball(base - 18, 6);
      ball(base - 27, 5);
      for (const y of [20, 17, 9]) paint(c.eye, cx, base - y);
      paint(c.eye, cx - 2, base - 28);
      paint(c.eye, cx + 2, base - 28);
      paint(c.carrot, cx, base - 27, 4);
      paint(c.carrot, cx, base - 26, 2);
      // Scarf with a loose, fringed end.
      paint(c.red, cx - 5, base - 23, 11, 2);
      paint(c['red-dark'], cx - 4, base - 21, 9);
      paint(c.red, cx - 5, base - 21, 3, 6);
      paint(c.white, cx - 5, base - 18, 3);
      paint(c.gold, cx - 5, base - 15);
      paint(c.gold, cx - 3, base - 15);
      // Top hat.
      paint(c.eye, cx - 6, base - 32, 13);
      paint(c.eye, cx - 4, base - 39, 9, 7);
      paint(c.red, cx - 4, base - 34, 9, 2);
      paint(c['tree-light'], cx + 2, base - 35, 2, 2);
      paint(c.white, cx - 4, base - 40, 8);
    }

    function paintFront() {
      bulbs = [];
      glows = [];
      panes = [];
      paintLand(hillFar, c['hill-far']);
      paintWoods(hillFar, c['pine-far'], 8, 9, 1);
      paintLand(hillNear, c.hill);
      paintWoods(hillNear, c['pine-near'], 13, 13, 5);
      // Left: a small tree and the cottage. Right: the snowman and the big tree,
      // clear of the skin button in the corner.
      const bigTree = W - 66;
      paintCottage(66);
      paintTree(38, [[12, 8], [15, 12], [18, 16]], 3);
      paintSnowman(bigTree - 48);
      paintTree(bigTree, [[15, 10], [18, 16], [22, 23], [25, 30]], 0);
      paintLand(ground, c.ground, c['ground-top']);
      // Soft shadows, and a few glittering grains of snow.
      paintShadow(24, 32);
      paintShadow(66, 54);
      paintShadow(bigTree - 56, 20);
      paintShadow(bigTree - 24, 56);
      for (let x = 0; x < W; x += 3) {
        if (noise(x, 12) > 0.6) paint(c['ground-shade'], x, groundTop(x) + 5 + noise(x, 13) * 9, 1 + Math.round(noise(x, 14) * 2));
      }
      paintLamps();
      paintGift(bigTree - 24, 11, 8, 'red', 'red-dark');
      paintGift(bigTree + 9, 9, 10, 'light-3', 'light-3');
      paintGift(bigTree + 19, 8, 6, 'tree-light', 'tree-dark');
      // Night falls over everything painted so far; the lights are added later.
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = c.tint;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }

    function drawLights(t, dt) {
      const night = Number(c.stars) > 0;
      for (const pane of panes) {
        paint(c.window, pane.x, pane.y, pane.w, pane.h);
        paint(c['window-hot'], pane.x + 1, pane.y + Math.floor(pane.h / 2), pane.w - 2, Math.floor(pane.h / 2) - 1);
        if (pane.cross) {
          paint(c.frame, pane.x + 3, pane.y, 1, pane.h);
          paint(c.frame, pane.x, pane.y + 3, pane.w);
        }
      }
      // Bulbs fade in and out at their own pace.
      const colors = lights();
      if (night) ctx.globalCompositeOperation = 'lighter';
      for (const { x, y, radius, phase } of glows) {
        const flicker = 0.88 + 0.12 * Math.sin(t * 2.3 + phase) * Math.sin(t * 1.3 + phase * 2);
        glow(c.window, x, y, radius, (night ? 0.5 : 0.28) * flicker);
      }
      const level = bulb => 0.5 + 0.5 * Math.sin(t * bulb.rate + bulb.k * 1.7);
      if (night) for (const bulb of bulbs) glow(colors[bulb.k % 3], bulb.x + 0.5, bulb.y + 0.5, 5, 0.6 * level(bulb));
      ctx.globalCompositeOperation = 'source-over';
      for (const bulb of bulbs) {
        ctx.globalAlpha = 0.45 + 0.55 * level(bulb);
        paint(colors[bulb.k % 3], bulb.x, bulb.y);
      }
      ctx.globalAlpha = 1;
      // Chimney smoke: puffs rise, drift and fade.
      smokeClock += dt;
      if (smokeClock > 0.7) {
        smokeClock = 0;
        smoke.push({ ...chimney, age: 0 });
      }
      smoke = smoke.filter(puff => (puff.age += dt) < 6);
      for (const puff of smoke) {
        ctx.globalAlpha = 0.42 * (1 - puff.age / 6) * Math.min(1, puff.age * 2);
        disc(c.smoke, puff.x + puff.age * 3.5 + Math.sin(puff.age * 1.3) * 2, puff.y - puff.age * 6, 1.2 + puff.age * 0.9);
      }
      ctx.globalAlpha = 1;
    }

    function drawSnow(t, dt) {
      ctx.fillStyle = c.snow;
      for (const flake of flakes) {
        flake.y += flake.speed * dt;
        const x = flake.x + Math.sin(t * flake.rate + flake.phase) * flake.sway;
        if (flake.y > groundTop(x)) Object.assign(flake, newFlake(-3));
        ctx.globalAlpha = flake.alpha;
        if (flake.size === 3) {
          dot(x - 1, flake.y, 3, 1);
          dot(x, flake.y - 1, 1, 3);
        } else {
          dot(x, flake.y, flake.size, flake.size);
        }
      }
      ctx.globalAlpha = 1;
    }

    function draw(context, t, dt) {
      ctx = context;
      backLayer ||= paintLayer(() => { paintSky(); paintMountains(); });
      frontLayer ||= paintLayer(paintFront);
      showLayer(backLayer);
      drawStars(t);
      drawSparkles(dt);
      drawSanta(t, dt);
      showLayer(frontLayer);
      drawLights(t, dt);
      drawGifts(dt);
      drawSnow(t, dt);
    }

    return SearcherSkins.canvasLayer({ fps: FPS, resize, colors: readColors, draw });
  },
});
