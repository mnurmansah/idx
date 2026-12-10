// @ts-check
// Beranda V2 — Market Intelligence. Reads /api/v2/home (+ /api/v2/local/* in local mode). Formats only.
import { api, h, mount, $, num, pct, spct, rp, dir, dt, dd, regimeTag, isNA, loading, errorState, naState, emptyState, table, lineChart, renderNav, initTheme, freshness, stockLink } from './v2.js';

/** @typedef {import('./types.js').Home} Home */
/** @typedef {import('./types.js').Market} Market */
/** @typedef {import('./types.js').OpportunityRow} OpportunityRow */

initTheme();
renderNav($('nav'), 'home');
const PANELS = ['p-regime', 'p-breadth', 'p-sektor', 'p-opp', 'p-setup', 'p-rs26', 'p-of', 'p-ai', 'p-health'];

/** run one panel renderer; a failure stays inside that panel */
function safe(/** @type {string} */ id, /** @type {() => void} */ fn) { try { fn(); } catch (e) { console.error(id, e); errorState($(id), e); } }

async function load() {
  PANELS.forEach(id => loading($(id)));
  /** @type {Home} */ let home;
  try { home = await api('/api/v2/home?limit=400'); }
  catch (e) { PANELS.forEach(id => errorState($(id), e, load)); mount($('status'), h('span', { class: 'down' }, 'Data tidak dapat dimuat.')); return; }
  safe('status', () => renderStatus(home));
  safe('p-regime', () => renderRegime(home.market));
  safe('p-breadth', () => renderBreadth(home.market));
  safe('p-sektor', () => renderSectors(home));
  safe('p-opp', () => renderOpportunity(home));
  safe('p-setup', () => renderSetups(home));
  safe('p-rs26', () => renderRs26(home));
  safe('p-health', () => renderHealth(home));
  safe('p-ai', () => renderLearning(home, null));
  if (home.mode === 'local') loadLocal(home); else naState($('p-of'), 'HANYA MODE LOKAL', 'Data order flow & recorder berasal dari terminal Ajaib (penggunaan pribadi). Server publik tidak menyediakan endpoint-nya. Jalankan server dengan --mode local.');
}

// ---------------------------------------------------------------- status bar ------------------------------------
/** @param {Home} home */
function renderStatus(home) {
  const m = home.market, b = m.breadth;
  mount($('status'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'IHSG · ' + dd(m.session)), h('span', { class: 'v big num' }, num(m.ihsg.close, 2), ' ', h('span', { class: dir(m.ihsg.chg_pct), style: { fontSize: '13px' } }, spct(m.ihsg.chg_pct, 2)))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Regime'), regimeTag(m.regime.value)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Naik / Turun'), h('span', { class: 'v num' }, h('span', { class: 'up' }, num(b.advancers)), h('span', { class: 'muted' }, ' / '), h('span', { class: 'down' }, num(b.decliners)))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, '> MA20 / MA50 / MA200'), h('span', { class: 'v num' }, `${pct(b.pct_above_ma20, 0)} · ${isNA(b.pct_above_ma50) ? 'n/a' : pct(b.pct_above_ma50, 0)} · ${pct(b.pct_above_ma200, 0)}`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Nilai transaksi'), h('span', { class: 'v num' }, rp(b.total_value))),
    h('div', { class: 'fresh' }, ...freshness({ ...home.meta, mode: home.mode })));
}

