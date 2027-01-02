import React, { useEffect, useRef, useState } from 'react';
import { StitchSymbol } from '../stitches/symbols';
import { MOBILE_PROP_SECTIONS } from './MobilePropertiesPanel';
import { PALETTES, PALETTE_ORDER } from '../constants/palettes';

/* ============================================================
   HELP PAGE
   ============================================================ */
/* Each card has one text (body) that suits any screen, or a separate wording for
   computers (desktop) and for phones/tablets (mobile). The page picks the
   wording that matches the layout in use, so nobody reads instructions for
   controls they don't have. A card can also carry its own mobile title. */
/* Help cards, in the order they appear: the grid fills left to right, then top to
   bottom, so the first card is top left. Placing stitches comes first because it
   is the most important feature, then selecting and editing what you placed
   (moving and copying are part of the Select tool card), then the Erase, Text and
   Starting stitch tools, then one card each for the Circle and Line tools (each
   covers its related moves and turns), then Repeat Pattern and Watermark, then the toolbar controls (Grid, US and UK,
   Undo and redo, Clear, Themes, Design, Instructions, Library, Zoom), then
   everything else. Each heading shows its one main icon, except Undo and redo and
   Zoom, which show both of their buttons. */
const HELP_CARDS = [
  { title: "Placing stitches",
    desktop: "Click or tap a stitch in the left sidebar to select it and enter Draw mode, then click or tap the canvas to place a stitch, or drag across the canvas to lay down stitches that follow your movement. The Gap slider in the toolbar sets the spacing, and each stitch turns to follow the direction you draw. Use the search box to find a stitch by name or abbreviation. Click the selected stitch again, click the \u2715 beside the Gap slider, choose the Select tool, or press Esc to put the stitch away and leave Draw mode.",
    mobile: "Tap a stitch in the bar along the bottom of the screen to select it, then tap the canvas to place one, or drag a finger to lay down stitches that follow your movement. Slide the bar sideways to see more stitches. The Gap slider in the top toolbar sets the spacing, and each stitch turns to follow the direction you draw. Tap the selected stitch again, or the \u2715 beside the Gap slider, to unselect it. Please note: A two-finger drag scrolls the canvas without placing anything." },
  { title: "Select tool",
    desktop: "With the Select tool on (the arrow in the toolbar is highlighted), click a stitch, or drag across empty canvas to select everything the box touches. Shift-click adds or removes a stitch, and Ctrl/Cmd+A selects all. Click the arrow again to switch Select off (it is no longer highlighted): dragging then scrolls the canvas instead, and stitches can\u2019t be selected or moved until you switch Select back on. Click the arrow, or press S, to turn Select on again; press H to switch it off from the keyboard. Esc clears the selection and returns to Select. To move stitches, drag a selected stitch (or group). Ctrl/Cmd+C, V, X and D copy, paste, cut and duplicate; the Copy and Paste buttons in the properties panel do the same.",
    mobile: "With Select on (the arrow at the left of the top toolbar is highlighted), tap a stitch placed on the canvas to select it, and tap the empty canvas to clear the selection. Drag one finger across empty canvas to draw a box and select everything it touches. Tap the Select tool to switch Select off (it is no longer highlighted): dragging then scrolls the canvas instead, and stitches can\u2019t be selected or moved until you switch Select back on. To move stitches, drag a selected stitch with one finger." },
  { title: "Editing stitch properties",
    desktop: "Selecting stitches opens the properties panel on the right. From the top: Selection shows the stitch\u2019s name with its US and UK abbreviations (or how many stitches are selected). Mark as Start sets where the pattern begins (one stitch at a time). Stitch Name renames an imported SVG stitch. Colour takes the swatches, the colour picker or any hex value. Stitch Spacing, for two or more stitches, changes the gap between them (a fully selected Circle-tool ring grows outward or shrinks inward, and Line-tool stitches spread along their line, instead of moving sideways). Width and Height resize the stitch. Curve bends hdc, dc, tr and dtr posts. Font Size sets the size of text labels. Stitches from the Circle and Line tools also get Move Along Ring, Move Along Line and Rotate Line. Rotation has steps from 1\u00b0 to 45\u00b0 either way, or exact angles. Repeat Pattern\u2026 repeats the selection to fill a rectangle or circle. Copy and Paste duplicate the selection, the red Delete button removes it, and Deselect all (when more than one stitch is selected) clears the selection. Changes apply to every selected stitch at once.",
    mobile: "Selecting stitches shows a round gear button with a count in the bottom-right corner. Tap it to open a sheet of icons along the bottom, and slide the sheet sideways to see them all; only the icons that suit your selection appear. Tap an icon to open its control just above the sheet, and tap it again to close it. Copy, Paste and Delete act straight away. Changes apply to every selected stitch at once. The icons, in the order shown above: Gear opens the sheet. Close puts the sheet away. Name renames an imported SVG stitch. Colour sets the colour from the swatches, the colour picker or a hex code. Size sets the width and height. Curve bends hdc, dc, tr and dtr posts to the left or right. Font sets the size of text labels. Rotate turns the stitches by 1\u00b0, 2\u00b0, 5\u00b0, 10\u00b0, 22.5\u00b0 or 45\u00b0 either way, or sets an exact angle. Start marks the selected stitch as the starting stitch (one stitch at a time). Spacing changes the gap between two or more selected stitches. Ring slides stitches placed with the Circle tool around their ring. Line slides stitches placed with the Line tool along their line. Turn rotates a Line-tool line around its centre, start or end. Repeat opens the Repeat Pattern tool. Copy copies the selection. Paste adds the copied stitches slightly down and to the right of the originals. Delete removes the selection." },
  { title: "Repeat Pattern",
    desktop: "Select the stitches you want to repeat (the portion of pattern), then choose Menu \u2192 Repeat Pattern, or click Repeat Pattern\u2026 in the properties panel. Pick the final shape: Rectangle, worked in flat rows, or Circle, worked in rounds. Set how many repeats go across each row or around each round, and how many rows or rounds. The dialog shows how many stitches will be added, and the finished size, before you click Fill shape. Your selection becomes the first repeat, and a circle\u2019s rounds are read as rounds in the Instructions panel. If the shape is too big for the canvas you are told, so use fewer repeats or make the canvas bigger. Undo takes the whole fill back in one step.",
    mobile: "Select the stitches you want to repeat (the portion of pattern), then tap the gear button and the Repeat tab, or choose Menu \u2192 Repeat Pattern. Pick the final shape: Rectangle, worked in flat rows, or Circle, worked in rounds. Set how many repeats go across each row or around each round, and how many rows or rounds. The dialog shows how many stitches will be added, and the finished size, before you click Fill shape. Your selection becomes the first repeat, and a circle\u2019s rounds are read as rounds in the Instructions panel. If the shape is too big for the canvas you are told, so use fewer repeats or make the canvas bigger. Undo takes the whole fill back in one step." },
  { title: "Erase tool",
    desktop: "Switch to the Erase tool (or press E) and click any stitch or text label to remove it. Click Erase again to switch it off. To remove stitches you have already selected, press Delete or Backspace, or click the red Delete button in the properties panel.",
    mobile: "Choose the Erase tool (\u2715) in the top toolbar, then tap any stitch or text label to remove it. Tap Erase again to switch it off. To remove stitches you have already selected, tap the gear button and use the red Delete button at the right end of the controls." },
  { title: "Text tool",
    desktop: "Choose the Text tool (or press T), click the canvas, type your label and press Enter. Double-click an existing label to edit it; clearing the text removes the label. Click Text again to switch the tool off. Keyboard shortcuts are paused while you type a label.",
    mobile: "Choose the Text tool (T) in the top toolbar, tap the canvas, type your label and press Enter on the keyboard. Select a label to change its colour and font size from the controls sheet. Tap Text again to switch the tool off." },
  { title: "Starting stitch tool",
    desktop: "Use the Start tool, or Mark as Start in the properties panel, to set where the pattern begins; it shows a red ring and a START label. Click Start again to switch the tool off. A pattern with a single Magic Ring is treated as circular automatically, and its instructions are written as rounds outward from the ring.",
    mobile: "Use the Start tool (\u2605) in the top toolbar, or the Start tab in the controls sheet, to set where the pattern begins; it shows a red ring and a START label. Tap the Start tool again to switch it off. A pattern with a single Magic Ring is treated as circular automatically, and its instructions are written as rounds outward from the ring." },
  { title: "Circle tool",
    desktop: "Select a stitch in the left sidebar, choose the Circle tool, then drag outward from where the centre should be. Stitches are spaced evenly around the ring using the Gap setting, and a live count shows how many will be placed. Each ring is remembered as one round, so the Instructions panel reads it as a single round, and selecting the whole ring lets the Stitch Spacing slider grow or shrink it. To slide stitches around the ring, select stitches that were placed with the Circle tool (the whole ring or just some of them) and use Move Along Ring in the properties panel: left slides them counter-clockwise and right slides them clockwise, around the ring\u2019s circumference, by 1\u00b0, 5\u00b0 or 15\u00b0. They keep their distance from the centre and turn with the ring. Click Circle again to switch the tool off: the stitch stays selected, so you can carry on placing it one at a time. The \u2715 beside the Gap slider puts the stitch away as well.",
    mobile: "Tap a stitch in the bottom bar, choose the Circle tool (\u25ef) in the top toolbar, then drag outward from where the centre should be. Stitches are spaced evenly around the ring using the Gap setting, and a live count shows how many will be placed. Each ring is remembered as one round, so the Instructions panel reads it as a single round, and selecting the whole ring lets the Spacing tab grow or shrink it. To slide stitches around the ring, select stitches that were placed with the Circle tool (the whole ring or just some of them), tap the gear button, then the Ring tab: left slides them counter-clockwise and right slides them clockwise, around the ring\u2019s circumference, by 1\u00b0, 5\u00b0 or 15\u00b0. They keep their distance from the centre and turn with the ring. Tap Circle again to switch the tool off: the stitch stays selected, so you can carry on placing it one tap at a time." },
  { title: "Line tool",
    desktop: "Select a stitch in the left sidebar, choose the Line tool, then drag from the start to the end of the row. Stitches are spaced evenly along the line using the Gap setting and turned to follow it. Select the line\u2019s stitches and move the Stitch Spacing slider to spread them apart, or pull them together, along that same line (the first stitch stays in place). To slide the stitches along the line, select stitches placed with the Line tool (the whole line or just some of them) and use Move Along Line in the properties panel: Back slides them toward where the line started and Forward toward where it ends, by 1, 5 or 15 px. They stay in line with the same spacing between them, and stop at the edge of the canvas. To turn the line, use Rotate Line, which turns the selected stitches around a pivot, the point they swing around: the Centre, Start or End of the selection. Pick 1\u00b0, 5\u00b0, 15\u00b0 or 45\u00b0, then Left (counter-clockwise) or Right (clockwise). The stitches turn with the line and keep their spacing. If a turn would take a stitch off the canvas, the line stays where it is. Click Line again to switch the tool off: the stitch stays selected.",
    mobile: "Tap a stitch in the bottom bar, choose the Line tool (\u2571) in the top toolbar, then drag from the start to the end of the row. Stitches are spaced evenly along the line using the Gap setting and turned to follow it. Select the line\u2019s stitches and use the Spacing tab to spread them apart, or pull them together, along that same line (the first stitch stays in place). To slide the stitches along the line, select stitches that were placed with the Line tool (the whole line or just some of them), tap the gear button, then the Line tab: Back slides them toward where the line started and Forward toward where it ends, by 1, 5 or 15 px. They stay in line with the same spacing between them, and stop at the edge of the canvas. To turn the line, open the Turn tab, choose a pivot, the point the line swings around (Centre, Start or End of the selection), pick 1\u00b0, 5\u00b0, 15\u00b0 or 45\u00b0, then tap Left (counter-clockwise) or Right (clockwise). The stitches turn with the line and keep their spacing. If a turn would take a stitch off the canvas, the line stays where it is. Tap Line again to switch the tool off: the stitch stays selected." },
  { title: "Grid",
    desktop: "Toggle the grid with the grid button (\u229e) in the toolbar, or press G. The grid is a guide on screen only; it is not included in exported or printed charts.",
    mobile: "Toggle the grid with the grid button (\u229e) in the top toolbar. The grid is a guide on screen only; it is not included in exported or printed charts." },
  { title: "US and UK terms",
    body: "Switch terminology at any time; stitch names, abbreviations, the PDF abbreviations list and the generated instructions all update immediately." },
  { title: "Undo and redo",
    desktop: "Use the arrows in the toolbar, or Ctrl+Z / Ctrl+Y, to step back and forward through your last 50 changes.",
    mobile: "Use the arrows in the top toolbar to step back and forward through your last 50 changes. The number on the undo arrow shows how many steps you can go back." },
  { title: "Clearing the canvas",
    desktop: "The Clear button next to Redo in the toolbar removes everything from the canvas after you confirm. If you change your mind, Undo (Ctrl+Z) brings it all back.",
    mobile: "The Clear button in the top toolbar removes everything from the canvas after you confirm. If you change your mind, the undo arrow in the top toolbar brings it all back." },
  { title: "Themes",
    desktop: "Pick one of five colour themes for the whole app from the dots in the toolbar: Classic, Garden, Ocean, Autumn or Midnight. Hover over a dot to see its name.",
    mobile: "Pick one of five colour themes for the whole app from the dots in the top toolbar (slide the toolbar sideways to find them): Classic, Garden, Ocean, Autumn or Midnight." },
  { title: "Design",
    desktop: "Design is the main workspace, and the page the app opens on. It has three areas: the stitch list on the left (use the search box to find a stitch; My Library underneath holds your saved patterns), the canvas in the middle where you place, draw and arrange stitches, and the properties panel on the right, which appears when stitches are selected. The Instructions button beside it shows or hides the written pattern. Click Design to come back from the Library or Help pages; your chart stays just as you left it. Adding a saved pattern from the Library brings you back here too.",
    mobile: "Design is the main workspace, and the page the app opens on. The canvas fills the screen, with the stitch bar along the bottom, the tools in the top toolbar (slide it sideways to see everything), and a round gear button that opens the stitch properties when stitches are selected. The Instructions button beside Design shows or hides the written pattern. Tap Design to come back from the Library or Help pages; your chart stays just as you left it. Adding a saved pattern from the Library brings you back here too." },
  { title: "Pattern instructions",
    desktop: "Open the Instructions panel for a written, row-by-row (or round-by-round) readout of your chart. Choose a reading direction (Auto, Flat, or Circular), and repeated sequences are written in brackets. Small dotted tags beside each row or round show which way it is worked; they are a guide only and never part of the copied, printed or exported text. Edit lets you write your own version, which replaces the auto-generated text until you choose Use Auto-Generated. Copy puts the text on your clipboard. Drag the panel's header to move it and its corner to resize it. Please note: the auto-generated instructions can be wrong, so use them only as a rough guide and always check them against your chart.",
    mobile: "Tap Instructions in the top toolbar for a written, row-by-row (or round-by-round) readout of your chart. Choose a reading direction (Auto, Flat, or Circular), and repeated sequences are written in brackets. Small dotted tags beside each row or round show which way it is worked; they are a guide only and never part of the copied, printed or exported text. Edit lets you write your own version, which replaces the auto-generated text until you choose Use Auto-Generated. Copy puts the text on your clipboard. Please note: the auto-generated instructions can be wrong, so use them only as a rough guide and always check them against your chart." },
  { title: "Design from instructions",
    desktop: "Click Instructions in the top toolbar and choose the Design from instructions tab (it opens first when the canvas is empty). Pick Flat or Circle. Row 1 is the foundation chain for flat work; for circles, Round 1 is a magic ring or a chain ring. The Rows or Rounds number includes that first one, and added rows start as a copy of the last. For each row or round, enter the turning or starting chain (0 for none), then a count and a stitch. Pick the stitch from the list or type it; sc (+) is typed as sc+. + Stitch adds another stitch, + Group adds a separate run with its own Repeat \u00d7, and a summary shows the row as it will read. Click Create chart; if the canvas already has work, choose Add to canvas or Replace canvas. Replace canvas also discards any instructions you edited by hand. Charts are placed at the top left, or below your existing work. Stitch-count warnings are a guide and don\u2019t stop you. Fold-loop notes (flo, blo) and imported SVG stitches can\u2019t be used here.",
    mobile: "Tap Instructions in the top toolbar and choose the Design from instructions tab (it opens first when the canvas is empty). Pick Flat or Circle. Row 1 is the foundation chain for flat work; for circles, Round 1 is a magic ring or a chain ring. The Rows or Rounds number includes that first one, and added rows start as a copy of the last. For each row or round, enter the turning or starting chain (0 for none), then a count and a stitch. Pick the stitch from the list or type it; sc (+) is typed as sc+. + Stitch adds another stitch, + Group adds a separate run with its own Repeat \u00d7, and a summary shows the row as it will read. Tap Create chart; if the canvas already has work, choose Add to canvas or Replace canvas. Replace canvas also discards any instructions you edited by hand. Charts are placed at the top left, or below your existing work. Stitch-count warnings are a guide and don\u2019t stop you. Fold-loop notes (flo, blo) and imported SVG stitches can\u2019t be used here." },
  { title: "Library",
    desktop: "Your work is saved automatically and restored when you reopen the app. To keep a named version, use Menu \u2192 Save to Library; each save adds a new entry. On the Library page (the Library button in the toolbar) you can add a pattern to the canvas (it is added to what is already there, not replacing it), click its name to rename it, or delete it.",
    mobile: "Your work is saved automatically and restored when you reopen the app. To keep a named version, use Menu \u2192 Save to Library; each save adds a new entry. On the Library page (the Library button in the top toolbar) you can add a pattern to the canvas (it is added to what is already there, not replacing it), tap its name to rename it, or delete it." },
  { title: "Zoom",
    desktop: "Zoom with the \u2212 and + buttons in the toolbar, Ctrl+scroll, or the + and \u2212 keys; 0 resets to 100%.",
    mobile: "Zoom with the \u2212 and + buttons at the right end of the top toolbar. The top toolbar slides sideways if it doesn\u2019t fit." },
  { title: "Canvas size",
    desktop: "Drag the handle at the canvas's bottom-right corner to resize it; you are asked to confirm if shrinking would cut off placed stitches.",
    mobile: "Scroll to the canvas's bottom-right corner and drag the handle there to resize it; you are asked to confirm if shrinking would cut off placed stitches." },
  { title: "New canvas",
    desktop: "Open Menu (\u2630) \u2192 New Canvas to start a fresh chart. You are asked to confirm first, because unsaved changes are lost. It removes every stitch, the starting stitch and any instructions you wrote by hand, and it also clears the Undo history, so unlike Clear it cannot be undone. Save the pattern to the Library or as a file first if you want to keep it. Your theme, canvas size and watermark text stay as they are.",
    mobile: "Open Menu (\u2630) \u2192 New Canvas to start a fresh chart. You are asked to confirm first, because unsaved changes are lost. It removes every stitch, the starting stitch and any instructions you wrote by hand, and it also clears the Undo history, so unlike Clear it cannot be undone. Save the pattern to the Library or as a file first if you want to keep it. Your theme, canvas size and watermark text stay as they are." },
  { title: "Watermark",
    body: "Menu \u2192 Add Watermark adds a diagonal text watermark with adjustable opacity. It shows on the canvas and in SVG, PNG and JPG exports, and on the chart inside the PDF." },
  { title: "Save As",
    desktop: "Menu \u2192 Save As asks which file type you want: Pattern file, SVG, PNG or JPG. A Save dialog then lets you type the file name. Pattern file saves your whole design as a protected .crochet file. It can\u2019t be read or edited in a text editor, and if a copy is changed or damaged after saving, importing it is refused rather than loading bad data. SVG is a scalable image, and PNG and JPG are screen-sharp pictures; all of them include your watermark if you have set one. For a printable PDF, use Menu \u2192 Generate PDF Pattern.",
    mobile: "Menu \u2192 Save As asks which file type you want: Pattern file, SVG, PNG or JPG. A Save dialog then lets you type the file name, and the Download button saves it to your device. Pattern file saves your whole design as a protected .crochet file. It can\u2019t be read or edited in a text editor, and if a copy is changed or damaged after saving, importing it is refused rather than loading bad data. All of them include your watermark if you have set one. For a printable PDF, use Menu \u2192 Generate PDF Pattern." },
  { title: "Import pattern",
    desktop: "Menu \u2192 Import Pattern File adds a saved design to the canvas. If a file you import contains anything unsafe, such as hidden program code, you are told what was found and can choose Import cleaned copy (the unsafe parts removed) or Cancel. Very large files are refused.",
    mobile: "Menu \u2192 Import Pattern File adds a saved design to the canvas. If a file you import contains anything unsafe, such as hidden program code, you are told what was found and can choose Import cleaned copy (the unsafe parts removed) or Cancel. Very large files are refused." },
  { title: "Import SVG stitch",
    desktop: "Menu \u2192 Import SVG Stitch places your own artwork on the canvas as an item you can move, resize and rotate. It appears in the written instructions and stitch count under its name, which starts as the file name; select it and change Stitch Name in the properties panel. If a file you import contains anything unsafe, such as hidden program code, you are told what was found and can choose Import cleaned copy (the unsafe parts removed) or Cancel. Very large files are refused.",
    mobile: "Menu \u2192 Import SVG Stitch places your own artwork on the canvas as an item you can move, resize and rotate. It appears in the written instructions and stitch count under its name, which starts as the file name; select it, tap the gear button and change it in the Name tab. If a file you import contains anything unsafe, such as hidden program code, you are told what was found and can choose Import cleaned copy (the unsafe parts removed) or Cancel. Very large files are refused." },
  { title: "Generate PDF Pattern",
    desktop: "Menu \u2192 Generate PDF Pattern opens a dialog where you set the title, add formatted notes and photos, and fill in Yarn, Needle Size and Gauge. Tick which sections to include (Chart, Abbreviations, Instructions), edit each section\u2019s heading, and add an optional footer printed at the bottom of every page. Keyboard shortcuts are paused while you type in the notes editor. Generate builds the PDF and shows the finished pages: click Download PDF there to save the file (you then choose the file name), or Print to send the whole pattern to your printer.",
    mobile: "Menu \u2192 Generate PDF Pattern opens a dialog where you set the title, add formatted notes and photos, and fill in Yarn, Needle Size and Gauge. Tick which sections to include (Chart, Abbreviations, Instructions), edit each section\u2019s heading, and add an optional footer printed at the bottom of every page. Keyboard shortcuts are paused while you type in the notes editor. Generate builds the PDF and shows the finished pages: click Download PDF there to save the file (you then choose the file name), or Print to send the whole pattern to your printer." },
  { title: "Print",
    desktop: "Menu \u2192 Print prints just the chart, the drawing on your canvas, through your browser\u2019s print dialog. In your browser\u2019s print window you can choose \u201cPrint using system dialog\u201d for printer-specific options such as 2-sided. To print the whole pattern, with its title, notes, chart, abbreviations and instructions, use Menu \u2192 Generate PDF Pattern: set up the PDF, click Generate, then click Print. Some embedded viewers block printing altogether, and Print will say so.",
    mobile: "Menu \u2192 Print prints just the chart, the drawing on your canvas, through your device\u2019s print options. To print the whole pattern, with its title, notes, chart, abbreviations and instructions, use Menu \u2192 Generate PDF Pattern: set up the PDF, tap Generate, then tap Print. Some phones, tablets and embedded viewers block printing altogether, and Print will say so." },
  { title: "If something goes wrong",
    desktop: "If the app ever stops working, a recovery screen appears with Try again, Back up my saved work (a file you can keep) and Start fresh (asks you to click twice, then erases the saved work). If your browser can\u2019t save automatically, for example because its storage is full or blocked, you will see a notice; use Menu \u2192 Save As \u2192 Pattern file to keep a copy.",
    mobile: "If the app ever stops working, a recovery screen appears with Try again, Back up my saved work (a file you can keep) and Start fresh (asks you to tap twice, then erases the saved work). If your device can\u2019t save automatically, for example because its storage is full or blocked, you will see a notice; use Menu \u2192 Save As \u2192 Pattern file to keep a copy." },
];

