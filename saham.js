// @ts-check
// Stock Detail V2 — saham.html?s=KODE. Reads /api/v2/stock/:code (+ /bars, + local order flow in local mode). Formats only.
import { watchButton } from './watch-ui.js';
import { api, h, mount, $, num, pct, spct, rp, dir, dt, dd, regimeTag, isNA, loading, errorState, naState, emptyState, table, renderNav, initTheme, cssVar, ApiError, safeFrom } from './v2.js';

/** @typedef {import('./types.js').Stock} Stock */
/** @typedef {import('./types.js').Bars} Bars */
/** @typedef {import('./types.js').Bar} Bar */

initTheme();
renderNav($('nav'), 'saham');
/** @type {any} */ const LWC = /** @type {any} */ (window).LightweightCharts;
const PANELS = ['p-ohlc', 'p-rs', 'p-rs26', 'p-scr', 'p-sek', 'p-src', 'p-setup', 'p-ca', 'p-ins', 'p-ksei', 'p-of'];
const code = (new URLSearchParams(location.search).get('s') || '').trim().toUpperCase();
/** list page that opened this detail (peluang.html?… with its filters) — validated, same-folder only */
const backTo = safeFrom(new URLSearchParams(location.search).get('from'));
/** @returns {HTMLElement[]} */
const backLink = () => (backTo ? [h('a', { class: 'btn backlink', href: backTo, title: 'Kembali ke daftar dengan filter, urutan, dan halaman yang sama' }, '‹ Kembali ke daftar')] : []);
function safe(/** @type {string} */ id, /** @type {() => void} */ fn) { try { fn(); } catch (e) { console.error(id, e); errorState($(id), e); } }

/** @type {Stock|null} */ let stock = null;
/** @type {'D'|'W'|'M'} */ let tf = 'D';
/** @type {Record<string, boolean>} */ const maOn = { sma20: true, sma50: true, sma200: true };

async function load() {
  if (!/^[A-Z0-9-]{2,10}$/.test(code)) {
    mount($('head'), h('span', { class: 'muted' }, 'Pilih saham: ketik kode di kotak cari (kiri atas) lalu Enter, atau klik kode di beranda.'));
    naState($('chart'), 'PILIH SAHAM', 'Contoh: saham.html?s=BBCA'); PANELS.forEach(id => emptyState($(id), 'Belum ada saham dipilih.')); return;
  }
  document.title = `IDX Swing V2 · ${code}`;
  PANELS.forEach(id => loading($(id))); loading($('chart'), 6);
  /** @type {{mode: string}} */ let meta = { mode: 'public' };
  try { [stock, meta] = await Promise.all([api('/api/v2/stock/' + encodeURIComponent(code)), api('/api/v2/meta')]); }
  catch (e) {
    const nf = e instanceof ApiError && e.status === 404;
    mount($('head'), ...backLink(), h('span', { class: nf ? 'warn' : 'down' }, nf ? `Saham ${code} tidak ditemukan di database.` : 'Data tidak dapat dimuat.'));
    [...PANELS, 'chart'].forEach(id => (nf ? emptyState($(id), `Tidak ada data untuk ${code}.`) : errorState($(id), e, load))); return;
  }
  const S = /** @type {Stock} */ (stock);
  safe('head', () => renderHead(S));
  safe('p-ohlc', () => renderOhlc(S));
  safe('p-rs', () => renderRs(S));
  safe('p-rs26', () => renderRs26(S));
  safe('p-scr', () => renderScr(S));
  safe('p-sek', () => renderSektor(S));
  safe('p-src', () => renderSources(S));
  safe('p-setup', () => renderSetup(S));
  safe('p-ca', () => renderCa(S));
  safe('p-ins', () => renderInsiders(S));
  safe('p-ksei', () => renderKsei(S));
  if (meta.mode === 'local') loadOrderflow(); else naState($('p-of'), 'HANYA MODE LOKAL', 'Order flow berasal dari terminal Ajaib (penggunaan pribadi). Server publik tidak menyediakan endpoint-nya.');
  renderControls(); await loadChart();
}

