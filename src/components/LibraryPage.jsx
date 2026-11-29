import React, { useState } from 'react';
import { ChartPreview } from './ChartPreview.jsx';

/* ============================================================
   LIBRARY PAGE
   ============================================================ */
export function LibraryPage({ p, library, loadFromLibrary, deleteFromLibrary, renameLibraryEntry, askConfirm }) {
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 24, background: p.bg }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 20, color: p.tx }}>Pattern Library</h2>
      {library.length === 0 ? (
        <div style={{ color: p.sub, fontSize: 13, padding: 30, textAlign: 'center', background: p.pn, borderRadius: 10, border: `1px solid ${p.bd}` }}>
          Nothing saved yet. Use Menu &rarr; Save to Library from the Design page to add a pattern here.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 16 }}>
          {library.map(entry => (
            <div key={entry.id} style={{ background: p.pn, border: `1px solid ${p.bd}`, borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <ChartPreview items={entry.items} maxW={166} maxH={110} p={p} />
              {renamingId === entry.id ? (
                <input autoFocus value={renameValue} onChange={e => setRenameValue(e.target.value)}
                  onBlur={() => { renameLibraryEntry(entry.id, renameValue.trim() || entry.name); setRenamingId(null); }}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenamingId(null); }}
                  style={{ fontSize: 13, fontWeight: 600, padding: '3px 5px', borderRadius: 4, border: `1px solid ${p.ac}`, width: '100%', boxSizing: 'border-box' }} />
              ) : (
                <div onClick={() => { setRenamingId(entry.id); setRenameValue(entry.name); }} title="Click to rename"
                  style={{ fontSize: 13, fontWeight: 600, color: p.tx, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'text' }}>{entry.name}</div>
              )}
              <div style={{ fontSize: 10.5, color: p.sub }}>
                {entry.items.filter(i => i.type !== 'text').length} stitches &middot; {new Date(entry.date).toLocaleDateString()}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => loadFromLibrary(entry)} style={{ flex: 1, padding: '6px 0', borderRadius: 6, border: 'none', background: p.ac, color: p.act, cursor: 'pointer', fontSize: 12 }}>Add to Canvas</button>
                <button onClick={() => askConfirm('Delete "' + entry.name + '"?', () => deleteFromLibrary(entry.id))} style={{ padding: '6px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, background: 'transparent', color: p.tx, cursor: 'pointer', fontSize: 12 }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