/* The icon(s) each tool's card shows beside its title: the same glyphs as the
   toolbar buttons (and the pencil glyph for drawing), drawn in the same dark chip, so a
   card is recognisable at a glance. 'stitch:<id>' draws that stitch's symbol;
   cards without an entry (settings, saving, exporting...) have no tool icon. */
const HELP_CARD_ICONS = {
  'Placing stitches': ['stitch:dc'],
  'Select tool': ['\u2196'],
  'Circle tool': ['\u25EF'],
  'Line tool': ['\u2571'],
  'Text tool': ['T'],
  'Starting stitch tool': ['\u2605'],
  'Erase tool': ['\u2715'],
  'Clearing the canvas': ['Clear'],
  'Undo and redo': ['\u21A9', '\u21AA'],
  'Zoom': ['\u2212', '+'],
  'Grid': ['\u229E'],
  'US and UK terms': ['US/UK'],
  'Canvas size': ['canvas-handle'],
  'New canvas': ['\u25FB'],
  'Design': ['Design'],
  'Watermark': ['\u00A9'],
  'Repeat Pattern': ['\u21C9'],
  'Save As': ['\u2B07'],
  'Generate PDF Pattern': ['\u25A4'],
  'Print': ['\u2399'],
  'Import pattern': ['\u2B06'],
  'Import SVG stitch': ['\u2B06'],
  'Themes': ['theme-dots'],
  'Pattern instructions': ['Instructions'],
  'Design from instructions': ['Instructions'],
  'Library': ['Library'],
};

