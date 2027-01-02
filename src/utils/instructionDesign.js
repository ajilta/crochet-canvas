import { STITCHES, stitchLabel } from '../stitches/definitions';
import { canvasDimsFor } from '../stitches/dimensions';
import { uid } from './helpers';
import { groupConsecutive } from '../instructions/buildInstructions';

// Stitches that can be used in a row. mr is the circle start, flo/blo are notes.
export const ROW_STITCHES = STITCHES.filter(s => s.cat !== 'notation' && s.id !== 'mr');
export const abbrOf = (s, uk) => (uk ? s.ukAbbr : s.usAbbr) + (s.id === 'scPlus' ? '+' : '');
export const LIMITS = { rows: 60, count: 200, repeat: 100, total: 2500, chain: 200, ring: 20 };
export const findStitch = (text, uk) => {
  const t = String(text).trim().toLowerCase();
  return ROW_STITCHES.find(s => [abbrOf(s, uk), uk ? s.uk : s.us].some(v => v.toLowerCase() === t));
};
export const whole = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };

// [stitches used from the row below, stitches made]; null = can't be counted (fan).
function uses(id) {
  if (id === 'fan') return null;
  if (id === 'ch' || id === 'picot') return [0, 0];
  const m = id.match(/(\d)(Inc|Dec)$/);
  if (!m) return [1, 1];
  return m[2] === 'Inc' ? [1, +m[1]] : [+m[1], 1];
}

/* spec: { shape:'flat'|'circle', start:'mr'|'ch', chain, rows:[{ groups:[{ repeat, steps:[{count, stitch}] }] }] } */
export function parseSpec(spec, uk) {
  const errors = [], warnings = [], rows = [];
  const flat = spec.shape === 'flat', word = flat ? 'Row' : 'Round';
  const mr = !flat && spec.start === 'mr';
  let chain = 0, total = 0;
  if (!mr) {
    const [lo, hi] = flat ? [1, LIMITS.chain] : [3, LIMITS.ring];
    chain = whole(spec.chain, lo, hi);
    if (!chain) errors.push(`Starting chain must be ${lo}\u2013${hi}.`);
  }
  let below = flat ? chain : null;
  spec.rows.forEach((row, i) => {
    const name = `${word} ${i + 2}`;
    const turn = whole(row.turn || 0, 0, LIMITS.ring);
    if (turn === null) errors.push(`${name}: ${flat ? 'turning' : 'starting'} ch must be 0\u2013${LIMITS.ring}.`);
    const ids = Array(turn || 0).fill('ch');
    let used = 0, made = 0, byTotal = 0, countable = true, chained = !!turn;
    row.groups.forEach(g => {
      const rep = whole(g.repeat, 1, LIMITS.repeat);
      if (!rep) errors.push(`${name}: repeat must be 1\u2013${LIMITS.repeat}.`);
      g.steps.forEach(st => {
        const s = findStitch(st.stitch, uk), n = whole(st.count, 1, LIMITS.count);
        if (!s) errors.push(`${name}: ${st.stitch ? `"${st.stitch}" is not a known stitch` : 'choose a stitch'}.`);
        if (!n) errors.push(`${name}: stitch count must be 1\u2013${LIMITS.count}.`);
      });
      for (let r = 0; r < (rep || 0) && total + ids.length <= LIMITS.total; r++) {
        g.steps.forEach(st => {
          const s = findStitch(st.stitch, uk), n = whole(st.count, 1, LIMITS.count);
          for (let k = 0; s && k < (n || 0); k++) {
            ids.push(s.id);
            const u = uses(s.id);
            if (!u) countable = false;
            else {
              used += u[0]; made += u[1];
              byTotal += u[1] > 1 ? 1 / u[1] : u[0]; // an increase count read as stitches made
            }
            if (s.id === 'ch') chained = true;
          }
        });
      }
    });
    total += ids.length;
    // A closing slip stitch in a round joins it; it is not one of the round's stitches.
    for (let k = ids.length - 1; !flat && k > 0 && ids[k] === 'sl'; k--) { used--; made--; byTotal--; }
    if (!flat && ids.length && ids.length < 3) errors.push(`${name}: a round needs at least 3 stitches.`);
    // An increase count may be entered as the stitches it ends with (10 over 5 for 2-st increases).
    let asTotal = false;
    if (countable && below !== null) {
      const bad = flat && i === 0 ? used > below : !chained && used !== below;
      asTotal = bad && Math.abs(byTotal - below) < 1e-9;
      if (bad && !asTotal) warnings.push(`${name} works into ${used} stitches, but there ${below === 1 ? 'is' : 'are'} ${below} below.`);
    }
    below = countable && !chained ? (asTotal ? used : made) : null;
    rows.push({ ids, turn: turn || 0, made: countable ? made : null });
  });
  if (total + chain > LIMITS.total) errors.push(`Too many stitches (limit ${LIMITS.total}).`);
  return { errors: [...new Set(errors)], warnings, rows, chain, mr, flat };
}