// ---------------------------------------------------------------- regime ----------------------------------------
/** @param {Market} m */
function renderRegime(m) {
  const chart = h('div');
  const hist = m.regime.history.slice(0, 4).map(x => `${x.prev ?? '—'}→${x.regime} ${dd(x.date)}`).join(' · ');
  const body = h('div', { class: 'panel-b' },
    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, ...['BULL', 'NETRAL', 'BEAR'].map(r => {
      const on = r === m.regime.value;
      return h('span', { class: 'tag lg ' + (on ? (r === 'BULL' ? 'up sel' : r === 'BEAR' ? 'down sel' : 'sel') : ''), 'aria-current': on ? 'true' : null }, r + (on && m.regime.since ? ' · sejak ' + dd(m.regime.since) : ''));
    })),
    h('div', { class: 'g3' },
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'IHSG'), h('span', { class: 'v num' }, num(m.ihsg.close, 2))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'SMA50'), h('span', { class: 'v num ' + ((m.ihsg.close ?? 0) > (m.ihsg.sma50 ?? 0) ? 'up' : 'down') }, num(m.ihsg.sma50, 2))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'SMA200'), h('span', { class: 'v num ' + ((m.ihsg.close ?? 0) > (m.ihsg.sma200 ?? 0) ? 'up' : 'down') }, num(m.ihsg.sma200, 2)))),
    chart,
    h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: 'var(--ink)' } }), 'IHSG'), h('span', null, h('i', { style: { background: 'var(--warn)' } }), 'SMA50'), h('span', null, h('i', { style: { background: 'var(--info-strong)' } }), 'SMA200'),
      h('span', null, 'Tren 20 hari ', h('b', { class: 'num ' + dir(m.ihsg.chg20_pct) }, spct(m.ihsg.chg20_pct, 2)))),
    h('div', { class: 'muted', style: { fontSize: '11px', borderTop: '1px dashed var(--line)', paddingTop: '8px' } },
      'Aturan: ', m.regime.rule, '. Confidence regime: ', h('b', { class: 'ink2' }, 'NOT AVAILABLE'), ' (backend tidak menghitungnya). Riwayat: ', hist || '—'));
  mount($('p-regime'), body);
  lineChart(chart, { ariaLabel: `IHSG ${m.series.length} sesi dengan SMA50 dan SMA200`, height: 130, xLabels: m.series.map(x => dd(x.date).slice(0, 5)),
    series: [{ values: m.series.map(x => x.jkse_close), cls: 'line-main', label: 'IHSG' }, { values: m.series.map(x => x.jkse_sma50), cls: 'line-warn', label: 'SMA50' }, { values: m.series.map(x => x.jkse_sma200), cls: 'line-info', label: 'SMA200' }] });
}

// ---------------------------------------------------------------- breadth ---------------------------------------
let breadthDays = 60;
/** @param {Market} m */
function renderBreadth(m) {
  const b = m.breadth, chart = h('div');
  const ma50 = isNA(b.pct_above_ma50) ? null : b.pct_above_ma50;
  const ranges = h('div', { role: 'group', 'aria-label': 'Rentang', style: { display: 'flex', gap: '4px', marginLeft: 'auto' } }, ...[60, 250, 750].map(d =>
    h('button', { class: 'btn', type: 'button', 'aria-pressed': String(d === breadthDays), style: d === breadthDays ? { background: 'var(--panel-3)', fontWeight: '600' } : null,
      onclick: async () => { breadthDays = d; loading($('p-breadth'), 3); try { renderBreadth(await api('/api/v2/market?days=' + d)); } catch (e) { errorState($('p-breadth'), e, () => renderBreadth(m)); } } }, d + ' sesi')));
  mount($('src-breadth'), `market_daily · ${num(b.n_all)} saham · ${num(b.n_traded)} bertransaksi`);
  mount($('p-breadth'), h('div', { class: 'panel-b' },
    h('div', { class: 'g4' },
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Advance / Decline'), h('span', { class: 'v num' }, h('span', { class: 'up' }, num(b.advancers)), '/', h('span', { class: 'down' }, num(b.decliners)))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'New High / Low 52m'), h('span', { class: 'v num' }, `${num(b.new_high250)} / ${num(b.new_low250)}`)),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Breakout / Breakdown 20h'), h('span', { class: 'v num' }, h('span', { class: 'up' }, num(b.breakout20)), '/', h('span', { class: 'down' }, num(b.breakdown20)))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Tidak berubah'), h('span', { class: 'v num' }, num(b.unchanged)))),
    h('div', { class: 'g3' },
      h('div', { class: 'kv' }, h('span', { class: 'k' }, '> MA20 (likuid)'), h('span', { class: 'v num' }, pct(b.pct_above_ma20), h('span', { class: 'muted', style: { fontSize: '11px' } }, ' ' + pct(b.pct_above_ma20_liquid)))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, `> MA50 (likuid) · n ${num(b.n_ma50)}`), h('span', { class: 'v num' }, ma50 == null ? 'n/a' : pct(ma50), h('span', { class: 'muted', style: { fontSize: '11px' } }, ' ' + pct(b.pct_above_ma50_liquid)))),
      h('div', { class: 'kv' }, h('span', { class: 'k' }, '> MA200 (likuid)'), h('span', { class: 'v num' }, pct(b.pct_above_ma200), h('span', { class: 'muted', style: { fontSize: '11px' } }, ' ' + pct(b.pct_above_ma200_liquid))))),
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h('span', { class: 'muted', style: { fontSize: '11px' } }, '% saham di atas MA'), ranges),
    chart,
    h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: 'var(--info-strong)' } }), '> MA20'), h('span', null, h('i', { style: { background: 'var(--warn)' } }), '> MA50'), h('span', null, h('i', { style: { background: 'var(--ink)' } }), '> MA200')),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'MA50: hanya saham yang bertransaksi hari itu dan sudah punya SMA50. Suspensi, IPO < 50 sesi, dan data hilang dikeluarkan dari penyebut (bukan dihitung di bawah MA50).')));
  lineChart(chart, { ariaLabel: 'Persentase saham di atas MA20, MA50, MA200', height: 120, domain: [0, 100], xLabels: m.series.map(x => dd(x.date)),
    refs: [{ y: 50, cls: 'grid', label: '50%' }],
    series: [{ values: m.series.map(x => x.pct_above_ma20), cls: 'line-info', label: '>MA20' }, { values: m.series.map(x => x.pct_above_ma50), cls: 'line-warn', label: '>MA50' }, { values: m.series.map(x => x.pct_above_ma200), cls: 'line-main', label: '>MA200' }] });
}

