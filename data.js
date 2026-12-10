// @ts-check
// Data Center V2. Reads /api/v2/data and /api/v2/data/coverage, formats only. Data-quality findings are displayed,
// never corrected here. Recorder / supervisor / backups arrive only from a server running in local mode.
import { api, h, mount, $, num, pct, dd, dt, isNA, loading, errorState, emptyState, naState, table, stockLink, renderNav, initTheme } from './v2.js';

/** @typedef {import('./types.js').DataCenter} DataCenter */
/** @typedef {import('./types.js').CoveragePage} CoveragePage */

initTheme();
renderNav($('nav'), 'data');
const PANELS = ['p-feat', 'p-runs', 'p-fresh', 'p-quality', 'p-div', 'p-ca', 'p-ksei', 'p-ins', 'p-dv', 'p-local'];
/** @param {string} id @param {() => void} fn */
function safe(id, fn) { try { fn(); } catch (e) { console.error(id, e); errorState($(id), e); } }
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
/** calendar-day age of a YYYY-MM-DD(…) value */

async function load() {
  PANELS.forEach(id => loading($(id)));
  /** @type {DataCenter} */ let D;
  try { D = await api('/api/v2/data'); } catch (e) { PANELS.forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data tidak dapat dimuat.')); return; }
  safe('head', () => renderHead(D));
  safe('p-runs', () => renderRuns(D));
  safe('p-feat', () => renderFeatures(D));
  safe('p-fresh', () => renderFresh(D));
  safe('p-quality', () => renderQuality(D));
  safe('p-div', () => renderDup(D));
  safe('p-ca', () => renderCa(D));
  safe('p-ksei', () => renderKsei(D));
  safe('p-ins', () => renderInsiders(D));
  safe('p-dv', () => renderDividends(D));
  safe('p-local', () => renderLocal(D));
}

/** @param {DataCenter} D */
function renderHead(D) {
  const last = D.runs[0], price = D.freshness.find(f => f.table === 'daily_prices');
  const cov = (/** @type {string} */ k) => D.coverage.tally.find(t => t.status === k)?.n ?? 0;
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Data Center'), h('span', { class: 'v' }, 'Kesehatan & cakupan data')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi harga terakhir'), h('span', { class: 'v num' }, dd(price?.latest))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Pipeline terakhir'), h('span', { class: 'v ' + (last?.status === 'done' ? 'up' : 'down') }, last ? `#${last.run_id} ${last.status}` : '—')),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Coverage ticker'), h('span', { class: 'v num' }, h('span', { class: 'up' }, num(cov('COMPLETE'))), ' / ', h('span', { class: 'warn' }, num(cov('PARTIAL'))))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Dividen ganda'), h('span', { class: 'v num warn' }, num(D.quality.duplicate_dividends.count))),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (D.mode === 'local' ? 'warn' : 'ok') }), D.mode === 'local' ? 'MODE LOKAL' : 'MODE PUBLIK')));
}