// Same wording as the written instructions, including "[dc, ch] 3 times".
export const rowText = (ids, uk) => groupConsecutive(ids.map(type => ({ type })), uk).join(', ');

// The turning (or starting) chain entered for a row is one vertical unit. Chains typed as
// stitches are units of their own, like any other stitch.
function toUnits({ ids, turn: n }) {
  const stack = n && n < ids.length ? n : 0;
  const rest = ids.slice(stack).map(id => ({ id }));
  // ch 1 and ch 2 don't count as a stitch, so they sit outside the shared columns.
  return { hang: stack && stack < 3 ? { id: 'ch', stack } : null, core: stack >= 3 ? [{ id: 'ch', stack }, ...rest] : rest };
}
const pitch = () => canvasDimsFor('ch').w + 3; // leaves a small gap between stacked chains
const slot = u => Math.max(18, (u.stack ? canvasDimsFor('ch').h : canvasDimsFor(u.id).w) + 5);
const height = u => (u.stack ? u.stack * pitch() : canvasDimsFor(u.id).h);
// Chains and slip stitches sit level with the top of the tallest stitch.
const sitsOnTop = id => id === 'ch' || id === 'sl';
const measure = r => {
  const units = r.hang ? [r.hang, ...r.core] : r.core;
  const plain = units.filter(u => !u.stack && !sitsOnTop(u.id));
  const top = Math.max(0, ...plain.map(height)) || Math.max(...units.map(height));
  return { top, h: Math.max(top, ...units.map(height)) };
};
// Sizing for rounds, following Repeat Pattern: a tall stitch stands on a thin stem, so only its
// head needs the full width, and each round is as small as it can be without stitches touching.
const RING_GAP = 1;
// A slip stitch closing a round takes no space of its own; it is tucked beside the first stitch.
function splitJoin(row) {
  const all = row.hang ? [row.hang, ...row.core] : row.core;
  let k = all.length;
  while (k > 1 && all[k - 1].id === 'sl') k--;
  return [all.slice(0, k), all.slice(k)];
}
const unitsOf = row => splitJoin(row)[0];
// Smallest angle a unit needs on a round whose inner radius is r.
function angleFor(u, r, top) {
  const d = canvasDimsFor(u.stack ? 'ch' : u.id), head = u.stack ? d.h : d.w;
  const foot = !u.stack && d.h >= 30 ? 3 : head;
  const lift = !u.stack && sitsOnTop(u.id) ? top - d.h : 0;
  return Math.max((foot + RING_GAP) / (r + lift), (head + RING_GAP) / (r + lift + height(u)));
}
// Smallest radius, from min upward, at which fits(radius) holds.
function smallest(min, fits) {
  if (fits(min)) return min;
  let lo = min, hi = 20000;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  return hi;
}
// A starting chain counts as one stitch, so it is spaced like the other stitches of its round.
const spacedAs = units => {
  const like = units.find(u => !u.stack && u.id !== 'ch') || units.find(u => !u.stack);
  return units.map(u => (u.stack && like ? like : u));
};
// Angles shared by the run of rounds (same count) starting at round i.
function runAngles(rows, i, from) {
  const count = unitsOf(rows[i]).length;
  const needs = [];
  let r = from;
  for (let j = i; j < rows.length && unitsOf(rows[j]).length === count; j++) {
    const units = spacedAs(unitsOf(rows[j])), { top, h } = measure(rows[j]);
    r = smallest(r, x => units.reduce((a, u) => a + angleFor(u, x, top), 0) <= 2 * Math.PI);
    units.forEach((u, k) => { needs[k] = Math.max(needs[k] || 0, angleFor(u, r, top)); });
    r += h + RING_GAP;
  }
  const sum = needs.reduce((a, b) => a + b, 0);
  return needs.map(v => (v * 2 * Math.PI) / sum);
}

