// @ts-check
// Forward Validation V2 — RS26@1 forward ledger. Aggregates, gates and status are the official monitor's
// (monitor-latest.json, scripts/research/rs26/monitor.mjs); rows come from rs26.db. Pending outcomes are shown as
// pending — never as 0 or as a loss. Reads /api/v2/forward. Formats only.
import { api, h, mount, $, num, pct, spct, dir, dd, dt, regimeTag, isNA, loading, errorState, naState, emptyState, table, renderNav, initTheme, urlState } from './v2.js';

initTheme();
renderNav($('nav'), 'riset-fwd');
const st = urlState({ s: '' });
/** @type {any} */ let F = null;
const STATUS_INFO = /** @type {Record<string, [string, string]>} */ ({
  PENDING: ['', 'menunggu 6 sesi setelah sinyal'], EVALUABLE: ['up', 'matang & layak — masuk penyebut evaluasi'],
  CA_WINDOW_INCOMPLETE: ['warn', 'matang, jendela corporate action t+1..t+11 belum lengkap'],
  EXCLUDED_INELIGIBLE: ['down', 'dikeluarkan: likuiditas < Rp1 M pada hari sinyal'], EXCLUDED_CORPORATE_ACTION: ['down', 'dikeluarkan: ada corporate action pada t+1..t+11'],
});
const bar = (/** @type {number} */ v, /** @type {number} */ tgt) => h('div', { class: 'track', style: { flex: 'none', height: '6px' } }, h('i', { style: { width: Math.min(100, v / tgt * 100).toFixed(1) + '%', background: 'var(--info-strong)' } }));

async function load() {
  ['p-gate', 'p-den', 'p-led', 'p-perf', 'p-cmp', 'p-rule', 'p-alert'].forEach(id => loading($(id), 3));
  try { F = await api('/api/v2/forward'); } catch (e) { ['p-gate', 'p-den', 'p-led', 'p-perf', 'p-cmp', 'p-rule', 'p-alert'].forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data forward tidak dapat dimuat.')); return; }
  const R = F.rs26, M = R.monitor;
  renderHead(R, M); renderRules(R);
  if (isNA(M)) { ['p-gate', 'p-den', 'p-perf', 'p-cmp'].forEach(id => naState($(id), 'NOT AVAILABLE', M.reason)); }
  else { renderGate(M); renderDen(R, M); renderPerf(M); renderCompleteness(M); }
  renderLedger(R); renderAlerts();
  if (!isNA(R.integrity)) $('p-cmp').append(h('div', { class: 'note-s' }, h('b', null, 'Append-only: '), `${R.integrity.rule}. Trigger aktif: ${R.integrity.append_only_triggers.join(', ') || 'TIDAK ADA'}.`));
}

/** @param {any} R @param {any} M */
function renderHead(R, M) {
  const ok = !isNA(M);
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Metode'), h('span', { class: 'v num' }, ok ? M.version : '—')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Status'), h('span', { class: 'tag lg ' + (ok && M.status === 'COLLECTING' ? 'info' : 'warn') }, ok ? M.status : 'NOT_AVAILABLE')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Mulai'), h('span', { class: 'v num' }, ok ? dd(M.start) : '—')),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (R.monitor_state === 'OK' ? 'ok' : 'warn') }), ok ? `monitor ${dt(M.generated_at)} · data pasar s/d ${dd(M.completeness?.market_db_latest)}` : 'monitor tidak ada')));
  if (R.monitor_state === 'STALE') mount($('banner'), h('div', { class: 'banner warn' }, `Monitor terakhir memakai data pasar s/d ${dd(M.completeness.market_db_latest)}, sedangkan database kini s/d ${dd(R.market_latest)}. Angka akan berubah setelah run-daily berikutnya.`));
}

/** @param {any} M */
function renderGate(M) {
  const G = M.gates;
  mount($('src-gate'), `status ${M.status}`);
  mount($('p-gate'),
    h('div', { class: 'ln num', style: { fontSize: '12px' } }, h('span', { class: 'muted' }, 'Sesi bursa sejak mulai'), `${num(G.sessions_now)} / ${num(G.sessions)}`), bar(G.sessions_now, G.sessions),
    h('div', { class: 'ln num', style: { fontSize: '12px', marginTop: '6px' } }, h('span', { class: 'muted' }, 'Sinyal matang & layak'), `${num(G.evaluable_matured_now)} / ${num(G.matured)}`), bar(G.evaluable_matured_now, G.matured),
    h('div', { class: 'note-s' }, h('b', null, `Evaluasi formal hanya bila KEDUANYA terpenuhi`), ` (≥ ${G.sessions} sesi DAN ≥ ${G.matured} sinyal matang & layak). Mencapai gerbang tidak otomatis mengubah status metode — keputusan setelah evaluasi butuh persetujuan pemilik. `, M.performance_note));
}

