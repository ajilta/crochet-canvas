import { canvasDimsFor } from '../stitches/dimensions';
import { stitchLabel } from '../stitches/definitions';
import { fitCircle } from '../utils/rings';

/* ============================================================
   INSTRUCTION GENERATION
   Turns placed canvas stitches into plain-text pattern
   instructions — pure geometry, no AI. Two modes:
     - flat/row-based (default): rows clustered by baseline
       (bottom-edge) proximity, read bottom-to-top from the
       start stitch, alternating direction
     - circular/radial (when start stitch is a Magic Ring):
       concentric rings clustered by inner-edge (near-center-
       edge) proximity, read counterclockwise by default
   ============================================================ */

/* Rows are horizontal bands, anchored by each row's TALLEST stitch —
   not built by sweeping bottom-to-top and merging whatever is within
   reach of the immediately preceding item. That bottom-up sweep breaks
   down for a common charting pattern: multiple short stitches (e.g.
   two chains) stacked vertically in a single column, occupying the
   same "row slot" as a single tall stitch (e.g. hdc) in a neighboring
   column. A stacked-short-stitches column should always join the row
   its column-neighbors belong to — it should never spawn a new row on
   its own, even though the stack's own footprint looks like two short
   rows in isolation.

   Approach: process stitches tallest-first, so a row's tall "anchor"
   stitches establish that row's vertical span (top-to-bottom of the
   tallest member placed so far) before shorter stitches are
   considered. Each remaining stitch then joins the first existing row
   whose span it falls within (by center or by any span overlap,
   with a small tolerance for hand-placement jitter); only if it
   doesn't overlap any existing row does it start a new one. This
   naturally pulls a stacked short-stitch column into the row defined
   by its neighboring tall stitches, while two genuinely separate
   short-stitch rows (with no tall anchor nearby) still stay distinct
   from each other, since neither one's narrow span reaches the
   other's. */
function clusterRowsByY(sts) {
  if (sts.length === 0) return [];
  const withDims = sts.map(s => {
    const dims = canvasDimsFor(s.type, s);
    // A chain turned upright (vertical turning chain) is as tall as it is wide.
    const d = s.type === 'ch' && s.rotation % 180 === 90 ? { h: dims.w } : dims;
    const ys = s.stackId ? sts.filter(o => o.stackId === s.stackId && Math.abs(o.x - s.x) < 2).map(o => o.y) : [s.y];
    return { ...s, _h: d.h, _top: Math.min(...ys) - d.h / 2, _bot: Math.max(...ys) + d.h / 2 };
  });
  const tallestFirst = withDims.slice().sort((a, b) => b._h - a._h);

  const rows = [];
  function joinExistingRow(s) {
    for (const row of rows) {
      const margin = Math.max(3, s._h * 0.3);
      const centerInBand = s.y >= row.top - margin && s.y <= row.bot + margin;
      const overlap = Math.min(s._bot, row.bot) - Math.max(s._top, row.top);
      if (centerInBand || overlap > 0) return row;
    }
    return null;
  }
  tallestFirst.forEach(s => {
    const existing = joinExistingRow(s);
    if (existing) {
      existing.items.push(s);
      existing.top = Math.min(existing.top, s._top);
      existing.bot = Math.max(existing.bot, s._bot);
    } else {
      rows.push({ top: s._top, bot: s._bot, items: [s] });
    }
  });

  rows.sort((a, b) => (b.top + b.bot) / 2 - (a.top + a.bot) / 2);
  return rows.map(r => ({ avgBot: r.bot, items: r.items }));
}

/* Rings are clustered by each stitch's CENTER radius (distance from
   the ring's center) — not by inner edge, and not by a tallest-first
   radial band. Two earlier approaches were tried and rejected here:

   - A tallest-first radial BAND (mirroring clusterRowsByY) let one
     tall stitch's full height dominate the comparison — a single dc
     post (~66px) could span right across a 7-sc round sitting just
     outside the Magic Ring, collapsing mr/sc/dc into one miscounted
     round whenever the rounds were closer together than about half
     that stitch's height.

   - Clustering by INNER edge (near-center edge) fixed that, but broke
     a different, equally common case: a starting/turning chain placed
     at the SAME visual radius as its round's other stitches (e.g. a
     few chains sitting among 13 dc, all the same distance from
     center — exactly how someone naturally places a round-opening
     chain next to its dc). A short chain's inner edge sits close to
     its own center distance, while a tall dc's inner edge sits far
     inside its own center distance (its post reaches back toward the
     ring center); two stitches placed at an IDENTICAL radius but
     different heights ended up with wildly different inner edges,
     and got split into separate rounds even though the person placed
     them at the same distance specifically because they're the same
     round.

   Plain center radius avoids both failure modes: stitches placed at
   the same distance from center — regardless of height — cluster
   together (fixing the chain-at-same-radius case), while stitches at
   a genuinely different, deliberately-chosen radius stay separate
   (still correctly splitting mr/sc/dc), since the tolerance is a
   fraction of the SHORTER stitch's height rather than being dominated
   by whichever stitch is tallest. */
