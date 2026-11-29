/* ============================================================
   STORAGE
   Inside Claude's artifact sandbox the host provides window.storage; on an
   ordinary web page (e.g. the blog) it doesn't exist, which used to mean
   nothing was ever saved. appStorage has the same get/set shape and picks
   the backend itself:
     host       window.storage (when the host provides it)
     local      the browser's localStorage, keys prefixed so they can't
                collide with anything else on the same site
     memory     last resort when localStorage is blocked (private mode,
                strict settings): lasts only until the tab is closed
   get() throws when a key was never saved (same as window.storage).
   set() throws when the browser can't store the value (full or blocked), so
   the caller can tell the person; the value is still kept in memory for
   this session.
   ============================================================ */
const STORAGE_PREFIX = 'crochetDesigner:';

const memoryStore = new Map();

export const appStorage = {
  kind() {
    return (typeof window !== 'undefined' && window.storage && typeof window.storage.get === 'function') ? 'host' : 'local';
  },
  async get(key) {
    if (this.kind() === 'host') return window.storage.get(key);
    let v = null;
    try { v = window.localStorage.getItem(STORAGE_PREFIX + key); }
    catch (e) { v = memoryStore.has(key) ? memoryStore.get(key) : null; }
    if (v === null) throw new Error('not found');
    return { key, value: v };
  },
  async set(key, value) {
    if (this.kind() === 'host') return window.storage.set(key, value);
    this.setNow(key, value);
    return { key, value };
  },
  /* Deletes a saved key (used only by the crash-recovery screen's "Start
     fresh"). Missing keys are not an error. */
  async remove(key) {
    memoryStore.delete(key);
    try {
      if (this.kind() === 'host') { if (typeof window.storage.delete === 'function') await window.storage.delete(key); }
      else window.localStorage.removeItem(STORAGE_PREFIX + key);
    } catch (e) { /* nothing stored under that key, or storage blocked */ }
  },
  /* Synchronous write for the local backends (used when the page is being
     closed, where an async write would be cut off). No-op for the host. */
  setNow(key, value) {
    if (this.kind() === 'host') return;
    memoryStore.set(key, value);
    window.localStorage.setItem(STORAGE_PREFIX + key, value);
  },
};