/** @param {any} R @param {any} M */
function renderDen(R, M) {
  const S = M.signals, T = M.maturity, cnt = R.status_counts;
  const ln = (/** @type {string} */ k, /** @type {number|null|undefined} */ v, /** @type {string} */ note = '') => h('div', { class: 'ln' }, h('span', { class: 'muted' }, k), h('span', { class: 'num' }, num(v), note ? h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ` ${note}`) : ''));
  mount($('p-den'),
    ln('Semua sinyal tercatat', S.total, `(${num(S.unique_stocks)} saham)`), ln('· eligible pada hari sinyal', S.eligible), ln('· independen (> 5 sesi dari sinyal sebelumnya)', S.independent_events), ln('· berulang ≤ 20 sesi', S.repeated_within_20_sessions),
    h('div', { class: 'note-s' }, 'Kematangan'),
    ln('Menunggu (pending)', T.pending, '— belum ada hasil, bukan 0'), ln('Matang', T.matured), ln('· layak dievaluasi', T.evaluable), ln('· dikeluarkan: tidak layak', T.excluded_ineligible), ln('· dikeluarkan: corporate action', T.excluded_corporate_action), ln('· jendela CA belum lengkap', T.ca_window_incomplete),
    h('div', { class: 'note-s' }, `Cek silang ledger: ${Object.entries(cnt).map(([k, n]) => `${k} ${n}`).join(' · ') || '—'}. Hasil hanya dihitung atas "layak dievaluasi".`));
}

/** descriptive results of evaluable signals, straight from the monitor @param {any} M */
function renderPerf(M) {
  const P = M.performance;
  if (!P.overall || !P.overall.n) { mount($('p-perf'), h('div', { class: 'state' }, h('span', { class: 'na' }, 'BELUM ADA HASIL'), h('span', null, `0 sinyal matang & layak. Tidak ada angka return yang ditampilkan — pending tidak dihitung sebagai hasil.`))); return; }
  const o = P.overall, dw = o.date_weighted, ew = o.event_weighted;
  const grp = (/** @type {Record<string, any>} */ g, /** @type {string} */ title) => h('div', null, h('b', null, title), ...Object.entries(g).map(([k, v]) => h('div', { class: 'ln num' }, h('span', { class: 'muted' }, k), `n ${num(v.n)} · excess bersih ${spct(v.date_weighted?.net_excess, 2)}`)));
  mount($('p-perf'),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, `n = ${num(o.n)} sinyal, ${num(o.dates)} tanggal`), ''),
    h('div', { class: 'ln num' }, h('span', { class: 'muted' }, 'Excess bersih vs IHSG (bobot tanggal)'), h('b', { class: dir(dw.net_excess) }, spct(dw.net_excess, 2))),
    h('div', { class: 'ln num' }, h('span', { class: 'muted' }, 'Excess bersih (bobot event)'), spct(ew.net_excess, 2)),
    h('div', { class: 'ln num' }, h('span', { class: 'muted' }, 'Return bersih absolut (tanggal / event)'), `${spct(dw.net_absolute, 2)} / ${spct(ew.net_absolute, 2)}`),
    h('div', { class: 'ln num' }, h('span', { class: 'muted' }, 'Win rate bersih'), pct(o.win_net_absolute_pct, 1)),
    grp(P.by_regime, 'Per regime'), grp(P.by_year, 'Per tahun'),
    h('div', { class: 'banner warn' }, M.performance_note));
}

/** @param {any} M */
function renderCompleteness(M) {
  const C = M.completeness;
  const ln = (/** @type {string} */ k, /** @type {any} */ v, bad = false) => h('div', { class: 'ln' }, h('span', { class: 'muted' }, k), h('span', { class: 'num ' + (bad ? 'warn' : '') }, Array.isArray(v) ? (v.length ? v.join(', ') : '0') : String(v)));
  mount($('p-cmp'),
    ln('Data pasar terakhir dipakai', dd(C.market_db_latest)), ln('Sesi sejak mulai / diproses', `${C.sessions_since_start} / ${C.sessions_processed}`, C.sessions_since_start !== C.sessions_processed),
    ln('Sesi belum diproses', C.sessions_not_processed, C.sessions_not_processed.length > 0), ln('Sesi tanpa data IHSG', C.sessions_without_jkse, C.sessions_without_jkse.length > 0),
    ln('Sinyal tanpa RS rating', C.signals_without_rs_rating, C.signals_without_rs_rating > 0), ln('Outcome tanpa IHSG', C.outcomes_without_ihsg, C.outcomes_without_ihsg > 0),
    ln('Hash definisi tidak cocok', C.definition_hash_mismatch, C.definition_hash_mismatch > 0),
    h('div', { class: 'note-s' }, 'Ledger memakai kunci unik (sesi, saham, varian) — run ulang tidak menggandakan sinyal. Setiap baris menyimpan versi + sha256 definisi saat dibentuk.'));
}

/** @param {any} R */
function renderRules(R) {
  const U = R.rules;
  mount($('src-rule'), U.source);
  mount($('p-rule'), ...[['Horizon', U.horizon], ['Biaya', U.cost], ['Layak dievaluasi', U.evaluable], ['Gerbang', U.gates], ['Pembobotan', U.weighting], ['Independen', U.independence], ['Definisi dikunci', U.frozen]]
    .map(([k, v]) => h('div', null, h('b', null, k + ': '), v)));
}

