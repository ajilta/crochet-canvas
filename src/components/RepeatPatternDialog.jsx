import React, { useMemo, useState } from 'react';
import { MAX_REPEATS, buildRepeatPattern } from '../utils/repeatPattern';

const SHAPES = [
  { id: 'rectangle', label: 'Rectangle', icon: '\u25AD', flat: true },
  { id: 'circle', label: 'Circle', icon: '\u25EF', flat: false },
];

// A whole-number field that lets the person clear it while typing.
function NumberField({ p, label, value, onChange, min, max, step = 1, disabled, hint }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, opacity: disabled ? 0.6 : 1 }}>
      <span style={{ flex: 1, fontSize: 12.5 }}>
        {label}
        {hint && <span style={{ display: 'block', fontSize: 10.5, color: p.sub }}>{hint}</span>}
      </span>
      <input type="number" inputMode="decimal" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={e => onChange(e.target.value)}
        style={{ width: 70, padding: '6px 8px', borderRadius: 6, border: `1px solid ${p.bd}`, fontSize: 13, boxSizing: 'border-box', textAlign: 'right' }} />
    </label>
  );
}

/* Repeat Pattern: repeats the selected stitches to fill a rectangle or circle.
   The maths lives in utils/repeatPattern.js; this is only the form and a live summary. */
export function RepeatPatternDialog({ p, selItems, canvasW, canvasH, onClose, onApply }) {
  const [shape, setShape] = useState('rectangle');
  const [perRow, setPerRow] = useState('6');
  const [rows, setRows] = useState('1');
  const spec = SHAPES.find(s => s.id === shape);
  const isRing = !spec.flat;

  const result = useMemo(
    () => buildRepeatPattern(selItems, { shape, perRow: Number(perRow), rows: Number(rows) }, canvasW, canvasH),
    [selItems, shape, perRow, rows, canvasW, canvasH]
  );

  const added = result.items ? result.items.length : 0;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 12 }}>
      <div role="dialog" aria-label="Repeat Pattern" style={{ background: p.pn, borderRadius: 10, padding: 20, width: 'min(380px, 100%)', maxHeight: '92vh', overflowY: 'auto', border: `1px solid ${p.bd}`, boxSizing: 'border-box' }}>
        <div style={{ fontWeight: 700, marginBottom: 4, fontSize: 14 }}>Repeat Pattern</div>
        <div style={{ fontSize: 12, color: p.sub, marginBottom: 12, lineHeight: 1.5 }}>
          Repeats the {selItems.length} stitch{selItems.length === 1 ? '' : 'es'} you selected to fill a rectangle or circle. Your selection becomes the first repeat.
        </div>

        <div style={{ fontSize: 12, marginBottom: 6 }}>Final shape</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6, marginBottom: 14 }}>
          {SHAPES.map(s => {
            const on = s.id === shape;
            return (
              <button key={s.id} type="button" aria-pressed={on} onClick={() => setShape(s.id)}
                style={{ padding: '8px 2px', borderRadius: 6, cursor: 'pointer', fontSize: 11.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                  border: on ? `1.5px solid ${p.ac}` : `1px solid ${p.bd}`, background: on ? p.sel : 'transparent', color: on ? p.ac : p.tx, fontWeight: on ? 700 : 400 }}>
                <span style={{ fontSize: 17, lineHeight: 1 }}>{s.icon}</span>{s.label}
              </button>
            );
          })}
        </div>

        <NumberField p={p} label={isRing ? 'Repeats around each round' : 'Repeats across each row'} value={perRow} onChange={setPerRow} min={1} max={MAX_REPEATS} />
        <NumberField p={p} label={isRing ? 'Number of rounds' : 'Number of rows'} value={rows}
          onChange={setRows} min={1} max={MAX_REPEATS} />

        <div role="status" style={{ fontSize: 12, lineHeight: 1.5, padding: '8px 10px', borderRadius: 6, marginBottom: 14,
          background: result.error ? 'rgba(193,68,63,.12)' : p.hi, color: result.error ? '#c1443f' : p.tx, border: `1px solid ${result.error ? '#c1443f' : p.bd}` }}>
          {result.error ? result.error : (
            <>
              Adds {added} stitch{added === 1 ? '' : 'es'} ({result.info.total} in all), about {result.info.width} &times; {result.info.height} px.
              {isRing && <span style={{ display: 'block', color: p.sub, marginTop: 2 }}>Stitches are placed as close together as they can be without overlapping, and every round has the same number of repeats, so the rounds fan outward.</span>}
              {result.info.shifted && <span style={{ display: 'block', color: p.sub, marginTop: 2 }}>The shape is moved a little to stay inside the canvas.</span>}
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Cancel</button>
          <button onClick={() => onApply(result)} disabled={!!result.error}
            style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: result.error ? 'not-allowed' : 'pointer', fontSize: 12.5, opacity: result.error ? 0.5 : 1 }}>Fill shape</button>
        </div>
      </div>
    </div>
  );
}
