// @ts-check
// Research Center V2. Reads /api/v2/research*, formats only. Historical results and forward evidence are shown in
// separate sections; restricted (Ajaib-derived) studies arrive without metrics in public mode (stripped server-side).
import { api, h, s, mount, $, num, pct, spct, dd, dt, dir, isNA, loading, errorState, emptyState, naState, table, lineChart, renderNav, initTheme } from './v2.js';

/** @typedef {import('./types.js').Research} Research */
/** @typedef {import('./types.js').Study} Study */
/** @typedef {import('./types.js').Backtest} Backtest */
/** @typedef {import('./types.js').ResearchLab} ResearchLab */
/** @typedef {import('./types.js').RegimeStudyRow} RegimeStudyRow */

initTheme();
renderNav($('nav'), 'riset');

const STATUS_CLS = /** @type {Record<string, string>} */ ({ HYPOTHESIS: '', RESEARCHING: 'warn', VALIDATING: 'warn', PASSED: 'up', FAILED: 'down', 'FORWARD VALIDATION': 'info', 'PRODUCTION APPROVED': 'up' });
const badge = (/** @type {string} */ st) => h('span', { class: 'tag ' + (STATUS_CLS[st] ?? '') }, st);
const PALETTE = ['var(--info-strong)', 'var(--warn)', 'var(--up)', 'var(--ink-2)'];
/** @type {Set<string>} */ const picked = new Set();
/** @type {string|null} */ let statusFilter = null;
let sortKey = 'status', sortDir = 1;
/** @type {Research|null} */ let R = null;
/** @type {'public'|'local'} */ let MODE = 'public';

// ---------------------------------------------------------------- helpers ---------------------------------------
/** first numeric field of a metrics object, plus CI when present  @param {Record<string, any>|null|undefined} o */
function metricCell(o) {
  if (!o) return h('span', { class: 'muted' }, '—');
  const e = Object.entries(o).find(([k, v]) => k !== 'ci95' && typeof v === 'number');
  if (!e) return h('span', { class: 'muted' }, '—');
  const ci = Array.isArray(o.ci95) ? ` [${num(o.ci95[0], 2)} … ${num(o.ci95[1], 2)}]` : '';
  return h('span', { title: e[0] }, h('span', { class: dir(e[1]) }, num(e[1], /ic/i.test(e[0]) ? 4 : 2)), h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ci));
}
/** @param {number|null|undefined} v @param {number} [d] */
const n2 = (v, d = 2) => (v == null ? h('span', { class: 'muted' }, '—') : h('span', { class: dir(v) }, num(v, d)));
/** grouped vertical bars (SVG). Null values are drawn as gaps, never 0.
 * @param {Element} host @param {{ categories: string[], series: { label: string, values: (number|null)[] }[], ariaLabel: string, unit?: string }} o */