// ---------------------------------------------------------------- header ----------------------------------------
/** @param {Stock} S */
function renderHead(S) {
  const p = isNA(S.price) ? null : S.price, prof = isNA(S.profile) ? null : S.profile, scr = S.screener;
  const rs26tag = S.rs26 && !isNA(S.rs26) && S.rs26.rows.length ? [h('span', { class: 'tag info', title: S.rs26.label }, 'RS26 · INFO')] : [];
  mount($('head'), ...backLink(),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, prof ? `${prof.sector ?? '—'} · papan ${prof.board ?? '—'}` : 'profil n/a'),
      h('span', { class: 'v big' }, S.code, ' ', h('span', { class: 'muted', style: { fontSize: '13px', fontWeight: '500' } }, S.name ?? ''))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, p ? 'Harga · ' + dd(p.date) : 'Harga'), h('span', { class: 'v big num' }, p ? num(p.close) : '—', ' ', h('span', { class: dir(p?.chg_pct), style: { fontSize: '13px' } }, spct(p?.chg_pct, 2)))),
    watchButton(S.code, () => ('rank' in scr ? { price: scr.price, session: scr.date, rank: scr.rank, score: scr.score, in_universe: true, source: 'screener_latest' }
      : { price: p?.close ?? null, session: p?.date ?? null, rank: null, score: null, in_universe: false, source: 'daily_prices' })),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Regime pasar'), regimeTag(S.market_regime)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Ranking screener'), 'rank' in scr ? h('span', { class: 'v num' }, `#${scr.rank} / ${scr.universe} · skor ${scr.score}`) : h('span', { class: 'muted', title: scr.reason }, 'di luar universe screener')),
    ...rs26tag,
    p && !p.traded ? h('span', { class: 'tag warn', title: 'daily_prices.traded = 0' }, `tidak bertransaksi ${dd(p.date)}`) : '',
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (S.lagging.length ? 'warn' : 'ok') }), S.lagging.length ? `EOD sesi ${dd(S.session)} · ${S.lagging.length} sumber tertinggal (lihat Sesi & sumber)` : `EOD sesi ${dd(S.session)} · semua sumber harian sesi sama`)));
}

