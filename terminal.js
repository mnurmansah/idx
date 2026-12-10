// @ts-check
// Terminal V2 — intraday multi-panel view (LOCAL mode only). Reads /api/v2/local/terminal/* (recorder data from the
// Ajaib terminal, personal use) + /api/v2/market (EOD). Formats only: every number comes from the API.
import { api, h, mount, $, num, spct, rp, dir, dd, isNA, loading, errorState, naState, emptyState, table, lineChart, initTheme, setTheme, cssVar } from './v2.js';

/** @type {any} */ const LWC = /** @type {any} */ (window).LightweightCharts;
initTheme();

const qs = new URLSearchParams(location.search);
let code = (qs.get('s') || 'BBCA').toUpperCase();
let tf = Number(qs.get('tf')) || 5;
const date = qs.get('date') || '';
let tapeTier = 'any', win = 5, moverTab = 'gainers', paused = false;
/** @type {any} */ let M = null;
/** @type {any} */ let S = null;
/** @type {any} */ let chart = null;
const ovl = { vwap: true, twap: true, poc: true, va: true };
const REFRESH_MS = 15e3;
const WIB = 7 * 3600;

const dq = date ? '&date=' + encodeURIComponent(date) : '';
const lot = (/** @type {number|null|undefined} */ v) => (v == null ? '—' : v >= 1e6 ? num(v / 1e6, 2) + ' jt' : v >= 1e4 ? num(v / 1e3, 1) + ' rb' : num(v));
const rpS = (/** @type {number|null|undefined} */ v) => (v == null ? '—' : Math.abs(v) >= 1e12 ? 'Rp' + num(v / 1e12, 2) + ' T' : Math.abs(v) >= 1e9 ? 'Rp' + num(v / 1e9, 1) + ' M' : Math.abs(v) >= 1e6 ? 'Rp' + num(v / 1e6, 0) + ' jt' : 'Rp' + num(v));
const sgnRp = (/** @type {number} */ v) => h('span', { class: 'num ' + dir(v) }, (v > 0 ? '+' : v < 0 ? '−' : '') + rpS(Math.abs(v)));
const pick = (/** @type {string} */ c) => h('button', { type: 'button', class: 'tk', onclick: () => select(c), title: 'Tampilkan ' + c }, c);
const bar = (/** @type {number} */ pct, /** @type {string} */ cls) => h('span', { class: 'mbar' }, h('i', { class: cls, style: { width: Math.max(0, Math.min(100, pct)) + '%' } }));

// ---------------------------------------------------------------- controls --------------------------------------
function controls() {
  const inp = /** @type {HTMLInputElement} */ ($('code')); inp.value = code;
  $('pick').addEventListener('submit', e => { e.preventDefault(); const c = inp.value.trim().toUpperCase(); if (/^[A-Z0-9-]{2,10}$/.test(c)) select(c); });
  document.addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== inp) { e.preventDefault(); inp.select(); } });
  const tfs = $('tfs');
  const drawTf = () => mount(tfs, ...[1, 5, 15, 30, 60].map(t => h('button', { type: 'button', class: 'btn', 'aria-pressed': String(t === tf), onclick: () => { tf = t; drawTf(); syncUrl(); loadStock(); } }, t + 'm')));
  drawTf();
  const tp = $('tapef');
  const drawTape = () => mount(tp, ...[['any', 'Semua'], ['notable', '≥100 jt'], ['big', '≥500 jt'], ['huge', '≥1 M']].map(([k, l]) => h('button', { type: 'button', class: 'btn', 'aria-pressed': String(k === tapeTier), onclick: () => { tapeTier = k; drawTape(); loadMarket(); } }, l)));
  drawTape();
  $('win').addEventListener('change', e => { win = Number(/** @type {HTMLSelectElement} */ (e.target).value); loadMarket(); });
  const tabs = $('mtabs');
  const drawTabs = () => mount(tabs, ...[['gainers', 'Gainers'], ['losers', 'Losers'], ['value', 'Value'], ['freq', 'Freq']].map(([k, l]) => h('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(k === moverTab), onclick: () => { moverTab = k; drawTabs(); if (M) renderMovers(); } }, l)));
  drawTabs();
  const o = $('ovl');
  mount(o, ...[['vwap', 'VWAP'], ['twap', 'TWAP'], ['poc', 'POC'], ['va', 'Value area']].map(([k, l]) => {
    const cb = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', id: 'o-' + k }));
    cb.checked = /** @type {any} */ (ovl)[k]; cb.addEventListener('change', () => { /** @type {any} */ (ovl)[k] = cb.checked; if (S) renderChart(); });
    return h('label', { for: 'o-' + k }, cb, l);
  }));
  const pb = $('pause');
  pb.addEventListener('click', () => { paused = !paused; pb.setAttribute('aria-pressed', String(paused)); mount(pb, paused ? 'Lanjut refresh' : 'Jeda refresh'); });
  $('theme').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));
  document.addEventListener('v2-theme', () => { if (S) renderChart(); });
}
function syncUrl() { const u = new URL(location.href); u.searchParams.set('s', code); u.searchParams.set('tf', String(tf)); history.replaceState(null, '', u); }
/** @param {string} c */
function select(c) { code = c; /** @type {HTMLInputElement} */ ($('code')).value = c; syncUrl(); ['p-book', 'p-power', 'p-dbp'].forEach(id => loading($(id), 6)); loadStock(true); }