function bars(host, o) {
  const vals = /** @type {number[]} */ (o.series.flatMap(x => x.values).filter(v => v != null && Number.isFinite(v)));
  if (!vals.length) { naState(host, 'NOT AVAILABLE', 'Sumber tidak melaporkan nilai untuk perbandingan ini.'); return; }
  const W = 600, H = 170, padB = 18, padT = 10, lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
  const Y = (/** @type {number} */ v) => padT + (1 - (v - lo) / span) * (H - padT - padB);
  const gw = W / o.categories.length, bw = Math.max(3, (gw - 8) / o.series.length);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': o.ariaLabel, style: `height:${H}px` });
  svg.append(s('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: 'grid' }));
  o.categories.forEach((c, i) => {
    o.series.forEach((ser, j) => {
      const v = ser.values[i]; if (v == null || !Number.isFinite(v)) return;
      const r = s('rect', { x: i * gw + 4 + j * bw, y: Math.min(Y(v), Y(0)), width: bw - 1, height: Math.max(1, Math.abs(Y(v) - Y(0))), style: `fill:${PALETTE[j % PALETTE.length]}` });
      const t = s('title', {}); t.textContent = `${ser.label} · ${c}: ${num(v, 2)}${o.unit ?? ''}`; r.append(t); svg.append(r);
    });
    const tx = s('text', { x: i * gw + gw / 2, y: H - 4, 'text-anchor': 'middle' }); tx.textContent = c; svg.append(tx);
  });
  const legend = h('div', { class: 'legend' }, ...o.series.map((x, j) => h('span', null, h('i', { style: { background: PALETTE[j % PALETTE.length], height: '8px' } }), x.label)));
  mount(host, svg, legend);
}

// ---------------------------------------------------------------- load ------------------------------------------
async function load() {
  ['p-studies', 'p-cmp', 'p-bt', 'p-lab', 'p-rs', 'p-fwd', 'p-tl'].forEach(id => loading($(id), 3));
  try {
    const [meta, research] = await Promise.all([api('/api/v2/meta'), api('/api/v2/research')]);
    MODE = /** @type {any} */ (meta).mode; R = /** @type {Research} */ (research);
  } catch (e) { ['p-studies', 'p-cmp', 'p-bt', 'p-fwd', 'p-tl'].forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data riset tidak dapat dimuat.')); return; }
  const res = /** @type {Research} */ (R);
  renderHead(res); renderChips(res); renderStudies(); renderCompare(); renderTimeline(res); renderForward(res);
  loadBacktests(res); loadLab(); loadRegimeStudy();
  if (location.hash === '#forward') $('forward').scrollIntoView();
}

/** @param {Research} res */
function renderHead(res) {
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Research Center'), h('span', { class: 'v' }, `${res.studies.length} studi · kurasi ${dd(res.curated_at)}`)),
    ...res.statuses.filter(st => res.counts[st]).map(st => h('div', { class: 'kv' }, h('span', { class: 'k' }, st), h('span', { class: 'v num' }, String(res.counts[st])))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'PRODUCTION APPROVED'), h('span', { class: 'v num' }, String(res.counts['PRODUCTION APPROVED'] ?? 0))),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (MODE === 'local' ? 'warn' : 'ok') }), MODE === 'local' ? 'MODE LOKAL — studi berbasis data Ajaib tampil lengkap' : 'MODE PUBLIK — metrik studi berbasis data Ajaib disembunyikan')));
  const G = /** @type {any} */ (res).registry;
  mount($('caveats'), 'Catatan: ' + res.caveats.join(' · ') + '.', G ? h('div', { style: { marginTop: '4px', fontWeight: '400' } },
    `Registry v${G.version ?? '—'} · kurasi ${dd(G.curated_at)} · sha256 ${String(G.sha256).slice(0, 12)}… · ${G.versioning}. ${G.trace_rule}. Riwayat Validation Lab: NOT AVAILABLE (${G.lab_history.reason}).`) : '');
}

/** @param {Research} res */
function renderChips(res) {
  const mk = (/** @type {string|null} */ st, /** @type {string} */ label) => h('button', { class: 'btn', type: 'button', 'aria-pressed': String(statusFilter === st),
    style: statusFilter === st ? { background: 'var(--panel-3)', fontWeight: '600' } : null,
    onclick: () => { statusFilter = st; renderChips(res); renderStudies(); } }, label);
  mount($('chips'), mk(null, `Semua ${res.studies.length}`), ...res.statuses.map(st => mk(st, `${st} ${res.counts[st] ?? 0}`)));
  const sel = /** @type {HTMLSelectElement} */ ($('rprog'));
  if (sel.options.length <= 1) for (const p of [...new Set(res.studies.map(x => x.program).filter(Boolean))]) sel.append(h('option', { value: /** @type {string} */ (p) }, /** @type {string} */ (p)));
  sel.onchange = renderStudies; /** @type {HTMLInputElement} */ ($('rq')).oninput = renderStudies;
}

