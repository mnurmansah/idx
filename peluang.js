// @ts-check
// Stock Opportunity V2 — the engine's full screener (screener_latest) with search, filters, sort and pagination.
// Reads /api/v2/opportunity (+ /api/v2/setups for lab context). Filters/sort only reorder or subset API rows; the score,
// rank, universe and signals are the engine's own values. All page state lives in the URL so Back restores it.
import { watchButton } from './watch-ui.js';
import { api, h, mount, $, num, spct, dir, dd, dt, regimeTag, isNA, loading, errorState, naState, renderNav, initTheme, urlState, cmpNullLast } from './v2.js';

/** @typedef {import('./types.js').OpportunityRow} Row */
initTheme();
renderNav($('nav'), 'peluang');

const PAGE = 50;
const st = urlState({ q: '', sek: '', ma20: '', ma200: '', rs26: '', setups: '', op: 'and', sort: '', dir: '', page: '1' });
/** @type {any} */ let O = null;
/** @type {Map<string, any>} */ let catalog = new Map();

/** column definitions: key → label, numeric?, value used for sorting (the API value as received) */
/** @type {{ key: string, label: string, num?: boolean, title?: string, val?: (r: Row) => (number|string|null), cell: (r: Row) => (Node|string) }[]} */
const COLS = [
  { key: 'w', label: '★', title: 'Watchlist (disimpan di browser ini)', cell: r => watchButton(r.code, () => ({ price: r.price, session: r.date, rank: r.rank, score: r.score, in_universe: true, source: 'screener_latest' }), { compact: true }) },
  { key: 'rank', label: '#', num: true, title: 'Rank dari engine (urutan default)', val: r => r.rank, cell: r => String(r.rank) },
  { key: 'code', label: 'Saham', val: r => r.code, cell: r => h('span', { class: 'stk' }, h('a', { href: detailHref(r.code), title: r.name ?? '' }, h('b', null, r.code)), h('span', { class: 'muted nm' }, r.name ?? '')) },
  { key: 'score', label: 'Skor', num: true, title: 'Skor komposit 0–100 dari engine (bukan probabilitas)', val: r => r.score, cell: r => h('span', { class: 'score' }, r.score == null ? '—' : String(r.score)) },
  { key: 'sector', label: 'Sektor', val: r => r.sector, cell: r => r.sector ? h('span', { class: 'muted' }, r.sector) : h('span', { class: 'muted', title: 'sektor tidak ada di ref_stock_profile' }, '—') },
  { key: 'price', label: 'Harga', num: true, val: r => r.price, cell: r => num(r.price) },
  { key: 'chg1', label: '1H', num: true, title: 'Perubahan 1 sesi (%)', val: r => r.chg1, cell: r => h('span', { class: dir(r.chg1) }, spct(r.chg1)) },
  { key: 'chg20', label: '20H', num: true, title: 'Perubahan 20 sesi (%)', val: r => r.chg20, cell: r => h('span', { class: dir(r.chg20) }, spct(r.chg20)) },
  { key: 'rs', label: 'RS 60h', num: true, title: 'Relative strength vs JKSE 60 hari (engine)', val: r => r.rs_jkse_60, cell: r => h('span', { class: dir(r.rs_jkse_60) }, num(r.rs_jkse_60, 1)) },
  { key: 'ma', label: 'MA20/200', title: 'Close di atas (▲) / di bawah (▼) MA20 dan MA200', cell: r => h('span', { class: 'num' }, h('span', { class: r.above_ma20 ? 'up' : 'down' }, r.above_ma20 == null ? '·' : r.above_ma20 ? '▲' : '▼'), ' ', h('span', { class: r.above_ma200 ? 'up' : 'down' }, r.above_ma200 == null ? '·' : r.above_ma200 ? '▲' : '▼')) },
  { key: 'av', label: 'Nilai rata² 20h', num: true, val: r => r.avg_value_bn, cell: r => r.avg_value_bn == null ? '—' : 'Rp' + num(r.avg_value_bn, 1) + ' M' },
  { key: 'vr', label: 'Value ratio', num: true, title: 'Nilai hari ini ÷ rata-rata 20 hari', val: r => r.value_ratio, cell: r => r.value_ratio == null ? '—' : num(r.value_ratio, 2) + '×' },
  { key: 'rsi', label: 'RSI14', num: true, val: r => r.rsi14, cell: r => num(r.rsi14, 0) },
  { key: 'atr', label: 'ATR %', num: true, val: r => r.atr_pct, cell: r => num(r.atr_pct, 1) },
  { key: 'sig', label: 'Setup (sinyal)', cell: r => r.signals.length ? h('span', { class: 'chips' }, ...r.signals.map(s => h('span', { class: 'chip' + (sel().includes(s) ? ' on' : ''), title: catalog.get(s)?.name ?? s }, s))) : h('span', { class: 'muted' }, '—') },
  { key: 'rs26', label: 'RS26', title: 'Alert RS26 sesi ini — informational only', val: r => (r.rs26 ? 1 : 0), cell: r => (r.rs26 ? h('span', { class: 'tag info' }, 'RS26') : '') },
];
const sel = () => st.get('setups').split(',').filter(Boolean);
const detailHref = (/** @type {string} */ c) => './saham.html?s=' + encodeURIComponent(c) + '&from=' + encodeURIComponent(st.href());