function clusterRingsByRadius(sts, fraction) {
  fraction = fraction || 0.6;
  const withDims = sts.map(s => ({ ...s, _h: canvasDimsFor(s.type, s).h }))
      .sort((a, b) => a._r - b._r);

  const rings = [];
  withDims.forEach(s => {
    const last = rings[rings.length - 1];
    if (last) {
      const ringMinH = Math.min(...last.items.map(it => it._h), s._h);
      const tol = Math.max(3, ringMinH * fraction);
      if (Math.abs(s._r - last.avgR) <= tol) {
        last.items.push(s);
        last.avgR = last.items.reduce((sum, it) => sum + it._r, 0) / last.items.length;
        return;
      }
    }
    rings.push({ avgR: s._r, items: [s] });
  });
  return rings;
}

function angleFromCenter(center, s) {
  let a = (Math.atan2(-(s.y - center.y), s.x - center.x) * 180) / Math.PI;
  if (a < 0) a += 360;
  return a;
}

function sortRingByDirection(ringItems, center, dir) {
  const withA = ringItems.map(s => ({ s, a: angleFromCenter(center, s) }));
  if (dir === 'ltr') {
    withA.sort((x, y) => ((90 - x.a + 360) % 360) - ((90 - y.a + 360) % 360));
  } else {
    withA.sort((x, y) => ((x.a - 90 + 360) % 360) - ((y.a - 90 + 360) % 360));
  }
  return withA.map(o => o.s);
}

/* Moves a chain run sitting at a round's starting seam to the FRONT of
   that round's already angularly-sorted stitch list — matching the
   real crochet convention that a round's starting/turning chain (e.g.
   "ch 3, counts as first dc") is always worked and read BEFORE the
   round's other stitches, standing in for the round's first tall
   stitch, rather than wherever pure angular position happens to place
   it. Confirmed against published pattern conventions: a round
   beginning "Ch 3 (counts as first dc)" always lists the chain first.

   sortRingByDirection reads a round starting from a fixed reference
   angle and going around; a chain cluster placed just BEFORE that
   reference angle (i.e. the last thing worked before the round
   wraps back to its start) lands at the very END of the sorted list,
   not the front — even though, worked in sequence, it's the chain
   that begins that position in the round. Only a chain run touching
   the wrap-around seam (the front of the order, or the back — which
   is adjacent to the front once the ring closes) is treated as a
   starting chain and promoted. A chain group anywhere else in the
   middle of the round (e.g. forming a chain-space between stitches,
   like a shell's "3 dc, ch 2, 3 dc") is left exactly where it is —
   only the round's actual starting position is affected, per the
   person's explicit scoping of this behavior to circular rounds. */
function promoteStartingChain(ordered) {
  // A closing slip stitch drawn beside the start is still read last.
  const joins = ordered.filter(s => s.join);
  if (joins.length && joins.length < ordered.length) {
    return [...promoteStartingChain(ordered.filter(s => !s.join)), ...joins];
  }
  if (ordered.length === 0 || ordered[0].type === 'ch') return ordered;
  let trailingChainStart = ordered.length;
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i].type === 'ch') trailingChainStart = i;
    else break;
  }
  if (trailingChainStart === ordered.length) return ordered;
  return [...ordered.slice(trailingChainStart), ...ordered.slice(0, trailingChainStart)];
}

