// @ts-check
// Order Flow · Overview & Data Gap V2 (LOCAL mode only). Reads /api/v2/local/orderflow/overview and /session/:date
// (orderflow.db written by scripts/research/orderflow/coverage.mjs). Shows recording completeness as recorded; a minute
// without recording is a DATA GAP, never zero trades. RESEARCH_ONLY: nothing here is a signal.
import { api, h, mount, $, num, pct, rp, dd, dt, isNA, loading, errorState, naState, emptyState, table, renderNav, initTheme, urlState, cssVar, ApiError } from './v2.js';

initTheme();
renderNav($('nav'), 'of');
const st = urlState({ d: '' });
/** @type {any} */ let O = null;
/** @type {any} */ const LWC = /** @type {any} */ (window).LightweightCharts;
const MIN_COL = /** @type {Record<string, [string, string]>} */ ({
  FULL: ['var(--up)', 'FULL ≥ 98 %'], PARTIAL: ['var(--warn)', 'PARTIAL ≥ 80 %'], NONE: ['var(--down)', 'NONE < 80 %'],
  GAP: ['var(--down-bg)', 'GAP: tak ada trade terekam'], NOT_STARTED: ['var(--line)', 'NOT_STARTED: sebelum rekaman mulai'], OFF_SESSION: ['transparent', 'OFF_SESSION'],
});
const ratio = (/** @type {number|null} */ r) => (r == null ? '—' : pct(r * 100, 1));

async function load() {
  loading($('p-ses'), 6);
  /** @type {any} */ let meta;
  try { meta = await api('/api/v2/meta'); } catch (e) { errorState($('p-ses'), e, load); return; }
  if (meta.mode !== 'local') {
    const msg = 'Data order flow berasal dari terminal Ajaib (penggunaan pribadi). Server publik tidak menyediakan endpoint-nya. Jalankan: node scripts/server/server.mjs --mode local';
    mount($('head'), h('span', { class: 'tag warn' }, 'HANYA MODE LOKAL'));
    for (const id of ['p-ses', 'p-tl', 'p-side', 'p-imp']) naState($(id), 'HANYA MODE LOKAL', msg);
    return;
  }
  try { O = await api('/api/v2/local/orderflow/overview?limit=120'); }
  catch (e) { errorState($('p-ses'), e, load); return; }
  if (isNA(O)) { naState($('p-ses'), 'NOT AVAILABLE', O.reason); return; }
  renderHead(); renderSessions(); renderImpact(); renderFlow();
  const d = st.get('d') && O.sessions.some((/** @type {any} */ s) => s.trade_date === st.get('d')) ? st.get('d') : O.sessions[0]?.trade_date;
  if (d) loadSession(d); else { emptyState($('p-tl'), 'Belum ada sesi yang dievaluasi.'); emptyState($('p-side'), '—'); }
}

function renderHead() {
  const R = O.recorder, comp = O.sessions.filter((/** @type {any} */ s) => s.status === 'COMPLETE').length;
  const rs = isNA(R) ? 'NOT_AVAILABLE' : R.status;
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Recorder sekarang'), h('span', { class: 'tag lg ' + (rs === 'RECEIVING' ? 'up' : rs === 'STALE' ? 'warn' : 'down') }, rs)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Trade terakhir diterima'), h('span', { class: 'v num', style: { fontSize: '13px' } }, isNA(R) ? '—' : `${R.last_trade ?? '—'}${R.last_trade_age_s != null ? ` · ${num(Math.round(R.last_trade_age_s / 60))} mnt lalu` : ''}`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi dievaluasi'), h('span', { class: 'v num' }, `${num(O.sessions.length)} · COMPLETE ${num(comp)}`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Holdout riset mulai'), h('span', { class: 'v num', style: { fontSize: '13px' } }, dd(O.holdout_start))),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot warn' }), 'RESEARCH_ONLY · data Ajaib, penggunaan pribadi, tidak pernah dipublikasikan')));
  if (rs !== 'RECEIVING') mount($('banner'), h('div', { class: 'banner warn' }, `Recorder tidak sedang menerima data (${rs}). Halaman tetap menampilkan sesi yang sudah terekam; sesi hari ini dievaluasi setelah pasar tutup.`));
}