// Lays the parsed rows out around (0,0). Flat rows run bottom-up, alternating from left-to-right;
// rounds run counter-clockwise.
export function layoutDesign(parsed, color) {
  const items = [];
  const add = (type, x, y, extra) => items.push({ id: uid(), type, x, y, color, rotation: 0, gap: 38, scaleX: 1, scaleY: 1, curve: 0, ...extra });
  const all = parsed.rows.map(toUnits);
  const chainRow = { hang: null, core: Array(parsed.chain).fill({ id: 'ch' }) };
  const rows = parsed.mr ? all : [chainRow, ...all];
  if (parsed.flat) {
    // Each row is placed on the stitch tops of the row below. "tog" stitches sit between the tops
    // they join and leave one top. An increase takes as many columns as the stitches it makes, so a
    // run of them sits over alternate stitches, and it is centred under those stitches.
    const col = canvasDimsFor('ch').w + 1;
    const wide = u => (u.stack ? canvasDimsFor('ch').h : canvasDimsFor(u.id).w) + 1;
    const shape = u => {
      const m = !u.stack && u.id.match(/(\d)(Inc|Dec)$/);
      if (m) return { n: +m[1], inc: m[2] === 'Inc' };
      return { n: u.id === 'fan' ? 3 : u.id === 'picot' ? 0 : 1, inc: u.id === 'fan' };
    };
    let base = 0, tops = []; // x of each stitch top in the row below, left to right
    rows.forEach((row, i) => {
      const stack = row.hang || (row.core[0].stack ? row.core[0] : null);
      const rest = stack && !row.hang ? row.core.slice(1) : row.core;
      const { top, h } = measure(row), lineId = uid(), dir = i % 2 === 0 ? 1 : -1;
      const below = dir === 1 ? [...tops] : [...tops].reverse(), made = [];
      const topAt = k => {
        if (!below.length) return k * col * dir;
        const j = Math.max(0, Math.min(k, below.length - 1));
        return below[j] + (k - j) * col * dir;
      };
      let reach = top; // height of the stitch placed last, where a slip stitch goes
      const place = (u, at) => {
        if (u.stack) {
          const own = uid();
          for (let k = 0; k < u.stack; k++) add('ch', at, base - pitch() * (k + 0.5), { rotation: 90, lineId: own, stackId: own });
        } else {
          // Other chains go at the top of the row; a slip stitch is level with the stitch before it.
          const up = u.id === 'sl' ? reach : sitsOnTop(u.id) ? top : height(u);
          add(u.id, at, base - (sitsOnTop(u.id) ? up - height(u) / 2 : height(u) / 2), { lineId });
          reach = up;
        }
      };
      const need = rest.reduce((a, u) => a + shape(u).n, 0);
      let t = 0, last = null;
      if (stack) {
        // Over the end stitch below, unless the stitches alone already cover every top.
        const over = i === 0 || need !== below.length;
        const at = over ? topAt(0) : topAt(0) - col * dir;
        if (over) { t = 1; made.push(at); }
        place(stack, at);
        last = { x: at, w: wide(stack) };
      }
      const start = items.length;
      rest.forEach(u => {
        const { n, inc } = shape(u), w = inc ? Math.max(wide(u), n * col) : wide(u);
        let x = (n === 0 ? (last ? last.x : topAt(t)) : inc ? topAt(t) : (topAt(t) + topAt(t + n - 1)) / 2);
        // Never closer than the two symbols allow.
        if (last) x = dir * Math.max(dir * x, dir * last.x + (last.w + w) / 2);
        place(u, x);
        if (inc) for (let k = 0; k < n; k++) made.push(x + (k - (n - 1) / 2) * col);
        else if (n) made.push(x);
        last = { x, w };
        t += n;
      });
      // A row that grows or shrinks stays centred over the row below.
      if (!stack && below.length && need !== below.length && made.length) {
        const mid = a => (Math.min(...a) + Math.max(...a)) / 2;
        const move = mid(below) - mid(made);
        items.slice(start).forEach(it => { it.x += move; });
        made.forEach((v, k) => { made[k] = v + move; });
      }
      tops = made.sort((a, b) => a - b);
      base -= h + 12;
    });
    return items;
  }
  let outer = parsed.mr ? canvasDimsFor('mr').h / 2 : 5;
  if (parsed.mr) add('mr', 0, 0);
  let slots = [], tops = []; // tops: angle of each stitch top on the round below
  rows.forEach((row, i) => {
    const units = unitsOf(row), { top, h } = measure(row), ringId = uid(), from = outer + RING_GAP;
    if (i === 0 || units.length !== unitsOf(rows[i - 1]).length) slots = runAngles(rows, i, from);
    let sum = 0;
    const even = slots.map(v => (sum += v) - v / 2);
    const centres = tops.length === units.length ? tops : even;
    const gap = k => (centres[(k + 1) % units.length] - centres[k] + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
    const sized = spacedAs(units);
    // With a closing slip stitch, the gap from the last stitch round to the first is made just wide
    // enough to hold it, and the other stitches share out the rest of the circle.
    const size = u => canvasDimsFor(u.stack ? 'ch' : u.id);
    const joins = splitJoin(row)[1], last = units[units.length - 1], wrap = gap(units.length - 1);
    const end = last.stack || sitsOnTop(last.id) ? top : height(last);
    const across = u => (u.stack ? size(u).h : size(u).w);
    const tight = x => joins.reduce((a, u) => a + size(u).w + 1, (across(units[0]) + across(last)) / 2 + 1) /
      (x + end - (joins.length ? size(joins[0]).h / 2 : 0));
    const squeeze = x => (joins.length ? (2 * Math.PI - tight(x)) / (2 * Math.PI - wrap) : 1);
    const inner = smallest(from, x => squeeze(x) > 0 && sized.every((u, k) => (joins.length && k === units.length - 1) ||
      (angleFor(u, x, top) + angleFor(sized[(k + 1) % units.length], x, top)) / 2 <= gap(k) * squeeze(x) + 1e-9));
    const spread = centres.map(c => centres[0] + (c - centres[0]) * squeeze(inner));
    // Keep the last stitch short of the top, where the written instructions start reading.
    const turnBack = Math.min(0, 2 * Math.PI - 0.01 - spread[spread.length - 1]);
    const drawn = spread.map(c => c + turnBack);
    tops = units.flatMap((u, k) => {
      const m = !u.stack && u.id.match(/(\d)Inc$/), n = m ? +m[1] : 1;
      const width = Math.min(gap(k), gap((k + units.length - 1) % units.length)) * squeeze(inner);
      return Array.from({ length: n }, (_, j) => drawn[k] + ((j - (n - 1) / 2) * width) / n);
    });
    let reach = top;
    units.forEach((u, k) => {
      const a = -drawn[k];
      const put = (r, turn) => add(u.id, r * Math.sin(a), -r * Math.cos(a), { ringId, rotation: ((a * 180) / Math.PI + turn + 360) % 360 });
      if (u.stack) for (let j = 0; j < u.stack; j++) put(inner + pitch() * (j + 0.5), 90);
      else {
        const up = u.id === 'sl' ? reach : sitsOnTop(u.id) ? top : height(u);
        put(inner + (sitsOnTop(u.id) ? up - height(u) / 2 : height(u) / 2), 0);
        reach = up;
      }
    });
    let beside = units[0].stack ? size(units[0]).h : size(units[0]).w; // width used up clockwise of the start
    beside /= 2;
    joins.forEach(u => {
      const r = inner + reach - size(u).h / 2, a = -drawn[0] + (beside + 1 + size(u).w / 2) / r;
      beside += size(u).w;
      add(u.id, r * Math.sin(a), -r * Math.cos(a), { ringId, join: true, rotation: ((a * 180) / Math.PI + 360) % 360 });
    });
    outer = inner + h;
  });
  return items;
}
