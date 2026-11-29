import React from 'react';
import { CATEGORIES, STITCHES } from '../stitches/definitions.js';
import { StitchSymbol } from '../stitches/symbols.jsx';

/* ============================================================
   MOBILE/TABLET: BOTTOM STITCH BAR
   Icon-only, horizontally scrolling replacement for the left
   sidebar. Tapping a stitch icon selects it and arms draw mode
   directly (the desktop sidebar behaves the same way) — the person
   then drags across the canvas to lay stitches. The tapped icon
   stays highlighted (kept "selected") until a different stitch or
   tool is chosen, so its active state persists across multiple
   draws. Category dividers are kept as thin inline labels rather
   than full section headers, to save vertical space in what is
   already a single 56px-tall strip.
   ============================================================ */
export function MobileStitchBar({ p, uk, tool, drawType, selectMobileDrawStitch }) {
  const isDrawModeFor = (id) => (tool === 'draw' || tool === 'circle' || tool === 'line') && drawType === id;
  // The bar has no Select button of its own: the Select tool (the arrow) is
  // the first button of the top toolbar, which is the way back to selection
  // mode after a stitch has been tapped here (tapping a stitch arms draw
  // mode, where dragging on empty canvas lays stitches instead of selecting).
  return (
    <div style={{
      display: 'flex', alignItems: 'stretch', background: p.pn, borderTop: `1px solid ${p.bd}`, flexShrink: 0,
    }}>
      <div style={{
        display: 'flex', alignItems: 'stretch', gap: 2,
        overflowX: 'auto', overflowY: 'hidden', WebkitOverflowScrolling: 'touch', padding: '6px', flex: 1, minWidth: 0,
      }}>
      {CATEGORIES.map(cat => {
        const catStitches = STITCHES.filter(s => s.cat === cat.id);
        if (catStitches.length === 0) return null;
        return (
          <React.Fragment key={cat.id}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, color: p.sub, textTransform: 'uppercase', letterSpacing: 0.4, padding: '0 4px', flexShrink: 0, writingMode: 'horizontal-tb', minWidth: 26, textAlign: 'center' }}>
              {cat.label}
            </div>
            {catStitches.map(s => {
              const active = isDrawModeFor(s.id);
              return (
                <button
                  key={s.id}
                  title={uk ? s.uk : s.us} aria-label={uk ? s.uk : s.us}
                  onClick={() => selectMobileDrawStitch(s.id)}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    gap: 1, width: 46, minWidth: 46, height: 52, flexShrink: 0, borderRadius: 8,
                    border: active ? `1.5px solid ${p.ac}` : '1.5px solid transparent',
                    background: active ? p.sel : 'transparent', cursor: 'pointer', padding: 0,
                  }}
                >
                  <StitchSymbol type={s.id} color={active ? p.ac : p.st} size={24} />
                  <span style={{ fontSize: 8, color: active ? p.ac : p.sub, fontWeight: active ? 700 : 400, whiteSpace: 'nowrap' }}>{uk ? s.ukAbbr : s.usAbbr}</span>
                </button>
              );
            })}
          </React.Fragment>
        );
      })}
      </div>
    </div>
  );
}