// ---------------------------------------------------------------- pipeline runs ---------------------------------
/** @param {DataCenter} D */
function renderRuns(D) {
  const host = $('p-runs'); const listHost = h('div'), detail = h('div', { class: 'panel-b', style: { borderTop: '1px solid var(--line)' } });
  const F = D.health.failures;
  const sum = h('div', { class: 'panel-b', style: { fontSize: '12px', paddingBottom: '4px' } },
    h('div', null, h('b', null, `${F.failed} dari ${F.window} run terakhir tidak selesai`), Object.keys(F.by_step).length ? ' · langkah gagal: ' + Object.entries(F.by_step).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(', ') : ''),
    F.last_failed ? h('div', { class: 'muted' }, `Kegagalan terakhir: run #${F.last_failed.run_id} · ${dt(F.last_failed.at)} · ${F.last_failed.steps.join(', ') || '—'}${F.last_failed.error ? ' — ' + F.last_failed.error : ''}`) : h('div', { class: 'muted' }, 'Tidak ada kegagalan di jendela ini.'));
  mount(host, sum, listHost, detail);
  /** @param {DataCenter['runs'][number]} r */
  const show = r => {
    mount(detail, h('div', { class: 'muted', style: { fontSize: '11px' } }, `Langkah run #${r.run_id} (${r.kind}) · mulai ${dt(r.started_at)} · selesai ${dt(r.finished_at)}`),
      ...(r.error ? [h('div', { class: 'banner warn' }, r.error)] : []), h('div'));
    table(/** @type {Element} */ (detail.lastElementChild), { caption: 'Langkah pipeline', rows: r.steps, columns: [
      { key: 'n', label: 'Langkah', cell: s => h('span', { class: 'num' }, s.name) },
      { key: 's', label: 'Status', cell: s => h('span', { class: 'tag ' + (s.status === 'ok' ? 'up' : s.status === 'failed' ? 'down' : '') }, s.status) },
      { key: 'd', label: 'Durasi', num: true, sort: s => s.seconds, cell: s => (s.seconds == null ? '—' : num(s.seconds) + ' dtk') },
      { key: 'x', label: 'Catatan', wrap: true, cell: s => s.error ?? s.reason ?? s.note ?? '' },
    ] });
  };
  table(listHost, { caption: 'Riwayat pipeline', rows: D.runs, columns: [
    { key: 'id', label: 'Run', num: true, sort: r => r.run_id, cell: r => h('button', { class: 'btn', type: 'button', onclick: () => show(r), 'aria-label': `Lihat langkah run ${r.run_id}` }, '#' + r.run_id) },
    { key: 'k', label: 'Jenis', cell: r => r.kind },
    { key: 'st', label: 'Status', sort: r => r.status, cell: r => h('span', { class: 'tag ' + (r.status === 'done' ? 'up' : r.status === 'failed' ? 'down' : 'warn') }, r.status) },
    { key: 'a', label: 'Mulai', sort: r => r.started_at, cell: r => h('span', { class: 'num muted' }, dt(r.started_at)) },
    { key: 'ok', label: 'Langkah ok', num: true, cell: r => `${r.steps.filter(s => s.status === 'ok').length}/${r.steps.length}` },
    { key: 'f', label: 'Gagal', wrap: true, cell: r => { const f = r.steps.filter(s => s.status === 'failed'); return f.length ? h('span', { class: 'down' }, f.map(s => s.name).join(', ')) : ''; } },
  ] });
  if (D.runs[0]) show(D.runs[0]);
}

// ---------------------------------------------------------------- freshness -------------------------------------
/** status → tag colour. Unknown / unjudged are never green. @param {string} s */
const stTag = s => h('span', { class: 'tag ' + (s === 'OK' ? 'up' : s === 'TERTINGGAL' || s === 'TIDAK ADA' ? 'down' : s === 'PARSIAL' || s === 'TIDAK DIKETAHUI' ? 'warn' : '') }, s);
const FEATURE_LABEL = /** @type {Record<string, string>} */ ({});

/** which user-facing features depend on which dataset, worst status first @param {DataCenter} D */
function renderFeatures(D) {
  const H = D.health;
  for (const f of H.features) FEATURE_LABEL[f.id] = f.label;
  mount($('src-feat'), `sesi terbaru yang masuk ${dd(H.ref_session)} · ${H.features.length} fitur`);
  table($('p-feat'), { caption: 'Dampak status dataset ke fitur', rows: H.features, sortKey: 'st', columns: [
    { key: 'f', label: 'Fitur', sort: f => f.label, cell: f => h('a', { href: f.href }, f.label) },
    { key: 'st', label: 'Status terburuk', sort: f => H.statuses.indexOf(f.status), cell: f => stTag(f.status) },
    { key: 'i', label: 'Masalah', wrap: true, cell: f => f.issues.length ? h('span', { class: 'warn' }, f.issues.join(' · ')) : h('span', { class: 'muted' }, '—') },
    { key: 'd', label: 'Bergantung pada', wrap: true, cell: f => h('span', { class: 'chips' }, ...f.datasets.map((/** @type {any} */ d) => h('span', { class: 'chip', title: d.status }, `${d.dataset} · ${d.status}`))) },
  ] });
  mount($('f-feat'), 'Status fitur = status terburuk dari dataset yang dipakainya; REFERENSI dan TIDAK DINILAI dicantumkan tetapi tidak dianggap gangguan. ', H.calendar_note);
}

