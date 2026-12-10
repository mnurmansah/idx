// @ts-check
// Sektor & Heatmap V2 — sector rotation (data/sektor.ROT.json via /api/v2/sectors, export-sektor.mjs), per-stock heatmap
// (/api/v2/sectors/heatmap) and drill-down (/api/v2/sectors/members). Values are shown as stored; colours encode the
// stored % change and every tile also prints its number (information never depends on colour alone).
import { api, h, mount, $, num, spct, dir, dd, isNA, loading, errorState, naState, emptyState, table, renderNav, initTheme, urlState } from './v2.js';
import { watchButton } from './watch-ui.js';

initTheme();
renderNav($('nav'), 'sektor');
const st = urlState({ view: 'daily', sec: '', liq: '', metric: 'chg1', uni: 'liquid' });
/** @type {any} */ let R = null;
/** @type {Map<string, any>} */ const memCache = new Map();
/** @type {Map<string, any>} */ const heatCache = new Map();

/** diverging colour for a % value; null → neutral grey (missing, not 0). Scale clipped at ±cap. */
function heat(/** @type {number|null|undefined} */ v, cap = 5) {
  if (v == null || !Number.isFinite(v)) return { bg: 'var(--line-2)', fg: 'var(--muted)' };
  const a = Math.min(1, Math.abs(v) / cap), alpha = (0.15 + 0.75 * a).toFixed(2);
  return v > 0 ? { bg: `color-mix(in srgb, var(--up) ${Math.round(+alpha * 100)}%, var(--panel))`, fg: a > 0.55 ? 'var(--bg)' : 'var(--ink)' }
    : v < 0 ? { bg: `color-mix(in srgb, var(--down) ${Math.round(+alpha * 100)}%, var(--panel))`, fg: a > 0.55 ? 'var(--bg)' : 'var(--ink)' }
    : { bg: 'var(--panel-3)', fg: 'var(--ink-2)' };
}

async function load() {
  loading($('p-rot'), 8);
  try { R = await api('/api/v2/sectors'); }
  catch (e) { errorState($('p-rot'), e, load); mount($('head'), h('span', { class: 'down' }, 'Data sektor tidak dapat dimuat.')); return; }
  if (isNA(R)) { naState($('p-rot'), 'NOT AVAILABLE', R.reason); return; }
  renderHead(); controls(); renderRotation(); renderMembers(); renderHeat();
}

function renderHead() {
  mount($('head'),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sesi rotasi sektor'), h('span', { class: 'v big num' }, dd(R.asof))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Sektor'), h('span', { class: 'v num' }, String(R.daily.length))),
    h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Klasifikasi sektor per'), h('span', { class: 'v num', style: { fontSize: '13px' } }, dd(R.rule.sector_ref_as_of))),
    h('div', { class: 'fresh' }, h('span', null, h('span', { class: 'dot ' + (R.state === 'OK' ? 'ok' : 'warn') }), R.state === 'OK' ? `= sesi pasar terbaru ${dd(R.market_session)}` : `TERTINGGAL: pasar sudah ${dd(R.market_session)}`),
      h('span', null, 'sumber: export V1 (sektor.ROT)')));
  if (R.state !== 'OK') mount($('banner'), h('div', { class: 'banner warn' }, `Rotasi sektor masih sesi ${dd(R.asof)}, data pasar sudah ${dd(R.market_session)} — export V1 belum dijalankan untuk sesi terbaru.`));
}

function controls() {
  const seg = (/** @type {string} */ id, /** @type {'view'|'metric'|'uni'} */ key, /** @type {[string, string][]} */ opts, /** @type {() => void} */ after) => mount($(id), ...opts.map(([k, l]) =>
    h('button', { type: 'button', role: 'radio', class: 'btn', 'aria-checked': String(st.get(key) === k), 'aria-pressed': String(st.get(key) === k), onclick: () => { st.set({ [key]: k }); controls(); after(); } }, l)));
  seg('view', 'view', R.fived ? [['daily', 'Harian'], ['fived', '5 hari']] : [['daily', 'Harian']], renderRotation);
  seg('metric', 'metric', [['chg1', '1 hari'], ['chg5', '5 hari'], ['chg20', '20 hari']], renderHeat);
  seg('uni', 'uni', [['liquid', 'Likuid (anggota RS)'], ['traded', 'Semua bertransaksi']], renderHeat);
  const sel = /** @type {HTMLSelectElement} */ ($('sec'));
  if (!sel.options.length) {
    sel.append(h('option', { value: '' }, '— pilih sektor —'), ...R.daily.map((/** @type {any} */ s) => h('option', { value: s.name }, s.name)));
    sel.onchange = () => { st.set({ sec: sel.value }); renderRotation(); renderMembers(); };
    const lq = /** @type {HTMLInputElement} */ ($('liqonly')); lq.checked = st.get('liq') === '1';
    lq.onchange = () => { st.set({ liq: lq.checked ? '1' : '' }); renderMembers(); };
  }
  sel.value = st.get('sec');
}
/** @param {string} name */
function pickSector(name) { st.set({ sec: name }); /** @type {HTMLSelectElement} */ ($('sec')).value = name; renderRotation(); renderMembers(); $('t-mem').scrollIntoView({ block: 'start' }); }