// ---------------------------------------------------------------- studies table ---------------------------------
const COLS = /** @type {{ key: string, label: string, num?: boolean, sort?: (x: Study) => any }[]} */ ([
  { key: 'pick', label: 'Banding' },
  { key: 'name', label: 'Studi', sort: x => x.name },
  { key: 'metric', label: 'Metrik' },
  { key: 'n', label: 'n', num: true, sort: x => x.sample?.n_oos ?? x.sample?.events ?? null },
  { key: 'is', label: 'In-sample', num: true },
  { key: 'oos', label: 'Out-of-sample [CI 95 %]', num: true },
  { key: 'excess', label: 'Excess', num: true, sort: x => x.excess_return ?? null },
  { key: 'win', label: 'Win %', num: true, sort: x => x.win_rate_pct ?? null },
  { key: 'med', label: 'Median', num: true, sort: x => x.median_return ?? null },
  { key: 'dd', label: 'Max DD %', num: true, sort: x => x.max_drawdown_pct ?? null },
  { key: 'cost', label: 'Biaya' },
  { key: 'reg', label: 'Regime BULL / SIDEWAYS / BEAR' },
  { key: 'ev', label: 'Angka di sumber', sort: x => { const e = /** @type {any} */ (x).evidence; return e?.checked ? e.found / e.checked : null; } },
  { key: 'status', label: 'Status', sort: x => (R?.statuses ?? []).indexOf(x.status) },
  { key: 'more', label: '' },
]);
function renderStudies() {
  const res = /** @type {Research} */ (R); const host = $('p-studies');
  const q = /** @type {HTMLInputElement} */ ($('rq')).value.trim().toLowerCase(), prog = /** @type {HTMLSelectElement} */ ($('rprog')).value;
  const col = COLS.find(c => c.key === sortKey);
  const rows = res.studies.filter(x => (!statusFilter || x.status === statusFilter) && (!prog || x.program === prog) && (!q || (x.name + ' ' + (x.hypothesis ?? '')).toLowerCase().includes(q)))
    .sort((a, b) => { const x = col?.sort?.(a), y = col?.sort?.(b); return (x == null ? 1 : y == null ? -1 : x > y ? 1 : x < y ? -1 : a.name.localeCompare(b.name)) * (x == null || y == null ? 1 : sortDir); });
  mount($('rhint'), `${rows.length} dari ${res.studies.length} studi`);
  const thead = h('thead', null, h('tr', null, ...COLS.map(c => h('th', { class: c.num ? 'r' : '', scope: 'col', 'aria-sort': c.sort ? (c.key === sortKey ? (sortDir > 0 ? 'ascending' : 'descending') : 'none') : null },
    c.sort ? h('button', { type: 'button', onclick: () => { sortDir = sortKey === c.key ? -sortDir : (c.num ? -1 : 1); sortKey = c.key; renderStudies(); } }, c.label) : c.label))));
  const tbody = h('tbody');
  for (const x of rows) {
    const detail = h('tr', { hidden: true }, h('td', { colspan: String(COLS.length), style: { whiteSpace: 'normal', background: 'var(--panel-2)' } }, studyDetail(x)));
    const can = !x.metrics_hidden && !!(x.annual || x.regimes || x.distribution);
    const cb = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'aria-label': 'Bandingkan ' + x.name, disabled: !can || (!picked.has(x.id) && picked.size >= 4) ? true : null, title: can ? 'Bandingkan (maks. 4)' : 'Tidak ada seri tahunan/regime untuk dibandingkan' }));
    cb.checked = picked.has(x.id);
    cb.onchange = () => { if (cb.checked) picked.add(x.id); else picked.delete(x.id); renderStudies(); renderCompare(); };
    const more = h('button', { class: 'btn', type: 'button', 'aria-expanded': 'false', onclick: () => { const open = detail.hidden; detail.hidden = !open; more.setAttribute('aria-expanded', String(open)); mount(more, open ? 'Tutup' : 'Detail'); } }, 'Detail');
    const r = x.regimes;
    tbody.append(h('tr', null,
      h('td', null, cb),
      h('td', { style: { whiteSpace: 'normal', minWidth: '220px' } }, h('div', null, h('b', null, x.name)), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, x.program ?? ''),
        x.restricted ? h('span', { class: 'tag warn', style: { marginTop: '3px' } }, 'DATA AJAIB · RESEARCH ONLY') : null),
      h('td', { class: 'wrap', style: { minWidth: '160px' } }, x.metrics_hidden ? h('span', { class: 'muted' }, x.metrics_hidden) : (x.metric ?? '—')),
      h('td', { class: 'r num' }, x.sample?.n_oos != null ? num(x.sample.n_oos) : x.sample?.events != null ? num(x.sample.events) + ' ev' : '—'),
      h('td', { class: 'r num' }, metricCell(x.in_sample)),
      h('td', { class: 'r num' }, metricCell(x.out_of_sample)),
      h('td', { class: 'r num' }, n2(x.excess_return)), h('td', { class: 'r num' }, x.win_rate_pct == null ? n2(null) : pct(x.win_rate_pct, 1)),
      h('td', { class: 'r num' }, n2(x.median_return)), h('td', { class: 'r num' }, n2(x.max_drawdown_pct, 1)),
      h('td', { title: x.costs_note ?? '' }, x.costs_included == null ? '—' : x.costs_included ? h('span', { class: 'up' }, 'ya') : h('span', { class: 'warn' }, 'tidak')),
      h('td', { class: 'num' }, r ? h('span', null, n2(r.BULL), ' / ', n2(r.SIDEWAYS), ' / ', n2(r.BEAR)) : h('span', { class: 'muted' }, '—')),
      h('td', null, evCell(x)),
      h('td', null, badge(x.status)),
      h('td', null, more)));
    tbody.append(detail);
  }
  if (!rows.length) tbody.append(h('tr', null, h('td', { colspan: String(COLS.length) }, h('div', { class: 'state' }, 'Tidak ada studi dengan filter ini.'))));
  mount(host, h('div', { class: 'tw' }, h('table', { class: 'tbl' }, h('caption', { class: 'sr' }, 'Registry studi riset'), thead, tbody)));
}
/** traceability badge: how many headline numbers were found literally in the cited documents @param {Study} x */
function evCell(x) {
  const e = /** @type {any} */ (x).evidence;
  if (!e) return h('span', { class: 'muted' }, '—');
  if (!e.checked) return h('span', { class: 'muted', title: 'tidak ada angka utama untuk diperiksa' }, 'tanpa angka');
  const all = e.found === e.checked;
  return h('span', { class: 'tag ' + (all ? 'up' : 'warn'), title: all ? 'semua angka utama ditemukan di dokumen sumber' : 'ada angka yang tidak ditemukan di dokumen sumber — cek manual' }, `${e.found}/${e.checked}`);
}
/** @param {Study} x */
function studyDetail(x) {
  return h('div', { style: { display: 'grid', gap: '6px', fontSize: '12px', padding: '4px 2px' } },
    h('div', null, h('b', null, 'Hipotesis: '), x.hypothesis ?? '—'),
    h('div', null, h('b', null, 'Status: '), badge(x.status), ' ', x.status_note ?? '', x.decision_date ? ` · keputusan ${dd(x.decision_date)}` : ''),
    x.definition ? h('div', null, h('b', null, 'Definisi: '), h('span', { class: 'num' }, `${x.definition.version}${x.definition.sha256_prefix ? ' · sha256 ' + x.definition.sha256_prefix + '…' : ''}`)) : null,
    x.sample ? h('div', null, h('b', null, 'Sampel: '), [x.sample.n_oos != null ? num(x.sample.n_oos) : null, x.sample.dates_oos ? num(x.sample.dates_oos) + ' tanggal' : null, x.sample.events ? num(x.sample.events) + ' event' : null, x.sample.sessions ? x.sample.sessions + ' sesi' : null].filter(Boolean).join(' · '), ' — ', x.sample.unit) : null,
    x.costs_note ? h('div', null, h('b', null, 'Biaya: '), x.costs_note, x.walk_forward ? ' · walk-forward: ya' : ' · walk-forward: tidak') : null,
    x.regime_note ? h('div', null, h('b', null, 'Catatan regime: '), x.regime_note) : null,
    x.metrics_hidden ? h('div', { class: 'warn' }, x.metrics_hidden) : null,
    /** @type {any} */ (x).evidence ? h('div', null, h('b', null, 'Penelusuran angka: '), (() => { const e = /** @type {any} */ (x).evidence;
      return e.checked ? (e.found === e.checked ? `${e.found}/${e.checked} angka utama ditemukan tertulis di dokumen sumber (${e.readable_sources}/${e.sources} dokumen terbaca)` : h('span', { class: 'warn' }, `${e.found}/${e.checked} ditemukan; TIDAK ditemukan: ${e.missing.map((/** @type {any} */ m) => `${m.label} ${m.value}`).join(', ')} — cek manual`)) : 'tidak ada angka utama untuk diperiksa'; })()) : null,
    x.sources?.length ? h('div', null, h('b', null, 'Sumber:'), h('ul', { style: { margin: '4px 0 0', paddingLeft: '18px' } }, ...x.sources.map(src => h('li', null, h('span', { class: 'num' }, src.path), ' — ', src.ref)))) : null);
}

