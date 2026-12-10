// @ts-check
// Regime & Breadth V2 — detail page behind the home "Market Regime" / "Market Breadth" panels.
// Reads /api/v2/market/breadth (market_daily as written by build-market.mjs + build-breadth-ma50.mjs). Values are
// plotted and listed as stored; the selected session's numerators/denominators come from the API. Formats only.
import { api, h, mount, $, num, pct, spct, rp, dd, regimeTag, isNA, loading, errorState, naState, table, lineChart, renderNav, initTheme, urlState, cssVar } from './v2.js';

/** @type {any} */ const LWC = /** @type {any} */ (window).LightweightCharts;
initTheme();
renderNav($('nav'), 'regime');
const st = urlState({ range: '250', date: '', uni: 'all' });
/** @type {any} */ let B = null;
/** @type {any[]} */ let charts = [];
const RANGES = [['60', '60 sesi'], ['250', '1 tahun'], ['750', '3 tahun'], ['all', 'Semua (sejak 2016)']];
const REG_COLOR = () => ({ BULL: cssVar('--up'), BEAR: cssVar('--down'), NETRAL: cssVar('--warn') });

async function load() {
  ['p-met', 'p-chg', 'p-ad'].forEach(id => loading($(id), 5)); loading($('c-ihsg'), 6); loading($('c-br'), 4);
  const qs = `range=${encodeURIComponent(st.get('range'))}` + (st.get('date') ? `&date=${encodeURIComponent(st.get('date'))}` : '');
  try { B = await api('/api/v2/market/breadth?' + qs); }
  catch (e) { ['p-met', 'p-chg', 'p-ad', 'c-ihsg', 'c-br'].forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data regime tidak dapat dimuat.')); return; }
  controls(); renderHead(); renderCharts(); renderMetrics(); renderChanges(); renderAd();
}

function controls() {
  mount($('range'), ...RANGES.map(([k, l]) => h('button', { type: 'button', role: 'radio', class: 'btn', 'aria-checked': String(st.get('range') === k), 'aria-pressed': String(st.get('range') === k),
    onclick: () => { st.set({ range: k }); load(); } }, l)));
  mount($('uni'), ...[['all', 'Semua saham'], ['liq', 'Likuid (≥ Rp1 M/hari)']].map(([k, l]) => h('button', { type: 'button', role: 'radio', class: 'btn', 'aria-checked': String(st.get('uni') === k), 'aria-pressed': String(st.get('uni') === k),
    onclick: () => { st.set({ uni: k }); controls(); renderCharts(); } }, l)));
  const d = /** @type {HTMLInputElement} */ ($('date'));
  d.min = B.first_session; d.max = B.latest_session; d.value = B.session;
  d.onchange = () => { if (d.value) { st.set({ date: d.value === B.latest_session ? '' : d.value }); load(); } };
  $('latest').onclick = () => { st.set({ date: '' }); load(); };
  /** @type {HTMLButtonElement} */ ($('latest')).disabled = B.session === B.latest_session;
}
/** @param {string} date */
function pick(date) { if (!date || date === B.session) return; st.set({ date: date === B.latest_session ? '' : date }); load(); }

function renderHead() {
  const R = B.regime, j = R.jkse;
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, B.session === B.latest_session ? 'Sesi terbaru' : 'Sesi terpilih'), h('span', { class: 'v big num' }, dd(B.session))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Regime'), R.value ? regimeTag(R.value) : h('span', { class: 'muted', title: 'SMA200 JKSE belum terdefinisi' }, 'tidak ada (histori < 200 sesi)')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sejak'), h('span', { class: 'v num' }, R.since ? `${dd(R.since)} · ${num(R.sessions_in_regime)} sesi` : '—')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'IHSG · SMA50 · SMA200'), h('span', { class: 'v num', style: { fontSize: '13px' } }, j ? `${num(j.close, 2)} · ${num(j.sma50, 0)} · ${num(j.sma200, 0)}` : '—')),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (B.session === B.latest_session ? 'ok' : 'warn') }), B.session === B.latest_session ? `EOD terbaru ${dd(B.latest_session)}` : `melihat sesi lama · terbaru ${dd(B.latest_session)}`)));
}

