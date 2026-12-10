// @ts-check
// Setup Discovery V2 — the engine's own signals (signals.mjs, evaluated by screener.mjs for the screener universe) with
// today's members and the stored Validation Lab evidence (lab_summary). Reads /api/v2/setups, /api/v2/opportunity and
// /api/v2/research/lab. Selecting setups only subsets the API rows (AND/OR shown explicitly); nothing is re-evaluated.
import { api, h, mount, $, num, pct, spct, dir, dd, dt, regimeTag, isNA, loading, errorState, emptyState, table, renderNav, initTheme, urlState } from './v2.js';
import { watchButton } from './watch-ui.js';

initTheme();
renderNav($('nav'), 'setup');
const st = urlState({ sel: '', op: 'and' });
/** @type {any} */ let S = null;
/** @type {any} */ let O = null;
/** @type {Map<string, any>} */ const labCache = new Map();
const sel = () => st.get('sel').split(',').filter(Boolean);
const VCLS = (/** @type {string|null|undefined} */ v) => (v === 'di atas pasar' ? 'up' : v === 'di bawah pasar' ? 'down' : 'muted');

async function load() {
  loading($('p-cat'), 8); loading($('p-mem'), 4); loading($('p-lab'), 3);
  try { [S, O] = await Promise.all([api('/api/v2/setups'), api('/api/v2/opportunity?limit=2000')]); }
  catch (e) { ['p-cat', 'p-mem', 'p-lab'].forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data setup tidak dapat dimuat.')); return; }
  // drop selections that are not engine signals (e.g. an old link)
  const known = new Set(S.signals.map((/** @type {any} */ s) => s.signal)), clean = sel().filter(s => known.has(s));
  if (clean.join(',') !== st.get('sel')) st.set({ sel: clean.join(',') });
  renderHead(); renderMethod(); draw();
}

function renderHead() {
  const L = S.lab, stale = O.meta.state === 'STALE';
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi sinyal'), h('span', { class: 'v big num' }, dd(S.session))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Universe screener'), h('span', { class: 'v num' }, `${num(S.universe)} saham`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Punya ≥ 1 sinyal'), h('span', { class: 'v num' }, `${num(S.stocks_with_any_signal)} saham`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Regime pasar'), regimeTag(S.market_regime)),
    h('div', { class: 'fresh' },
      h('span', null, h('span', { class: 'dot ' + (stale ? 'warn' : 'ok') }), stale ? `sinyal TERTINGGAL: pasar sudah ${dd(O.meta.market_session)}` : `sinyal = sesi pasar terbaru`),
      h('span', null, h('span', { class: 'dot warn' }), `bukti lab s/d ${dd(L.panel_to)} · dihitung ${dt(L.computed_at)} (mingguan)`)));
  if (stale) mount($('banner'), h('div', { class: 'banner warn' }, `Sinyal masih sesi ${dd(S.session)}; data pasar sudah ${dd(O.meta.market_session)}.`));
}

function draw() { renderCatalog(); renderMembers(); renderLab(); }

/** toggle a setup in the selection @param {string} s */
function toggle(s) { const cur = sel(); st.set({ sel: (cur.includes(s) ? cur.filter(x => x !== s) : [...cur, s]).join(',') }); draw(); }

function renderCatalog() {
  const want = new Set(sel());
  mount($('src-cat'), `${S.signals.length} setup · sesi ${dd(S.session)}`);
  const lab = (/** @type {any} */ x) => x ? h('span', { class: 'num' }, h('span', { class: VCLS(x.verdict) }, x.verdict), h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ` · x5 ${spct(x.x5, 2)} · n ${num(x.n)}`)) : h('span', { class: 'muted' }, 'belum diuji lab');
  table($('p-cat'), { caption: 'Katalog setup', rows: S.signals, sortKey: 'n', sortDir: -1, columns: [
    { key: 'pick', label: 'Pilih', cell: r => h('button', { type: 'button', class: 'sbtn' + (want.has(r.signal) ? ' on' : ''), 'aria-pressed': String(want.has(r.signal)), onclick: () => toggle(r.signal), 'aria-label': `Pilih ${r.signal}` }, want.has(r.signal) ? '✓' : '+') },
    { key: 'sig', label: 'Kode', sort: r => r.signal, cell: r => h('b', { class: 'num', style: { fontSize: '11.5px' } }, r.signal) },
    { key: 'name', label: 'Nama · definisi engine', wrap: true, sort: r => r.group + r.name, cell: r => h('div', null, h('div', { style: { color: 'var(--ink)', fontSize: '12px' } }, r.name, h('span', { class: 'muted' }, ` · ${r.group ?? '—'}`)), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, r.desc ?? 'definisi tidak ada di signals.mjs')) },
    { key: 'n', label: 'Aktif sesi ini', num: true, sort: r => r.active_today, cell: r => h('span', null, h('b', null, num(r.active_today)), h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ` / ${num(S.universe)}`)) },
    { key: 'all', label: 'Lab: semua periode', sort: r => r.lab_all?.x5 ?? null, cell: r => lab(r.lab_all) },
    { key: 'reg', label: `Lab: regime ${S.market_regime ?? '—'}`, sort: r => r.lab_regime?.x5 ?? null, cell: r => lab(r.lab_regime) },
  ] });
  mount($('f-cat'), S.scope, '. Jumlah per kartu dijumlahkan ≠ jumlah saham unik (', num(S.stocks_with_any_signal), ' saham punya ≥ 1 sinyal). ',
    'Verdict lab: "di atas pasar" = CI 95 % excess return 5 hari > 0; "memuat nol" = tidak berbeda nyata dari pasar; "di bawah pasar" = CI < 0. Historis, tanpa biaya.');
}