// Menu glyphs (Add Watermark, Repeat Pattern, Save As, Generate PDF Pattern, Print, Import) are shown bare, as they appear in the menu,
// without a dark chip behind them.
const HELP_PLAIN_ICONS = new Set(['\u00A9', '\u2B07', '\u2399', '\u2B06', '\u25A4', '\u21C9']);

/* Phone/tablet layout only: the round gear button that opens the controls sheet,
   and the sheet's own tab icons. Tokens: 'gear', or 'sheet:<tab id>' where the id
   is one of MOBILE_PROP_SECTIONS (the exact list the sheet draws, so these icons
   can never drift from the real ones) or 'delete' / 'close', the sheet's red
   Delete and its Close button. A card heading shows one main icon only; the full
   labelled set of sheet icons appears inside the properties card (see below). */
const HELP_MOBILE_ICONS = {
  'Editing stitch properties': ['gear'],
};

// The controls sheet's two fixed buttons that are not tabs.
const SHEET_FIXED = {
  close: { id: 'close', label: 'Close', icon: '\u2304' },
  delete: { id: 'delete', label: 'Delete', icon: '\u2715' },
};

function sheetEntry(id) {
  return SHEET_FIXED[id] || MOBILE_PROP_SECTIONS.find(s => s.id === id);
}

