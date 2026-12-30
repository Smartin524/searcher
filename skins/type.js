"use strict";

// Today's date as a Swiss poster (after Müller-Brockmann, Odermatt & Tissi, Weingart).
// The day is one gigantic numeral, cropped by the page. The search box is the cutting guide:
// the sheet is cut along its edges, and the loose part is printed in reverse and pushed
// aside. How far tells the minute: like a station clock it moves on once a minute, and
// falls back into register on the hour.
SearcherSkins.define('type', {
  mount() {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

    /* ---------- The numerals ---------- */

    // Drawn for this skin: a heavy grotesque, 1000 units high, stems 236 and bars 190 thick.
    // Round shapes overshoot by 14. Each has its advance width and outline.
    const SIX = 'M694 292H458C446 214 414 174 364 174C276 174 234 262 230 432C272 374 334 344 412 344C590 344 708 478 708 670C708 880 566 1014 358 1014C122 1014 0 842 0 510C0 170 134 -14 368 -14C558 -14 680 100 694 292ZM356 520C280 520 236 578 236 674C236 770 280 828 356 828C430 828 472 770 472 674C472 578 430 520 356 520Z';
    const DIGITS = [
      [708, 'M354 -14C590 -14 708 166 708 500C708 834 590 1014 354 1014C118 1014 0 834 0 500C0 166 118 -14 354 -14ZM354 174C270 174 236 262 236 500C236 738 270 826 354 826C438 826 472 738 472 500C472 262 438 174 354 174Z'],
      [462, 'M0 178C142 176 232 124 252 0H462V1000H216V344H0Z'],
      [694, 'M6 372C6 130 136 -14 354 -14C562 -14 692 108 692 296C692 436 622 526 494 626C394 704 332 748 302 806H694V1000H0C0 790 92 688 258 560C386 462 450 404 450 304C450 226 414 178 352 178C278 178 242 244 242 372Z'],
      [702, 'M16 318C20 112 150 -14 346 -14C546 -14 672 92 672 258C672 356 622 432 534 470C640 504 702 590 702 704C702 892 558 1014 348 1014C134 1014 0 886 0 672H236C238 770 280 828 350 828C420 828 464 778 464 702C464 612 412 566 312 566H252V396H308C396 396 438 352 438 280C438 212 402 174 346 174C282 174 248 224 246 318Z'],
      [762, 'M382 0H652V614H762V804H652V1000H420V804H0V600ZM420 614V262L192 614Z'],
      [706, 'M104 0H656V194H286L266 366C308 332 360 314 420 314C594 314 706 444 706 652C706 876 562 1014 342 1014C140 1014 6 900 0 718H238C246 786 284 828 344 828C422 828 466 766 466 658C466 554 424 496 350 496C300 496 262 518 238 560H34Z'],
      [708, SIX],
      [680, 'M0 0H680V188C508 396 406 676 386 1000H132C154 692 262 424 444 200H0Z'],
      [712, 'M356 -14C554 -14 682 90 682 256C682 352 632 430 550 468C652 506 712 594 712 706C712 894 566 1014 356 1014C146 1014 0 894 0 706C0 594 60 506 162 468C80 430 30 352 30 256C30 90 158 -14 356 -14ZM356 164C296 164 258 208 258 282C258 356 296 398 356 398C416 398 454 356 454 282C454 208 416 164 356 164ZM356 562C284 562 240 612 240 694C240 780 284 832 356 832C428 832 472 780 472 694C472 612 428 562 356 562Z'],
      [708, SIX],
    ];
    const GAP = 34;
    function setNumeral(day) {
      const path = new Path2D();
      let width = -GAP;
      for (const digit of String(day)) {
        const [advance, outline] = DIGITS[digit];
        const x = width + GAP;
        // The nine is the six turned upside down.
        const turn = digit === '9' ? new DOMMatrix([-1, 0, 0, -1, x + advance, 1000]) : new DOMMatrix([1, 0, 0, 1, x, 0]);
        path.addPath(new Path2D(outline), turn);
        width = x + advance;
      }
      return { path, width };
    }

    /* ---------- The layouts ---------- */

    // fit: width of the numeral as a share of the page, unless that makes it lower or higher
    // than the two `tall` limits. It hangs from the page edges given by left/right and
    // top/bottom, or is turned around a centre.
    // cut: the loose part of the sheet, above or below the search box or the band it is on.
    // push: how far that part has moved, as a share of the page, at the end of the hour.
    const ONE = [
      { fit: 9, tall: [1.4, 1.4], left: -0.02, top: -0.05, cut: 'below', push: 0.16, note: 'right' },
      { fit: 9, tall: [1.42, 1.42], right: -0.04, bottom: -0.1, cut: 'band', push: -0.16, note: 'left', skip: 1 },
      { fit: 9, tall: [1.6, 1.6], turn: 14, cx: 0.3, cy: 0.5, cut: 'above', push: 0.16, note: 'right', skip: 4 },
    ];
    const TWO = [
      { fit: 1.08, tall: [1.25, 1.36], left: -0.03, bottom: -0.1, cut: 'above', push: 0.15, note: 'left' },
      { fit: 1.16, tall: [1.3, 1.4], right: -0.05, bottom: -0.12, cut: 'below', push: -0.15, note: 'left' },
      { fit: 1.12, tall: [1.2, 1.4], turn: -14, cx: 0.5, cy: 0.52, cut: 'below', push: 0.13, note: 'right' },
    ];
    // Ground and numeral. The loose part is printed the other way round.
    const INKS = [['yellow', 'black'], ['paper', 'blue'], ['green', 'paper'], ['pink', 'black']];
    // At night the sheet is black, the numeral a dark shade of the color, and only the loose
    // part has the full ink.
    const NIGHT_INKS = ['yellow', 'blue', 'green', 'pink'];
    const MONTHS = ['January 一月', 'February 二月', 'March 三月', 'April 四月', 'May 五月', 'June 六月', 'July 七月', 'August 八月', 'September 九月', 'October 十月', 'November 十一月', 'December 十二月'];
    const DAYS = ['Sunday 星期日', 'Monday 星期一', 'Tuesday 星期二', 'Wednesday 星期三', 'Thursday 星期四', 'Friday 星期五', 'Saturday 星期六'];
    const FACE = '"Helvetica Neue", Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif';

    let W = 0;
    let H = 0;
    let c = {};
    let night = false;
    const probe = document.createElement('canvas').getContext('2d');

    function compose(now) {
      const day = now.getDate();
      const serial = Math.round(Date.UTC(now.getFullYear(), now.getMonth(), day) / 864e5);
      const layouts = day < 10 ? ONE.filter(item => item.skip !== day) : TWO;
      const layout = layouts[serial % layouts.length];
      const [ground, ink, full] = night
        ? [c.black, c[NIGHT_INKS[serial % 4] + '-dim'], c[NIGHT_INKS[serial % 4]]]
        : INKS[serial % 4].map(name => c[name]);
      const { path, width } = setNumeral(day);
      const k = clamp(layout.fit * W / width, layout.tall[0] * H / 1000, layout.tall[1] * H / 1000);
      const box = SearcherSkins.searchBox();
      const place = new DOMMatrix();
      if (layout.turn) {
        place.translateSelf(layout.cx * W, layout.cy * H).rotateSelf(layout.turn).scaleSelf(k).translateSelf(-width / 2, -500);
      } else {
        const x = 'left' in layout ? layout.left * W : W - width * k - layout.right * W;
        let y = 'top' in layout ? layout.top * H : H - 1000 * k - layout.bottom * H;
        // A five or seven is lost without its top bar, an eleven without its flags; those
        // should also end well above the cut.
        if (/[57]/.test(day)) y = Math.max(y, -90 * k);
        if (day === 11) y = box.top - 0.09 * H - 344 * k;
        place.translateSelf(x, y).scaleSelf(k);
      }
      const numeral = new Path2D();
      numeral.addPath(path, place);
      const part = {
        above: [0, 0, W, box.top],
        band: [0, box.top, W, box.bottom - box.top],
        below: [0, box.bottom, W, H - box.bottom],
      }[layout.cut];
      const loose = [full || ink, ground];
      const lines = [DAYS[now.getDay()], MONTHS[now.getMonth()]];
      return { key: now.toDateString(), push: layout.push * W, ground, ink, loose, numeral, part, note: setNote(numeral, layout, box, lines) };
    }

    // Weekday and month hang beside the search box, on the part of the sheet that stays put.
    // They look for a place where no edge of the numeral runs through them, in two lines or
    // else in a narrow stack of four; then again with less air around them.
    function setNote(numeral, layout, box, lines) {
      const u = clamp(Math.min(W / 1440, H / 820), 0.7, 2);
      const size = Math.round(21 * u);
      const lead = Math.round(size * 1.25);
      const margin = Math.round(24 * u);
      const shortcuts = 150; // Half the width they need.
      const sides = layout.note === 'left' ? ['left', 'right'] : ['right', 'left'];
      probe.font = `700 ${size}px ${FACE}`;
      let best = null;
      const stack = lines.flatMap(line => line.split(' '));
      for (const [set, air] of [[lines, 0.4], [stack, 0.4], [lines, 0.15], [stack, 0.15]]) {
        const pad = size * air;
        const width = Math.max(...set.map(line => probe.measureText(line).width));
        const height = lead * (set.length - 1) + size;
        const rows = [];
        if (layout.cut !== 'above') for (let y = Math.round(box.top - size * 0.5 - height); y > 60; y -= size / 4) rows.push(y);
        if (layout.cut !== 'below') for (let y = Math.round(box.bottom + size * 0.5); y < H - height - 60; y += size / 4) rows.push(y);
        for (const y of rows) {
          for (const align of sides) {
            const x = align === 'left' ? margin : W - margin - width;
            if (y < box.bottom && x < W / 2 + shortcuts && x + width > W / 2 - shortcuts) continue;
            let inside = 0;
            for (let i = 0; i <= 8; i++) {
              for (let j = 0; j <= 4; j++) {
                if (probe.isPointInPath(numeral, x - pad + (width + 2 * pad) * i / 8, y - pad + (height + 2 * pad) * j / 4)) inside++;
              }
            }
            const found = { x: align === 'left' ? margin : W - margin, y: y + size * 0.86, align, size, lead, lines: set, inside };
            if (inside === 0 || inside === 45) return found; // Clear of the numeral, or well inside it.
            if (!best || Math.abs(inside - 22.5) > Math.abs(best.inside - 22.5)) best = found;
          }
        }
      }
      return best;
    }

    /* ---------- Printing ---------- */

    function print(ctx, sheet, push) {
      const { ground, ink, loose, numeral, part, note } = sheet;
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ink;
      ctx.fill(numeral);
      if (note) {
        // Where an edge does cross the type, it changes color with the ground.
        const write = under => {
          ctx.fillStyle = night || under === c.black || under === c.blue ? c.paper : c.black;
          note.lines.forEach((line, i) => ctx.fillText(line, note.x, note.y + i * note.lead));
        };
        ctx.font = `700 ${note.size}px ${FACE}`;
        ctx.textAlign = note.align;
        if (note.inside < 45) write(ground);
        if (note.inside > 0) {
          ctx.save();
          ctx.clip(numeral);
          ctx.fillStyle = ink;
          ctx.fillRect(note.x - W / 2, note.y - note.size, W, note.lead * note.lines.length + note.size);
          write(ink);
          ctx.restore();
        }
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(...part);
      ctx.clip();
      ctx.fillStyle = loose[0];
      ctx.fillRect(...part);
      ctx.translate(push, 0);
      ctx.fillStyle = loose[1];
      ctx.fill(numeral);
      ctx.restore();
    }
    // The new sheet comes off the press from the top.
    function roll(ctx, sheet, push, progress) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, Math.round(H * progress)); // On a whole pixel, or its edge shows as a hairline.
      ctx.clip();
      ctx.translate(0, -H * 0.18 * (1 - progress));
      print(ctx, sheet, push);
      ctx.restore();
    }

    /* ---------- The day ---------- */

    let sheet = null;
    let last = null;         // Yesterday's sheet, while today's is printed over it.
    let rolled = SearcherSkins.opening();
    let context = null;
    // The finished page as a bitmap, good until something moves.
    const proof = document.createElement('canvas');
    let proofed = false;
    // The loose part goes from one place to another, both 0..1 of its travel.
    const slide = { from: 0, to: 0, start: 0, span: 0, minute: -1 };

    function shift(now, time) {
      const minute = now.getMinutes();
      if (minute !== slide.minute) {
        const first = slide.minute < 0;
        slide.from = first ? 0 : slide.at;
        slide.to = minute / 60;
        slide.start = time + (first ? 160 : 0);
        slide.span = first ? 1100 : minute ? 500 : 1600;
        slide.minute = minute;
      }
      const x = still.matches ? 1 : clamp((time - slide.start) / slide.span);
      const eased = x < 0.5 ? 8 * x ** 4 : 1 - 8 * (1 - x) ** 4;
      slide.at = slide.from + (slide.to - slide.from) * eased;
      return x === 1;
    }
    function draw(ctx) {
      context = ctx;
      const now = new Date();
      const time = performance.now();
      const key = now.toDateString();
      if (sheet && sheet.key !== key) {
        last = still.matches ? null : sheet;
        rolled = () => { const x = clamp((performance.now() - time) / 900); return 1 - (1 - x) ** 5; };
        sheet = null;
        slide.minute = -1;
      }
      if (!sheet) {
        sheet = compose(now);
        proofed = false;
      }
      const settled = shift(now, time);
      const progress = still.matches ? 1 : rolled();
      if (!settled || progress < 1) {
        proofed = false;
        if (progress === 1) last = null;
        if (last) print(ctx, last, last.push * 59 / 60);
        if (progress < 1) roll(ctx, sheet, sheet.push * slide.at, progress);
        else print(ctx, sheet, sheet.push * slide.at);
        return;
      }
      if (!proofed) {
        proofed = true;
        proof.width = ctx.canvas.width;
        proof.height = ctx.canvas.height;
        const pen = proof.getContext('2d');
        pen.scale(proof.width / W, proof.height / H);
        print(pen, sheet, sheet.push * slide.at);
      }
      ctx.drawImage(proof, 0, 0, W, H);
    }

    const stop = SearcherSkins.canvasLayer({
      fps: 75,
      resize(width, height) {
        W = width;
        H = height;
        sheet = last = null;
      },
      colors() {
        night = dark.matches;
        for (const name of ['paper', 'black', ...NIGHT_INKS, ...NIGHT_INKS.map(name => `${name}-dim`)]) c[name] = SearcherSkins.cssVar(`--sk-${name}`);
        sheet = last = null;
      },
      draw,
    });
    // Without motion only one frame is drawn, so midnight has to ask for the next.
    let timer = 0;
    function turnPage() {
      clearTimeout(timer);
      const now = new Date();
      if (still.matches && sheet.key !== now.toDateString()) {
        context.clearRect(0, 0, W, H);
        draw(context);
      }
      timer = setTimeout(turnPage, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now + 50);
    }
    turnPage();
    document.addEventListener('visibilitychange', turnPage);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', turnPage);
      stop();
    };
  },
});