// ---------------------------------------------------------------- market-wide -----------------------------------
async function loadMarket() {
  try { M = await api(`/api/v2/local/terminal/market?window=${win}&tape=${tapeTier}&limit=80${dq}`); }
  catch (e) { ['p-movers', 'p-tape', 'p-agg'].forEach(id => errorState($(id), e, loadMarket)); return; }
  if (isNA(M)) { ['p-movers', 'p-tape', 'p-agg'].forEach(id => naState($(id), 'NOT AVAILABLE', M.reason)); return; }
  renderMovers(); renderTape(); renderAgg(); renderLive(); renderMetrics();
}
/** @type {any} */ let EOD = null;
async function loadEod() { try { EOD = await api('/api/v2/market?days=30'); } catch { EOD = null; } renderMetrics(); }

function renderLive() {
  const cap = M.capture;
  mount($('live'), h('span', { class: 'dot ' + (M.live ? 'ok' : 'warn') }), M.live ? `LIVE · ${M.as_of}` : `Sesi ${dd(M.date)} · terakhir ${M.as_of}`,
    cap && !isNA(cap) ? h('span', { class: 'muted' }, ` · rekaman ${cap.status}${cap.gap_minutes ? `, gap ${cap.gap_minutes} mnt` : ''}`) : '');
}