function renderSessions() {
  const S = O.sessions;
  mount($('src-ses'), `${num(S.length)} sesi · orderflow.db`);
  table($('p-ses'), { caption: 'Kelengkapan rekaman per sesi', rows: S, sortKey: 'd', sortDir: -1, columns: [
    { key: 'd', label: 'Sesi', sort: r => r.trade_date, cell: r => h('button', { type: 'button', class: 'linkbtn num' + (r.trade_date === st.get('d') ? ' sel' : ''), onclick: () => loadSession(r.trade_date) }, dd(r.trade_date)) },
    { key: 'st', label: 'Status', sort: r => r.status, cell: r => h('span', { class: 'tag ' + (r.status === 'COMPLETE' ? 'up' : 'warn') }, r.status) },
    { key: 'rec', label: 'Terekam', cell: r => h('span', { class: 'num' }, `${r.first_trade_wib ?? '—'}–${r.last_trade_wib ?? '—'}`) },
    { key: 'cov', label: 'Menit ber-trade / sesi', num: true, sort: r => r.minutes_with_trades / r.session_minutes, cell: r => h('span', { class: 'num' }, `${num(r.minutes_with_trades)} / ${num(r.session_minutes)}`) },
    { key: 'pre', label: 'PRE_START', num: true, sort: r => r.pre_start_minutes, cell: r => h('span', { class: r.pre_start_minutes ? 'warn' : 'muted' }, `${num(r.pre_start_minutes)} mnt`) },
    { key: 'nt', label: 'NO_TRADES', num: true, sort: r => r.gaps.NO_TRADES?.minutes ?? 0, cell: r => (r.gaps.NO_TRADES ? h('span', { class: 'warn' }, `${num(r.gaps.NO_TRADES.minutes)} mnt (${r.gaps.NO_TRADES.runs}×)`) : h('span', { class: 'muted' }, '0')) },
    { key: 'nob', label: 'NO_OB', num: true, sort: r => r.gaps.NO_OB?.minutes ?? 0, cell: r => (r.gaps.NO_OB ? h('span', null, `${num(r.gaps.NO_OB.minutes)} mnt`) : h('span', { class: 'muted' }, '0')) },
    { key: 'cd', label: 'Capture hari', num: true, sort: r => r.capture_ratio_day, cell: r => ratio(r.capture_ratio_day) },
    { key: 'ca', label: 'Capture setelah mulai', num: true, sort: r => r.capture_ratio_after_start, cell: r => ratio(r.capture_ratio_after_start) },
    { key: 'n', label: 'Trade', num: true, sort: r => r.n_trades, cell: r => num(r.n_trades) },
    { key: 'ob', label: 'Saham ber-OB', num: true, sort: r => r.ob_tickers, cell: r => num(r.ob_tickers) },
  ] });
  const t = Object.fromEntries(O.tally.map((/** @type {any} */ x) => [x.status, x.n]));
  mount($('f-ses'), `Status sesi: COMPLETE ${num(t.COMPLETE ?? 0)} · PARTIAL ${num(t.PARTIAL ?? 0)}. `, O.definitions.session_status, '. ', O.definitions.capture, '. Klik tanggal untuk timeline per menit.');
}