function renderRotation() {
  const v = st.get('view') === 'fived' && R.fived ? 'fived' : 'daily', rows = R[v], cur = st.get('sec');
  mount($('src-rot'), `${rows.length} sektor · ${v === 'daily' ? 'RS harian' : 'RS 5 hari'} · 14 sesi`);
  table($('p-rot'), { caption: 'Rotasi sektor', rows, sortKey: 'rank', columns: [
    { key: 'rank', label: '#', num: true, sort: r => r.rank, cell: r => String(r.rank) },
    { key: 'd', label: 'Δ rank', num: true, sort: r => r.delta_rank, cell: r => (r.delta_rank == null ? '—' : h('span', { class: dir(r.delta_rank) }, r.delta_rank > 0 ? `▲${r.delta_rank}` : r.delta_rank < 0 ? `▼${-r.delta_rank}` : '·')) },
    { key: 'name', label: 'Sektor', sort: r => r.name, cell: r => h('button', { type: 'button', class: 'linkbtn' + (r.name === cur ? ' sel' : ''), onclick: () => pickSector(r.name), title: 'Lihat anggota' }, r.name) },
    { key: 'rs', label: 'RS kini', num: true, sort: r => r.rs, cell: r => h('b', { class: 'num ' + dir(r.rs) }, spct(r.rs, 2)) },
    { key: 'n', label: 'Anggota RS', num: true, sort: r => r.n, cell: r => num(r.n) },
    { key: 'cells', label: `RS 14 sesi (${R.days[0]} → ${R.days.at(-1)})`, cell: r => h('span', { class: 'cells' }, ...(r.cells || []).map((/** @type {number|null} */ c, /** @type {number} */ i) => {
      const col = heat(c, v === 'daily' ? 3 : 6); return h('span', { class: 'cell', style: { background: col.bg, color: col.fg }, title: `${R.days[i]}: ${c == null ? 'tidak ada data' : spct(c, 2)}` }, c == null ? '·' : (c > 0 ? '+' : '') + num(c, 1));
    })) },
    { key: 'ris', label: 'Penggerak (naik terbesar)', wrap: true, cell: r => r.risers.length ? h('span', { class: 'chips' }, ...r.risers.map((/** @type {any} */ x) => h('a', { class: 'chip', href: './saham.html?s=' + encodeURIComponent(x.code) + '&from=' + encodeURIComponent('sektor.html' + location.search), title: `${x.code}: 1h ${spct(x.chg1)} · 5h ${spct(x.chg5)}${x.thin ? ' · likuiditas tipis (< Rp1 M/hari)' : ''}` }, `${x.code} ${spct(v === 'daily' ? x.chg1 : x.chg5, 1)}${x.thin ? '*' : ''}`))) : h('span', { class: 'muted' }, 'tidak ada yang naik') },
  ] });
  mount($('f-rot'), R.rule.formula, '. ', R.rule.members, '. Penggerak: saham sektor bertransaksi dengan rata-rata nilai ≥ Rp100 jt dan perubahan > 0 (* = likuiditas tipis). ',
    h('b', null, 'Tema / grup konglomerasi: NOT AVAILABLE'), ` — ${R.themes.reason}`);
}

