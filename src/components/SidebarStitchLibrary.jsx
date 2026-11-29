import React, { useState } from 'react';
import { CATEGORIES, STITCHES } from '../stitches/definitions.js';
import { StitchSymbol } from '../stitches/symbols.jsx';

/* ============================================================
   LEFT SIDEBAR: STITCH LIBRARY (desktop)
   Works exactly like the mobile bottom bar: touching/clicking a
   stitch arms draw mode for it (the row stays highlighted), and
   touching/clicking the same stitch again turns draw mode off.
   ============================================================ */
export function SidebarStitchLibrary({ p, uk, tool, drawType, selectMobileDrawStitch, library, loadFromLibrary, deleteFromLibrary, askConfirm }) {
  const isDrawModeFor = (id) => (tool === 'draw' || tool === 'circle' || tool === 'line') && drawType === id;
  const [query, setQuery] = useState('');
  const filtered = STITCHES.filter(s => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const name = (uk ? s.uk : s.us).toLowerCase();
    const abbr = (uk ? s.ukAbbr : s.usAbbr).toLowerCase();
    return name.includes(q) || abbr.includes(q);
  });

  return (
    <div style={{ width: 230, minWidth: 230, background: p.pn, borderRight: `1px solid ${p.bd}`, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ padding: 8 }}>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search stitches"
          style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', fontSize: 12, borderRadius: 6, border: `1px solid ${p.bd}`, background: p.cv, color: p.tx }} />
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '0 6px 8px' }}>
        {CATEGORIES.map(cat => {
          const catStitches = filtered.filter(s => s.cat === cat.id);
          if (catStitches.length === 0) return null;
          return (
            <div key={cat.id} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: p.sub, textTransform: 'uppercase', letterSpacing: 0.5, padding: '6px 4px 3px' }}>{cat.label}</div>
              {catStitches.map(s => {
                const active = isDrawModeFor(s.id);
                return (
                  <button key={s.id} type="button"
                    title={uk ? s.uk : s.us} aria-label={uk ? s.uk : s.us} aria-pressed={active}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, padding: '4px 4px', borderRadius: 6, width: '100%',
                      textAlign: 'left', cursor: 'pointer', touchAction: 'manipulation', font: 'inherit',
                      border: active ? `1.5px solid ${p.ac}` : '1.5px solid transparent',
                      background: active ? p.sel : 'transparent',
                    }}
                    onMouseEnter={e => { if (!active) e.currentTarget.style.background = p.hi; }}
                    onMouseLeave={e => { e.currentTarget.style.background = active ? p.sel : 'transparent'; }}
                    onClick={() => selectMobileDrawStitch(s.id)}
                  >
                    <StitchSymbol type={s.id} color={active ? p.ac : p.st} size={26} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, color: active ? p.ac : p.tx, fontWeight: active ? 700 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{uk ? s.uk : s.us}</div>
                      <div style={{ fontSize: 10, color: p.sub }}>{uk ? s.ukAbbr : s.usAbbr}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {library.length > 0 && (
        <div style={{ borderTop: `1px solid ${p.bd}`, maxHeight: '38%', overflow: 'auto', padding: '6px' }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: p.sub, textTransform: 'uppercase', letterSpacing: 0.5, padding: '4px 4px' }}>My Library</div>
          {library.map(entry => (
            <div key={entry.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px', borderRadius: 6 }}
              onMouseEnter={e => e.currentTarget.style.background = p.hi}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              <div onClick={() => askConfirm(`Add "${entry.name}" to the canvas?`, () => loadFromLibrary(entry))} title="Add this pattern's stitches to the canvas" style={{ flex: 1, minWidth: 0, cursor: 'pointer', fontSize: 11.5, color: p.tx, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.name}</div>
              <span onClick={() => askConfirm(`Delete "${entry.name}" from your library?`, () => deleteFromLibrary(entry.id))} style={{ cursor: 'pointer', color: p.sub, fontSize: 12 }}>&#10005;</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