/** dataset status against its own schedule (replaces the generic age colouring) @param {DataCenter} D */
function renderFresh(D) {
  const H = D.health;
  table($('p-fresh'), { caption: 'Status dataset', rows: H.datasets, sortKey: 'st', columns: [
    { key: 'd', label: 'Dataset', sort: x => x.dataset, cell: x => h('span', null, x.dataset, h('div', { class: 'muted num', style: { fontSize: '10px' } }, x.table)) },
    { key: 's', label: 'Jadwal', sort: x => x.schedule, cell: x => h('span', { class: 'muted' }, x.schedule) },
    { key: 'l', label: 'Terbaru', sort: x => x.latest, cell: x => h('span', { class: 'num' }, x.latest ? String(x.latest).slice(0, 10) : '—') },
    { key: 'st', label: 'Status', sort: x => H.statuses.indexOf(x.status), cell: x => stTag(x.status) },
    { key: 'r', label: 'Alasan', wrap: true, cell: x => h('span', null, x.reason, x.pipeline?.last_ok ? h('div', { class: 'muted', style: { fontSize: '10px' } }, `langkah "${x.step}" sukses terakhir: run #${x.pipeline.last_ok.run_id} · ${dt(x.pipeline.last_ok.at)}`) : '') },
    { key: 'f', label: 'Dipakai oleh', wrap: true, cell: x => x.features.length ? h('span', { class: 'muted' }, x.features.map((/** @type {string} */ id) => FEATURE_LABEL[id] ?? id).join(', ')) : h('span', { class: 'muted' }, 'tidak dipakai halaman V2') },
  ] });
  mount($('f-fresh'), h('b', null, 'Aturan: '), `harian — ${H.rules.harian}; mingguan — ${H.rules.mingguan}; peristiwa — ${H.rules.peristiwa}; referensi — ${H.rules.referensi}.`);
}