// ---------------------------------------------------------------- comparison ------------------------------------
function renderCompare() {
  const res = /** @type {Research} */ (R), host = $('p-cmp');
  const sel = res.studies.filter(x => picked.has(x.id));
  if (sel.length < 2) { emptyState(host, sel.length ? 'Pilih minimal 1 studi lagi (maks. 4) lewat kotak centang "Banding".' : 'Centang 2–4 studi di tabel registry untuk membandingkan tahunan, regime, dan distribusi.'); return; }
  const metrics = [...new Set(sel.map(x => x.metric))];
  const years = [...new Set(sel.flatMap(x => Object.keys(x.annual ?? {})))].sort();
  const annHost = h('div'), regHost = h('div'), distHost = h('div');
  const withDist = sel.filter(x => x.distribution);
  mount(host, h('div', { class: 'panel-b' },
    metrics.length > 1 ? h('div', { class: 'banner warn' }, 'Studi yang dipilih memakai metrik berbeda: ' + metrics.join(' · ') + '. Bandingkan arah, bukan besaran.') : null,
    h('div', { class: 'tw' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Studi'), h('th', { class: 'r' }, 'n'), h('th', { class: 'r' }, 'OOS'), h('th', { class: 'r' }, 'Excess'), h('th', { class: 'r' }, 'Win %'), h('th', { class: 'r' }, 'Median'), h('th', { class: 'r' }, 'Max DD %'), h('th', null, 'Biaya'), h('th', null, 'Status'))),
      h('tbody', null, ...sel.map((x, j) => h('tr', null, h('td', null, h('i', { style: { display: 'inline-block', width: '10px', height: '10px', background: PALETTE[j], marginRight: '6px' } }), x.name),
        h('td', { class: 'r num' }, num(x.sample?.n_oos ?? null)), h('td', { class: 'r num' }, metricCell(x.out_of_sample)), h('td', { class: 'r num' }, n2(x.excess_return)),
        h('td', { class: 'r num' }, x.win_rate_pct == null ? '—' : pct(x.win_rate_pct, 1)), h('td', { class: 'r num' }, n2(x.median_return)), h('td', { class: 'r num' }, n2(x.max_drawdown_pct, 1)),
        h('td', null, x.costs_included ? 'ya' : 'tidak'), h('td', null, badge(x.status))))))),
    h('div', { class: 'row' },
      h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Kinerja tahunan (metrik masing-masing studi)'), annHost),
      h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Breakdown regime (OOS)'), regHost)),
    withDist.length ? h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Distribusi return (% event per bucket)'), distHost) : h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Distribusi return: tidak dilaporkan oleh studi yang dipilih.'),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Equity curve & drawdown hanya ada untuk backtest portofolio (panel di bawah); studi event tidak melaporkan seri equity.')));
  bars(annHost, { ariaLabel: 'Kinerja tahunan', categories: years, series: sel.map(x => ({ label: x.name, values: years.map(y => x.annual?.[y] ?? null) })) });
  bars(regHost, { ariaLabel: 'Breakdown regime', categories: ['BULL', 'SIDEWAYS', 'BEAR'], series: sel.map(x => ({ label: x.name, values: ['BULL', 'SIDEWAYS', 'BEAR'].map(k => x.regimes?.[k] ?? null) })) });
  if (withDist.length) bars(distHost, { ariaLabel: 'Distribusi return', unit: ' %', categories: /** @type {any} */ (withDist[0].distribution).buckets, series: withDist.map(x => ({ label: x.name, values: /** @type {any} */ (x.distribution).pct })) });
}

// ---------------------------------------------------------------- backtest --------------------------------------
/** @param {Research} res */
function loadBacktests(res) {
  const sel = /** @type {HTMLSelectElement} */ ($('btsel'));
  if (!res.backtests.length) { naState($('p-bt'), 'NOT AVAILABLE', 'Belum ada run backtest di bt_runs.'); return; }
  mount(sel, ...res.backtests.map(b => h('option', { value: String(b.run_id) }, `#${b.run_id} ${b.name}`)));
  const go = async () => { loading($('p-bt'), 4); try { renderBacktest(await api('/api/v2/research/backtest/' + sel.value)); } catch (e) { errorState($('p-bt'), e, go); } };
  sel.onchange = go; go();
}
/** @param {Backtest} b */
function renderBacktest(b) {
  const m = b.metrics || {}, eq = h('div'), ddh = h('div'), ann = h('div'), dist = h('div');
  const kv = (/** @type {string} */ k, /** @type {Node|string} */ v) => h('div', { class: 'kv' }, h('span', { class: 'k' }, k), h('span', { class: 'v num' }, v));
  mount($('p-bt'), h('div', { class: 'panel-b' },
    h('div', { class: 'g4' }, kv('Periode', m.period ?? '—'), kv('Total return', h('span', { class: dir(m.total_return_pct) }, spct(m.total_return_pct, 2))), kv('CAGR', h('span', { class: dir(m.cagr_pct) }, spct(m.cagr_pct, 2))), kv('Max drawdown', h('span', { class: 'down' }, pct(m.max_drawdown_pct, 2)))),
    h('div', { class: 'g4' }, kv('Trades', num(m.trades)), kv('Win rate', pct(m.win_rate_pct, 1)), kv('Profit factor', num(m.profit_factor, 2)), kv('Sharpe', num(m.sharpe, 2))),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, `Biaya: ${b.costs ? `beli ${num(b.costs.buy * 100, 2)} % · jual ${num(b.costs.sell * 100, 2)} % · slippage ${num(b.costs.slippageBps)} bps` : 'tidak tercatat'} · walk-forward: tidak · data s/d ${dd(b.data_to)} · ${m.caveats ?? ''}`),
    h('div', { class: 'row' }, h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Equity (Rp)'), eq), h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Drawdown dari puncak (%)'), ddh)),
    h('div', { class: 'row' }, h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Return tahunan (%) — tersimpan di metrik run'), ann),
      h('div', null, h('div', { class: 'muted', style: { fontSize: '11px' } }, `Distribusi return per trade · n ${num(b.distribution.n)} · median ${spct(b.distribution.median_pct, 2)}`), dist))));
  lineChart(eq, { ariaLabel: 'Equity backtest', height: 140, xLabels: b.equity.map(x => x.date.slice(0, 7)), series: [{ values: b.equity.map(x => x.equity), cls: 'line-info', label: 'Equity' }] });
  lineChart(ddh, { ariaLabel: 'Drawdown backtest', height: 140, xLabels: b.drawdown.map(x => x.date.slice(0, 7)), refs: [{ y: 0, cls: 'grid', label: '0' }], series: [{ values: b.drawdown.map(x => x.dd_pct), cls: 'line-warn', label: 'Drawdown' }] });
  const yrs = Object.keys(b.annual_return_pct ?? {}).sort();
  bars(ann, { ariaLabel: 'Return tahunan', unit: ' %', categories: yrs, series: [{ label: b.name, values: yrs.map(y => (b.annual_return_pct ?? {})[y] ?? null) }] });
  bars(dist, { ariaLabel: 'Distribusi return per trade', categories: b.distribution.buckets.map(x => x.label), series: [{ label: 'jumlah trade', values: b.distribution.buckets.map(x => x.n) }] });
}

