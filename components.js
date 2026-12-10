// @ts-check
// Design-system catalogue. Uses real API data for the table and chart examples; no invented market data.
import { api, h, mount, $, num, pct, spct, dir, loading, errorState, emptyState, naState, table, lineChart, renderNav, initTheme } from './v2.js';

initTheme();
renderNav($('nav'), 'komponen');

const TOKENS = ['--bg', '--rail', '--panel', '--panel-2', '--panel-3', '--line', '--ink', '--ink-2', '--muted', '--up', '--up-bg', '--down', '--down-bg', '--warn', '--warn-bg', '--info', '--info-bg', '--bar'];
mount($('c-colors'), h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: '8px' } }, ...TOKENS.map(t =>
  h('div', { class: 'mini-stat' }, h('div', { style: { height: '28px', borderRadius: '4px', background: `var(${t})`, border: '1px solid var(--line)' } }), h('div', { class: 'num', style: { fontSize: '11px', marginTop: '6px' } }, t)))));

mount($('c-type'),
  h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Label kecil (11px, --muted)'), h('span', { class: 'v big num' }, num(5434.58, 2), ' ', h('span', { class: 'down', style: { fontSize: '13px' } }, spct(-0.76, 2)))),
  h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Angka: JetBrains Mono / Consolas dengan tabular-nums, format id-ID (titik ribuan, koma desimal). Teks: Inter / Segoe UI.'),
  h('div', { class: 'ln num' }, h('span', { class: 'up' }, spct(2.15)), h('span', { class: 'down' }, spct(-1.4)), h('span', { class: 'muted' }, spct(0)), h('span', null, pct(55.61))));

mount($('c-tags'),
  h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, h('span', { class: 'tag up' }, 'BULL'), h('span', { class: 'tag' }, 'NETRAL'), h('span', { class: 'tag down' }, 'BEAR'),
    h('span', { class: 'tag info' }, 'INFO'), h('span', { class: 'tag warn' }, 'RESEARCH ONLY'), h('span', { class: 'tag warn' }, 'PARTIAL'), h('span', { class: 'tag up' }, 'FULL'), h('span', { class: 'tag down' }, 'DATA GAP')),
  h('div', { class: 'banner info' }, 'INFORMATIONAL ONLY — NOT A TRADING SIGNAL'),
  h('div', { class: 'banner warn' }, 'Peringatan kontekstual (amber): mis. regime BEAR untuk alert informasional.'),
  h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Aturan: hijau naik, merah turun, amber peringatan/parsial, biru informasi. Tidak setiap nilai dijadikan badge.'));

const st = $('c-states');
const box = () => h('div', { class: 'panel', style: { minHeight: '110px' } });
const [a, b, c, d] = [box(), box(), box(), box()]; mount(st, a, b, c, d);
loading(a, 3); emptyState(b, 'Tidak ada sinyal aktif pada sesi ini.'); errorState(c, new Error('HTTP 500'), () => loading(c, 2)); naState(d, 'NOT AVAILABLE', 'Backend tidak menghitung nilai ini.');

(async () => {
  loading($('c-table')); loading($('c-chart'));
  try {
    /** @type {import('./types.js').Sectors} */ const S = await api('/api/v2/sectors');
    table($('c-table'), { rows: S.daily ?? [], sortKey: 'rank', columns: [
      { key: 'rank', label: '#', num: true, sort: r => r.rank, cell: r => String(r.rank) },
      { key: 'name', label: 'Sektor', sort: r => r.name, cell: r => r.name },
      { key: 'rs', label: 'RS', num: true, sort: r => r.rs, cell: r => h('span', { class: dir(r.rs) }, num(r.rs, 2)) },
      { key: 'n', label: 'n', num: true, sort: r => r.n, cell: r => String(r.n) }] });
  } catch (e) { errorState($('c-table'), e); }
  try {
    /** @type {import('./types.js').Market} */ const M = await api('/api/v2/market?days=120');
    const host = h('div'); mount($('c-chart'), host);
    lineChart(host, { ariaLabel: 'IHSG 120 sesi', height: 140, xLabels: M.series.map(x => x.date.slice(5)),
      series: [{ values: M.series.map(x => x.jkse_close), cls: 'line-main', label: 'IHSG' }, { values: M.series.map(x => x.jkse_sma200), cls: 'line-info', label: 'SMA200' }] });
  } catch (e) { errorState($('c-chart'), e); }
})();
