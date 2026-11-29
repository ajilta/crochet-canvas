import React, { useRef, useEffect, useCallback, useState } from 'react';
import { sanitizeRichHtml } from '../utils/richText.js';
import { escXmlText } from '../export/svgExport.js';

/* ============================================================
   RICH TEXT EDITOR (Pattern Details, PDF export)
   A small contentEditable editor with a formatting toolbar
   (headings, font size, bold/italic, lists) and image upload —
   used for the pattern-details block in the PDF export dialog.
   document.execCommand is deprecated but remains the only
   dependency-free way to drive real inline contentEditable
   formatting without pulling in a rich-text library, which this
   self-contained single-file app otherwise has none of; the
   commands used here (bold/italic/formatBlock/fontSize/
   insertHTML for images) are still broadly supported for this
   exact use case. Bullet/numbered lists are the one exception —
   execCommand's insertUnorderedList/insertOrderedList proved
   unreliable specifically on mobile (see toggleList below), so
   lists are built with direct DOM manipulation instead, not
   execCommand at all.

   At export time, the PDF writer doesn't translate this HTML into
   PDF text/graphics operators — instead it rasterizes the editor's
   own rendered output (see rasterizeHtmlToCanvas below), so the
   PDF always matches pixel-for-pixel what the person saw while
   typing, images included, regardless of how elaborate the
   formatting gets.
   ============================================================ */
