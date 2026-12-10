// @ts-check
// RS26 Alert V2 — RS26@1 (A1) events from the forward ledger (/api/v2/forward: rs26.db + official monitor) with the
// frozen definition and the historical per-regime evidence from the research registry (/api/v2/research, study rs26-a1).
// Filters only subset ledger rows. INFORMATIONAL ONLY: nothing here feeds ranking, scoring or entries.
import { api, h, mount, $, num, spct, dd, dt, regimeTag, isNA, loading, errorState, naState, table, renderNav, initTheme, urlState } from './v2.js';
import { watchButton } from './watch-ui.js';

initTheme();
renderNav($('nav'), 'rs26');
const st = urlState({ q: '', ses: '', sek: '', reg: '', el: '', s: '' });
/** @type {any} */ let F = null;
/** @type {any} */ let Rs = null;
const STATUS_CLS = /** @type {Record<string, string>} */ ({ PENDING: '', EVALUABLE: 'up', CA_WINDOW_INCOMPLETE: 'warn', EXCLUDED_INELIGIBLE: 'down', EXCLUDED_CORPORATE_ACTION: 'down' });

async function load() {
  loading($('p-ev'), 6); loading($('p-def'), 3); loading($('p-reg'), 3);
  try { [F, Rs] = await Promise.all([api('/api/v2/forward'), api('/api/v2/research')]); }
  catch (e) { ['p-ev', 'p-def', 'p-reg'].forEach(id => errorState($(id), e, load)); mount($('head'), h('span', { class: 'down' }, 'Data RS26 tidak dapat dimuat.')); return; }
  const R = F.rs26;
  if (isNA(R.ledger)) { naState($('p-ev'), 'NOT AVAILABLE', R.ledger.reason); return; }
  renderHead(R); controls(R); draw(); renderDef(R); renderRegime(R);
}

/** @param {any} R */
function renderHead(R) {
  const M = R.monitor, L = R.ledger, sessions = [...new Set(L.map((/** @type {any} */ r) => r.session))].sort();
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Event tercatat'), h('span', { class: 'v big num' }, num(L.length))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi bersinyal'), h('span', { class: 'v num' }, `${num(sessions.length)} · terakhir ${dd(sessions.at(-1))}`)),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Forward validation'), h('a', { href: './forward.html', class: 'tag lg info' }, isNA(M) ? 'NOT AVAILABLE' : M.status)),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (R.monitor_state === 'OK' ? 'ok' : 'warn') }), isNA(M) ? 'monitor tidak ada' : `monitor ${dt(M.generated_at)} · data s/d ${dd(M.completeness.market_db_latest)}`)));
  const bear = L.length && L.every((/** @type {any} */ r) => r.regime === 'BEAR');
  if (bear) mount($('banner'), h('div', { class: 'banner warn' }, 'Semua event sejauh ini terjadi di regime BEAR — regime dengan bukti historis terlemah untuk A1 (lihat panel bawah). Forward di BEAR tidak otomatis mewakili regime lain.'));
}

/** @param {any} R */
function controls(R) {
  const L = R.ledger, fill = (/** @type {string} */ id, /** @type {string[]} */ vals, /** @type {(v: string) => string} */ lbl = v => v) => {
    const s = /** @type {HTMLSelectElement} */ ($(id)); for (const v of vals) s.append(h('option', { value: v }, lbl(v)));
  };
  fill('f-ses', [...new Set(L.map((/** @type {any} */ r) => r.session))].sort().reverse(), v => dd(v));
  fill('f-sek', [...new Set(L.map((/** @type {any} */ r) => r.sector ?? '__none'))].sort(), v => (v === '__none' ? '(tanpa data sektor)' : v));
  fill('f-reg', [...new Set(L.map((/** @type {any} */ r) => r.regime ?? '__none'))].sort(), v => (v === '__none' ? '(tidak ada)' : v));
  fill('f-st', Object.keys(STATUS_CLS), v => `${v} (${R.status_counts[v] ?? 0})`);
  const bind = (/** @type {string} */ id, /** @type {'q'|'ses'|'sek'|'reg'|'el'|'s'} */ key, ev = 'change') => {
    const el = /** @type {HTMLInputElement|HTMLSelectElement} */ ($(id)); el.value = st.get(key);
    el.addEventListener(ev, () => { st.set({ [key]: el.value.trim() }); draw(); });
  };
  bind('f-q', 'q', 'input'); bind('f-ses', 'ses'); bind('f-sek', 'sek'); bind('f-reg', 'reg'); bind('f-el', 'el'); bind('f-st', 's');
  $('f-reset').addEventListener('click', () => { st.set({ q: '', ses: '', sek: '', reg: '', el: '', s: '' }); for (const id of ['f-q', 'f-ses', 'f-sek', 'f-reg', 'f-el', 'f-st']) /** @type {HTMLInputElement} */ ($(id)).value = ''; draw(); });
}