/** @param {string} d */
async function loadSession(d) {
  st.set({ d }); renderSessions();
  mount($('tl-date'), dd(d)); loading($('p-tl'), 3); loading($('p-side'), 3);
  /** @type {any} */ let S;
  try { S = await api('/api/v2/local/orderflow/session/' + d); }
  catch (e) { (e instanceof ApiError && e.status === 404 ? (/** @type {Element} */ x) => naState(x, 'BELUM DIEVALUASI', String(/** @type {Error} */ (e).message)) : (/** @type {Element} */ x) => errorState(x, e))($('p-tl')); emptyState($('p-side'), '—'); return; }
  if (st.get('d') !== d) return;
  const s = S.session, M = S.minutes;
  mount($('src-tl'), `${num(M.length)} menit · ${Object.entries(S.minute_tally).map(([k, n]) => `${k} ${n}`).join(' · ')}`);
  mount($('legend'), ...Object.entries(MIN_COL).filter(([k]) => k !== 'OFF_SESSION').map(([k, [c, l]]) => h('span', { class: 'cell', style: { background: c, color: k === 'FULL' || k === 'NONE' ? 'var(--bg)' : 'var(--ink)', border: '1px solid var(--line)' } }, l)));
  // one row per session window; each cell = one minute (title carries the numbers; text summary below for non-colour reading)
  const byHour = new Map(); for (const m of M) { if (m.status === 'OFF_SESSION') continue; const hh = m.t.slice(0, 2); if (!byHour.has(hh)) byHour.set(hh, []); byHour.get(hh).push(m); }
  mount($('p-tl'),
    h('div', { class: 'tl' }, ...[...byHour].map(([hh, list]) => h('div', { class: 'tl-row' }, h('span', { class: 'tl-h num' }, hh + ':00'),
      h('div', { class: 'tl-cells' }, ...list.map((/** @type {any} */ m) => h('span', { class: 'tl-c', style: { background: MIN_COL[m.status]?.[0] ?? 'var(--line)', gridColumnStart: String(+m.t.slice(3, 5) + 1) }, title: `${m.t} · ${m.status}${m.received ? ` · diterima ${m.received}, hilang ${m.missing} (${ratio(m.ratio)})` : ''}` })))))),
    h('div', { class: 'note-s' }, h('b', null, 'Ringkasan: '), `rekaman ${s.first_trade_wib ?? '—'}–${s.last_trade_wib ?? '—'}, ${num(s.minutes_with_trades)} dari ${num(s.session_minutes)} menit sesi ber-trade. `,
      `Capture hari ${ratio(s.capture_ratio_day)} (terlewat sebelum mulai ${num(s.missed_before_start)} trade), setelah mulai ${ratio(s.capture_ratio_after_start)} (terlewat ${num(s.missed_after_start)}). `,
      S.gaps.length ? `Gap: ${S.gaps.map((/** @type {any} */ g) => `${g.kind} ${g.start_wib}–${g.end_wib} (${g.minutes} mnt)`).join(' · ')}.` : 'Tidak ada interval gap tercatat.'),
    h('div', { class: 'note-s' }, O.definitions.zero_vs_missing));
  /** @type {HTMLAnchorElement} */ ($('to-term')).href = './terminal.html?date=' + d;
  const C = S.side_check;
  if (isNA(C)) naState($('p-side'), 'NOT AVAILABLE', C.reason);
  else mount($('p-side'),
    h('div', null, 'Apakah kolom ', h('code', null, 'side'), ' = agresor? Diuji dua cara pada sesi ini:'),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, `Tick rule (${num(C.n_ticks_changed)} perubahan harga)`), h('b', { class: 'num' }, pct(C.tick_rule_agree_pct, 1) + ' cocok')),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, '· BUY = uptick / SELL = downtick'), h('span', { class: 'num' }, `${pct(C.buy_uptick_pct, 1)} / ${pct(C.sell_downtick_pct, 1)}`)),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, `Quote rule (${num(C.n_quote_matched)} trade ≤ 2 dtk setelah snapshot)`), h('b', { class: 'num' }, pct(C.quote_agree_pct, 1) + ' cocok')),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, '· BUY di offer / SELL di bid'), h('span', { class: 'num' }, `${pct(C.buy_at_offer_pct, 1)} / ${pct(C.sell_at_bid_pct, 1)}`)),
    h('div', { class: 'note-s' }, 'Quote rule hanya untuk saham yang punya snapshot orderbook (rotator). Verifikasi ini menilai arti kolom, bukan kualitas sinyal.'));
}

