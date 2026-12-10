// @ts-check
// AI Learning V2. Reads /api/v2/ai, formats only. Shows the honest state of every learning registry: counts come from
// registries that exist; models / feature importance are NOT AVAILABLE because no model exists. Ajaib-derived learning
// (alert outcomes, mute decisions, order-flow events) arrives only from a server running in local mode.
import { api, h, mount, $, num, pct, dd, dt, isNA, loading, errorState, emptyState, naState, table, renderNav, initTheme } from './v2.js';

/** @typedef {import('./types.js').AiStatus} AiStatus */

initTheme();
renderNav($('nav'), 'ai');
const PANELS = ['p-proc', 'p-funnel', 'p-model', 'p-reg', 'p-promo', 'p-hist', 'p-live'];
const STATUS_CLS = /** @type {Record<string, string>} */ ({ HYPOTHESIS: '', RESEARCHING: 'warn', VALIDATING: 'warn', PASSED: 'up', FAILED: 'down', 'FORWARD VALIDATION': 'info', 'PRODUCTION APPROVED': 'up' });
const badge = (/** @type {string} */ st) => h('span', { class: 'tag ' + (STATUS_CLS[st] ?? '') }, st);
/** @param {string} id @param {() => void} fn */
function safe(id, fn) { try { fn(); } catch (e) { console.error(id, e); errorState($(id), e); } }

async function load() {
  PANELS.forEach(id => loading($(id)));
  /** @type {AiStatus} */ let A;
  try { A = await api('/api/v2/ai'); } catch (e) { PANELS.forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data tidak dapat dimuat.')); return; }
  safe('head', () => renderHead(A));
  safe('p-funnel', () => renderFunnel(A));
  safe('p-proc', () => renderProcesses(A));
  safe('p-model', () => renderModel(A));
  safe('p-reg', () => renderRegistry(A));
  safe('p-promo', () => renderPromotion(A));
  safe('p-hist', () => renderHistory(A));
  safe('p-live', () => renderLive(A));
}

/** @param {AiStatus} A */
function renderHead(A) {
  const f = A.funnel, st = isNA(f.studies) ? null : f.studies;
  const pc = (/** @type {any} */ x) => (isNA(x) ? 'n/a' : num(x.count));
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'AI Learning'), h('span', { class: 'v' }, 'Status apa adanya')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Pola terdaftar'), h('span', { class: 'v num' }, isNA(f.patterns) ? 'n/a' : num(f.patterns.total))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Model ML'), h('span', { class: 'v num' }, isNA(A.models) ? '0 (tidak ada)' : '—')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'PRODUCTION APPROVED'), h('span', { class: 'v num' }, isNA(f.patterns) ? 'n/a' : num(f.patterns.approved_with_signoff + (st ? st.production_approved : 0)))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Studi riset'), h('span', { class: 'v num' }, st ? num(st.total) : 'n/a')),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (A.mode === 'local' ? 'warn' : 'ok') }), A.mode === 'local' ? 'MODE LOKAL (data Ajaib aktif)' : 'MODE PUBLIK')));
}

/** real evaluation / recording processes with their last run @param {AiStatus} A */
function renderProcesses(A) {
  table($('p-proc'), { caption: 'Proses evaluasi', rows: /** @type {any} */ (A).processes, columns: [
    { key: 'n', label: 'Proses', cell: r => h('span', null, h('a', { href: r.link }, h('b', null, r.name)), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, r.source)) },
    { key: 'k', label: 'Jenis', cell: r => h('span', { class: 'muted' }, r.kind) },
    { key: 's', label: 'Jadwal', cell: r => h('span', { class: 'muted' }, r.schedule) },
    { key: 'l', label: 'Run terakhir', cell: r => r.last ? h('span', null, h('span', { class: 'num' }, dt(r.last.at)), ' ', h('span', { class: 'tag ' + (r.last.status === 'ok' ? 'up' : r.last.status === 'failed' ? 'down' : '') }, r.last.status ?? '—')) : h('span', { class: 'muted' }, 'belum pernah') },
    { key: 'o', label: 'Keluaran', wrap: true, cell: r => r.output },
  ] });
}

