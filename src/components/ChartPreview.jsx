import React from 'react';
import { TEXT_FONT_STACK, itemHalfExtent, measureTextLabel } from '../export/svgExport.js';
import { CANVAS_DIMS, canvasDimsFor } from '../stitches/dimensions.js';
import { renderSymbol } from '../stitches/symbols.jsx';

export function ChartPreview({ items, maxW, maxH, p }) {
  maxW = maxW || 160; maxH = maxH || 110;
  if (!items || items.length === 0) {
    return (
      <div style={{ width: maxW, height: maxH, display: 'flex', alignItems: 'center', justifyContent: 'center', color: p.sub, fontSize: 11, background: p.cv, border: `1px solid ${p.bd}`, borderRadius: 6 }}>
        No stitches
      </div>
    );
  }
  // Bounds cover each item's real footprint (stitch size, rotation, and the
  // measured size of text labels), not just its centre point, so nothing at
  // the edges is cut off. Labels are never drawn below 6px so they stay
  // readable, which makes them larger than true scale in a small preview; the
  // loop below refines the scale until the bounds already include that.
  let minX = 0, maxX = 1, minY = 0, maxY = 1, scaleGuess = 1;
  for (let pass = 0; pass < 5; pass++) {
    const minFont = pass === 0 ? 0 : 6 / scaleGuess;
    const ext = items.map(i => itemHalfExtent(i, minFont));
    minX = Math.min(...items.map((i, k) => i.x - ext[k].hw)) - 6; maxX = Math.max(...items.map((i, k) => i.x + ext[k].hw)) + 6;
    minY = Math.min(...items.map((i, k) => i.y - ext[k].hh)) - 6; maxY = Math.max(...items.map((i, k) => i.y + ext[k].hh)) + 6;
    scaleGuess = Math.min(maxW / Math.max(1, maxX - minX), maxH / Math.max(1, maxY - minY));
  }
  const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
  const scale = Math.min(maxW / bw, maxH / bh);
  const w = bw * scale, h = bh * scale;
  return (
    <div style={{ width: maxW, height: maxH, display: 'flex', alignItems: 'center', justifyContent: 'center', background: p.cv, border: `1px solid ${p.bd}`, borderRadius: 6, overflow: 'hidden' }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {items.map(it => {
          const cx = (it.x - minX) * scale, cy = (it.y - minY) * scale;
          if (it.type === 'text') {
            const tm = measureTextLabel(it.content, it.fontSize);
            const drawnSize = Math.max(6, (it.fontSize || 16) * scale);
            return <text key={it.id} x={cx} y={cy + tm.shift * (drawnSize / (it.fontSize || 16))} textAnchor="middle" fontFamily={TEXT_FONT_STACK} fontSize={drawnSize} fill={it.color || p.tx} transform={`rotate(${it.rotation || 0} ${cx} ${cy})`}>{it.content}</text>;
          }
          if (it.type === 'customSvg') {
            const cdims = canvasDimsFor('customSvg', it);
            const cw = cdims.w * (it.scaleX || 1) * scale * 0.8, ch = cdims.h * (it.scaleY || 1) * scale * 0.8;
            return (
              <image key={it.id} href={it.svgDataUri} x={cx - cw / 2} y={cy - ch / 2} width={cw} height={ch}
                transform={it.rotation ? `rotate(${it.rotation} ${cx} ${cy})` : undefined} />
            );
          }
          return (
            <g key={it.id} transform={`translate(${cx} ${cy}) rotate(${it.rotation || 0}) scale(${(it.scaleX || 1) * scale * 0.8} ${(it.scaleY || 1) * scale * 0.8}) translate(${CANVAS_DIMS[it.type] ? -canvasDimsFor(it.type).w / 2 : -19} ${CANVAS_DIMS[it.type] ? -canvasDimsFor(it.type).h / 2 : -19})`}>
              {renderSymbol(it.type, it.color || p.st, { curve: it.curve, canvas: !!CANVAS_DIMS[it.type] })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
