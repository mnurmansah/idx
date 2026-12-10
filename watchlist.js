// @ts-check
// Watchlist V2 — saved candidates (browser localStorage, see watchlist-store.js) reviewed against the latest EOD data.
// Current values come from /api/v2/stock/:code (the same stored engine values as Stock Detail). The only arithmetic here
// is the raw price change since the reference price saved at add time, labelled as such — no indicator, no score.
import { api, h, mount, $, num, spct, dir, dd, dt, isNA, loading, renderNav, initTheme, ApiError } from './v2.js';
import * as W from './watchlist-store.js';

initTheme();
renderNav($('nav'), 'watch');
const st = W.browserStorage();
/** @type {Map<string, { state: 'loading'|'ok'|'missing'|'error', data?: any, error?: string }>} */
const live = new Map();
/** @type {any} */ let meta = null;
const FROM = 'watchlist.html';
const detailHref = (/** @type {string} */ c) => './saham.html?s=' + encodeURIComponent(c) + '&from=' + encodeURIComponent(FROM);

// ---------------------------------------------------------------- load --------------------------------------------
async function boot() {
  mount($('scope'), `disimpan di browser ini · ${location.host}`);
  renderHow();
  wireIo();
  try { meta = await api('/api/v2/meta'); } catch { meta = null; }
  render();
  window.addEventListener('storage', ev => { if (ev.key === W.KEY || ev.key === null) render(); });
}

/** fetch current data for codes not loaded yet (max 6 in parallel) @param {string[]} codes */
async function fetchLive(codes) {
  const todo = codes.filter(c => !live.has(c));
  todo.forEach(c => live.set(c, { state: 'loading' }));
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const c = todo[i++];
      try { live.set(c, { state: 'ok', data: await api('/api/v2/stock/' + encodeURIComponent(c)) }); }
      catch (e) { live.set(c, e instanceof ApiError && e.status === 404 ? { state: 'missing' } : { state: 'error', error: e instanceof Error ? e.message : String(e) }); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, todo.length) }, worker));
  // one redraw after all rows are in (redrawing per row would recreate note boxes while the user types)
  if (todo.length && document.activeElement?.tagName !== 'TEXTAREA') drawTable(); else if (todo.length) document.activeElement?.addEventListener('blur', () => drawTable(), { once: true });
}

// ---------------------------------------------------------------- render ------------------------------------------
/** @type {import('./watchlist-store.js').WatchItem[]} */ let items = [];
function render() {
  const r = W.read(st);
  if (!r.ok) { renderBroken(r); return; }
  mount($('banner'));
  items = r.items;
  renderHead();
  if (!items.length) {
    mount($('count'), '0 saham');
    mount($('list'), h('div', { class: 'state' }, h('span', { class: 'na' }, 'WATCHLIST KOSONG'),
      h('span', null, 'Belum ada saham yang disimpan di browser ini. Tambahkan dengan tombol ☆ di Stock Opportunity atau Stock Detail.'),
      h('a', { class: 'btn', href: './peluang.html' }, 'Buka Stock Opportunity')));
    return;
  }
  drawTable();
  fetchLive(items.map(x => x.code));
}

function renderHead() {
  const n = items.length, pending = items.filter(x => x.ref?.session && meta?.latest_session && x.ref.session >= meta.latest_session).length;
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Saham disimpan'), h('span', { class: 'v big num' }, num(n))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi EOD terbaru'), h('span', { class: 'v num' }, meta ? dd(meta.latest_session) : '—')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Belum ada sesi baru sejak ditambahkan'), h('span', { class: 'v num' }, num(pending))),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (meta ? 'ok' : 'warn') }), meta ? `data pasar: pipeline #${meta.last_run?.run_id ?? '—'} ${meta.last_run?.status ?? ''}` : 'meta server tidak terbaca')));
}

/** corrupt / blocked storage: never shown as an empty list; nothing is overwritten without an explicit click
 * @param {{ ok: false, error: string, raw: string|null }} r */
function renderBroken(r) {
  mount($('head'), h('span', { class: 'down' }, 'Watchlist tidak dapat dibaca.'));
  mount($('count'), '');
  mount($('banner'), h('div', { class: 'banner warn', role: 'alert' }, r.error));
  const kids = [h('span', { class: 'na' }, 'WATCHLIST TIDAK DAPAT DIBACA'), h('span', null, 'Ini bukan daftar kosong: data yang tersimpan tidak bisa dibaca, dan tidak diubah. Ekspor data mentah dulu bila ingin menyimpannya.')];
  if (r.raw != null) {
    kids.push(h('div', { style: { display: 'flex', gap: '8px' } },
      h('button', { class: 'btn', type: 'button', onclick: () => download('watchlist-mentah.txt', r.raw ?? '', 'text/plain') }, 'Ekspor data mentah'),
      h('button', { class: 'btn', type: 'button', onclick: (/** @type {Event} */ e) => {
        const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
        if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; mount(b, 'Yakin hapus data rusak? Klik lagi'); return; }
        const res = W.reset(st); if (res.ok) render(); else mount(b, 'Gagal: ' + res.error);
      } }, 'Reset watchlist')));
  }
  mount($('list'), h('div', { class: 'state error' }, ...kids));
}