// ---------------------------------------------------------------- per-stock per-minute order flow --------------
// Reuses the existing terminalStock engine (/api/v2/local/terminal/stock/:code) — no new aggregation. Everything in
// LOT (volume); price in Rp on its own axis. Minutes are classified explicitly: HAS DATA (a print exists), OBSERVED
// ZERO (recorded, no print), DATA GAP (recorder not capturing), UNKNOWN (coverage not evaluated → cannot prove zero).
const WIBMS = 7 * 3600e3;
let flowChart = null, flowCode = 'BBCA', flowDate = '';
const SESS = [[540, 719], [810, 949]]; // WIB minute-of-day: 09:00–11:59 and 13:30–15:49 (approx; data-driven gaps refine)
const wibMin = (/** @type {number} */ ms) => Math.floor((ms + WIBMS) / 60000) % 1440;
const wibHHMM = (/** @type {number} */ ms) => { const m = wibMin(ms); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const minLabel = (/** @type {number} */ mod) => String(Math.floor(mod / 60)).padStart(2, '0') + ':' + String(mod % 60).padStart(2, '0');
const hm2min = (/** @type {string} */ s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);

function renderFlow() {
  if (!LWC) { naState($('flow-chart'), 'NOT AVAILABLE', 'Library grafik lokal (vendor/lightweight-charts) tidak termuat.'); return; }
  const sessions = O.sessions.map((/** @type {any} */ s) => s.trade_date);
  if (!flowDate) flowDate = sessions[0] || '';
  const codeIn = /** @type {HTMLInputElement} */ (h('input', { id: 'flow-code', type: 'text', value: flowCode, placeholder: 'BBCA', style: { width: '92px', textTransform: 'uppercase' }, 'aria-label': 'Kode saham' }));
  codeIn.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter') { const v = codeIn.value.trim().toUpperCase(); if (/^[A-Z0-9-]{2,10}$/.test(v)) { flowCode = v; loadFlow(); } } });
  const sesSel = /** @type {HTMLSelectElement} */ (h('select', { id: 'flow-ses', 'aria-label': 'Sesi', onchange: (/** @type {Event} */ e) => { flowDate = /** @type {HTMLSelectElement} */ (e.target).value; loadFlow(); } },
    ...sessions.map((/** @type {string} */ d) => h('option', { value: d, selected: d === flowDate ? '' : null }, dd(d)))));
  mount($('flow-ctl'), h('label', null, 'Saham ', codeIn), h('label', null, 'Sesi ', sesSel),
    h('button', { class: 'btn', type: 'button', onclick: () => { const v = codeIn.value.trim().toUpperCase(); if (/^[A-Z0-9-]{2,10}$/.test(v)) { flowCode = v; loadFlow(); } } }, 'Tampilkan'),
    h('span', { class: 'tag', id: 'flow-status' }));
  loadFlow();
}

async function loadFlow() {
  const host = $('flow-chart'); loading(host, 4); mount($('src-flow'), `${flowCode} · ${dd(flowDate)} · 1 menit`);
  /** @type {any} */ let D;
  try { D = await api(`/api/v2/local/terminal/stock/${encodeURIComponent(flowCode)}?date=${flowDate}&tf=1`); }
  catch (e) { if (e instanceof ApiError && e.status === 404) naState(host, 'TIDAK ADA DATA TEREKAM', `${flowCode} tidak ada di rekaman trade (idx_ticks.db).`); else errorState(host, e, loadFlow); return; }
  if (isNA(D)) { naState(host, 'NOT AVAILABLE', D.reason || `${flowCode} tidak bertransaksi / tidak terekam pada ${dd(flowDate)}.`); return; }
  renderFlowChart(D);
}

function renderFlowChart(/** @type {any} */ D) {
  const host = $('flow-chart');
  if (flowChart) { try { flowChart.remove(); } catch { /* already gone */ } flowChart = null; }
  host.replaceChildren();
  const bars = D.bars?.rows || [];
  const cap = D.capture;
  const covKnown = !!(cap && cap.status && cap.status !== 'NOT_EVALUATED');
  const covStatus = covKnown ? cap.status : 'UNKNOWN';
  const sc = covStatus === 'FULL' ? 'up' : covStatus === 'PARTIAL' ? 'warn' : covStatus === 'UNKNOWN' ? 'warn' : 'down';
  mount($('flow-status'), h('span', { class: 'tag ' + sc, title: covKnown ? `capture hari ${cap.capture_ratio_day != null ? pct(cap.capture_ratio_day * 100, 1) : '—'}` : 'sesi belum dievaluasi orderflow (jalan setelah pasar tutup)' }, 'COVERAGE: ' + covStatus));
  if (!bars.length) { naState(host, covKnown ? 'SELURUH SESI DATA GAP' : 'BELUM ADA BAR', covKnown ? `Tidak ada print ${flowCode} terekam; lihat strip coverage.` : `${flowCode}/${dd(flowDate)}: belum ada bar (coverage belum dievaluasi).`); renderCovStrip(D, covKnown); return; }
  const up = cssVar('--up'), down = cssVar('--down');
  flowChart = LWC.createChart(host, { autoSize: true,
    layout: { background: { type: 'solid', color: cssVar('--panel') }, textColor: cssVar('--muted'), fontFamily: cssVar('--sans') },
    grid: { vertLines: { color: cssVar('--line-2') }, horzLines: { color: cssVar('--line-2') } },
    rightPriceScale: { borderColor: cssVar('--line') },
    timeScale: { borderColor: cssVar('--line'), timeVisible: true, secondsVisible: false, tickMarkFormatter: (/** @type {number} */ t) => new Date(t * 1000 + WIBMS).toISOString().slice(11, 16) },
    crosshair: { mode: 0 }, localization: { locale: 'id-ID', timeFormatter: (/** @type {number} */ t) => new Date(t * 1000 + WIBMS).toISOString().slice(11, 16) + ' WIB' } });
  const price = flowChart.addLineSeries({ color: cssVar('--ink'), lineWidth: 1, priceScaleId: 'right', priceLineVisible: false, crosshairMarkerVisible: true, title: 'Harga' });
  price.setData(bars.map((/** @type {any} */ b) => ({ time: Math.floor(b.t / 1000), value: b.c })));
  const buy = flowChart.addHistogramSeries({ priceScaleId: 'flow', color: up, priceLineVisible: false, lastValueVisible: false });
  const sell = flowChart.addHistogramSeries({ priceScaleId: 'flow', color: down, priceLineVisible: false, lastValueVisible: false });
  buy.setData(bars.map((/** @type {any} */ b) => ({ time: Math.floor(b.t / 1000), value: b.buy_lot, color: up })));
  sell.setData(bars.map((/** @type {any} */ b) => ({ time: Math.floor(b.t / 1000), value: -b.sell_lot, color: down })));
  flowChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.06, bottom: 0.40 } });
  flowChart.priceScale('flow').applyOptions({ scaleMargins: { top: 0.64, bottom: 0.02 } });
  flowChart.timeScale().fitContent();
  // crosshair readout — authoritative WIB time + per-minute integrity
  const byT = new Map(bars.map((/** @type {any} */ b) => [Math.floor(b.t / 1000), b]));
  const legend = h('div', { class: 'chart-legend num', 'aria-live': 'off' }); host.append(legend);
  const show = (/** @type {any} */ b) => { if (!b) return mount(legend); const unk = b.lot - b.buy_lot - b.sell_lot;
    mount(legend, h('span', { class: 'muted' }, wibHHMM(b.t)), `Harga ${num(b.c)}`,
      h('span', { class: 'up' }, `Beli ${num(b.buy_lot)} lot`), h('span', { class: 'down' }, `Jual ${num(b.sell_lot)} lot`),
      h('span', { class: dir(b.buy_lot - b.sell_lot) }, `Net ${b.buy_lot - b.sell_lot >= 0 ? '+' : ''}${num(b.buy_lot - b.sell_lot)}`),
      h('span', { class: 'muted' }, `${num(b.n)} trade`), unk > 0 ? h('span', { class: 'warn' }, `? ${num(unk)} lot`) : ''); };
  show(bars.at(-1));
  flowChart.subscribeCrosshairMove((/** @type {any} */ p) => show(p?.time != null ? byT.get(typeof p.time === 'number' ? p.time : 0) : bars.at(-1)));
  renderCovStrip(D, covKnown);
  mount($('f-flow'), h('b', null, 'Satuan: lot (1 lot = 100 saham). '), 'Waktu WIB (sumbu, tooltip, strip coverage). ',
    'Beli/jual = agresor dari kolom side feed (diverifikasi di panel "Verifikasi sisi agresor"). ', h('b', null, D.note || ''), ' RESEARCH_ONLY · data Ajaib, tidak pernah dipublikasikan.');
}
const dir = (/** @type {number|null} */ v) => (v == null ? 'muted' : v > 0 ? 'up' : v < 0 ? 'down' : 'muted');