function metric(/** @type {string} */ k, /** @type {(Node|string)[]} */ v, /** @type {(Node|string|null)[]} */ sub = []) {
  return h('div', { class: 'met' }, h('span', { class: 'k' }, k), h('div', { class: 'v' }, ...v), h('div', { class: 's' }, ...sub));
}
function renderMetrics() {
  const host = $('p-metrics'), kids = [];
  const ih = EOD?.ihsg;
  kids.push(metric('IHSG (EOD ' + dd(EOD?.session) + ')', ih ? [h('span', { class: 'num big' }, num(ih.close, 2)), ' ', h('span', { class: 'num ' + dir(ih.chg_pct) }, spct(ih.chg_pct, 2))] : ['—'],
    ih ? [h('span', { class: 'muted' }, `SMA50 ${num(ih.sma50)} · SMA200 ${num(ih.sma200)} · ${EOD.regime.value}`)] : []));
  if (M && !isNA(M)) {
    const t = M.totals;
    kids.push(metric('Nilai terekam hari ini', [h('span', { class: 'num big' }, rpS(t.value))], [h('span', { class: 'muted' }, `${num(t.freq)} transaksi · ${num(t.stocks)} saham`)]));
    const n = t.up + t.down + t.flat;
    kids.push(metric('Breadth (live)', [h('span', { class: 'num up' }, '● ' + num(t.up)), '  ', h('span', { class: 'num down' }, '● ' + num(t.down))],
      [h('span', { class: 'stack sm', style: { width: '100%' } }, h('i', { style: { width: 100 * t.up / n + '%', background: 'var(--up)' } }), h('i', { style: { width: 100 * t.flat / n + '%', background: 'var(--neutral-bar)' } }), h('i', { style: { width: 100 * t.down / n + '%', background: 'var(--down)' } })), h('span', { class: 'muted' }, `${num(t.flat)} tidak berubah`)]));
  }
  if (EOD?.breadth) {
    const b = EOD.breadth;
    kids.push(metric('Breadth MA (EOD)', [h('span', { class: 'num' }, `>MA20 ${num(b.pct_above_ma20, 0)}%`)], [h('span', { class: 'muted' }, `>MA50 ${typeof b.pct_above_ma50 === 'number' ? num(b.pct_above_ma50, 0) + '%' : '—'} · >MA200 ${num(b.pct_above_ma200, 0)}%`)]));
  }
  kids.push(metric('Board RG / NG / TN', [h('span', { class: 'na' }, 'NOT AVAILABLE')], [h('span', { class: 'muted' }, 'recorder hanya pasar reguler')]));
  kids.push(metric('Fear & Greed', [h('span', { class: 'na' }, 'NOT AVAILABLE')], [h('span', { class: 'muted' }, 'belum ada sumber/definisi tervalidasi')]));
  kids.push(metric('Volatilitas', [h('span', { class: 'na' }, 'NOT AVAILABLE')], [h('span', { class: 'muted' }, 'indeks volatilitas IDX tidak ada di DB')]));
  mount(host, ...kids);
}

function renderMovers() {
  const minV = 50e6;
  let rows = M.movers.filter((/** @type {any} */ r) => r.value >= minV);
  if (moverTab === 'gainers') rows = rows.filter((/** @type {any} */ r) => r.chg_pct > 0).sort((/** @type {any} */ a, /** @type {any} */ b) => b.chg_pct - a.chg_pct);
  else if (moverTab === 'losers') rows = rows.filter((/** @type {any} */ r) => r.chg_pct < 0).sort((/** @type {any} */ a, /** @type {any} */ b) => a.chg_pct - b.chg_pct);
  else if (moverTab === 'value') rows = rows.sort((/** @type {any} */ a, /** @type {any} */ b) => b.value - a.value);
  else rows = rows.sort((/** @type {any} */ a, /** @type {any} */ b) => b.freq - a.freq);
  rows = rows.slice(0, 40);
  if (!rows.length) { emptyState($('p-movers'), 'Tidak ada saham.'); return; }
  mount($('p-movers'), h('table', { class: 'tt' },
    h('thead', null, h('tr', null, h('th', null, 'Ticker'), h('th', { class: 'r' }, 'Price'), h('th', { class: 'r' }, 'Chg'), h('th', { class: 'r' }, 'Value'), h('th', { class: 'r' }, 'Freq'))),
    h('tbody', null, ...rows.map((/** @type {any} */ r) => h('tr', { class: r.code === code ? 'sel' : '' }, h('td', null, pick(r.code)), h('td', { class: 'r num' }, num(r.last)),
      h('td', { class: 'r num ' + dir(r.chg_pct) }, (r.chg_pct > 0 ? '▲ ' : r.chg_pct < 0 ? '▼ ' : '') + spct(r.chg_pct, 2)), h('td', { class: 'r num' }, rpS(r.value)), h('td', { class: 'r num' }, lot(r.freq)))))),
    h('div', { class: 'tp-note' }, 'Hanya saham dengan nilai ≥ Rp50 jt hari ini.'));
}

