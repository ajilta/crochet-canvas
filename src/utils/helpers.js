/* ============================================================
   HELPERS
   ============================================================ */
let __uidc = 1;

export function uid() { return 'id' + (__uidc++) + '_' + Math.random().toString(36).slice(2, 8); }

export const SWATCHES = [
  '#1c1c1c','#44403c','#78716c','#a8a29e','#ffffff',
  '#b5622c','#d97757','#e8a556','#c9a04a','#8a5a2f',
  '#4c7a41','#7fa86f','#2f6b4f','#1f78a3','#5aa5c9',
  '#123a52','#6b4fa8','#8b6ee0','#c9557a','#e0607e',
];

export function historyReducer(state, action) {
  switch (action.t) {
    case 'LOAD':
      return { past: [], present: action.v, future: [] };
    case 'SET': {
      const past = [...state.past, state.present].slice(-50);
      return { past, present: action.v, future: [] };
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const past = state.past.slice(0, -1);
      return { past, present: previous, future: [state.present, ...state.future].slice(0, 50) };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const future = state.future.slice(1);
      return { past: [...state.past, state.present].slice(-50), present: next, future };
    }
    default:
      return state;
  }
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