// ---------------------------------------------------------------- data ------------------------------------------
async function load() {
  loading($('list'), 10); loading($('meta'), 3);
  try { O = await api('/api/v2/opportunity?limit=2000'); }
  catch (e) { errorState($('list'), e, load); errorState($('meta'), e); mount($('head'), h('span', { class: 'down' }, 'Data screener tidak dapat dimuat.')); return; }
  if (!O.session || !O.data) { naState($('list'), 'NOT AVAILABLE', 'screener_latest kosong — engine screener belum pernah menulis hasil.'); return; }
  catalog = new Map(O.meta.signal_catalog.map((/** @type {any} */ s) => [s.signal, s]));
  renderHead(); renderMeta(); controls(); draw();
}

/** rows after filters (order still = engine rank) */
function filtered() {
  const q = st.get('q').trim().toUpperCase(), sek = st.get('sek'), ma20 = st.get('ma20'), ma200 = st.get('ma200'), rs26 = st.get('rs26') === '1';
  const want = sel(), and = st.get('op') !== 'or';
  return /** @type {Row[]} */ (O.data).filter(r =>
    (!q || r.code.includes(q) || (r.name ?? '').toUpperCase().includes(q)) &&
    (!sek || (sek === '__none' ? !r.sector : r.sector === sek)) &&
    (ma20 === '' || String(r.above_ma20) === ma20) &&
    (ma200 === '' || String(r.above_ma200) === ma200) &&
    (!rs26 || r.rs26) &&
    (!want.length || (and ? want.every(s => r.signals.includes(s)) : want.some(s => r.signals.includes(s)))));
}

// ---------------------------------------------------------------- render ----------------------------------------
function renderHead() {
  const m = O.meta, run = m.pipeline_run;
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi screener'), h('span', { class: 'v big num' }, dd(O.session))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Universe'), h('span', { class: 'v num', title: m.universe.rule }, `${num(m.universe.n)} saham`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Regime pasar'), regimeTag(O.market_regime)),
    h('div', { class: 'fresh' },
      h('span', null, h('span', { class: 'dot ' + (m.state === 'OK' ? 'ok' : 'warn') }), m.state === 'OK' ? `sesi pasar terbaru ${dd(m.market_session)}` : `TERTINGGAL: pasar sudah ${dd(m.market_session)}`),
      h('span', null, h('span', { class: 'dot ' + (run ? 'ok' : 'warn') }), run ? `ditulis pipeline #${run.run_id} · ${dt(run.finished_at)}` : 'run penulis tidak ditemukan di update_runs')));
  if (m.state === 'STALE') mount($('banner'), h('div', { class: 'banner warn', role: 'status' }, `Data screener masih sesi ${dd(O.session)}, sedangkan data pasar sudah ${dd(m.market_session)}. Engine screener belum berjalan untuk sesi terbaru — angka di bawah adalah sesi ${dd(O.session)}.`));
}