// ---------------------------------------------------------------- charts --------------------------------------------
function baseChart(/** @type {HTMLElement} */ host) {
  return LWC.createChart(host, { autoSize: true,
    layout: { background: { type: 'solid', color: cssVar('--panel') }, textColor: cssVar('--muted'), fontFamily: cssVar('--sans'), fontSize: 11 },
    grid: { vertLines: { color: cssVar('--line-2') }, horzLines: { color: cssVar('--line-2') } },
    rightPriceScale: { borderColor: cssVar('--line') }, timeScale: { borderColor: cssVar('--line') }, crosshair: { mode: 0 },
    localization: { locale: 'id-ID' } });
}
function renderCharts() {
  charts.forEach(c => c.remove()); charts = [];
  if (!LWC) { naState($('c-ihsg'), 'NOT AVAILABLE', 'Library grafik lokal tidak termuat.'); naState($('c-br'), 'NOT AVAILABLE', ''); return; }
  const S = B.series, col = REG_COLOR();
  // IHSG + SMAs; regime as a colour strip on its own scale (null regime = no bar, never a guessed colour)
  $('c-ihsg').replaceChildren(); const c1 = baseChart($('c-ihsg')); charts.push(c1);
  const line = (/** @type {any} */ c, /** @type {string} */ key, /** @type {string} */ color, /** @type {number} */ w, /** @type {string} */ title) => {
    const s = c.addLineSeries({ color, lineWidth: w, priceLineVisible: false, lastValueVisible: true, title, crosshairMarkerVisible: false });
    s.setData(S.filter((/** @type {any} */ r) => r[key] != null).map((/** @type {any} */ r) => ({ time: r.date, value: r[key] }))); return s;
  };
  const px = line(c1, 'jkse_close', cssVar('--ink'), 2, 'IHSG'); line(c1, 'jkse_sma50', cssVar('--info-strong'), 1, 'SMA50'); line(c1, 'jkse_sma200', cssVar('--warn'), 1, 'SMA200');
  const strip = c1.addHistogramSeries({ priceScaleId: 'reg', lastValueVisible: false, priceLineVisible: false });
  strip.priceScale().applyOptions({ scaleMargins: { top: 0.94, bottom: 0 }, visible: false });
  strip.setData(S.filter((/** @type {any} */ r) => r.regime).map((/** @type {any} */ r) => ({ time: r.date, value: 1, color: col[/** @type {'BULL'|'BEAR'|'NETRAL'} */ (r.regime)] })));
  const first = S[0]?.date;
  px.setMarkers([...B.changes.filter((/** @type {any} */ c) => c.date >= first).map((/** @type {any} */ c) => ({ time: c.date, position: 'aboveBar', shape: 'circle', color: col[/** @type {'BULL'|'BEAR'|'NETRAL'} */ (c.regime)], text: c.regime[0] })),
    ...(B.session >= first ? [{ time: B.session, position: 'belowBar', shape: 'arrowUp', color: cssVar('--info'), text: 'sesi' }] : [])].sort((a, b) => (a.time < b.time ? -1 : 1)));
  c1.timeScale().fitContent();
  c1.subscribeClick((/** @type {any} */ p) => { if (typeof p?.time === 'string') pick(p.time); });
  mount($('src-ihsg'), `market_daily · ${num(B.range_sessions)} sesi · ${dd(first)} → ${dd(S.at(-1)?.date)}`);
  mount($('f-ihsg'), h('b', null, 'Aturan regime: '), B.regime.rule, ' Strip bawah: ', h('span', { style: { color: col.BULL } }, '■ BULL'), ' ', h('span', { style: { color: col.NETRAL } }, '■ NETRAL'), ' ', h('span', { style: { color: col.BEAR } }, '■ BEAR'),
    '; tanpa strip = regime belum terdefinisi. Penanda B/N/S = sesi pergantian regime. ', h('b', null, 'Confidence regime: NOT AVAILABLE'), ` (${B.regime.confidence.reason}).`);
  // breadth % above MA
  const liq = st.get('uni') === 'liq';
  $('c-br').replaceChildren(); const c2 = baseChart($('c-br')); charts.push(c2);
  line(c2, liq ? 'pct_above_ma20_liquid' : 'pct_above_ma20', cssVar('--info-strong'), 1.5, '>MA20');
  line(c2, liq ? 'pct_above_ma50_liquid' : 'pct_above_ma50', cssVar('--ink-2'), 1.5, '>MA50');
  line(c2, liq ? 'pct_above_ma200_liquid' : 'pct_above_ma200', cssVar('--warn'), 1.5, '>MA200');
  c2.timeScale().fitContent();
  c2.subscribeClick((/** @type {any} */ p) => { if (typeof p?.time === 'string') pick(p.time); });
  // keep both time axes in step
  c1.timeScale().subscribeVisibleLogicalRangeChange((/** @type {any} */ r) => { if (r) c2.timeScale().setVisibleLogicalRange(r); });
  const ma50From = S.find((/** @type {any} */ r) => r.pct_above_ma50 != null)?.date;
  mount($('f-br'), `Garis putus bila nilai tidak ada (bukan 0). ${liq ? 'Likuid = rata-rata nilai transaksi 20 hari ≥ Rp1 M.' : ''} `,
    h('b', { class: 'warn' }, 'Penyebut tidak seragam: '), '>MA20 dan >MA200 memakai semua saham ber-MA termasuk yang tidak bertransaksi; >MA50 hanya saham yang bertransaksi (definisi engine, tidak diubah). ',
    ma50From ? `MA50 tersedia sejak ${dd(ma50From)} pada rentang ini.` : '');
}