/** @param {any} R */
function renderLedger(R) {
  if (isNA(R.ledger)) { naState($('p-led'), 'NOT AVAILABLE', R.ledger.reason); return; }
  const sel = /** @type {HTMLSelectElement} */ ($('fst'));
  if (sel.options.length <= 1) { for (const k of Object.keys(STATUS_INFO)) sel.append(h('option', { value: k }, `${k} (${R.status_counts[k] ?? 0})`)); sel.value = st.get('s'); sel.onchange = () => { st.set({ s: sel.value }); renderLedger(R); }; }
  const rows = st.get('s') ? R.ledger.filter((/** @type {any} */ r) => r.status === st.get('s')) : R.ledger;
  mount($('src-led'), h('b', null, num(rows.length)), ` dari ${num(R.ledger.length)} sinyal`);
  const back = 'forward.html' + location.search;
  // a fresh node per cell (a shared node would be moved into the last cell only)
  const dash = () => h('span', { class: 'muted', title: 'belum matang — tidak ada hasil (bukan 0)' }, 'pending');
  table($('p-led'), { caption: 'Ledger sinyal RS26', rows, sortKey: 'ses', sortDir: -1, empty: 'Tidak ada sinyal dengan status ini.', columns: [
    { key: 'ses', label: 'Sesi sinyal', sort: r => r.session + r.code, cell: r => h('span', { class: 'num' }, dd(r.session)) },
    { key: 'code', label: 'Saham', sort: r => r.code, cell: r => h('a', { href: './saham.html?s=' + encodeURIComponent(r.code) + '&from=' + encodeURIComponent(back) }, h('b', null, r.code)) },
    { key: 'st', label: 'Status', sort: r => r.status, cell: r => h('span', { title: STATUS_INFO[r.status]?.[1] ?? '' }, h('span', { class: 'tag ' + (STATUS_INFO[r.status]?.[0] ?? '') }, r.status), r.status_note ? h('div', { class: 'muted', style: { fontSize: '10px' } }, r.status_note) : '') },
    { key: 'el', label: 'Eligible', cell: r => (r.eligible === 1 ? h('span', { class: 'up' }, 'ya') : h('span', { class: 'down', title: `rata-rata nilai 20h Rp${num((r.avg_value20 ?? 0) / 1e9, 2)} M` }, 'tidak')) },
    { key: 'ind', label: 'Independen', cell: r => (r.independent ? 'ya' : h('span', { class: 'warn' }, 'berulang')) },
    { key: 'rr', label: 'RS rating', num: true, sort: r => r.rs_rating, cell: r => num(r.rs_rating) },
    { key: 'cl', label: 'Close t', num: true, sort: r => r.close, cell: r => num(r.close) },
    { key: 'reg', label: 'Regime t', cell: r => regimeTag(r.regime) },
    { key: 'r5', label: 'r5 / excess IHSG / bersih', num: true, sort: r => r.net, cell: r => (r.r5 == null ? dash() : h('span', { class: 'num' }, `${spct(r.r5, 2)} / ${spct(r.x5_ihsg, 2)} / `, h('b', { class: dir(r.net) }, spct(r.net, 2)))) },
    { key: 'def', label: 'Definisi', cell: r => h('span', { class: 'num muted', title: r.created_at }, `${r.def_version} · ${r.def_sha}…`) },
  ] });
  mount($('f-led'), 'Snapshot (close, RS rating, regime, eligible) disimpan saat sinyal dibentuk dan tidak dihitung ulang. Hasil kosong = pending, bukan 0. Klik saham untuk Stock Detail.');
}

async function renderAlerts() {
  const L = F.local;
  if (isNA(L)) { naState($('p-alert'), 'HANYA MODE LOKAL', L.reason); return; }
  const A = L.alert_outcomes;
  const wrap = h('div'); mount($('p-alert'), h('div', { class: 'panel-b', style: { paddingBottom: 0 } }, h('div', { class: 'banner warn' }, A.label)), wrap);
  table(wrap, { caption: 'Hasil alert intraday per jenis', rows: A.types, sortKey: 'n', sortDir: -1, columns: [
    { key: 't', label: 'Jenis alert', sort: r => r.type, cell: r => h('b', { class: 'num' }, r.type) },
    { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => num(r.n) },
    { key: 'p', label: 'Periode', cell: r => h('span', { class: 'num muted' }, `${dd(r.a)} → ${dd(r.z)}`) },
    { key: 'w', label: 'Win %', num: true, sort: r => r.win_pct, cell: r => pct(r.win_pct, 1) },
    { key: 'r', label: 'Return ke close', num: true, sort: r => r.r_close_pct, cell: r => h('span', { class: dir(r.r_close_pct) }, spct(r.r_close_pct, 2)) },
  ] });
}

load();
