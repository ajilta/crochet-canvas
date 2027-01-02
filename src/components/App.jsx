import React, { useState, useRef, useReducer, useEffect, useCallback, useMemo } from 'react';
import { PALETTES, PALETTE_ORDER } from '../constants/palettes';
import { clamp, historyReducer, uid } from '../utils/helpers';
import { appStorage } from '../utils/storage';
import { cleanLibraryEntry, newSecurityReport, parseSvgNaturalSize, sanitizeImportedSvgMarkup, sanitizeLoadedItems, securityWarning } from '../utils/security';
import { remapRingIds, rotateLineStitches, rotateRingStitches, slideLineStitches, spacingGroups } from '../utils/rings';
import { TEXT_FONT_STACK, buildSvgString, exportBounds, itemHalfExtent, legendSymbolSvgString } from '../export/svgExport';
import { STITCH_MAP, defaultScaleXFor, stitchLabel } from '../stitches/definitions';
import { canvasDimsFor } from '../stitches/dimensions';
import { PropertiesPanel, normalizeHexColor } from './PropertiesPanel';
import { EXPORT_RASTER_SCALE, rasterizeSvgToCanvas, sliceCanvasIntoJpegChunks } from '../export/rasterExport';
import { buildInstructionEntries, buildInstructions, directionHint, itemLabel } from '../instructions/buildInstructions';
import { FILE_EXT_BY_KIND, ensureFileExtension, stripTypedExtension, svgToDataUri } from '../utils/files';
import { rasterizeHtmlToCanvas } from '../export/rasterizeHtml';
import { buildPatternPdf, pdfFilenameFromTitle } from '../export/pdf';
import { renderPdfPagesToDataUrls } from '../export/pdfPreview';
import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_SVG_BYTES, decodePatternFile, encodePatternFile } from '../export/patternFile';
import { ABOUT_PARAGRAPHS, ABOUT_TITLE, LOGO_ASPECT, LOGO_DATA_URI } from '../constants/about';
import { SidebarStitchLibrary } from './SidebarStitchLibrary';
import { StitchSymbol } from '../stitches/symbols';
import { MobileStitchBar } from './MobileStitchBar';
import { MobilePropertiesPanel } from './MobilePropertiesPanel';
import { robustCopyText } from '../utils/clipboard';
import { LibraryPage } from './LibraryPage';
import { HelpPage } from './HelpPage';
import { RichTextEditor } from './RichTextEditor';
import { RepeatPatternDialog } from './RepeatPatternDialog';
import { InstructionDesignDialog, newDesignSpec } from './InstructionDesignDialog';
import { layoutDesign } from '../utils/instructionDesign';

/* ============================================================
   MAIN APP
   ============================================================ */
// Windows narrower than this get the compact phone/tablet layout.
const MOBILE_BREAKPOINT = 900;

/* Size of a brand-new canvas (first visit; a saved canvas size is restored on later visits).
   Laptop/desktop layout: 2000 x 1200, sized to fill the drawing area of the largest common
   desktop viewport, 2560 x 1440 (QHD, or a 4K display scaled up), after the toolbar and the side
   panels. Full HD (1920 x 1080) and smaller screens simply scroll or zoom out. Phone/tablet
   layout keeps the smaller 1400 x 900 starting size. */
const DESKTOP_CANVAS_SIZE = { w: 2000, h: 1200 };
const COMPACT_CANVAS_SIZE = { w: 1400, h: 900 };
function initialCanvasSize() {
  const compact = typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT;
  return compact ? COMPACT_CANVAS_SIZE : DESKTOP_CANVAS_SIZE;
}