async function renderMembers() {
  const sec = st.get('sec');
  if (!sec) { mount($('src-mem'), ''); mount($('f-mem')); emptyState($('p-mem'), 'Pilih sektor (klik nama sektor di tabel rotasi atau gunakan pilihan di atas).'); return; }
  loading($('p-mem'), 6);
  let M = memCache.get(sec);
  if (!M) { try { M = await api('/api/v2/sectors/members?sector=' + encodeURIComponent(sec)); memCache.set(sec, M); } catch (e) { errorState($('p-mem'), e, renderMembers); return; } }
  if (st.get('sec') !== sec) return;
  const rotN = R.daily.find((/** @type {any} */ s) => s.name === sec)?.n;
  const liqOnly = st.get('liq') === '1', rows = liqOnly ? M.rows.filter((/** @type {any} */ r) => r.liquid) : M.rows;
  mount($('src-mem'), h('b', null, num(rows.length)), ` saham · ${num(M.counts.profile)} terdaftar · ${num(M.counts.traded)} bertransaksi · ${num(M.counts.liquid)} likuid (anggota RS${rotN != null && rotN !== M.counts.liquid ? `; tabel rotasi: ${rotN}` : ''})`);
  const back = 'sektor.html' + location.search;
  const box = h('div', { class: 'scrollbox' }); mount($('p-mem'), box);
  table(box, { caption: `Anggota sektor ${sec}`, rows, sortKey: 'val', sortDir: -1, empty: 'Tidak ada saham.', columns: [
    { key: 'w', label: '★', cell: r => watchButton(r.code, () => ({ price: r.price, session: M.session, rank: r.rank, score: r.score, in_universe: !!r.in_screener, source: r.in_screener ? 'screener_latest' : 'daily_prices' }), { compact: true }) },
    { key: 'code', label: 'Saham', sort: r => r.code, cell: r => h('span', { class: 'stk' }, h('a', { href: './saham.html?s=' + encodeURIComponent(r.code) + '&from=' + encodeURIComponent(back) }, h('b', null, r.code)), h('span', { class: 'muted nm' }, r.name ?? '')) },
    { key: 'liq', label: 'Status', sort: r => (r.liquid ? 2 : r.traded ? 1 : 0), cell: r => r.liquid ? h('span', { class: 'tag info', title: M.liquid_rule }, 'anggota RS') : r.traded === 1 ? h('span', { class: 'tag' }, 'tipis') : r.traded === 0 ? h('span', { class: 'tag warn' }, 'tdk bertransaksi') : h('span', { class: 'tag down' }, 'tanpa harga') },
    { key: 'price', label: 'Harga', num: true, sort: r => r.price, cell: r => num(r.price) },
    { key: 'c1', label: '1H', num: true, sort: r => r.chg1, cell: r => h('span', { class: dir(r.chg1) }, spct(r.chg1)) },
    { key: 'c5', label: '5H', num: true, sort: r => r.chg5, cell: r => h('span', { class: dir(r.chg5) }, spct(r.chg5)) },
    { key: 'c20', label: '20H', num: true, sort: r => r.chg20, cell: r => h('span', { class: dir(r.chg20) }, spct(r.chg20)) },
    { key: 'val', label: 'Nilai sesi', num: true, sort: r => r.value, cell: r => (r.value == null ? '—' : 'Rp' + num(r.value / 1e9, 1) + ' M') },
    { key: 'av', label: 'Rata² 20h', num: true, sort: r => r.avg_value20, cell: r => (r.avg_value20 == null ? '—' : 'Rp' + num(r.avg_value20 / 1e9, 2) + ' M') },
    { key: 'scr', label: 'Screener', num: true, sort: r => r.rank, cell: r => (r.in_screener ? h('span', { class: 'num' }, `#${r.rank} · ${r.score}`) : h('span', { class: 'muted' }, 'di luar')) },
  ] });
  mount($('f-mem'), `Sesi ${dd(M.session)}. Klasifikasi sektor per ${dd(M.sector_ref_as_of)} (peta statis; histori komposisi sektor tidak tersedia). Anggota RS = ${M.liquid_rule}. `,
    'Perubahan % dari indicators_daily (harga disesuaikan). "—" = tidak ada data, bukan 0.');
}

async function renderHeat() {
  const metric = st.get('metric'), uni = st.get('uni'), key = metric + '|' + uni;
  loading($('p-heat'), 6);
  let H = heatCache.get(key);
  if (!H) { try { H = await api(`/api/v2/sectors/heatmap?metric=${metric}&universe=${uni}`); heatCache.set(key, H); } catch (e) { errorState($('p-heat'), e, renderHeat); return; } }
  if (st.get('metric') !== metric || st.get('uni') !== uni) return;
  const cap = metric === 'chg1' ? 5 : metric === 'chg5' ? 10 : 20;
  mount($('src-heat'), `sesi ${dd(H.session)} · ${num(H.n_stocks)} saham`);
  mount($('legend'), h('span', { class: 'muted' }, 'Warna: '), ...[-cap, -cap / 2, 0, cap / 2, cap].map(v => { const c = heat(v, cap); return h('span', { class: 'cell', style: { background: c.bg, color: c.fg } }, (v > 0 ? '+' : '') + num(v, 0) + '%'); }),
    h('span', { class: 'cell', style: { background: heat(null).bg, color: heat(null).fg } }, 'n/a'), h('span', { class: 'muted' }, ` dipotong di ±${cap}% · ${H.tile_size}`));
  const back = 'sektor.html' + location.search;
  mount($('p-heat'), ...H.sectors.map((/** @type {any} */ s) => h('div', { class: 'hsec' },
    h('div', { class: 'hsec-h' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => pickSector(s.name) }, h('b', null, s.name)), h('span', { class: 'muted' }, ` ${num(s.n)} saham${s.n_missing ? ` · ${s.n_missing} tanpa data` : ''}`)),
    h('div', { class: 'tiles' }, ...s.stocks.map((/** @type {any} */ x) => { const c = heat(x.v, cap);
      return h('a', { class: 'tile', href: './saham.html?s=' + encodeURIComponent(x.code) + '&from=' + encodeURIComponent(back), style: { background: c.bg, color: c.fg },
        title: `${x.code} ${x.name ?? ''}\n${metric}: ${x.v == null ? 'tidak ada data' : spct(x.v, 2)}\nnilai sesi Rp${num((x.value ?? 0) / 1e9, 1)} M` }, h('b', null, x.code), h('span', null, x.v == null ? 'n/a' : spct(x.v, 1))); })))));
  mount($('f-heat'), `Metrik: ${H.metric_rule}. Universe: ${H.universe_rule}. Klasifikasi sektor per ${dd(H.sector_ref_as_of)}. Abu-abu "n/a" = data tidak ada (bukan 0 %). Klik kotak untuk Stock Detail, klik nama sektor untuk daftar anggota.`);
}

load();