// ---------------------------------------------------------------- lab explorer ----------------------------------
async function loadLab() {
  const sig = /** @type {HTMLSelectElement} */ ($('lsig')), seg = /** @type {HTMLSelectElement} */ ($('lseg'));
  const qs = new URLSearchParams(); if (sig.value) qs.set('signal', sig.value); qs.set('segment_type', seg.value || 'all');
  loading($('p-lab'), 4);
  try {
    /** @type {ResearchLab} */ const L = await api('/api/v2/research/lab?' + qs);
    if (sig.options.length <= 1) for (const x of L.signals) sig.append(h('option', { value: x.signal }, `${x.signal} — ${x.name}`));
    if (!seg.options.length) for (const t of L.segment_types) seg.append(h('option', { value: t, selected: t === 'all' ? true : null }, t));
    sig.onchange = loadLab; seg.onchange = loadLab;
    mount($('lhint'), `${L.rows.length} baris · panel ${dd(L.meta.panel_from)}–${dd(L.meta.panel_to)} · ${L.meta.universe ?? ''}`);
    const vcls = (/** @type {string} */ v) => (v === 'di atas pasar' ? 'up' : v === 'di bawah pasar' ? 'down' : 'muted');
    table($('p-lab'), { caption: 'Validation Lab', rows: L.rows, sortKey: 'x5', sortDir: -1, empty: 'Tidak ada baris untuk filter ini.', columns: [
      { key: 'sig', label: 'Sinyal', sort: r => r.signal, cell: r => h('span', { class: 'num', title: r.name }, r.signal) },
      { key: 'seg', label: 'Segmen', sort: r => r.segment, cell: r => r.segment },
      { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => num(r.n) },
      { key: 'win', label: 'Win %', num: true, sort: r => r.win_pct, cell: r => pct(r.win_pct, 1) },
      { key: 'x5', label: 'Excess 5h', num: true, sort: r => r.x5, cell: r => h('span', { class: dir(r.x5) }, spct(r.x5, 2)) },
      { key: 'ci', label: 'CI 95 %', num: true, cell: r => `${num(r.x5_ci_lo, 2)} … ${num(r.x5_ci_hi, 2)}` },
      { key: 'yr', label: 'Tahun +', num: true, cell: r => `${r.years_pos ?? '—'}/${r.years_total ?? '—'}` },
      { key: 'v', label: 'Verdict', sort: r => r.verdict, cell: r => h('span', { class: vcls(r.verdict) }, r.verdict) },
    ] });
  } catch (e) { errorState($('p-lab'), e, loadLab); }
}