// ---------------------------------------------------------------- chart -----------------------------------------
/** @type {any} */ let chart = null;
function renderControls() {
  mount($('tf'), ...['D', 'W', 'M'].map(t => h('button', { class: 'btn', type: 'button', 'aria-pressed': String(t === tf), onclick: () => { tf = /** @type {'D'|'W'|'M'} */ (t); renderControls(); loadChart(); } },
    t === 'D' ? 'Harian' : t === 'W' ? 'Mingguan' : 'Bulanan')));
  const lbl = { sma20: 'MA20', sma50: 'MA50', sma200: 'MA200' };
  mount($('mas'), ...Object.entries(lbl).map(([k, l]) => {
    const cb = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', id: 'ma-' + k, checked: maOn[k] && tf === 'D' ? true : null, disabled: tf !== 'D' ? true : null,
      onchange: (/** @type {Event} */ e) => { maOn[k] = /** @type {HTMLInputElement} */ (e.target).checked; loadChart(); } }));
    return h('label', { for: 'ma-' + k, title: tf !== 'D' ? 'MA hanya tersedia di grafik harian (dibaca dari indicators_daily, tidak dihitung ulang)' : null, style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } }, cb, l);
  }));
}
/** @param {Bar[]} bars @param {string} date map an event date to the bar that contains it (last bar time ≤ date) */
function barTime(bars, date) {
  let lo = 0, hi = bars.length - 1, ans = null;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].time <= date) { ans = bars[m].time; lo = m + 1; } else hi = m - 1; }
  return ans;
}
async function loadChart() {
  const host = $('chart');
  if (!LWC) { naState(host, 'NOT AVAILABLE', 'Library grafik lokal tidak termuat (vendor/lightweight-charts).'); return; }
  /** @type {Bars} */ let B;
  try { B = await api(`/api/v2/stock/${encodeURIComponent(code)}/bars?tf=${tf}`); } catch (e) { errorState(host, e, loadChart); return; }
  if (!B.bars.length) { emptyState(host, 'Tidak ada bar harga.'); return; }
  if (chart) { chart.remove(); chart = null; }
  host.replaceChildren();
  const up = cssVar('--up'), down = cssVar('--down');
  chart = LWC.createChart(host, { autoSize: true,
    layout: { background: { type: 'solid', color: cssVar('--panel') }, textColor: cssVar('--muted'), fontFamily: cssVar('--sans') },
    grid: { vertLines: { color: cssVar('--line-2') }, horzLines: { color: cssVar('--line-2') } },
    rightPriceScale: { borderColor: cssVar('--line') }, timeScale: { borderColor: cssVar('--line'), timeVisible: false },
    crosshair: { mode: 0 }, localization: { locale: 'id-ID', priceFormatter: (/** @type {number} */ v) => num(v, v < 100 ? 1 : 0) } });
  const candles = chart.addCandlestickSeries({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false, priceLineVisible: false });
  candles.setData(B.bars.map(b => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
  const vol = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '', lastValueVisible: false, priceLineVisible: false });
  vol.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
  vol.setData(B.bars.map(b => ({ time: b.time, value: b.volume ?? 0, color: b.close >= b.open ? cssVar('--up-bg') : cssVar('--down-bg') })));
  const maColor = { sma20: cssVar('--info-strong'), sma50: cssVar('--warn'), sma200: cssVar('--ink-2') };
  if (tf === 'D') for (const k of /** @type {('sma20'|'sma50'|'sma200')[]} */ (['sma20', 'sma50', 'sma200'])) {
    if (!maOn[k]) continue;
    const s = chart.addLineSeries({ color: maColor[k], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    s.setData(B.bars.filter(b => b[k] != null).map(b => ({ time: b.time, value: b[k] })));
  }
  // annotations: corporate actions, dividend ex-dates, RS26 alerts — mapped onto the bar that contains the date
  const S = /** @type {Stock} */ (stock), first = B.bars[0].time;
  /** @type {any[]} */ const marks = [];
  for (const c of S.corporate_actions) if (c.date >= first) { const t = barTime(B.bars, c.date); if (t) marks.push({ time: t, position: 'aboveBar', color: cssVar('--warn'), shape: 'circle', text: 'CA' }); }
  for (const d of S.dividends) if (d.ex_date >= first) { const t = barTime(B.bars, d.ex_date); if (t) marks.push({ time: t, position: 'belowBar', color: cssVar('--info'), shape: 'square', text: 'Div' }); }
  if (S.rs26 && !isNA(S.rs26)) for (const r of S.rs26.rows) if (r.session >= first) { const t = barTime(B.bars, r.session); if (t) marks.push({ time: t, position: 'aboveBar', color: cssVar('--info-strong'), shape: 'arrowDown', text: 'RS26' }); }
  marks.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  candles.setMarkers(marks);
  chart.timeScale().fitContent();
  if (tf === 'D' && B.bars.length > 260) chart.timeScale().setVisibleLogicalRange({ from: B.bars.length - 260, to: B.bars.length + 3 });
  // OHLC readout on crosshair
  const legend = h('div', { class: 'chart-legend num', 'aria-live': 'off' }); host.append(legend);
  const showBar = (/** @type {Bar|undefined} */ b) => mount(legend, ...(b ? [h('span', { class: 'muted' }, b.time), `O ${num(b.open)}`, `H ${num(b.high)}`, `L ${num(b.low)}`, h('span', { class: dir(b.close - b.open) }, `C ${num(b.close)}`), h('span', { class: 'muted' }, `Vol ${num(b.volume)}`)] : []));
  const byTime = new Map(B.bars.map(b => [b.time, b]));
  showBar(B.bars[B.bars.length - 1]);
  chart.subscribeCrosshairMove((/** @type {any} */ p) => showBar(p?.time ? byTime.get(typeof p.time === 'string' ? p.time : `${p.time.year}-${String(p.time.month).padStart(2, '0')}-${String(p.time.day).padStart(2, '0')}`) : B.bars[B.bars.length - 1]));
  mount($('src-chart'), `daily_prices · ${B.bars.length} bar · ${tf === 'D' ? 'harian' : tf === 'W' ? 'mingguan' : 'bulanan'}`);
  mount($('f-chart'), `Basis: ${B.basis}. `, tf !== 'D' ? (B.ma_note ?? '') + '. ' : 'MA dibaca dari indicators_daily. ',
    'Penanda: CA = corporate action, Div = ex-date dividen, RS26 = alert informasional. Scroll/pinch untuk zoom, seret untuk geser. POC/Volume Profile tidak ditampilkan (belum lolos validasi).');
}
document.addEventListener('v2-theme', () => { if (stock) loadChart(); });

// ---------------------------------------------------------------- panels ----------------------------------------
const ln = (/** @type {string} */ k, /** @type {Node|string} */ v, /** @type {string} */ title = '') => h('div', { class: 'ln', title: title || null }, h('span', { class: 'muted' }, k), typeof v === 'string' ? h('span', { class: 'num' }, v) : v);

/** @param {Stock} S */
function renderOhlc(S) {
  if (isNA(S.price)) { naState($('p-ohlc'), 'NOT AVAILABLE', S.price.reason); return; }
  const p = S.price, I = isNA(S.indicators) ? null : S.indicators, fnet = p.foreign_buy != null && p.foreign_sell != null ? p.foreign_buy - p.foreign_sell : null;
  const above = (/** @type {number|null|undefined} */ ma) => (ma == null || !I ? '' : I.close > ma ? ' ▲' : ' ▼');
  mount($('p-ohlc'), h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '7px' } },
    h('div', { class: 'g4' }, ...[['Open', p.open], ['High', p.high], ['Low', p.low], ['Close', p.close]].map(([k, v]) => h('div', { class: 'kv' }, h('span', { class: 'k' }, String(k)), h('span', { class: 'v num' }, num(/** @type {number} */ (v)))))),
    ln('Volume (lembar)', num(p.volume)), ln('Nilai', rp(p.value)), ln('Frekuensi', num(p.frequency)),
    ln('Asing beli − jual (lembar)', h('span', { class: 'num ' + dir(fnet) }, fnet == null ? '—' : (fnet > 0 ? '+' : '') + num(fnet))),
    h('div', { class: 'muted', style: { fontSize: '10.5px', borderTop: '1px dashed var(--line)', paddingTop: '6px' } }, `Indikator (basis disesuaikan) · ${dd(I?.date)}`),
    I ? h('div', null,
      ln('SMA20 / SMA50 / SMA200', `${num(I.sma20)}${above(I.sma20)} · ${num(I.sma50)}${above(I.sma50)} · ${num(I.sma200)}${above(I.sma200)}`),
      ln('RSI14 · ADX14', `${num(I.rsi14, 1)} · ${num(I.adx14, 1)}`), ln('ATR14 (%)', `${num(I.atr14, 1)} (${pct(I.atr_pct, 2)})`),
      ln('Rasio nilai vs rata² 20h', num(I.value_ratio, 2) + '×'), ln('Nilai rata² 20h', rp(I.avg_value20)),
      ln('High / Low 52 minggu', `${num(I.high250)} / ${num(I.low250)}`), ln('Posisi range 20h', pct(I.range_pos20 * 100, 0))) : h('div', { class: 'muted' }, 'NOT AVAILABLE')));
}

