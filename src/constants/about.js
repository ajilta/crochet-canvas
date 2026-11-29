/* Splendid Expressions logo. The PNG lives in src/assets and is inlined as a
   data URI at build time (see vite.config.js), so exports and the About dialog still work offline. */
import logoUrl from '../assets/logo.png?datauri';
export const LOGO_DATA_URI = logoUrl;

export const LOGO_ASPECT = 148/240;

/* Text shown in Menu -> About. Edit freely. */
export const ABOUT_TITLE = 'Crochet Designer';

export const ABOUT_PARAGRAPHS = [
  'A web-based crochet chart creation tool built for crochet designers. Create, edit and export professional stitch diagrams using internationally recognised chart symbols \u2014 without needing graphic design skills.',
  'Drag and drop stitches onto a freeform canvas, or draw whole rows, curves, lines and rings in a single stroke. Adjust stitch size, spacing, rotation and curve, import your own SVG stitches, annotate charts with text labels, and add a watermark carrying your name or copyright notice.',
  'Written pattern instructions are generated automatically from your chart, in rows or in rounds from a magic ring, using either US or UK crochet terminology. Save charts to your library, and export them as SVG, PNG, JPG or PDF, or as a protected pattern file you can reopen later.',
];