function members() {
  const want = sel(), and = st.get('op') !== 'or';
  return want.length ? O.data.filter((/** @type {any} */ r) => (and ? want.every(s => r.signals.includes(s)) : want.some(s => r.signals.includes(s)))) : [];
}

function renderMembers() {
  const want = sel(), op = st.get('op');
  mount($('op'), ...[['and', 'SEMUA (AND)'], ['or', 'SALAH SATU (OR)']].map(([k, l]) => h('button', { type: 'button', role: 'radio', class: 'btn', 'aria-checked': String(op === k), 'aria-pressed': String(op === k),
    onclick: () => { st.set({ op: k }); renderMembers(); } }, l)));
  const href = './peluang.html?' + new URLSearchParams({ setups: want.join(','), ...(op === 'or' ? { op: 'or' } : {}) }).toString();
  mount($('selbar'), want.length ? h('span', { class: 'chips' }, ...want.map(s => h('button', { type: 'button', class: 'sbtn on', onclick: () => toggle(s), title: 'Hapus dari pilihan' }, h('b', null, s), ' ×'))) : h('span', { class: 'muted' }, 'Pilih satu atau beberapa setup di katalog (tombol +).'),
    want.length ? h('a', { class: 'btn', href }, 'Buka di Stock Opportunity (filter sama) ›') : '', want.length ? h('button', { class: 'btn', type: 'button', onclick: () => { st.set({ sel: '' }); draw(); } }, 'Kosongkan pilihan') : '');
  if (!want.length) { mount($('src-mem'), ''); emptyState($('p-mem'), 'Belum ada setup dipilih.'); return; }
  const rows = members();
  mount($('src-mem'), h('b', null, num(rows.length)), ` saham · ${want.length > 1 ? (op === 'or' ? `memenuhi SALAH SATU dari ${want.length} setup` : `memenuhi SEMUA ${want.length} setup`) : `memenuhi ${want[0]}`} · universe ${num(S.universe)}`);
  const back = 'setup.html' + location.search;
  const box = h('div', { class: 'scrollbox' }); mount($('p-mem'), box);
  table(box, { caption: 'Saham yang memenuhi setup terpilih', rows, sortKey: 'rank', empty: op === 'and' && want.length > 1 ? 'Tidak ada saham yang memenuhi SEMUA setup terpilih pada sesi ini. Coba SALAH SATU (OR).' : 'Tidak ada saham yang memenuhi setup ini pada sesi ini.', columns: [
    { key: 'w', label: '★', cell: r => watchButton(r.code, () => ({ price: r.price, session: r.date, rank: r.rank, score: r.score, in_universe: true, source: 'screener_latest' }), { compact: true }) },
    { key: 'rank', label: '# engine', num: true, sort: r => r.rank, cell: r => String(r.rank) },
    { key: 'code', label: 'Saham', sort: r => r.code, cell: r => h('span', { class: 'stk' }, h('a', { href: './saham.html?s=' + encodeURIComponent(r.code) + '&from=' + encodeURIComponent(back) }, h('b', null, r.code)), h('span', { class: 'muted nm' }, r.name ?? '')) },
    { key: 'score', label: 'Skor', num: true, sort: r => r.score, cell: r => h('span', { class: 'score' }, String(r.score)) },
    { key: 'sector', label: 'Sektor', sort: r => r.sector, cell: r => h('span', { class: 'muted' }, r.sector ?? '—') },
    { key: 'price', label: 'Harga', num: true, sort: r => r.price, cell: r => num(r.price) },
    { key: 'chg1', label: '1H', num: true, sort: r => r.chg1, cell: r => h('span', { class: dir(r.chg1) }, spct(r.chg1)) },
    { key: 'sig', label: 'Semua sinyal aktif', wrap: true, cell: r => h('span', { class: 'chips' }, ...r.signals.map((/** @type {string} */ s) => h('span', { class: 'chip' + (want.includes(s) ? ' on' : '') }, s))) },
  ] });
}