/** @param {Stock} S */
function renderRs(S) {
  const I = isNA(S.indicators) ? null : S.indicators, R = S.stock_regime, L = S.levels;
  mount($('p-rs'), h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '7px' } },
    I ? h('div', null,
      ln('RS vs IHSG 60 hari', h('span', { class: 'num ' + dir(I.rs_jkse_60) }, spct(I.rs_jkse_60, 1)), 'perubahan 60h saham − perubahan 60h IHSG (indicators_daily.rs_jkse_60)'),
      ln('Perubahan 1h / 5h / 20h', h('span', { class: 'num' }, h('span', { class: dir(I.chg1) }, spct(I.chg1)), ' · ', h('span', { class: dir(I.chg5) }, spct(I.chg5)), ' · ', h('span', { class: dir(I.chg20) }, spct(I.chg20)))),
      ln('Perubahan 60h / 250h', h('span', { class: 'num' }, h('span', { class: dir(I.chg60) }, spct(I.chg60)), ' · ', h('span', { class: dir(I.chg250) }, spct(I.chg250))))) : null,
    h('div', { class: 'muted', style: { fontSize: '10.5px', borderTop: '1px dashed var(--line)', paddingTop: '6px' } }, 'Regime saham (engine classify.mjs, export V1)'),
    isNA(R) ? h('div', { class: 'muted' }, 'NOT AVAILABLE — ' + R.reason)
      : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px' } },
        h('div', null, h('span', { class: 'tag lg' }, R.label), R.confidence != null ? h('span', { class: 'muted', style: { fontSize: '11px' } }, ` keyakinan engine ${num(R.confidence * 100, 0)}%`) : null),
        R.explanation ? h('div', { class: 'ink2', style: { fontSize: '11.5px' } }, R.explanation) : null,
        ...(R.checklist || []).slice(0, 6).map(c => h('div', { class: 'ln', style: { fontSize: '11px' } }, h('span', { class: 'muted' }, `${c[1]}`), h('span', { class: c[4] ? 'up' : 'down' }, `${c[2]} ${c[4] ? '✓' : '✗'}`))),
        h('div', { class: 'muted', style: { fontSize: '10.5px' } }, `Sumber: ${R.source} · sesi ${dd(R.export_session)}`)),
    h('div', { class: 'muted', style: { fontSize: '10.5px', borderTop: '1px dashed var(--line)', paddingTop: '6px' } }, 'Support & resistance (export V1)'),
    isNA(L) ? h('div', { class: 'muted' }, 'NOT AVAILABLE — ' + L.reason)
      : h('div', null, ln('Resistance R1 / R2', `${num(L.R1)}${L.projected.R1 ? '*' : ''} · ${num(L.R2)}${L.projected.R2 ? '*' : ''}`), ln('Support S1 / S2', `${num(L.S1)} · ${num(L.S2)}`),
        ln('High/Low 20h · 60h', `${num(L.hi20)}/${num(L.lo20)} · ${num(L.hi60)}/${num(L.lo60)}`),
        L.projected.R1 || L.projected.R2 ? h('div', { class: 'muted', style: { fontSize: '10.5px' } }, '* level proyeksi engine') : null)));
}