function drawTable() {
  const latest = meta?.latest_session ?? null;
  mount($('count'), `${num(items.length)} saham`);
  const rows = items.map(it => {
    const L = live.get(it.code) ?? { state: 'loading' }, D = L.data, scr = D?.screener, p = D && !isNA(D.price) ? D.price : null;
    // current price: the screener's (same as the list) when in universe, else the last daily price
    const nowPrice = scr && 'rank' in scr ? scr.price : p?.close ?? null, nowSession = scr && 'rank' in scr ? scr.date : p?.date ?? null;
    const ref = it.ref;
    /** @type {Node|string} */ let since;
    if (L.state === 'loading') since = h('span', { class: 'muted' }, 'memuat…');
    else if (L.state !== 'ok') since = h('span', { class: 'muted' }, '—');
    else if (!ref?.price || !ref.session) since = h('span', { class: 'muted', title: 'referensi tidak tersimpan saat ditambahkan' }, 'tanpa referensi');
    else if (!nowSession || !nowPrice) since = h('span', { class: 'muted' }, 'harga terbaru tidak tersedia');
    else if (nowSession <= ref.session) since = h('span', { class: 'tag', title: 'Belum ada sesi baru sejak saham ditambahkan; ini bukan perubahan 0 %' }, 'MENUNGGU SESI BERIKUTNYA');
    else {
      const refSession = ref.session;
      const ca = (D.corporate_actions || []).some((/** @type {any} */ c) => c.date > refSession && c.date <= nowSession);
      since = h('span', { class: 'num' }, h('span', { class: dir(nowPrice - ref.price) }, spct((nowPrice / ref.price - 1) * 100, 2)),
        h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ` ${num(ref.price)} → ${num(nowPrice)}`),
        ca ? h('span', { class: 'tag warn', title: 'Ada corporate action sejak ditambahkan: harga mentah tidak sebanding' }, 'CA') : '');
    }
    const status = L.state === 'missing' ? h('span', { class: 'tag down' }, 'TIDAK DITEMUKAN DI DATABASE')
      : L.state === 'error' ? h('span', { class: 'tag down', title: L.error }, 'GAGAL MEMUAT')
      : L.state === 'loading' ? h('span', { class: 'muted' }, '…')
      : nowSession && latest && nowSession < latest ? h('span', { class: 'tag warn', title: `data saham sesi ${nowSession}, pasar ${latest}` }, 'TERTINGGAL')
      : p && !p.traded ? h('span', { class: 'tag warn' }, 'TIDAK BERTRANSAKSI') : h('span', { class: 'tag up' }, 'OK');
    const rankNow = L.state !== 'ok' ? '—' : scr && 'rank' in scr ? h('span', { class: 'num' }, `#${scr.rank}`, h('span', { class: 'muted' }, ` · skor ${scr.score}`)) : h('span', { class: 'muted' }, 'di luar universe');
    const sigs = scr && 'rank' in scr && scr.signals.length ? h('span', { class: 'chips' }, ...scr.signals.map((/** @type {string} */ s) => h('span', { class: 'chip' }, s))) : h('span', { class: 'muted' }, '—');
    return [h('tr', { class: 'wl-main' },
      h('td', null, h('span', { class: 'stk' }, h('a', { href: detailHref(it.code) }, h('b', null, it.code)), h('span', { class: 'muted nm' }, D?.name ?? ''), h('span', { class: 'wl-st' }, status))),
      h('td', { class: 'num' }, dt(it.added_at), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, ref?.session ? `ref sesi ${dd(ref.session)}` : 'tanpa ref')),
      h('td', { class: 'r num' }, ref?.price == null ? '—' : num(ref.price), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, ref?.rank != null ? `#${ref.rank} · skor ${ref.score}` : ref ? 'di luar universe' : '')),
      h('td', { class: 'r num' }, nowPrice == null ? '—' : num(nowPrice), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, nowSession ? dd(nowSession) : '')),
      h('td', { class: 'r' }, since),
      h('td', null, rankNow),
      h('td', { class: 'wrap' }, sigs)),
      h('tr', { class: 'wl-note' }, h('td', { colspan: '7' }, h('div', { class: 'wl-note-row' }, noteBox(it), removeBtn(it.code))))];
  });
  const heads = ['Saham · status data', 'Ditambahkan', 'Harga ref (saat ditambah)', 'Harga terbaru', 'Perubahan sejak ditambah', 'Rank & skor kini', 'Sinyal kini'];
  mount($('list'), h('div', { class: 'tw' }, h('table', { class: 'tbl' }, h('caption', { class: 'sr' }, 'Watchlist'),
    h('thead', null, h('tr', null, ...heads.map((k, i) => h('th', { scope: 'col', class: i >= 2 && i <= 4 ? 'r' : '' }, k)))), h('tbody', null, ...rows.flat()))));
}

