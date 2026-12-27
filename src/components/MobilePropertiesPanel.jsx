import React, { useState } from 'react';
import { useSelectionDrafts } from './PropertiesPanel';
import { SWATCHES } from '../utils/helpers';

/* ============================================================
   MOBILE/TABLET: PROPERTIES ACCESS
   Neither state takes a permanent slice of canvas width — both are
   position:fixed and float OVER the canvas instead of sitting in
   the layout's flex row, so the canvas itself never shrinks just
   because something is selected.

   Collapsed (default): a single floating circular button in the
   bottom-right corner, the same footprint regardless of selection
   size — no full-height strip, no separate delete button sitting
   in the corner competing for space. Tapping it opens the sheet
   below, which has its own Delete control.

   Expanded: a bottom sheet, matching MobileStitchBar's own height
   and icon-strip shape (icon on top, label below, horizontal
   scroll) rather than a tall multi-section panel — so opening
   properties costs about the same vertical canvas space as the
   stitch bar underneath it, not half the screen. Each icon is a
   quick-access entry point to one property; tapping an icon that
   needs more than a tap (colour, width/height, rotation) opens a
   small inline popover anchored above that icon, so the sheet
   itself never grows taller than the icon row. Collapses back to
   the floating button when the sheet's own close control is
   tapped, or is reset to collapsed by the parent whenever the
   selection is cleared.
   ============================================================ */
export const MOBILE_PROP_SECTIONS = [
    { id: 'name', label: 'Name', icon: 'Aa' },
    { id: 'color', label: 'Colour', icon: '\u25CF' },
    { id: 'size', label: 'Size', icon: '\u2922' },
    { id: 'curve', label: 'Curve', icon: '\u223F' },
    { id: 'font', label: 'Font', icon: 'T' },
    { id: 'rotate', label: 'Rotate', icon: '\u21BB' },
    { id: 'start', label: 'Start', icon: '\u2605' },
    { id: 'spacing', label: 'Spacing', icon: '\u2194' },
    { id: 'ring', label: 'Ring', icon: '\u25CC' },
    { id: 'line', label: 'Line', icon: '\u2571' },
    { id: 'turn', label: 'Turn', icon: '\u27F3' },
    { id: 'repeat', label: 'Repeat', icon: '\u21C9' },
    { id: 'copy', label: 'Copy', icon: '\u2398' },
    { id: 'paste', label: 'Paste', icon: '\u2399' },
];

