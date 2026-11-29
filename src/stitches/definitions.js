/* ============================================================
   STITCH DEFINITIONS
   ============================================================ */
export const CATEGORIES = [
  { id:'basic', label:'Basic' },
  { id:'incdec', label:'Inc/Dec' },
  { id:'special', label:'Special' },
  { id:'notation', label:'Notation' },
];

export const STITCHES = [
  { id:'ch', cat:'basic', us:'Chain', usAbbr:'ch', uk:'Chain', ukAbbr:'ch' },
  { id:'sl', cat:'basic', us:'Slip Stitch', usAbbr:'sl st', uk:'Slip Stitch', ukAbbr:'sl st' },
  { id:'sc', cat:'basic', us:'Single Crochet', usAbbr:'sc', uk:'Double Crochet', ukAbbr:'dc' },
  { id:'scPlus', cat:'basic', us:'Single Crochet (+)', usAbbr:'sc', uk:'Double Crochet (+)', ukAbbr:'dc' },
  { id:'hdc', cat:'basic', us:'Half Double Crochet', usAbbr:'hdc', uk:'Half Treble Crochet', ukAbbr:'htr' },
  { id:'dc', cat:'basic', us:'Double Crochet', usAbbr:'dc', uk:'Treble Crochet', ukAbbr:'tr' },
  { id:'tr', cat:'basic', us:'Treble Crochet', usAbbr:'tr', uk:'Double Treble Crochet', ukAbbr:'dtr' },
  { id:'dtr', cat:'basic', us:'Double Treble', usAbbr:'dtr', uk:'Triple Treble Crochet', ukAbbr:'trtr' },
  { id:'mr', cat:'basic', us:'Magic Ring', usAbbr:'mr', uk:'Magic Ring', ukAbbr:'mr' },

  { id:'sc2Inc', cat:'incdec', us:'2 SC Increase', usAbbr:'2-sc inc', uk:'2 DC Increase', ukAbbr:'2-dc inc' },
  { id:'sc2Dec', cat:'incdec', us:'SC2tog', usAbbr:'sc2tog', uk:'DC2tog', ukAbbr:'dc2tog' },
  { id:'sc3Inc', cat:'incdec', us:'3 SC Increase', usAbbr:'3-sc inc', uk:'3 DC Increase', ukAbbr:'3-dc inc' },
  { id:'sc3Dec', cat:'incdec', us:'SC3tog', usAbbr:'sc3tog', uk:'DC3tog', ukAbbr:'dc3tog' },
  { id:'hdc2Inc', cat:'incdec', us:'2 HDC Increase', usAbbr:'2-hdc inc', uk:'2 HTR Increase', ukAbbr:'2-htr inc' },
  { id:'hdc2Dec', cat:'incdec', us:'HDC2tog', usAbbr:'hdc2tog', uk:'HTR2tog', ukAbbr:'htr2tog' },
  { id:'hdc3Inc', cat:'incdec', us:'3 HDC Increase', usAbbr:'3-hdc inc', uk:'3 HTR Increase', ukAbbr:'3-htr inc' },
  { id:'hdc3Dec', cat:'incdec', us:'HDC3tog', usAbbr:'hdc3tog', uk:'HTR3tog', ukAbbr:'htr3tog' },
  { id:'dc2Inc', cat:'incdec', us:'2 DC Increase', usAbbr:'2-dc inc', uk:'2 TR Increase', ukAbbr:'2-tr inc' },
  { id:'dc2Dec', cat:'incdec', us:'DC2tog', usAbbr:'dc2tog', uk:'TR2tog', ukAbbr:'tr2tog' },
  { id:'dc3Inc', cat:'incdec', us:'3 DC Increase', usAbbr:'3-dc inc', uk:'3 TR Increase', ukAbbr:'3-tr inc' },
  { id:'dc3Dec', cat:'incdec', us:'DC3tog', usAbbr:'dc3tog', uk:'TR3tog', ukAbbr:'tr3tog' },
  { id:'dc4Inc', cat:'incdec', us:'4 DC Increase', usAbbr:'4-dc inc', uk:'4 TR Increase', ukAbbr:'4-tr inc' },
  { id:'dc4Dec', cat:'incdec', us:'DC4tog', usAbbr:'dc4tog', uk:'TR4tog', ukAbbr:'tr4tog' },
  { id:'dc5Inc', cat:'incdec', us:'5 DC Increase', usAbbr:'5-dc inc', uk:'5 TR Increase', ukAbbr:'5-tr inc' },
  { id:'dc5Dec', cat:'incdec', us:'DC5tog', usAbbr:'dc5tog', uk:'TR5tog', ukAbbr:'tr5tog' },

  { id:'fphdc', cat:'special', us:'Front Post HDC', usAbbr:'fphdc', uk:'Raised Half Treble Front', ukAbbr:'RhtrF' },
  { id:'bphdc', cat:'special', us:'Back Post HDC', usAbbr:'bphdc', uk:'Raised Half Treble Back', ukAbbr:'RhtrB' },
  { id:'fpdc', cat:'special', us:'Front Post DC', usAbbr:'fpdc', uk:'Raised Treble Front', ukAbbr:'RtrF' },
  { id:'bpdc', cat:'special', us:'Back Post DC', usAbbr:'bpdc', uk:'Raised Treble Back', ukAbbr:'RtrB' },
  { id:'fptr', cat:'special', us:'Front Post TR', usAbbr:'fptr', uk:'Raised Double Treble Front', ukAbbr:'RdtrF' },
  { id:'bptr', cat:'special', us:'Back Post TR', usAbbr:'bptr', uk:'Raised Double Treble Back', ukAbbr:'RdtrB' },
  { id:'fpdtr', cat:'special', us:'Front Post DTR', usAbbr:'fpdtr', uk:'Raised Triple Treble Front', ukAbbr:'RtrtrF' },
  { id:'bpdtr', cat:'special', us:'Back Post DTR', usAbbr:'bpdtr', uk:'Raised Triple Treble Back', ukAbbr:'RtrtrB' },
  { id:'puff', cat:'special', us:'Puff Stitch', usAbbr:'puff', uk:'Puff Stitch', ukAbbr:'puff' },
  { id:'bobble', cat:'special', us:'Bobble Stitch', usAbbr:'bobble', uk:'Bobble Stitch', ukAbbr:'bobble' },
  { id:'popcorn', cat:'special', us:'Popcorn', usAbbr:'pc', uk:'Popcorn', ukAbbr:'pc' },
  { id:'fan', cat:'special', us:'Fan Stitch', usAbbr:'fan', uk:'Fan Stitch', ukAbbr:'fan' },
  { id:'picot', cat:'special', us:'Picot', usAbbr:'picot', uk:'Picot', ukAbbr:'picot' },

  { id:'frontOnly', cat:'notation', us:'Front Loop Only', usAbbr:'flo', uk:'Front Loop Only', ukAbbr:'flo' },
  { id:'backOnly', cat:'notation', us:'Back Loop Only', usAbbr:'blo', uk:'Back Loop Only', ukAbbr:'blo' },
];

