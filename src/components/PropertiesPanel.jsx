import React, { useState, useEffect } from 'react';
import { STITCH_MAP, stitchLabel } from '../stitches/definitions';
import { SWATCHES } from '../utils/helpers';

/* Hex colour text typed into the properties panels -> "#rrggbb" style, or
   null when it isn't a colour. ("c9a04a", "#abc" and "#AABBCCDD" are accepted.)
   An unchecked value used to be stored as typed, and a stitch whose colour is
   not a real colour is drawn with no stroke at all, i.e. it vanishes. */
export function normalizeHexColor(v) {
  let t = String(v == null ? '' : v).trim();
  if (/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$|^[0-9a-fA-F]{8}$/.test(t)) t = '#' + t;
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(t) ? t.toLowerCase() : null;
}

/* Editing drafts shared by the desktop and mobile properties panels: the
   imported-stitch name field (reset when the selection changes) and the hex
   colour field (reset to the single selected stitch's colour). Kept in one
   place so the two panels can't drift apart. */
export function useSelectionDrafts(selItems, singleSel, setColorSel) {
  const customSel = selItems.filter(i => i.type === 'customSvg');
  const nameFromSel = customSel.length && customSel.every(i => (i.name || '') === (customSel[0].name || '')) ? (customSel[0].name || '') : '';
  const selKey = selItems.map(i => i.id).join(',');
  const [nameDraft, setNameDraft] = useState(nameFromSel);
  useEffect(() => { setNameDraft(nameFromSel); }, [selKey, nameFromSel]);
  const singleId = singleSel ? singleSel.id : null;
  const singleColor = singleSel ? (singleSel.color || '#1c1c1c') : null;
  const [hex, setHex] = useState(singleColor || '#1c1c1c');
  useEffect(() => { if (singleId !== null) setHex(singleColor); }, [singleId, singleColor]);
  // Apply the typed colour when it is a real one; otherwise put the stitch's
  // current colour back in the field instead of keeping the bad text.
  const commitHex = () => {
    const ok = normalizeHexColor(hex);
    if (ok) { setHex(ok); setColorSel(ok); } else setHex(singleColor || '#1c1c1c');
  };
  return { customSel, nameFromSel, nameDraft, setNameDraft, hex, setHex, commitHex };
}

/* ============================================================
   RIGHT PROPERTIES PANEL (desktop)
   ============================================================ */