function renderTape() {
  mount($('src-tape'), `${M.tape.length} print terakhir`);
  if (!M.tape.length) { emptyState($('p-tape'), 'Tidak ada print untuk filter ini.'); return; }
  mount($('p-tape'), h('table', { class: 'tt' },
    h('thead', null, h('tr', null, ...['Time', 'Stock', 'Side', 'Price', 'Chg', 'Lots', 'Value', 'Size'].map((k, i) => h('th', { class: i > 2 ? 'r' : '' }, k)))),
    h('tbody', null, ...M.tape.map((/** @type {any} */ t) => h('tr', { class: t.size ? 'sz-' + t.size : '' },
      h('td', { class: 'num muted' }, t.time), h('td', null, pick(t.code)), h('td', null, h('span', { class: 'side ' + (t.side === 'BUY' ? 'b' : 's') }, t.side === 'BUY' ? 'B' : 'S')),
      h('td', { class: 'r num ' + dir(t.chg_pct) }, num(t.price)), h('td', { class: 'r num ' + dir(t.chg_pct) }, spct(t.chg_pct, 2)), h('td', { class: 'r num' }, num(t.lot)),
      h('td', { class: 'r num' }, rpS(t.value)), h('td', { class: 'r' }, t.size ? h('span', { class: 'tag ' + (t.size === 'huge' ? 'down' : t.size === 'big' ? 'warn' : 'info') }, t.size) : ''))))));
}

function renderAgg() {
  const rows = M.aggressors.filter((/** @type {any} */ r) => r.value >= 10e6).sort((/** @type {any} */ a, /** @type {any} */ b) => Math.abs(b.net_value) - Math.abs(a.net_value)).slice(0, 60);
  if (!rows.length) { emptyState($('p-agg'), `Tidak ada transaksi ≥ Rp10 jt dalam ${M.window_min} menit terakhir sesi terekam.`); return; }
  table($('p-agg'), {
    rows, sortKey: 'net', sortDir: -1, caption: 'Agresor per saham dalam jendela waktu',
    columns: [
      { key: 'code', label: 'Stock', sort: r => r.code, cell: r => pick(r.code) },
      { key: 'last', label: 'Last', num: true, sort: r => r.last, cell: r => num(r.last) },
      { key: 'chg', label: 'Chg', num: true, sort: r => r.chg_pct, cell: r => h('span', { class: dir(r.chg_pct) }, spct(r.chg_pct, 2)) },
      { key: 'net', label: 'Net aggressor', num: true, sort: r => r.net_value, cell: r => sgnRp(r.net_value) },
      { key: 'bs', label: 'Buy share', num: true, sort: r => r.buy_share_pct, cell: r => h('span', { class: 'bsh' }, bar(r.buy_share_pct ?? 0, r.buy_share_pct >= 50 ? 'up' : 'down'), num(r.buy_share_pct, 0) + '%') },
      { key: 'val', label: 'Value', num: true, sort: r => r.value, cell: r => rpS(r.value) },
      { key: 'rv', label: 'Rel. akt.', num: true, sort: r => r.rel_activity, cell: r => h('span', { class: r.rel_activity >= 2 ? 'warn' : '' }, r.rel_activity == null ? '—' : num(r.rel_activity, 1) + '×') },
    ],
  });
}

// ---------------------------------------------------------------- one stock -------------------------------------
async function loadStock(fresh = false) {
  ['chart-code', 'book-code'].forEach(id => mount($(id), code));
  try { S = await api(`/api/v2/local/terminal/stock/${encodeURIComponent(code)}?tf=${tf}${dq}`); }
  catch (e) { S = null; ['p-book', 'p-power', 'p-dbp'].forEach(id => errorState($(id), e)); errorState($('chart'), e); chart = null; return; }
  if (isNA(S)) { ['p-book', 'p-power', 'p-dbp'].forEach(id => naState($(id), 'NOT AVAILABLE', S.reason)); naState($('chart'), 'NOT AVAILABLE', S.reason); chart = null; return; }
  renderBook(); renderPower(); renderDbp(); renderChart(fresh);
  if (M) renderMovers();
}