// ---------------------------------------------------------------- metrics / changes / A-D --------------------------
function renderMetrics() {
  mount($('src-met'), `sesi ${dd(B.session)} · market_daily`);
  const frac = (/** @type {any} */ m) => typeof m.numerator === 'number' && m.denominator ? h('span', { class: 'num' }, `${num(m.numerator)} / ${num(m.denominator)}`) : m.denominator ? h('span', { class: 'num muted' }, `penyebut ${num(m.denominator)}`) : h('span', { class: 'muted' }, '—');
  const val = (/** @type {any} */ m) => {
    const v = m.value;
    if (v == null) return h('span', { class: 'muted', title: 'tidak tersedia untuk sesi ini' }, 'tidak tersedia');
    if (typeof v === 'number') return h('b', { class: 'num' }, pct(v, 1));
    if ('advancers' in v) return h('span', { class: 'num' }, h('span', { class: 'up' }, num(v.advancers)), ' / ', h('span', { class: 'down' }, num(v.decliners)), ' / ', h('span', { class: 'muted' }, num(v.unchanged)));
    if ('high' in v) return h('span', { class: 'num' }, h('span', { class: 'up' }, num(v.high)), ' / ', h('span', { class: 'down' }, num(v.low)));
    return h('span', { class: 'num' }, h('span', { class: 'up' }, num(v.breakout)), ' / ', h('span', { class: 'down' }, num(v.breakdown)));
  };
  table($('p-met'), { caption: 'Metrik breadth sesi terpilih', rows: B.metrics, columns: [
    { key: 'l', label: 'Metrik · aturan penyebut', wrap: true, cell: r => h('div', null, h('div', { style: { color: 'var(--ink)', fontSize: '12px' } }, r.label, r.universe === 'traded_only' ? h('span', { class: 'tag', style: { marginLeft: '6px' } }, 'hanya bertransaksi') : r.universe === 'all_rows' ? h('span', { class: 'tag', style: { marginLeft: '6px' } }, 'termasuk tdk bertransaksi') : ''),
      h('div', { class: 'muted', style: { fontSize: '10.5px', marginTop: '2px' } }, typeof r.numerator === 'string' ? `${r.numerator}. Penyebut: ${r.denominator_rule}` : r.denominator_rule)) },
    { key: 'v', label: 'Nilai', num: true, cell: val },
    { key: 'f', label: 'Pembilang / penyebut', num: true, cell: frac },
  ] });
  const U = B.universe;
  mount($('f-met'), `Universe sesi ini: ${num(U.n_all)} saham ber-indikator, ${num(U.n_traded)} bertransaksi, ${num(U.n_liquid)} likuid. Nilai transaksi total ${rp(B.total_value)}. `, ...B.notes.map((/** @type {string} */ n) => h('div', null, '• ' + n)));
}