export function RichTextEditor({ p, html, onChange, placeholder }) {
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);
  // Only syncs the DOM from `html` on first mount / when a different
  // document is swapped in from outside (e.g. dialog reopened) — never on
  // every keystroke, which would fight the browser's own cursor position
  // during typing. Ordinary typing flows DOM -> onChange -> parent state,
  // not the other way back into the DOM.
  const lastExternalHtml = useRef(null);
  useEffect(() => {
    if (editorRef.current && html !== lastExternalHtml.current) {
      editorRef.current.innerHTML = html || '';
      lastExternalHtml.current = html;
    }
  }, [html]);

  const emitChange = useCallback(() => {
    if (!editorRef.current) return;
    const next = editorRef.current.innerHTML;
    lastExternalHtml.current = next;
    onChange(next);
  }, [onChange]);

  // Tapping a toolbar control (button OR native <select>) blurs the
  // contentEditable before that control's own onClick/onChange fires. On
  // touch devices this blur reliably COLLAPSES the browser's text
  // selection inside the editor — unlike desktop, which is much more
  // forgiving about a quick blur/refocus — so by the time exec() below
  // called editorRef.current.focus() and ran execCommand, there was no
  // longer any selection for Bold/Italic/Heading/Size to apply to. This is
  // why formatting worked on desktop but silently did nothing on mobile.
  // preventDefault() on a button's mousedown stops it from stealing focus
  // at all, which fixes Bold/Italic/lists — but a native <select> can't
  // use that trick without also preventing its dropdown from opening. The
  // robust fix that covers every control uniformly: track the editor's
  // own selection Range continuously via the selectionchange event, and
  // explicitly restore it right before each execCommand call, regardless
  // of what stole focus in between.
  const savedRangeRef = useRef(null);
  // Live formatting state at the cursor — what the Heading/Size selects
  // actually display. Previously both selects had no real value of their
  // own: they always rendered their blank placeholder and reset straight
  // back to it after firing a command (`e.target.value = ''`), so there
  // was no way to see what formatting already applied at the cursor —
  // the command itself worked, but the control never reflected reality.
  // These three mirror what queryCommandValue / the selection's nearest
  // block element actually say, recomputed on every selectionchange so
  // moving the cursor (not just applying a new command) keeps them honest.
  const [activeBlock, setActiveBlock] = useState('p');
  const [activeFontSize, setActiveFontSize] = useState('3');
  const [activeBold, setActiveBold] = useState(false);
  const [activeItalic, setActiveItalic] = useState(false);
  const [activeList, setActiveList] = useState(null); // null | 'ul' | 'ol'

  const refreshActiveFormatting = useCallback(() => {
    if (!editorRef.current) return;
    try {
      const blockVal = (document.queryCommandValue('formatBlock') || 'p').toLowerCase();
      setActiveBlock(['h1', 'h2', 'h3', 'p'].includes(blockVal) ? blockVal : 'p');
    } catch (e) { setActiveBlock('p'); }
    try {
      const sizeVal = document.queryCommandValue('fontSize') || '3';
      setActiveFontSize(String(sizeVal));
    } catch (e) { setActiveFontSize('3'); }
    try { setActiveBold(document.queryCommandState('bold')); } catch (e) { /* queryCommandState unsupported here: keep previous state */ }
    try { setActiveItalic(document.queryCommandState('italic')); } catch (e) { /* same: keep previous state */ }
    // List state is read by walking up from the current selection to the
    // nearest <ul>/<ol> ancestor directly, rather than via
    // queryCommandState('insertUnorderedList'/'insertOrderedList') — see
    // toggleList below for why execCommand's list commands aren't used
    // for the list buttons at all anymore, only for reading state here
    // execCommand itself is sidestepped in favor of the same manual DOM
    // walk toggleList already needs.
    try {
      const sel = window.getSelection();
      let node = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).commonAncestorContainer : null;
      let found = null;
      while (node && node !== editorRef.current) {
        if (node.nodeType === 1 && (node.tagName === 'UL' || node.tagName === 'OL')) {
          found = node.tagName === 'UL' ? 'ul' : 'ol';
          break;
        }
        node = node.parentNode;
      }
      setActiveList(found);
    } catch (e) { setActiveList(null); }
  }, []);

  useEffect(() => {
    function onSelectionChange() {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
      const range = sel.getRangeAt(0);
      if (editorRef.current.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
        refreshActiveFormatting();
      }
    }
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [refreshActiveFormatting]);

  const restoreSelection = useCallback(() => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const exec = useCallback((cmd, value) => {
    restoreSelection();
    document.execCommand(cmd, false, value);
    emitChange();
    refreshActiveFormatting();
  }, [emitChange, restoreSelection, refreshActiveFormatting]);

  // document.execCommand('insertUnorderedList'/'insertOrderedList') was
  // used here originally, same as every other formatting button — but
  // list commands are the least reliably implemented corner of execCommand
  // on mobile browsers specifically: with no valid non-collapsed selection
  // (exactly the state a touch tap leaves, even after restoreSelection's
  // best-effort Range restore), some Android WebView/Chrome builds fall
  // through to a generic "nothing to act on" fallback that behaves like
  // Backspace (deletes the character behind the caret) or Tab (shifts
  // focus/inserts whitespace) instead of toggling a list — which is
  // exactly the reported symptom, and never showed up on desktop since
  // desktop's selection handling around these commands is far more
  // forgiving. Rather than chase that inconsistency, list toggling is done
  // here by direct DOM manipulation instead of execCommand at all:
  //   - turning ON: wrap each top-level block the selection touches in
  //     its own <li>, then wrap that run of <li>s in one new <ul>/<ol>.
  //   - turning OFF (selection already inside the matching list type):
  //     unwrap each <li> back to a plain block, and remove the now-empty
  //     <ul>/<ol>.
  // This only ever touches the DOM directly, so it behaves identically on
  // every browser regardless of how well that browser implements the
  // deprecated execCommand list commands.
  // A freshly-typed contentEditable commonly leaves its very first line as
  // a BARE text node sitting directly in the editor's root — no wrapping
  // <p>/<div> at all — until something (pressing Enter, certain
  // execCommands) forces the browser to wrap it. toggleList's block-
  // finding logic below assumes every piece of content has a real element
  // ancestor whose own parent is the editor root; a bare root text node
  // has no such ancestor, which is exactly what broke list creation on a
  // first/only line of content (as seen in testing): the block lookup
  // came back null for both ends of the selection, toggleList fell through
  // to its last-resort "wrap just the selected text" path, and the <ul>
  // that produced ended up spliced into unstructured root content — so
  // follow-on Enter presses (handled entirely by the browser's native
  // contentEditable behavior, not this code) had no normal <li> to extend
  // and produced the indented-but-unmarked, broken-looking list in the
  // screenshots. Wrapping every direct child text node of the editor in
  // its own <p> before doing anything else guarantees toggleList (and
  // refreshActiveFormatting's own ancestor walk) always has a real block
  // element to find, regardless of whether the person has pressed Enter
  // yet.
  const normalizeRootTextNodes = useCallback(() => {
    if (!editorRef.current) return;
    Array.from(editorRef.current.childNodes).forEach(n => {
      if (n.nodeType === 3 && n.textContent.length > 0) {
        const p = document.createElement('p');
        n.parentNode.insertBefore(p, n);
        p.appendChild(n);
      }
    });
  }, []);

  const toggleList = useCallback((ordered) => {
    if (!editorRef.current) return;
    // Reparenting a node that a Range's boundary points into (exactly what
    // normalizeRootTextNodes does to a bare root text node, via
    // parentNode.insertBefore + appendChild) does NOT reliably carry that
    // Range along for the ride — confirmed directly: both the saved Range
    // clone AND the browser's own live window.getSelection() independently
    // got silently re-anchored to a collapsed position in the EDITOR's own
    // children, right after the single text node moved into its new <p>,
    // rather than following that text node into its new parent. That
    // corrupted position is what made topLevelBlockOf below fail to find
    // the <p> as a containing block, falling through to the "wrap just the
    // selected text" last-resort path — producing the empty, marker-less
    // <li> actually observed in testing (Playwright, instrumented), not a
    // one-off guess. The Range object itself can't be trusted to survive
    // the mutation; what DOES survive is the plain node reference + offset
    // pair, since moving a node preserves its identity. So those are saved
    // as plain values before normalizing, and used to build a FRESH Range
    // afterward rather than hoping the old Range (or a post-mutation
    // getSelection() call) still points somewhere sane.
    const preNormRange = savedRangeRef.current;
    const startInfo = preNormRange ? { node: preNormRange.startContainer, offset: preNormRange.startOffset } : null;
    const endInfo = preNormRange ? { node: preNormRange.endContainer, offset: preNormRange.endOffset } : null;

    normalizeRootTextNodes();

    if (startInfo && endInfo && editorRef.current.contains(startInfo.node) && editorRef.current.contains(endInfo.node)) {
      const freshRange = document.createRange();
      freshRange.setStart(startInfo.node, Math.min(startInfo.offset, startInfo.node.length !== undefined ? startInfo.node.length : startInfo.offset));
      freshRange.setEnd(endInfo.node, Math.min(endInfo.offset, endInfo.node.length !== undefined ? endInfo.node.length : endInfo.offset));
      savedRangeRef.current = freshRange;
    }
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const listTag = ordered ? 'OL' : 'UL';

    // Find the nearest list ancestor (if any) of the current selection,
    // and whether it matches the type being toggled.
    let node = range.commonAncestorContainer;
    let existingList = null;
    while (node && node !== editorRef.current) {
      if (node.nodeType === 1 && (node.tagName === 'UL' || node.tagName === 'OL')) {
        existingList = node;
        break;
      }
      node = node.parentNode;
    }

    // Tracks where the cursor should land once the DOM surgery below is
    // done, so it can be explicitly placed there afterward rather than
    // left wherever the browser happens to put it. Directly replacing a
    // node the selection anchors inside (replaceChild/insertBefore/
    // removeChild — every branch below does one of these) reliably
    // collapses the browser's selection to the editor's own root <div>,
    // confirmed directly: immediately after a real click on this button,
    // window.getSelection() read back {container: DIV, collapsed: true},
    // not anywhere inside the new list content. Until now nothing
    // corrected that afterward, so refreshActiveFormatting() (which reads
    // window.getSelection() to decide whether to highlight the list
    // buttons as active) found nothing meaningful and left them
    // unhighlighted — matching "the icon only shows active after I start
    // typing," since typing is what naturally re-establishes a real
    // cursor position. The same collapsed-selection state is also what
    // made continuing to type behave inconsistently depending on what the
    // person did immediately after the click (pressing End happened to
    // recover correctly in testing; other paths may not).
    let cursorTarget = null;

    if (existingList && existingList.tagName === listTag) {
      // Turning off: replace each <li> with a <p> holding its contents,
      // then remove the now-empty list element, inserted in its place.
      const frag = document.createDocumentFragment();
      let lastP = null;
      Array.from(existingList.children).forEach(li => {
        const p = document.createElement('p');
        while (li.firstChild) p.appendChild(li.firstChild);
        frag.appendChild(p);
        lastP = p;
      });
      existingList.parentNode.replaceChild(frag, existingList);
      cursorTarget = lastP;
    } else if (existingList) {
      // Switching list type (e.g. bullet -> numbered): rename in place by
      // swapping the wrapper element, keeping every <li> as-is.
      const newList = document.createElement(listTag);
      while (existingList.firstChild) newList.appendChild(existingList.firstChild);
      existingList.parentNode.replaceChild(newList, existingList);
      cursorTarget = newList.lastElementChild;
    } else {
      // Turning on with no existing list: find every top-level block
      // (direct child of the editor) the selection touches — not just the
      // one containing commonAncestorContainer, so selecting across
      // several paragraphs and converting them all to one list at once
      // works, matching what a word processor does for a multi-paragraph
      // selection. Each block becomes its own <li>; all of them together
      // get wrapped in one new list element inserted where the first
      // block was.
      function topLevelBlockOf(n) {
        if (n.nodeType === 3) n = n.parentNode;
        while (n && n.parentNode !== editorRef.current && n !== editorRef.current) n = n.parentNode;
        return (n && n !== editorRef.current && editorRef.current.contains(n)) ? n : null;
      }
      const startBlock = topLevelBlockOf(range.startContainer);
      const endBlock = topLevelBlockOf(range.endContainer);
      const blocks = [];
      if (startBlock && endBlock) {
        let cur = startBlock;
        while (cur) {
          blocks.push(cur);
          if (cur === endBlock) break;
          cur = cur.nextSibling;
        }
      }
      const newList = document.createElement(listTag);
      if (blocks.length > 0) {
        blocks.forEach(b => {
          const li = document.createElement('li');
          while (b.firstChild) li.appendChild(b.firstChild);
          newList.appendChild(li);
        });
        blocks[0].parentNode.insertBefore(newList, blocks[0]);
        blocks.forEach(b => b.parentNode && b.parentNode.removeChild(b));
      } else {
        // No containing top-level block found (editor is empty, or the
        // selection sits directly in the editor root with no wrapping
        // element yet) — wrap the selected text itself as a fallback.
        const li = document.createElement('li');
        const contents = range.extractContents();
        li.appendChild(contents);
        newList.appendChild(li);
        range.insertNode(newList);
      }
      cursorTarget = newList.lastElementChild;
    }

    // Explicitly place the cursor at the end of cursorTarget's content,
    // rather than trusting whatever the browser left the selection at
    // after the direct DOM mutation above (confirmed to be a collapsed
    // selection on the editor's own root element, not inside the new
    // content — see the comment above cursorTarget's declaration). Walks
    // to the last text node inside cursorTarget so the cursor lands after
    // real text rather than, say, at offset 0 of the <li> element itself;
    // falls back to selecting the element itself if it has no text node
    // (e.g. a brand-new empty <li>).
    if (cursorTarget) {
      let textNode = cursorTarget;
      while (textNode && textNode.nodeType !== 3) {
        textNode = textNode.lastChild;
      }
      const freshRange = document.createRange();
      if (textNode && textNode.nodeType === 3) {
        freshRange.setStart(textNode, textNode.textContent.length);
        freshRange.setEnd(textNode, textNode.textContent.length);
      } else {
        freshRange.selectNodeContents(cursorTarget);
        freshRange.collapse(false);
      }
      const liveSel = window.getSelection();
      if (liveSel) {
        liveSel.removeAllRanges();
        liveSel.addRange(freshRange);
      }
      savedRangeRef.current = freshRange;
    }

    emitChange();
    refreshActiveFormatting();
  }, [emitChange, refreshActiveFormatting, restoreSelection, normalizeRootTextNodes]);

  const triggerImageUpload = useCallback(() => {
    fileInputRef.current && fileInputRef.current.click();
  }, []);

  const onImagePicked = useCallback((e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      editorRef.current && editorRef.current.focus();
      // Inline at the cursor, at a sensible default width so it drops in
      // roughly doc-editor-sized rather than at the original upload's full
      // pixel dimensions (which could be far wider than the page). The
      // person can still resize by editing the image further if their
      // browser exposes resize handles on contentEditable images; this is
      // just a sane starting size.
      document.execCommand('insertHTML', false, `<img src="${reader.result}" style="max-width:100%;height:auto;" />`);
      emitChange();
    };
    reader.readAsDataURL(file);
  }, [emitChange]);

  const toolbarBtnStyle = {
    border: 'none', borderRadius: 5, padding: '5px 8px', fontSize: 12, cursor: 'pointer',
    background: p.btn, color: p.btnt, minWidth: 26,
  };

  return (
    <div style={{ border: `1px solid ${p.bd}`, borderRadius: 6, overflow: 'hidden' }}>
      <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onImagePicked} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: 6, background: p.hi, borderBottom: `1px solid ${p.bd}` }}>
        {/* Controlled by activeBlock/activeFontSize (tracked via
            selectionchange + refreshed after every exec() call) rather than
            always showing a blank placeholder and resetting to it after
            firing — previously there was no way to see what formatting
            already applied at the cursor; the command worked but the
            control never reflected it. */}
        <select
          value={activeBlock}
          onChange={e => { const v = e.target.value; if (v) exec('formatBlock', v); }}
          style={{ ...toolbarBtnStyle, fontWeight: 600 }}
          title="Heading"
        >
          <option value="p">Paragraph</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>
        <select
          value={activeFontSize}
          onChange={e => { const v = e.target.value; if (v) exec('fontSize', v); }}
          style={toolbarBtnStyle}
          title="Font size"
        >
          <option value="2">Small</option>
          <option value="3">Normal</option>
          <option value="5">Large</option>
          <option value="7">X-Large</option>
        </select>
        {/* onMouseDown preventDefault stops these buttons from taking focus
            (and therefore blurring the editor / collapsing its selection)
            at all — the first-line fix for Bold/Italic/lists. exec() also
            restores the saved selection regardless, as a second line of
            defense and the only option at all for the two <select>s above,
            which can't use preventDefault without breaking their dropdown.
            Bold/Italic are now visually highlighted (background/border)
            when active at the cursor, same "reflect real state" fix as the
            two selects above — previously they had no active indication
            either. */}
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('bold')}
          style={{ ...toolbarBtnStyle, fontWeight: 700, background: activeBold ? p.ac : p.btn, color: activeBold ? p.act : p.btnt }} title="Bold" aria-label="Bold">B</button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('italic')}
          style={{ ...toolbarBtnStyle, fontStyle: 'italic', background: activeItalic ? p.ac : p.btn, color: activeItalic ? p.act : p.btnt }} title="Italic" aria-label="Italic">I</button>
        {/* MS-Word-style icons: a column of bullet dots / numerals next to
            three line strokes, instead of the old plain-text "\u2022\u2022\u2022" and
            "1.2.3." glyphs those easily read as decoration or an overflow
            menu rather than recognizable list buttons. Active state
            (matches Bold/Italic's own highlight treatment) comes from
            activeList, which toggleList/refreshActiveFormatting keep in
            sync with whichever list type (if any) actually contains the
            cursor. */}
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => toggleList(false)} title="Bullet list" aria-label="Bullet list"
          style={{ ...toolbarBtnStyle, display: 'flex', alignItems: 'center', justifyContent: 'center', background: activeList === 'ul' ? p.ac : p.btn }}>
          <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
            <circle cx="1.5" cy="2" r="1.3" fill={activeList === 'ul' ? p.act : p.btnt} />
            <circle cx="1.5" cy="7" r="1.3" fill={activeList === 'ul' ? p.act : p.btnt} />
            <circle cx="1.5" cy="12" r="1.3" fill={activeList === 'ul' ? p.act : p.btnt} />
            <line x1="5" y1="2" x2="15" y2="2" stroke={activeList === 'ul' ? p.act : p.btnt} strokeWidth="1.4" strokeLinecap="round" />
            <line x1="5" y1="7" x2="15" y2="7" stroke={activeList === 'ul' ? p.act : p.btnt} strokeWidth="1.4" strokeLinecap="round" />
            <line x1="5" y1="12" x2="15" y2="12" stroke={activeList === 'ul' ? p.act : p.btnt} strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => toggleList(true)} title="Numbered list" aria-label="Numbered list"
          style={{ ...toolbarBtnStyle, display: 'flex', alignItems: 'center', justifyContent: 'center', background: activeList === 'ol' ? p.ac : p.btn }}>
          <svg width="18" height="14" viewBox="0 0 18 14" fill="none">
            <text x="0" y="4" fontSize="4.2" fontFamily="sans-serif" fill={activeList === 'ol' ? p.act : p.btnt}>1</text>
            <text x="0" y="9" fontSize="4.2" fontFamily="sans-serif" fill={activeList === 'ol' ? p.act : p.btnt}>2</text>
            <text x="0" y="14" fontSize="4.2" fontFamily="sans-serif" fill={activeList === 'ol' ? p.act : p.btnt}>3</text>
            <line x1="6" y1="2" x2="17" y2="2" stroke={activeList === 'ol' ? p.act : p.btnt} strokeWidth="1.4" strokeLinecap="round" />
            <line x1="6" y1="7" x2="17" y2="7" stroke={activeList === 'ol' ? p.act : p.btnt} strokeWidth="1.4" strokeLinecap="round" />
            <line x1="6" y1="12" x2="17" y2="12" stroke={activeList === 'ol' ? p.act : p.btnt} strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={triggerImageUpload} style={toolbarBtnStyle} title="Insert image" aria-label="Insert image">&#128247;</button>
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onBlur={emitChange}
        onKeyUp={refreshActiveFormatting}
        onClick={refreshActiveFormatting}
        onPaste={e => {
          // Paste cleaned content only (see sanitizeRichHtml): web-page
          // HTML pasted raw can't be exported to PDF.
          e.preventDefault();
          const cd = e.clipboardData;
          if (!cd) return;
          const htmlIn = cd.getData('text/html');
          const textIn = cd.getData('text/plain');
          let clean = htmlIn ? sanitizeRichHtml(htmlIn, false) : '';
          const hasContent = clean.replace(/<[^>]+>/g, '').trim() || /<img\b/i.test(clean);
          if (!hasContent && textIn) {
            clean = textIn.split(/\r?\n/).map(line => `<p>${escXmlText(line) || '<br>'}</p>`).join('');
          }
          if (clean) { document.execCommand('insertHTML', false, clean); emitChange(); return; }
          const file = cd.files && cd.files[0];
          if (file && /^image\//.test(file.type)) {
            const reader = new FileReader();
            reader.onload = () => { document.execCommand('insertHTML', false, `<img src="${reader.result}" style="max-width:100%;height:auto;" />`); emitChange(); };
            reader.readAsDataURL(file);
          }
        }}
        data-placeholder={placeholder}
        className="rte-editable"
        style={{
          minHeight: 110, maxHeight: 260, overflowY: 'auto', padding: '10px 12px',
          fontSize: 13, lineHeight: 1.5, color: p.tx, background: p.cv, outline: 'none',
        }}
      />
      {/* Placeholder text and sane default spacing for headings/lists/images
          inside the contentEditable area — kept as a scoped <style> tag
          rather than inline styles since :empty:before and descendant
          selectors (h1/h2/h3/ul/ol/img inside .rte-editable) aren't
          expressible as a React style object. */}
      <style>{`
        .rte-editable:empty:before { content: attr(data-placeholder); color: ${p.sub}; }
        .rte-editable h1 { font-size: 1.5em; font-weight: 700; margin: 0.4em 0; }
        .rte-editable h2 { font-size: 1.25em; font-weight: 700; margin: 0.4em 0; }
        .rte-editable h3 { font-size: 1.1em; font-weight: 700; margin: 0.4em 0; }
        .rte-editable p { margin: 0.4em 0; }
        .rte-editable ul { margin: 0.4em 0; padding-left: 1.4em; list-style-type: disc; list-style-position: outside; }
        .rte-editable ol { margin: 0.4em 0; padding-left: 1.4em; list-style-type: decimal; list-style-position: outside; }
        .rte-editable li { display: list-item; }
        .rte-editable img { max-width: 100%; height: auto; display: block; margin: 0.4em 0; }
      `}</style>
    </div>
  );
}