/* "Anchor" stitches (sc, hdc, dc, tr, dtr — the structural stitches
   that define a round's own radius) vs "attach" stitches (chain, slip
   stitch — stitches that don't have their own consistent radius, and
   instead sit wherever they're worked relative to a neighboring
   anchor: a turning/starting chain stacked out from center, a
   chain-loop off a dc, a slip stitch closing back into the round's
   start). Splitting these two categories out is what lets a round
   with chains scattered across a WIDE range of radii (e.g. a starting
   chain stacked radially, or a repeating "dc, ch" shell/spike unit)
   still resolve into one coherent round instead of fragmenting purely
   by radius, which is how plain radius-clustering was originally
   built and works fine for rounds made entirely of anchor stitches. */
const ANCHOR_STITCH_TYPES = new Set(['sc', 'scPlus', 'hdc', 'dc', 'tr', 'dtr', 'customSvg']);

function distXY(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

/* Detects mutually-clustered groups (2+ items) among attach-type
   stitches globally, BEFORE ring assignment — via single-linkage
   nearest-neighbor growth, so a radially-stacked starting-chain group
   moves as ONE unit rather than having individual members
   independently claimed by whichever ring's anchor happens to be
   nearest to each one in isolation (which can split a deliberate
   stack across two rounds when one member sits at a radius that's a
   near-tie between two rings' own anchors).

   Slip stitches are excluded from this test: a joining slip stitch is
   drawn centrally near the whole start/close neighborhood by nature,
   so it ends up close to BOTH a genuine starting-chain stack and a
   neighboring anchor's own companion chain — including it here
   bridges candidates together that don't actually belong in the same
   cluster. Slip stitches are assigned separately (nearest-anchor,
   always read last in that round's text).

   A candidate joins a growing cluster only when clearly closer to the
   cluster than to any anchor (under 60% of its own nearest-anchor
   distance) — loose enough to capture a genuine radial stack, tight
   enough that ordinary "one companion chain per anchor" stitches
   don't chain together into a false cluster. */
function detectAttachClusters(attach, allAnchors) {
  const clusterable = attach.filter(it => it.type !== 'sl');
  const remaining = clusterable.slice();
  const clusters = [];
  while (remaining.length) {
    const seed = remaining.shift();
    const cluster = [seed];
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = remaining.length - 1; i >= 0; i--) {
        const cand = remaining[i];
        const dToCluster = Math.min(...cluster.map(c => distXY(c, cand)));
        const dToNearestAnchor = Math.min(...allAnchors.map(a => distXY(a, cand)));
        if (dToCluster < dToNearestAnchor * 0.6) {
          cluster.push(cand);
          remaining.splice(i, 1);
          grew = true;
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

/* Finds the largest angular gap between a ring's anchor stitches —
   this is where a round's starting/turning chain and closing slip
   stitch naturally live, since the person leaves that space free of
   the round's regular repeat stitches. */
function findSeam(anchorsByAngle) {
  const n = anchorsByAngle.length;
  let best = { gap: -1, start: 0, end: 0 };
  for (let i = 0; i < n; i++) {
    const a1 = anchorsByAngle[i]._a, a2 = anchorsByAngle[(i + 1) % n]._a;
    const gap = (a2 - a1 + 360) % 360;
    if (gap > best.gap) best = { gap, start: a1, end: a2 };
  }
  return best;
}

function inSeam(a, seam) {
  if (seam.start <= seam.end) return a >= seam.start && a <= seam.end;
  return a >= seam.start || a <= seam.end;
}

/* A stray chain near a starting-chain cluster can genuinely be closer
   (by raw distance) to that cluster than to its own neighboring
   anchor, purely by coincidence of hand placement, even though it's
   actually that anchor's regular companion chain. Distance alone
   can't reliably resolve this in every case — confirmed by testing
   several geometric signals (angular-offset consistency with the
   round's other anchor/companion pairs, distance to the round's own
   closing slip stitch, distance to the cluster's centroid) which
   either disagreed with each other or were statistically tied. The
   deciding signal is screen-space horizontal position: when two
   candidates are comparably close to the cluster, prefer whichever
   sits further left (smaller x). */
function resolveAmbiguousExtraMember(cluster, strayCandidates) {
  if (strayCandidates.length === 0) return null;
  const distances = strayCandidates.map(c => ({ c, d: Math.min(...cluster.map(s => distXY(c, s))) }));
  distances.sort((a, b) => a.d - b.d);
  const closest = distances[0];
  const comparable = distances.filter(x => x.d <= closest.d * 1.3);
  if (comparable.length === 1) return closest.c;
  comparable.sort((a, b) => a.c.x - b.c.x);
  return comparable[0].c;
}

/* Collapses a repeating consecutive cycle of 2+ already-grouped parts
   (e.g. ['dc', 'ch', 'dc', 'ch', ...]) into standard crochet bracket
   notation: "[dc, ch] 13 times" — matching real pattern convention
   for repeat groups (brackets for a set of instructions repeated a
   given number of times, e.g. "[sc, inc] 3 times"). Only collapses
   cycles of length 2 or more; a single repeating stitch (cycle length
   1) is already handled by groupConsecutive's own "N stitch" counting
   above, so re-collapsing those here would be redundant. Requires at
   least 3 consecutive repeats of the cycle before bracketing — a
   cycle repeated only twice is short enough to just read plainly
   ("dc, ch, dc, ch"), and bracket notation earns its keep once
   spelling everything out gets genuinely tedious. Scans left to
   right and can find multiple separate repeat groups within one
   line (e.g. "[dc, ch] 3 times, sc, [hdc, ch] 3 times"). */
function collapseRepeats(parts, minRepeats) {
  minRepeats = minRepeats || 3;
  const out = [];
  let i = 0;
  while (i < parts.length) {
    let bestCycleLen = 0, bestRepeatCount = 0;
    const maxCycleLen = Math.floor((parts.length - i) / minRepeats);
    for (let cycleLen = 2; cycleLen <= maxCycleLen; cycleLen++) {
      const cycle = parts.slice(i, i + cycleLen);
      let repeatCount = 1;
      let pos = i + cycleLen;
      while (pos + cycleLen <= parts.length) {
        const next = parts.slice(pos, pos + cycleLen);
        if (next.every((p, idx) => p === cycle[idx])) {
          repeatCount++;
          pos += cycleLen;
        } else break;
      }
      if (repeatCount >= minRepeats && repeatCount > bestRepeatCount) {
        bestCycleLen = cycleLen;
        bestRepeatCount = repeatCount;
      }
    }
    if (bestCycleLen > 0) {
      const cycle = parts.slice(i, i + bestCycleLen);
      out.push(`[${cycle.join(', ')}] ${bestRepeatCount} times`);
      i += bestCycleLen * bestRepeatCount;
    } else {
      out.push(parts[i]);
      i++;
    }
  }
  return out;
}

/* Label for any placed stitch in written instructions: a built-in stitch
   uses its US/UK abbreviation (or full name); an imported SVG stitch uses
   the name the person gave it (defaults to the file's name). */
export function itemLabel(it, uk, full) {
  if (it.type === 'customSvg') return String(it.name || '').trim() || 'custom stitch';
  return stitchLabel(it.type, uk, full);
}

export function groupConsecutive(orderedSts, uk) {
  const parts = [];
  let i = 0;
  while (i < orderedSts.length) {
    const type = orderedSts[i].type;
    if (type === 'picot') {
      parts.push('ch3, sl st');
      i += 1;
      continue;
    }
    const label = itemLabel(orderedSts[i], uk, false);
    let count = 1;
    while (i + count < orderedSts.length && orderedSts[i + count].type !== 'picot' && itemLabel(orderedSts[i + count], uk, false) === label) count++;
    // Chain is conventionally written abbreviation-first, with the count
    // AFTER — "ch 2", "ch1", "Ch 21" — confirmed against real published
    // patterns. This differs from other stitches, which are written
    // count-first when repeated ("5 hdc" = work an hdc in each of the
    // next 5 stitches). Only 'ch' gets this special-cased ordering;
    // every other stitch keeps its existing count-first format.
    if (type === 'ch') {
      parts.push(count > 1 ? `${label} ${count}` : label);
    } else {
      parts.push(count > 1 ? `${count} ${label}` : label);
    }
    i += count;
  }
  return collapseRepeats(parts);
}

/* Builds one round's instruction parts. When the round has enough
   structural stitches (3+ anchors) and at least one chain sitting in
   its largest angular gap (its "seam" — where a starting/turning
   chain and closing slip stitch naturally live), this separates:
   the starting-chain cluster (read first, ordered by radius — as
   chains stacked outward from center are actually worked), the rest
   of the round in normal angular reading order starting right after
   the cluster, and any slip stitch (read last, since a slip stitch
   always closes/joins). Each segment is grouped SEPARATELY so two
   same-type runs from different segments never silently merge into
   one inflated count across the segment boundary (e.g. the starting
   chain's own count merging with an unrelated companion chain that
   happens to sit right next to it in angular order).

   Falls back to the simpler existing plain-angular-sort behavior when
   there isn't enough structure (too few anchors, or no chains sitting
   in the seam) to justify the seam-based analysis. */
function buildRoundText(ring, center, dir, uk) {
  const anchorItems = ring.items.filter(it => ANCHOR_STITCH_TYPES.has(it.type));
  const attachItems = ring.items.filter(it => !ANCHOR_STITCH_TYPES.has(it.type));

  if (anchorItems.length < 3 || attachItems.length === 0) {
    const ordered = promoteStartingChain(sortRingByDirection(ring.items, center, dir));
    return groupConsecutive(ordered, uk);
  }

  const anchorsByAngle = anchorItems.slice().sort((a, b) => a._a - b._a);
  const seam = findSeam(anchorsByAngle);
  const candidates = attachItems.filter(it => it.type !== 'sl' && inSeam(it._a, seam));
  const nonCandidates = attachItems.filter(it => it.type !== 'sl' && !inSeam(it._a, seam));
  const slItemsInRing = attachItems.filter(it => it.type === 'sl');

  if (candidates.length === 0) {
    const ordered = promoteStartingChain(sortRingByDirection(ring.items, center, dir));
    return groupConsecutive(ordered, uk);
  }

  const localClusters = detectAttachClusters(candidates, anchorsByAngle);
  localClusters.sort((a, b) => b.length - a.length);
  let cluster = localClusters[0] || [];
  const strayFromClusters = localClusters.slice(1).flat();

  const extra = resolveAmbiguousExtraMember(cluster, strayFromClusters);
  const stray = strayFromClusters.filter(c => c !== extra);
  if (extra) cluster = [...cluster, extra];

  if (cluster.length === 0) {
    const ordered = promoteStartingChain(sortRingByDirection(ring.items, center, dir));
    return groupConsecutive(ordered, uk);
  }

  const clusterSorted = cluster.slice().sort((a, b) => a._r - b._r);
  const restAttach = [...nonCandidates, ...stray];
  const rest = [...anchorsByAngle, ...restAttach];
  const clusterEdgeAngle = dir === 'ltr'
      ? Math.min(...cluster.map(c => c._a))
      : Math.max(...cluster.map(c => c._a));
  const nearestAnchorToClusterEdge = anchorsByAngle.reduce((best, a) => {
    const d = dir === 'ltr'
        ? ((a._a - clusterEdgeAngle) % 360 + 360) % 360
        : ((clusterEdgeAngle - a._a) % 360 + 360) % 360;
    return d < best.d ? { d, a } : best;
  }, { d: Infinity, a: null }).a;
  const seamRef = nearestAnchorToClusterEdge ? nearestAnchorToClusterEdge._a : seam.end;
  const restOrdered = rest.slice().sort((a, b) => {
    const ka = dir === 'ltr' ? ((a._a - seamRef) % 360 + 360) % 360 : ((seamRef - a._a) % 360 + 360) % 360;
    const kb = dir === 'ltr' ? ((b._a - seamRef) % 360 + 360) % 360 : ((seamRef - b._a) % 360 + 360) % 360;
    return ka - kb;
  });

  return [
    ...groupConsecutive(clusterSorted, uk),
    ...groupConsecutive(restOrdered, uk),
    ...groupConsecutive(slItemsInRing, uk),
  ];
}

/* Instruction lines as {text, dir, circular} entries. `text` is the pattern
   wording only (no arrows). `dir` ('ltr' | 'rtl', null when it doesn't
   apply) is the reading direction of that row/round — kept separate so the
   Instructions panel can show it as an on-screen guide without it ever
   becoming part of the copied, edited, printed or exported text. */
export function buildInstructionEntries(items, startStId, direction, uk) {
  const sts = items.filter(it => it.type !== 'text');
  if (sts.length === 0) return [];

  let startSt = startStId ? sts.find(s => s.id === startStId) : null;
  /* If no stitch has been explicitly marked as the start, but the
     pattern contains exactly one Magic Ring stitch, treat that as the
     round's center automatically. Without this, an unmarked circular
     pattern fell all the way through to the row-based logic below —
     which clusters purely by Y position and has no concept of a
     center or radius — and produced one garbled "row" reading straight
     across the whole circle (mixing mr/sc/dc in canvas left-to-right
     order) instead of correctly-separated rounds. A Magic Ring is an
     unambiguous structural signal that the pattern is circular, so
     this only needs the person's explicit "Mark as Start" click when
     there's real ambiguity (multiple mr stitches) — not for every
     circular pattern by default. */
  if (!startSt) {
    const mrStitches = sts.filter(s => s.type === 'mr');
    if (mrStitches.length === 1) startSt = mrStitches[0];
  }

  /* Circle-tool rings: every stitch from one Circle drag shares a ringId,
     and each ring is exactly one round — so a ring is read as its own
     round (in angular order) instead of being guessed at from stitch
     positions. Rounds are numbered outward from the centre. The centre is
     the Magic Ring when there is one; with no Magic Ring and no marked
     start, a chart made only of Circle-tool rings is circular too, centred
     on its innermost ring (and its first round is that ring). Stitches
     placed by hand (no ringId) keep going through the original
     position-based logic below, so older charts read exactly as before. */
  const ringedById = {};
  sts.forEach(s => { if (s.ringId) (ringedById[s.ringId] = ringedById[s.ringId] || []).push(s); });
  const mrStart = startSt && startSt.type === 'mr' ? startSt : null;
  const ringsOnlyCircular = !startSt && Object.keys(ringedById).length > 0 && sts.every(s => s.ringId);

  if (mrStart || ringsOnlyCircular) {
    let center;
    if (mrStart) {
      center = { x: mrStart.x, y: mrStart.y };
    } else {
      let innermost = null;
      Object.keys(ringedById).forEach(id => {
        const f = fitCircle(ringedById[id]);
        if (!innermost || f.r < innermost.r) innermost = f;
      });
      center = { x: innermost.cx, y: innermost.cy };
    }
    const others = sts.filter(s => !mrStart || s.id !== mrStart.id).map(s => ({
      ...s,
      _r: Math.hypot(s.x - center.x, s.y - center.y),
      _a: angleFromCenter(center, s),
    }));
    const looseOthers = others.filter(s => !s.ringId);
    const ringedOthers = others.filter(s => s.ringId);
    const anchors = looseOthers.filter(s => ANCHOR_STITCH_TYPES.has(s.type));
    const attach = looseOthers.filter(s => !ANCHOR_STITCH_TYPES.has(s.type));

    const rings = clusterRingsByRadius(anchors);

    if (anchors.length === 0 && attach.length > 0) {
      /* Hand-placed stitches with no structural (sc/hdc/dc...) stitch to
         anchor a round on — keep them as one round rather than dropping them. */
      rings.push({ avgR: attach.reduce((a, it) => a + it._r, 0) / attach.length, items: attach.slice() });
    } else {
      /* Radially-stacked chain clusters (e.g. a starting chain drawn as
         several chains stacked outward from center) are detected and
         moved as ONE unit — assigned to whichever ring wins a MAJORITY
         vote among the cluster's own members' individual nearest
         anchors, not whichever single (member, anchor) pair happens to
         be closest overall. The latter lets one member's own near-tie
         between two rings decide the whole cluster's fate even when
         every other member unambiguously points elsewhere — exactly
         the case where one stack member sits at a radius that's a
         coin-flip between two rings, while its stack-mates are not. */
      const attachClusters = detectAttachClusters(attach, anchors);
      attachClusters.forEach(cluster => {
        const votes = new Map();
        cluster.forEach(item => {
          let bestAnchor = null, bestD = Infinity;
          anchors.forEach(a => { const d = Math.hypot(item.x - a.x, item.y - a.y); if (d < bestD) { bestD = d; bestAnchor = a; } });
          if (bestAnchor) {
            const ringIdx = rings.findIndex(r => r.items.some(it => it.id === bestAnchor.id));
            if (ringIdx >= 0) votes.set(ringIdx, (votes.get(ringIdx) || 0) + 1);
          }
        });
        let winnerIdx = -1, winnerCount = -1;
        votes.forEach((count, idx) => { if (count > winnerCount) { winnerCount = count; winnerIdx = idx; } });
        if (winnerIdx >= 0) cluster.forEach(item => rings[winnerIdx].items.push(item));
      });

      /* Slip stitches are excluded from cluster detection (see
         detectAttachClusters) and assigned separately via simple
         nearest-anchor, so they aren't silently dropped from output. */
      attach.filter(it => it.type === 'sl').forEach(item => {
        let bestAnchor = null, bestD = Infinity;
        anchors.forEach(a => { const d = Math.hypot(item.x - a.x, item.y - a.y); if (d < bestD) { bestD = d; bestAnchor = a; } });
        if (bestAnchor) {
          const ring = rings.find(r => r.items.some(it => it.id === bestAnchor.id));
          if (ring) ring.items.push(item);
        }
      });
    }

    // Circle-tool rings: one round per ring, added AFTER the position-based
    // assignment above so hand-placed stitches can never be pulled into one.
    const ringedGroups = {};
    ringedOthers.forEach(it => { (ringedGroups[it.ringId] = ringedGroups[it.ringId] || []).push(it); });
    Object.keys(ringedGroups).forEach(id => {
      const its = ringedGroups[id];
      rings.push({ avgR: its.reduce((a, it) => a + it._r, 0) / its.length, items: its, ringed: true });
    });

    rings.sort((a, b) => a.avgR - b.avgR);
    const effectiveDirection = direction === 'auto' ? 'rounds' : direction;
    const lines = mrStart ? [{ text: `Round 1: ${stitchLabel(mrStart.type, uk, false)}.`, dir: null, circular: true }] : [];
    const firstRnd = mrStart ? 2 : 1;
    rings.forEach((ring, idx) => {
      let dir;
      if (effectiveDirection === 'ltr') dir = 'ltr';
      else if (effectiveDirection === 'rtl') dir = 'rtl';
      else if (effectiveDirection === 'rounds') dir = 'rtl';
      else dir = idx % 2 === 0 ? 'rtl' : 'ltr';
      const parts = ring.ringed
          ? groupConsecutive(promoteStartingChain(sortRingByDirection(ring.items, center, dir)), uk)
          : buildRoundText(ring, center, dir, uk);
      lines.push({ text: `Round ${idx + firstRnd}: ${parts.join(', ')}.`, dir, circular: true });
    });
    return lines;
  }

  const rowsAscending = clusterRowsByY(sts);

  let rows = rowsAscending;
  if (startSt) {
    let idx = rowsAscending.findIndex(r => r.items.some(s => s.id === startSt.id));
    if (idx === -1) idx = 0;
    const distFromTop = idx;
    const distFromBottom = rowsAscending.length - 1 - idx;
    if (distFromBottom <= distFromTop) {
      rows = rowsAscending.slice().reverse();
      idx = rows.length - 1 - idx;
    }
    rows = [...rows.slice(idx), ...rows.slice(0, idx)];
  }

  const effectiveDirection = direction === 'auto' ? 'alt' : direction;

  function edgeDirection(rowSts, anchorSt) {
    if (!anchorSt || !rowSts || rowSts.length === 0) return 'rtl';
    const xs = rowSts.map(s => s.x);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    return (anchorSt.x - minX) <= (maxX - anchorSt.x) ? 'ltr' : 'rtl';
  }
  const anchorDir = edgeDirection(rows.length ? rows[0].items : [], startSt);
  const opposite = (d) => (d === 'ltr' ? 'rtl' : 'ltr');

  const lines = [];
  rows.forEach((row, rowIdx) => {
    const rowSts = row.items.slice();
    let dir;
    if (effectiveDirection === 'ltr') dir = 'ltr';
    else if (effectiveDirection === 'rtl') dir = 'rtl';
    else if (effectiveDirection === 'rounds') dir = anchorDir;
    else dir = rowIdx % 2 === 0 ? anchorDir : opposite(anchorDir);

    rowSts.sort((a, b) => dir === 'ltr' ? a.x - b.x : b.x - a.x);
    const rowLabel = effectiveDirection === 'rounds' ? `Round ${rowIdx + 1}` : `Row ${rowIdx + 1}`;
    lines.push({ text: `${rowLabel}: ${groupConsecutive(rowSts, uk).join(', ')}.`, dir, circular: false });
  });
  return lines;
}

/* Plain instruction text only (what copy / edit / print / PDF use). */
export function buildInstructions(items, startStId, direction, uk) {
  return buildInstructionEntries(items, startStId, direction, uk).map(e => e.text);
}

/* Short on-screen description of a line's reading direction. */
export function directionHint(entry) {
  if (!entry.dir) return null;
  if (entry.circular) return entry.dir === 'rtl' ? '\u21BA counter-clockwise' : '\u21BB clockwise';
  return entry.dir === 'rtl' ? '\u2190 right to left' : '\u2192 left to right';
}