function renderChanges() {
  const C = B.changes;
  mount($('src-chg'), `${num(C.length)} pergantian sejak ${dd(B.first_session)}`);
  // spell length (stored sessions) comes from the API
  const rows = C.map((/** @type {any} */ c, /** @type {number} */ i) => ({ ...c, current: i === 0 }));
  const box = h('div', { class: 'scrollbox' }); mount($('p-chg'), box);
  table(box, { caption: 'Riwayat pergantian regime', rows, sortKey: 'date', sortDir: -1, columns: [
    { key: 'date', label: 'Mulai', sort: r => r.date, cell: r => h('button', { type: 'button', class: 'linkbtn num', onclick: () => pick(r.date), title: 'Pilih sesi ini' }, dd(r.date)) },
    { key: 'from', label: 'Dari → ke', cell: r => h('span', null, r.prev ? regimeTag(r.prev) : h('span', { class: 'muted' }, 'awal'), ' → ', regimeTag(r.regime)) },
    { key: 'until', label: 'Sampai', cell: r => (r.current ? h('span', { class: 'tag info' }, 'BERLAKU') : h('span', { class: 'num' }, dd(r.until))) },
    { key: 'n', label: 'Sesi', num: true, sort: r => r.sessions, cell: r => num(r.sessions) },
  ] });
}

function renderAd() {
  const S = B.series, x = S.map((/** @type {any} */ r) => dd(r.date).slice(0, 5) + (B.range === '60' ? '' : '-' + r.date.slice(2, 4)));
  const host = $('p-ad'); host.replaceChildren();
  const block = (/** @type {string} */ t, /** @type {any} */ o) => { const d = h('div'); host.append(h('div', { class: 'muted', style: { fontSize: '11px' } }, t), d); lineChart(d, { height: 110, xLabels: x, ...o }); };
  block('Naik − turun (jumlah saham)', { ariaLabel: 'Selisih saham naik dan turun', series: [{ values: S.map((/** @type {any} */ r) => (r.advancers != null && r.decliners != null ? r.advancers - r.decliners : null)), cls: 'line-info', label: 'naik−turun' }], refs: [{ y: 0, cls: 'grid', label: '0' }] });
  block('High baru 250h (hijau) vs low baru 250h (merah)', { ariaLabel: 'High dan low baru 250 hari', series: [{ values: S.map((/** @type {any} */ r) => r.new_high250), cls: 'line-up', label: 'NH' }, { values: S.map((/** @type {any} */ r) => r.new_low250), cls: 'line-down', label: 'NL' }] });
  block('Breakout 20h (hijau) vs breakdown 20h (merah)', { ariaLabel: 'Breakout dan breakdown 20 hari', series: [{ values: S.map((/** @type {any} */ r) => r.breakout20), cls: 'line-up', label: 'BO' }, { values: S.map((/** @type {any} */ r) => r.breakdown20), cls: 'line-down', label: 'BD' }] });
  host.append(h('div', { class: 'note-s' }, 'Naik − turun adalah selisih dua kolom market_daily (advancers − decliners) sebagai tampilan; tidak ada indikator baru. Hari tanpa data = garis putus.'));
}

document.addEventListener('v2-theme', () => { if (B) renderCharts(); });
load();