/** one funnel stage box */
function stage(/** @type {string} */ title, /** @type {any} */ x, /** @type {string} */ hint) {
  return h('div', { class: 'mini-stat', style: { minWidth: '0' } },
    h('div', { class: 'muted', style: { fontSize: '11px', letterSpacing: '.04em' } }, title),
    isNA(x) ? h('div', null, h('div', { class: 'v', style: { fontSize: '13px' } }, 'NOT AVAILABLE'), h('div', { class: 'muted', style: { fontSize: '10.5px' } }, x.reason))
      : h('div', null, h('div', { class: 'v num big' }, num(x.count)), x.note ? h('div', { class: 'muted', style: { fontSize: '10.5px' } }, x.note) : null, h('div', { class: 'muted', style: { fontSize: '10px', marginTop: '4px' } }, 'sumber: ' + x.source)),
    h('div', { class: 'muted', style: { fontSize: '10.5px', marginTop: '6px', borderTop: '1px dashed var(--line)', paddingTop: '4px' } }, hint));
}

/** @param {AiStatus} A */
function renderFunnel(A) {
  const f = A.funnel, st = f.studies, lab = f.validation_lab, tot = lab.results || 1;
  const get = (/** @type {string} */ k) => lab.verdicts.find(v => v.verdict === k)?.n ?? 0;
  const arrow = () => h('div', { 'aria-hidden': 'true', class: 'muted', style: { alignSelf: 'center', fontSize: '18px' } }, '→');
  mount($('p-funnel'), h('div', { class: 'panel-b' },
    h('div', { class: 'banner info' }, A.learning_definition),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'A. Registry pola order flow (satu-satunya pattern registry: orderflow.db) — tahap sesuai status di skema'),
    isNA(f.patterns) ? h('div', { class: 'state' }, h('span', { class: 'na' }, 'NOT AVAILABLE'), f.patterns.reason)
      : h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${f.patterns.statuses.length * 2 - 1}, auto)`, gap: '6px', alignItems: 'stretch', overflowX: 'auto' } },
        ...f.patterns.statuses.flatMap((/** @type {string} */ s, /** @type {number} */ i) => [...(i ? [arrow()] : []), stage(s, { count: /** @type {any} */ (f.patterns).counts[s], source: 'of_patterns.status', note: null }, s === 'APPROVED' ? 'butuh approved_by (owner)' : s === 'RETIRED' ? 'dipensiunkan' : 'tahap riset')])),
    isNA(f.patterns) ? null : h('div', { class: 'muted', style: { fontSize: '10.5px' } }, `sumber: ${f.patterns.source}. ${f.patterns.note ?? ''} ${f.patterns.no_validated_stage}.`),
    h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '6px' } }, 'B. Studi riset (registry kurasi) — lolos uji historis BUKAN persetujuan produksi'),
    isNA(st) ? h('div', { class: 'state' }, h('span', { class: 'na' }, 'NOT AVAILABLE'), st.reason)
      : h('div', { class: 'g4' },
        ...[['Hipotesis', st.hypothesis, ''], ['Sedang diteliti', st.researching, 'warn'], ['Lolos historis', st.passed_historical, 'up'], ['Forward validation', st.forward_validation, 'info'],
          ['Gagal', st.failed, 'down'], ['Production approved', st.production_approved, st.production_approved ? 'up' : ''], ['Total studi', st.total, '']].map(([k, v, c]) =>
          h('div', { class: 'kv' }, h('span', { class: 'k' }, String(k)), h('span', { class: 'v num ' + c }, num(/** @type {number} */ (v)))))),
    isNA(st) ? null : h('div', { class: 'muted', style: { fontSize: '10.5px' } }, `sumber: ${st.source} · dikurasi ${dd(st.curated_at)}`),
    h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '6px' } }, `C. Validation Lab — ${num(lab.results)} hasil sinyal × segmen · dihitung ${dt(lab.computed_at)} · panel ${dd(lab.panel_from)}–${dd(lab.panel_to)} · tanpa biaya · tanpa walk-forward`),
    h('div', { class: 'stack', role: 'img', 'aria-label': `${get('di atas pasar')} di atas pasar, ${get('memuat nol')} memuat nol, ${get('di bawah pasar')} di bawah pasar` },
      h('i', { style: { width: (get('di atas pasar') / tot * 100) + '%', background: 'var(--up)' } }), h('i', { style: { width: (get('memuat nol') / tot * 100) + '%', background: 'var(--neutral-bar)' } }), h('i', { style: { width: (get('di bawah pasar') / tot * 100) + '%', background: 'var(--down)' } })),
    h('div', { class: 'legend' }, h('span', { class: 'up' }, 'di atas pasar ' + get('di atas pasar')), h('span', { class: 'muted' }, 'memuat nol ' + get('memuat nol')), h('span', { class: 'down' }, 'di bawah pasar ' + get('di bawah pasar')))));
}

/** @param {AiStatus} A */
function renderModel(A) {
  mount($('p-model'), h('div', { class: 'panel-b' },
    h('div', { class: 'state' }, h('span', { class: 'na' }, 'MODEL REGISTRY · NOT AVAILABLE'), h('span', null, A.models.reason)),
    h('div', { class: 'state' }, h('span', { class: 'na' }, 'FEATURE IMPORTANCE · NOT AVAILABLE'), h('span', null, A.feature_importance.reason)),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Kedua panel ini akan terisi otomatis bila backend mulai menulis model ke registry. Tidak ada angka contoh yang ditampilkan.')));
}

/** @param {AiStatus} A */
function renderRegistry(A) {
  const R = A.registries; if (isNA(R)) { naState($('p-reg'), 'NOT AVAILABLE', R.reason); return; }
  const DESC = /** @type {Record<string, string>} */ ({ of_patterns: 'pola terdaftar', of_pattern_stats: 'statistik pola', of_experiments: 'eksperimen (pra-registrasi)', of_models: 'model', of_predictions: 'prediksi', of_decisions: 'keputusan live' });
  const rows = Object.entries(R.tables).map(([t, n]) => ({ t, n }));
  table($('p-reg'), { caption: 'Isi tabel registry', rows, columns: [
    { key: 't', label: 'Tabel', cell: r => h('span', { class: 'num' }, r.t) },
    { key: 'd', label: 'Isi', cell: r => h('span', { class: 'muted' }, DESC[r.t] ?? '') },
    { key: 'n', label: 'Baris', num: true, sort: r => r.n, cell: r => (r.n == null ? 'n/a' : num(r.n)) },
    { key: 's', label: 'Status', cell: r => (r.n ? h('span', { class: 'tag info' }, 'TERISI') : h('span', { class: 'tag' }, 'KOSONG')) },
  ] });
}

/** @param {AiStatus} A */
function renderPromotion(A) {
  const sel = /** @type {HTMLSelectElement} */ ($('pst'));
  const statuses = [...new Set(A.promotion.map(p => p.status))];
  if (sel.options.length <= 1) for (const s of statuses) sel.append(h('option', { value: s }, s));
  const host = h('div'); mount($('p-promo'), host);
  const rows = () => A.promotion.filter(p => !sel.value || p.status === sel.value);
  const t = table(host, { caption: 'Status promosi', rows: rows(), sortKey: 'st', empty: 'Tidak ada studi dengan status ini.', columns: [
    { key: 'name', label: 'Studi', sort: r => r.name, cell: r => h('span', null, r.name, r.program ? h('span', { class: 'muted', style: { fontSize: '10.5px' } }, ' · ' + r.program) : null) },
    { key: 'st', label: 'Status', sort: r => r.status, cell: r => badge(r.status) },
    { key: 'dd', label: 'Keputusan', sort: r => r.decision_date, cell: r => h('span', { class: 'num muted' }, dd(r.decision_date)) },
    { key: 'pr', label: 'Dipromosikan ke produksi', cell: r => (r.promoted ? h('span', { class: 'tag up' }, 'YA') : h('span', { class: 'muted' }, 'tidak')) },
  ] });
  const upd = () => { t.update(rows()); mount($('phint'), `${rows().length} dari ${A.promotion.length} studi · ${A.promotion.filter(p => p.promoted).length} dipromosikan`); };
  sel.onchange = upd; upd();
}

/** @param {AiStatus} A */
function renderHistory(A) {
  const H = A.history, labHost = h('div'), decHost = h('div');
  mount($('p-hist'), h('div', { class: 'panel-b' },
    h('div', { class: 'muted', style: { fontSize: '11px' } }, `Run Validation Lab / regime study tercatat di pipeline (update_runs). Hasil Lab terakhir dihitung ${dt(H.lab_computed_at)}.`),
    labHost,
    h('div', { class: 'banner warn' }, H.note),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Keputusan riset terbaru'),
    decHost));
  if (H.lab_runs.length) table(labHost, { caption: 'Run lab', rows: [...H.lab_runs].reverse(), columns: [
    { key: 'r', label: 'Run', num: true, cell: r => '#' + r.run_id },
    { key: 'd', label: 'Tanggal', cell: r => h('span', { class: 'num muted' }, dt(r.date)) },
    { key: 's', label: 'Langkah', cell: r => r.step },
    { key: 'st', label: 'Status', cell: r => h('span', { class: r.status === 'ok' ? 'up' : r.status === 'failed' ? 'down' : 'muted' }, r.status) },
    { key: 'dur', label: 'Durasi', num: true, cell: r => (r.seconds == null ? '—' : num(r.seconds) + ' dtk') },
  ] }); else emptyState(labHost, 'Belum ada run lab/regime-study di update_runs (keduanya hanya jalan di run mingguan).');
  table(decHost, { caption: 'Keputusan riset', rows: H.research_decisions.slice(0, 12), empty: 'Belum ada keputusan tercatat.', columns: [
    { key: 'd', label: 'Tanggal', cell: r => h('span', { class: 'num muted' }, dd(r.date)) },
    { key: 'n', label: 'Studi', cell: r => r.name },
    { key: 's', label: 'Status', cell: r => badge(r.status) },
  ] });
}

/** @param {AiStatus} A */
function renderLive(A) {
  const L = A.local;
  if (!L || isNA(L)) { naState($('p-live'), 'HANYA MODE LOKAL', L?.reason ?? 'Jalankan server dengan --mode local.'); return; }
  const alertHost = h('div'), muteHost = h('div'), ofHost = h('div');
  mount($('p-live'), h('div', { class: 'panel-b' },
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Loop belajar alert live (alert_outcomes) — bucket yang win rate-nya rendah diredam otomatis'),
    alertHost,
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Keputusan peredaman (catatan langkah alert-review di pipeline)'),
    muteHost,
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Detektor order flow (RESEARCH ONLY)'),
    ofHost));
  const AL = L.alerts;
  if (isNA(AL)) naState(alertHost, 'NOT AVAILABLE', AL.reason);
  else table(alertHost, { caption: 'Outcome alert', rows: AL.types, sortKey: 'n', sortDir: -1, columns: [
    { key: 't', label: 'Tipe', cell: r => r.type },
    { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => num(r.n) },
    { key: 'm', label: 'Diredam', num: true, sort: r => r.muted, cell: r => num(r.muted) },
    { key: 'w', label: 'Win', num: true, sort: r => r.win_pct, cell: r => h('span', { class: r.win_pct < 40 ? 'down' : '' }, pct(r.win_pct, 0)) },
  ] });
  if (!isNA(AL)) alertHost.append(h('div', { class: 'muted', style: { fontSize: '10.5px', padding: '4px 0' } }, `${dd(AL.from)} → ${dd(AL.to)} · ${AL.days} hari`));
  table(muteHost, { caption: 'Keputusan peredaman', rows: L.mute_decisions, empty: 'Belum ada catatan alert-review.', columns: [
    { key: 'd', label: 'Run', cell: r => h('span', { class: 'num muted' }, `#${r.run_id} · ${dt(r.date)}`) },
    { key: 'n', label: 'Catatan', wrap: true, cell: r => r.note },
  ] });
  const OF = L.orderflow;
  if (isNA(OF)) { naState(ofHost, 'NOT AVAILABLE', OF.reason); return; }
  table(ofHost, { caption: 'Detektor order flow', rows: OF.detectors, sortKey: 'e', sortDir: -1, columns: [
    { key: 'd', label: 'Detektor', cell: r => h('span', { class: 'num' }, r.detector) },
    { key: 'e', label: 'Event', num: true, sort: r => r.events, cell: r => num(r.events) },
    { key: 'h', label: 'Di holdout', num: true, cell: r => num(r.holdout_events) },
    { key: 's', label: 'Sesi', num: true, cell: r => num(r.sessions) },
  ] });
  ofHost.append(h('div', { class: 'muted', style: { fontSize: '10.5px', padding: '4px 0' } },
    `${OF.label} · holdout mulai ${dd(OF.holdout_start)} · outcome: ${OF.outcomes.map(o => `${o.horizon} ${num(o.n)}`).join(' · ')} · ${num(OF.runs.n)} run (terakhir ${dt(OF.runs.last)})`));
}

load();