function controls() {
  const q = /** @type {HTMLInputElement} */ ($('f-q')), sek = /** @type {HTMLSelectElement} */ ($('f-sek')), ma20 = /** @type {HTMLSelectElement} */ ($('f-ma20')),
    ma200 = /** @type {HTMLSelectElement} */ ($('f-ma200')), rs26 = /** @type {HTMLInputElement} */ ($('f-rs26'));
  const inUni = new Set(O.data.map((/** @type {Row} */ r) => r.sector));
  for (const s of O.sectors) if (inUni.has(s)) sek.append(h('option', { value: s }, s));
  if (inUni.has(null)) sek.append(h('option', { value: '__none' }, '(tanpa data sektor)'));
  q.value = st.get('q'); sek.value = st.get('sek'); ma20.value = st.get('ma20'); ma200.value = st.get('ma200'); rs26.checked = st.get('rs26') === '1';
  let tq = 0;
  q.addEventListener('input', () => { clearTimeout(tq); tq = window.setTimeout(() => { st.set({ q: q.value.trim(), page: '1' }); draw(); }, 150); });
  sek.addEventListener('change', () => { st.set({ sek: sek.value, page: '1' }); draw(); });
  ma20.addEventListener('change', () => { st.set({ ma20: ma20.value, page: '1' }); draw(); });
  ma200.addEventListener('change', () => { st.set({ ma200: ma200.value, page: '1' }); draw(); });
  rs26.addEventListener('change', () => { st.set({ rs26: rs26.checked ? '1' : '', page: '1' }); draw(); });
  $('f-reset').addEventListener('click', () => { st.set({ q: '', sek: '', ma20: '', ma200: '', rs26: '', setups: '', op: 'and', page: '1' }); q.value = ''; sek.value = ''; ma20.value = ''; ma200.value = ''; rs26.checked = false; draw(); });
  document.addEventListener('keydown', e => { if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement)) { e.preventDefault(); q.focus(); } });
}

