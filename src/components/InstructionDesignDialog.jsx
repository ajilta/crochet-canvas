import React, { useState } from 'react';
import { LIMITS, ROW_STITCHES, abbrOf, parseSpec, rowText, findStitch } from '../utils/instructionDesign';

const step = () => ({ count: '1', stitch: '' });
const group = () => ({ repeat: '1', steps: [step()] });
export const newDesignSpec = () => ({ shape: 'flat', start: 'mr', chain: '10', rows: [{ groups: [group()] }] });

// Type to filter, or pick from the full list, which opens whenever the box has focus.
function StitchPicker({ value, uk, p, box, onChange }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const q = typed ? value.trim().toLowerCase() : '';
  const list = ROW_STITCHES.filter(s => `${abbrOf(s, uk)} ${uk ? s.uk : s.us}`.toLowerCase().includes(q));
  const show = () => { setTyped(false); setOpen(true); };
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <input value={value} placeholder="Select or type a stitch" aria-label="Stitch" autoComplete="off"
        onFocus={show} onClick={show} onBlur={() => setOpen(false)}
        onChange={e => { setTyped(true); setOpen(true); onChange(e.target.value); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') setOpen(false); }}
        style={{ ...box, width: '100%', borderColor: value && !findStitch(value, uk) ? '#c1443f' : p.bd }} />
      {open && (
        <div role="listbox" onMouseDown={e => e.preventDefault()} style={{ maxHeight: 180, overflowY: 'auto', border: `1px solid ${p.bd}`, borderRadius: 6, marginTop: 2 }}>
          {list.map(s => (
            <div key={s.id} role="option" aria-selected={value === abbrOf(s, uk)} onClick={() => { onChange(abbrOf(s, uk)); setOpen(false); }}
              style={{ padding: '6px 8px', cursor: 'pointer' }}>
              <b>{abbrOf(s, uk)}</b> <span style={{ color: p.sub }}>{uk ? s.uk : s.us}</span>
            </div>
          ))}
          {!list.length && <div style={{ padding: '6px 8px', color: p.sub }}>No matching stitch</div>}
        </div>
      )}
    </div>
  );
}

export function InstructionDesignDialog({ p, uk, spec, setSpec, hasItems, error, onCreate }) {
  const parsed = parseSpec(spec, uk);
  const flat = spec.shape === 'flat', word = flat ? 'Row' : 'Round';
  const edit = fn => setSpec(cur => { const next = JSON.parse(JSON.stringify(cur)); fn(next); return next; });
  const box = { padding: '6px 8px', borderRadius: 6, border: `1px solid ${p.bd}`, fontSize: 13, boxSizing: 'border-box' };
  const btn = on => ({ padding: '6px 10px', borderRadius: 6, border: `1px solid ${on ? p.ac : p.bd}`, background: on ? p.ac : 'transparent', color: on ? p.act : p.tx, cursor: 'pointer', fontSize: 12 });
  const num = (value, onChange, max, label, min = 1) => (
    <input type="number" inputMode="numeric" min={min} max={max} value={value} aria-label={label} title={`${label} (${min}\u2013${max})`}
      onChange={e => onChange(e.target.value)} style={{ ...box, width: 64 }} />
  );
  const setRowCount = v => {
    const n = Math.min(Number(v), LIMITS.rows) - 1; // the count includes Row/Round 1
    if (!(n >= 1)) return;
    edit(s => { while (s.rows.length < n) s.rows.push(JSON.parse(JSON.stringify(s.rows[s.rows.length - 1]))); s.rows.length = Math.floor(n); });
  };
  const blocked = parsed.errors.length > 0;
  // The row/round total is only applied on leaving the box, so it can be cleared and retyped.
  const [countText, setCountText] = useState(null);
  const commitCount = () => { if (countText !== null) setRowCount(countText); setCountText(null); };

  return (
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 10, fontSize: 12.5 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 10 }}>
          {['flat', 'circle'].map(v => <button key={v} type="button" style={btn(spec.shape === v)} onClick={() => edit(s => { s.shape = v; })}>{v === 'flat' ? 'Flat' : 'Circle'}</button>)}
          <label>{flat ? 'Rows ' : 'Rounds '}<input type="number" inputMode="numeric" min={2} max={LIMITS.rows} value={countText ?? spec.rows.length + 1}
            aria-label={flat ? 'Number of rows, including Row 1' : 'Number of rounds, including Round 1'} style={{ ...box, width: 64 }}
            onChange={e => setCountText(e.target.value)} onBlur={commitCount} onKeyDown={e => { if (e.key === 'Enter') commitCount(); }} /></label>
        </div>

        <div style={{ border: `1px solid ${p.bd}`, borderRadius: 8, padding: 10, marginBottom: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{word} 1 &middot; {flat ? 'Foundation chain' : 'Starting ring'}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {!flat && ['mr', 'ch'].map(v => <button key={v} type="button" style={btn(spec.start === v)} onClick={() => edit(s => { s.start = v; if (v === 'ch') s.chain = '6'; })}>{v === 'mr' ? 'Magic ring' : 'Chain ring'}</button>)}
            {(flat || spec.start === 'ch') && <label>Chains {num(spec.chain, v => edit(s => { s.chain = v; }), flat ? LIMITS.chain : LIMITS.ring, 'Starting chain', flat ? 1 : 3)}</label>}
          </div>
        </div>

        {spec.rows.map((row, i) => (
          <div key={i} style={{ border: `1px solid ${p.bd}`, borderRadius: 8, padding: 8, marginBottom: 8 }}>
            <b>{word} {i + 2}</b>
            <label style={{ marginLeft: 12 }}>{flat ? 'Turning ch ' : 'Starting ch '}{num(row.turn ?? '0', v => edit(s => { s.rows[i].turn = v; }), LIMITS.ring, flat ? 'Turning chain count' : 'Starting chain count', 0)}</label>
            {row.groups.map((g, gi) => (
              <div key={gi} style={{ marginTop: 6 }}>
                {g.steps.map((st, si) => (
                  <div key={si} style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
                    {num(st.count, v => edit(s => { s.rows[i].groups[gi].steps[si].count = v; }), LIMITS.count, 'Stitch count')}
                    <StitchPicker value={st.stitch} uk={uk} p={p} box={box} onChange={v => edit(s => { s.rows[i].groups[gi].steps[si].stitch = v; })} />
                    {g.steps.length > 1 && <button type="button" style={btn()} aria-label="Remove stitch" onClick={() => edit(s => { s.rows[i].groups[gi].steps.splice(si, 1); })}>&times;</button>}
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button type="button" style={btn()} onClick={() => edit(s => { s.rows[i].groups[gi].steps.push(step()); })}>+ Stitch</button>
                  <label>Repeat &times; {num(g.repeat, v => edit(s => { s.rows[i].groups[gi].repeat = v; }), LIMITS.repeat, 'Repeat count')}</label>
                  {row.groups.length > 1 && <button type="button" style={btn()} onClick={() => edit(s => { s.rows[i].groups.splice(gi, 1); })}>Remove group</button>}
                </div>
              </div>
            ))}
            <button type="button" style={{ ...btn(), marginTop: 6 }} onClick={() => edit(s => { s.rows[i].groups.push(group()); })}>+ Group</button>
            {parsed.rows[i].ids.length > 0 && <div style={{ color: p.sub, marginTop: 4 }}>{rowText(parsed.rows[i].ids, uk)}</div>}
          </div>
        ))}

        <div role="status" style={{ marginBottom: 10 }}>
          {[...parsed.errors.slice(0, 4), ...(error ? [error] : [])].map(m => <div key={m} style={{ color: '#c1443f' }}>{m}</div>)}
          {!blocked && parsed.warnings.slice(0, 4).map(m => <div key={m} style={{ color: p.sub }}>&#9888; {m}</div>)}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {hasItems && <button type="button" style={btn()} disabled={blocked} onClick={() => onCreate(parsed, 'add')}>Add to canvas</button>}
          <button type="button" style={{ ...btn(true), opacity: blocked ? 0.5 : 1 }} disabled={blocked} onClick={() => onCreate(parsed, 'replace')}>{hasItems ? 'Replace canvas' : 'Create chart'}</button>
        </div>
      </div>
  );
}