/** @param {import('./watchlist-store.js').WatchItem} it */
function noteBox(it) {
  const ta = /** @type {HTMLTextAreaElement} */ (h('textarea', { class: 'note', rows: '2', maxlength: String(W.NOTE_MAX), 'aria-label': `Catatan ${it.code}`, placeholder: 'catatan…' }));
  ta.value = it.note;
  const msg = h('span', { class: 'note-msg', role: 'status' });
  let tmr = 0;
  const save = () => {
    const r = W.setNote(st, it.code, ta.value);
    if (r.ok) { it.note = ta.value; mount(msg, r.changed ? 'tersimpan' : ''); msg.className = 'note-msg up'; }
    else { mount(msg, 'GAGAL disimpan: ' + r.error); msg.className = 'note-msg down'; }
  };
  const flush = () => { clearTimeout(tmr); pending.delete(flush); save(); };
  ta.addEventListener('input', () => { clearTimeout(tmr); mount(msg, '…'); msg.className = 'note-msg muted'; pending.add(flush); tmr = window.setTimeout(flush, 400); });
  ta.addEventListener('blur', () => { if (pending.has(flush)) flush(); });
  return h('div', null, ta, msg);
}
/** unsaved note edits are written when the page is left (navigation, reload, tab close) — not lost to the debounce */
/** @type {Set<() => void>} */ const pending = new Set();
window.addEventListener('pagehide', () => { for (const f of [...pending]) f(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) for (const f of [...pending]) f(); });
/** two-step delete (no accidental loss of a note) @param {string} code */
function removeBtn(code) {
  return h('button', { class: 'btn', type: 'button', 'aria-label': `Hapus ${code} dari watchlist`, onclick: (/** @type {Event} */ e) => {
    const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; mount(b, 'Yakin?'); setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ''; mount(b, 'Hapus'); } }, 4000); return; }
    const r = W.remove(st, code);
    if (!r.ok) { mount(b, 'Gagal'); b.title = r.error; return; }
    live.delete(code); render();
  } }, 'Hapus');
}

// ---------------------------------------------------------------- import / export ---------------------------------
/** @param {string} name @param {string} text @param {string} type */
function download(name, text, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove();
}
function wireIo() {
  const msg = $('io-msg');
  $('exp').addEventListener('click', () => {
    const r = W.read(st); if (!r.ok) { mount(msg, r.error); return; }
    download(`watchlist-${new Date().toISOString().slice(0, 10)}.json`, W.exportJson(r.items), 'application/json'); mount(msg, `${r.items.length} saham diekspor.`);
  });
  $('imp-l').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('imp').click(); } });
  $('imp').addEventListener('change', async e => {
    const inp = /** @type {HTMLInputElement} */ (e.target), f = inp.files?.[0]; if (!f) return;
    const res = W.importJson(st, await f.text()); inp.value = '';
    mount(msg, res.ok ? `Impor: ${res.added} ditambahkan, ${res.skipped} dilewati (duplikat/tidak valid).` : 'Impor gagal: ' + res.error);
    if (res.ok) render();
  });
}

function renderHow() {
  mount($('how'),
    h('div', null, h('b', null, 'Penyimpanan: '), `browser ini saja (localStorage, origin ${location.host}). Tidak tersinkron ke perangkat/browser lain, dan server publik dan lokal (port berbeda) punya daftar terpisah. Pakai Ekspor/Impor JSON untuk memindahkan atau mencadangkan.`),
    h('div', null, h('b', null, 'Harga ref: '), 'harga yang tampil saat saham ditambahkan (harga screener bila di universe, selain itu harga penutupan harian), beserta sesinya, rank, dan skor saat itu.'),
    h('div', null, h('b', null, 'Perubahan sejak ditambah: '), 'harga terbaru ÷ harga ref − 1, harga mentah. Bukan return trading: tanpa biaya, tanpa dividen. Bila ada corporate action sejak ditambahkan, ditandai CA karena harga tidak sebanding. "MENUNGGU SESI BERIKUTNYA" berarti belum ada sesi baru — bukan 0 %.'),
    h('div', null, h('b', null, 'Rank & skor kini: '), 'nilai engine screener sesi terbaru (sama dengan Stock Opportunity). Histori rank per sesi tidak tersimpan di database, sehingga hanya "saat ditambah" vs "kini" yang bisa dibandingkan.'),
    h('div', null, h('b', null, 'Status data: '), 'OK · TERTINGGAL (data saham lebih lama dari sesi pasar) · TIDAK BERTRANSAKSI · TIDAK DITEMUKAN (kode tidak ada di database; tetap disimpan bersama catatannya) · GAGAL MEMUAT (server/jaringan).'));
}

boot();
