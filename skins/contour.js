"use strict";

// A topographic sheet of a place that does not exist: contours, rock drawing, a glacier, a
// lake with depth lines and a path to the summit, after the Swiss national map. The date is
// the seed, so every day has its own sheet, numbered by the day of the year.
//
// survey() makes the terrain. The lake comes first, as its shore needs no terrain, and draws
// itself around the search box while the rest is worked out: water finds its way over a rough
// surface, and each slope is set to what the water gathered there would carve. A few rounds
// of that, on ever finer grids, give real valleys and ridges. Then plot() draws it, highest
// line first. Both are generators that yield often, so nothing stalls the page; after that
// each frame only places the cached sheets, with the sun creeping round the relief and a
// walker on the path.
SearcherSkins.define('contour', {
  mount() {
    const TAU = Math.PI * 2;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const mix = (a, b, t) => a + (b - a) * t;
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

    // The survey area in map units; one unit is 10 m on the ground. The search box is always
    // centered on CENTER, and the page shows at most VIEW around it.
    const VIEW = [1440, 820];
    const CENTER = [720, 440];
    const PAD = 72;
    const GROUND = 10;     // Meters per unit.
    const STEP = 40;       // Meters between contours; every fifth one is an index contour.

    let W = 0;
    let H = 0;
    let s = 1;             // Pixels per map unit.
    let k = 1;             // Pixels per unit of line weight and type size.
    let c = {};
    let map = null;        // Today's terrain.
    let sheet = null;      // What is on screen.
    let work = null;       // The survey or drawing in progress.
    let stale = null;      // When the sheet went out of date, or null.
    let clock = 0;

    function seeded(seed) {
      return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
        return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
      };
    }

    /* ---------- Survey ---------- */

    // How far a slope turns away from the light, 0..1, and where rock gets strokes.
    const SHADED = 0.3;
    const shadeAt = i => clamp(-(map.east[i] + map.south[i]) * 0.8 + 0.12);

    // Gradient noise, about -1..1.
    function noiseField(random) {
      const order = Uint8Array.from({ length: 512 }, (_, i) => i);
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      order.copyWithin(256, 0, 256);
      const gx = Float32Array.from({ length: 256 }, (_, i) => Math.cos(i / 256 * TAU) * 1.5);
      const gy = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i / 256 * TAU) * 1.5);
      return (x, y) => {
        const cx = Math.floor(x);
        const cy = Math.floor(y);
        const u = x - cx;
        const v = y - cy;
        const row = order[cy & 255];
        const below = order[(cy + 1) & 255];
        const a = order[row + (cx & 255)];
        const b = order[row + ((cx + 1) & 255)];
        const d = order[below + (cx & 255)];
        const e = order[below + ((cx + 1) & 255)];
        const ku = u * u * (3 - 2 * u);
        const top = mix(gx[a] * u + gy[a] * v, gx[b] * (u - 1) + gy[b] * v, ku);
        const low = mix(gx[d] * u + gy[d] * (v - 1), gx[e] * (u - 1) + gy[e] * (v - 1), ku);
        return mix(top, low, v * v * (3 - 2 * v));
      };
    }

    // Depth inside a tapering band along `way` ([x, y, radius]), with the share of the way.
    function band(way, x, y) {
      let best = -1e9;
      let share = 0;
      for (let i = 1; i < way.length; i++) {
        const [ax, ay, ar] = way[i - 1];
        const [bx, by, br] = way[i];
        const dx = bx - ax;
        const dy = by - ay;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
        const inside = mix(ar, br, t) - Math.hypot(x - ax - dx * t, y - ay - dy * t);
        if (inside > best) {
          best = inside;
          share = (i - 1 + t) / (way.length - 1);
        }
      }
      return [best, share];
    }

    function newGrid(cell) {
      const w = Math.round((VIEW[0] + PAD * 2) / cell) + 1;
      const h = Math.round((VIEW[1] + PAD * 2) / cell) + 1;
      const field = () => new Float32Array(w * h);
      const near = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
      // `water` is the depth inside a shoreline, `level` the height of water and of the rim,
      // `lift` how strongly the ground rises.
      return { cell, w, h, n: w * h, near, height: field(), water: field(), level: field(), lift: field(), area: field(), order: new Int32Array(w * h), down: new Int32Array(w * h) };
    }

    // Where water runs: `order` lists the cells from the outlets up, `down` is the cell each
    // one drains to. Pools fill until they spill. A bucket per meter keeps it linear.
    function drain(grid) {
      const { w, h, n, near, height, water, order, down, area, cell } = grid;
      const buckets = new Int32Array(6000).fill(-1);
      const tails = new Int32Array(6000);
      const next = new Int32Array(n);
      const seen = new Uint8Array(n);
      const slot = i => clamp(Math.floor(height[i]) + 400, 0, 5999);
      // First in, first out, so that a stream crosses a pool instead of snaking through it.
      const push = (i, at) => {
        seen[i] = 1;
        next[i] = -1;
        if (buckets[at] < 0) buckets[at] = i;
        else next[tails[at]] = i;
        tails[at] = i;
      };
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          if (water[i] > 0 || !x || !y || x === w - 1 || y === h - 1) {
            height[i] = grid.level[i];
            down[i] = i;
            push(i, slot(i));
          }
        }
      }
      let count = 0;
      for (let at = 0; at < 6000; at++) {
        while (buckets[at] >= 0) {
          const i = buckets[at];
          buckets[at] = next[i];
          order[count++] = i;
          const x = i % w;
          if (!x || x === w - 1 || i < w || i >= n - w) {
            // The rim only feeds the cell just inside it.
            for (let m = 0; m < 4; m++) {
              const j = i + near[m];
              if (j < 0 || j >= n || seen[j] || Math.abs(j % w - x) > 1) continue;
              down[j] = i;
              push(j, Math.max(at, slot(j)));
            }
            continue;
          }
          for (let m = 0; m < 8; m++) {
            const j = i + near[m];
            if (seen[j]) continue;
            down[j] = i;
            push(j, Math.max(at, slot(j)));
          }
        }
      }
      area.fill(cell * cell);
      for (let q = count - 1; q >= 0; q--) {
        const i = order[q];
        if (down[i] !== i) area[down[i]] += area[i];
      }
    }
    // Sets each slope to the one its stream would cut: steep where little water gathers, up
    // to the angle at which rock stops holding.
    function carve(grid, amount) {
      const { w, n, height, order, down, area, lift, cell } = grid;
      for (let q = 0; q < n; q++) {
        const i = order[q];
        const j = down[i];
        if (i === j) continue;
        const straight = i - j === 1 || j - i === 1 || i - j === w || j - i === w;
        const slope = Math.min(0.16 + lift[i] * 0.8, lift[i] * 44 / Math.sqrt(area[i]));
        height[i] = mix(height[i], height[j] + slope * GROUND * cell * (straight ? 1 : 1.414), amount);
      }
    }
    function soften(grid, amount) {
      const { w, h, height, water } = grid;
      const old = height.slice();
      for (let y = 1; y < h - 1; y++) {
        for (let i = y * w + 1, end = i + w - 2; i < end; i++) {
          if (water[i] > 0) continue;
          height[i] += ((old[i - 1] + old[i + 1] + old[i - w] + old[i + w]) / 4 - old[i]) * amount;
        }
      }
    }
    // Doubles the resolution. Reading through a slight wobble hides the grid's directions.
    function* refine(from, noise, wobble, scale, names = ['height', 'water', 'level', 'lift']) {
      const grid = newGrid(from.cell / 2);
      for (let y = 0, i = 0; y < grid.h; y++) {
        for (let x = 0; x < grid.w; x++, i++) {
          const wx = x * grid.cell;
          const wy = y * grid.cell;
          const u = clamp((wx + noise(wx / scale, wy / scale) * wobble) / from.cell, 0, from.w - 1.001);
          const v = clamp((wy + noise(wx / scale + 70, wy / scale + 30) * wobble) / from.cell, 0, from.h - 1.001);
          const cx = Math.floor(u);
          const cy = Math.floor(v);
          const fx = u - cx;
          const fy = v - cy;
          const j = cy * from.w + cx;
          const [a, b, d, e] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
          for (const name of names) {
            const values = from[name];
            grid[name][i] = values[j] * a + values[j + 1] * b + values[j + from.w] * d + values[j + from.w + 1] * e;
          }
        }
        if (y % 48 === 47) yield;
      }
      return grid;
    }

    // The lay of the land: a lake under the search box, a river leaving it, a great massif in
    // one corner and gentle country opposite. The lake takes one of four forms in turn, so
    // two days in a row never look alike.
    function plan(random, noise, form) {
      const fx = random() < 0.5 ? 1 : -1;
      const fy = random() < 0.62 ? 1 : -1;
      const wander = (value, by) => value + (random() - 0.5) * by;
      const at = (x, y, ...rest) => [CENTER[0] + PAD + x * fx, CENTER[1] + PAD - 18 + y * fy, ...rest];
      const way = (...points) => points.map(([x, y, radius]) => at(wander(x, 50), wander(y, 30), wander(radius, radius / 7)));
      // `lakes` are bands along a way, `name` is where the lettering runs, `isle` an island.
      const { lakes, name, isle, river } = [
        () => { // One long arm.
          const body = way([-240, 40, 140], [-20, 0, 196], [230, -10, 142], [400, -120, 72], [500, -250, 46], [540, -345, 20]);
          return { lakes: [body], name: body.slice(2, 5), river: way([-300, 90, 14], [-420, 150, 11], [-500, 250, 11], [-620, 290, 12], [-690, 400, 13], [-860, 480, 14]) };
        },
        () => { // A round lake with an island.
          const body = way([-120, 20, 190], [110, 0, 226], [330, 50, 168], [430, 90, 120]);
          return { lakes: [body], name: way([360, -40, 0], [450, 20, 0], [500, 110, 0]), isle: at(wander(352, 16), wander(96, 20), 25), river: way([420, 160, 12], [500, 270, 11], [470, 360, 12], [560, 520, 14]) };
        },
        () => { // A long valley lake from edge to edge.
          const body = way([-900, 400, 66], [-560, 262, 78], [-300, 120, 128], [-30, 6, 178], [240, -30, 150], [470, -130, 92], [700, -190, 74], [900, -290, 60]);
          return { lakes: [body], name: body.slice(4, 7), river: way([150, 140, 12], [220, 260, 10], [180, 380, 11], [260, 540, 13]) };
        },
        () => { // Two arms around a headland.
          const body = way([-250, -10, 126], [-30, 0, 190], [220, 0, 150], [420, -70, 78], [610, -60, 62], [900, -150, 70]);
          return { lakes: [body, way([180, 40, 130], [330, 190, 70], [400, 320, 56], [380, 520, 62])], name: body.slice(2, 6), river: way([-330, 40, 12], [-460, 130, 10], [-560, 120, 11], [-680, 250, 12], [-900, 300, 13]) };
        },
      ][form]();
      const massif = at(wander(-430, 130), wander(-270, 60));
      const second = at(wander(420, 160), wander(300, 60));
      const third = at(wander(120, 160), wander(-400, 40));
      const grid = newGrid(12);
      const hill = ([x, y], px, py, size) => Math.exp(-((px - x) ** 2 + (py - y) ** 2) / size ** 2);
      for (let y = 0, i = 0; y < grid.h; y++) {
        for (let x = 0; x < grid.w; x++, i++) {
          const wx = x * 12;
          const wy = y * 12;
          const px = wx + noise(wx / 150, wy / 150) * 46 + noise(wx / 52, wy / 52) * 15;
          const py = wy + noise(wx / 150 + 40, wy / 150) * 46 + noise(wx / 52, wy / 52 + 40) * 15;
          let basin = Math.max(...lakes.map(body => band(body, px, py)[0]));
          const land = isle ? isle[2] - Math.hypot(px - isle[0], py - isle[1]) : -1e9;
          basin = Math.min(basin, -land);
          const [stream, along] = band(river, px, py);
          grid.water[i] = Math.max(basin, stream);
          const rough = noise(wx / 210 + 9, wy / 210) * 0.14 + noise(wx / 70, wy / 70 + 9) * 0.08;
          const lift = 0.1 + hill(massif, px, py, 290) * 1.02 + hill(second, px, py, 200) * 0.3 + hill(third, px, py, 190) * 0.34 + rough + (land > 0 ? 0.35 : 0);
          grid.lift[i] = clamp(lift, 0.045, 1.1);
          const rim = !x || !y || x === grid.w - 1 || y === grid.h - 1;
          grid.level[i] = stream > basin - 4 ? -70 * along : basin > -30 ? 0 : 60 + lift * 700;
          if (rim && stream < 0 && basin < 0) grid.level[i] = 60 + lift * 700 + noise(wx / 90, wy / 90) * 200;
          grid.height[i] = Math.max(0, -Math.max(basin, stream)) * 3 * lift + noise(wx / 60, wy / 60) * 90 + noise(wx / 25, wy / 25) * 60 + random() * 30;
        }
      }
      return { grid, name };
    }

    // Steps through a field between cells.
    function sample(grid, values, x, y) {
      const u = clamp((x + PAD) / grid.cell, 0, grid.w - 1.001);
      const v = clamp((y + PAD) / grid.cell, 0, grid.h - 1.001);
      const cx = Math.floor(u);
      const cy = Math.floor(v);
      const i = cy * grid.w + cx;
      return mix(mix(values[i], values[i + 1], u - cx), mix(values[i + grid.w], values[i + grid.w + 1], u - cx), v - cy);
    }
    const indexAt = (grid, x, y) => Math.round((y + PAD) / grid.cell) * grid.w + Math.round((x + PAD) / grid.cell);
    const spot = (grid, i) => [i % grid.w * grid.cell - PAD, Math.floor(i / grid.w) * grid.cell - PAD];
    const reach = line => { let sum = 0; for (let i = 1; i < line.length; i++) sum += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return sum; };
    function smooth(line, times) {
      for (let q = 0; q < times; q++) line = line.map(([x, y], i) => (i && i < line.length - 1 ? [(line[i - 1][0] + x * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + y * 2 + line[i + 1][1]) / 4] : [x, y]));
      return line;
    }

    // Lines of equal value through a field, as { points: [x, y, ...], closed }. `cells` limits
    // the search to cells known to be crossed.
    function tracer(grid) {
      const { w, h, n, cell } = grid;
      const links = new Int32Array(n * 4).fill(-1); // Two per edge; edge i runs right of cell corner i, n + i below it.
      return (values, level, cells) => {
        const edges = [];
        const join = (a, b) => {
          for (const [p, q] of [[a, b], [b, a]]) {
            if (links[p * 2] < 0) { links[p * 2] = q; edges.push(p); } else links[p * 2 + 1] = q;
          }
        };
        const visit = i => {
          const a = values[i] > level;
          const b = values[i + 1] > level;
          const d = values[i + w] > level;
          const e = values[i + w + 1] > level;
          if (a === b && b === d && d === e) return;
          const [top, left, low, right] = [i, n + i, i + w, n + i + 1];
          const cut = [];
          if (a !== b) cut.push(top);
          if (b !== e) cut.push(right);
          if (e !== d) cut.push(low);
          if (d !== a) cut.push(left);
          if (cut.length === 2) join(cut[0], cut[1]);
          else if ((values[i] + values[i + 1] + values[i + w] + values[i + w + 1] > level * 4) === a) { join(top, right); join(low, left); }
          else { join(top, left); join(right, low); }
        };
        if (cells) cells.forEach(visit);
        else for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) visit(y * w + x);

        const lines = [];
        const follow = start => {
          const points = [];
          let [from, at] = [-1, start];
          while (at >= 0) {
            const side = at >= n;
            const i = side ? at - n : at;
            const t = (level - values[i]) / (values[side ? i + w : i + 1] - values[i]);
            points.push((i % w + (side ? 0 : t)) * cell - PAD, (Math.floor(i / w) + (side ? t : 0)) * cell - PAD);
            const [a, b] = [links[at * 2], links[at * 2 + 1]];
            links[at * 2] = links[at * 2 + 1] = -2;
            const next = a !== from && a >= 0 ? a : b;
            from = at;
            at = next >= 0 && links[next * 2] !== -2 ? next : -1;
          }
          return points;
        };
        for (const edge of edges) if (links[edge * 2] >= 0 && links[edge * 2 + 1] === -1) lines.push({ points: follow(edge), closed: false });
        for (const edge of edges) if (links[edge * 2] >= 0) lines.push({ points: follow(edge), closed: true });
        for (const edge of edges) links[edge * 2] = links[edge * 2 + 1] = -1;
        return lines;
      };
    }

    // Keeps areas from touching the rim, so that their outlines close.
    function fence({ w, h, n }, values) {
      for (let x = 0; x < w; x++) values[x] = values[n - 1 - x] = -1;
      for (let y = 0; y < h; y++) values[y * w] = values[y * w + w - 1] = -1;
    }

    // How deep the lake is: as if a sheet stretched over the shoreline sagged.
    function* sound(grid) {
      const { w, h, n, water } = grid;
      const depth = new Float32Array(n);
      const wet = [];
      for (let i = w; i < n - w; i++) if (water[i] > 0 && i % w && i % w < w - 1) wet.push(i);
      for (let q = 0; q < 170; q++) {
        for (const i of wet) depth[i] += ((depth[i - 1] + depth[i + 1] + depth[i - w] + depth[i + w] + 1) / 4 - depth[i]) * 1.88;
        if (q % 50 === 49) yield;
      }
      const deepest = depth.reduce((a, b) => Math.max(a, b), 0);
      return depth.map(value => (Math.max(0, value) / deepest) ** 0.72 * 172);
    }

    // The easiest way on foot between two cells; steep ground costs dearly.
    function walk(grid, wet, from, to) {
      const { w, n, near, height, water, cell } = grid;
      const cost = new Float32Array(n).fill(1e9);
            const back = new Int32Array(n).fill(-1);
      const queue = [[from]];
      cost[from] = 0;
      for (let at = 0; at < queue.length && back[to] < 0; at++) {
        for (const i of queue[at] || []) {
          if (Math.floor(cost[i]) !== at) continue;
          const x = i % w;
          if (x < 2 || x > w - 3 || i < w * 2 || i > n - w * 2) continue;
          for (let m = 0; m < 8; m++) {
            const j = i + near[m];
            const far = cell * (m < 4 ? 1 : 1.414);
            const grade = Math.abs(height[j] - height[i]) / far / GROUND;
            const [ax, ay] = spot(grid, j);
            const out = ax < 40 || ay < 40 || ay > VIEW[1] - 100; // Keep to the visible sheet.
            const total = cost[i] + (out ? far * 5 : 0) + far * (1 + (grade / 0.3) ** 2 * 1.6) + (water[j] > -4 ? 400 : 0) + (sample(map.grid, map.ice, ax, ay) > -0.5 ? far * 6 : 0) + (wet[j] ? far * 3 : 0);
            if (total >= cost[j]) continue;
            cost[j] = total;
            back[j] = i;
            (queue[Math.floor(total)] ||= []).push(j);
          }
        }
      }
      const way = [];
      for (let i = to; i >= 0; i = back[i]) way.push(spot(grid, i));
      return way.reverse();
    }

    // Lays a glacier into the valley below the summit and returns its center line.
    function* freeze(grid, summit) {
      const { w, n, height, down, area } = grid;
      let best = [];
      const [sx, sy] = spot(grid, summit);
      for (let turn = 0; turn < TAU; turn += 0.2) {
        let i = indexAt(grid, sx + Math.cos(turn) * 34, sy + Math.sin(turn) * 34);
        const way = [];
        let far = 0;
        while (down[i] !== i && far < 210 && height[i] > height[summit] * 0.42) {
          const [x, y] = spot(grid, i);
          if (way.length) far += Math.hypot(x - way.at(-1)[0], y - way.at(-1)[1]);
          way.push([x, y]);
          i = down[i];
        }
        // Snow lies longest on the shaded side, north and east.
        const worth = far * (1 + 0.35 * Math.cos(turn + 0.9)) - Math.abs(area[i] ** 0.5 - 120) * 0.1;
        const [ex, ey] = way.at(-1) || [0, 0];
        if (way.length > 6 && ex > 80 && ex < VIEW[0] - 40 && ey > 60 && ey < VIEW[1] - 100 && (!best.length || worth > best.worth)) best = Object.assign(way, { worth });
      }
      const ice = new Float32Array(n).fill(-1);
      if (!best.length) return { ice, line: [] };
      const line = smooth(best, 24).filter((_, i, all) => i % 5 === 0 || i === all.length - 1);
      const way = line.map(([x, y], i) => [x, y, mix(34, 15, ease(0.25, 0.9, i / (line.length - 1)))]);
      const beds = line.map(([x, y]) => sample(grid, height, x, y));
      const low = beds.at(-1);
      const top = Math.max(...beds);
      for (let y = 0, i = 0; y < grid.h; y++) {
        for (let x = 0; x < w; x++, i++) {
          const px = x * grid.cell - PAD;
          const py = y * grid.cell - PAD;
          if (Math.abs(px - sx) > 270 || Math.abs(py - sy) > 270) continue;
          const [inside, share] = band(way, px, py);
          ice[i] = clamp((inside + map.noise(px / 17, py / 17) * 6) / 14, -1, 1);
          if (inside < -16) continue;
          // Steeper in the middle, with an icefall, flat above; the tongue bulges.
          const bed = mix(top, low, mix(share, ease(0.1, 0.95, share), 0.55)) + 30;
          const radius = mix(34, 15, ease(0.25, 0.9, share));
          const across = (1 - inside / radius) ** 2 * mix(70, -30, share);
          height[i] = mix(height[i], bed + across, ease(-16, 8, inside));
        }
        if (y % 80 === 79) yield;
      }
      return { ice, line };
    }

    const STEMS = ['Salv', 'Mur', 'Tar', 'Nev', 'Corv', 'Arl', 'Sern', 'Valt', 'Grav', 'Fless', 'Umbr', 'Lav', 'Sur', 'Mar', 'Clav', 'Rus', 'Fond', 'Zav'];
    const TAILS = ['etta', 'ain', 'uns', 'era', 'aigl', 'ina', 'asca', 'aun', 'olta', 'ins', 'edra', 'atsch'];
    function* survey() {
      const now = new Date();
      const day = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 864e5);
      const random = seeded(now.getFullYear() * 1000 + day * 7919);
      const noise = noiseField(random);
      map = { day, date: now.getDate(), year: now.getFullYear(), noise };
      const { grid: coarse, name } = plan(random, noise, (day + now.getFullYear()) % 4);
      map.arm = name.map(([x, y]) => [x - PAD, y - PAD]);
      yield;
      // The shoreline does not depend on the terrain, so the lake can be drawn long before it.
      const pool = yield* refine(coarse, noise, 17, 46, ['water']);
      const lake = yield* refine(pool, noise, 4, 15, ['water']);
      const trace = tracer(lake);
      fence(lake, lake.water);
      map.shore = trace(lake.water, 0).filter(({ points }) => points.length > 24);
      yield;
      const depth = yield* sound(pool);
      const dips = tracer(pool);
      map.depths = [];
      for (let level = 20; level < 170; level += 20) map.depths.push(...dips(depth, level).map(line => ({ ...line, level })));
      yield;
      for (let q = 0; q < 14; q++) {
        drain(coarse);
        carve(coarse, q < 10 ? 0.6 : 0.9);
        if (q % 4 === 3) yield;
      }
      const middle = yield* refine(coarse, noise, 17, 46);
      for (let q = 0; q < 4; q++) {
        drain(middle);
        carve(middle, 0.7);
        yield;
      }
      const fine = yield* refine(middle, noise, 4, 15);
      for (let i = 0; i < fine.n; i++) fine.height[i] += random() * 9; // Or water would cross flats in straight lines.
      drain(fine);
      yield;
      carve(fine, 0.62);
      for (let q = 0; q < 3; q++) soften(fine, 0.8);
      yield;
      drain(fine);
      yield;
      const { w, h, n, near, height, water } = fine;

      // The summit is the highest true top well inside the sheet, not a slope cut by its edge.
      let summit = 0;
      let highest = 0;
      for (let y = Math.round((PAD + 80) / 3); y < h - (PAD + 140) / 3; y++) {
        for (let x = Math.round((PAD + 90) / 3); x < w - (PAD + 90) / 3; x++) {
          const i = y * w + x;
          if (height[i] > height[highest]) highest = i;
          if (height[i] <= height[summit]) continue;
          let top = true;
          for (let m = 0; top && m < 8; m++) for (let far = 1; top && far < 24; far += far) top = height[i + near[m] * far] <= height[i];
          if (top) summit = i;
        }
      }
      if (height[summit] < height[highest] * 0.86) summit = highest;
      const { ice, line: iceLine } = yield* freeze(fine, summit);
      soften(fine, 0.8);
      const base = 560 + Math.round(random() * 20) * STEP + 4; // Just above a contour, or the next one would hug the shore.
      for (let i = 0; i < n; i++) height[i] += base;
      Object.assign(map, { grid: fine, height, water, ice, iceLine, base, summit: [...spot(fine, summit), height[summit]] });
      yield;

      // Slopes, rock and the parts of the shading that do not depend on the sun.
      const [east, south, rock, wood] = [0, 1, 2, 3].map(() => new Float32Array(n));
      const treeline = base + 620;
      const top = height[summit];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const gx = (height[i + 1] - height[i - 1]) * 2 + height[i + 1 - w] - height[i - 1 - w] + height[i + 1 + w] - height[i - 1 + w];
          const gy = (height[i + w] - height[i - w]) * 2 + height[i + w - 1] - height[i - w - 1] + height[i + w + 1] - height[i - w + 1];
          const [sx, sy] = [gx / 8 / 3 / GROUND, gy / 8 / 3 / GROUND];
          const slope = Math.hypot(sx, sy);
          const wet = water[i] > 0;
          // Imhof's aerial perspective: the higher, the crisper.
          const clear = wet ? 0 : mix(0.36, 1.15, clamp((height[i] - base) / (top - base) * 1.3)) * (ice[i] > 0 ? 0.6 : 1);
          const bend = clear * 1.7 / Math.hypot(1, slope * 1.7);
          east[i] = sx * bend;
          south[i] = sy * bend;
          const [px, py] = [x * 3, y * 3];
          const patch = noise(px / 170, py / 170 + 50) + noise(px / 41, py / 41 + 50) * 0.24;
          rock[i] = ice[i] > -0.2 ? 0 : clamp((slope - 0.6) * 5) * clamp((height[i] - treeline + 80 + patch * 160) / 200);
          wood[i] = wet || water[i] > -7 ? -1 : Math.min((treeline - height[i] + patch * 190) / 150, patch * 1.5 + Math.min(slope, 0.4) * 1.1 + clamp(sx + sy, -0.3, 0.3) * 0.9 - 0.36, (-water[i] - 7) / 8);
        }
        if (y % 24 === 23) yield;
      }
      for (const values of [water, wood, ice]) fence(fine, values);
      Object.assign(map, { east, south, rock });
      yield;

      map.woods = trace(wood, 0).filter(({ points }) => points.length > 130);
      yield;
      map.glacier = trace(ice, 0).filter(({ points }) => points.length > 40);
      yield;

      // Sort the cells by the contours that cross them, then trace from the top down.
      const ground = height.map((value, i) => (water[i] > 0 ? fine.level[i] + base : value));
      const levels = new Map();
      for (let y = 0; y < h - 1; y++) {
        for (let i = y * w, end = i + w - 1; i < end; i++) {
          const [a, b, d, e] = [ground[i], ground[i + 1], ground[i + w], ground[i + w + 1]];
          const last = Math.floor(Math.max(a, b, d, e) / STEP);
          for (let q = Math.ceil(Math.min(a, b, d, e) / STEP); q <= last; q++) {
            if (!levels.has(q)) levels.set(q, []);
            levels.get(q).push(i);
          }
        }
        if (y % 80 === 79) yield;
      }
      map.contours = [];
      for (const q of [...levels.keys()].sort((a, b) => b - a)) {
        for (const line of trace(ground, q * STEP + 0.013, levels.get(q))) {
          if (line.points.length < 20) continue;
          // 0 soil, 1 rock in the sun, 2 ice, 3 water, 4 rock in the shade, for each point.
          const kinds = new Uint8Array(line.points.length / 2);
          for (let p = 0; p < kinds.length; p++) {
            const i = indexAt(fine, line.points[p * 2], line.points[p * 2 + 1]);
            kinds[p] = water[i] > 0 ? 3 : ice[i] > 0 ? 2 : rock[i] <= 0.35 ? 0 : shadeAt(i) > SHADED ? 4 : 1;
          }
          // Runs too short to read go with what comes before them.
          for (let a = 0, b = 1; b <= kinds.length; b++) {
            if (kinds[b] === kinds[a]) continue;
            if (a && b - a < 7 && b < kinds.length && kinds[a] !== 3) kinds.fill(kinds[a - 1], a, b);
            a = b;
          }
          map.contours.push({ ...line, kinds, level: q * STEP, index: q % 5 === 0 });
        }
        if (map.contours.length % 6 === 0) yield;
      }
      yield;
      findStreams();
      yield;
      settle(middle, random);
      yield;
      const word = () => STEMS[Math.floor(random() * STEMS.length)] + TAILS[Math.floor(random() * TAILS.length)];
      map.names = { peak: `Piz ${word()}`, lake: `Lai da ${word()}`, ice: `Vadret da ${word()}`, village: word(), stream: `Ova da ${word()}` };
      map.ready = true;
    }

    // Streams, each traced from its source to the lake or to a larger stream.
    function findStreams() {
      const { grid, ice, water, noise } = map;
      const { n, order, down, area } = grid;
      const taken = new Uint8Array(n);
      const from = 3400;
      const heads = [];
      const fed = new Uint8Array(n);
      for (let q = n - 1; q >= 0; q--) {
        const i = order[q];
        if (area[i] < from || down[i] === i) continue;
        if (!fed[i]) heads.push(i);
        fed[down[i]] = 1;
      }
      // Longest first, so that it keeps its name to the mouth.
      const run = i => { let far = 0; for (; down[i] !== i; i = down[i]) far++; return far; };
      map.streams = heads.map(i => [i, run(i)]).sort((a, b) => b[1] - a[1]).map(([head]) => {
        const line = [];
        let i = head;
        for (; !taken[i]; i = down[i]) {
          taken[i] = 1;
          if (ice[i] < 0) line.push([...spot(grid, i), area[i]]);
          if (down[i] === i || water[i] > 0) break;
        }
        if (line.length) {
          // It ends right at the shore, not in the middle of the next cell.
          const [x, y] = spot(grid, i);
          const [px, py] = line.at(-1);
          const past = indexAt(grid, px, py);
          const t = water[i] > 0 && water[past] < 0 ? water[past] / (water[past] - water[i]) : 1;
          line.push([mix(px, x, t), mix(py, y, t), area[i]]);
        }
        // Water never runs straight over flat ground. One field bends them all, so mouths still meet.
        return smooth(line, 4).map(([x, y], j) => {
          const bend = 5.5 * clamp(-sample(grid, water, x, y) / 24);
          return [x + noise(x / 17, y / 17) * bend, y + noise(x / 17 + 60, y / 17) * bend, line[j][2]];
        });
      }).filter(line => line.length > 14 && Math.hypot(line.at(-1)[0] - line[0][0], line.at(-1)[1] - line[0][1]) < reach(line) * 0.985);
    }

    // A village where the path to the summit starts, and a few farms.
    function settle(grid, random) {
      const { water, height, w, n } = grid;
      const [sx, sy] = map.summit;
      let home = null;
      const wet = new Uint8Array(n); // Beside a stream there is no room for a house or a path, only for a bridge.
      for (const line of map.streams) for (const [x, y] of line) wet[indexAt(grid, x, y)] = 1;
      for (let i = w * 2; i < n - w * 2; i++) {
        if (water[i] > -10 || water[i] < -20) continue;
        const [x, y] = spot(grid, i);
        if (x < 90 || x > VIEW[0] - 80 || y < 90 || y > VIEW[1] - 110) continue;
        if (Math.abs(x - CENTER[0]) < 330 && y > CENTER[1] - 235 && y < CENTER[1] + 160) continue;
        const slope = Math.abs(height[i + 1] - height[i - 1]) + Math.abs(height[i + w] - height[i - w]);
        const worth = Math.hypot(x - sx, y - sy) + slope * 2.2;
        if (!home || worth < home.worth) home = { i, x, y, worth };
      }
      home ??= { i: indexAt(grid, 200, 600), x: 200, y: 600 };
      const steps = walk(grid, wet, home.i, indexAt(grid, sx, sy));
      map.trail = smooth(steps, 9).filter(([x, y]) => Math.hypot(x - sx, y - sy) > 9);
      map.trail.push([sx, sy]);
      map.home = home;
      map.houses = [];
      for (let q = 0; q < 400 && map.houses.length < 38; q++) {
        const near = map.houses.length < 29;
        const turn = random() * TAU;
        const far = near ? 6 + random() ** 1.3 * 46 : 60 + random() * 190;
        const [x, y] = [home.x + Math.cos(turn) * far, home.y + Math.sin(turn) * far];
        const depth = sample(grid, water, x, y);
        const i = indexAt(grid, x, y);
        if (depth > -6 || (near && depth < -30) || !(i > w && i < n - w) || wet[i]) continue;
        const [gx, gy] = [height[i + 1] - height[i - 1], height[i + w] - height[i - w]];
        if (Math.hypot(gx, gy) > (near ? 120 : 45) || height[i] > 420 || map.houses.some(house => Math.hypot(house.x - x, house.y - y) < 6.5)) continue;
        // Houses stand along the slope.
        map.houses.push({ x, y, turn: Math.atan2(gy, gx) + (random() - 0.5) * 0.25, long: 3.6 + random() * 2.8, wide: 2.8 + random() * 0.8 });
      }
    }

    /* ---------- Drawing ---------- */

    function readColors() {
      for (const name of ['paper', 'ink', 'soft', 'line-low', 'line-high', 'rock', 'water', 'shore', 'depth', 'ice', 'ice-line', 'forest', 'forest-edge', 'shade', 'sun', 'house', 'walker', 'name']) c[name] = SearcherSkins.cssVar(`--sk-${name}`);
      for (const name of ['shade-ink', 'sun-ink']) c[name] = Number(SearcherSkins.cssVar(`--sk-${name}`));
      if (sheet) stale = 0;
    }
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const blend = (a, b, t) => { const [p, q] = [rgb(a), rgb(b)]; return `rgb(${p.map((value, i) => Math.round(mix(value, q[i], t)))})`; };
    const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';

    // Only the lower left corner of the sheet is in sight: the map runs off the other sides.
    function corner() {
      return { left: Math.round(W < 900 ? 26 : 40), bottom: Math.round(H - 62) };
    }
    // The two rules around the map, drawn down the left side and on to the right.
    function drawRules(g, { left, bottom }, part) {
      g.strokeStyle = c.ink;
      for (const [inset, width] of [[0, 0.75], [6, 1.5]]) {
        const far = part * (bottom + inset + W - left + inset);
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(left - inset, 0);
        g.lineTo(left - inset, Math.min(far, bottom + inset));
        if (far > bottom + inset) g.lineTo(left - inset + far - bottom - inset, bottom + inset);
        g.stroke();
      }
    }
    function newSheet() {
      const { left, top, right, bottom } = SearcherSkins.searchBox();
      s = Math.max(W / VIEW[0], H / VIEW[1], 0.8);
      k = clamp(s, 0.9, 1.5);
      const x = (left + right) / 2 - CENTER[0] * s;
      const y = clamp((top + bottom) / 2 - CENTER[1] * s, H - (VIEW[1] + PAD - 10) * s, 0);
      const frame = corner();
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const layer = detail => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(W * detail);
        canvas.height = Math.round(H * detail);
        const g = canvas.getContext('2d');
        g.scale(detail, detail);
        g.lineCap = g.lineJoin = 'round';
        return g;
      };
      const place = (px, py) => [x + px * s, y + py * s];
      return { W, H, s, k, x, y, frame, ratio, layer, place, since: 0, land: 0, done: false };
    }
    function clip(g, { frame, W: width }) {
      g.beginPath();
      g.rect(frame.left, 0, width - frame.left, frame.bottom);
      g.clip();
    }
    // A curve through a traced line, from point a to point b.
    function trail(g, sh, { points, closed }, a = 0, b = points.length / 2 - 1) {
      const X = i => sh.x + points[i * 2] * sh.s;
      const Y = i => sh.y + points[i * 2 + 1] * sh.s;
      const last = points.length / 2 - 1;
      if (closed && b === last && a === 0) {
        g.moveTo((X(0) + X(last)) / 2, (Y(0) + Y(last)) / 2);
        for (let i = 0; i <= last; i++) {
          const next = i < last ? i + 1 : 0;
          g.quadraticCurveTo(X(i), Y(i), (X(i) + X(next)) / 2, (Y(i) + Y(next)) / 2);
        }
        g.closePath();
        return;
      }
      const before = a || (closed ? last + 1 : 1);
      if (a === 0 && !closed) g.moveTo(X(0), Y(0));
      else g.moveTo((X(before - 1) + X(a)) / 2, (Y(before - 1) + Y(a)) / 2);
      for (let i = a; i < b; i++) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
      if (b < last) return;
      if (closed) g.quadraticCurveTo(X(last), Y(last), (X(0) + X(last)) / 2, (Y(0) + Y(last)) / 2);
      else g.lineTo(X(last), Y(last));
    }
    function curve(g, sh, line) {
      const at = i => sh.place(line[i][0], line[i][1]);
      g.moveTo(...at(0));
      for (let i = 1; i < line.length - 1; i++) {
        const [ax, ay] = at(i);
        const [bx, by] = at(i + 1);
        g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
      }
      g.lineTo(...at(line.length - 1));
    }

    // Flat tints: paper, forest, water, ice.
    function paintTints(sh) {
      const g = sh.layer(Math.min(sh.ratio, 2));
      g.fillStyle = c.paper;
      g.fillRect(0, 0, W, H);
      clip(g, sh);
      const areas = (lines, fill, line, width) => {
        g.beginPath();
        for (const item of lines) trail(g, sh, item);
        g.fillStyle = fill;
        g.fill('evenodd');
        if (!line) return;
        g.strokeStyle = line;
        g.lineWidth = width * sh.k;
        g.stroke();
      };
      areas(map.woods, c.forest, c['forest-edge'], 0.6);
      areas(map.shore, c.water);
      areas(map.glacier, c.ice);
      return g.canvas;
    }

    // The ink of one contour at a height, by the ground it crosses.
    function lineInks(level) {
      const t = ease(map.base, map.summit[2], level);
      return [blend(c['line-low'], c['line-high'], t), blend(c['line-high'], c.rock, 0.7), c['ice-line'], null, blend(c['line-high'], c.rock, 0.7)];
    }
    // Draws part of a contour, a run of one ground after the other, around its label.
    function inkContour(g, sh, contour, a, b) {
      const { kinds, index, gap } = contour;
      contour.inks ??= lineInks(contour.level);
      g.lineWidth = (index ? 1.15 : 0.55) * sh.k;
      for (let i = a; i < b;) {
        const hidden = gap && i >= gap[0] && i < gap[1];
        let j = i + 1;
        while (j < b && kinds[j] === kinds[i] && (gap && j >= gap[0] && j < gap[1]) === hidden) j++;
        // On shaded rock only the index contours are drawn; the strokes show the rest.
        if (!hidden && kinds[i] !== 3 && (index || kinds[i] !== 4)) {
          g.strokeStyle = contour.inks[kinds[i]];
          g.beginPath();
          trail(g, sh, contour, i, j);
          g.stroke();
        }
        i = j;
      }
    }

    // Lines that draw themselves: `at` is when one starts, `span` how long it takes.
    function* shoreLines(now) {
      for (const { points, closed } of map.shore) yield { points, closed, width: () => 1.1, color: c.shore, ink: inkWater, at: now, span: 760, done: 0 };
    }
    function* depthLines(now) {
      for (const { points, closed, level } of map.depths) yield { points, closed, width: () => 0.6, color: c.depth, ink: inkWater, at: now + level * 1.6, span: 620, done: 0 };
    }
    function* streamLines(now) {
      for (const line of map.streams) {
        // From the mouth up, thinner on the way.
        const up = line.slice().reverse();
        const [x, y] = up[0];
        const far = Math.hypot(x - CENTER[0], y - CENTER[1]);
        yield { points: up.flatMap(([px, py]) => [px, py]), closed: false, width: i => clamp(Math.sqrt(up[i][2]) / 110, 0.5, 1.9), color: c.shore, ink: inkWater, at: now + far * 0.35, span: 420, done: 0 };
      }
    }
    // From the summit down.
    function* contourLines(now) {
      const top = map.contours[0].level;
      const low = map.contours.at(-1).level;
      for (const contour of map.contours) yield Object.assign(contour, { ink: inkContour, at: now + (top - contour.level) / (top - low) * 460, span: 440, done: 0 });
    }
    function inkWater(g, sh, line, a, b) {
      g.strokeStyle = line.color;
      for (let i = a; i < b; i += 8) {
        g.lineWidth = line.width(i) * sh.k;
        g.beginPath();
        trail(g, sh, line, i, Math.min(b, i + 8));
        g.stroke();
      }
    }

    // Rock, as on the Dufour map: tiers of strokes that hang from a ledge and run down the
    // fall line towards the next one. Only the shaded side has them; the sun bleaches the rest.
    function* inkRock(g, sh) {
      const { rock, east, south, grid, height, noise } = map;
      const random = seeded(map.day);
      const shades = new Path2D();
      const ledges = new Path2D();
      let count = 0;
      for (const { points, kinds, level } of map.contours) {
        // Two tiers between index contours, unequal, as ledges are.
        const tier = level / STEP % 5;
        if (tier !== 0 && tier !== 3) continue;
        const fall = tier ? 3 * STEP : 2 * STEP;
        let wait = 0;
        for (let i = 1; i < kinds.length; i++) {
          if (kinds[i] !== 4) continue;
          const [ax, ay, bx, by] = [points[i * 2 - 2], points[i * 2 - 1], points[i * 2], points[i * 2 + 1]];
          const step = Math.hypot(bx - ax, by - ay);
          const firm = sample(grid, rock, bx, by);
          const shade = shadeAt(indexAt(grid, bx, by));
          const face = noise(bx / 13, by / 13 + 90); // Breaks the tier into faces with gaps between.
          if (tier && face < 0.3) {
            ledges.moveTo(...sh.place(ax, ay));
            ledges.lineTo(...sh.place(bx, by));
          }
          for (; wait < step; wait += mix(3.6, 1.75, shade) * (0.7 + random() * 0.6)) {
            const chance = random();
            const long = random();
            if (face > mix(-0.05, 0.42, shade) || chance > firm * 1.4) continue;
            let [x, y] = [mix(ax, bx, wait / step), mix(ay, by, wait / step)];
            const end = level - fall * mix(0.3, 0.8, shade) * (0.65 + long * 0.75);
            const line = [[x, y]];
            for (let q = 0; q < 9; q++) {
              const [gx, gy] = [sample(grid, east, x, y), sample(grid, south, x, y)];
              const size = Math.hypot(gx, gy) || 1;
              x -= gx / size * 2.4;
              y -= gy / size * 2.4;
              line.push([x, y]);
              if (sample(grid, height, x, y) < end) break;
            }
            // Each stroke starts broad and runs out to a point, as a graver cuts it.
            const wide = mix(0.24, 0.72, shade) * (0.75 + long * 0.5) * sh.k;
            const way = line.map(([px, py]) => sh.place(px, py));
            const [sx, sy] = way[0];
            const [ex, ey] = way.at(-1);
            const size = Math.hypot(ex - sx, ey - sy) || 1;
            const [nx, ny] = [(ey - sy) / size * wide, (sx - ex) / size * wide];
            const [mx, my] = way[way.length >> 1];
            shades.moveTo(sx + nx, sy + ny);
            shades.quadraticCurveTo(mx + nx * 0.7, my + ny * 0.7, ex, ey);
            shades.quadraticCurveTo(mx - nx * 0.7, my - ny * 0.7, sx - nx, sy - ny);
            shades.closePath();
          }
          wait -= step;
          if (++count % 1500 === 0) yield;
        }
      }
      g.fillStyle = g.strokeStyle = c.rock;
      g.fill(shades);
      g.lineWidth = 0.8 * sh.k;
      g.stroke(ledges);
    }

    // Index contour heights, set into a gap in the line with their heads uphill.
    function labelContours(sh, type) {
      const { grid, height, water } = map;
      const spots = [];
      const busy = [...map.trail.filter((_, i) => i % 3 === 0), ...map.houses.map(({ x, y }) => [x, y])].map(([x, y]) => sh.place(x, y));
      for (const { x, y, text, align } of type) for (let q = 0; q < text.length; q += 2) busy.push([x + q * 8 * sh.k * (align === 'left' ? 1 : -1), y]);
      const width = 27 * sh.k / sh.s;
      const box = 300 / sh.s;
      for (const contour of map.contours) {
        contour.gap = null;
        if (!contour.index) continue;
        const { points } = contour;
        const count = points.length / 2;
        const half = Math.ceil(width / 2.4 / 2);
        let best = null;
        for (let i = half + 2; i < count - half - 2; i += 3) {
          const [x, y] = [points[i * 2], points[i * 2 + 1]];
          const [ax, ay] = [points[(i - half) * 2], points[(i - half) * 2 + 1]];
          const [bx, by] = [points[(i + half) * 2], points[(i + half) * 2 + 1]];
          if (contour.kinds[i] > 1) continue; // Not on ice or among rock strokes.
          const [X, Y] = sh.place(x, y);
          if (X < sh.frame.left + 30 || X > sh.W - 30 || Y < 90 || Y > sh.frame.bottom - 26) continue;
          if (Math.abs(x - CENTER[0]) < box && Math.abs(y - CENTER[1]) < 180 / sh.s) continue;
          if (busy.some(([px, py]) => Math.abs(px - X) < 22 * sh.k && Math.abs(py - Y) < 16 * sh.k)) continue;
          let turn = Math.atan2(by - ay, bx - ax);
          if (Math.cos(turn) < 0) turn += Math.PI;
          const [ux, uy] = [Math.sin(turn) * 5, -Math.cos(turn) * 5];
          const rise = sample(grid, height, x + ux, y + uy) - sample(grid, height, x - ux, y - uy);
          if (rise < 8 || rise > 62 || Math.abs(turn) > 1.2 || sample(grid, water, x, y) > -8) continue;
          const straight = Math.hypot(bx - ax, by - ay) / reach([[ax, ay], [x, y], [bx, by]]);
          const bend = Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / Math.hypot(bx - ax, by - ay);
          if (bend > 2.4 || spots.some(spotted => Math.hypot(spotted.x - x, spotted.y - y) < 120)) continue;
          const worth = straight * 4 - bend - Math.abs(turn) - rise / 40;
          if (!best || worth > best.worth) best = { x: mix(x, (ax + bx) / 2, 0.5), y: mix(y, (ay + by) / 2, 0.5), turn, worth, i, half, contour };
        }
        if (best) {
          const need = width / 2;
          let [a, b] = [best.i, best.i];
          while (a > 0 && Math.hypot(points[a * 2] - best.x, points[a * 2 + 1] - best.y) < need) a--;
          while (b < count - 1 && Math.hypot(points[b * 2] - best.x, points[b * 2 + 1] - best.y) < need) b++;
          contour.gap = [a, b];
          spots.push(best);
        }
      }
      return spots;
    }

    // Letters spread along a line, as names of water and ice are set.
    function letter(g, sh, line, text, { size, gap, offset = 0, start = 0.5 }) {
      let way = line.map(point => sh.place(point[0], point[1]));
      if (way.at(-1)[0] < way[0][0]) way = way.reverse();
      const total = reach(way);
      const widths = [...text].map(char => g.measureText(char).width + gap * size);
      const long = widths.reduce((a, b) => a + b, 0);
      if (long > total * 1.02) return [];
      let far = (total - long) * start;
      const at = distance => {
        for (let i = 1; i < way.length; i++) {
          const step = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
          if (distance <= step || i === way.length - 1) {
            const t = distance / (step || 1);
            return [mix(way[i - 1][0], way[i][0], t), mix(way[i - 1][1], way[i][1], t)];
          }
          distance -= step;
        }
        return way[0];
      };
      return [...text].map((char, i) => {
        const middle = far + widths[i] / 2;
        far += widths[i];
        const [ax, ay] = at(Math.max(0, middle - size));
        const [bx, by] = at(Math.min(total, middle + size));
        const [x, y] = at(middle);
        const turn = Math.atan2(by - ay, bx - ax);
        return { char, x: x - Math.sin(turn) * offset, y: y + Math.cos(turn) * offset, turn };
      });
    }

    // All lettering on the map: { text, x, y, turn, font, color }. The contours stop around it.
    function setType(sh) {
      const g = document.createElement('canvas').getContext('2d');
      const { names, summit, iceLine, home, streams } = map;
      const type = [];
      const u = sh.k;
      const font = (size, style = '') => `${style} ${size * u}px ${SERIF}`;
      const [sx, sy] = sh.place(summit[0], summit[1]);
      // A name goes where it covers least of what lies around: `dots` are places to keep clear.
      const { left, top, right, bottom } = SearcherSkins.searchBox();
      const path = map.trail.map(([x, y]) => sh.place(x, y));
      const roofs = map.houses.map(({ x, y }) => sh.place(x, y));
      const seat = (cx, cy, long, tall, dots, fars, rows) => {
        let best = null;
        for (const dx of [-1, 1]) {
          for (const dy of rows) {
            for (const far of fars) {
              const [x, y] = [cx + dx * far * u, cy + dy * u];
              const from = dx > 0 ? x : x - long;
              const hits = dots.filter(([px, py]) => px > from - 5 && px < from + long + 5 && Math.abs(py - y) < tall * u).length;
              let wet = 0;
              for (let q = 0; q <= 4; q++) if (sample(map.grid, map.water, (from + long * q / 4 - sh.x) / sh.s, (y - sh.y) / sh.s) > -5) wet++;
              const off = from < sh.frame.left + 8 || from + long > sh.W - 8 || y < 30 || y > sh.frame.bottom - 16;
              const under = from < right + 6 && from + long > left - 6 && y > top - 90 && y < bottom + 12;
              const worth = hits * 3 + wet * 2 + far / 30 + Math.abs(dy) / 60 + (off || under ? 1000 : 0);
              if (!best || worth < best.worth) best = { worth, x, y, align: dx > 0 ? 'left' : 'right' };
            }
          }
        }
        return best.worth < 1000 ? best : null;
      };
      const ice = iceLine.flatMap(([x, y]) => [-12, 0, 12].map(by => sh.place(x + by, y)));
      g.font = font(17);
      const crest = seat(sx, sy + 3 * u, g.measureText(names.peak).width, 20, [...path.filter(([x, y]) => Math.hypot(x - sx, y - sy) > 10 * u), ...ice], [11, 17], [0, -20, 22]);
      if (crest) {
        const { x, y, align } = crest;
        type.push({ text: names.peak, x, y: y - 8 * u, font: font(17), color: c.ink, align, halo: 8 });
        type.push({ text: String(Math.round(summit[2])), x, y: y + 8 * u, font: font(11.5), color: c.ink, align, halo: 6 });
      }
      const brooks = streams.map(line => line.map(([x, y]) => sh.place(x, y)));
      const along = (line, text, size, { halo = 3, clear, ...options }) => {
        g.font = font(size, 'italic');
        const letters = letter(g, sh, line, text, { size: size * u, ...options });
        if (!letters.length || letters.some(({ x, y }) => x < sh.frame.left + 8 || x > sh.W - 8 || y < 44 || y > sh.frame.bottom - 8)) return false;
        if (letters.some(({ turn }) => Math.cos(turn) < 0.1)) return false;
        if (letters.some(({ turn }, i) => i && Math.abs(turn - letters[i - 1].turn) > 0.24)) return false; // Too tight a bend.
        if (clear && letters.some(({ x, y }) => [...brooks, path, roofs].some(dots => dots.some(([px, py]) => Math.hypot(px - x, py - y) < 6.5 * u)))) return false;
        for (const { char, ...where } of letters) type.push({ text: char, ...where, font: g.font, color: c.name, align: 'center', halo });
        return true;
      };
      if (iceLine.length > 1) along(iceLine, names.ice, 11, { gap: 0.12, halo: 6 });
      along(map.arm, names.lake, 16, { gap: 0.3, start: 0.6 });
      streams.slice(0, 14).some(line => {
        const soft = smooth(line, 60);
        return [0.4, 0.65, 0.2].some(start => [-10, 10].some(offset => along(soft, names.stream, 10, { gap: 0.18, offset: offset * u, start, clear: true })));
      });
      const [hx, hy] = sh.place(home.x, home.y);
      g.font = font(13);
      const village = seat(hx, hy, g.measureText(names.village).width, 10, [...roofs, ...path, ...brooks.flat()], [16, 30, 46], [-34, -20, 0, 18, 32]);
      if (village) type.push({ text: names.village, x: village.x, y: village.y, align: village.align, font: font(13), color: c.ink, halo: 4 });
      for (const { x, y, turn, contour } of labelContours(sh, type)) {
        const [px, py] = sh.place(x, y);
        type.push({ text: String(contour.level), x: px, y: py, turn, font: font(8.6), color: blend(c['line-low'], c['line-high'], mix(0.6, 1, ease(map.base, map.summit[2], contour.level))), align: 'center', halo: 0 });
      }
      return type;
    }
    function drawType(g, sh, knock) {
      g.save();
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      if (knock) g.globalCompositeOperation = 'destination-out';
      for (const { text, x, y, turn = 0, font, color, align, halo } of sh.type) {
        if (knock && !halo) continue;
        g.save();
        g.translate(x, y);
        g.rotate(turn);
        g.font = font;
        g.textAlign = align;
        if (knock) {
          g.lineWidth = halo * sh.k;
          g.strokeText(text === ' ' ? 'n' : text, 0, 0); // Or a line between two words looks like a hyphen.
        } else {
          g.fillStyle = color;
          g.fillText(text, 0, 0);
        }
        g.restore();
      }
      g.restore();
    }

    // The path, the summit mark, houses, lettering and the margin of the sheet.
    function* paintOver(sh) {
      const g = sh.layer(sh.ratio);
      const u = sh.k;
      g.save();
      clip(g, sh);
      yield* inkRock(g, sh);
      yield;
      // The rock leaves room for the path.
      g.globalCompositeOperation = 'destination-out';
      g.lineWidth = 5 * u;
      g.beginPath();
      curve(g, sh, map.trail);
      g.stroke();
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = c.ink;
      g.lineWidth = 1.15 * u;
      g.lineCap = 'butt';
      g.setLineDash([5 * u, 2.4 * u]);
      g.beginPath();
      curve(g, sh, map.trail);
      g.stroke();
      g.setLineDash([]);
      drawType(g, sh, true);
      g.fillStyle = c.house;
      for (const { x, y, turn, long, wide } of map.houses) {
        g.save();
        g.translate(...sh.place(x, y));
        g.rotate(turn);
        g.fillRect(-wide / 2 * u, -long / 2 * u, wide * u, long * u);
        g.restore();
      }
      const [sx, sy] = sh.place(map.summit[0], map.summit[1]);
      g.fillStyle = c.paper;
      g.strokeStyle = c.ink;
      g.lineWidth = 1.1 * u;
      g.lineJoin = 'miter';
      g.beginPath();
      g.moveTo(sx, sy - 5.5 * u);
      g.lineTo(sx + 5 * u, sy + 3.2 * u);
      g.lineTo(sx - 5 * u, sy + 3.2 * u);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = c.ink;
      g.beginPath();
      g.arc(sx, sy + 0.3 * u, 0.9 * u, 0, TAU);
      g.fill();
      drawType(g, sh);
      g.restore();
      paintMargin(g, sh);
      return g.canvas;
    }

    function paintMargin(g, sh) {
      const { left, bottom } = sh.frame;
      g.save();
      g.lineCap = 'butt';
      g.strokeStyle = g.fillStyle = c.ink;
      drawRules(g, sh.frame, 1);
      // Kilometer marks, 100 units apart, numbered from the day.
      g.font = `9.5px ${SERIF}`;
      g.fillStyle = c.soft;
      g.lineWidth = 0.75;
      g.beginPath();
      const first = 500 + map.day;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let q = 0; q < 16; q++) {
        const [x, y] = sh.place(q * 100 + 20, q * 100 + 20);
        if (x > left + 8 && x < W - 60) {
          g.moveTo(x, bottom);
          g.lineTo(x, bottom + 6);
        }
        if (y > 70 && y < bottom - 8) {
          g.moveTo(left, y);
          g.lineTo(left - 6, y);
          g.save();
          g.translate(left - 15, y);
          g.rotate(-Math.PI / 2);
          g.fillText(String(first - q), 0, 0);
          g.restore();
        }
      }
      g.stroke();
      const y = bottom + 33;
      g.textAlign = 'left';
      g.fillStyle = c.ink;
      g.font = `17px ${SERIF}`;
      const title = map.names.lake;
      g.fillText(title, left, y);
      let x = left + g.measureText(title).width + 16;
      g.font = `11.5px ${SERIF}`;
      g.fillStyle = c.soft;
      const note = `Sheet ${map.day}, ${map.year}`;
      g.fillText(note, x, y + 1);
      x += g.measureText(note).width;
      // Scale bar.
      const km = 100 * sh.s;
      const bar = Math.max(x + 60, sh.place(CENTER[0], 0)[0] - km * 1.5);
      if (bar + km * 3 + 110 < W) {
        g.strokeStyle = g.fillStyle = c.ink;
        g.lineWidth = 0.75;
        g.strokeRect(bar, y - 1, km * 3, 4);
        g.fillRect(bar, y - 1, km / 2, 4);
        g.fillRect(bar + km, y - 1, km, 4);
        g.fillStyle = c.soft;
        g.textAlign = 'center';
        g.font = `10px ${SERIF}`;
        ['0', '1', '2', '3 km'].forEach((text, i) => g.fillText(text, bar + km * i, y - 10));
        if (bar + km * 3 + 330 < W) {
          g.textAlign = 'right';
          g.font = `11.5px ${SERIF}`;
          g.fillText(`Contour interval ${STEP} m`, W - 72, y + 1);
        }
      }
      g.restore();
    }

    // The relief is one small picture stretched over the sheet, so the sun can move cheaply.
    function newRelief() {
      const { w, h } = map.grid;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      const image = g.createImageData(w, h);
      const table = new Uint32Array(512);
      const [shade, sun] = [rgb(c.shade), rgb(c.sun)];
      for (let i = 0; i < 512; i++) {
        const value = (i - 256) / 200;
        const [r, gr, b] = value < 0 ? shade : sun;
        const alpha = value < 0 ? Math.min(1, -value) ** 1.15 * c['shade-ink'] : Math.min(1, value) * c['sun-ink'];
        table[i] = (Math.round(alpha * 255) << 24 | b << 16 | gr << 8 | r) >>> 0;
      }
      return { canvas, g, image, table, pixels: new Uint32Array(image.data.buffer), at: -1e9 };
    }
    function shine(relief) {
      const { east, south } = map;
      // North-west, swinging a little either way in five minutes.
      const turn = Math.PI * 0.25 + Math.sin(clock / 48) * 0.5;
      const [lx, ly] = [Math.cos(turn) * 200, Math.sin(turn) * 200];
      const { pixels, table } = relief;
      for (let i = 0; i < pixels.length; i++) pixels[i] = table[Math.max(0, Math.min(511, east[i] * lx + south[i] * ly + 256)) | 0];
      relief.g.putImageData(relief.image, 0, 0);
      relief.at = clock;
    }

    // Shows the lake as soon as its shore is known, and later its depths.
    function float(sh, now) {
      if (!sheet && map.shore) {
        sh.ink = sh.layer(sh.ratio);
        sh.ink.save();
        clip(sh.ink, sh);
        sh.lake = new Path2D();
        for (const line of map.shore) trail(sh.lake, sh, line);
        sh.lines = [...shoreLines(now)];
        sh.since = now;
        sheet = sh;
      }
      if (sheet && map.depths && !sh.deep) {
        sh.deep = true;
        sh.lines.push(...depthLines(now));
      }
    }
    function* plot() {
      const sh = newSheet();
      const first = !sheet && !still.matches;
      if (!map?.ready) {
        for (const _ of survey()) {
          if (first) float(sh, performance.now());
          yield;
        }
      }
      if (first) float(sh, performance.now());
      for (const contour of map.contours) contour.inks = null;
      sh.type = setType(sh);
      yield;
      sh.tints = paintTints(sh);
      yield;
      sh.relief = newRelief();
      shine(sh.relief);
      yield;
      sh.over = yield* paintOver(sh);
      yield;
      if (first) {
        sh.land = performance.now();
        sh.lines.push(...streamLines(sh.land), ...contourLines(sh.land));
        return;
      }
      // A later sheet replaces the one on screen when it is complete.
      sh.ink = sh.layer(sh.ratio);
      sh.ink.save();
      clip(sh.ink, sh);
      let count = 0;
      for (const line of [...shoreLines(0), ...depthLines(0), ...streamLines(0), ...contourLines(0)]) {
        line.ink(sh.ink, sh, line, 0, line.points.length / 2 - 1);
        if (++count % 60 === 0) yield;
      }
      finish(sh);
      sheet = sh;
    }
    function finish(sh) {
      drawType(sh.ink, sh, true);
      sh.ink.restore();
      sh.ink.drawImage(sh.over, 0, 0, W, H);
      sh.over = sh.lines = sh.lake = null;
      sh.done = true;
    }
    function grow(sh, now) {
      for (const line of sh.lines) {
        const last = line.points.length / 2 - 1;
        const to = Math.floor(ease(0, 1, (now - line.at) / line.span) * last);
        if (to <= line.done) continue;
        line.ink(sh.ink, sh, line, line.done, to);
        line.done = to;
      }
      sh.lines = sh.lines.filter(line => line.done < line.points.length / 2 - 1);
      if (!sh.land) return;
      drawType(sh.ink, sh, true);
      if (!sh.lines.length && now - sh.land > 900) finish(sh);
    }

    function drawWalker(ctx, sh) {
      const way = map.trail;
      map.length ??= reach(way);
      // Up and down again, with a rest at either end.
      const lap = map.length / 3.2 + 10;
      const t = ((clock + lap * 0.45) / lap) % 2;
      let far = clamp((t < 1 ? t : 2 - t) * 1.06 - 0.03) * map.length;
      for (let i = 1; i < way.length; i++) {
        const step = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
        if (far <= step || i === way.length - 1) {
          const [x, y] = sh.place(mix(way[i - 1][0], way[i][0], far / (step || 1)), mix(way[i - 1][1], way[i][1], far / (step || 1)));
          ctx.fillStyle = c.paper;
          ctx.beginPath();
          ctx.arc(x, y, 4.6 * sh.k, 0, TAU);
          ctx.fill();
          ctx.fillStyle = c.walker;
          ctx.beginPath();
          ctx.arc(x, y, 3.2 * sh.k, 0, TAU);
          ctx.fill();
          return;
        }
        far -= step;
      }
    }

    function resize(width, height) {
      W = width;
      H = height;
      stale = sheet ? performance.now() : 0;
      work = null;
    }

    const opened = SearcherSkins.opening();
    return SearcherSkins.canvasLayer({
      fps: 60,
      resize,
      colors: readColors,
      draw(ctx, t, dt) {
        if (!W || !H) return;
        const now = performance.now();
        // While the window edge is dragged the old sheet is only stretched.
        if (stale !== null && (!stale || still.matches || now - stale > 160)) {
          stale = null;
          if (sheet && !sheet.done) sheet = null; // Still drawing itself: start again.
          work = plot();
        }
        // With reduced motion there is only this frame, so all of it is drawn now.
        while (work && (still.matches || performance.now() - now < 11)) if (work.next().done) work = null;
        clock += dt;
        const part = opened();
        ctx.fillStyle = c.paper;
        ctx.fillRect(0, 0, W, H);
        if (!sheet?.done) drawRules(ctx, corner(), part);
        if (!sheet) return;
        if (!sheet.done) grow(sheet, now);
        const { frame, relief } = sheet;
        ctx.save();
        ctx.scale(W / sheet.W, H / sheet.H);
        if (sheet.lake) {
          ctx.save();
          clip(ctx, sheet);
          ctx.globalAlpha = ease(0, 1, (now - sheet.since) / 620);
          ctx.fillStyle = c.water;
          ctx.fill(sheet.lake, 'evenodd');
          ctx.restore();
        }
        if (!sheet.done && !sheet.land) {
          ctx.drawImage(sheet.ink.canvas, 0, 0, sheet.W, sheet.H);
          ctx.restore();
          return;
        }
        if (clock - relief.at > 0.5) {
          shine(relief);
          // A tab left open past midnight draws the new day's place.
          if (sheet.done && !work && new Date().getDate() !== map.date) {
            map = sheet = null;
            stale = 0;
            ctx.restore();
            return;
          }
        }
        const age = sheet.done ? 1 : (now - sheet.land) / 900;
        ctx.globalAlpha = ease(0, 0.7, age);
        ctx.drawImage(sheet.tints, 0, 0, sheet.W, sheet.H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(frame.left, 0, sheet.W, frame.bottom);
        ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        const { w, h } = map.grid;
        ctx.drawImage(relief.canvas, sheet.x - (PAD + 1.5) * sheet.s, sheet.y - (PAD + 1.5) * sheet.s, w * 3 * sheet.s, h * 3 * sheet.s);
        ctx.restore();
        ctx.globalAlpha = 1;
        ctx.drawImage(sheet.ink.canvas, 0, 0, sheet.W, sheet.H);
        ctx.globalAlpha = ease(0.3, 1, age);
        if (sheet.over) ctx.drawImage(sheet.over, 0, 0, sheet.W, sheet.H);
        clip(ctx, sheet);
        drawWalker(ctx, sheet);
        ctx.restore();
      },
    });
  },
});