function draw() {
  const L = F.rs26.ledger, q = st.get('q').toUpperCase();
  const rows = L.filter((/** @type {any} */ r) => (!q || r.code.includes(q)) && (!st.get('ses') || r.session === st.get('ses')) &&
    (!st.get('sek') || (st.get('sek') === '__none' ? !r.sector : r.sector === st.get('sek'))) && (!st.get('reg') || (st.get('reg') === '__none' ? !r.regime : r.regime === st.get('reg'))) &&
    (st.get('el') === '' || String(r.eligible) === st.get('el')) && (!st.get('s') || r.status === st.get('s')));
  mount($('src-ev'), h('b', null, num(rows.length)), ` dari ${num(L.length)} event`);
  const back = 'rs26.html' + location.search, pend = () => h('span', { class: 'muted', title: 'belum matang — bukan 0' }, 'pending');
  table($('p-ev'), { caption: 'Event RS26', rows, sortKey: 'ses', sortDir: -1, empty: 'Tidak ada event dengan filter ini.', columns: [
    { key: 'w', label: '★', cell: r => watchButton(r.code, () => ({ price: r.close, session: r.session, rank: null, score: null, in_universe: false, source: 'rs26_signals (close sinyal)' }), { compact: true }) },
    { key: 'ses', label: 'Sesi sinyal', sort: r => r.session + r.code, cell: r => h('span', { class: 'num' }, dd(r.session)) },
    { key: 'code', label: 'Saham', sort: r => r.code, cell: r => h('a', { href: './saham.html?s=' + encodeURIComponent(r.code) + '&from=' + encodeURIComponent(back) }, h('b', null, r.code)) },
    { key: 'sek', label: 'Sektor', sort: r => r.sector, cell: r => h('span', { class: 'muted' }, r.sector ?? '—') },
    { key: 'rr', label: 'RS rating', num: true, sort: r => r.rs_rating, cell: r => h('b', { class: 'num' }, num(r.rs_rating)) },
    { key: 'rl', label: 'RS line = high 26 mgg', num: true, cell: r => h('span', { class: 'num', title: `RS line ${r.rs_line} · high 130 bar ${r.rs_line_high130}` }, r.rs_line != null && r.rs_line_high130 != null && r.rs_line >= r.rs_line_high130 ? 'ya' : 'tidak') },
    { key: 'cl', label: 'Close saat sinyal', num: true, sort: r => r.close, cell: r => num(r.close) },
    { key: 'el', label: 'Eligible', sort: r => r.eligible, cell: r => (r.eligible === 1 ? h('span', { class: 'up' }, 'ya') : h('span', { class: 'down', title: 'rata-rata nilai 20h < Rp1 M → tidak dievaluasi' }, 'tidak')) },
    { key: 'reg', label: 'Regime', sort: r => r.regime, cell: r => regimeTag(r.regime) },
    { key: 'also', label: 'Varian lain', cell: r => (r.also.length ? h('span', { class: 'chips' }, ...r.also.map((/** @type {string} */ v) => h('span', { class: 'chip', title: F.rs26.definition.variants[v] }, v))) : h('span', { class: 'muted' }, '—')) },
    { key: 'st', label: 'Status forward', sort: r => r.status, cell: r => h('a', { href: './forward.html?s=' + r.status, class: 'tag ' + (STATUS_CLS[r.status] ?? ''), title: r.status_note ?? '' }, r.status) },
    { key: 'res', label: 'Excess IHSG / bersih', num: true, sort: r => r.net, cell: r => (r.r5 == null ? pend() : h('span', { class: 'num' }, `${spct(r.x5_ihsg, 2)} / ${spct(r.net, 2)}`)) },
  ] });
  mount($('f-ev'), `Sumber: rs26.db (append-only) melalui ledger forward. Kolom sektor dari ref_stock_profile (data sekarang, bukan snapshot). "Varian lain" = varian riset lain yang juga terpenuhi pada sesi itu (A0 lolos riset; B0/B1 gagal) — informasi saja. Hasil kosong = pending, bukan 0.`);
}

/** @param {any} R */
function renderDef(R) {
  const D = R.definition;
  mount($('src-def'), D.source);
  mount($('p-def'),
    h('div', null, h('b', null, `${D.version} · A1: `), D.a1),
    ...Object.entries(D.formulas).map(([k, v]) => h('div', null, h('b', null, k + ': '), /** @type {any} */ (v).formula, h('div', { class: 'muted', style: { fontSize: '10.5px' } }, /** @type {any} */ (v).status))),
    h('div', null, h('b', null, 'Metrik utama: '), D.primary_metric),
    h('div', { class: 'note-s' }, 'Definisi dikunci (sha256 tersimpan di setiap event). Perubahan apa pun = versi baru dengan periode forward baru. Event muncul saat kondisi BERUBAH menjadi benar (bukan setiap hari kondisi masih benar).'));
}

/** historical per-regime evidence for A1 from the research registry @param {any} R */
function renderRegime(R) {
  const s = Rs.studies.find((/** @type {any} */ x) => x.id === 'rs26-a1');
  if (!s || !s.regimes) { naState($('p-reg'), 'NOT AVAILABLE', 'studi rs26-a1 tidak ada di registry'); return; }
  const cur = [...new Set(R.ledger.map((/** @type {any} */ r) => r.regime))];
  mount($('p-reg'),
    h('div', { class: 'muted' }, `${s.metric}. Studi: ${s.name} · status ${s.status}.`),
    ...Object.entries(s.regimes).map(([k, v]) => h('div', { class: 'ln' }, h('span', null, regimeTag(/** @type {any} */ (k === 'SIDEWAYS' ? 'NETRAL' : k)), cur.includes(k) || (k === 'SIDEWAYS' && cur.includes('NETRAL')) ? h('span', { class: 'tag info', style: { marginLeft: '6px' } }, 'regime event saat ini') : ''), h('b', { class: 'num' }, spct(/** @type {number} */ (v), 2)))),
    s.regime_note ? h('div', { class: 'banner warn' }, s.regime_note) : '',
    h('div', { class: 'note-s' }, 'Angka historis (riset, termasuk out-of-sample), bukan hasil forward. SIDEWAYS di riset = NETRAL di regime engine (scripts/research/rs26/validate.mjs baris 18). Sumber: ', ...(s.sources || []).map((/** @type {any} */ x) => h('span', { class: 'num' }, `${x.path} (${x.ref}); `))));
}

load();