// ---------------------------------------------------------------- regime study ----------------------------------
async function loadRegimeStudy() {
  loading($('p-rs'), 4);
  try {
    /** @type {{ rows: RegimeStudyRow[], unit: string }} */ const RS = await api('/api/v2/research/regime-study');
    const sel = /** @type {HTMLSelectElement} */ ($('rsstrat'));
    if (sel.options.length <= 1) for (const st of [...new Set(RS.rows.map(r => r.strategy))]) sel.append(h('option', { value: st }, st));
    const p = (/** @type {number|null} */ v) => (v == null ? null : v * 100); // stored as fractions → shown as %
    const vcls = (/** @type {string} */ v) => (v === 'di atas pasar' ? 'up' : v === 'di bawah pasar' ? 'down' : 'muted');
    const t = table($('p-rs'), { caption: 'Regime study', rows: RS.rows, sortKey: 'st', empty: 'Tidak ada baris.', columns: [
      { key: 'st', label: 'Strategi', sort: r => r.strategy + r.regime, cell: r => h('span', { class: 'num' }, r.strategy) },
      { key: 'rg', label: 'Regime', sort: r => r.regime, cell: r => h('span', { class: r.regime === 'BEAR' ? 'down' : r.regime === 'BULL' ? 'up' : 'muted' }, r.regime) },
      { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => num(r.n) },
      { key: 'w', label: 'Win 1h', num: true, sort: r => r.win1, cell: r => pct(p(r.win1), 1) },
      { key: 'x1', label: 'Excess 1h', num: true, sort: r => r.x1, cell: r => h('span', { class: dir(r.x1) }, spct(p(r.x1), 2)) },
      { key: 'ci', label: 'CI 95 %', num: true, cell: r => `${num(p(r.ci_lo), 2)} … ${num(p(r.ci_hi), 2)}` },
      { key: 'r5', label: 'Return 5h', num: true, sort: r => r.r5, cell: r => h('span', { class: dir(r.r5) }, spct(p(r.r5), 2)) },
      { key: 'v', label: 'Verdict', sort: r => r.verdict, cell: r => h('span', { class: vcls(r.verdict) }, r.verdict) },
    ] });
    sel.onchange = () => t.update(RS.rows.filter(r => !sel.value || r.strategy === sel.value));
  } catch (e) { errorState($('p-rs'), e, loadRegimeStudy); }
}