/** per-minute coverage strip for the selected stock: HAS DATA / OBSERVED ZERO / DATA GAP / UNKNOWN (no interpolation) */
function renderCovStrip(/** @type {any} */ D, /** @type {boolean} */ covKnown) {
  const bars = D.bars?.rows || [], cap = D.capture;
  const traded = new Set(bars.filter((/** @type {any} */ b) => b.lot > 0).map((/** @type {any} */ b) => wibMin(b.t)));
  const gap = new Set();
  if (covKnown) for (const g of (cap.gaps || [])) if (['NO_TRADES', 'PRE_START', 'NO_DATA'].includes(g.kind)) { const a = hm2min(String(g.start_wib)), z = hm2min(String(g.end_wib)); for (let m = a; m < z; m++) gap.add(m); }
  const COL = { HAS: ['var(--up)', 'HAS DATA (ada print)'], ZERO: ['var(--line)', 'OBSERVED ZERO (terekam, tanpa print)'], GAP: ['var(--down)', 'DATA GAP (recorder tak merekam)'], UNK: ['var(--warn)', 'UNKNOWN (coverage belum dievaluasi)'] };
  const mins = []; for (const [a, z] of SESS) for (let m = a; m <= z; m++) mins.push(m);
  const tally = { HAS: 0, ZERO: 0, GAP: 0, UNK: 0 };
  const cells = mins.map(mod => { let k; if (traded.has(mod)) k = 'HAS'; else if (gap.has(mod)) k = 'GAP'; else if (covKnown) k = 'ZERO'; else k = 'UNK'; tally[k]++; return { mod, k }; });
  const N = mins.length, H = 14;
  const svg = `<svg viewBox="0 0 ${N} ${H}" width="100%" height="26" preserveAspectRatio="none" role="img" aria-label="Strip coverage per menit ${flowCode}">` +
    cells.map((c, i) => `<rect x="${i}" y="0" width="1" height="${H}" fill="${COL[c.k][0]}"><title>${minLabel(c.mod)} · ${COL[c.k][1].split(' (')[0]}</title></rect>`).join('') +
    SESS.map(([a]) => { const i = mins.indexOf(a); return i < 0 ? '' : `<line x1="${i}" x2="${i}" y1="0" y2="${H}" stroke="var(--panel)" stroke-width="0.5"/>`; }).join('') + `</svg>`;
  const host = $('flow-cov'); host.replaceChildren();
  const wrap = h('div', { style: { marginTop: '4px' } }); wrap.innerHTML = svg; host.append(wrap);
  mount($('flow-legend'), ...Object.values(COL).map(([c, l]) => h('span', { class: 'cell', style: { background: c, color: c === 'var(--up)' || c === 'var(--down)' ? 'var(--bg)' : 'var(--ink)', border: '1px solid var(--line)' } }, l)),
    h('span', { class: 'muted', style: { marginLeft: '8px' } }, `${tally.HAS} ber-data · ${tally.ZERO} zero · ${tally.GAP} gap · ${tally.UNK} unknown`));
}

function renderImpact() {
  const D = O.definitions;
  mount($('p-imp'),
    h('div', null, h('b', null, 'Analisis yang terpengaruh gap:')), ...O.impact.map((/** @type {string} */ x) => h('div', null, '• ', x)),
    h('div', { class: 'note-s' }, h('b', null, 'Jam sesi: '), D.session_windows),
    h('div', null, '• ', D.pre_start), h('div', null, '• ', D.no_trades), h('div', null, '• ', D.no_ob), h('div', null, '• ', D.minute_status),
    h('div', { class: 'banner warn' }, 'RESEARCH_ONLY — kelengkapan rekaman bukan bukti edge. Status PARTIAL tidak berubah menjadi lengkap karena pipeline selesai. Tidak ada inferensi "smart money" di halaman ini.'));
}

load();
