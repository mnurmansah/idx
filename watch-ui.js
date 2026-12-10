// @ts-check
// Shared "Watchlist" toggle used by Stock Opportunity and Stock Detail. Both write through watchlist-store.js, so an
// entry added from either page is the same entry. Failures are shown on the button, never swallowed.
// One global listener refreshes every button in the DOM (tables re-render often; no per-button document listeners).
import { h, mount } from './v2.js';
import * as W from './watchlist-store.js';

/** @typedef {import('./watchlist-store.js').RefSnapshot} RefSnapshot */
const st = W.browserStorage();
/** @type {WeakMap<HTMLButtonElement, (err?: string|null) => void>} */
const drawers = new WeakMap();
const refreshAll = () => document.querySelectorAll('button.wbtn').forEach(b => drawers.get(/** @type {HTMLButtonElement} */ (b))?.());
let wired = false;
function wire() {
  if (wired) return; wired = true;
  document.addEventListener('v2-watchlist', refreshAll);
  window.addEventListener('storage', ev => { if (ev.key === W.KEY || ev.key === null) refreshAll(); }); // other tabs
}

/**
 * @param {string} code
 * @param {() => RefSnapshot|null} ref  snapshot taken at the moment of adding (values as shown on the page)
 * @param {{ compact?: boolean }} [o]
 */
export function watchButton(code, ref, o = {}) {
  wire();
  const btn = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'btn wbtn' + (o.compact ? ' compact' : ''), 'data-code': code }));
  const draw = (/** @type {string|null|undefined} */ err = null) => {
    const r = W.read(st);
    if (!r.ok || err) {
      btn.classList.add('err'); btn.setAttribute('aria-pressed', 'false');
      btn.title = 'Watchlist tidak dapat dipakai: ' + (err ?? (!r.ok ? r.error : '')) + ' Buka halaman Watchlist untuk detail.';
      btn.setAttribute('aria-label', btn.title);
      mount(btn, o.compact ? '!' : '⚠ Watchlist error'); return;
    }
    btn.classList.remove('err');
    const on = r.items.some(x => x.code === code);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? `${code} ada di Watchlist — klik untuk menghapus` : `Tambahkan ${code} ke Watchlist`;
    btn.setAttribute('aria-label', btn.title);
    mount(btn, o.compact ? (on ? '★' : '☆') : on ? '★ Di Watchlist' : '☆ Tambah ke Watchlist');
  };
  drawers.set(btn, draw);
  btn.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const res = W.has(st, code) ? W.remove(st, code) : W.add(st, code, ref());
    if (!res.ok) { draw(res.error); return; }
    document.dispatchEvent(new CustomEvent('v2-watchlist', { detail: { code } }));
  });
  draw();
  return btn;
}