/** setup chips with counts within the universe, plus the AND/OR switch */
function drawSetups() {
  const counts = new Map(); for (const r of O.data) for (const s of r.signals) counts.set(s, (counts.get(s) || 0) + 1);
  const want = sel(), op = st.get('op');
  mount($('f-op'), ...[['and', 'SEMUA (AND)'], ['or', 'SALAH SATU (OR)']].map(([k, l]) =>
    h('button', { type: 'button', role: 'radio', class: 'btn', 'aria-checked': String(op === k), 'aria-pressed': String(op === k), onclick: () => { st.set({ op: k, page: '1' }); draw(); } }, l)));
  const groups = new Map(); for (const c of catalog.values()) { const g = c.group ?? 'Lain'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  mount($('f-setups'), ...[...groups].map(([g, list]) => h('div', { class: 'sgrp' }, h('span', { class: 'sg-t' }, g),
    ...list.map((/** @type {any} */ c) => {
      const on = want.includes(c.signal), n = counts.get(c.signal) || 0;
      return h('button', { type: 'button', class: 'sbtn' + (on ? ' on' : ''), 'aria-pressed': String(on), disabled: !n && !on, title: `${c.name}\n${c.desc ?? ''}\nLab: ${c.lab_verdict ?? 'belum diuji lab'}${c.lab_n ? ` (n=${num(c.lab_n)})` : ''}`,
        onclick: () => { const nx = on ? want.filter(x => x !== c.signal) : [...want, c.signal]; st.set({ setups: nx.join(','), page: '1' }); draw(); } },
        h('b', null, c.signal), h('span', { class: 'num muted' }, ` ${n}`), c.lab_verdict ? h('span', { class: 'lv ' + (c.lab_verdict === 'di atas pasar' ? 'up' : c.lab_verdict === 'di bawah pasar' ? 'down' : 'muted') }, ' ●') : null);
    }))));
  mount($('f-setup-note'), 'Angka = jumlah saham di universe sesi ini yang memenuhi sinyal (satu saham bisa memenuhi beberapa sinyal). ● hijau/merah/abu = verdict Validation Lab "di atas / di bawah / setara pasar" (historis, panel s/d ',
    dd(O.meta.lab.panel_to), ', tanpa biaya, bukan walk-forward). Tanpa ● = belum diuji lab. ',
    want.length > 1 ? h('b', null, st.get('op') === 'or' ? `Menampilkan saham dengan SALAH SATU dari ${want.length} setup terpilih.` : `Menampilkan saham yang memenuhi SEMUA ${want.length} setup terpilih.`) : '');
}

function draw() {
  drawSetups();
  const rows = filtered(), total = O.data.length;
  const sk = st.get('sort'), col = COLS.find(c => c.key === sk && c.val), d = /** @type {1|-1} */ (st.get('dir') === 'asc' ? 1 : -1);
  const sorted = col ? [...rows].sort((a, b) => cmpNullLast(col.val?.(a), col.val?.(b), d) || a.rank - b.rank) : rows; // default: engine rank (API order)
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  let page = Math.min(Math.max(1, Number(st.get('page')) || 1), pages); if (String(page) !== st.get('page')) st.set({ page: String(page) });
  const view = sorted.slice((page - 1) * PAGE, page * PAGE);
  mount($('count'), h('b', null, num(rows.length)), ` dari ${num(total)} saham universe`, rows.length !== total ? ' (terfilter)' : '');
  mount($('sortinfo'), col ? h('span', { class: 'tag warn' }, `diurutkan: ${col.label} ${d > 0 ? '▲' : '▼'} — bukan urutan engine `, h('button', { type: 'button', class: 'linkbtn', onclick: () => { st.set({ sort: '', dir: '', page: '1' }); draw(); } }, 'reset')) : h('span', { class: 'tag' }, 'urutan: rank engine'));
  // table
  const thead = h('thead', null, h('tr', null, ...COLS.map(c => {
    const active = col && c.key === col.key;
    const label = c.val ? h('button', { type: 'button', title: c.title ?? null, onclick: () => {
      // rank: default view = rank ascending; clicking toggles to descending and back to the default
      const nd = active ? (d > 0 ? 'desc' : 'asc') : c.key === 'rank' ? 'desc' : (c.num ? 'desc' : 'asc');
      if (c.key === 'rank' && nd === 'asc') st.set({ sort: '', dir: '', page: '1' }); else st.set({ sort: c.key, dir: nd, page: '1' });
      draw();
    } }, c.label) : h('span', { title: c.title ?? null }, c.label);
    return h('th', { class: c.num ? 'r' : '', scope: 'col', 'aria-sort': c.val ? (active ? (d > 0 ? 'ascending' : 'descending') : (!col && c.key === 'rank' ? 'ascending' : 'none')) : null }, label);
  })));
  const tbody = h('tbody', null, ...(view.length ? view.map(r => h('tr', null, ...COLS.map(c => h('td', { class: (c.num ? 'r num' : '') + (c.key === 'sig' ? ' wrap' : '') }, c.cell(r)))))
    : [h('tr', null, h('td', { colspan: String(COLS.length) }, h('div', { class: 'state' }, h('span', null, 'Tidak ada saham yang cocok dengan kombinasi filter ini.'),
      h('button', { class: 'btn', type: 'button', onclick: () => $('f-reset').click() }, 'Reset filter'))))]));
  mount($('list'), h('div', { class: 'tw' }, h('table', { class: 'tbl' }, h('caption', { class: 'sr' }, `Stock Opportunity sesi ${O.session}`), thead, tbody)));
  // pager
  const go = (/** @type {number} */ p) => { st.set({ page: String(p) }); draw(); $('t-list').scrollIntoView({ block: 'start' }); };
  mount($('pager'), pages <= 1 ? h('span', { class: 'muted' }, rows.length ? `Semua ${num(rows.length)} baris ditampilkan.` : '') : h('nav', { class: 'pg', 'aria-label': 'Halaman' },
    h('button', { class: 'btn', type: 'button', disabled: page <= 1, onclick: () => go(page - 1) }, '‹ Sebelumnya'),
    h('span', { class: 'num' }, `Halaman ${page} / ${pages} · baris ${num((page - 1) * PAGE + 1)}–${num(Math.min(page * PAGE, sorted.length))}`),
    h('button', { class: 'btn', type: 'button', disabled: page >= pages, onclick: () => go(page + 1) }, 'Berikutnya ›')));
}

function renderMeta() {
  const m = O.meta, run = m.pipeline_run;
  const ln = (/** @type {string} */ k, /** @type {(Node|string)[]} */ ...v) => h('div', { class: 'ln' }, h('span', { class: 'muted' }, k), h('span', { style: { textAlign: 'right' } }, ...v));
  mount($('meta'),
    ln('Sumber', 'screener_latest ← scripts/engine/screener.mjs'),
    ln('Sesi data', dd(O.session), ' · sesi pasar terbaru ', dd(m.market_session), ' · status ', h('b', { class: m.state === 'OK' ? 'up' : 'warn' }, m.state)),
    ln('Run pipeline', run ? `#${run.run_id} (${run.run_status}) selesai ${dt(run.finished_at)}` : '—'),
    ln('Universe', `${num(m.universe.n)} saham — ${m.universe.rule}`),
    ln('Skor', `${m.score.range}: ${m.score.components}.`),
    h('div', { class: 'banner info' }, m.score.note.toUpperCase()),
    ln('Bukti setup (Validation Lab)', `panel ${dd(m.lab.panel_from)} → ${dd(m.lab.panel_to)} · dihitung ${dt(m.lab.computed_at)} · jadwal ${m.lab.schedule}`),
    ln('Histori ranking', h('span', { class: 'muted' }, isNA(m.history) ? m.history.reason : '')),
    ln('RS26', h('span', { class: 'muted' }, 'informational only — tidak memengaruhi rank/skor')));
}

load();