// ---------------------------------------------------------------- sectors ---------------------------------------
/** @param {Home} home */
function renderSectors(home) {
  const S = home.sectors; const host = $('p-sektor');
  if (isNA(S) || !S.daily) { naState(host, 'NOT AVAILABLE', S.reason || 'sektor.ROT.json tidak ada'); return; }
  const draw = () => {
    const mode = /** @type {HTMLSelectElement} */ ($('sekmode')).value;
    const rows = (mode === 'fived' && S.fived) ? S.fived : S.daily;
    table(host, { caption: 'Ranking sektor', sortKey: 'rank', rows,
      columns: [
        { key: 'rank', label: '#', num: true, sort: r => r.rank, cell: r => String(r.rank) },
        { key: 'name', label: 'Sektor', sort: r => r.name, cell: r => r.name },
        { key: 'rs', label: 'RS', num: true, sort: r => r.rs, cell: r => h('span', { class: dir(r.rs) }, num(r.rs, 2)) },
        { key: 'd', label: 'Δ rank', num: true, sort: r => r.delta_rank, cell: r => h('span', { class: dir(r.delta_rank) }, (r.delta_rank > 0 ? '+' : '') + r.delta_rank) },
        { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => h('span', { class: 'muted' }, String(r.n)) },
        { key: 'up', label: 'Penggerak', cell: r => h('span', { class: 'muted', style: { fontSize: '11px' } }, r.risers.slice(0, 3).map(x => `${x.code} ${spct(x.chg1, 1)}`).join(' · ')) },
      ] });
  };
  $('sekmode').onchange = draw; draw();
}