// ---------------------------------------------------------------- quality ---------------------------------------
/** @param {DataCenter} D */
function renderQuality(D) {
  const Q = D.quality, C = D.coverage, hHost = h('div');
  const ln = (/** @type {string} */ k, /** @type {Node|string} */ v) => h('div', { class: 'ln' }, h('span', { class: 'muted' }, k), v);
  mount($('p-quality'), h('div', { class: 'panel-b', style: { fontSize: '12px', gap: '8px' } },
    ln('Rentang harga historis', h('span', { class: 'num' }, `${dd(C.history.earliest)} → ${dd(C.history.latest)} · ${num(C.history.price_rows)} baris`)),
    ...C.tally.map(t => ln(`Ticker ${t.status}`, h('span', { class: t.status === 'COMPLETE' ? 'up' : 'warn' }, `${num(t.n)} · sesi hilang ${num(t.missing)} · dugaan CA ${num(t.ca)}`))),
    ln('QC terakhir', isNA(Q.qc) ? 'NOT AVAILABLE' : dt(Q.qc.checked_at)),
    ln('Dividen ganda', h('span', { class: 'warn' }, `${num(Q.duplicate_dividends.count)} pasang · ${num(Q.duplicate_dividends.affected_codes)} saham`)),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Cek API sumber data (api_health_log, 10 terakhir)'), hHost,
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Keputusan owner tertunda: ' + D.pending_decisions.join(' · '))));
  table(hHost, { caption: 'Cek API', rows: Q.api_health, columns: [
    { key: 'c', label: 'Waktu', cell: r => h('span', { class: 'num muted' }, dt(r.checked_at)) },
    { key: 'o', label: 'Hasil', cell: r => h('span', { class: 'tag ' + (r.ok ? 'up' : 'down') }, r.ok ? 'OK' : 'GAGAL') },
    { key: 'l', label: 'Sesi terbaru', cell: r => h('span', { class: 'num' }, dd(r.latest_date)) },
    { key: 'u', label: 'Kuota terpakai', num: true, cell: r => num(r.used_today) },
  ] });
}

/** @param {DataCenter} D */
function renderDup(D) {
  const X = D.quality.duplicate_dividends, host = h('div');
  mount($('p-div'), h('div', { class: 'panel-b' },
    h('div', { class: 'banner warn' }, `Aturan: ${X.rule}. ${num(X.count)} pasang di ${num(X.affected_codes)} saham. ${X.action}.`), host));
  table(host, { caption: 'Dividen ganda', rows: X.rows, empty: 'Tidak ada pasangan dividen ganda.', columns: [
    { key: 'c', label: 'Saham', sort: r => r.code, cell: r => stockLink(r.code) },
    { key: 'a', label: 'Ex-date A', sort: r => r.ex_a, cell: r => h('span', { class: 'num' }, dd(r.ex_a)) },
    { key: 'b', label: 'Ex-date B', cell: r => h('span', { class: 'num' }, dd(r.ex_b)) },
    { key: 'v', label: 'Dividen/saham', num: true, sort: r => r.dps, cell: r => num(r.dps, 2) },
    { key: 'f', label: 'Tahun buku', cell: r => r.fy ?? '—' },
  ] });
  if (X.count > X.rows.length) host.append(h('div', { class: 'muted', style: { fontSize: '10.5px', padding: '6px 14px' } }, `menampilkan ${X.rows.length} dari ${X.count}`));
}

// ---------------------------------------------------------------- coverage (paginated) ---------------------------
let covPage = 1;
async function loadCoverage() {
  const host = $('p-cov'), st = /** @type {HTMLSelectElement} */ ($('cst')).value, qv = /** @type {HTMLInputElement} */ ($('cq')).value.trim().toUpperCase();
  if (qv && !/^[A-Z0-9-]{1,10}$/.test(qv)) { emptyState(host, 'Kode saham hanya huruf/angka.'); return; }
  loading(host, 5);
  /** @type {CoveragePage} */ let C;
  const qs = new URLSearchParams({ page: String(covPage), page_size: '25' }); if (st) qs.set('status', st); if (qv) qs.set('q', qv);
  try { C = await api('/api/v2/data/coverage?' + qs); } catch (e) { errorState(host, e, loadCoverage); return; }
  mount($('cpage'), `hal ${C.page} / ${C.pages} · ${num(C.total)} saham`);
  /** @type {HTMLButtonElement} */ ($('cprev')).disabled = C.page <= 1;
  /** @type {HTMLButtonElement} */ ($('cnext')).disabled = C.page >= C.pages;
  table(host, { caption: 'Coverage per saham', rows: C.rows, empty: 'Tidak ada saham yang cocok.', columns: [
    { key: 'c', label: 'Saham', cell: r => stockLink(r.code) },
    { key: 's', label: 'Status', cell: r => h('span', { class: 'tag ' + (r.status === 'COMPLETE' ? 'up' : 'warn') }, r.status) },
    { key: 'e', label: 'Sejak', cell: r => h('span', { class: 'num muted' }, dd(r.earliest_date)) },
    { key: 'l', label: 'Sampai', cell: r => h('span', { class: 'num' }, dd(r.latest_date)) },
    { key: 'n', label: 'Baris / sesi', num: true, cell: r => `${num(r.total_records)} / ${num(r.expected_sessions)}` },
    { key: 'm', label: 'Sesi hilang', num: true, cell: r => h('span', { class: r.missing_sessions ? 'warn' : 'muted' }, num(r.missing_sessions)) },
    { key: 'ca', label: 'Dugaan CA', num: true, cell: r => num(Number(r.ca_suspects) || 0) },
    { key: 'p', label: 'Periode hilang', wrap: true, cell: r => r.missing_periods ?? '' },
  ] });
}

// ---------------------------------------------------------------- reference lists --------------------------------
/** @param {DataCenter} D */
function renderCa(D) {
  table($('p-ca'), { caption: 'Corporate action', rows: D.corporate_actions, empty: 'Belum ada corporate action.', columns: [
    { key: 'd', label: 'Tanggal', sort: r => r.date, cell: r => h('span', { class: 'num' }, dd(r.date)) },
    { key: 'c', label: 'Saham', sort: r => r.code, cell: r => stockLink(r.code) },
    { key: 'k', label: 'Jenis', cell: r => r.kind },
    { key: 'r', label: 'Rasio', num: true, cell: r => num(r.ratio, 4) },
    { key: 'p', label: 'Close → acuan', num: true, cell: r => `${num(r.prior_close)} → ${num(r.reference_price)}` },
  ] });
}
/** @param {DataCenter} D */
function renderKsei(D) {
  const K = D.ksei, host = h('div');
  mount($('p-ksei'), h('div', { class: 'panel-b' },
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, 'Snapshot terbaru (bertanggal)'), h('span', { class: 'num' }, dd(K.latest_snapshot))),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, 'Jumlah snapshot'), h('span', { class: 'num' }, num(K.snapshots))),
    h('div', { class: 'ln' }, h('span', { class: 'muted' }, 'Total baris'), h('span', { class: 'num' }, num(K.rows))),
    K.undated_rows ? h('div', { class: 'banner warn' }, `${num(K.undated_rows)} baris tanpa snapshot_date — tanggal kepemilikan tidak diketahui, jangan dibaca sebagai posisi terkini.`) : null,
    host));
  table(host, { caption: 'KSEI per daftar', rows: K.by_list, columns: [
    { key: 'l', label: 'Daftar', cell: r => r.list_type },
    { key: 'n', label: 'Baris', num: true, cell: r => num(r.n) },
    { key: 's', label: 'Snapshot terbaru', cell: r => h('span', { class: 'num' }, dd(r.latest)) },
    { key: 'u', label: 'Tanpa tanggal', num: true, cell: r => h('span', { class: r.undated ? 'warn' : 'muted' }, num(r.undated)) },
  ] });
}
/** @param {DataCenter} D */
function renderInsiders(D) {
  table($('p-ins'), { caption: 'Orang dalam', rows: D.insiders, empty: 'Belum ada data.', columns: [
    { key: 'd', label: 'Tanggal', sort: r => r.date, cell: r => h('span', { class: 'num' }, dd(r.date)) },
    { key: 'c', label: 'Saham', sort: r => r.code, cell: r => stockLink(r.code) },
    { key: 'h', label: 'Pihak', wrap: true, cell: r => r.holder ?? '—' },
    { key: 'a', label: 'Aksi', cell: r => h('span', { class: /buy|beli/i.test(r.action_type ?? '') ? 'up' : /sell|jual/i.test(r.action_type ?? '') ? 'down' : '' }, r.action_type ?? '—') },
    { key: 's', label: 'Perubahan (lembar)', num: true, cell: r => num(r.change_shares) },
    { key: 'p', label: 'Kepemilikan', num: true, cell: r => pct(r.cur_pct, 2) },
  ] });
}
/** @param {DataCenter} D */
function renderDividends(D) {
  table($('p-dv'), { caption: 'Dividen', rows: D.dividends, empty: 'Belum ada data.', columns: [
    { key: 'e', label: 'Ex-date', sort: r => r.ex_date, cell: r => h('span', { class: 'num' }, dd(r.ex_date)) },
    { key: 'c', label: 'Saham', sort: r => r.code, cell: r => stockLink(r.code) },
    { key: 'v', label: 'Dividen/saham', num: true, sort: r => r.dps, cell: r => num(r.dps, 2) },
    { key: 'p', label: 'Pembayaran', cell: r => h('span', { class: 'num muted' }, dd(r.payment_date)) },
    { key: 'f', label: 'Tahun buku', cell: r => r.fiscal_year ?? '—' },
  ] });
}