function renderBook() {
  const ob = S.orderbook, sm = S.summary;
  const stat = (/** @type {string} */ k, /** @type {Node|string} */ v) => h('div', { class: 'bst' }, h('span', { class: 'muted' }, k), typeof v === 'string' ? h('span', { class: 'num' }, v) : v);
  const pc = (/** @type {number|null|undefined} */ p) => h('span', { class: 'num ' + (p == null || !sm?.prev ? '' : dir(p - sm.prev)) }, num(p));
  const head = h('div', { class: 'bhead' },
    h('div', { class: 'blast' }, h('span', { class: 'num big ' + dir(sm?.chg_pct) }, num(sm?.last)), h('span', { class: 'num ' + dir(sm?.chg_pct) }, sm ? spct(sm.chg_pct, 2) : '')),
    h('div', { class: 'bgrid' },
      stat('Prev', num(sm?.prev ?? (isNA(ob) ? null : ob.prev))), stat('Open', pc(sm?.open)), stat('Lot', lot(sm?.lot)),
      stat('VWAP', num(sm?.vwap, 1)), stat('High', pc(sm?.high)), stat('Value', rpS(sm?.value)),
      stat('TWAP', num(sm?.twap, 1)), stat('Low', pc(sm?.low)), stat('Freq', num(sm?.freq)),
      stat('ARB', isNA(ob) ? '—' : num(ob.arb)), stat('ARA', isNA(ob) ? '—' : num(ob.ara)), stat('POC', num(S.done_by_price.poc))));
  if (isNA(ob)) { mount($('p-book'), head, h('div', { class: 'state' }, h('span', { class: 'na' }, 'ORDER BOOK TIDAK TEREKAM'), h('span', null, ob.reason))); mount($('src-book'), ''); return; }
  mount($('src-book'), `snapshot ${ob.as_of}` + (ob.age_s > 120 ? ` (${Math.round(ob.age_s / 60)} mnt lalu)` : ''));
  const n = Math.max(ob.bids.length, ob.offers.length), mx = Math.max(1, ...ob.bids.map((/** @type {any} */ b) => b.lot), ...ob.offers.map((/** @type {any} */ o) => o.lot));
  const rows = [];
  for (let i = 0; i < n; i++) {
    const b = ob.bids[i], o = ob.offers[i];
    rows.push(h('tr', null,
      h('td', { class: 'r num muted' }, b?.freq == null ? (b ? '·' : '') : num(b.freq)),
      h('td', { class: 'r num depth bid', style: { '--w': (b ? 100 * b.lot / mx : 0) + '%' } }, b ? num(b.lot) : ''),
      h('td', { class: 'r num up' }, b ? num(b.price) : ''),
      h('td', { class: 'num down' }, o ? num(o.price) : ''),
      h('td', { class: 'num depth off', style: { '--w': (o ? 100 * o.lot / mx : 0) + '%' } }, o ? num(o.lot) : ''),
      h('td', { class: 'num muted' }, o?.freq == null ? (o ? '·' : '') : num(o.freq))));
  }
  const tb = ob.total_bid_lot || 0, to = ob.total_offer_lot || 0, bp = tb + to ? 100 * tb / (tb + to) : 50;
  mount($('p-book'), head,
    h('table', { class: 'tt book' }, h('thead', null, h('tr', null, h('th', { class: 'r' }, '#'), h('th', { class: 'r' }, 'Lots'), h('th', { class: 'r' }, 'Bid'), h('th', null, 'Offer'), h('th', null, 'Lots'), h('th', null, '#'))),
      h('tbody', null, ...rows),
      h('tfoot', null, h('tr', null, h('td', { class: 'r num' }, num(ob.total_bid_freq)), h('td', { class: 'r num' }, num(tb)), h('td', { colspan: '2', class: 'c muted' }, 'TOTAL'), h('td', { class: 'num' }, num(to)), h('td', { class: 'num' }, num(ob.total_offer_freq))))),
    h('div', { class: 'stack sm', title: 'Total lot bid vs offer di 10 level' }, h('i', { style: { width: bp + '%', background: 'var(--up)' } }), h('i', { style: { width: 100 - bp + '%', background: 'var(--down)' } })),
    h('div', { class: 'ln sm' }, h('span', { class: 'up num' }, num(bp, 0) + '% bid'), h('span', { class: 'down num' }, num(100 - bp, 0) + '% offer')),
    h('div', { class: 'tp-note' }, '· = level tanpa frekuensi (antrean pra-pembukaan/ARA/ARB). ', ob.note));
}

