/* ============================================================
   PATTERN FILE (.crochet) — protected export format
   Pattern exports are no longer plain, hand-editable JSON text. A browser
   can't mark a downloaded file read-only, so instead the file is a small
   binary container: a "CRPD" signature, a version byte, a compression
   flag, a CRC-32 checksum, then the (deflate-compressed) JSON bytes. It
   isn't readable in a text editor, and if a copy is ever opened and
   re-saved, edited, or truncated, the checksum no longer matches and
   import refuses it with a clear message instead of loading corrupted
   data. Older plain .json exports still import.
   ============================================================ */
const PATTERN_FILE_MAGIC = [0x43, 0x52, 0x50, 0x44];

// "CRPD"
const PATTERN_FILE_VERSION = 1;

const PATTERN_FILE_HEADER = 10;

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/* Runs bytes through a (de)compression stream. maxBytes (optional) stops the
   read as soon as the OUTPUT would exceed it, so a tiny file that expands to
   gigabytes (a decompression bomb) can't exhaust the browser's memory. */
async function streamThrough(bytes, transform, maxBytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (maxBytes && total > maxBytes) {
      try { await reader.cancel(); } catch (e) { /* already closed */ }
      throw new Error('This pattern file is too large to open safely.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  chunks.forEach(c => { out.set(c, off); off += c.length; });
  return out;
}

export const MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024;

// pattern file as uploaded
const MAX_PATTERN_JSON_BYTES = 100 * 1024 * 1024;

// pattern data once decompressed
export const MAX_IMPORT_SVG_BYTES = 5 * 1024 * 1024;

// an imported SVG stitch
export async function encodePatternFile(obj) {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  let payload = json, compressed = 0;
  if (typeof CompressionStream !== 'undefined') {
    try { payload = await streamThrough(json, new CompressionStream('deflate')); compressed = 1; }
    catch (e) { payload = json; compressed = 0; }
  }
  const out = new Uint8Array(PATTERN_FILE_HEADER + payload.length);
  out.set(PATTERN_FILE_MAGIC, 0);
  out[4] = PATTERN_FILE_VERSION;
  out[5] = compressed;
  new DataView(out.buffer).setUint32(6, crc32(payload), false);
  out.set(payload, PATTERN_FILE_HEADER);
  return out;
}

/* Returns the parsed pattern object from either a .crochet file or an old
   plain-JSON export. Throws an Error whose message is safe to show. */
export async function decodePatternFile(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const isContainer = bytes.length >= 4 && PATTERN_FILE_MAGIC.every((b, i) => bytes[i] === b);
  if (!isContainer) {
    // Older export: plain JSON text.
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  if (bytes.length < PATTERN_FILE_HEADER) throw new Error('This pattern file is incomplete, so it can\u2019t be opened.');
  if (bytes[4] > PATTERN_FILE_VERSION) throw new Error('This pattern file was made by a newer version of the app.');
  const payload = bytes.subarray(PATTERN_FILE_HEADER);
  const expected = new DataView(bytes.buffer, bytes.byteOffset).getUint32(6, false);
  if (crc32(payload) !== expected) {
    throw new Error('This pattern file looks damaged or was changed after it was saved, so it can\u2019t be imported. Please use the original file.');
  }
  let json = payload;
  if (bytes[5] === 1) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser can\u2019t open compressed pattern files.');
    json = await streamThrough(payload, new DecompressionStream('deflate'), MAX_PATTERN_JSON_BYTES);
  }
  return JSON.parse(new TextDecoder().decode(json));
}