/** @param {Stock} S */
function renderRs26(S) {
  const R = S.rs26, host = $('p-rs26');
  if (isNA(R)) { naState(host, 'NOT AVAILABLE', R.reason); return; }
  const kids = [h('div', { class: 'banner info' }, R.label)];
  if (S.market_regime === 'BEAR') kids.push(h('div', { class: 'banner warn' }, 'Regime pasar BEAR: belum ada bukti forward RS26 dalam kondisi BEAR.'));
  if (!R.rows.length) kids.push(h('div', { class: 'muted', style: { fontSize: '12px' } }, `Tidak ada alert RS26 untuk ${S.code} sejak forward validation dimulai.`));
  else kids.push(...R.rows.map(r => h('div', { class: 'mini-stat', style: { fontSize: '12px' } },
    ln('Sesi', dd(r.session)), ln('RS rating', String(r.rs_rating)), ln('RS line (= high 26 minggu)', num(r.rs_line, 4)), ln('Harga referensi', num(r.close)),
    ln('Regime saat alert', h('span', { class: r.regime === 'BEAR' ? 'down' : 'muted' }, r.regime)),
    ln('Outcome forward', r.outcome === 'PENDING' ? h('span', { class: 'warn' }, 'menunggu matang') : h('span', { class: dir(r.net) }, 'net ' + spct(r.net == null ? null : r.net * 100, 2))))));
  kids.push(h('div', { class: 'muted', style: { fontSize: '10.5px' } }, 'Tidak mengubah ranking, skor, entry, exit, maupun sizing. Hasil historis memiliki survivorship bias.'));
  mount(host, h('div', { class: 'panel-b', style: { gap: '8px' } }, ...kids));
}

/** screener card: the stored engine values for this stock (identical to its row in Stock Opportunity) @param {Stock} S */
function renderScr(S) {
  const scr = S.screener, host = $('p-scr');
  if (!('rank' in scr)) { naState(host, 'DI LUAR UNIVERSE SCREENER', `${scr.reason}. Universe sesi ini: ${num(scr.universe)} saham.`); return; }
  const ma = (/** @type {number|null} */ v) => (v == null ? h('span', { class: 'muted' }, '—') : h('span', { class: v ? 'up' : 'down' }, v ? 'di atas ▲' : 'di bawah ▼'));
  mount(host, h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '6px' } },
    h('div', { class: 'g3' },
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Rank engine'), h('span', { class: 'v num' }, `#${scr.rank}`, h('span', { class: 'muted', style: { fontSize: '11px' } }, ` / ${num(scr.universe)}`))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Skor'), h('span', { class: 'v num' }, h('span', { class: 'score' }, String(scr.score)))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi'), h('span', { class: 'v num', style: { fontSize: '13px' } }, dd(scr.date)))),
    ln('Harga (screener)', num(scr.price)),
    ln('Perubahan 1h · 20h', h('span', { class: 'num' }, h('span', { class: dir(scr.chg1) }, spct(scr.chg1)), ' · ', h('span', { class: dir(scr.chg20) }, spct(scr.chg20)))),
    ln('RS vs JKSE 60h', h('span', { class: 'num ' + dir(scr.rs_jkse_60) }, num(scr.rs_jkse_60, 1))),
    ln('Close vs MA20 · MA200', h('span', null, ma(scr.above_ma20), ' · ', ma(scr.above_ma200))),
    ln('Value ratio · nilai rata² 20h', `${scr.value_ratio == null ? '—' : num(scr.value_ratio, 2) + '×'} · ${scr.avg_value_bn == null ? '—' : 'Rp' + num(scr.avg_value_bn, 1) + ' M'}`),
    ln('RSI14 · ATR %', `${num(scr.rsi14, 0)} · ${num(scr.atr_pct, 1)}`),
    h('div', { class: 'note-s' }, S.score_detail.formula, '.'),
    h('div', { class: 'note-s' }, h('b', null, 'Rincian komponen skor: NOT AVAILABLE'), ' — ', S.score_detail.components.reason, '.'),
    h('div', { class: 'note-s' }, 'Perubahan % di kartu ini berbasis harga disesuaikan (engine); header memakai harga mentah vs prev, sehingga bisa berbeda pada hari corporate action.')));
}