export function MobilePropertiesPanel(props) {
    const { p, expanded, setExpanded, selCount, selItems, singleSel, nonTextSelCount,
        startStId, toggleStart, setColorSel, commonGap, applySpacing, applyScale, applyCurve,
        setFontSizeSel, rotateSelBy, setRotationAbs, moveAlongRing, moveAlongLine, rotateLineAround, setNameSel, copySelected, pasteClipboard, deleteSelected, openRepeat } = props;
    const [openSection, setOpenSection] = useState(null);
    const [ringStep, setRingStep] = useState(5);
    const [lineStep, setLineStep] = useState(5);
    const [lineTurnStep, setLineTurnStep] = useState(15);
    const [linePivot, setLinePivot] = useState('center');
    const { customSel, nameFromSel, nameDraft, setNameDraft, hex, setHex, commitHex } = useSelectionDrafts(selItems, singleSel, setColorSel);

    const isTextOnly = selItems.length > 0 && selItems.every(i => i.type === 'text');
    const hasText = selItems.some(i => i.type === 'text');
    const hasNonSvg = selItems.some(i => i.type !== 'customSvg');
    const CURVABLE_TYPES = { hdc: 1, dc: 1, tr: 1, dtr: 1 };
    const isCurvable = selItems.length > 0 && selItems.every(i => CURVABLE_TYPES[i.type]);
    const canStart = selCount === 1 && singleSel && singleSel.type !== 'text' && singleSel.type !== 'customSvg';
    const scaleVal = (axis) => (selItems.length === 0 ? 1 : (selItems[0][axis] || 1));
    const curveVal = selItems.length ? (selItems[0].curve || 0) : 0;

    const visibleSections = MOBILE_PROP_SECTIONS.filter(s => {
        if (s.id === 'name') return customSel.length > 0;
        if (s.id === 'color') return hasNonSvg;
        if (s.id === 'size') return !isTextOnly;
        if (s.id === 'curve') return isCurvable;
        if (s.id === 'font') return hasText;
        if (s.id === 'start') return canStart;
        if (s.id === 'spacing') return nonTextSelCount >= 2;
        if (s.id === 'ring') return selItems.some(i => i.ringId);
        if (s.id === 'line' || s.id === 'turn') return selItems.some(i => i.lineId);
        return true; // rotate, repeat, copy, paste always available
    });

    if (!expanded) {
        return (
            <button
                onClick={() => setExpanded(true)}
                title="Edit selected stitch properties" aria-label="Edit selected stitch properties"
                style={{
                    // bottom: 78 clears the ~64px-tall mobile stitch bar docked under
                    // the canvas (padding + icon height), so the floating button sits
                    // over the canvas itself rather than overlapping the bar's last
                    // icon.
                    position: 'fixed', right: 14, bottom: 78, zIndex: 85,
                    width: 48, height: 48, borderRadius: '50%', border: 'none', cursor: 'pointer',
                    background: p.ac, color: p.act, fontSize: 15, fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 4px 14px rgba(0,0,0,.3)',
                }}
            >
                <span style={{ fontSize: 16 }}>&#9881;</span>
                <span style={{
                    position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, borderRadius: 8,
                    background: '#c1443f', color: '#fff', fontSize: 9.5, fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px',
                }}>{selCount}</span>
            </button>
        );
    }

    // The popover for whichever section is open — anchored to float just
    // above the icon row, never taller than it needs to be for that one
    // control, so picking a property doesn't grow the sheet itself.
    const popoverStyle = {
        position: 'absolute', bottom: '100%', left: 10, right: 10, marginBottom: 6,
        background: p.cv, border: `1px solid ${p.bd}`, borderRadius: 10, padding: 12,
        boxShadow: '0 -4px 16px rgba(0,0,0,.18)', maxHeight: '40vh', overflow: 'auto',
    };
    const popoverLabel = { fontSize: 10.5, fontWeight: 700, color: p.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 7 };

    function renderPopover() {
        if (!openSection) return null;
        switch (openSection) {
            case 'name':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Stitch Name</div>
                        <input value={nameDraft} placeholder="e.g. Heart motif"
                               onChange={e => setNameDraft(e.target.value)}
                               onBlur={() => { if (nameDraft.trim() !== nameFromSel) setNameSel(nameDraft.trim()); }}
                               onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                               style={{ width: '100%', boxSizing: 'border-box', fontSize: 14, padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, background: p.cv, color: p.tx }} />
                    </div>
                );
            case 'color':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Colour</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8,1fr)', gap: 6, marginBottom: 10 }}>
                            {SWATCHES.map(c => (
                                <div key={c} onClick={() => { setColorSel(c); setHex(c); }}
                                     style={{ width: 26, height: 26, borderRadius: 6, background: c, cursor: 'pointer', border: `1px solid ${p.bd}` }} />
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input type="color" aria-label="Custom colour" value={hex} onChange={e => { setHex(e.target.value); setColorSel(e.target.value); }} style={{ width: 34, height: 30, border: 'none', padding: 0, background: 'none', cursor: 'pointer' }} />
                            <input aria-label="Colour hex code" value={hex} onChange={e => setHex(e.target.value)} onBlur={() => commitHex()}
                                   onKeyDown={e => { if (e.key === 'Enter') commitHex(); }}
                                   style={{ flex: 1, fontSize: 12, padding: '6px 8px', borderRadius: 6, border: `1px solid ${p.bd}`, background: p.cv, color: p.tx }} />
                        </div>
                    </div>
                );
            case 'size':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Width <span style={{ color: p.tx, fontWeight: 600 }}>{scaleVal('scaleX').toFixed(1)}&times;</span></div>
                        <input type="range" aria-label="Width" min={0.3} max={6} step={0.1} value={scaleVal('scaleX')}
                               onChange={e => applyScale('scaleX', Number(e.target.value))} style={{ width: '100%' }} />
                        <div style={{ ...popoverLabel, marginTop: 10 }}>Height <span style={{ color: p.tx, fontWeight: 600 }}>{scaleVal('scaleY').toFixed(1)}&times;</span></div>
                        <input type="range" aria-label="Height" min={0.3} max={6} step={0.1} value={scaleVal('scaleY')}
                               onChange={e => applyScale('scaleY', Number(e.target.value))} style={{ width: '100%' }} />
                    </div>
                );
            case 'curve':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Curve <span style={{ color: p.tx, fontWeight: 600 }}>{curveVal > 0 ? `\u2192 ${curveVal}` : curveVal < 0 ? `\u2190 ${-curveVal}` : 'straight'}</span></div>
                        <input type="range" aria-label="Curve" min={-15} max={15} step={1} value={curveVal}
                               onChange={e => applyCurve(Number(e.target.value))} style={{ width: '100%' }} />
                    </div>
                );
            case 'font':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Font Size</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {[10, 12, 14, 16, 20, 24, 28, 32].map(sz => (
                                <button key={sz} onClick={() => setFontSizeSel(sz)}
                                        style={{ fontSize: 12, padding: '6px 9px', borderRadius: 6, border: 'none', cursor: 'pointer', background: p.btn, color: p.btnt }}>{sz}</button>
                            ))}
                        </div>
                    </div>
                );
            case 'ring':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Move Along Ring</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                            {[[1, '1\u00b0'], [5, '5\u00b0'], [15, '15\u00b0']].map(([v, l]) => (
                                <button key={String(v)} onClick={() => setRingStep(v)}
                                        style={{ fontSize: 12, padding: '6px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', background: ringStep === v ? p.ac : p.btn, color: ringStep === v ? p.act : p.btnt }}>{l}</button>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => moveAlongRing(-1, ringStep)} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 13 }}>{'\u25C0 Left'}</button>
                            <button onClick={() => moveAlongRing(1, ringStep)} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 13 }}>{'Right \u25B6'}</button>
                        </div>
                    </div>
                );
            case 'line':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Move Along Line</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                            {[[1, '1 px'], [5, '5 px'], [15, '15 px']].map(([v, l]) => (
                                <button key={v} onClick={() => setLineStep(v)}
                                        style={{ fontSize: 12, padding: '6px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', background: lineStep === v ? p.ac : p.btn, color: lineStep === v ? p.act : p.btnt }}>{l}</button>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => moveAlongLine(-1, lineStep)} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 13 }}>{'\u25C0 Back'}</button>
                            <button onClick={() => moveAlongLine(1, lineStep)} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 13 }}>{'Forward \u25B6'}</button>
                        </div>
                    </div>
                );
            case 'turn':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Rotate Line Around</div>
                        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                            {[['center', 'Centre'], ['start', 'Start'], ['end', 'End']].map(([v, l]) => (
                                <button key={v} onClick={() => setLinePivot(v)}
                                        style={{ flex: 1, fontSize: 12, padding: '6px 0', borderRadius: 6, border: 'none', cursor: 'pointer', background: linePivot === v ? p.ac : p.btn, color: linePivot === v ? p.act : p.btnt }}>{l}</button>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                            {[1, 5, 15, 45].map(v => (
                                <button key={v} onClick={() => setLineTurnStep(v)}
                                        style={{ fontSize: 12, padding: '6px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', background: lineTurnStep === v ? p.ac : p.btn, color: lineTurnStep === v ? p.act : p.btnt }}>{v}&deg;</button>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => rotateLineAround(-lineTurnStep, linePivot)} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 13 }}>{'\u21BA Left'}</button>
                            <button onClick={() => rotateLineAround(lineTurnStep, linePivot)} style={{ flex: 1, padding: '10px 0', borderRadius: 6, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer', fontSize: 13 }}>{'Right \u21BB'}</button>
                        </div>
                    </div>
                );
            case 'rotate':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Rotation</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 5, marginBottom: 8 }}>
                            {[1, 2, 5, 10, 22.5, 45].flatMap(d => [
                                <button key={'ccw' + d} onClick={() => rotateSelBy(-d)} style={{ fontSize: 10.5, padding: '7px 0', borderRadius: 5, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer' }}>&#8634;{d}&deg;</button>,
                                <button key={'cw' + d} onClick={() => rotateSelBy(d)} style={{ fontSize: 10.5, padding: '7px 0', borderRadius: 5, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer' }}>&#8635;{d}&deg;</button>,
                            ])}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 5 }}>
                            {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
                                <button key={a} onClick={() => setRotationAbs(a)} style={{ fontSize: 10.5, padding: '6px 0', borderRadius: 5, border: 'none', background: p.btn, color: p.btnt, cursor: 'pointer' }}>{a}&deg;</button>
                            ))}
                        </div>
                    </div>
                );
            case 'start':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Starting Stitch</div>
                        <button onClick={() => { toggleStart(singleSel.id); setOpenSection(null); }} style={{
                            width: '100%', padding: '9px 0', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 13,
                            background: startStId === singleSel.id ? '#d64545' : p.btn, color: startStId === singleSel.id ? '#fff' : p.btnt,
                        }}>{startStId === singleSel.id ? '\u2605 Marked as Start' : 'Mark as Start'}</button>
                    </div>
                );
            case 'spacing':
                return (
                    <div style={popoverStyle}>
                        <div style={popoverLabel}>Stitch Spacing <span style={{ color: p.tx, fontWeight: 600 }}>{commonGap}px</span></div>
                        <input type="range" aria-label="Stitch spacing" min={5} max={100} value={commonGap}
                               onChange={e => applySpacing(Number(e.target.value))} style={{ width: '100%' }} />
                    </div>
                );
            default:
                return null;
        }
    }

    // copy/paste (and Repeat, which opens its own dialog) act on tap rather than opening a popover.
    function handleIconTap(id) {
        if (id === 'repeat') { openRepeat(); return; }
        if (id === 'copy') { copySelected(); return; }
        if (id === 'paste') { pasteClipboard(30); return; }
        setOpenSection(cur => cur === id ? null : id);
    }

    return (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 90 }}>
            <div style={{ position: 'relative' }}>
                {renderPopover()}
                <div style={{
                    display: 'flex', alignItems: 'stretch', gap: 2, background: p.pn, borderTop: `1px solid ${p.bd}`,
                    overflowX: 'auto', overflowY: 'hidden', WebkitOverflowScrolling: 'touch', padding: '6px 6px',
                    boxShadow: '0 -2px 10px rgba(0,0,0,.12)',
                }}>
                    <button
                        onClick={() => { setExpanded(false); setOpenSection(null); }}
                        title="Close properties" aria-label="Close properties"
                        style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            gap: 1, width: 46, minWidth: 46, height: 52, flexShrink: 0, borderRadius: 8,
                            border: '1.5px solid transparent', background: 'transparent', cursor: 'pointer', padding: 0,
                        }}
                    >
                        <span style={{ fontSize: 18, color: p.sub }}>&#8964;</span>
                        <span style={{ fontSize: 8, color: p.sub }}>Close</span>
                    </button>

                    {visibleSections.map(s => {
                        const active = openSection === s.id;
                        return (
                            <button
                                key={s.id}
                                title={s.label} aria-label={s.label}
                                onClick={() => handleIconTap(s.id)}
                                style={{
                                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                    gap: 1, width: 46, minWidth: 46, height: 52, flexShrink: 0, borderRadius: 8,
                                    border: active ? `1.5px solid ${p.ac}` : '1.5px solid transparent',
                                    background: active ? p.sel : 'transparent', cursor: 'pointer', padding: 0,
                                }}
                            >
                                <span style={{ fontSize: 17, color: active ? p.ac : p.st, lineHeight: 1 }}>{s.icon}</span>
                                <span style={{ fontSize: 8, color: active ? p.ac : p.sub, fontWeight: active ? 700 : 400, whiteSpace: 'nowrap' }}>{s.label}</span>
                            </button>
                        );
                    })}

                    <button
                        onClick={deleteSelected}
                        title="Delete selection" aria-label="Delete selection"
                        style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            gap: 1, width: 46, minWidth: 46, height: 52, flexShrink: 0, borderRadius: 8,
                            border: '1.5px solid transparent', background: 'transparent', cursor: 'pointer', padding: 0,
                        }}
                    >
                        <span style={{ fontSize: 17, color: '#c1443f' }}>&#10005;</span>
                        <span style={{ fontSize: 8, color: '#c1443f', fontWeight: 600 }}>Delete</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