// Cards that show the whole sheet, labelled, because they explain every tab.
const HELP_SHEET_STRIP_CARDS = new Set(['Editing stitch properties']);

// The labelled icon strip inside that card (phone/tablet only): the gear and the sheet's own icons,
// in the sheet's order. The desktop panel has no such icons, so desktop shows no strip.
const HELP_STRIP_MOBILE = [{ token: 'gear', label: 'Gear' }, ...['close', ...MOBILE_PROP_SECTIONS.map(s => s.id), 'delete'].map(id => ({ token: 'sheet:' + id, label: sheetEntry(id).label }))];

// One small icon chip. kind: 'toolbar' (dark), 'light' (light button), 'gear' (the round accent
// button), 'delete' (the red Delete).
function Chip({ p, kind, children }) {
  const base = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: 26, minWidth: 26, padding: '0 7px',
    borderRadius: 6, boxSizing: 'border-box', fontSize: 13, lineHeight: 1,
  };
  const looks = {
    toolbar: { background: p.tb, color: p.tbt },
    light: { background: p.btn, color: p.btnt },
    gear: { background: p.ac, color: p.act, borderRadius: 13, padding: 0, width: 26 },
    delete: { background: '#c1443f', color: '#fff' },
    plain: { background: 'transparent', color: p.tx, fontSize: 16 },
  };
  return <span style={{ ...base, ...looks[kind] }}>{children}</span>;
}