// ---------------------------------------------------------------- forward validation ----------------------------
/** @param {Research} res */
async function renderForward(res) {
  const host = $('p-fwd'), F = res.forward;
  const rs = isNA(F) ? null : F.rs26;
  const bar = (/** @type {number} */ v, /** @type {number} */ t) => h('div', { class: 'track', style: { flex: 'none', height: '6px' } }, h('i', { style: { width: Math.min(100, v / t * 100).toFixed(1) + '%', background: 'var(--info-strong)' } }));
  const pocHost = h('div');
  mount(host, h('div', { class: 'panel-b' },
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Bagian ini HANYA berisi bukti forward (out-of-time, sesudah definisi dikunci). Hasil historis di atas bukan bukti forward.'),
    rs ? h('div', { class: 'g2' },
      h('div', null, h('div', { class: 'ln' }, h('b', null, `RS26 ${rs.definition ?? ''} · mulai ${dd(rs.start)}`), h('span', { class: 'tag info' }, rs.status)),
        h('div', { class: 'ln num', style: { fontSize: '12px' } }, h('span', { class: 'muted' }, 'Sesi'), `${rs.sessions ?? '—'} / ${rs.sessions_target}`), bar(rs.sessions ?? 0, rs.sessions_target),
        h('div', { class: 'ln num', style: { fontSize: '12px', marginTop: '6px' } }, h('span', { class: 'muted' }, 'Sinyal matang & layak'), `${rs.matured} / ${rs.matured_target}`), bar(rs.matured, rs.matured_target),
        h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '6px' } }, `${rs.signals} sinyal tercatat. Hasil forward belum ada — evaluasi formal hanya bila KEDUANYA terpenuhi: 60 sesi DAN 300 sinyal matang & layak. INFORMATIONAL ONLY.`)),
      h('div', null, h('b', null, 'Order flow fase 1 — sesi terekam'),
        isNA(res.orderflow_sessions) ? h('div', { class: 'muted' }, res.orderflow_sessions.reason)
          : h('div', null, ...res.orderflow_sessions.tally.map(t => h('div', { class: 'ln num' }, h('span', { class: 'tag ' + (t.status === 'COMPLETE' ? 'up' : 'warn') }, t.status), `${t.n} sesi`)),
            h('div', { class: 'muted', style: { fontSize: '11px' } }, 'RESEARCH ONLY. Belum ada sesi COMPLETE; holdout dan validasi menunggu owner.')),
        h('div', { style: { marginTop: '8px' } }, h('b', null, 'POC POCPX@2.1 — pengambilan data'), pocHost)))
      : h('div', { class: 'state' }, h('span', { class: 'na' }, 'NOT AVAILABLE'), h('span', null, 'rs26.db tidak ditemukan'))));
  if (MODE !== 'local') { mount(pocHost, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Progres hanya tersedia di mode lokal (data 1 menit dari terminal Ajaib).')); return; }
  try {
    /** @type {any} */ const P = await api('/api/v2/local/research/poc-progress');
    mount(pocHost, isNA(P) ? h('div', { class: 'muted' }, P.reason) : h('div', { style: { fontSize: '12px' } },
      ...P.by_status.map((/** @type {any} */ x) => h('div', { class: 'ln num' }, h('span', null, x.status), `${x.n} saham · ${num(x.bars)} bar`)),
      h('div', { class: P.paused ? 'warn' : 'muted', style: { fontSize: '11px' } }, `${P.paused ? 'DIJEDA (file PAUSE ada)' : 'tidak dijeda'} · target ${P.target_stocks} saham · belum ada metrik POC`)));
  } catch (e) { errorState(pocHost, e); }
}

// ---------------------------------------------------------------- timeline --------------------------------------
/** @param {Research} res */
function renderTimeline(res) {
  const items = res.studies.filter(x => x.decision_date).sort((a, b) => String(b.decision_date).localeCompare(String(a.decision_date)) || a.name.localeCompare(b.name));
  const groups = new Map(); for (const x of items) (groups.get(x.decision_date) || groups.set(x.decision_date, []).get(x.decision_date)).push(x);
  const open = res.studies.filter(x => !x.decision_date);
  mount($('p-tl'), h('div', { class: 'panel-b' },
    ...[...groups].map(([d, xs]) => h('div', { style: { display: 'grid', gridTemplateColumns: '96px 1fr', gap: '8px', borderLeft: '2px solid var(--line)', paddingLeft: '10px' } },
      h('span', { class: 'num muted' }, dd(d)),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } }, ...xs.slice(0, 6).map((/** @type {Study} */ x) => h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } }, badge(x.status), h('span', null, x.name))),
        xs.length > 6 ? h('span', { class: 'muted', style: { fontSize: '11px' } }, `+${xs.length - 6} studi lain pada tanggal ini (lihat registry)`) : null))),
    open.length ? h('div', { style: { borderLeft: '2px dashed var(--line)', paddingLeft: '10px' } }, h('span', { class: 'muted', style: { fontSize: '11px' } }, 'Belum ada keputusan: '),
      ...open.map(x => h('span', { style: { marginRight: '10px' } }, badge(x.status), ' ', x.name))) : null));
}

load();