function renderPower() {
  const p = S.power;
  if (p.buy_pct == null) { emptyState($('p-power'), 'Belum ada transaksi terekam.'); return; }
  const host = h('div');
  mount($('p-power'),
    h('div', { class: 'ln' }, h('span', { class: 'up' }, `Buy ${num(p.buy_pct, 0)}%`), h('span', { class: 'num ' + dir(p.net_lot) }, `Net ${p.net_lot > 0 ? 'buy' : 'sell'} ${num(Math.abs(p.net_lot))} lot`), h('span', { class: 'down' }, `Sell ${num(100 - p.buy_pct, 0)}%`)),
    h('div', { class: 'stack sm' }, h('i', { style: { width: p.buy_pct + '%', background: 'var(--up)' } }), h('i', { style: { width: 100 - p.buy_pct + '%', background: 'var(--down)' } })),
    host,
    h('div', { class: 'ln sm' }, h('span', null, h('span', { class: 'muted' }, 'Buy '), h('b', { class: 'num up' }, num(p.buy_lot)), ' lot'), h('span', null, h('span', { class: 'muted' }, 'Sell '), h('b', { class: 'num down' }, num(p.sell_lot)), ' lot')),
    h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: 'var(--up)' } }), 'kumulatif lot beli agresif'), h('span', null, h('i', { style: { background: 'var(--down)' } }), 'kumulatif lot jual agresif')));
  const ser = p.series, hm = (/** @type {number} */ t) => new Date(t + WIB * 1000).toISOString().slice(11, 16);
  lineChart(host, { height: 130, ariaLabel: 'Kumulatif lot beli dan jual agresif sepanjang sesi', yFmt: v => lot(v),
    series: [{ values: ser.map((/** @type {any} */ x) => x.buy), cls: 'line-up', label: 'Buy' }, { values: ser.map((/** @type {any} */ x) => x.sell), cls: 'line-down', label: 'Sell' }],
    xLabels: ser.map((/** @type {any} */ x) => hm(x.t)) });
}

function renderDbp() {
  const D = S.done_by_price, rows = D.rows;
  if (!rows.length) { emptyState($('p-dbp'), 'Belum ada transaksi terekam.'); return; }
  const mx = Math.max(...rows.map((/** @type {any} */ r) => r.lot)), last = S.summary?.last, vw = S.summary?.vwap, va = D.value_area;
  const vwRow = vw == null ? null : rows.reduce((/** @type {any} */ a, /** @type {any} */ r) => (Math.abs(r.price - vw) < Math.abs(a.price - vw) ? r : a), rows[0]).price;
  mount($('p-dbp'), h('table', { class: 'tt dbp' },
    h('thead', null, h('tr', null, h('th', null, 'Price'), h('th', { class: 'r' }, 'Lots'), h('th', { class: 'r' }, 'Freq'), h('th', { class: 'r' }, 'Buy lots'), h('th', { class: 'r' }, 'Sell lots'))),
    h('tbody', null, ...rows.map((/** @type {any} */ r) => {
      const inVa = va && r.price >= va.low && r.price <= va.high;
      const tags = [r.price === D.poc ? h('span', { class: 'mk poc' }, 'POC') : null, r.price === vwRow ? h('span', { class: 'mk' }, 'VWAP') : null];
      return h('tr', { class: (r.price === last ? 'cur ' : '') + (inVa ? 'va' : '') },
        h('td', { class: 'num ' + (S.summary?.prev ? dir(r.price - S.summary.prev) : '') }, num(r.price), ...tags),
        h('td', { class: 'r num depth vol', style: { '--w': 100 * r.lot / mx + '%', '--b': (r.lot ? 100 * r.buy_lot / r.lot : 0) + '%' } }, num(r.lot)),
        h('td', { class: 'r num muted' }, num(r.freq)), h('td', { class: 'r num up' }, num(r.buy_lot)), h('td', { class: 'r num down' }, num(r.sell_lot)));
    }))),
    h('div', { class: 'tp-note' }, `POC ${num(D.poc)} · value area ${va ? num(va.low) + '–' + num(va.high) + ' (' + num(va.pct, 0) + '% lot)' : '—'}. ${D.label}.`));
}