async function renderLab() {
  const want = sel();
  if (!want.length) { mount($('src-lab'), ''); emptyState($('p-lab'), 'Pilih setup untuk melihat bukti Lab per segmen (semua, regime, MA200, likuiditas, tahun).'); return; }
  loading($('p-lab'), 3);
  try { for (const s of want) if (!labCache.has(s)) labCache.set(s, await api('/api/v2/research/lab?signal=' + encodeURIComponent(s))); }
  catch (e) { errorState($('p-lab'), e, renderLab); return; }
  if (sel().join(',') !== want.join(',')) return; // selection changed while loading
  const rows = want.flatMap(s => labCache.get(s).rows);
  mount($('src-lab'), `lab_summary · panel ${dd(S.lab.panel_from)} → ${dd(S.lab.panel_to)}`);
  const wrap = h('div', { class: 'scrollbox' }); mount($('p-lab'),
    want.length > 1 ? h('div', { class: 'banner warn', style: { margin: '8px 14px' } }, `Lab menguji setiap sinyal sendiri-sendiri. Kombinasi ${st.get('op') === 'or' ? 'OR' : 'AND'} dari ${want.join(' + ')} TIDAK diuji Lab — tidak ada bukti untuk kombinasinya.`) : '', wrap);
  const segName = (/** @type {any} */ r) => (r.segment_type === 'all' ? 'semua' : r.segment_type === 'regime' ? `regime ${r.segment}${r.segment === S.market_regime ? ' (saat ini)' : ''}` : `${r.segment_type}: ${r.segment}`);
  table(wrap, { caption: 'Bukti Lab per segmen', rows, sortKey: 'sig', columns: [
    { key: 'sig', label: 'Sinyal', sort: r => r.signal + (r.segment_type === 'all' ? '0' : r.segment_type === 'regime' ? '1' : '2') + r.segment, cell: r => h('b', { class: 'num', style: { fontSize: '11px' } }, r.signal) },
    { key: 'seg', label: 'Segmen', cell: r => h('span', { class: r.segment_type === 'regime' && r.segment === S.market_regime ? 'info' : '' }, segName(r)) },
    { key: 'n', label: 'n event', num: true, sort: r => r.n, cell: r => num(r.n) },
    { key: 'd', label: 'Tanggal', num: true, sort: r => r.n_dates, cell: r => num(r.n_dates) },
    { key: 'win', label: 'Win 5h', num: true, sort: r => r.win_pct, cell: r => pct(r.win_pct, 1) },
    { key: 'x5', label: 'Excess 5h', num: true, sort: r => r.x5, cell: r => h('span', { class: dir(r.x5) }, spct(r.x5, 2)) },
    { key: 'ci', label: 'CI 95 %', num: true, cell: r => `${spct(r.x5_ci_lo, 2)} … ${spct(r.x5_ci_hi, 2)}` },
    { key: 'yr', label: 'Thn+', num: true, cell: r => (r.years_total ? `${r.years_pos}/${r.years_total}` : '—') },
    { key: 'v', label: 'Verdict', sort: r => r.verdict, cell: r => h('span', { class: VCLS(r.verdict) }, r.verdict) },
  ] });
}

function renderMethod() {
  const L = S.lab;
  mount($('p-met'),
    h('div', null, h('b', null, 'Panel: '), `${dd(L.panel_from)} → ${dd(L.panel_to)} · ${num(L.sessions)} sesi · ${num(L.stocks)} saham · ${num(L.events)} event · ambang nilai ${num((L.min_value ?? 0) / 1e9)} M · ${num(L.dropped_corporate_action)} event dibuang karena corporate action · dihitung ${dt(L.computed_at)} (${L.schedule}).`),
    h('div', null, h('b', null, 'Universe lab: '), L.universe ?? '—', '. ', h('b', null, 'Basis harga: '), L.price_basis ?? '—', '.'),
    ...L.method.map((/** @type {string} */ m) => h('div', null, '• ', m)),
    h('div', { class: 'banner warn' }, 'Biaya transaksi: TIDAK dihitung · Walk-forward: TIDAK · Hasil ini bukan bukti forward dan bukan rekomendasi. Status riset tidak berubah karena halaman ini.'));
}

load();