// ---------------------------------------------------------------- local ----------------------------------------
/** @param {DataCenter} D */
function renderLocal(D) {
  const L = D.local;
  if (!L || isNA(L)) { naState($('p-local'), 'HANYA MODE LOKAL', L?.reason ?? 'Jalankan server dengan --mode local.'); return; }
  const R = L.recorder, S = L.supervisor, ofHost = h('div'), rcHost = h('div'), bkHost = h('div');
  const recLine = isNA(R) ? 'NOT AVAILABLE' : `${R.status} · ${num(R.trades_today)} transaksi ${R.first_trade ?? '—'}–${R.last_trade ?? '—'} WIB · orderbook aktif ${R.orderbooks_last_10m}`;
  mount($('p-local'), h('div', { class: 'panel-b' },
    h('div', { class: 'g2' },
      h('div', { class: 'mini-stat' }, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Recorder hari ini'), h('div', null, recLine),
        !isNA(R) && R.gap_before_first_trade ? h('span', { class: 'tag down' }, `DATA GAP ${R.gap_before_first_trade.from}–${R.gap_before_first_trade.to}`) : null),
      h('div', { class: 'mini-stat' }, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Supervisor hari ini'),
        isNA(S) ? h('div', null, 'NOT AVAILABLE · ' + S.reason) : h('div', null, `terakhir ${S.last_event?.type ?? '—'} ${S.last_event?.time ?? ''}`,
          h('div', { class: 'muted', style: { fontSize: '10.5px' } }, Object.entries(S.events).map(([k, v]) => `${k} ${v}`).join(' · '))))),
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Kelengkapan sesi order flow (RESEARCH ONLY)'), ofHost,
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Receipt log ketersediaan data (availability probe)'), rcHost,
    h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Backup (D:/idx_backups)'), bkHost));
  if (isNA(L.orderflow)) naState(ofHost, 'NOT AVAILABLE', L.orderflow.reason);
  else table(ofHost, { caption: 'Sesi order flow', rows: L.orderflow.tally, columns: [
    { key: 's', label: 'Status', cell: r => h('span', { class: 'tag ' + (r.status === 'FULL' ? 'up' : r.status === 'PARTIAL' ? 'warn' : 'down') }, r.status) },
    { key: 'n', label: 'Sesi', num: true, cell: r => num(r.n) },
    { key: 'c', label: 'Rata² capture', num: true, cell: r => pct(r.avg_capture * 100, 0) },
  ] });
  if (isNA(L.receipts)) naState(rcHost, 'NOT AVAILABLE', L.receipts.reason);
  else table(rcHost, { caption: 'Receipt log', rows: L.receipts, columns: [
    { key: 'd', label: 'Dataset', cell: r => h('span', { class: 'num' }, r.dataset) },
    { key: 'n', label: 'Cek', num: true, cell: r => num(r.n) },
    { key: 'c', label: 'Lengkap', num: true, cell: r => `${num(r.complete)} (${pct(r.n ? 100 * r.complete / r.n : null, 0)})` },
    { key: 's', label: 'Sesi terakhir', cell: r => h('span', { class: 'num' }, dd(r.last_session)) },
    { key: 'l', label: 'Dicek', cell: r => h('span', { class: 'num muted' }, dt(r.last_checked)) },
  ] });
  if (isNA(L.backups)) naState(bkHost, 'NOT AVAILABLE', L.backups.reason);
  else table(bkHost, { caption: 'Backup', rows: L.backups, columns: [
    { key: 'n', label: 'Nama', cell: r => h('span', { class: 'num' }, r.name) },
    { key: 'k', label: 'Jenis', cell: r => r.kind },
    { key: 'b', label: 'Ukuran', num: true, sort: r => r.bytes, cell: r => (r.bytes == null ? '—' : num(r.bytes / 1e9, 2) + ' GB') },
    { key: 'm', label: 'Diubah', sort: r => r.modified, cell: r => h('span', { class: 'num muted' }, dt(r.modified)) },
  ] });
}

$('cst').addEventListener('change', () => { covPage = 1; loadCoverage(); });
let qTimer = 0;
$('cq').addEventListener('input', () => { clearTimeout(qTimer); qTimer = window.setTimeout(() => { covPage = 1; loadCoverage(); }, 250); });
$('cprev').addEventListener('click', () => { if (covPage > 1) { covPage--; loadCoverage(); } });
$('cnext').addEventListener('click', () => { covPage++; loadCoverage(); });
load();
loadCoverage();