function renderChart(fresh = false) {
  const host = $('chart');
  if (!LWC) { naState(host, 'NOT AVAILABLE', 'Library grafik lokal tidak termuat.'); return; }
  const B = S.bars.rows;
  if (!B.length) { emptyState(host, 'Belum ada bar.'); chart = null; return; }
  /** keep the user's zoom when refreshing the same stock/timeframe */
  const keep = !fresh && chart ? chart.timeScale().getVisibleLogicalRange() : null;
  if (chart) { chart.remove(); chart = null; }
  host.replaceChildren();
  const up = cssVar('--up'), down = cssVar('--down');
  chart = LWC.createChart(host, { autoSize: true,
    layout: { background: { type: 'solid', color: cssVar('--panel') }, textColor: cssVar('--muted'), fontFamily: cssVar('--sans'), fontSize: 11 },
    grid: { vertLines: { color: cssVar('--line-2') }, horzLines: { color: cssVar('--line-2') } },
    rightPriceScale: { borderColor: cssVar('--line') }, timeScale: { borderColor: cssVar('--line'), timeVisible: true, secondsVisible: false },
    crosshair: { mode: 0 }, localization: { locale: 'id-ID', priceFormatter: (/** @type {number} */ v) => num(v, v < 100 ? 1 : 0) } });
  // LWC renders UTC; shift by +7 h so the axis reads WIB
  const T = (/** @type {number} */ ms) => Math.floor(ms / 1000) + WIB;
  const candles = chart.addCandlestickSeries({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false, priceLineVisible: true, priceFormat: { type: 'price', precision: 0, minMove: 1 } });
  candles.setData(B.map((/** @type {any} */ b) => ({ time: T(b.t), open: b.o, high: b.h, low: b.l, close: b.c })));
  const vol = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '', lastValueVisible: false, priceLineVisible: false });
  vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  vol.setData(B.map((/** @type {any} */ b) => ({ time: T(b.t), value: b.lot, color: b.buy_lot >= b.sell_lot ? cssVar('--up-bg') : cssVar('--down-bg') })));
  const line = (/** @type {string} */ key, /** @type {string} */ color, /** @type {number} */ style) => {
    const s = chart.addLineSeries({ color, lineWidth: 1.5, lineStyle: style, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, title: key.toUpperCase() });
    s.setData(B.filter((/** @type {any} */ b) => b[key] != null).map((/** @type {any} */ b) => ({ time: T(b.t), value: b[key] })));
  };
  if (ovl.vwap) line('vwap', cssVar('--ink-2'), 0);
  if (ovl.twap) line('twap', cssVar('--info-strong'), 2);
  const D = S.done_by_price;
  if (ovl.poc && D.poc != null) candles.createPriceLine({ price: D.poc, color: cssVar('--warn'), lineWidth: 1, lineStyle: 0, axisLabelVisible: true, title: 'POC' });
  if (ovl.va && D.value_area) for (const [p, t] of [[D.value_area.high, 'VAH'], [D.value_area.low, 'VAL']]) candles.createPriceLine({ price: p, color: cssVar('--warn'), lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: t });
  const ob = S.orderbook;
  if (!isNA(ob)) for (const [p, t] of [[ob.ara, 'ARA'], [ob.arb, 'ARB']]) if (p != null && p <= S.summary.high * 1.08 && p >= S.summary.low * 0.92) candles.createPriceLine({ price: p, color: cssVar('--muted'), lineWidth: 1, lineStyle: 1, axisLabelVisible: true, title: t });
  if (keep) chart.timeScale().setVisibleLogicalRange(keep); else chart.timeScale().fitContent();
  // OHLC readout
  const legend = h('div', { class: 'chart-legend num', 'aria-live': 'off' }); host.append(legend);
  const byT = new Map(B.map((/** @type {any} */ b) => [T(b.t), b]));
  const show = (/** @type {any} */ b) => mount(legend, ...(b ? [h('b', null, `${code} · ${tf}m`), `O ${num(b.o)}`, `H ${num(b.h)}`, `L ${num(b.l)}`, h('span', { class: dir(b.c - b.o) }, `C ${num(b.c)}`), h('span', { class: 'muted' }, `Lot ${num(b.lot)} · buy ${b.lot ? num(100 * b.buy_lot / b.lot, 0) : '—'}%`), h('span', { class: 'muted' }, `VWAP ${num(b.vwap, 1)}`)] : []));
  show(B.at(-1));
  chart.subscribeCrosshairMove((/** @type {any} */ p) => show(p?.time ? byT.get(p.time) : B.at(-1)));
  mount($('src-chart'), `${B.length} bar · ${S.as_of ?? ''} · ${dd(S.date)}`);
  const cap = S.capture, gaps = cap && !isNA(cap) && cap.gaps?.length ? cap.gaps.map((/** @type {any} */ g) => `${g.start_wib}–${g.end_wib}`).join(', ') : null;
  mount($('f-chart'), 'Bar dari print terekam (pasar reguler). ',
    gaps ? h('span', { class: 'warn' }, `DATA GAP rekaman: ${gaps}. `) : cap?.status === 'NOT_EVALUATED' ? h('span', { class: 'muted' }, 'Gap rekaman sesi ini belum dievaluasi. ') : '',
    'Menit tanpa print tidak digambar (bukan volume nol). POC/VAH/VAL = deskriptif (riset), bukan sinyal.');
}