export const STITCH_MAP = {};

STITCHES.forEach(s => { STITCH_MAP[s.id] = s; });

/* Every stitch defaults to an undistorted 1x scale on placement. Taller
   stitches (hdc/dc/tr/dtr) are drawn taller via their own geometry
   (see post()'s topY per stitch in renderSymbol) rather than via a
   scaleX/scaleY transform — a non-uniform scale() distorts stroke
   width, which is why every symbol must render at a constant line
   thickness regardless of the stitch's height or width. The Width/
   Height sliders in the properties panel remain available for the
   person to size a placed stitch differently if they want to. */
export function defaultScaleXFor(type) {
  return 1;
}

/* Drops any item whose type isn't recognized — e.g. a stitch that
   existed in an earlier version of this app and has since been removed
   (this includes the old "custom cluster" stitch-builder feature, whose
   saved items now simply won't reappear on load). Prevents stale entries
   from reappearing (and skewing the stitch-count stats) when a
   previously-saved canvas is reloaded. */
export function isKnownStitchType(type) {
  return type === 'text' || type === 'customSvg' || !!STITCH_MAP[type];
}

export function stitchLabel(id, uk, full) {
  const s = STITCH_MAP[id];
  if (!s) return id;
  if (full) return uk ? s.uk : s.us;
  return uk ? s.ukAbbr : s.usAbbr;
}