function mobileChip(p, token) {
  if (token === 'gear') return <Chip p={p} kind="gear">&#9881;</Chip>;
  const e = sheetEntry(token.slice(6));
  if (!e) return null;
  return <Chip p={p} kind={e.id === 'delete' ? 'delete' : 'light'}>{e.icon}</Chip>;
}

/* Paste your YouTube channel (or playlist) address between the quotes,
   e.g. 'https://www.youtube.com/@yourchannel'. While it is empty the link
   shows on the Help page but does nothing when clicked; once it is filled
   in, it opens that address in a new tab. */
const YOUTUBE_TUTORIALS_URL = 'https://www.youtube.com/@crochet-designer-app';

/* Desktop: every card is the same fixed height (room for about 12 lines of text). Longer text scrolls
   inside the card, and "Show more" grows the card to show everything (it only appears when the text
   is actually cut off). Phone/tablet: cards simply grow to fit their text. */
const HELP_CARD_HEIGHT = 312;

function HelpCard({ card, p, isMobile }) {
  const fixed = !isMobile;
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const bodyRef = useRef(null);
  const collapsed = fixed && !expanded;

  // Work out whether the text is cut off at the collapsed height. Only measured while collapsed;
  // once expanded the previous answer is kept so the "Show less" button stays.
  useEffect(() => {
    if (!collapsed) return undefined;
    const el = bodyRef.current;
    if (!el) return undefined;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [collapsed, card]);

  return (
      <div style={{
        background: p.pn, border: `1px solid ${p.bd}`, borderRadius: 10, padding: 14, boxSizing: 'border-box',
        display: 'flex', flexDirection: 'column', height: collapsed ? HELP_CARD_HEIGHT : 'auto',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          {(HELP_CARD_ICONS[card.title] || (isMobile && HELP_MOBILE_ICONS[card.title])) && (
              <span aria-hidden="true" style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
            {(HELP_CARD_ICONS[card.title] || []).map(ic => (
                <Chip key={ic} p={p} kind={ic === 'canvas-handle' || ic === 'theme-dots' ? 'light' : HELP_PLAIN_ICONS.has(ic) ? 'plain' : 'toolbar'}>
                  {ic.startsWith('stitch:') ? <StitchSymbol type={ic.slice(7)} color={p.tbt} size={16} />
                      : ic === 'theme-dots' ? (
                              // The five theme dots from the toolbar, in the same order and colours.
                              <span style={{ display: 'inline-flex', gap: 3 }}>
                      {PALETTE_ORDER.map(k => (
                          <span key={k} style={{ width: 11, height: 11, borderRadius: '50%', background: PALETTES[k].ac, boxShadow: '0 0 0 1px rgba(0,0,0,.2)' }} />
                      ))}
                    </span>
                          )
                          : ic === 'canvas-handle' ? (
                              <svg width="14" height="14" viewBox="0 0 14 14">
                                <path d="M13 1 L1 13 M13 6 L6 13 M13 11 L11 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                              </svg>
                          ) : ic}
                </Chip>
            ))}
                {isMobile && (HELP_MOBILE_ICONS[card.title] || []).map(t => <React.Fragment key={t}>{mobileChip(p, t)}</React.Fragment>)}
          </span>
          )}
          <div style={{ fontSize: 13, fontWeight: 700, color: p.tx }}>{isMobile && card.titleMobile ? card.titleMobile : card.title}</div>
        </div>
        {isMobile && HELP_SHEET_STRIP_CARDS.has(card.title) && (
            <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start', margin: '4px 0 10px' }}>
              {HELP_STRIP_MOBILE.map(({ token, label }) => (
                  <span key={token} style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2, minWidth: 34, maxWidth: 58, textAlign: 'center' }}>
              {mobileChip(p, token)}
                    <span style={{ fontSize: 8.5, color: p.sub, lineHeight: 1.15 }}>{label}</span>
            </span>
              ))}
            </div>
        )}
        <div ref={bodyRef} style={{
          fontSize: 12, color: p.sub, lineHeight: 1.55,
          // Desktop: the body fills the fixed-height card and scrolls inside it when the text is long.
          flex: collapsed ? 1 : 'none', minHeight: 0, overflowY: collapsed ? 'auto' : 'visible', paddingRight: collapsed ? 4 : 0,
        }}>{isMobile ? (card.mobile || card.body) : (card.desktop || card.body)}</div>
        {fixed && overflows && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}
                    style={{ flexShrink: 0, alignSelf: 'flex-start', marginTop: 6, padding: 0, border: 'none', background: 'none', color: p.ac, cursor: 'pointer', fontSize: 11.5, fontWeight: 700 }}>
              {expanded ? 'Show less \u25B4' : 'Show more \u25BE'}
            </button>
        )}
      </div>
  );
}

export function HelpPage({ p, uk, isMobile }) {
  return (
      <div style={{ flex: 1, overflow: 'auto', padding: 24, background: p.bg }}>
        <h2 style={{ margin: '0 0 4px', fontSize: 20, color: p.tx }}>Help</h2>
        <div style={{ fontSize: 13, color: p.sub, marginBottom: 12 }}>Everything you need to design and share crochet charts.</div>
        <a
            href={YOUTUBE_TUTORIALS_URL || '#'}
            target="_blank"
            rel="noopener noreferrer"
            onClick={YOUTUBE_TUTORIALS_URL ? undefined : (e) => e.preventDefault()}
            style={{ display: 'inline-block', marginBottom: 18, padding: '8px 14px', borderRadius: 8, background: p.ac, color: p.act, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}
        >&#9654; Video tutorials on YouTube &#8599;</a>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14, alignItems: isMobile ? 'stretch' : 'start' }}>
          {HELP_CARDS.map(card => <HelpCard key={card.title} card={card} p={p} isMobile={isMobile} />)}
        </div>
      </div>
  );
}