/** sector position from the sector-rotation export (same source as the home panel) @param {Stock} S */
function renderSektor(S) {
  const C = S.sector_context, host = $('p-sek');
  if (isNA(C)) { naState(host, 'NOT AVAILABLE', C.reason); return; }
  const pos = (/** @type {import('./types.js').SectorPos|null} */ p, /** @type {string} */ lbl) => p
    ? h('div', { class: 'kv' }, h('span', { class: 'k' }, lbl),
      h('span', { class: 'v num' }, `#${p.rank}`, h('span', { class: 'muted', style: { fontSize: '11px' } }, ` / ${p.of}`)),
      h('span', { class: 'num', style: { fontSize: '11px' } }, 'RS ', h('span', { class: dir(p.rs) }, spct(p.rs, 2)), ' · ',
        p.delta_rank == null ? '—' : h('span', { class: dir(p.delta_rank) }, (p.delta_rank > 0 ? '▲' : p.delta_rank < 0 ? '▼' : '') + Math.abs(p.delta_rank) + ' peringkat')))
    : h('div', { class: 'kv' }, h('span', { class: 'k' }, lbl), h('span', { class: 'muted' }, 'sektor tidak ada di blok ini'));
  mount(host, h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '8px' } },
    h('div', null, h('span', { class: 'tag lg' }, C.sector), h('span', { class: 'muted', style: { fontSize: '11px' } }, ` · per ${dd(C.asof)}`)),
    h('div', { class: 'g2' }, pos(C.daily, 'Harian'), pos(C.fived, '5 hari')),
    h('div', { class: 'note-s' }, C.rule, '. ', h('b', null, C.note), `. Klasifikasi sektor per ${dd(C.sector_ref_as_of)}.`)));
}

/** which session every source represents; lagging ones flagged @param {Stock} S */
function renderSources(S) {
  const s = S.sessions, lag = new Set(S.lagging);
  /** @type {[keyof typeof s, string, string][]} */
  const rows = [['market', 'Sesi pasar terbaru', 'market_daily'], ['price', 'Harga', 'daily_prices'], ['indicators', 'Indikator', 'indicators_daily'],
    ['screener', 'Screener', 'screener_latest'], ['export_v1', 'Regime saham & S/R', 'export V1 (scope-data.SQ)'], ['sector_rotation', 'Rotasi sektor', 'sektor.ROT (export V1)'],
    ['lab_panel_to', 'Bukti lab (panel s/d)', 'lab_summary · mingguan'], ['profile_as_of', 'Profil/sektor (as of)', 'ref_stock_profile']];
  mount($('p-src'), h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '5px' } },
    ...rows.map(([key, k, src]) => h('div', { class: 'ln' }, h('span', null, k, h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ` · ${src}`)),
      h('span', { class: 'num ' + (s[key] == null ? 'muted' : lag.has(key) ? 'warn' : '') }, s[key] == null ? 'tidak tersedia' : dd(s[key]) + (lag.has(key) ? ' · tertinggal' : '')))),
    h('div', { class: 'note-s' },
      S.lagging.length ? `Tertinggal dari sesi pasar: ${S.lagging.join(', ')} — angka bagian itu mewakili sesi lamanya.` : 'Semua sumber harian mewakili sesi pasar yang sama.',
      ' Lab dan profil memang dijadwalkan lebih jarang (mingguan / referensi), bukan tanda gangguan.')));
}