// ---------------------------------------------------------------- opportunity -----------------------------------
/** @param {Home} home */
function renderOpportunity(home) {
  const O = home.opportunity, host = $('p-opp');
  const sel = /** @type {HTMLSelectElement} */ ($('fsek')), q = /** @type {HTMLInputElement} */ ($('q'));
  if (sel.options.length <= 1) for (const s of O.sectors) sel.append(h('option', { value: s }, s));
  mount($('src-opp'), `screener_latest · sesi ${dd(O.session)} · ${num(O.total)} saham`);
  mount($('f-opp'), 'Formula: ', O.score_formula, '. Regime pasar untuk semua baris: ', regimeTag(O.market_regime), '. Halaman ini tidak memberi rekomendasi beli.');
  const wrap = h('div');
  /** @type {import('./v2.js').Col<OpportunityRow>[]} */
  const columns = [
    { key: 'rank', label: '#', num: true, sort: r => r.rank, cell: r => String(r.rank) },
    { key: 'code', label: 'Saham', sort: r => r.code, cell: r => stockLink(r.code, { title: r.name }) },
    { key: 'sector', label: 'Sektor', sort: r => r.sector, cell: r => h('span', { class: 'muted' }, r.sector ?? '—') },
    { key: 'price', label: 'Harga', num: true, sort: r => r.price, cell: r => num(r.price) },
    { key: 'chg1', label: '1H', num: true, sort: r => r.chg1, cell: r => h('span', { class: dir(r.chg1) }, spct(r.chg1)) },
    { key: 'chg20', label: '20H', num: true, sort: r => r.chg20, cell: r => h('span', { class: dir(r.chg20) }, spct(r.chg20)) },
    { key: 'rs', label: 'RS 60h', num: true, sort: r => r.rs_jkse_60, cell: r => num(r.rs_jkse_60, 1) },
    { key: 'av', label: 'Nilai rata² 20h', num: true, sort: r => r.avg_value_bn, cell: r => h('span', { class: 'muted' }, 'Rp' + num(r.avg_value_bn, 1) + ' M') },
    { key: 'sig', label: 'Sinyal (setup)', wrap: true, cell: r => r.signals.join(' · ') || '—' },
    { key: 'score', label: 'Skor', num: true, sort: r => r.score, cell: r => h('span', { class: 'score' }, String(r.score)) },
    { key: 'alert', label: 'Alert', cell: r => (r.rs26 ? h('span', { class: 'tag info', title: 'RS26 — informational only' }, 'RS26') : '') },
  ];
  // overview = orientation: top rows only; the full list (filters, sort, pagination, watchlist) lives in peluang.html
  const TOP = 15;
  const link = h('a', { class: 'btn' });
  const filtered = () => {
    const k = q.value.trim().toUpperCase(), sf = sel.value;
    const rows = O.data.filter(r => (!sf || r.sector === sf) && (!k || r.code.includes(k)));
    const qs = new URLSearchParams({ ...(k ? { q: k } : {}), ...(sf ? { sek: sf } : {}) }).toString();
    link.setAttribute('href', './peluang.html' + (qs ? '?' + qs : ''));
    mount(link, k || sf ? `Lihat semua ${rows.length} yang cocok di Stock Opportunity ›` : `Lihat semua ${O.data.length} di Stock Opportunity ›`);
    mount($('fhint'), `${rows.length} dari ${O.data.length} saham cocok · ${Math.min(TOP, rows.length)} teratas ditampilkan`);
    return rows.slice(0, TOP);
  };
  const t = table(wrap, { caption: 'Stock Opportunity (teratas)', columns, rows: filtered(), sortKey: 'rank', empty: 'Tidak ada saham yang cocok dengan filter.' });
  q.oninput = () => t.update(filtered()); sel.onchange = () => t.update(filtered());
  mount(host, wrap, h('div', { style: { padding: '8px 14px' } }, link));
}

// ---------------------------------------------------------------- setups ----------------------------------------
/** @param {Home} home */
function renderSetups(home) {
  const S = home.setups, host = $('p-setup');
  if (!S.signals.length) { emptyState(host, 'Tidak ada sinyal aktif pada sesi ini.'); return; }
  const max = Math.max(...S.signals.map(x => x.active_today), 1);
  const vcls = (/** @type {string|undefined} */ v) => (v === 'di atas pasar' ? 'up' : v === 'di bawah pasar' ? 'down' : 'muted');
  mount($('src-setup'), `signals.mjs · ${num(S.universe)} saham · sesi ${dd(S.session)}`);
  mount(host, h('div', { class: 'panel-b', style: { gap: '6px' } },
    h('div', { class: 'bar-row muted', style: { fontSize: '10.5px' } }, h('span', { class: 'lbl' }, 'SINYAL'), h('span', { style: { flex: '1' } }, 'aktif hari ini'), h('span', { class: 'val' }, 'n'),
      h('span', { style: { width: '108px' } }, 'Lab: semua'), h('span', { style: { width: '108px' } }, 'Lab: ' + (S.market_regime ?? 'regime'))),
    ...S.signals.map(x => h('div', { class: 'bar-row', title: x.name },
      h('span', { class: 'lbl num' }, x.signal),
      h('div', { class: 'track', style: { height: '10px' } }, h('i', { style: { width: (x.active_today / max * 100).toFixed(1) + '%', background: 'var(--bar)' } })),
      h('span', { class: 'val num' }, String(x.active_today)),
      h('span', { style: { width: '108px', fontSize: '10.5px' }, class: vcls(x.lab_all?.verdict) }, x.lab_all ? `${x.lab_all.verdict} (${spct(x.lab_all.x5, 2)})` : 'tidak ada di Lab'),
      h('span', { style: { width: '108px', fontSize: '10.5px' }, class: vcls(x.lab_regime?.verdict) }, x.lab_regime ? `${x.lab_regime.verdict} (${spct(x.lab_regime.x5, 2)})` : '—')))));
  mount($('f-setup'), `Kategori = sinyal yang benar-benar dihasilkan backend. Lab: excess return 5 hari vs pasar, panel ${dd(S.lab.panel_from)}–${dd(S.lab.panel_to)}, universe ${S.lab.universe ?? '—'}, `,
    h('b', null, 'tanpa biaya transaksi, tanpa walk-forward'), '. Bukti historis ≠ bukti forward.');
}