// ---------------------------------------------------------------- index movers / footer -------------------------
function renderStatic() {
  naState($('p-index'), 'NOT AVAILABLE', 'Kontribusi poin ke IHSG butuh bobot/free-float indeks resmi yang belum ada di database. Tidak ditaksir.');
  mount($('foot'), h('span', null, 'Data: recorder terminal Ajaib (idx_ticks.db) — penggunaan pribadi, hanya mode lokal, tidak pernah dipublikasikan. '),
    h('span', { class: 'muted' }, 'Tampilan deskriptif; tidak mengubah ranking, scoring, sinyal, atau strategi. '), h('a', { href: './index.html' }, 'Market Intelligence ›'));
}

// ---------------------------------------------------------------- boot ------------------------------------------
async function boot() {
  controls(); renderStatic();
  ['p-movers', 'p-tape', 'p-agg', 'p-book', 'p-power', 'p-dbp'].forEach(id => loading($(id), 6)); loading($('p-metrics'), 2);
  /** @type {any} */ let meta;
  try { meta = await api('/api/v2/meta'); } catch (e) { ['p-movers', 'p-tape', 'p-agg', 'p-book', 'p-power', 'p-dbp', 'chart'].forEach(id => errorState($(id), e, boot)); return; }
  if (meta.mode !== 'local') {
    const msg = 'Terminal memakai data dari terminal Ajaib (penggunaan pribadi). Server publik tidak menyediakan endpoint-nya. Jalankan: node scripts/server/server.mjs --mode local';
    ['p-movers', 'p-tape', 'p-agg', 'p-book', 'p-power', 'p-dbp', 'chart'].forEach(id => naState($(id), 'HANYA MODE LOKAL', msg));
    loadEod(); return;
  }
  loadEod(); await loadMarket(); await loadStock(true);
  setInterval(() => { if (paused || document.hidden || !M?.live || date) return; loadMarket(); loadStock(); }, REFRESH_MS);
}
boot();