/** @param {Stock} S */
function renderSetup(S) {
  const scr = S.screener, lab = S.lab, host = $('p-setup');
  mount($('f-setup'), `Lab: excess return 5 hari vs pasar, panel ${dd(lab.panel_from)}–${dd(lab.panel_to)}, universe ${lab.universe ?? '—'}, dihitung ${dt(lab.computed_at)}. `, h('b', null, 'Tanpa biaya transaksi, tanpa walk-forward — historis, bukan bukti forward.'));
  if (!('rank' in scr)) { naState(host, 'DI LUAR UNIVERSE SCREENER', scr.reason); return; }
  if (!scr.signals.length) { emptyState(host, `${S.code} masuk ranking (#${scr.rank}) tetapi tidak memiliki sinyal aktif pada sesi ${dd(scr.date)}.`); return; }
  const vcls = (/** @type {string} */ v) => (v === 'di atas pasar' ? 'up' : v === 'di bawah pasar' ? 'down' : 'muted');
  const main = lab.rows.filter(r => r.segment_type === 'all' || (r.segment_type === 'regime' && r.segment === S.market_regime));
  const top = h('div'), more = h('div');
  mount(host, h('div', { class: 'panel-b', style: { paddingBottom: '0' } },
    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } }, h('span', { class: 'muted', style: { fontSize: '11px' } }, `Sinyal aktif sesi ${dd(scr.date)}:`), ...scr.signals.map(s => h('span', { class: 'tag' }, s)),
      h('span', { class: 'muted', style: { fontSize: '11px', marginLeft: 'auto' } }, `rank #${scr.rank} / ${scr.universe} · skor ${scr.score} (formula engine, tidak diubah)`))),
    h('div', { class: 'panel-b', style: { gap: '4px' } }, h('div', { class: 'muted', style: { fontSize: '10.5px' } }, 'Definisi sinyal aktif (scripts/engine/signals.mjs — dibaca, tidak dievaluasi ulang):'),
      ...S.signal_defs.map(d => h('div', { class: 'sigdef' }, h('b', { class: 'num' }, d.signal),
        h('span', null, d.known ? `${d.name} — ${d.desc ?? ''}` : 'tidak ada di definisi engine saat ini', d.group ? h('span', { class: 'muted' }, ` · ${d.group}`) : '', d.in_lab ? '' : h('span', { class: 'tag', style: { marginLeft: '6px' } }, 'belum diuji lab'))))),
    top, h('details', { class: 'more' }, h('summary', null, `Konteks backtest historis — semua segmen (${lab.rows.length} baris: likuiditas, MA200, regime, tahun)`), more));
  /** @type {import('./v2.js').Col<import('./types.js').LabRow>[]} */
  const cols = [
    { key: 'signal', label: 'Sinyal', sort: r => r.signal, cell: r => h('span', { class: 'num', title: r.name }, r.signal) },
    { key: 'seg', label: 'Segmen', sort: r => r.segment_type + r.segment, cell: r => `${r.segment_type === 'all' ? 'semua' : r.segment_type}: ${r.segment}` },
    { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => num(r.n) },
    { key: 'win', label: 'Win', num: true, sort: r => r.win_pct, cell: r => pct(r.win_pct, 1) },
    { key: 'x5', label: 'Excess 5h', num: true, sort: r => r.x5, cell: r => h('span', { class: dir(r.x5) }, spct(r.x5, 2)) },
    { key: 'ci', label: 'CI 95%', num: true, cell: r => `${spct(r.x5_ci_lo, 2)} … ${spct(r.x5_ci_hi, 2)}` },
    { key: 'v', label: 'Verdict', sort: r => r.verdict, cell: r => h('span', { class: vcls(r.verdict) }, r.verdict) },
  ];
  table(top, { caption: 'Bukti Lab per sinyal (semua & regime saat ini)', rows: main, columns: cols, sortKey: 'signal', empty: 'Sinyal ini tidak ada di Validation Lab.' });
  table(more, { caption: 'Semua segmen Lab', rows: lab.rows, columns: cols, sortKey: 'signal' });
}

/** @param {Stock} S */
function renderCa(S) {
  const a = h('div'), b = h('div');
  mount($('p-ca'), a, h('div', { class: 'panel-f', style: { borderTop: '0' } }, 'Dividen (12 terakhir)'), b);
  table(a, { caption: 'Corporate action', rows: S.corporate_actions, sortKey: 'date', sortDir: -1, empty: 'Tidak ada corporate action tercatat.', columns: [
    { key: 'date', label: 'Tanggal', sort: r => r.date, cell: r => h('span', { class: 'num' }, dd(r.date)) },
    { key: 'kind', label: 'Jenis', cell: r => r.kind },
    { key: 'ratio', label: 'Rasio', num: true, cell: r => num(r.ratio, 4) },
    { key: 'pc', label: 'Close sebelum → acuan', num: true, cell: r => `${num(r.prior_close)} → ${num(r.reference_price)}` }] });
  table(b, { caption: 'Dividen', rows: S.dividends, sortKey: 'ex', sortDir: -1, empty: 'Tidak ada data dividen.', columns: [
    { key: 'ex', label: 'Ex-date', sort: r => r.ex_date, cell: r => h('span', { class: 'num' }, dd(r.ex_date)) },
    { key: 'dps', label: 'Dividen/saham', num: true, sort: r => r.dividend_per_share, cell: r => num(r.dividend_per_share, 2) },
    { key: 'fy', label: 'Tahun buku', cell: r => r.fiscal_year ?? '—' },
    { key: 'pay', label: 'Pembayaran', cell: r => h('span', { class: 'num muted' }, dd(r.payment_date)) }] });
}