export function App() {
  const [paletteKey, setPaletteKey] = useState('classic');
  const p = PALETTES[paletteKey];
  const [uk, setUk] = useState(false);
  const [page, setPage] = useState('design');
  const [tool, setTool] = useState('select');
  const [drawType, setDrawType] = useState(null);
  const [drawGap, setDrawGap] = useState(38);
  const [grid, setGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  // The toolbar scrolls horizontally on mobile (overflowX: 'auto'), and any
  // overflow value other than 'visible' clips absolutely-positioned
  // descendants to that box — so the menu dropdown, originally positioned
  // absolute relative to its button inside the toolbar, was being cut off
  // at the toolbar's own 46px-tall edge instead of floating over the
  // canvas. menuBtnRef lets the dropdown be measured and re-rendered as
  // position:fixed (escaping the scroll container's clipping) on mobile;
  // desktop keeps the original absolute-in-wrapper positioning since its
  // toolbar never scrolls and was never affected.
  const menuBtnRef = useRef(null);
  const [menuBtnRect, setMenuBtnRect] = useState(null);
  const [loading, setLoading] = useState(true);

  const [hist, dp] = useReducer(historyReducer, { past: [], present: [], future: [] });
  const items = hist.present;
  const itemsR = useRef(items);
  useEffect(() => { itemsR.current = items; }, [items]);

  const setItems = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(itemsR.current) : updater;
    itemsR.current = next;
    dp({ t: 'SET', v: next });
  }, []);

  const [selIds, setSelIds] = useState([]);
  const selIdsR = useRef(selIds);
  useEffect(() => { selIdsR.current = selIds; }, [selIds]);

  const [startStId, setStartStId] = useState(null);
  const [clipboard, setClipboard] = useState([]);
  const [library, setLibrary] = useState([]);

  const [notice, setNotice] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  /* Circle / Line buttons. Clicking one switches that tool on; clicking it
     again switches it OFF without losing the stitch that was picked in the
     sidebar: the tool falls back to plain draw mode with the same stitch
     still armed (shown in the bar and highlighted in the sidebar), so the
     person can carry on placing it one click at a time or pick Circle/Line
     again. Only the Select button or the × in the stitch bar clears the
     picked stitch. With no stitch picked there is nothing to keep, so it
     just returns to Select. */
  /* Erase / Text / Mark-start buttons: click to switch the tool on, click the
     active one again to switch it off and go back to Select. */
  const toggleTool = (name) => {
    if (tool === name) { setTool('select'); return; }
    setTool(name);
    setDrawType(null);
  };

  const toggleShapeTool = (shape) => {
    if (tool === shape) setTool(drawType ? 'draw' : 'select');
    else setTool(shape);
  };

  const askConfirm = useCallback((message, onYes, yesLabel) => setConfirmState({ message, onYes, yesLabel }), []);
  const [watermark, setWatermark] = useState({ text: '', opacity: 15 });

  const [showInstr, setShowInstr] = useState(false);
  const [instrPos, setInstrPos] = useState({ x: 60, y: 80 });
  /* Default panel size increased from the original 300x340 so the
     instructions are readable without the person needing to resize the
     panel by hand every time they open it. */
  const [instrSize, setInstrSize] = useState({ w: 420, h: 460 });
  const [direction, setDirection] = useState('auto');
  const [customInstructionsText, setCustomInstructionsText] = useState(null);
  const [editingInstructions, setEditingInstructions] = useState(false);
  const [instrDraft, setInstrDraft] = useState('');
  const [copied, setCopied] = useState(null);

  const wrapRef = useRef(null);
  const drawLastRef = useRef(null);
  const drawBatchRef = useRef([]);
  const [drawGhost, setDrawGhost] = useState(null);
  const [circleDraft, setCircleDraft] = useState(null);
  const [lineDraft, setLineDraft] = useState(null);

  const [rubber, setRubber] = useState(null);
  const [textEntry, setTextEntry] = useState(null);

  const [canvasSize, setCanvasSize] = useState(initialCanvasSize);
  const CANVAS_W = canvasSize.w, CANVAS_H = canvasSize.h;
  const canvasSizeR = useRef(canvasSize);
  useEffect(() => { canvasSizeR.current = canvasSize; }, [canvasSize]);

  /* ============================================================
     RESPONSIVE: mobile/tablet layout
     Width-breakpoint based (not touch-detection) — anything under
     MOBILE_BREAKPOINT gets the compact layout: collapsible icon-strip
     properties panel, bottom icon bar (horizontal scroll) replacing the
     left sidebar, and a horizontally-scrolling top toolbar. Tablet gets
     identical treatment to phone-width screens, per explicit request —
     there is no separate mid-size breakpoint.
     ============================================================ */
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT : false));
  useEffect(() => {
    function onResize() { setIsMobile(window.innerWidth < MOBILE_BREAKPOINT); }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Right properties panel: collapsed to a thin icon strip by default on
  // mobile/tablet; a single tap expands it to the full panel as an
  // overlay. Resets to collapsed whenever the panel closes (selection
  // cleared) so it doesn't stay pinned open across an unrelated later
  // selection.
  const [mobilePanelExpanded, setMobilePanelExpanded] = useState(false);

  /* Loads each saved key. window.storage.get throws for a key that was never
     saved, which is normal on first run, so a failed read just means "nothing
     stored". A key that IS stored but can't be parsed/validated is different:
     autosave would soon overwrite it with the default state, silently
     destroying whatever was in it. So the unreadable raw value is first copied
     to "<key>_corrupt_backup" and the person is told, then loading carries on
     with defaults. */
  useEffect(() => {
    (async () => {
      const unreadable = [];
      const loadKey = async (key, apply) => {
        let raw = null;
        try {
          const r = await appStorage.get(key);
          raw = r && r.value;
        } catch (e) { return; /* never saved yet */ }
        if (!raw) return;
        try {
          apply(JSON.parse(raw));
        } catch (e) {
          unreadable.push(key);
          try { await appStorage.set(key + '_corrupt_backup', String(raw)); } catch (e2) { console.warn('Could not back up unreadable data for', key, e2); }
        }
      };
      try {
        {
          await loadKey('cd_sts', (v) => {
            const parsed = sanitizeLoadedItems(v);
            dp({ t: 'LOAD', v: parsed });
            itemsR.current = parsed;
          });
          await loadKey('cd_lib', (v) => setLibrary(v));
          await loadKey('cd_start', (v) => setStartStId(v));
          await loadKey('cd_instr', (v) => setCustomInstructionsText(v));
          await loadKey('cd_canvas_size', (v) => {
            if (v && Number.isFinite(v.w) && Number.isFinite(v.h) && v.w > 0 && v.h > 0) {
              setCanvasSize({ w: Math.round(clamp(v.w, MIN_CANVAS_W, MAX_CANVAS_W)), h: Math.round(clamp(v.h, MIN_CANVAS_H, MAX_CANVAS_H)) });
            } else throw new Error('invalid canvas size');
          });
        }
      } finally {
        if (unreadable.length) setNotice('Some saved data could not be read, so this session started from defaults. A backup copy of the unreadable data was kept.');
        setLoading(false);
      }
    })();
  }, []);

  /* Each storage write (window.storage.set on the host) is its own message, and
     `items` in particular changes on EVERY raw mousemove tick during a
     drag (see onCanvasMouseDownSelect's onMove, and the draw/circle
     tools) — not just once per drag. Writing on every change meant a
     single drag, or placing a run of stitches with the circle tool,
     could fire dozens of storage writes in under a second, which was
     enough on its own to exhaust the host's message rate limit — so a
     later, perfectly normal action (like clicking Export) would then
     fail with "Message rate limit exceeded", even though export itself
     never touched this channel. Debouncing each key's write to fire
     once after a short quiet period (400ms) collapses a burst of rapid
     changes into a single message, while still saving promptly enough
     that closing the tab shortly after the last edit won't lose data.
     Each key is debounced independently since they change at very
     different rates (cd_sts constantly during editing; cd_start rarely). */
  const DEBOUNCE_MS = 400;
  const saveWarnedRef = useRef(false);
  function useDebouncedStorageWrite(key, value, ready) {
    const timerRef = useRef(null);
    const latestRef = useRef(value);
    useEffect(() => {
      if (!ready) return;
      latestRef.current = value;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        Promise.resolve()
            .then(() => appStorage.set(key, JSON.stringify(value)))
            .catch(e => {
              console.warn('Autosave failed for', key, e);
              // Tell the person once per session; repeating it on every edit would be noise.
              if (!saveWarnedRef.current) {
                saveWarnedRef.current = true;
                setNotice('Your browser couldn\u2019t save your work automatically (its storage may be full or blocked). Use Menu \u2192 Save As to keep a copy of your pattern.');
              }
            });
      }, DEBOUNCE_MS);
      return () => { if (timerRef.current) clearTimeout(timerRef.current); };
    }, [key, value, ready]);
    // Closing the tab within the debounce window would drop the last edit,
    // so a pending write is flushed synchronously as the page is hidden
    // (local backends only; the host's async storage can't be flushed here).
    useEffect(() => {
      if (!ready) return undefined;
      const flush = () => {
        if (timerRef.current === null || appStorage.kind() !== 'local') return;
        try { appStorage.setNow(key, JSON.stringify(latestRef.current)); } catch (e) { /* storage full or blocked: nothing more can be done while closing */ }
        clearTimeout(timerRef.current);
        timerRef.current = null;
      };
      window.addEventListener('pagehide', flush);
      return () => window.removeEventListener('pagehide', flush);
    }, [key, ready]);
  }

  useDebouncedStorageWrite('cd_sts', items, !loading);
  useDebouncedStorageWrite('cd_lib', library, !loading);
  useDebouncedStorageWrite('cd_start', startStId, !loading);
  useDebouncedStorageWrite('cd_instr', customInstructionsText, !loading);
  useDebouncedStorageWrite('cd_canvas_size', canvasSize, !loading);

  const selItems = useMemo(() => items.filter(i => selIds.includes(i.id)), [items, selIds]);

  const clearSel = useCallback(() => setSelIds([]), []);

  const updSelAll = useCallback((patchFn) => {
    setItems(cur => cur.map(it => selIdsR.current.includes(it.id) ? { ...it, ...(typeof patchFn === 'function' ? patchFn(it) : patchFn) } : it));
  }, [setItems]);

  const deleteSelected = useCallback(() => {
    if (selIdsR.current.length === 0) return;
    setItems(cur => cur.filter(it => !selIdsR.current.includes(it.id)));
    if (selIdsR.current.includes(startStId)) setStartStId(null);
    setSelIds([]);
  }, [setItems, startStId]);

  const copySelected = useCallback(() => {
    setClipboard(itemsR.current.filter(it => selIdsR.current.includes(it.id)).map(it => ({ ...it })));
  }, []);

  const pasteClipboard = useCallback((offset) => {
    offset = offset || 30;
    if (clipboard.length === 0) return;
    const newItems = remapRingIds(clipboard.map(it => ({ ...it, id: uid(), x: it.x + offset, y: it.y + offset })));
    setItems(cur => [...cur, ...newItems]);
    setSelIds(newItems.map(it => it.id));
  }, [clipboard, setItems]);

  const duplicateSelected = useCallback(() => {
    const sel = itemsR.current.filter(it => selIdsR.current.includes(it.id));
    if (sel.length === 0) return;
    const dupes = remapRingIds(sel.map(it => ({ ...it, id: uid(), x: it.x + 40, y: it.y + 40 })));
    setItems(cur => [...cur, ...dupes]);
    setSelIds(dupes.map(it => it.id));
  }, [setItems]);

  const cutSelected = useCallback(() => { copySelected(); deleteSelected(); }, [copySelected, deleteSelected]);

  // Repeat Pattern: the selected stitches are the portion to repeat (see utils/repeatPattern.js).
  const openRepeat = useCallback(() => {
    setMenuOpen(false);
    if (selIdsR.current.length === 0) { setNotice('Select the stitches you want to repeat first.'); return; }
    setShowRepeat(true);
  }, []);
  const applyRepeat = useCallback((result) => {
    if (!result || result.error) return;
    const patches = new Map(result.updates.map(u => [u.id, u.patch]));
    setItems(cur => [...cur.map(it => (patches.has(it.id) ? { ...it, ...patches.get(it.id) } : it)), ...result.items]);
    setSelIds([...selIdsR.current, ...result.items.map(it => it.id)]);
    setShowRepeat(false);
  }, [setItems]);

  const setZoomClamped = useCallback((z) => setZoom(clamp(z, 0.25, 4)), []);
  const zoomIn = useCallback(() => setZoomClamped(zoom + 0.1), [zoom, setZoomClamped]);
  const zoomOut = useCallback(() => setZoomClamped(zoom - 0.1), [zoom, setZoomClamped]);

  const toCanvasCoords = useCallback((clientX, clientY) => {
    const wrap = wrapRef.current;
    if (!wrap) return { x: 0, y: 0 };
    const rect = wrap.getBoundingClientRect();
    const x = (clientX - rect.left + wrap.scrollLeft) / zoom;
    const y = (clientY - rect.top + wrap.scrollTop) / zoom;
    return { x, y };
  }, [zoom]);

  /* Canvas resize via a bottom-right drag handle (see the JSX handle
     below), the same "grab a corner, drag" convention used for resizing
     windows/panels elsewhere in this app. The handle's own screen-space
     drag delta is divided by `zoom` so dragging feels 1:1 regardless of
     current zoom level, matching how toCanvasCoords converts other
     pointer positions.

     canvasResizeDraft holds a LIVE preview size while dragging (canvas
     background/grid update immediately for feedback) without touching
     the committed canvasSize state — and therefore without re-triggering
     the debounced storage write — until the drag ends, at which point the
     final size either commits directly, or (if it would clip existing
     stitches) first asks for confirmation via the existing askConfirm
     dialog, matching how New Canvas / Clear Canvas already confirm
     destructive actions. Committing only on mouseup, not on every
     mousemove, also avoids flooding the debounced storage writer with a
     drag's worth of intermediate sizes. */
  const [canvasResizeDraft, setCanvasResizeDraft] = useState(null);
  const MIN_CANVAS_W = 300, MIN_CANVAS_H = 200;
  const MAX_CANVAS_W = 6000, MAX_CANVAS_H = 6000;

  const commitCanvasSize = useCallback((nextW, nextH) => {
    let maxX = 0, maxY = 0;
    itemsR.current.forEach(it => {
      const ext = itemHalfExtent(it);
      maxX = Math.max(maxX, it.x + ext.hw);
      maxY = Math.max(maxY, it.y + ext.hh);
    });
    const wouldClip = itemsR.current.length > 0 && (nextW < maxX || nextH < maxY);
    const apply = () => setCanvasSize({ w: Math.round(nextW), h: Math.round(nextH) });
    if (wouldClip) {
      askConfirm('Shrinking the canvas will move it smaller than where some stitches are placed, and they may no longer be visible or included in exports. Shrink anyway?', apply);
    } else {
      apply();
    }
  }, [askConfirm]);

  const startCanvasResize = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX, startY = e.clientY;
    const originW = canvasSizeR.current.w, originH = canvasSizeR.current.h;
    function onMove(ev) {
      const dx = (ev.clientX - startX) / zoomRef.current;
      const dy = (ev.clientY - startY) / zoomRef.current;
      const nextW = clamp(originW + dx, MIN_CANVAS_W, MAX_CANVAS_W);
      const nextH = clamp(originH + dy, MIN_CANVAS_H, MAX_CANVAS_H);
      setCanvasResizeDraft({ w: nextW, h: nextH });
    }
    function onUp(ev) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      const dx = (ev.clientX - startX) / zoomRef.current;
      const dy = (ev.clientY - startY) / zoomRef.current;
      const nextW = clamp(originW + dx, MIN_CANVAS_W, MAX_CANVAS_W);
      const nextH = clamp(originH + dy, MIN_CANVAS_H, MAX_CANVAS_H);
      setCanvasResizeDraft(null);
      if (Math.round(nextW) !== originW || Math.round(nextH) !== originH) {
        commitCanvasSize(nextW, nextH);
      }
    }
    // See onCanvasMouseDownCircle for why pointercancel needs its own
    // listener. A cancel here discards the resize draft without calling
    // commitCanvasSize — that function can trigger the shrink-confirmation
    // dialog, which should never fire from an interrupted, non-deliberate
    // gesture.
    function onCancel() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      setCanvasResizeDraft(null);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }, [commitCanvasSize]);

  useEffect(() => {
    function onKey(e) {
      const tag = (e.target && e.target.tagName) || '';
      // isContentEditable catches the rich-text editor's <div
      // contentEditable>, which the tag-name check above never did (its
      // tagName is DIV, not INPUT/TEXTAREA). Without this, every keystroke
      // typed into that editor — Backspace/Delete included — was ALSO
      // being caught by this window-level listener: e.preventDefault()
      // blocked the browser's native text editing, and deleteSelected()
      // fired instead, deleting whatever canvas stitches happened to be
      // selected rather than deleting a character in the rich text. The
      // same leak affected every other shortcut here too (Ctrl+Z/A/C/V/X/D,
      // Escape, zoom keys, and the S/E/T/G tool hotkeys), not just
      // Backspace/Delete — typing a plain "g" while writing pattern notes
      // was silently toggling the canvas grid, for one example.
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); dp({ t: 'UNDO' }); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); dp({ t: 'REDO' }); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSelIds(itemsR.current.map(i => i.id)); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copySelected(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteClipboard(30); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') { e.preventDefault(); cutSelected(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); return; }
      if (e.key === 'Escape') { setSelIds([]); setTool('select'); setDrawType(null); return; }
      if (e.key === '+' || e.key === '=') { setZoomClamped(zoomRef.current + 0.1); return; }
      if (e.key === '-') { setZoomClamped(zoomRef.current - 0.1); return; }
      if (e.key === '0') { setZoomClamped(1); return; }
      const k = e.key.toLowerCase();
      if (k === 's') setTool('select');
      else if (k === 'h') { setTool('pan'); setDrawType(null); }
      else if (k === 'e') setTool('erase');
      else if (k === 't') setTool('text');
      else if (k === 'g') setGrid(v => !v);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [copySelected, pasteClipboard, cutSelected, duplicateSelected, deleteSelected, setZoomClamped]);

  const zoomRef = useRef(zoom);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    function onWheel(e) {
      if (e.ctrlKey) {
        e.preventDefault();
        setZoomClamped(zoomRef.current + (e.deltaY < 0 ? 0.1 : -0.1));
      }
    }
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', onWheel);
  }, [setZoomClamped]);

  // Design from Instructions (see utils/instructionDesign.js).
  const [instrTab, setInstrTab] = useState('text');
  const [designSpec, setDesignSpec] = useState(newDesignSpec);
  const [designError, setDesignError] = useState(null);
  const createDesign = useCallback((parsed, mode) => {
    const made = layoutDesign(parsed, p.st);
    const old = mode === 'add' ? itemsR.current : [];
    const bounds = list => list.reduce((b, it) => {
      const e = itemHalfExtent(it);
      return { x0: Math.min(b.x0, it.x - e.hw), x1: Math.max(b.x1, it.x + e.hw), y0: Math.min(b.y0, it.y - e.hh), y1: Math.max(b.y1, it.y + e.hh) };
    }, { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
    const n = bounds(made);
    const top = old.length ? bounds(old).y1 + 30 : 20; // added designs go below what is there
    const w = Math.max(CANVAS_W, Math.ceil(n.x1 - n.x0 + 40)), h = Math.max(CANVAS_H, Math.ceil(top + n.y1 - n.y0 + 20));
    if (w > MAX_CANVAS_W || h > MAX_CANVAS_H) { setDesignError('This design is too big for the canvas. Use fewer rows or stitches.'); return; }
    const dx = 20 - n.x0, dy = top - n.y0; // top-left of the canvas
    made.forEach(it => { it.x += dx; it.y += dy; });
    setCanvasSize({ w, h });
    setItems([...old, ...made]);
    setSelIds(made.map(it => it.id));
    if (mode === 'replace') { setStartStId(null); setCustomInstructionsText(null); }
    // Flat rows start at the left, so mark the first foundation chain for the written instructions.
    if (parsed.flat) setStartStId(made[0].id);
    setDesignError(null);
    setInstrTab('text');
  }, [p.st, setItems, CANVAS_W, CANVAS_H]);

  const placeDrawStitch = useCallback((x, y, rotation) => {
    const nid = uid();
    const item = { id: nid, type: drawType, x, y, color: p.st, rotation, gap: drawGap, scaleX: defaultScaleXFor(drawType), scaleY: 1, curve: 0 };
    drawBatchRef.current.push(item);
    setDrawGhost({ x, y, rotation });
    setItems(cur => [...cur, item]);
  }, [drawType, drawGap, p.st, setItems]);

  const onCanvasMouseDownDraw = useCallback((e) => {
    if (!drawType) return;
    e.preventDefault();
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    const startX = clamp(x, 19, CANVAS_W - 19), startY = clamp(y, 19, CANVAS_H - 19);
    drawLastRef.current = { x: startX, y: startY };
    drawBatchRef.current = [];
    placeDrawStitch(startX, startY, 0);
    function onMove(ev) {
      ev.preventDefault();
      const { x: mx, y: my } = toCanvasCoords(ev.clientX, ev.clientY);
      const last = drawLastRef.current;
      const dx = mx - last.x, dy = my - last.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= drawGapRef.current) {
        const rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
        const nx = clamp(mx, 19, CANVAS_W - 19), ny = clamp(my, 19, CANVAS_H - 19);
        drawLastRef.current = { x: nx, y: ny };
        setItems(cur => {
          const batch = drawBatchRef.current;
          if (batch.length === 1) {
            const firstId = batch[0].id;
            cur = cur.map(it => it.id === firstId ? { ...it, rotation } : it);
            batch[0] = { ...batch[0], rotation };
          }
          const nid = uid();
          const item = { id: nid, type: drawType, x: nx, y: ny, color: p.st, rotation, gap: drawGapRef.current, scaleX: defaultScaleXFor(drawType), scaleY: 1, curve: 0 };
          batch.push(item);
          setDrawGhost({ x: nx, y: ny, rotation });
          return [...cur, item];
        });
      } else {
        setDrawGhost({ x: mx, y: my, rotation: drawLastRef.current.rotation || 0 });
      }
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDrawGhost(null);
      drawBatchRef.current = [];
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    // Free-hand draw already places each stitch immediately as the pointer
    // moves (inside onMove, via setItems), not on lift — so unlike the
    // circle/line tools there's nothing to discard on a cancel; stitches
    // already placed stay placed, same as they would on a normal lift.
    // Only the ghost preview and listeners need cleanup, which is exactly
    // what onUp already does, so it's reused directly rather than defining
    // a separate onCancel. Without this, a stylus pointercancel mid-stroke
    // would leave these listeners attached, so the next touch-down starts
    // a second overlapping draw stroke on top of the still-live first one.
    window.addEventListener('pointercancel', onUp);
  }, [drawType, toCanvasCoords, placeDrawStitch, p.st, setItems, CANVAS_W, CANVAS_H]);

  const onCanvasMouseDownCircle = useCallback((e) => {
    if (!drawType) return;
    e.preventDefault();
    const { x: ccx, y: ccy } = toCanvasCoords(e.clientX, e.clientY);
    const center = { x: ccx, y: ccy };

    function computeItems(r) {
      if (r < 12) return [];
      const circumference = 2 * Math.PI * r;
      const n = Math.max(3, Math.round(circumference / drawGapRef.current));
      const out = [];
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * 2 * Math.PI;
        out.push({
          x: clamp(center.x + r * Math.sin(ang), 19, CANVAS_W - 19),
          y: clamp(center.y - r * Math.cos(ang), 19, CANVAS_H - 19),
          rotation: (ang * 180) / Math.PI,
        });
      }
      return out;
    }

    setCircleDraft({ cx: center.x, cy: center.y, r: 0, items: [] });
    function onMove(ev) {
      ev.preventDefault();
      const { x: mx, y: my } = toCanvasCoords(ev.clientX, ev.clientY);
      const r = Math.hypot(mx - center.x, my - center.y);
      setCircleDraft({ cx: center.x, cy: center.y, r, items: computeItems(r) });
    }
    function onUp(ev) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      const { x: mx, y: my } = toCanvasCoords(ev.clientX, ev.clientY);
      const r = Math.hypot(mx - center.x, my - center.y);
      const pts = computeItems(r);
      if (pts.length > 0) {
        const ringId = uid();
        const newItems = pts.map(pt => ({
          id: uid(), type: drawType, x: pt.x, y: pt.y, color: p.st, rotation: pt.rotation,
          gap: drawGapRef.current, scaleX: defaultScaleXFor(drawType), scaleY: 1, curve: 0, ringId,
        }));
        setItems(cur => [...cur, ...newItems]);
        setSelIds(newItems.map(it => it.id));
      }
      setCircleDraft(null);
    }
    // A stylus can fire pointercancel instead of pointerup mid-drag. Without
    // handling it, these listeners never get removed, so the next
    // pointerdown (the person touching down again after an interrupted
    // stroke) starts a second, overlapping circle-draw on top of the still-
    // live first one. onCancel discards the in-progress preview rather than
    // committing it — an interrupted gesture is not a deliberately completed
    // one, same reasoning as the rubber-band select above.
    function onCancel() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      setCircleDraft(null);
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }, [drawType, toCanvasCoords, p.st, setItems, CANVAS_W, CANVAS_H]);

  const onCanvasMouseDownLine = useCallback((e) => {
    if (!drawType) return;
    e.preventDefault();
    const { x: sx, y: sy } = toCanvasCoords(e.clientX, e.clientY);
    const start = { x: sx, y: sy };

    function computeItems(end) {
      const dx = end.x - start.x, dy = end.y - start.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 8) return [];
      const rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
      const n = Math.max(2, Math.round(dist / drawGapRef.current) + 1);
      const out = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        out.push({
          x: clamp(start.x + dx * t, 19, CANVAS_W - 19),
          y: clamp(start.y + dy * t, 19, CANVAS_H - 19),
          rotation,
        });
      }
      return out;
    }

    setLineDraft({ x1: start.x, y1: start.y, x2: start.x, y2: start.y, items: [] });
    function onMove(ev) {
      ev.preventDefault();
      const { x: mx, y: my } = toCanvasCoords(ev.clientX, ev.clientY);
      setLineDraft({ x1: start.x, y1: start.y, x2: mx, y2: my, items: computeItems({ x: mx, y: my }) });
    }
    function onUp(ev) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      const { x: mx, y: my } = toCanvasCoords(ev.clientX, ev.clientY);
      const pts = computeItems({ x: mx, y: my });
      if (pts.length > 0) {
        const lineId = uid();
        const newItems = pts.map(pt => ({
          id: uid(), type: drawType, x: pt.x, y: pt.y, color: p.st, rotation: pt.rotation,
          gap: drawGapRef.current, scaleX: defaultScaleXFor(drawType), scaleY: 1, curve: 0, lineId,
        }));
        setItems(cur => [...cur, ...newItems]);
        setSelIds(newItems.map(it => it.id));
      }
      setLineDraft(null);
    }
    // See onCanvasMouseDownCircle above for why pointercancel needs its own
    // listener — same stylus-interruption issue, same fix: discard the
    // in-progress preview instead of committing it.
    function onCancel() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      setLineDraft(null);
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }, [drawType, toCanvasCoords, p.st, setItems, CANVAS_W, CANVAS_H]);


  const drawGapRef = useRef(drawGap);
  useEffect(() => { drawGapRef.current = drawGap; }, [drawGap]);

  const onCanvasMouseDownSelect = useCallback((e, clickedId) => {
    if (clickedId) {
      if (e.shiftKey) {
        setSelIds(cur => cur.includes(clickedId) ? cur.filter(i => i !== clickedId) : [...cur, clickedId]);
      } else if (!selIdsR.current.includes(clickedId)) {
        setSelIds([clickedId]);
      }
      const startCanvas = toCanvasCoords(e.clientX, e.clientY);
      const idsToMove = (e.shiftKey ? selIdsR.current : (selIdsR.current.includes(clickedId) ? selIdsR.current : [clickedId]));
      const origin = itemsR.current.filter(it => idsToMove.includes(it.id)).map(it => ({ id: it.id, x: it.x, y: it.y }));
      function onMove(ev) {
        ev.preventDefault();
        const cur = toCanvasCoords(ev.clientX, ev.clientY);
        const dx = cur.x - startCanvas.x, dy = cur.y - startCanvas.y;
        setItems(curItems => curItems.map(it => {
          const o = origin.find(oo => oo.id === it.id);
          if (!o) return it;
          const nx = o.x + dx, ny = o.y + dy;
          return { ...it, x: clamp(nx, 0, CANVAS_W), y: clamp(ny, 0, CANVAS_H) };
        }));
      }
      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      }
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      // See the rubber-band branch below for why pointercancel needs its
      // own listener — a stylus can fire it mid-drag instead of pointerup,
      // and without cleanup here the item-drag listeners stay live into the
      // next, unrelated pointerdown. onUp has no commit step to skip on
      // cancel (it only removes listeners), so it's safe to reuse directly.
      window.addEventListener('pointercancel', onUp);
      return;
    }
    const start = toCanvasCoords(e.clientX, e.clientY);
    setRubber({ x0: start.x, y0: start.y, x1: start.x, y1: start.y });
    let moved = false;
    function onMove(ev) {
      ev.preventDefault();
      const cur = toCanvasCoords(ev.clientX, ev.clientY);
      moved = true;
      setRubber(r => r ? { ...r, x1: cur.x, y1: cur.y } : r);
    }
    function cleanupListeners() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    }
    function onUp(ev) {
      cleanupListeners();
      if (moved) {
        setRubber(r => {
          if (r) {
            const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1);
            const y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
            // Select on any overlap between the rubber-band box and the
            // stitch's own rendered footprint, rather than requiring the
            // stitch's center point (it.x/it.y) to land inside the box.
            // Center-only hit-testing was always a bit loose with a mouse
            // (people tend to draw generous boxes that comfortably enclose
            // centers), but a stylus's precision made it obvious: someone
            // can draw a box that visually hugs a group of stitches —
            // especially tall ones like dc/tr/dtr, whose footprint extends
            // well above and below its center — and have it select nothing,
            // because every center point sits just outside the drawn edge
            // even though every stitch looks fully enclosed. Using each
            // item's actual bounding box (its base canvas dimensions scaled
            // by scaleX/scaleY, same effective footprint the selection
            // outline itself is drawn at) makes the box select exactly what
            // it visually appears to enclose, for any input device.
            const picked = itemsR.current.filter(it => {
              if (it.type === 'text') {
                // Text items have no stored width/height — fall back to the
                // same center-point test they've always used.
                return it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1;
              }
              const dims = canvasDimsFor(it.type, it);
              const effW = dims.w * (it.scaleX || 1), effH = dims.h * (it.scaleY || 1);
              const itLeft = it.x - effW / 2, itRight = it.x + effW / 2;
              const itTop = it.y - effH / 2, itBot = it.y + effH / 2;
              return itLeft <= x1 && itRight >= x0 && itTop <= y1 && itBot >= y0;
            }).map(it => it.id);
            setSelIds(picked);
          }
          return null;
        });
      } else {
        setSelIds([]);
        setRubber(null);
      }
    }
    // A stylus can fire pointercancel mid-drag instead of a clean pointerup
    // (angle change, palm-rejection re-evaluation, pressure dropping near
    // zero). Previously nothing listened for it, so the pointermove/
    // pointerup listeners from THIS drag stayed attached to window even
    // after the stylus lifted — and the dangling `rubber` box was never
    // cleared. The next touch-down then fired a brand-new pointerdown,
    // which looked like the app "forgot" the stylus had lifted and started
    // an entirely new selection box, while the old listeners quietly kept
    // running in the background too. onCancel treats an interrupted drag
    // like an incomplete one: it clears the rubber box WITHOUT committing a
    // selection (deliberately not reusing onUp's commit branch — a
    // cancelled stroke's box position is not a deliberate, completed
    // gesture), matching the existing "clicked without dragging" behavior.
    function onCancel() {
      cleanupListeners();
      setSelIds([]);
      setRubber(null);
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }, [toCanvasCoords, setItems, CANVAS_W, CANVAS_H]);

  const onCanvasClickText = useCallback((e) => {
    e.preventDefault();
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    setTextEntry({ x, y, value: '', editId: null });
  }, [toCanvasCoords]);

  const startEditText = useCallback((it) => {
    setTextEntry({ x: it.x, y: it.y, value: it.content, editId: it.id });
  }, []);

  const commitTextEntry = useCallback(() => {
    if (textEntry) {
      const trimmed = textEntry.value.trim();
      if (textEntry.editId) {
        if (trimmed) {
          setItems(cur => cur.map(it => it.id === textEntry.editId ? { ...it, content: textEntry.value } : it));
        } else {
          // Edited down to empty — remove the text item rather than leave
          // an empty label behind.
          setItems(cur => cur.filter(it => it.id !== textEntry.editId));
          setSelIds(cur => cur.filter(i => i !== textEntry.editId));
        }
      } else if (trimmed) {
        const nid = uid();
        setItems(cur => [...cur, { id: nid, type: 'text', x: textEntry.x, y: textEntry.y, content: textEntry.value, fontSize: 16, color: p.st, rotation: 0 }]);
        setSelIds([nid]);
      }
    }
    setTextEntry(null);
  }, [textEntry, setItems, p.st]);

  const eraseStitch = useCallback((idToErase) => {
    setItems(cur => cur.filter(it => it.id !== idToErase));
    if (idToErase === startStId) setStartStId(null);
    setSelIds(cur => cur.filter(i => i !== idToErase));
  }, [setItems, startStId]);

  const toggleStart = useCallback((idToMark) => {
    setStartStId(cur => cur === idToMark ? null : idToMark);
  }, []);

  const onItemMouseDown = useCallback((e, item) => {
    if (tool === 'pan') return; // Select is off: a drag starting on a stitch scrolls the canvas like anywhere else
    e.stopPropagation();
    // A finger on a stitch is moving that stitch: a second finger must not turn it into a scroll.
    if (e.pointerType === 'touch') touchGestureRef.current = { mode: 'item' };
    if (tool === 'select' || tool === 'draw' || tool === 'circle' || tool === 'line') onCanvasMouseDownSelect(e, item.id);
    else if (tool === 'erase') eraseStitch(item.id);
    else if (tool === 'start') { if (item.type !== 'text') toggleStart(item.id); }
  }, [tool, onCanvasMouseDownSelect, eraseStitch, toggleStart]);

  const onCanvasMouseDown = useCallback((e) => {
    if (tool === 'draw') { onCanvasMouseDownDraw(e); return; }
    if (tool === 'circle') { onCanvasMouseDownCircle(e); return; }
    if (tool === 'line') { onCanvasMouseDownLine(e); return; }
    if (tool === 'select') { onCanvasMouseDownSelect(e, null); return; }
    if (tool === 'text') { onCanvasClickText(e); return; }
    if (tool === 'pan') {
      // Hand tool for mouse / stylus: drag the canvas around. (Touch is handled in onCanvasPointerDown.)
      const sc = wrapRef.current;
      if (!sc || e.button > 0) return;
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY, sl = sc.scrollLeft, st = sc.scrollTop;
      sc.style.cursor = 'grabbing';
      const mv = (ev) => { sc.scrollLeft = sl - (ev.clientX - x0); sc.scrollTop = st - (ev.clientY - y0); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); sc.style.cursor = ''; };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    }
  }, [tool, onCanvasMouseDownDraw, onCanvasMouseDownCircle, onCanvasMouseDownLine, onCanvasMouseDownSelect, onCanvasClickText]);


  /* ---- Touch scrolling --------------------------------------------------
     The canvas is touch-action:none (the app handles drags itself), so on a
     phone a finger drag could never scroll it. Touch pointers are therefore
     handled here; mouse and stylus keep the behaviour they always had.
       Select ON  (the arrow):  one finger on empty canvas draws the selection
         box (multi-select); a finger on a stitch moves it.
       Select OFF (the hand):   one finger scrolls the canvas, even when it
         starts on a stitch.
       Text / Erase / Start:    one finger on EMPTY canvas scrolls; a tap does
         what a click did (place text, ...).
       Two fingers, any tool:   scroll. In Select and the drawing tools the
         first finger's action is held back for 90ms so a second finger
         arriving can turn the gesture into a scroll instead of leaving a
         stray selection change or stitch behind. */
  const touchPtsRef = useRef(new Map());   // pointerId -> {x, y}
  const touchGestureRef = useRef({ mode: 'none' });
  const clearTouchTimer = () => {
    const g = touchGestureRef.current;
    if (g.timer) { clearTimeout(g.timer); g.timer = null; }
  };

  useEffect(() => {
    const endPointer = (ev) => {
      if (ev.pointerType !== 'touch') return;
      const pts = touchPtsRef.current;
      const g = touchGestureRef.current;
      if (g.mode === 'pan1' && ev.pointerId === g.id && ev.type === 'pointerup' && !g.moved && g.onTap) g.onTap();
      if (g.mode === 'pending' && ev.pointerId === g.id && ev.type === 'pointerup') {
        // A tap that ended inside the 90ms hold-back: run it now (select / place a
        // stitch). Those handlers wait for their own pointerup, which has already
        // happened, so one is replayed for them (added after this one finishes).
        clearTouchTimer();
        touchGestureRef.current = { mode: 'draw' };
        g.fire();
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: ev.pointerId, pointerType: 'touch', clientX: ev.clientX, clientY: ev.clientY, bubbles: true }));
      }
      pts.delete(ev.pointerId);
      if (g.mode === 'pan2' && pts.size < 2) { clearTouchTimer(); touchGestureRef.current = { mode: 'ignore' }; }
      if (pts.size === 0) { clearTouchTimer(); touchGestureRef.current = { mode: 'none' }; }
    };
    const moveTouch = (ev) => {
      if (ev.pointerType !== 'touch') return;
      const pts = touchPtsRef.current;
      if (!pts.has(ev.pointerId)) return;
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const g = touchGestureRef.current;
      const sc = wrapRef.current;
      if (!sc) return;
      if (g.mode === 'pan1' && ev.pointerId === g.id) {
        const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
        if (!g.moved && Math.hypot(dx, dy) > 6) { g.moved = true; clearTouchTimer(); }
        if (g.moved) { ev.preventDefault(); sc.scrollLeft = g.sl - dx; sc.scrollTop = g.st - dy; }
      } else if (g.mode === 'pan2' && pts.size >= 2) {
        ev.preventDefault();
        const v = Array.from(pts.values());
        const cx = (v[0].x + v[1].x) / 2, cy = (v[0].y + v[1].y) / 2;
        sc.scrollLeft = g.sl - (cx - g.cx0); sc.scrollTop = g.st - (cy - g.cy0);
      }
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    window.addEventListener('pointermove', moveTouch, { passive: false });
    return () => {
      window.removeEventListener('pointerup', endPointer);
      window.removeEventListener('pointercancel', endPointer);
      window.removeEventListener('pointermove', moveTouch);
    };
  }, []);

  // Capture phase: sees every touch, including ones landing on a stitch.
  const onCanvasPointerDownCapture = useCallback((e) => {
    if (e.pointerType !== 'touch') return;
    const pts = touchPtsRef.current;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = touchGestureRef.current;
    if (pts.size < 2) return;
    // Second finger. Only turn into a scroll if nothing irreversible has
    // started (a stitch drag, a draw stroke or a rubber-band box in progress
    // are left alone).
    if (g.mode === 'none' || g.mode === 'pan1' || g.mode === 'pending') {
      const sc = wrapRef.current;
      if (!sc) return;
      clearTouchTimer();
      const v = Array.from(pts.values());
      touchGestureRef.current = { mode: 'pan2', sl: sc.scrollLeft, st: sc.scrollTop, cx0: (v[0].x + v[1].x) / 2, cy0: (v[0].y + v[1].y) / 2 };
      e.stopPropagation();
    }
  }, []);

  const onCanvasPointerDown = useCallback((e) => {
    if (e.pointerType !== 'touch') { onCanvasMouseDown(e); return; }
    const g0 = touchGestureRef.current;
    if (g0.mode === 'pan2' || g0.mode === 'ignore') return; // part of a scroll gesture
    const sc = wrapRef.current;
    if (!sc) { onCanvasMouseDown(e); return; }
    const holdBack = tool === 'select' || tool === 'draw' || tool === 'circle' || tool === 'line';
    if (holdBack) {
      // Hold the action back briefly so a second finger can claim it as a scroll.
      const pending = { mode: 'pending', id: e.pointerId, fire: () => onCanvasMouseDown(e) };
      touchGestureRef.current = pending;
      pending.timer = setTimeout(() => {
        if (touchGestureRef.current !== pending) return;
        touchGestureRef.current = { mode: 'draw' };
        onCanvasMouseDown(e);
      }, 90);
      return;
    }
    // Select off (hand) / Text / Erase / Start: a drag on the canvas scrolls it.
    const origin = { clientX: e.clientX, clientY: e.clientY, shiftKey: false, preventDefault() {} };
    const onTap = tool === 'text' ? () => onCanvasClickText(origin) : null;
    touchGestureRef.current = { mode: 'pan1', id: e.pointerId, x0: e.clientX, y0: e.clientY, sl: sc.scrollLeft, st: sc.scrollTop, moved: false, onTap };
  }, [tool, onCanvasMouseDown, onCanvasClickText]);

  /* Stitch Spacing. Stitches that were placed along a path move along
     that path: fully selected Circle-tool rings expand outward / shrink
     inward about their centre, and Line-tool stitches spread apart / pull
     together along their own line (first stitch stays put). Every such
     group is scaled by the same factor, so a single group lands on exactly
     gapVal and several keep their proportions. Everything else selected is
     spread along a row as before. */
  const applySpacing = useCallback((gapVal) => {
    const all = itemsR.current;
    const selSet = new Set(selIdsR.current);
    const groups = spacingGroups(all, selSet);
    const positions = {};
    const handled = new Set();
    if (groups.length) {
      const curGap = groups.reduce((a, g) => a + g.gap, 0) / groups.length;
      const k = gapVal / curGap;
      const { w: cw, h: ch } = canvasSizeR.current;
      groups.forEach(g => g.items.forEach(it => {
        handled.add(it.id);
        positions[it.id] = {
          x: clamp(g.pivot.x + (it.x - g.pivot.x) * k, 0, cw),
          y: clamp(g.pivot.y + (it.y - g.pivot.y) * k, 0, ch),
        };
      }));
    }
    const sel = all.filter(it => selSet.has(it.id) && !handled.has(it.id)).sort((a, b) => a.x - b.x);
    if (sel.length >= 2) {
      const minX = sel[0].x;
      sel.forEach((it, i) => { positions[it.id] = { x: minX + i * gapVal, y: it.y }; });
    }
    if (Object.keys(positions).length === 0) return;
    setItems(cur => cur.map(it => positions[it.id] ? { ...it, ...positions[it.id] } : it));
  }, [setItems]);

  const moveAlongRing = useCallback((dir, step) => {
    const { w: cw, h: ch } = canvasSizeR.current;
    const updates = rotateRingStitches(itemsR.current, new Set(selIdsR.current), dir, step, cw, ch);
    if (Object.keys(updates).length === 0) return;
    setItems(cur => cur.map(it => updates[it.id] ? { ...it, ...updates[it.id] } : it));
  }, [setItems]);

  const rotateLineAround = useCallback((deg, pivot) => {
    const { w: cw, h: ch } = canvasSizeR.current;
    const updates = rotateLineStitches(itemsR.current, new Set(selIdsR.current), deg, pivot, cw, ch);
    if (Object.keys(updates).length === 0) return;
    setItems(cur => cur.map(it => updates[it.id] ? { ...it, ...updates[it.id] } : it));
  }, [setItems]);

  const moveAlongLine = useCallback((dir, step) => {
    const { w: cw, h: ch } = canvasSizeR.current;
    const updates = slideLineStitches(itemsR.current, new Set(selIdsR.current), dir, step, cw, ch);
    if (Object.keys(updates).length === 0) return;
    setItems(cur => cur.map(it => updates[it.id] ? { ...it, ...updates[it.id] } : it));
  }, [setItems]);

  const setNameSel = useCallback((name) => {
    updSelAll(it => it.type === 'customSvg' ? { name } : {});
  }, [updSelAll]);

  const applyScale = useCallback((axis, val) => {
    updSelAll(it => ({ [axis]: val }));
  }, [updSelAll]);

  const applyCurve = useCallback((val) => {
    updSelAll(it => ({ curve: val }));
  }, [updSelAll]);

  const rotateSelBy = useCallback((deg) => {
    updSelAll(it => ({ rotation: ((it.rotation || 0) + deg) % 360 }));
  }, [updSelAll]);

  const setRotationAbs = useCallback((deg) => {
    updSelAll(() => ({ rotation: deg }));
  }, [updSelAll]);

  const setColorSel = useCallback((color) => {
    const valid = normalizeHexColor(color);
    if (!valid) return; // ignore anything that isn't a real colour
    updSelAll(() => ({ color: valid }));
  }, [updSelAll]);

  const setFontSizeSel = useCallback((sz) => {
    updSelAll(() => ({ fontSize: sz }));
  }, [updSelAll]);

  const newCanvas = useCallback(() => {
    setMenuOpen(false);
    askConfirm('Start a new canvas? Unsaved changes will be lost.', () => {
      setItems([]);
      setSelIds([]);
      setStartStId(null);
      setCustomInstructionsText(null);
      dp({ t: 'LOAD', v: [] });
    });
  }, [setItems, askConfirm]);

  const clearCanvas = useCallback(() => {
    setMenuOpen(false);
    askConfirm('Clear all stitches from the canvas?', () => {
      setItems([]);
      setSelIds([]);
      setStartStId(null);
    });
  }, [setItems, askConfirm]);

  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveName, setSaveName] = useState('');
  const saveToLibrary = useCallback(() => {
    setSaveName('Pattern ' + (library.length + 1));
    setShowSaveDialog(true);
    setMenuOpen(false);
  }, [library.length]);
  const confirmSave = useCallback(() => {
    const entry = { id: uid(), name: saveName || 'Untitled Pattern', items: itemsR.current, startStId, instructionsText: customInstructionsText, date: new Date().toISOString() };
    setLibrary(cur => [entry, ...cur]);
    setShowSaveDialog(false);
  }, [saveName, startStId, customInstructionsText]);

  const mergeItemsIntoCanvas = useCallback((incomingItems, incomingStartStId) => {
    const idMap = {};
    const cleaned = remapRingIds(sanitizeLoadedItems(incomingItems)
        .map(it => {
          const newId = uid();
          idMap[it.id] = newId;
          return { ...it, id: newId };
        }));
    if (cleaned.length === 0) return { addedCount: 0 };
    setItems(cur => [...cur, ...cleaned]);
    setSelIds(cleaned.map(it => it.id));
    if (!startStIdR.current && incomingStartStId && idMap[incomingStartStId]) {
      setStartStId(idMap[incomingStartStId]);
    }
    return { addedCount: cleaned.length };
  }, [setItems]);

  const startStIdR = useRef(startStId);
  useEffect(() => { startStIdR.current = startStId; }, [startStId]);

  const loadFromLibrary = useCallback((entry) => {
    const wasEmpty = itemsR.current.length === 0;
    const { addedCount } = mergeItemsIntoCanvas(entry.items, entry.startStId);
    if (wasEmpty && entry.instructionsText) setCustomInstructionsText(entry.instructionsText);
    setPage('design');
    if (addedCount === 0) setNotice('That pattern has no stitches to add.');
  }, [mergeItemsIntoCanvas]);

  const deleteFromLibrary = useCallback((id) => {
    setLibrary(cur => cur.filter(l => l.id !== id));
  }, []);

  const renameLibraryEntry = useCallback((id, name) => {
    setLibrary(cur => cur.map(l => l.id === id ? { ...l, name } : l));
  }, []);

  const [showWatermarkDialog, setShowWatermarkDialog] = useState(false);
  const [showRepeat, setShowRepeat] = useState(false);
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [showAbout, setShowAbout] = useState(false);

  /* Print: renders the chart (and the written instructions) into a hidden,
     always-mounted <iframe> and prints just that, so the app's own toolbar
     and panels never end up on the page. The frame is persistent (like the
     hidden download link) rather than created/removed on demand. */
  const printFrameRef = useRef(null);
  const printPendingRef = useRef(false);
  // Set once a print attempt is seen to be ignored (a page that blocks
  // window.print(), e.g. a sandboxed embed without allow-modals). From then
  // on Print explains that instead of repeating a call the browser will
  // only ignore (and log a console warning for) again.
  const printBlockedRef = useRef(false);
  // Hands a finished HTML document to the hidden print frame; onPrintFrameLoad then prints it.
  const printHtml = useCallback((html) => {
    const frame = printFrameRef.current;
    if (!frame) throw new Error('no print frame');
    printPendingRef.current = true;
    frame.srcdoc = html;
  }, []);
  // Menu > Print: only the chart (the drawing on the canvas), scaled to fit one page.
  const printPattern = useCallback(async () => {
    setMenuOpen(false);
    if (itemsR.current.length === 0) { setNotice('There is nothing on the canvas to print yet.'); return; }
    if (printBlockedRef.current) { setNotice('Sorry, printing isn\u2019t available here.'); return; }
    try {
      const svg = buildSvgString(itemsR.current, CANVAS_W, CANVAS_H, watermark);
      const xb = exportBounds(itemsR.current, CANVAS_W, CANVAS_H);
      const canvas = await rasterizeSvgToCanvas(svg, xb.w, xb.h, EXPORT_RASTER_SCALE, '#ffffff');
      const imgUrl = canvas.toDataURL('image/png');
      const html = '<!doctype html><html><head><meta charset="utf-8"><title>Crochet chart</title>'
          + '<style>@page{margin:14mm}html,body{margin:0}'
          + 'img{display:block;margin:0 auto;max-width:100%;max-height:245mm;width:auto;height:auto}</style></head><body>'
          + '<img src="' + imgUrl + '" alt="Crochet chart" />'
          + '</body></html>';
      printHtml(html);
    } catch (err) {
      setNotice('Could not prepare the chart for printing. Please try again.');
    }
  }, [watermark, CANVAS_W, CANVAS_H, printHtml]);
  // Menu > PDF Pattern > Print: the pages of the generated PDF, one image per sheet, so the whole
  // file (title, notes, chart, abbreviations, instructions, footer) prints exactly as exported.
  const printPdfPages = useCallback((pages) => {
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>Crochet pattern</title>'
        + '<style>@page{margin:0}html,body{margin:0}'
        + 'img{display:block;width:100%;height:auto;break-after:page;page-break-after:always}'
        + 'img:last-child{break-after:auto;page-break-after:auto}</style></head><body>'
        + pages.map((src, i) => '<img src="' + src + '" alt="Page ' + (i + 1) + '" />').join('')
        + '</body></html>';
    printHtml(html);
  }, [printHtml]);
  const onPrintFrameLoad = useCallback(() => {
    if (!printPendingRef.current) return;
    printPendingRef.current = false;
    const frame = printFrameRef.current;
    try {
      const win = frame.contentWindow;
      // A page that blocks printing (e.g. a sandboxed embed without
      // allow-modals) ignores print() silently and never fires
      // `beforeprint`, so its absence is how a blocked print is noticed.
      let started = false;
      win.addEventListener('beforeprint', () => { started = true; }, { once: true });
      win.focus();
      win.print();
      setTimeout(() => {
        if (!started) {
          printBlockedRef.current = true;
          setNotice('Sorry, printing isn\u2019t available here.');
        }
      }, 800);
    } catch (err) {
      printBlockedRef.current = true;
      setNotice('Sorry, printing isn\u2019t available here.');
    }
  }, []);

  const [exportReady, setExportReady] = useState(null);
  const downloadAnchorRef = useRef(null);

  async function saveBlobToUserLocation(filename, blob) {
    if (window.showSaveFilePicker) {
      try {
        const dot = filename.lastIndexOf('.');
        const ext = dot >= 0 ? filename.slice(dot) : '';
        const mimeType = blob.type || 'application/octet-stream';
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'File', accept: { [mimeType]: [ext] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return 'saved';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        return 'failed';
      }
    }
    return 'unsupported';
  }

  /* Starts the download immediately on a persistent, always-mounted
     hidden <a> (see the JSX below) — the same safe pattern already used
     for JSON import (fileInputRef): clicking a stable, pre-existing
     element, never creating/appending/removing a node on the fly. That
     create+append+click+remove churn is what previously tripped this
     host's own DOM-mutation message-passing layer into a rate limit
     (confirmed via browser console errors), so it's avoided entirely
     here. If the anchor click doesn't result in a saved file for some
     reason, showDownloadDialog remains as a visible-link fallback. */
  const startDirectDownload = useCallback((filename, blob) => {
    const reader = new FileReader();
    reader.onload = () => {
      const a = downloadAnchorRef.current;
      if (!a) { showDownloadDialogRef.current(filename, blob); return; }
      a.href = reader.result;
      a.download = filename;
      a.click();
    };
    reader.readAsDataURL(blob);
  }, []);

  /* Fallback dialog with an editable filename and a real, user-clickable
     download link — shown only if the direct click above couldn't run. */
  const showDownloadDialog = useCallback((filename, blob, kind) => {
    const reader = new FileReader();
    reader.onload = () => setExportReady({ filename: stripTypedExtension(filename, kind), dataUrl: reader.result, kind: kind || 'file' });
    reader.readAsDataURL(blob);
  }, []);
  const showDownloadDialogRef = useRef(showDownloadDialog);
  useEffect(() => { showDownloadDialogRef.current = showDownloadDialog; }, [showDownloadDialog]);

  /* forceDialog skips the native save-file picker AND the direct-click
     anchor, going straight to the "Save your ..." dialog with an editable
     file name. Every export (SVG, PNG, JPG, PDF, pattern file) uses it, so
     the person always gets to name the file, whichever browser or host the
     app runs in. */
  const offerDownload = useCallback(async (filename, blob, kind, forceDialog) => {
    if (forceDialog) { showDownloadDialog(filename, blob, kind); return; }
    const result = await saveBlobToUserLocation(filename, blob);
    if (result === 'saved') { setNotice(`Saved ${filename}.`); return; }
    if (result === 'cancelled') return;
    startDirectDownload(filename, blob);
  }, [showDownloadDialog, startDirectDownload]);

  const downloadSvg = useCallback(() => {
    const svg = buildSvgString(itemsR.current, CANVAS_W, CANVAS_H, watermark);
    offerDownload('crochet-pattern.svg', new Blob([svg], { type: 'image/svg+xml' }), 'SVG', true);
    setMenuOpen(false);
  }, [watermark, offerDownload, CANVAS_W, CANVAS_H]);

  const exportPng = useCallback(async () => {
    setMenuOpen(false);
    try {
      const svg = buildSvgString(itemsR.current, CANVAS_W, CANVAS_H, watermark);
      const xb = exportBounds(itemsR.current, CANVAS_W, CANVAS_H);
      const canvas = await rasterizeSvgToCanvas(svg, xb.w, xb.h, EXPORT_RASTER_SCALE, null);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      offerDownload('crochet-pattern.png', blob, 'PNG', true);
    } catch (err) {
      setNotice('Could not export PNG. Please try again.');
    }
  }, [watermark, offerDownload, CANVAS_W, CANVAS_H]);

  const exportJpg = useCallback(async () => {
    setMenuOpen(false);
    try {
      const svg = buildSvgString(itemsR.current, CANVAS_W, CANVAS_H, watermark);
      const xb = exportBounds(itemsR.current, CANVAS_W, CANVAS_H);
      const canvas = await rasterizeSvgToCanvas(svg, xb.w, xb.h, EXPORT_RASTER_SCALE, '#ffffff');
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      offerDownload('crochet-pattern.jpg', blob, 'JPG', true);
    } catch (err) {
      setNotice('Could not export JPG. Please try again.');
    }
  }, [watermark, offerDownload, CANVAS_W, CANVAS_H]);

  const [showPdfDialog, setShowPdfDialog] = useState(false);
  const [pdfTitle, setPdfTitle] = useState('My Crochet Pattern');
  // Rich-text block for free-form notes/photos, placed after the title.
  const [pdfDetailsHtml, setPdfDetailsHtml] = useState('');
  // Separate structured Yarn/Needle Size/Gauge fields, kept alongside the
  // rich-text block (below it, both in the dialog and in the PDF) rather
  // than folded into it — printed with no heading of their own, same as
  // the rich-text block above them.
  const [pdfYarn, setPdfYarn] = useState('');
  const [pdfNeedle, setPdfNeedle] = useState('');
  const [pdfGauge, setPdfGauge] = useState('');
  // Per-section include/exclude toggles for the PDF. These gate each
  // section in ADDITION to its existing "is there anything to show"
  // check (e.g. legend still only prints if the pattern actually uses
  // stitches) — turning a toggle on never conjures content that isn't
  // there, it only ever suppresses content that otherwise would print.
  const [pdfIncludeChart, setPdfIncludeChart] = useState(true);
  const [pdfIncludeAbbr, setPdfIncludeAbbr] = useState(true);
  const [pdfIncludeInstructions, setPdfIncludeInstructions] = useState(true);
  // Per-section custom heading text, editable only while that section's
  // own toggle is checked. Pre-filled with the section's old fixed label
  // as a default so the field isn't empty/confusing the first time its
  // toggle is turned on, but the person can change or clear it freely.
  const [pdfChartHeading, setPdfChartHeading] = useState('Chart');
  const [pdfAbbrHeading, setPdfAbbrHeading] = useState('Abbreviations');
  const [pdfInstructionsHeading, setPdfInstructionsHeading] = useState('Instructions');
  // Optional footer text, printed centered at the bottom of every PDF
  // page. This REPLACES the old behavior where the app's Watermark text
  // was automatically printed as that same footer on every export — the
  // two are now independent: this field is pre-filled from the current
  // watermark text each time the dialog opens (a convenient starting
  // point, since that's what people were already using this spot for),
  // but editing it here doesn't change the app's watermark setting, and
  // changing the watermark elsewhere doesn't retroactively change this
  // once the dialog is open.
  const [pdfFooterText, setPdfFooterText] = useState('');
  const [pdfGenerating, setPdfGenerating] = useState(false); // false | 'preview' | 'export'
  const [pdfPreview, setPdfPreview] = useState(null); // { pages: [dataUrl], blob, filename }
  const clearPdfPreview = useCallback(() => setPdfPreview(null), []);
  const openPdfDialog = useCallback(() => {
    setMenuOpen(false);
    setPdfFooterText(watermark.text || '');
    setShowPdfDialog(true);
  }, [watermark.text]);
  const confirmExportPdf = useCallback(async (mode) => {
    const isPreview = mode === 'preview';
    const isPrint = mode === 'print';
    if (isPrint && printBlockedRef.current) { setNotice('Sorry, printing isn\u2019t available here.'); return; }
    setPdfGenerating(isPreview ? 'preview' : 'print');
    try {
      // Rich-text pattern details are rasterized the same way the chart
      // itself is (HTML/SVG -> canvas), so the hand-built PDF writer
      // below only ever has to place image blocks rather than understand
      // rich text. cssWidth of 532pt matches the PDF page's own content
      // width (612pt page - 40pt margins each side), so the rasterized
      // block's effective font/line sizing when scaled into the page
      // matches what the person saw while typing.
      //
      // The resulting canvas is then SLICED into page-height chunks
      // (sliceCanvasIntoJpegChunks) rather than kept as one image — a
      // single oversized image XObject can only ever occupy one page in
      // a PDF (there's no "continue this image on the next page"
      // primitive), so a long Pattern Details block previously either
      // left a mostly-empty page behind it or had its overflow silently
      // never rendered at all past the first page's bottom edge. These
      // DETAILS_PAGE_* constants mirror buildPatternPdf's own pageH(792)/
      // margin(40)/footerH(26) page geometry, converted into the
      // detailsCanvas's pixel space (content width 532pt * scale 2 =
      // 1064px wide, so usable page height 792-40-66=686pt also * 2 in
      // that same space) — kept in sync by comment rather than by a
      // shared constant since buildPatternPdf's values are local to that
      // function, not exported.
      const DETAILS_RASTER_SCALE = 2;
      const DETAILS_PAGE_USABLE_HEIGHT_PX = (792 - 40 - 66) * DETAILS_RASTER_SCALE;
      // The FIRST chunk starts right after the title on page 1, not at the
      // top of a fresh page — buildPatternPdf's title block consumes a
      // fixed, known amount of page 1's height before Pattern Details ever
      // begins (ensureSpace(24) + a 28pt line-height step after writeText),
      // so this mirrors that same arithmetic to size only the first slice
      // to the space actually left over, rather than a full page's height.
      // Without this, a first chunk sized like every other (full-page)
      // chunk can never fit in the space remaining after the title, so
      // buildPatternPdf's ensureSpace pushes it to page 2 regardless — the
      // slicing itself works (confirmed: no content lost across pages),
      // but page 1 was left nearly empty, which was the actual bug.
      const DETAILS_FIRST_CHUNK_HEIGHT_PX = (792 - 40 - 28 - 66) * DETAILS_RASTER_SCALE;
      const detailsCanvas = await rasterizeHtmlToCanvas(pdfDetailsHtml, 532, DETAILS_RASTER_SCALE);
      const detailsChunks = detailsCanvas
          ? await sliceCanvasIntoJpegChunks(detailsCanvas, DETAILS_PAGE_USABLE_HEIGHT_PX, 0.92, DETAILS_FIRST_CHUNK_HEIGHT_PX)
          : [];
      // Chart rasterization is skipped entirely when the Chart toggle is
      // off — jpegBytes stays null and buildPatternPdf's own "is there a
      // chart" check (if (jpegBytes && jpegW && jpegH)) already omits the
      // section for a null image, so no separate flag is needed for this
      // one; the toggle's only job is to decide whether this expensive
      // rasterization work happens at all.
      let jpegBytes = null, jpegW = 0, jpegH = 0;
      if (pdfIncludeChart) {
        const svg = buildSvgString(itemsR.current, CANVAS_W, CANVAS_H, watermark);
        const xb = exportBounds(itemsR.current, CANVAS_W, CANVAS_H);
        const canvas = await rasterizeSvgToCanvas(svg, xb.w, xb.h, EXPORT_RASTER_SCALE, '#ffffff');
        const jpegBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
        jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
        jpegW = canvas.width; jpegH = canvas.height;
      }
      const lines = customInstructionsText !== null ? customInstructionsText.split('\n') : buildInstructions(itemsR.current, startStId, direction, uk);
      // Legend: one entry per unique stitch type actually placed on the
      // canvas (text items excluded — they aren't stitches), in the
      // order each type first appears, with a small rasterized symbol
      // thumbnail plus its abbreviation and full name in the currently
      // active US/UK terminology. Building this list means rasterizing one
      // thumbnail per unique stitch type, so it's skipped entirely (an
      // empty array) when the Abbreviations toggle is off, rather than
      // doing that work and then discarding it in the PDF writer.
      const legend = [];
      if (pdfIncludeAbbr) {
        const usedTypes = [];
        const seenTypes = new Set();
        itemsR.current.forEach(it => {
          if (it.type === 'text' || seenTypes.has(it.type) || !STITCH_MAP[it.type]) return;
          seenTypes.add(it.type);
          usedTypes.push(it.type);
        });
        for (const type of usedTypes) {
          const legendSvg = legendSymbolSvgString(type, '#1c1c1c');
          const legendCanvas = await rasterizeSvgToCanvas(legendSvg, 40, 40, 4, '#ffffff');
          const legendJpegBlob = await new Promise(resolve => legendCanvas.toBlob(resolve, 'image/jpeg', 0.92));
          const legendJpegBytes = new Uint8Array(await legendJpegBlob.arrayBuffer());
          legend.push({
            jpegBytes: legendJpegBytes, jpegW: legendCanvas.width, jpegH: legendCanvas.height,
            abbr: stitchLabel(type, uk, false), fullName: stitchLabel(type, uk, true),
          });
        }
      }
      let pdfPagesCaptured = null;
      const pdfBytes = buildPatternPdf({
        title: pdfTitle || 'Crochet Pattern',
        detailsChunks,
        yarn: pdfYarn, needle: pdfNeedle, gauge: pdfGauge,
        jpegBytes, jpegW, jpegH,
        chartHeading: pdfIncludeChart ? pdfChartHeading : '',
        abbrHeading: pdfIncludeAbbr ? pdfAbbrHeading : '',
        instructionsHeading: pdfIncludeInstructions ? pdfInstructionsHeading : '',
        instructionLines: pdfIncludeInstructions ? (lines.length ? lines : ['(No stitches on the canvas yet.)']) : [],
        legend,
        watermarkText: pdfFooterText,
        onPages: (ps) => { pdfPagesCaptured = ps; },
      });
      const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
      if (isPreview) {
        const pages = await renderPdfPagesToDataUrls(pdfPagesCaptured || []);
        setPdfPreview({ pages, blob: pdfBlob, filename: pdfFilenameFromTitle(pdfTitle) });
      } else if (isPrint) {
        // Higher resolution than the on-screen preview, since this goes to paper.
        const pages = await renderPdfPagesToDataUrls(pdfPagesCaptured || [], 2.5);
        setShowPdfDialog(false);
        printPdfPages(pages);
      }
    } catch (err) {
      // Surface the real browser error (e.g. "SecurityError: Failed to
      // execute 'toBlob' on 'HTMLCanvasElement': Tainted canvases may not
      // be exported") rather than a generic message — this exact class of
      // export silently failing with no diagnosable cause is what made the
      // canvas-tainting bug below so hard to track down from a bug report
      // alone; a blank "could not generate" notice leaves no trail.
      const detail = err && (err.message || err.name) ? ` (${err.message || err.name})` : '';
      setNotice(`Could not generate the PDF. Please try again.${detail}`);
    } finally {
      setPdfGenerating(false);
    }
  }, [watermark, direction, uk, pdfTitle, pdfDetailsHtml, pdfYarn, pdfNeedle, pdfGauge, pdfIncludeChart, pdfIncludeAbbr, pdfIncludeInstructions, pdfChartHeading, pdfAbbrHeading, pdfInstructionsHeading, pdfFooterText, startStId, printPdfPages, customInstructionsText, CANVAS_W, CANVAS_H]);

  const exportJson = useCallback(async () => {
    setMenuOpen(false);
    try {
      const data = { formatVersion: 2, sts: itemsR.current, lib: library, startStId, watermarkText: watermark.text, instructionsText: customInstructionsText };
      const bytes = await encodePatternFile(data);
      offerDownload('crochet-pattern.crochet', new Blob([bytes], { type: 'application/octet-stream' }), 'pattern file', true);
    } catch (err) {
      setNotice('Could not create the pattern file. Please try again.');
    }
  }, [library, startStId, watermark.text, customInstructionsText, offerDownload]);

  const fileInputRef = useRef(null);
  const triggerImport = useCallback(() => { setMenuOpen(false); fileInputRef.current && fileInputRef.current.click(); }, []);
  const onImportFile = useCallback((e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setNotice('That file is too large to import (limit 25 MB).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      let data;
      try {
        data = await decodePatternFile(reader.result);
      } catch (err) {
        // Messages thrown by decodePatternFile are written for the person
        // (damaged/edited file, newer version); anything else is a bad file.
        const known = err && err.message && !(err instanceof SyntaxError);
        setNotice(known ? err.message : 'Could not read this file. Please choose a pattern file exported from this app.');
        return;
      }
      try {
        if (!data || typeof data !== 'object' || !Array.isArray(data.sts)) throw new Error('bad');
        // Scan + rebuild everything from checked values before touching the
        // canvas, so unsafe content can be reported and never gets in.
        const report = newSecurityReport();
        const cleanSts = sanitizeLoadedItems(data.sts, report);
        const cleanLib = (Array.isArray(data.lib) ? data.lib.slice(0, 500) : []).map(l => cleanLibraryEntry(l, report)).filter(Boolean);
        const startId = typeof data.startStId === 'string' ? data.startStId : null;
        const instr = typeof data.instructionsText === 'string' ? data.instructionsText.slice(0, 20000) : null;
        const doImport = () => {
          const wasEmpty = itemsR.current.length === 0;
          mergeItemsIntoCanvas(cleanSts, startId);
          if (cleanLib.length) {
            setLibrary(cur => {
              const existingIds = new Set(cur.map(l => l.id));
              const toAdd = cleanLib.filter(l => !existingIds.has(l.id));
              return [...cur, ...toAdd];
            });
          }
          if (wasEmpty && instr) setCustomInstructionsText(instr);
        };
        if (report.notes.size) askConfirm(securityWarning(report), doImport, 'Import cleaned copy');
        else doImport();
      } catch (err) {
        setNotice('Could not read this file. Please choose a pattern file exported from this app.');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  }, [mergeItemsIntoCanvas, askConfirm]);

  const svgFileInputRef = useRef(null);
  const triggerImportSvg = useCallback(() => { setMenuOpen(false); svgFileInputRef.current && svgFileInputRef.current.click(); }, []);
  const onImportSvgFile = useCallback((e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_SVG_BYTES) {
      setNotice('That SVG file is too large to import (limit 5 MB).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = String(reader.result);
        if (!/<svg[\s>]/i.test(raw)) throw new Error('not an svg');
        const report = newSecurityReport();
        const cleaned = sanitizeImportedSvgMarkup(raw, report);
        if (!cleaned) {
          if (report.notes.size) { setNotice('This SVG wasn\u2019t imported because it contains content that isn\u2019t safe: ' + Array.from(report.notes).join('; ') + '.'); return; }
          throw new Error('unusable svg');
        }
        const size = parseSvgNaturalSize(cleaned) || { w: 60, h: 60 };
        // Cap the item's initial on-canvas size so a large/high-res SVG
        // doesn't drop in far bigger than the canvas itself — same
        // "comfortably fits" intent as the legend/icon thumbnails
        // elsewhere in this file, just applied to a whole placed item
        // instead of a small fixed box. The file's own aspect ratio is
        // preserved; only the larger axis is clamped.
        // Larger side is kept between MIN_DIM and MAX_DIM, aspect ratio
        // preserved. MIN_DIM is 50 (half of the earlier 100) and MAX_DIM is 150
        // (half of the earlier 300), so a small file such as a 24px icon
        // no longer lands on the chart as a speck.
        const MAX_DIM = 150, MIN_DIM = 50;
        const longSide = Math.max(size.w, size.h);
        const scale = longSide > MAX_DIM ? MAX_DIM / longSide : longSide < MIN_DIM ? MIN_DIM / longSide : 1;
        // The file's own coordinate space (its viewBox, else its natural
        // size) — needed so exports draw it correctly now that it can be
        // shown at a different size than the file declares.
        const vbMatch = cleaned.match(/<svg\b[^>]*\bviewBox\s*=\s*["']([^"']+)["']/i);
        const svgViewBox = vbMatch ? vbMatch[1].trim() : `0 0 ${size.w} ${size.h}`;
        const svgW = size.w * scale, svgH = size.h * scale;
        const svgDataUri = svgToDataUri(cleaned);
        const nid = uid();
        const addSvgItem = () => {
          setItems(cur => [...cur, {
            id: nid, type: 'customSvg', x: CANVAS_W / 2, y: CANVAS_H / 2, rotation: 0,
            scaleX: 1, scaleY: 1, svgW, svgH, svgViewBox, svgDataUri, svgMarkup: cleaned,
            // Stitch name used in the written instructions: the imported file's name by default, editable in the properties panel.
            name: String(file.name || '').replace(/\.svg$/i, '').trim().slice(0, 60),
          }]);
          setSelIds([nid]);
          setTool('select');
        };
        // Anything unsafe was already stripped from `cleaned`; the person is told and chooses.
        if (report.notes.size) askConfirm(securityWarning(report), addSvgItem, 'Import cleaned copy');
        else addSvgItem();
      } catch (err) {
        setNotice('Could not read this file. Please choose a valid SVG file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, [setItems, CANVAS_W, CANVAS_H, askConfirm]);

  const stats = useMemo(() => {
    const counts = {};
    items.forEach(it => {
      if (it.type === 'text') return;
      const label = itemLabel(it, uk, false);
      counts[label] = (counts[label] || 0) + 1;
    });
    return counts;
  }, [items, uk]);

  const autoInstructionEntries = useMemo(() => buildInstructionEntries(items, startStId, direction, uk), [items, startStId, direction, uk]);
  const autoInstructionLines = useMemo(() => autoInstructionEntries.map(e => e.text), [autoInstructionEntries]);
  const instructionLines = customInstructionsText !== null ? customInstructionsText.split('\n') : autoInstructionLines;

  // Keeps the panel's title bar reachable: below the top bar and inside the window.
  const clampInstrPos = (x, y, width) => {
    const minY = document.querySelector('[data-topbar]')?.getBoundingClientRect().bottom ?? 0;
    return {
      x: Math.min(Math.max(x, 80 - width), window.innerWidth - 80),
      y: Math.max(minY, Math.min(y, window.innerHeight - 40)),
    };
  };
  const onInstrHeaderMouseDown = useCallback((e) => {
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    const origin = { ...instrPos };
    const width = e.currentTarget.offsetWidth;
    function onMove(ev) {
      ev.preventDefault();
      setInstrPos(clampInstrPos(origin.x + (ev.clientX - startX), origin.y + (ev.clientY - startY), width));
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    // A stylus can fire pointercancel instead of pointerup mid-drag (angle
    // change, palm-rejection re-evaluation, pressure dropping near zero).
    // Without listening for it, the pointermove/pointerup listeners above
    // are never removed — they stay live, so the NEXT pointerdown (the
    // person touching down again, thinking the drag ended) starts a second,
    // overlapping drag on top of the still-active first one. Reusing onUp
    // here is correct since this handler has no "commit" step to skip on
    // cancel — it only ever removes its own listeners.
    window.addEventListener('pointercancel', onUp);
  }, [instrPos]);

  /* The instructions panel uses the browser's native CSS `resize: both`
     drag handle, which changes its DOM size without React knowing.
     Observe it directly so a resize actually persists in instrSize —
     otherwise closing and reopening the panel would silently snap it
     back to the default every time. */
  const instrPanelRef = useRef(null);
  useEffect(() => {
    if (!showInstr) return;
    const el = instrPanelRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // ResizeObserver.observe() fires its callback once immediately with
    // the element's size AT THE MOMENT OBSERVATION STARTS — before layout
    // has necessarily settled on first paint. Without a guard, that first
    // (non-user) callback was being written straight into instrSize, which
    // is itself what sets the panel's width/height style — so a transient
    // undersized first measurement got locked in as the new "default" and
    // the panel visibly shrank right after opening. Skipping the first
    // callback means only a genuine post-mount size change (an actual
    // drag on the resize handle) ever updates instrSize.
    let skippedInitial = false;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (!skippedInitial) { skippedInitial = true; return; }
      const { width, height } = entry.contentRect;
      setInstrSize(prev => (Math.round(width) === Math.round(prev.w) && Math.round(height) === Math.round(prev.h))
          ? prev
          : { w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showInstr]);

  const selCount = selIds.length;
  const singleSel = selCount === 1 ? selItems[0] : null;
  const nonTextSelCount = selItems.filter(i => i.type !== 'text').length;
  const commonGap = useMemo(() => {
    if (selItems.length < 2) return 40;
    const groups = spacingGroups(items, new Set(selIds));
    if (groups.length) return Math.round(groups.reduce((a, g) => a + g.gap, 0) / groups.length) || 40;
    const sorted = [...selItems].sort((a, b) => a.x - b.x);
    const diffs = [];
    for (let i = 1; i < sorted.length; i++) diffs.push(sorted[i].x - sorted[i - 1].x);
    return Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length) || 40;
  }, [selItems, items, selIds]);

  // Collapse the mobile panel back to its icon strip whenever the
  // selection is cleared, so a later, unrelated selection always starts
  // from the collapsed state rather than staying pinned open from an
  // earlier expand.
  useEffect(() => {
    if (selCount === 0) setMobilePanelExpanded(false);
  }, [selCount]);

  // Stitch tap (mobile bottom bar and desktop sidebar): arms draw mode
  // directly for that stitch, and keeps it marked selected so its
  // highlight persists across draws until a different stitch (or tool)
  // is chosen.
  /* Tapping a stitch in the mobile bar or desktop sidebar arms it for drawing; tapping the stitch
     that is already armed disarms it again (back to Select, nothing armed). */
  const selectMobileDrawStitch = useCallback((stType) => {
    if (drawType === stType && (tool === 'draw' || tool === 'circle' || tool === 'line')) {
      setDrawType(null);
      setTool('select');
      return;
    }
    setDrawType(stType);
    setTool(t => (t === 'circle' || t === 'line') ? t : 'draw');
  }, [drawType, tool]);

  function TBtn({ active, onClick, title, label, children, danger }) {
    return (
        <button
            onClick={onClick}
            title={title} aria-label={label || title}
            style={{
              height: 30, minWidth: 30, padding: '0 8px', borderRadius: 6,
              background: active ? p.ac : 'rgba(255,255,255,.08)',
              color: active ? p.act : p.tbt,
              border: active ? `1.5px solid ${p.act}` : '1.5px solid transparent',
              cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', gap: 4,
              opacity: danger ? 0.9 : 1,
              flexShrink: 0,
            }}
        >{children}</button>
    );
  }

  return (
      <div style={{ width: '100%', height: '100vh', display: 'flex', flexDirection: 'column', background: p.bg, color: p.tx, fontFamily: "'Segoe UI', system-ui, sans-serif", overflow: 'hidden' }}>
        <input ref={fileInputRef} type="file" accept=".crochet,.json,application/json,application/octet-stream" style={{ display: 'none' }} onChange={onImportFile} />
        <input ref={svgFileInputRef} type="file" accept="image/svg+xml,.svg" style={{ display: 'none' }} onChange={onImportSvgFile} />
        <a ref={downloadAnchorRef} style={{ display: 'none' }} rel="noopener">hidden download link</a>
        <iframe ref={printFrameRef} title="print" onLoad={onPrintFrameLoad} style={{ position: 'fixed', left: -9999, top: 0, width: 0, height: 0, border: 0 }} />

        <div data-topbar
             onScroll={isMobile ? () => setMenuOpen(false) : undefined}
             style={{
               height: isMobile ? 46 : 'auto', minHeight: 46, background: p.tb, color: p.tbt, display: 'flex', alignItems: 'center', padding: isMobile ? '0 10px' : '4px 10px', gap: 8, position: 'relative', zIndex: 50,
               // Desktop layout: let the toolbar wrap onto a second row when the window is too
               // narrow for every button, instead of clipping the right-hand items (Design,
               // Instructions, Library, Help, zoom) with no way to scroll to them.
               flexWrap: isMobile ? 'nowrap' : 'wrap', rowGap: 4,
               overflowX: isMobile ? 'auto' : 'visible', overflowY: isMobile ? 'hidden' : 'visible', WebkitOverflowScrolling: 'touch',
             }}>
          <div ref={menuBtnRef} style={{ position: 'relative', flexShrink: 0 }}>
            <TBtn onClick={() => {
              if (!menuOpen && menuBtnRef.current) {
                // Measure just before opening so the fixed-position dropdown
                // (below) can anchor itself under the real button location —
                // getBoundingClientRect is viewport-relative, which is exactly
                // what position:fixed needs, and sidesteps the toolbar's own
                // scroll offset entirely rather than trying to compensate for
                // it. This used to run only on mobile (isMobile gated both
                // the measurement AND which positioning strategy the dropdown
                // below used — 'fixed' here, bare 'absolute' on desktop), but
                // isMobile is just window.innerWidth < 900, and Chrome's
                // "Request Desktop Site" on a phone changes how the page's
                // viewport is laid out and zoomed without necessarily keeping
                // that check in sync with where things actually render on
                // screen — which was making the desktop-positioned dropdown
                // open somewhere off the visible, zoomed page. Using the same
                // measured position:fixed approach unconditionally removes
                // that dependency on the breakpoint entirely: it's correct
                // regardless of viewport width, zoom, or toolbar scroll state,
                // so there's no longer a separate "desktop" code path for
                // this to fall out of sync with.
                setMenuBtnRect(menuBtnRef.current.getBoundingClientRect());
              }
              setMenuOpen(v => !v);
            }} title="Menu">&#9776;</TBtn>
            {menuOpen && (
                <div style={{
                  position: 'fixed',
                  top: menuBtnRect ? menuBtnRect.bottom + 4 : 46,
                  left: menuBtnRect ? menuBtnRect.left : 10,
                  background: p.pn, color: p.tx, border: `1px solid ${p.bd}`, borderRadius: 8, minWidth: 190,
                  boxShadow: '0 8px 24px rgba(0,0,0,.25)', overflow: 'hidden', zIndex: 95,
                }}>
                  {[
                    ['\u25FB New Canvas', newCanvas],
                    ['\u00A9 Add Watermark', () => { setShowWatermarkDialog(true); setMenuOpen(false); }],
                    ['\u2750 Save to Library', saveToLibrary],
                    ['\u2B07 Save As\u2026', () => { setShowSaveAs(true); setMenuOpen(false); }],
                    ['\u2B06 Import Pattern File', triggerImport],
                    ['\u2B06 Import SVG Stitch', triggerImportSvg],
                    ['\u25A4 Generate PDF Pattern', openPdfDialog],
                    ['\u2399 Print', printPattern],
                    ['\u2139 About', () => { setShowAbout(true); setMenuOpen(false); }],
                  ].map(([label, fn]) => (
                      <div key={label} onClick={fn} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', cursor: 'pointer', fontSize: 13, textAlign: 'left' }}
                           onMouseEnter={e => e.currentTarget.style.background = p.hi}
                           onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        {/* Fixed-width icon column so every label starts at the same point. */}
                        <span aria-hidden="true" style={{ width: 16, flexShrink: 0, textAlign: 'center' }}>{label.slice(0, label.indexOf(' '))}</span>
                        <span>{label.slice(label.indexOf(' ') + 1)}</span>
                      </div>
                  ))}
                </div>
            )}
          </div>
          <div style={{ fontWeight: 700, fontSize: 14, letterSpacing: 0.3, marginRight: 6, whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 7 }}><img src={LOGO_DATA_URI} alt="Splendid Expressions logo" draggable={false} style={{ height: 26, width: 26 * LOGO_ASPECT, display: 'block' }} />Crochet Designer</div>

          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)', flexShrink: 0 }} />
          {/* Select is a toggle: on (highlighted) = dragging empty canvas draws a selection box; off
            (same arrow, not highlighted) = dragging scrolls the canvas instead. From a drawing
            tool it just returns to Select. */}
          <TBtn active={tool === 'select' || tool === 'draw' || tool === 'circle' || tool === 'line'}
                onClick={() => { if (tool === 'select') setTool('pan'); else { setTool('select'); setDrawType(null); } }}
                title={tool === 'pan' ? 'Select is off: dragging scrolls the canvas. Click to turn Select on (S)' : 'Select (S): drag to select several stitches. Click again to turn Select off and scroll by dragging (H)'}>&#8598;</TBtn>
          <TBtn active={tool === 'erase'} onClick={() => toggleTool('erase')} title="Erase (E)">&#10005;</TBtn>
          <TBtn active={tool === 'text'} onClick={() => toggleTool('text')} title="Text (T)">T</TBtn>
          <TBtn active={tool === 'start'} onClick={() => toggleTool('start')} title="Mark start stitch">&#9733;</TBtn>
          <TBtn active={tool === 'circle'} onClick={() => toggleShapeTool('circle')} title="Circle: drag to lay the selected stitch in a ring — pick a stitch below first">&#9711;</TBtn>
          <TBtn active={tool === 'line'} onClick={() => toggleShapeTool('line')} title="Line: drag to lay the selected stitch along a straight line — pick a stitch below first">&#9585;</TBtn>

          {(tool === 'draw' || tool === 'circle' || tool === 'line') && drawType && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,.08)', padding: '3px 8px', borderRadius: 6, flexShrink: 0 }}>
                <span style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{tool === 'circle' ? '\u25EF ' : tool === 'line' ? '\u2571 ' : ''}{stitchLabel(drawType, uk, true)}</span>
                <span title="Spacing between stitches along the path, circle, or line" style={{ fontSize: 11, opacity: 0.75, whiteSpace: 'nowrap' }}>Gap</span>
                <input type="range" aria-label="Spacing between stitches" min={20} max={80} value={drawGap} onChange={e => setDrawGap(Number(e.target.value))} style={{ width: 70 }} />
                <button aria-label="Exit draw mode" title="Exit draw mode" onClick={() => { setTool('select'); setDrawType(null); }} style={{ background: 'transparent', border: 'none', color: p.tbt, cursor: 'pointer', fontSize: 13, flexShrink: 0 }}>&#10005;</button>
              </div>
          )}

          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)', flexShrink: 0 }} />
          <TBtn active={grid} onClick={() => setGrid(v => !v)} title="Grid toggle (G)">&#8862;</TBtn>

          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)', flexShrink: 0 }} />
          <TBtn active={!uk} onClick={() => setUk(false)} title="US terminology">US</TBtn>
          <TBtn active={uk} onClick={() => setUk(true)} title="UK terminology">UK</TBtn>

          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)', flexShrink: 0 }} />
          <TBtn onClick={() => dp({ t: 'UNDO' })} title="Undo (Ctrl+Z)" label={hist.past.length > 0 ? `Undo (Ctrl+Z), ${hist.past.length} steps available` : undefined}>&#8617; {hist.past.length > 0 ? hist.past.length : ''}</TBtn>
          <TBtn onClick={() => dp({ t: 'REDO' })} title="Redo (Ctrl+Y)">&#8618; {hist.future.length > 0 ? hist.future.length : ''}</TBtn>
          <TBtn onClick={clearCanvas} title="Clear all stitches from the canvas" danger>Clear</TBtn>

          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)', flexShrink: 0 }} />
          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            {PALETTE_ORDER.map(k => (
                <div key={k} onClick={() => setPaletteKey(k)} title={PALETTES[k].name}
                     style={{ width: 16, height: 16, borderRadius: '50%', background: PALETTES[k].ac, cursor: 'pointer', border: paletteKey === k ? `2px solid ${p.tbt}` : '2px solid transparent', flexShrink: 0 }} />
            ))}
          </div>

          {!isMobile && <div style={{ flex: 1 }} />}

          <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
            <TBtn active={page === 'design'} onClick={() => setPage('design')}>Design</TBtn>
            <TBtn active={showInstr} onClick={() => { if (!showInstr) { setDesignError(null); setInstrTab(items.length ? 'text' : 'design'); setInstrPos(cur => clampInstrPos(cur.x, cur.y, instrSize.w)); } setShowInstr(v => !v); }} title="Toggle the pattern instructions panel">Instructions</TBtn>
            <TBtn active={page === 'library'} onClick={() => setPage('library')}>Library</TBtn>
            <TBtn active={page === 'help'} onClick={() => setPage('help')}>Help</TBtn>
          </div>

          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)', flexShrink: 0 }} />
          <TBtn onClick={zoomOut} title="Zoom out">&#8722;</TBtn>
          <div style={{ fontSize: 12, minWidth: 40, textAlign: 'center', flexShrink: 0 }}>{Math.round(zoom * 100)}%</div>
          <TBtn onClick={zoomIn} title="Zoom in">&#43;</TBtn>
        </div>

        {page === 'design' && (
            <React.Fragment>
              <div style={{ flex: 1, display: 'flex', flexDirection: isMobile ? 'column' : 'row', minHeight: 0 }}>
                {!isMobile && (
                    <SidebarStitchLibrary
                        p={p} uk={uk}
                        tool={tool} drawType={drawType} selectMobileDrawStitch={selectMobileDrawStitch}
                        library={library} loadFromLibrary={loadFromLibrary} deleteFromLibrary={deleteFromLibrary}
                        askConfirm={askConfirm}
                    />
                )}

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
                  <div
                      ref={wrapRef}
                      onPointerDownCapture={onCanvasPointerDownCapture}
                      onPointerDown={onCanvasPointerDown}
                      tabIndex={0} aria-label="Pattern canvas"
                      style={{ flex: 1, overflow: 'auto', outline: 'none', position: 'relative', background: p.bg, cursor: tool === 'pan' ? 'grab' : tool === 'text' ? 'text' : tool === 'erase' ? 'not-allowed' : (tool === 'draw' || tool === 'circle' || tool === 'line') ? 'crosshair' : 'default' }}
                  >
                    {loading && (
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: p.sub, fontSize: 13, zIndex: 40, background: p.bg }}>Loading&hellip;</div>
                    )}
                    <div style={{ width: (canvasResizeDraft ? canvasResizeDraft.w : CANVAS_W) * zoom, height: (canvasResizeDraft ? canvasResizeDraft.h : CANVAS_H) * zoom, position: 'relative' }}>
                      <div style={{
                        width: canvasResizeDraft ? canvasResizeDraft.w : CANVAS_W, height: canvasResizeDraft ? canvasResizeDraft.h : CANVAS_H,
                        transform: `scale(${zoom})`, transformOrigin: '0 0', position: 'absolute', top: 0, left: 0, background: p.cv, boxShadow: '0 0 0 1px ' + p.bd,
                        // touch-action was 'auto' in select mode specifically —
                        // meaning the browser was free to interpret a drag here as
                        // its own native pan/scroll gesture instead of handing a
                        // clean pointermove stream to onCanvasMouseDownSelect. For
                        // a mouse this mostly went unnoticed, but a stylus's
                        // gesture-recognition heuristics are quick to claim a
                        // single-pointer drag for native scrolling under
                        // touch-action:auto, which silently swallowed rubber-band
                        // select — pointerdown still fired, but no box ever got
                        // drawn because the browser, not this app, was handling
                        // the gesture. Every other tool in this file already uses
                        // 'none' for exactly this reason; select needs it just as
                        // much, since it's doing its own custom drag too. Panning
                        // the canvas is already handled by this element's own
                        // overflow:auto ancestor plus the explicit onWheel zoom
                        // handler, neither of which depends on touch-action, so
                        // nothing relies on 'auto' here.
                        touchAction: 'none',
                      }}>
                        {grid && (
                            <svg width={canvasResizeDraft ? canvasResizeDraft.w : CANVAS_W} height={canvasResizeDraft ? canvasResizeDraft.h : CANVAS_H} style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}>
                              <defs>
                                <pattern id="gridPattern" width="50" height="50" patternUnits="userSpaceOnUse">
                                  <path d="M 50 0 L 0 0 0 50" fill="none" stroke={p.bd} strokeWidth="1" opacity="0.5" />
                                </pattern>
                              </defs>
                              <rect width={canvasResizeDraft ? canvasResizeDraft.w : CANVAS_W} height={canvasResizeDraft ? canvasResizeDraft.h : CANVAS_H} fill="url(#gridPattern)" />
                            </svg>
                        )}

                        {watermark.text && (
                            <div style={{
                              position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%) rotate(-30deg)',
                              fontSize: 46, color: '#000', opacity: (watermark.opacity || 15) / 100, whiteSpace: 'nowrap', pointerEvents: 'none', fontWeight: 700,
                            }}>{watermark.text}</div>
                        )}

                        {items.map(it => {
                          const isSel = selIds.includes(it.id);
                          if (it.type === 'text') {
                            return (
                                <div key={it.id} onPointerDown={e => onItemMouseDown(e, it)} onDoubleClick={e => { e.stopPropagation(); startEditText(it); }}
                                     style={{
                                       position: 'absolute', left: it.x, top: it.y, transform: `translate(-50%,-50%) rotate(${it.rotation || 0}deg)`,
                                       fontSize: it.fontSize || 16, fontFamily: TEXT_FONT_STACK, color: it.color || p.st, cursor: 'move', userSelect: 'none', touchAction: 'none',
                                       outline: isSel ? `2px solid ${p.ac}` : 'none', outlineOffset: 3, padding: 2, whiteSpace: 'nowrap',
                                     }}>{it.content}</div>
                            );
                          }
                          if (it.type === 'customSvg') {
                            const svgW = it.svgW || 38, svgH = it.svgH || 38;
                            const cEffW = svgW * (it.scaleX || 1), cEffH = svgH * (it.scaleY || 1);
                            const cRot = it.rotation || 0;
                            return (
                                <div key={it.id} onPointerDown={e => onItemMouseDown(e, it)}
                                     style={{ position: 'absolute', left: it.x - cEffW / 2, top: it.y - cEffH / 2, width: cEffW, height: cEffH, cursor: tool === 'pan' ? 'grab' : tool === 'erase' ? 'not-allowed' : 'move', outline: isSel ? `2px solid ${p.ac}` : 'none', outlineOffset: 2, borderRadius: 6, transform: cRot ? `rotate(${cRot}deg)` : undefined, touchAction: 'none' }}>
                                  <img src={it.svgDataUri} alt="" draggable={false}
                                       style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', userSelect: 'none' }} />
                                  {startStId === it.id && (
                                      <div style={{ position: 'absolute', top: -5, left: -5, right: -5, bottom: -5, borderRadius: '50%', border: '2px solid #d64545', pointerEvents: 'none' }} />
                                  )}
                                </div>
                            );
                          }
                          const isStart = startStId === it.id;
                          const dims = canvasDimsFor(it.type);
                          const rot = it.rotation || 0;
                          // The outer box (and thus the selection outline and the
                          // click/drag hit-area) is sized to the stitch's ACTUAL
                          // rendered footprint — its base dimensions multiplied by
                          // scaleX/scaleY — not just the base dimensions. Without
                          // this, stretching a stitch via the Width/Height sliders
                          // made its visual size grow or shrink while the
                          // selection outline stayed pinned to the original,
                          // unscaled size, so the outline no longer matched what
                          // was actually drawn.
                          const effW = dims.w * (it.scaleX || 1);
                          const effH = dims.h * (it.scaleY || 1);
                          return (
                              <div key={it.id} onPointerDown={e => onItemMouseDown(e, it)}
                                   style={{ position: 'absolute', left: it.x - effW / 2, top: it.y - effH / 2, width: effW, height: effH, cursor: tool === 'pan' ? 'grab' : tool === 'erase' ? 'not-allowed' : 'move', outline: isSel ? `2px solid ${p.ac}` : 'none', outlineOffset: 2, borderRadius: 6, transform: rot ? `rotate(${rot}deg)` : undefined, touchAction: 'none' }}>
                                <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}>
                                  <StitchSymbol type={it.type} color={it.color || p.st} canvas scaleX={it.scaleX} scaleY={it.scaleY} curve={it.curve} />
                                </div>
                                {isStart && (
                                    <>
                                      <div style={{ position: 'absolute', top: -5, left: -5, right: -5, bottom: -5, borderRadius: '50%', border: '2px solid #d64545', pointerEvents: 'none' }} />
                                      <div style={{ position: 'absolute', top: -18, left: '50%', transform: `translateX(-50%) rotate(${-rot}deg)`, transformOrigin: 'center bottom', fontSize: 8, fontWeight: 800, color: '#d64545', letterSpacing: 0.5, whiteSpace: 'nowrap' }}>START</div>
                                    </>
                                )}
                              </div>
                          );
                        })}

                        {drawGhost && (() => {
                          const dims = canvasDimsFor(drawType);
                          return (
                              <div style={{ position: 'absolute', left: drawGhost.x - dims.w / 2, top: drawGhost.y - dims.h / 2, width: dims.w, height: dims.h, opacity: 0.55, pointerEvents: 'none' }}>
                                <StitchSymbol type={drawType} color={p.st} canvas rotation={drawGhost.rotation} />
                              </div>
                          );
                        })()}

                        {circleDraft && (
                            <>
                              <div style={{
                                position: 'absolute', left: circleDraft.cx - circleDraft.r, top: circleDraft.cy - circleDraft.r,
                                width: circleDraft.r * 2, height: circleDraft.r * 2, borderRadius: '50%',
                                border: `1.5px dashed ${p.ac}`, pointerEvents: 'none',
                              }} />
                              {/* Preview items are positions only (no ids) and the whole list is rebuilt on every pointer move, so the index IS their identity. */}
                              {circleDraft.items.map((it, i) => {
                                const dims = canvasDimsFor(drawType);
                                return (
                                    <div key={i} style={{ position: 'absolute', left: it.x - dims.w / 2, top: it.y - dims.h / 2, width: dims.w, height: dims.h, opacity: 0.55, pointerEvents: 'none' }}>
                                      <StitchSymbol type={drawType} color={p.st} canvas rotation={it.rotation} />
                                    </div>
                                );
                              })}
                              <div style={{
                                position: 'absolute', left: circleDraft.cx - 30, top: circleDraft.cy + circleDraft.r + 6,
                                fontSize: 11, color: p.ac, fontWeight: 600, background: p.cv, padding: '2px 6px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
                              }}>{circleDraft.items.length} stitches</div>
                            </>
                        )}

                        {lineDraft && (
                            <>
                              <svg width={CANVAS_W} height={CANVAS_H} style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}>
                                <line x1={lineDraft.x1} y1={lineDraft.y1} x2={lineDraft.x2} y2={lineDraft.y2} stroke={p.ac} strokeWidth="1.5" strokeDasharray="5 4" />
                              </svg>
                              {lineDraft.items.map((it, i) => {
                                const dims = canvasDimsFor(drawType);
                                return (
                                    <div key={i} style={{ position: 'absolute', left: it.x - dims.w / 2, top: it.y - dims.h / 2, width: dims.w, height: dims.h, opacity: 0.55, pointerEvents: 'none' }}>
                                      <StitchSymbol type={drawType} color={p.st} canvas rotation={it.rotation} />
                                    </div>
                                );
                              })}
                              <div style={{
                                position: 'absolute', left: lineDraft.x2 + 10, top: lineDraft.y2 - 10,
                                fontSize: 11, color: p.ac, fontWeight: 600, background: p.cv, padding: '2px 6px', borderRadius: 4, pointerEvents: 'none', whiteSpace: 'nowrap',
                              }}>{lineDraft.items.length} stitches</div>
                            </>
                        )}

                        {rubber && (
                            <div style={{
                              position: 'absolute',
                              left: Math.min(rubber.x0, rubber.x1), top: Math.min(rubber.y0, rubber.y1),
                              width: Math.abs(rubber.x1 - rubber.x0), height: Math.abs(rubber.y1 - rubber.y0),
                              background: p.ac + '22', border: `1px solid ${p.ac}`, pointerEvents: 'none',
                            }} />
                        )}

                        {textEntry && (
                            <input autoFocus value={textEntry.value} placeholder="Type text, Enter to save"
                                   onFocus={e => e.target.select()}
                                   onChange={e => setTextEntry(t => ({ ...t, value: e.target.value }))}
                                   onKeyDown={e => { if (e.key === 'Enter') commitTextEntry(); if (e.key === 'Escape') setTextEntry(null); }}
                                   onBlur={commitTextEntry}
                                   style={{ position: 'absolute', left: textEntry.x, top: textEntry.y, transform: 'translate(-50%,-50%)', fontSize: (textEntry.editId && (items.find(i => i.id === textEntry.editId) || {}).fontSize) || 16, fontFamily: TEXT_FONT_STACK, border: `1px solid ${p.ac}`, borderRadius: 4, padding: '2px 6px', outline: 'none', zIndex: 30 }} />
                        )}
                      </div>

                      {/* Resize handle: sits at the canvas's bottom-right corner in
                    SCREEN space (outside the scale(zoom) transform above, so
                    it stays a consistent drag-target size regardless of
                    zoom level) — the standard "grab a corner" resize
                    convention used elsewhere (e.g. the Instructions panel's
                    native CSS resize handle). Dragging updates
                    canvasResizeDraft live; the size only actually commits
                    (and persists) on mouseup, via commitCanvasSize. */}
                      <div
                          onPointerDown={startCanvasResize}
                          title="Drag to resize the canvas"
                          style={{
                            position: 'absolute',
                            left: (canvasResizeDraft ? canvasResizeDraft.w : CANVAS_W) * zoom - 14,
                            top: (canvasResizeDraft ? canvasResizeDraft.h : CANVAS_H) * zoom - 14,
                            width: 18, height: 18, cursor: 'nwse-resize', zIndex: 35,
                            display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none',
                          }}
                      >
                        <svg width="14" height="14" viewBox="0 0 14 14" style={{ opacity: 0.6 }}>
                          <path d="M13 1 L1 13 M13 6 L6 13 M13 11 L11 13" stroke={p.sub} strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </div>

                      {canvasResizeDraft && (
                          <div style={{
                            position: 'absolute',
                            left: (canvasResizeDraft.w * zoom) / 2, top: (canvasResizeDraft.h * zoom) + 8,
                            transform: 'translateX(-50%)', fontSize: 11.5, fontWeight: 600, color: p.ac,
                            background: p.cv, border: `1px solid ${p.bd}`, borderRadius: 5, padding: '3px 8px',
                            whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 35,
                          }}>{Math.round(canvasResizeDraft.w)} &times; {Math.round(canvasResizeDraft.h)}</div>
                      )}
                    </div>
                  </div>

                  {Object.keys(stats).length > 0 && (
                      <div style={{ height: 30, minHeight: 30, background: p.pn, borderTop: `1px solid ${p.bd}`, display: 'flex', alignItems: 'center', gap: 14, padding: '0 12px', fontSize: 11.5, color: p.sub, overflowX: 'auto' }}>
                        {Object.entries(stats).map(([label, count]) => (
                            <span key={label}><b style={{ color: p.tx }}>{count}</b> {label}</span>
                        ))}
                      </div>
                  )}

                  {isMobile && (
                      <MobileStitchBar
                          p={p} uk={uk} tool={tool} drawType={drawType}
                          selectMobileDrawStitch={selectMobileDrawStitch}
                      />
                  )}
                </div>

                {selCount > 0 && !isMobile && (
                    <PropertiesPanel
                        p={p} uk={uk} selItems={selItems} selCount={selCount} singleSel={singleSel} nonTextSelCount={nonTextSelCount}
                        startStId={startStId} toggleStart={toggleStart} setColorSel={setColorSel} commonGap={commonGap}
                        applySpacing={applySpacing} applyScale={applyScale} applyCurve={applyCurve} setFontSizeSel={setFontSizeSel}
                        rotateSelBy={rotateSelBy} setRotationAbs={setRotationAbs} moveAlongRing={moveAlongRing} moveAlongLine={moveAlongLine} rotateLineAround={rotateLineAround} setNameSel={setNameSel}
                        copySelected={copySelected} pasteClipboard={pasteClipboard} deleteSelected={deleteSelected} clearSel={clearSel} openRepeat={openRepeat}
                    />
                )}

              </div>

              {isMobile && selCount > 0 && (
                  <MobilePropertiesPanel
                      p={p} uk={uk} selItems={selItems} selCount={selCount} singleSel={singleSel} nonTextSelCount={nonTextSelCount}
                      startStId={startStId} toggleStart={toggleStart} setColorSel={setColorSel} commonGap={commonGap}
                      applySpacing={applySpacing} applyScale={applyScale} applyCurve={applyCurve} setFontSizeSel={setFontSizeSel}
                      rotateSelBy={rotateSelBy} setRotationAbs={setRotationAbs} moveAlongRing={moveAlongRing} moveAlongLine={moveAlongLine} rotateLineAround={rotateLineAround} setNameSel={setNameSel}
                      copySelected={copySelected} pasteClipboard={pasteClipboard} deleteSelected={deleteSelected} clearSel={clearSel} openRepeat={openRepeat}
                      expanded={mobilePanelExpanded} setExpanded={setMobilePanelExpanded}
                  />
              )}
            </React.Fragment>
        )}

        {/* Rendered at the app level (not inside the Design page) so the
          Instructions button works from Library and Help too. */}
        {showInstr && (
            <div ref={instrPanelRef} style={{
              position: 'fixed', left: instrPos.x, top: instrPos.y, width: instrSize.w, height: instrSize.h,
              minWidth: 240, minHeight: 180, background: p.pn, border: `1px solid ${p.bd}`, borderRadius: 10,
              boxShadow: '0 12px 32px rgba(0,0,0,.25)', display: 'flex', flexDirection: 'column', zIndex: 45, resize: 'both', overflow: 'auto',
            }}>
              <div onPointerDown={onInstrHeaderMouseDown} style={{ cursor: 'move', padding: '9px 12px', background: p.tb, color: p.tbt, borderRadius: '10px 10px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600, touchAction: 'none' }}>
                <span>&#182; Pattern Instructions ({uk ? 'UK' : 'US'})</span>
                <span onClick={() => setShowInstr(false)} style={{ cursor: 'pointer', opacity: 0.8 }}>&#10005;</span>
              </div>

              <div role="tablist" style={{ display: 'flex', flexShrink: 0, borderBottom: `1px solid ${p.bd}` }}>
                {[['text', 'Written instructions'], ['design', 'Design from instructions']].map(([id, label]) => (
                    <button key={id} type="button" role="tab" aria-selected={instrTab === id} onClick={() => { setDesignError(null); setInstrTab(id); }}
                            style={{ flex: 1, fontSize: 12, padding: '7px 6px', cursor: 'pointer', background: 'transparent', color: instrTab === id ? p.tx : p.sub, fontWeight: instrTab === id ? 700 : 400, border: 'none', borderBottom: `2px solid ${instrTab === id ? p.ac : 'transparent'}` }}>{label}</button>
                ))}
              </div>

              {instrTab === 'design' ? (
                  <InstructionDesignDialog p={p} uk={uk} spec={designSpec} setSpec={setDesignSpec} hasItems={items.length > 0}
                                           error={designError} onCreate={createDesign} />
              ) : editingInstructions ? (
                  <>
                  <textarea value={instrDraft} onChange={e => setInstrDraft(e.target.value)}
                            style={{ flex: 1, resize: 'none', border: 'none', outline: 'none', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.7, fontFamily: 'inherit', background: p.cv, color: p.tx }} />
                    <div style={{ display: 'flex', gap: 6, padding: '8px 10px', borderTop: `1px solid ${p.bd}` }}>
                      <button onClick={() => { setCustomInstructionsText(instrDraft); setEditingInstructions(false); }}
                              style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer' }}>Save</button>
                      <button onClick={() => setEditingInstructions(false)}
                              style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer' }}>Cancel</button>
                    </div>
                  </>
              ) : (
                  <>
                    {customInstructionsText !== null ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', borderBottom: `1px solid ${p.bd}`, fontSize: 11, color: p.sub }}>
                          <span style={{ flex: 1 }} />
                          <button onClick={() => setCustomInstructionsText(null)}
                                  style={{ fontSize: 10.5, padding: '4px 8px', borderRadius: 5, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer' }}>Use Auto-Generated</button>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', gap: 4, padding: '8px 10px', borderBottom: `1px solid ${p.bd}`, flexWrap: 'wrap' }}>
                          {[
                            ['auto', '\u2728 Auto', 'Chooses the reading direction for you'],
                            ['alt', '\u2195 Flat', 'Worked flat: direction alternates every row (work a row, turn, and work the next one the other way)'],
                            ['rounds', '\u25CE Circular', 'Worked in the round: every round is read in the same direction'],
                          ].map(([id, label, tip]) => (
                              <button key={id} title={tip} aria-label={tip} onClick={() => setDirection(id)} style={{
                                fontSize: 11, padding: '4px 7px', borderRadius: 5, cursor: 'pointer',
                                background: direction === id ? p.ac : p.btn, color: direction === id ? p.act : p.btnt, border: 'none',
                              }}>{label}</button>
                          ))}
                        </div>
                    )}
                    <div style={{ flex: 1, overflow: 'auto', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.7 }}>
                      {instructionLines.length === 0
                          ? <div style={{ color: p.sub }}>Place stitches on the canvas to see instructions here.</div>
                          : customInstructionsText === null
                              ? (
                                  <>
                                    {autoInstructionEntries.some(e => e.dir) && (
                                        <div style={{ fontSize: 10.5, color: p.sub, fontStyle: 'italic', lineHeight: 1.4, marginBottom: 8, paddingBottom: 6, borderBottom: `1px dashed ${p.bd}`, userSelect: 'none' }}>
                                          The dotted tags show which way each row or round is worked. They are a guide only and are not part of the instructions.
                                        </div>
                                    )}
                                    {autoInstructionEntries.map((e, i) => {
                                      const hint = directionHint(e);
                                      return (
                                          <div key={i} style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                                            <span>{e.text}</span>
                                            {hint && (
                                                <span title="Reading direction — a guide only, not part of the instructions"
                                                      style={{ fontSize: 10, lineHeight: 1.4, padding: '1px 7px', borderRadius: 10, border: `1px dashed ${p.bd}`, color: p.sub, background: p.hi, userSelect: 'none', whiteSpace: 'nowrap' }}>{hint}</span>
                                            )}
                                          </div>
                                      );
                                    })}
                                  </>
                              )
                              : instructionLines.map((line, i) => <div key={i}>{line}</div>)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, padding: '8px 10px', borderTop: `1px solid ${p.bd}` }}>
                      <button onClick={() => { robustCopyText(instructionLines.join('\n')).then(ok => { setCopied(ok ? 'ok' : 'fail'); setTimeout(() => setCopied(null), 1600); }); }}
                              style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 6, background: copied === 'ok' ? p.ac : p.btn, color: copied === 'ok' ? p.act : p.btnt, border: 'none', cursor: 'pointer', minWidth: 76 }}>
                        {copied === 'ok' ? '\u2713 Copied' : copied === 'fail' ? 'Select & copy manually' : 'Copy'}
                      </button>
                      <button onClick={() => { setInstrDraft(instructionLines.join('\n')); setEditingInstructions(true); }}
                              style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer' }}>&#9998; Edit</button>
                      <div style={{ flex: 1 }} />
                      <button onClick={() => { setCustomInstructionsText(null); setDirection('auto'); }}
                              style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer' }}>&#8634; Reset</button>
                    </div>
                  </>
              )}
            </div>
        )}

        {page === 'library' && (
            <LibraryPage p={p} library={library} loadFromLibrary={loadFromLibrary} deleteFromLibrary={deleteFromLibrary} renameLibraryEntry={renameLibraryEntry} askConfirm={askConfirm} />
        )}

        {page === 'help' && <HelpPage p={p} uk={uk} isMobile={isMobile} />}

        {showSaveDialog && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 300, border: `1px solid ${p.bd}` }}>
                <div style={{ fontWeight: 700, marginBottom: 10, fontSize: 14 }}>Save to Library</div>
                <input autoFocus value={saveName} onChange={e => setSaveName(e.target.value)}
                       style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, marginBottom: 12, fontSize: 13, boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button onClick={() => setShowSaveDialog(false)} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Cancel</button>
                  <button onClick={confirmSave} style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Save</button>
                </div>
              </div>
            </div>
        )}

        {notice && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 320, border: `1px solid ${p.bd}` }}>
                <div style={{ fontSize: 13, color: p.tx, marginBottom: 16, lineHeight: 1.5 }}>{notice}</div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={() => setNotice(null)} style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>OK</button>
                </div>
              </div>
            </div>
        )}

        {confirmState && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 320, border: `1px solid ${p.bd}` }}>
                <div style={{ fontSize: 13, color: p.tx, marginBottom: 16, lineHeight: 1.5 }}>{confirmState.message}</div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button onClick={() => setConfirmState(null)} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Cancel</button>
                  <button onClick={() => { const fn = confirmState.onYes; setConfirmState(null); fn && fn(); }} style={{ padding: '7px 14px', borderRadius: 6, background: '#c1443f', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 12.5 }}>{confirmState.yesLabel || 'Confirm'}</button>
                </div>
              </div>
            </div>
        )}

        {exportReady && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 320, border: `1px solid ${p.bd}` }}>
                <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 14 }}>Save your {exportReady.kind}</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginBottom: 6, textTransform: 'uppercase' }}>File name</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
                  <input autoFocus aria-label="File name" value={exportReady.filename}
                         onChange={e => setExportReady(cur => cur ? { ...cur, filename: stripTypedExtension(e.target.value, cur.kind) } : cur)}
                         style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, fontSize: 13 }} />
                  {/* Fixed: shown, never editable. */}
                  <span data-testid="file-extension" style={{ fontSize: 13, fontWeight: 600, color: p.sub, whiteSpace: 'nowrap', userSelect: 'none' }}>{FILE_EXT_BY_KIND[exportReady.kind] || ''}</span>
                </div>
                <a href={exportReady.dataUrl} download={ensureFileExtension(exportReady.filename, exportReady.kind)} target="_blank" rel="noopener noreferrer"
                   onClick={() => setTimeout(() => setExportReady(null), 300)}
                   style={{
                     display: 'block', textAlign: 'center', padding: '10px 14px', borderRadius: 6, background: p.ac, color: p.act,
                     textDecoration: 'none', fontSize: 13, fontWeight: 600, marginBottom: 10,
                   }}>&#11015; Download {ensureFileExtension(exportReady.filename, exportReady.kind)}</a>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={() => setExportReady(null)} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Close</button>
                </div>
              </div>
            </div>
        )}

        {showSaveAs && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 300, maxWidth: '92vw', border: `1px solid ${p.bd}` }}>
                <div style={{ fontWeight: 700, marginBottom: 4, fontSize: 14 }}>Save As</div>
                <div style={{ fontSize: 11.5, color: p.sub, marginBottom: 12 }}>Choose a file type.</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    ['Pattern file (.crochet)', exportJson],
                    ['SVG image', downloadSvg],
                    ['PNG image', exportPng],
                    ['JPG image', exportJpg],
                  ].map(([label, fn]) => (
                      <button key={label} onClick={() => { setShowSaveAs(false); fn(); }}
                              style={{ padding: '9px 12px', borderRadius: 6, border: `1px solid ${p.bd}`, background: p.cv, color: p.tx, cursor: 'pointer', fontSize: 13, textAlign: 'left' }}>{label}</button>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
                  <button onClick={() => setShowSaveAs(false)} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Cancel</button>
                </div>
              </div>
            </div>
        )}

        {showAbout && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 340, maxWidth: '92vw', border: `1px solid ${p.bd}` }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><img src={LOGO_DATA_URI} alt="Splendid Expressions logo" draggable={false} style={{ height: 96, width: 96 * LOGO_ASPECT, display: 'block' }} /></div>
                <div style={{ fontWeight: 700, marginBottom: 10, fontSize: 15 }}>{ABOUT_TITLE}</div>
                {ABOUT_PARAGRAPHS.map((t, i) => (
                    <div key={i} style={{ fontSize: 12.5, color: p.tx, lineHeight: 1.6, marginBottom: 8 }}>{t}</div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                  <button onClick={() => setShowAbout(false)} style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Close</button>
                </div>
              </div>
            </div>
        )}

        {showRepeat && (
            <RepeatPatternDialog p={p} selItems={selItems} canvasW={CANVAS_W} canvasH={CANVAS_H}
                                 onClose={() => setShowRepeat(false)} onApply={applyRepeat} />
        )}

        {showWatermarkDialog && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 300, border: `1px solid ${p.bd}` }}>
                <div style={{ fontWeight: 700, marginBottom: 10, fontSize: 14 }}>Watermark</div>
                <input placeholder="Watermark text" value={watermark.text} onChange={e => setWatermark(w => ({ ...w, text: e.target.value }))}
                       style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, marginBottom: 12, fontSize: 13, boxSizing: 'border-box' }} />
                <div style={{ fontSize: 12, color: p.sub, marginBottom: 6 }}>Opacity: {watermark.opacity}%</div>
                <input type="range" aria-label="Watermark opacity" min={5} max={60} value={watermark.opacity} onChange={e => setWatermark(w => ({ ...w, opacity: Number(e.target.value) }))} style={{ width: '100%', marginBottom: 14 }} />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button onClick={() => setShowWatermarkDialog(false)} style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Done</button>
                </div>
              </div>
            </div>
        )}

        {pdfPreview && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 105 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 14, width: 'min(900px, 96vw)', height: '92vh', border: `1px solid ${p.bd}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>PDF preview &mdash; {pdfPreview.filename}</div>
                  <button onClick={clearPdfPreview} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Close</button>
                  <button onClick={() => { clearPdfPreview(); confirmExportPdf('print'); }} disabled={!!pdfGenerating}
                          style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: `1px solid ${p.bd}`, cursor: 'pointer', fontSize: 12.5 }}>{'\u2399'} Print</button>
                  <button onClick={async () => { await offerDownload(pdfPreview.filename, pdfPreview.blob, 'PDF', true); clearPdfPreview(); setShowPdfDialog(false); }}
                          style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Download PDF</button>
                </div>
                <div style={{ flex: 1, overflowY: 'auto', background: p.bd, borderRadius: 6, padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  {pdfPreview.pages.map((src, i) => (
                      <div key={i} style={{ width: '100%', maxWidth: 700 }}>
                        <img src={src} alt={`Page ${i + 1}`} style={{ width: '100%', height: 'auto', display: 'block', background: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,.25)' }} />
                        <div style={{ fontSize: 10.5, color: p.sub, textAlign: 'center', marginTop: 4 }}>Page {i + 1} of {pdfPreview.pages.length}</div>
                      </div>
                  ))}
                </div>
              </div>
            </div>
        )}

        {showPdfDialog && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
              <div style={{ background: p.pn, borderRadius: 10, padding: 20, width: 440, maxWidth: '92vw', border: `1px solid ${p.bd}`, maxHeight: '90vh', overflowY: 'auto' }}>
                <div style={{ fontWeight: 700, marginBottom: 4, fontSize: 14 }}>PDF Pattern</div>
                <div style={{ fontSize: 11.5, color: p.sub, marginBottom: 12 }}>The PDF will include this title and any pattern details you add below, plus whichever sections you choose to include further down.</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginBottom: 6, textTransform: 'uppercase' }}>Title</div>
                <input autoFocus value={pdfTitle} onChange={e => setPdfTitle(e.target.value)}
                       placeholder="e.g. Granny Square Blanket"
                       style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, marginBottom: 14, fontSize: 13 }} />
                <RichTextEditor
                    p={p}
                    html={pdfDetailsHtml}
                    onChange={setPdfDetailsHtml}
                    placeholder="Notes, instructions, photos… (optional)"
                />
                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginTop: 14, marginBottom: 6, textTransform: 'uppercase' }}>Yarn <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></div>
                <input value={pdfYarn} onChange={e => setPdfYarn(e.target.value)}
                       placeholder="e.g. Worsted weight cotton, 200g"
                       style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, marginBottom: 14, fontSize: 13 }} />
                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginBottom: 6, textTransform: 'uppercase' }}>Needle Size <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></div>
                <input value={pdfNeedle} onChange={e => setPdfNeedle(e.target.value)}
                       placeholder="e.g. 5mm (H-8)"
                       style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, marginBottom: 14, fontSize: 13 }} />
                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginBottom: 6, textTransform: 'uppercase' }}>Gauge <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></div>
                <input value={pdfGauge} onChange={e => setPdfGauge(e.target.value)}
                       placeholder="e.g. 14 sts x 16 rows = 4in"
                       style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, marginBottom: 2, fontSize: 13 }} />

                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginTop: 16, marginBottom: 8, textTransform: 'uppercase' }}>Include in PDF</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    ['Chart', pdfIncludeChart, setPdfIncludeChart, pdfChartHeading, setPdfChartHeading],
                    ['Abbreviations', pdfIncludeAbbr, setPdfIncludeAbbr, pdfAbbrHeading, setPdfAbbrHeading],
                    ['Instructions', pdfIncludeInstructions, setPdfIncludeInstructions, pdfInstructionsHeading, setPdfInstructionsHeading],
                  ].map(([label, checked, setChecked, heading, setHeading]) => (
                      <div key={label}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: p.tx, cursor: 'pointer', userSelect: 'none' }}>
                          <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)}
                                 style={{ width: 16, height: 16, cursor: 'pointer', accentColor: p.ac }} />
                          {label}
                        </label>
                        {/* Heading text is only editable while this section is
                      actually included — editing a heading for a section
                      that won't appear in the PDF would be confusing, and
                      confirmExportPdf already blanks the heading it sends
                      to buildPatternPdf when the toggle is off regardless. */}
                        {checked && (
                            <input value={heading} onChange={e => setHeading(e.target.value)}
                                   placeholder={`${label} heading`}
                                   style={{ width: '100%', boxSizing: 'border-box', padding: '6px 9px', borderRadius: 6, border: `1px solid ${p.bd}`, marginTop: 6, fontSize: 12.5, color: p.tx, background: p.cv }} />
                        )}
                      </div>
                  ))}
                </div>

                <div style={{ fontSize: 11, fontWeight: 700, color: p.sub, marginTop: 16, marginBottom: 6, textTransform: 'uppercase' }}>Footer <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></div>
                <input value={pdfFooterText} onChange={e => setPdfFooterText(e.target.value)}
                       placeholder="e.g. your site or shop name"
                       style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 6, border: `1px solid ${p.bd}`, fontSize: 13, color: p.tx, background: p.cv }} />
                <div style={{ fontSize: 10.5, color: p.sub, marginTop: 4 }}>Printed small, centered at the bottom of every page.</div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
                  <button onClick={() => { clearPdfPreview(); setShowPdfDialog(false); }} disabled={!!pdfGenerating} style={{ padding: '7px 14px', borderRadius: 6, background: p.btn, color: p.btnt, border: 'none', cursor: 'pointer', fontSize: 12.5 }}>Cancel</button>
                  <button onClick={() => confirmExportPdf('preview')} disabled={!!pdfGenerating} style={{ padding: '7px 14px', borderRadius: 6, background: p.ac, color: p.act, border: 'none', cursor: 'pointer', fontSize: 12.5, opacity: pdfGenerating ? 0.7 : 1 }}>
                    {pdfGenerating === 'preview' ? 'Generating\u2026' : 'Generate'}
                  </button>
                </div>
              </div>
            </div>
        )}
      </div>
  );
}