// ---------------------------------------------------------------- RS26 ------------------------------------------
/** @param {Home} home */
function renderRs26(home) {
  const R = home.rs26, host = $('p-rs26');
  if (isNA(R)) { naState(host, 'NOT AVAILABLE', R.reason ?? ''); return; }
  const f = R.forward, prog = Math.min(100, Math.max((f.sessions ?? 0) / f.sessions_target, f.matured / f.matured_target) * 100);
  const bear = home.market.regime.value === 'BEAR';
  const tblHost = h('div');
  mount(host,
    h('div', { style: { padding: '12px 14px 0', display: 'flex', flexDirection: 'column', gap: '8px' } },
      h('div', { class: 'banner info' }, R.label),
      bear ? h('div', { class: 'banner warn' }, 'Regime pasar BEAR: belum ada bukti forward RS26 dalam kondisi BEAR. Tampil sebagai informasi saja.') : null),
    tblHost,
    h('div', { class: 'panel-b' },
      h('div', { class: 'ln', style: { fontSize: '11.5px' } }, h('span', { class: 'muted' }, `Forward validation · ${R.definition ?? ''} · mulai ${dd(R.start)}`), h('span', { class: 'num' }, `sesi ${f.sessions ?? '—'} / ${f.sessions_target} · matang ${f.matured} / ${f.matured_target} · ${f.status}`)),
      h('div', { class: 'track', style: { flex: 'none', height: '6px' } }, h('i', { style: { width: prog.toFixed(1) + '%', background: 'var(--info-strong)' } })),
      h('div', { class: 'muted', style: { fontSize: '11px' } }, R.caveats.join(' · ') + '.')));
  table(tblHost, { caption: 'Sinyal RS26', rows: R.signals, sortKey: 'rs', sortDir: -1, empty: 'Belum ada sinyal RS26.',
    columns: [
      { key: 'code', label: 'Saham', sort: r => r.code, cell: r => stockLink(r.code) },
      { key: 'rs', label: 'RS rating', num: true, sort: r => r.rs_rating, cell: r => String(r.rs_rating) },
      { key: 'line', label: 'RS line (=26w high)', num: true, cell: r => num(r.rs_line, 4) },
      { key: 'px', label: 'Harga ref.', num: true, sort: r => r.close, cell: r => num(r.close) },
      { key: 'ses', label: 'Sesi', sort: r => r.session, cell: r => h('span', { class: 'muted num' }, dd(r.session)) },
      { key: 'reg', label: 'Regime', cell: r => h('span', { class: r.regime === 'BEAR' ? 'down' : r.regime === 'BULL' ? 'up' : 'muted' }, r.regime) },
      { key: 'out', label: 'Outcome forward', cell: r => (r.outcome === 'PENDING' ? h('span', { class: 'warn' }, 'menunggu matang') : h('span', { class: dir(r.net) }, 'net ' + spct(r.net == null ? null : r.net * 100, 2))) },
    ] });
}