/** @param {Stock} S */
function renderInsiders(S) {
  table($('p-ins'), { caption: 'Transaksi orang dalam', rows: S.insiders, sortKey: 'date', sortDir: -1, empty: 'Tidak ada transaksi orang dalam tercatat.', columns: [
    { key: 'date', label: 'Tanggal', sort: r => r.date, cell: r => h('span', { class: 'num' }, dd(r.date)) },
    { key: 'holder', label: 'Pihak', sort: r => r.holder, cell: r => h('span', { title: r.nationality ?? '' }, r.holder) },
    { key: 'act', label: 'Aksi', sort: r => r.action_type, cell: r => h('span', { class: r.action_type === 'buy' ? 'up' : r.action_type === 'sell' ? 'down' : 'muted' }, r.action_type) },
    { key: 'chg', label: 'Perubahan (lembar)', num: true, sort: r => r.change_shares, cell: r => h('span', { class: dir(r.change_shares) }, num(r.change_shares)) },
    { key: 'pct', label: 'Kepemilikan', num: true, sort: r => r.cur_pct, cell: r => pct(r.cur_pct, 2) },
    { key: 'px', label: 'Harga', num: true, cell: r => num(r.price) }] });
}

/** @param {Stock} S */
function renderKsei(S) {
  const K = S.ksei, host = $('p-ksei'), t = h('div');
  mount(host, h('div', { class: 'panel-b', style: { paddingBottom: '0', gap: '6px' } },
    h('div', { class: 'ln', style: { fontSize: '12px' } }, h('span', { class: 'muted' }, 'Snapshot daftar ≥1% (KSEI)'), h('span', { class: 'num' }, K.snapshot_date ? dd(K.snapshot_date) : 'tidak ada')),
    K.undated_5pct_rows ? h('div', { class: 'banner warn' }, `${num(K.undated_5pct_rows)} baris daftar ≥5% tanpa tanggal snapshot — tidak ditampilkan sebagai kepemilikan terkini.`) : null), t);
  table(t, { caption: 'Pemegang ≥1%', rows: K.holders_1pct, sortKey: 'pct', sortDir: -1, empty: 'Tidak ada pemegang ≥1% pada snapshot terakhir.', columns: [
    { key: 'name', label: 'Pemegang', sort: r => r.investor_name, cell: r => r.investor_name },
    { key: 'cls', label: 'Jenis', cell: r => h('span', { class: 'muted' }, `${r.investor_class ?? '—'} · ${r.local_foreign ?? '—'}`) },
    { key: 'sh', label: 'Lembar', num: true, sort: r => r.total_shares, cell: r => num(r.total_shares) },
    { key: 'pct', label: '%', num: true, sort: r => r.pct, cell: r => pct(r.pct, 2) }] });
}

async function loadOrderflow() {
  const host = $('p-of');
  /** @type {import('./types.js').StockOrderflow} */ let O;
  try { O = await api(`/api/v2/local/stock/${encodeURIComponent(code)}/orderflow?limit=15`); } catch (e) { errorState(host, e, loadOrderflow); return; }
  if (isNA(O)) { naState(host, 'NOT AVAILABLE', O.reason ?? ''); return; }
  const t = h('div');
  mount(host, t, h('div', { class: 'panel-f' }, O.note, '. Label: ', O.label, '. Data ini tidak pernah diterbitkan ke situs publik.'));
  table(t, { caption: 'Order flow per sesi', rows: O.sessions, sortKey: 'd', sortDir: -1, empty: 'Belum ada sesi terekam.', columns: [
    { key: 'd', label: 'Sesi', sort: r => r.trade_date, cell: r => h('span', { class: 'num muted' }, dd(r.trade_date)) },
    { key: 's', label: 'Status', cell: r => h('span', { class: 'tag ' + (r.status === 'FULL' ? 'up' : r.status === 'PARTIAL' ? 'warn' : 'down') }, r.status), },
    { key: 'cap', label: 'Capture', num: true, sort: r => r.capture_ratio_day, cell: r => pct(r.capture_ratio_day * 100, 0) },
    { key: 'rng', label: 'Terekam', cell: r => h('span', { class: 'num muted' }, r.trades ? `${r.first}–${r.last}` : 'DATA GAP') },
    { key: 'v', label: 'Nilai terekam', num: true, sort: r => r.value, cell: r => (r.trades ? rp(r.value) : h('span', { class: 'warn' }, 'DATA GAP')) },
    { key: 'b', label: 'Beli agresif', num: true, sort: r => r.buy_share_pct, cell: r => (r.buy_share_pct == null ? '—' : h('span', { class: r.buy_share_pct >= 55 ? 'up' : r.buy_share_pct <= 45 ? 'down' : '' }, pct(r.buy_share_pct, 0))) },
    { key: 'n', label: 'Transaksi', num: true, sort: r => r.trades, cell: r => num(r.trades) }] });
}

load();