export function PropertiesPanel({ p, uk, selItems, selCount, singleSel, nonTextSelCount, startStId, toggleStart, setColorSel, commonGap, applySpacing, applyScale, applyCurve, setFontSizeSel, rotateSelBy, setRotationAbs, moveAlongRing, moveAlongLine, rotateLineAround, setNameSel, copySelected, pasteClipboard, deleteSelected, clearSel , openRepeat}) {
  const [ringStep, setRingStep] = useState(5);
  const [lineStep, setLineStep] = useState(5);
  const [lineTurnStep, setLineTurnStep] = useState(15);
  const [linePivot, setLinePivot] = useState('center');
  const { customSel, nameFromSel, nameDraft, setNameDraft, hex, setHex, commitHex } = useSelectionDrafts(selItems, singleSel, setColorSel);
  const hasRing = selItems.some(i => i.ringId);
  const hasLine = selItems.some(i => i.lineId);

  const isTextOnly = selItems.length > 0 && selItems.every(i => i.type === 'text');
  const hasText = selItems.some(i => i.type === 'text');
  const CURVABLE_TYPES = { hdc: 1, dc: 1, tr: 1, dtr: 1 };
  const isCurvable = selItems.length > 0 && selItems.every(i => CURVABLE_TYPES[i.type]);
  const curveVal = selItems.length ? (selItems[0].curve || 0) : 0;
  const scaleVal = (axis) => {
    if (selItems.length === 0) return 1;
    return selItems[0][axis] || 1;
  };
  const fineSteps = [1, 2, 5, 10, 22.5, 45];

  const sectionStyle = { padding: '12px 14px', borderBottom: `1px solid ${p.bd}` };
  const labelStyle = { fontSize: 10.5, fontWeight: 700, color: p.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 7 };

  return (
      <div style={{ width: 222, minWidth: 222, background: p.pn, borderLeft: `1px solid ${p.bd}`, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        <div style={sectionStyle}>
          <div style={labelStyle}>Selection</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: p.tx }}>
            {selCount === 1 && singleSel
                ? (singleSel.type === 'text' ? 'Text label' : singleSel.type === 'customSvg' ? (singleSel.name || 'Imported SVG') : stitchLabel(singleSel.type, uk, true))
                : `${selCount} stitches selected`}
          </div>
          {selCount === 1 && singleSel && singleSel.type !== 'text' && singleSel.type !== 'customSvg' && (
              <div style={{ fontSize: 11, color: p.sub, marginTop: 3 }}>
                US: {STITCH_MAP[singleSel.type].usAbbr} &nbsp;&middot;&nbsp; UK: {STITCH_MAP[singleSel.type].ukAbbr}
              </div>
          )}
        </div>

        {selCount === 1 && singleSel && singleSel.type !== 'text' && singleSel.type !== 'customSvg' && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Starting Stitch</div>
              <button onClick={() => toggleStart(singleSel.id)} style={{
                width: '100%', padding: '7px 0', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12,
                background: startStId === singleSel.id ? '#d64545' : p.btn, color: startStId === singleSel.id ? '#fff' : p.btnt,
              }}>{startStId === singleSel.id ? '\u2605 Marked as Start' : 'Mark as Start'}</button>
            </div>
        )}

        {customSel.length > 0 && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Stitch Name</div>
              <input value={nameDraft} placeholder="e.g. Heart motif"
                     onChange={e => setNameDraft(e.target.value)}
                     onBlur={() => { if (nameDraft.trim() !== nameFromSel) setNameSel(nameDraft.trim()); }}
                     onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                     style={{ width: '100%', boxSizing: 'border-box', fontSize: 12, padding: '6px 8px', borderRadius: 5, border: `1px solid ${p.bd}`, background: p.cv, color: p.tx }} />
              <div style={{ fontSize: 10.5, color: p.sub, marginTop: 4 }}>Used in the written instructions and the stitch count. Starts as the file name.</div>
            </div>
        )}

        {selItems.some(i => i.type !== 'customSvg') && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Colour</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 5, marginBottom: 8 }}>
                {SWATCHES.map(c => (
                    <div key={c} onClick={() => { setColorSel(c); setHex(c); }}
                         style={{ width: 22, height: 22, borderRadius: 5, background: c, cursor: 'pointer', border: `1px solid ${p.bd}` }} />
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="color" aria-label="Custom colour" value={hex} onChange={e => { setHex(e.target.value); setColorSel(e.target.value); }} style={{ width: 30, height: 26, border: 'none', padding: 0, background: 'none', cursor: 'pointer' }} />
                <input aria-label="Colour hex code" value={hex} onChange={e => setHex(e.target.value)} onBlur={() => commitHex()}
                       onKeyDown={e => { if (e.key === 'Enter') commitHex(); }}
                       style={{ flex: 1, fontSize: 11.5, padding: '5px 7px', borderRadius: 5, border: `1px solid ${p.bd}`, background: p.cv, color: p.tx }} />
              </div>
            </div>
        )}

        {nonTextSelCount >= 2 && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Stitch Spacing</div>
              <input type="range" aria-label="Stitch spacing" min={5} max={100} value={commonGap}
                     onChange={e => applySpacing(Number(e.target.value))}
                     style={{ width: '100%' }} />
              <div style={{ fontSize: 10.5, color: p.sub, marginTop: 3 }}>{commonGap}px</div>
            </div>
        )}

        {!isTextOnly && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Width <span style={{ color: p.tx, fontWeight: 600 }}>{scaleVal('scaleX').toFixed(1)}&times;</span></div>
              <input type="range" aria-label="Width" min={0.3} max={6} step={0.1} value={scaleVal('scaleX')}
                     onChange={e => applyScale('scaleX', Number(e.target.value))} style={{ width: '100%' }} />
              <div style={{ ...labelStyle, marginTop: 6 }}>Height <span style={{ color: p.tx, fontWeight: 600 }}>{scaleVal('scaleY').toFixed(1)}&times;</span></div>
              <input type="range" aria-label="Height" min={0.3} max={6} step={0.1} value={scaleVal('scaleY')}
                     onChange={e => applyScale('scaleY', Number(e.target.value))} style={{ width: '100%' }} />
            </div>
        )}

        {isCurvable && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Curve <span style={{ color: p.tx, fontWeight: 600 }}>{curveVal > 0 ? `\u2192 ${curveVal}` : curveVal < 0 ? `\u2190 ${-curveVal}` : 'straight'}</span></div>
              <input type="range" aria-label="Curve" min={-15} max={15} step={1} value={curveVal}
                     onChange={e => applyCurve(Number(e.target.value))} style={{ width: '100%' }} />
              <div style={{ fontSize: 10.5, color: p.sub, marginTop: 3 }}>Pulls the middle of the post left or right for a curved stitch.</div>
            </div>
        )}

        {hasText && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Font Size</div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {[10, 12, 14, 16, 20, 24, 28, 32].map(sz => (
                    <button key={sz} onClick={() => setFontSizeSel(sz)}
                            style={{ fontSize: 11, padding: '4px 7px', borderRadius: 5, border: 'none', cursor: 'pointer', background: p.btn, color: p.btnt }}>{sz}</button>
                ))}
              </div>
            </div>
        )}

        {hasRing && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Move Along Ring</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                {[[1, '1\u00b0'], [5, '5\u00b0'], [15, '15\u00b0']].map(([v, l]) => (
                    <button key={String(v)} onClick={() => setRingStep(v)}
                            style={{ fontSize: 10.5, padding: '4px 7px', borderRadius: 5, border: 'none', cursor: 'pointer', background: ringStep === v ? p.ac : p.btn, color: ringStep === v ? p.act : p.btnt }}>{l}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => moveAlongRing(-1, ringStep)} title="Move left (counter-clockwise)" aria-label="Move left (counter-clockwise)" style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'\u25C0 Left'}</button>
                <button onClick={() => moveAlongRing(1, ringStep)} title="Move right (clockwise)" aria-label="Move right (clockwise)" style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'Right \u25B6'}</button>
              </div>
              <div style={{ fontSize: 10.5, color: p.sub, marginTop: 5 }}>Slides the selected ring stitches around the circle: left is counter-clockwise, right is clockwise.</div>
            </div>
        )}

        {hasLine && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Move Along Line</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                {[[1, '1 px'], [5, '5 px'], [15, '15 px']].map(([v, l]) => (
                    <button key={v} onClick={() => setLineStep(v)}
                            style={{ fontSize: 10.5, padding: '4px 7px', borderRadius: 5, border: 'none', cursor: 'pointer', background: lineStep === v ? p.ac : p.btn, color: lineStep === v ? p.act : p.btnt }}>{l}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => moveAlongLine(-1, lineStep)} title="Move back toward the start of the line" aria-label="Move back toward the start of the line" style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'\u25C0 Back'}</button>
                <button onClick={() => moveAlongLine(1, lineStep)} title="Move forward toward the end of the line" aria-label="Move forward toward the end of the line" style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'Forward \u25B6'}</button>
              </div>
              <div style={{ fontSize: 10.5, color: p.sub, marginTop: 5 }}>Slides the selected line stitches along their line without changing their spacing: back is toward where the line started, forward is toward where it ends.</div>
            </div>
        )}

        {hasLine && (
            <div style={sectionStyle}>
              <div style={labelStyle}>Rotate Line</div>
              <div style={{ fontSize: 10.5, color: p.sub, marginBottom: 4 }}>Pivot (the axis it turns around)</div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                {[['center', 'Centre'], ['start', 'Start'], ['end', 'End']].map(([v, l]) => (
                    <button key={v} onClick={() => setLinePivot(v)}
                            style={{ flex: 1, fontSize: 10.5, padding: '4px 0', borderRadius: 5, border: 'none', cursor: 'pointer', background: linePivot === v ? p.ac : p.btn, color: linePivot === v ? p.act : p.btnt }}>{l}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                {[1, 5, 15, 45].map(v => (
                    <button key={v} onClick={() => setLineTurnStep(v)}
                            style={{ fontSize: 10.5, padding: '4px 7px', borderRadius: 5, border: 'none', cursor: 'pointer', background: lineTurnStep === v ? p.ac : p.btn, color: lineTurnStep === v ? p.act : p.btnt }}>{v}&deg;</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => rotateLineAround(-lineTurnStep, linePivot)} title="Rotate the line counter-clockwise around the pivot" aria-label="Rotate the line counter-clockwise around the pivot" style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'\u21BA Left'}</button>
                <button onClick={() => rotateLineAround(lineTurnStep, linePivot)} title="Rotate the line clockwise around the pivot" aria-label="Rotate the line clockwise around the pivot" style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'Right \u21BB'}</button>
              </div>
              <div style={{ fontSize: 10.5, color: p.sub, marginTop: 5 }}>Swings the selected line stitches round the pivot as one block (centre, start or end of the selection). The stitches turn with the line. It stops when any stitch would leave the canvas.</div>
            </div>
        )}

        <div style={sectionStyle}>
          <div style={labelStyle}>Rotation</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {fineSteps.flatMap(d => [
              <button key={'ccw' + d} onClick={() => rotateSelBy(-d)} style={{ fontSize: 10, padding: '3px 5px', borderRadius: 4, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer' }}>&#8634;{d}&deg;</button>,
              <button key={'cw' + d} onClick={() => rotateSelBy(d)} style={{ fontSize: 10, padding: '3px 5px', borderRadius: 4, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer' }}>&#8635;{d}&deg;</button>,
            ])}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 4 }}>
            {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
                <button key={a} onClick={() => setRotationAbs(a)} style={{ fontSize: 9.5, padding: '4px 0', borderRadius: 4, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer' }}>{a}&deg;</button>
            ))}
          </div>
        </div>

        <div style={{ ...sectionStyle, display: 'flex', gap: 6 }}>
          <button onClick={copySelected} style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>Copy</button>
          <button onClick={() => pasteClipboard(30)} style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>Paste</button>
        </div>

        <div style={{ ...sectionStyle, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button onClick={openRepeat} title="Repeat the selected stitches to fill a rectangle or circle"
                  style={{ padding: '7px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 12 }}>{'\u21C9'} Repeat Pattern&hellip;</button>
        </div>

        <div style={{ ...sectionStyle, borderBottom: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button onClick={deleteSelected} style={{ padding: '8px 0', borderRadius: 6, border: 'none', background: '#c1443f', color: '#fff', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}>Delete</button>
          {selCount > 1 && (
              <button onClick={clearSel} style={{ padding: '8px 0', borderRadius: 6, border: `1px solid ${p.bd}`, background: 'transparent', color: p.tx, cursor: 'pointer', fontSize: 12 }}>Deselect all</button>
          )}
        </div>
      </div>
  );
}