// ---------------------------------------------------------------- learning --------------------------------------
/** @param {Home} home @param {import('./types.js').AlertOutcomes|null} alerts */
function renderLearning(home, alerts) {
  const L = home.learning, v = L.validation_lab, tot = v.results || 1;
  const get = (/** @type {string} */ k) => v.verdicts.find(x => x.verdict === k)?.n ?? 0;
  const stat = (/** @type {string} */ t, /** @type {any} */ x) => h('div', { class: 'mini-stat' }, h('div', { class: 'muted', style: { fontSize: '11px' } }, t),
    isNA(x) ? h('div', null, h('div', { class: 'v', style: { fontSize: '13px' } }, 'NOT AVAILABLE'), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, x.reason))
      : h('div', null, h('div', { class: 'v num' }, String(x.count)), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, x.note)));
  const st = (/** @type {string} */ s) => h('span', { class: 'tag ' + (s === 'FAILED' ? 'down' : s === 'PASSED' || s === 'PRODUCTION APPROVED' ? 'up' : s === 'FORWARD VALIDATION' ? 'info' : 'warn') }, s);
  mount($('p-ai'), h('div', { class: 'panel-b' },
    h('div', { class: 'g3' },
      stat('Pola terdaftar', isNA(L.patterns) ? L.patterns : { count: L.patterns.total, note: 'orderflow.db · of_patterns' }),
      stat('Model ML', L.models),
      stat('PRODUCTION APPROVED', L.production_approved)),
    h('div', { class: 'muted', style: { fontSize: '10.5px' } }, L.learning_definition),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, `Validation Lab — ${num(v.results)} hasil sinyal × segmen · dihitung ${dt(v.computed_at)} · tanpa biaya · tanpa walk-forward`),
    h('div', { class: 'stack', role: 'img', 'aria-label': `${get('di atas pasar')} di atas pasar, ${get('memuat nol')} memuat nol, ${get('di bawah pasar')} di bawah pasar` },
      h('i', { style: { width: (get('di atas pasar') / tot * 100) + '%', background: 'var(--up)' } }), h('i', { style: { width: (get('memuat nol') / tot * 100) + '%', background: 'var(--neutral-bar)' } }), h('i', { style: { width: (get('di bawah pasar') / tot * 100) + '%', background: 'var(--down)' } })),
    h('div', { class: 'legend' }, h('span', { class: 'up' }, 'di atas pasar ' + get('di atas pasar')), h('span', { class: 'muted' }, 'memuat nol ' + get('memuat nol')), h('span', { class: 'down' }, 'di bawah pasar ' + get('di bawah pasar'))),
    h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, `Status riset per program (registry, kurasi ${dd(L.research.curated_at)})`),
    ...L.research.programs.map((/** @type {any} */ p) => h('div', { class: 'ln' }, h('span', null, p.program, h('span', { class: 'muted' }, ` · ${p.n}`)), h('span', null, ...Object.entries(p.by_status).map(([s, n]) => h('span', { style: { marginLeft: '4px' } }, st(s), n > 1 ? ` ×${n}` : ''))))),
    h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, 'Belajar dari alert live'),
    alerts ? h('div', null, ...alerts.types.map(a => h('div', { class: 'ln num', style: { fontSize: '12px' } }, h('span', null, a.type), h('span', { class: 'muted' }, 'n ' + num(a.n)), h('span', { class: a.win_pct < 40 ? 'down' : '' }, 'win ' + pct(a.win_pct, 0)))),
      h('div', { class: 'muted', style: { fontSize: '10.5px' } }, `${dd(alerts.from)} → ${dd(alerts.to)} · RESEARCH ONLY`))
      : h('div', { class: 'muted', style: { fontSize: '11px' } }, home.mode === 'local' ? 'memuat…' : 'NOT AVAILABLE di mode publik (data alert berasal dari terminal Ajaib).')));
}

// ---------------------------------------------------------------- health ----------------------------------------
/** @param {Home} home */
function renderHealth(home) {
  const H = home.health, last = H.runs[0], failed = H.runs.find(r => r.status === 'failed');
  const cov = (/** @type {string} */ k) => H.coverage.find(c => c.status === k)?.n ?? 0;
  const ln = (/** @type {string} */ k, /** @type {Node|string} */ v) => h('div', { class: 'ln' }, h('span', { class: 'muted' }, k), v);
  mount($('p-health'), h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '9px' } },
    last ? ln(`Pipeline #${last.run_id} (${last.kind})`, h('span', { class: last.status === 'done' ? 'up' : 'down' }, `${last.status.toUpperCase()} · ${dt(last.finished_at)} · ${last.steps_ok}/${last.steps_total} langkah ok`)) : ln('Pipeline', 'belum ada run'),
    failed ? ln(`Run gagal terakhir #${failed.run_id}`, h('span', { class: 'down', title: failed.error ?? '' }, `${dt(failed.started_at)} · ${failed.steps_failed.join(', ') || 'gagal'}`)) : null,
    ln('Sesi terbaru di DB', h('span', { class: 'num' }, dd(H.latest_session))),
    ln('Cek API data', H.api_health ? h('span', { class: H.api_health.ok ? 'up' : 'down' }, `${H.api_health.ok ? 'OK' : 'GAGAL'} · ${dt(H.api_health.checked_at)}`) : 'NOT AVAILABLE'),
    ln('Coverage ticker', h('span', null, h('span', { class: 'up' }, `${cov('COMPLETE')} COMPLETE`), ' · ', h('span', { class: 'warn' }, `${cov('PARTIAL')} PARTIAL`))),
    ln('KSEI (api_holders)', h('span', { class: 'warn' }, `snapshot ${dd(H.ksei.latest_snapshot)}${H.ksei.undated_rows ? ` · ${num(H.ksei.undated_rows)} baris tanpa tanggal` : ''}`)),
    ln('Export situs V1', isNA(H.site_export) ? 'NOT AVAILABLE' : `sesi ${dd(H.site_export.session)} · ${dt(H.site_export.generated)}`),
    ln('Menunggu validasi', h('span', { style: { textAlign: 'right' } }, H.pending_validation.join(' · ')))));
}

