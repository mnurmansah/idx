// @ts-check
// Watchlist persistence for Dashboard V2 — browser localStorage (owner decision K1, 2026-12-04).
// Scope: ONE browser profile and ONE origin (host:port). No server, no sync between devices or between the public and
// local server ports. Pure functions over a Storage-like object so they can be tested outside the browser.
// Safety rules:
//   - a read failure (blocked storage, corrupt JSON, unknown version) is reported as an ERROR, never as an empty list,
//     and the stored value is NOT overwritten until the user explicitly resets it;
//   - every write reports success/failure to the caller.

export const KEY = 'idx-v2-watchlist';
export const VERSION = 1;
export const NOTE_MAX = 500;

/**
 * @typedef {{ price: number|null, session: string|null, rank: number|null, score: number|null, in_universe: boolean, source: string }} RefSnapshot
 * @typedef {{ code: string, added_at: string, note: string, ref: RefSnapshot|null }} WatchItem
 * @typedef {{ ok: true, items: WatchItem[] } | { ok: false, error: string, raw: string|null }} ReadResult
 * @typedef {{ ok: true, items: WatchItem[], changed: boolean } | { ok: false, error: string }} WriteResult
 * @typedef {{ getItem(k: string): string|null, setItem(k: string, v: string): void, removeItem(k: string): void }} StorageLike
 */

/** @returns {StorageLike|null} */
export function browserStorage() { try { return globalThis.localStorage ?? null; } catch { return null; } }

const CODE_RE = /^[A-Z0-9-]{2,12}$/;
/** @param {unknown} c */
export const normCode = c => { const s = String(c ?? '').trim().toUpperCase(); return CODE_RE.test(s) ? s : null; };
const numOrNull = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const dateOrNull = (/** @type {unknown} */ v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** validate one stored/imported item; null when unusable @param {any} x @returns {WatchItem|null} */
export function cleanItem(x) {
  const code = normCode(x?.code); if (!code) return null;
  const added = typeof x.added_at === 'string' && !isNaN(Date.parse(x.added_at)) ? x.added_at : new Date().toISOString();
  const r = x.ref;
  return { code, added_at: added, note: typeof x.note === 'string' ? x.note.slice(0, NOTE_MAX) : '',
    ref: r && typeof r === 'object' ? { price: numOrNull(r.price), session: dateOrNull(r.session), rank: numOrNull(r.rank), score: numOrNull(r.score),
      in_universe: !!r.in_universe, source: typeof r.source === 'string' ? r.source.slice(0, 60) : 'unknown' } : null };
}

/** @param {StorageLike|null} st @returns {ReadResult} */
export function read(st) {
  if (!st) return { ok: false, error: 'Penyimpanan browser (localStorage) tidak tersedia atau diblokir.', raw: null };
  let raw;
  try { raw = st.getItem(KEY); } catch (e) { return { ok: false, error: 'Gagal membaca localStorage: ' + (e instanceof Error ? e.message : String(e)), raw: null }; }
  if (raw == null) return { ok: true, items: [] };
  let j; try { j = JSON.parse(raw); } catch { return { ok: false, error: 'Data watchlist tersimpan rusak (bukan JSON). Data tidak diubah; ekspor mentah atau reset secara eksplisit.', raw }; }
  if (!j || j.v !== VERSION || !Array.isArray(j.items)) return { ok: false, error: `Format watchlist tidak dikenal (versi ${j?.v ?? '?'}). Data tidak diubah.`, raw };
  /** @type {WatchItem[]} */ const items = []; const seen = new Set();
  for (const x of j.items) { const it = cleanItem(x); if (it && !seen.has(it.code)) { seen.add(it.code); items.push(it); } }
  return { ok: true, items };
}

/** @param {StorageLike|null} st @param {WatchItem[]} items @param {boolean} changed @returns {WriteResult} */
function write(st, items, changed) {
  if (!st) return { ok: false, error: 'Penyimpanan browser tidak tersedia.' };
  if (!changed) return { ok: true, items, changed: false };
  try { st.setItem(KEY, JSON.stringify({ v: VERSION, items })); }
  catch (e) { return { ok: false, error: 'Gagal menyimpan ke localStorage (penuh atau diblokir): ' + (e instanceof Error ? e.message : String(e)) }; }
  return { ok: true, items, changed: true };
}
/** run a mutation on the current list; refuses to touch storage whose current value cannot be read
 * @param {StorageLike|null} st @param {(items: WatchItem[]) => WatchItem[]|null} fn  (null = no change) @returns {WriteResult} */
function mutate(st, fn) {
  const r = read(st); if (!r.ok) return { ok: false, error: r.error };
  const next = fn(r.items.map(x => ({ ...x })));
  return next ? write(st, next, true) : { ok: true, items: r.items, changed: false };
}

/** add (no duplicates: an existing code keeps its original date, note and reference) @param {StorageLike|null} st @param {string} code @param {RefSnapshot|null} ref */
export function add(st, code, ref) {
  const c = normCode(code); if (!c) return /** @type {WriteResult} */ ({ ok: false, error: `Kode saham tidak valid: ${code}` });
  return mutate(st, items => (items.some(x => x.code === c) ? null : [...items, { code: c, added_at: new Date().toISOString(), note: '', ref: ref ? cleanItem({ code: c, ref })?.ref ?? null : null }]));
}
/** @param {StorageLike|null} st @param {string} code */
export function remove(st, code) { const c = normCode(code); return mutate(st, items => (items.some(x => x.code === c) ? items.filter(x => x.code !== c) : null)); }
/** @param {StorageLike|null} st @param {string} code @param {string} note */
export function setNote(st, code, note) {
  const c = normCode(code), n = String(note ?? '').slice(0, NOTE_MAX);
  return mutate(st, items => { const it = items.find(x => x.code === c); if (!it || it.note === n) return null; it.note = n; return items; });
}
/** @param {StorageLike|null} st @param {string} code */
export function has(st, code) { const r = read(st); return r.ok && r.items.some(x => x.code === normCode(code)); }

/** export as a downloadable JSON string @param {WatchItem[]} items */
export const exportJson = items => JSON.stringify({ v: VERSION, exported_at: new Date().toISOString(), items }, null, 2);
/**
 * import: merge by code (existing entries win); returns counts
 * @param {StorageLike|null} st @param {string} text
 * @returns {{ ok: true, added: number, skipped: number, items: WatchItem[], changed: boolean } | { ok: false, error: string }}
 */
export function importJson(st, text) {
  let j; try { j = JSON.parse(text); } catch { return { ok: false, error: 'File bukan JSON yang valid.' }; }
  const src = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : null;
  if (!src) return { ok: false, error: 'Tidak menemukan daftar "items" di file.' };
  let added = 0, skipped = 0;
  const res = mutate(st, items => {
    const have = new Set(items.map(x => x.code));
    for (const x of src) { const it = cleanItem(x); if (!it || have.has(it.code)) { skipped++; continue; } have.add(it.code); items.push(it); added++; }
    return added ? items : null;
  });
  return res.ok ? { ...res, added, skipped } : { ok: false, error: res.error };
}
/** explicit reset (only from a user action, e.g. after a corrupt read) @param {StorageLike|null} st */
export function reset(st) {
  if (!st) return { ok: false, error: 'Penyimpanan browser tidak tersedia.' };
  try { st.removeItem(KEY); return { ok: true }; } catch (e) { return { ok: false, error: String(e) }; }
}