// ---------------------------------------------------------------- local mode (Ajaib-derived) --------------------
/** @param {Home} home */
async function loadLocal(home) {
  try {
    const [of, rec, alerts] = await Promise.all([api('/api/v2/local/orderflow/sessions?limit=8'), api('/api/v2/local/recorder'), api('/api/v2/local/alerts/outcomes')]);
    renderOrderflow(/** @type {any} */ (of), /** @type {any} */ (rec));
    renderLearning(home, /** @type {any} */ (alerts));
  } catch (e) { errorState($('p-of'), e, () => loadLocal(home)); }
}
/** @param {import('./types.js').OrderflowSessions} of @param {import('./types.js').Recorder} rec */
function renderOrderflow(of, rec) {
  const tally = of.tally.map(t => `${t.n} ${t.status}`).join(' · ');
  const recCls = rec.status === 'RECEIVING' ? 'ok' : rec.status === 'STALE' ? 'warn' : 'bad';
  const tblHost = h('div');
  mount($('p-of'),
    h('div', { class: 'panel-b', style: { gap: '6px' } },
      h('div', { style: { fontSize: '11.5px' } }, h('span', { class: 'dot ' + recCls }), `Recorder ${rec.status} · ${dd(rec.date)} · ${num(rec.trades_today)} transaksi · ${rec.first_trade ?? '—'}–${rec.last_trade ?? '—'} WIB`),
      rec.gap_before_first_trade ? h('div', null, h('span', { class: 'tag down' }, `DATA GAP ${rec.gap_before_first_trade.from}–${rec.gap_before_first_trade.to}`), h('span', { class: 'muted', style: { fontSize: '11px' } }, ' menit tak terekam — tidak dihitung sebagai volume nol')) : null,
      h('div', { class: 'muted', style: { fontSize: '11px' } }, `Orderbook aktif 10 menit terakhir: ${rec.orderbooks_last_10m} saham${rec.orderbook_age_s != null ? ` · update ${rec.orderbook_age_s} dtk lalu` : ''}`)),
    tblHost,
    h('div', { class: 'panel-f' }, `Sesi terekam: ${tally}. Event detektor (${of.events.map(e => `${e.detector} ${num(e.n)}`).join(' · ')}) = RESEARCH ONLY, holdout mulai ${dd(of.holdout_start)}. Data ini tidak pernah diterbitkan ke situs publik.`));
  table(tblHost, { caption: 'Kelengkapan sesi order flow', rows: of.sessions, sortKey: 'd', sortDir: -1,
    columns: [
      { key: 'd', label: 'Sesi', sort: r => r.trade_date, cell: r => h('span', { class: 'num muted' }, dd(r.trade_date)) },
      { key: 's', label: 'Status', cell: r => h('span', { class: 'tag ' + (r.status === 'FULL' ? 'up' : r.status === 'PARTIAL' ? 'warn' : 'down') }, r.status) },
      { key: 'c', label: 'Capture', num: true, sort: r => r.capture_ratio_day, cell: r => pct(r.capture_ratio_day * 100, 0) },
      { key: 'g', label: 'Gap menit', num: true, sort: r => r.gap_minutes, cell: r => num(r.gap_minutes) },
      { key: 'b', label: 'Cakupan', cell: r => h('div', { class: 'track', style: { width: '120px', height: '6px' } }, h('i', { style: { width: (r.capture_ratio_day * 100).toFixed(0) + '%', background: 'var(--warn)' } })) },
    ] });
}

document.addEventListener('keydown', e => { const t = /** @type {HTMLElement} */ (e.target); if (e.key === '/' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) { e.preventDefault(); $('q').focus(); } });
load();
