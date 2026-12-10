// @ts-check
// IDX Swing V2 — shared runtime: API client, safe DOM builder, formatters, UI states, sortable table, SVG line chart,
// app shell (navigation, theme, freshness). No data is embedded: everything comes from /api/v2/* at runtime.
/** @typedef {import('./types.js').NotAvailable} NotAvailable */

// ---------------------------------------------------------------- API -------------------------------------------
export class ApiError extends Error {
  /** @param {string} message @param {number} status */
  constructor(message, status) { super(message); this.status = status; }
}
/** @template T @param {string} path @returns {Promise<T>} */
// Static build (SSG): window.__V2_STATIC__ is injected into the HTML by scripts/site/build-v2-static.mjs, which
// pre-rendered every PUBLIC /api/v2 response to ./data/*.json. Must mirror staticName() in that generator exactly.
const STATIC = typeof window !== 'undefined' && /** @type {any} */ (window).__V2_STATIC__;
function staticName(/** @type {string} */ p) {
  const u = new URL('http://x' + p);
  const f = u.pathname.replace(/^\/api\/v2\//, '');
  const q = [...u.searchParams.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}-${v}`).join('_');
  return f + (q ? '__' + q : '') + '.json';
}
export async function api(path) {
  if (STATIC) {
    const names = [staticName(path)];
    const noq = path.split('?')[0]; if (noq !== path) names.push(staticName(noq)); // fall back to the no-query snapshot
    for (const n of names) { try { const r = await fetch('./data/' + n, { headers: { Accept: 'application/json' } }); if (r.ok) return JSON.parse(await r.text()); } catch { /* try next */ } }
    throw new ApiError('Data statis tidak tersedia untuk tampilan ini (build statis = snapshot EOD, tanpa data lokal).', 404);
  }
  let res;
  try { res = await fetch(path, { headers: { Accept: 'application/json' } }); }
  catch { throw new ApiError('Server lokal tidak terjangkau. Jalankan: node scripts/server/server.mjs', 0); }
  const text = await res.text();
  /** @type {any} */ let body = null; try { body = JSON.parse(text); } catch { /* non-JSON */ }
  if (!res.ok) throw new ApiError(body?.error || `HTTP ${res.status}`, res.status);
  return body;
}
/** @param {unknown} x @returns {x is NotAvailable} */
export const isNA = x => !!x && typeof x === 'object' && /** @type {any} */ (x).status === 'NOT_AVAILABLE';

// ---------------------------------------------------------------- DOM (text only — never innerHTML with data) ----
/**
 * @param {string} tag
 * @param {Record<string, any>|null} [attrs]
 * @param {...(Node|string|number|null|undefined|false|(Node|string|number|null|undefined|false)[])} kids
 * @returns {HTMLElement}
 */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
/** @param {string} tag @param {Record<string, string|number>} attrs @returns {SVGElement} */
export function s(tag, attrs) { const el = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; }
/** @param {Element} el @param {...(Node|string)} kids */
export const mount = (el, ...kids) => { el.replaceChildren(...kids); };
/** @param {string} id @returns {HTMLElement} */
export const $ = id => { const el = document.getElementById(id); if (!el) throw new Error('#' + id + ' missing'); return el; };

// ---------------------------------------------------------------- format (id-ID) --------------------------------
const nf = (/** @type {number} */ d) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
/** @param {number|null|undefined} v @param {number} [d] */
export const num = (v, d = 0) => (v == null || !Number.isFinite(v) ? '—' : nf(d).format(v));
/** @param {number|null|undefined} v @param {number} [d] */
export const pct = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : nf(d).format(v) + '%');
/** @param {number|null|undefined} v @param {number} [d] */
export const spct = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(d).format(Math.abs(v)) + '%');
/** rupiah in T (triliun) / M (miliar) @param {number|null|undefined} v */
export const rp = v => (v == null ? '—' : v >= 1e12 ? 'Rp' + nf(2).format(v / 1e12) + ' T' : 'Rp' + nf(1).format(v / 1e9) + ' M');
/** @param {number|null|undefined} v */
export const dir = v => (v == null || !Number.isFinite(v) || v === 0 ? 'muted' : v > 0 ? 'up' : 'down');
/** @param {string|null|undefined} iso */
export const dt = iso => { if (!iso) return '—'; const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
/** @param {string|null|undefined} d YYYY-MM-DD */
export const dd = d => (d ? d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) : '—');
/** @param {import('./types.js').Regime} r */
export const regimeTag = r => h('span', { class: 'tag lg ' + (r === 'BULL' ? 'up' : r === 'BEAR' ? 'down' : '') }, r ?? 'n/a');

// ---------------------------------------------------------------- states ----------------------------------------
/** @param {Element} el @param {number} [rows] */
export function loading(el, rows = 4) {
  mount(el, h('div', { class: 'panel-b', 'aria-busy': 'true', 'aria-label': 'Memuat data' }, ...Array.from({ length: rows }, (_, i) => h('div', { class: 'skeleton', style: { width: (95 - i * 12) + '%' } }))));
}
/** @param {Element} el @param {unknown} err @param {() => void} [retry] */
export function errorState(el, err, retry) {
  const msg = err instanceof Error ? err.message : String(err);
  mount(el, h('div', { class: 'state error', role: 'alert' }, h('span', null, 'Gagal memuat: ' + msg), retry ? h('button', { class: 'btn', type: 'button', onclick: retry }, 'Coba lagi') : null));
}
/** @param {Element} el @param {string} msg */
export const emptyState = (el, msg) => mount(el, h('div', { class: 'state' }, msg));
/** @param {Element} el @param {string} label @param {string} reason */
export const naState = (el, label, reason) => mount(el, h('div', { class: 'state' }, h('span', { class: 'na' }, label), h('span', null, reason)));

// ---------------------------------------------------------------- sort / URL state -------------------------------
/**
 * Comparator: numbers numerically, strings by locale; missing values (null/undefined/NaN) ALWAYS last, in both directions.
 * @param {number|string|null|undefined} x @param {number|string|null|undefined} y @param {1|-1} d
 */
export function cmpNullLast(x, y, d) {
  const nx = x == null || (typeof x === 'number' && !Number.isFinite(x)), ny = y == null || (typeof y === 'number' && !Number.isFinite(y));
  if (nx || ny) return nx === ny ? 0 : nx ? 1 : -1;
  if (typeof x === 'number' && typeof y === 'number') return (x - y) * d;
  return String(x).localeCompare(String(y), 'id') * d;
}
/**
 * Page state kept in the URL query (deep-linkable; browser Back restores it). Only keys listed in `defaults` are read;
 * values equal to the default are omitted from the URL.
 * @template {Record<string, string>} T
 * @param {T} defaults
 */
export function urlState(defaults) {
  const qs = new URLSearchParams(location.search);
  /** @type {Record<string, string>} */ const cur = {};
  for (const k of Object.keys(defaults)) cur[k] = qs.get(k) ?? defaults[k];
  return {
    get: (/** @type {keyof T & string} */ k) => cur[k],
    /** @param {Partial<Record<keyof T & string, string>>} patch */
    set(patch) {
      Object.assign(cur, patch);
      const u = new URL(location.href);
      for (const k of Object.keys(defaults)) { if (cur[k] === defaults[k] || cur[k] === '') u.searchParams.delete(k); else u.searchParams.set(k, cur[k]); }
      history.replaceState(null, '', u);
    },
    /** current page URL (path + query) — used as the "back to list" target */
    href: () => location.pathname.split('/').pop() + location.search,
  };
}
/**
 * "Back to list" target passed to Stock Detail. Only same-folder V2 pages are accepted (no open redirect).
 * @param {string|null} from @returns {string|null}
 */
export function safeFrom(from) { return from && /^(peluang|index|watchlist|setup|regime|sektor|rs26|forward)\.html(\?[^#]*)?$/.test(from) ? './' + from : null; }

// ---------------------------------------------------------------- table -----------------------------------------
/**
 * @template T
 * @typedef {{ key: string, label: string, num?: boolean, sort?: (r: T) => (number|string|null), cell: (r: T) => (Node|string), wrap?: boolean }} Col
 */
/**
 * Sortable, keyboard-accessible table. Sorting only reorders rows already supplied by the API.
 * @template T
 * @param {Element} host
 * @param {{ columns: Col<T>[], rows: T[], sortKey?: string, sortDir?: 1|-1, empty?: string, caption?: string }} o
 */
export function table(host, o) {
  let key = o.sortKey ?? null, d = o.sortDir ?? 1;
  const tbody = h('tbody'), thead = h('thead');
  const draw = () => {
    const col = o.columns.find(c => c.key === key);
    const rows = col?.sort ? [...o.rows].sort((a, b) => cmpNullLast(col.sort?.(a), col.sort?.(b), d)) : o.rows;
    mount(thead, h('tr', null, o.columns.map(c => h('th', { class: c.num ? 'r' : '', scope: 'col', 'aria-sort': c.sort ? (c.key === key ? (d > 0 ? 'ascending' : 'descending') : 'none') : null },
      c.sort ? h('button', { type: 'button', onclick: () => { d = key === c.key ? /** @type {1|-1} */ (-d) : (c.num ? -1 : 1); key = c.key; draw(); } }, c.label) : c.label))));
    mount(tbody, ...(rows.length ? rows.map(r => h('tr', null, o.columns.map(c => h('td', { class: (c.num ? 'r num' : '') + (c.wrap ? ' wrap' : '') }, c.cell(r)))))
      : [h('tr', null, h('td', { colspan: String(o.columns.length) }, h('div', { class: 'state' }, o.empty ?? 'Tidak ada data.')))]));
  };
  draw();
  mount(host, h('div', { class: 'tw' }, h('table', { class: 'tbl' }, o.caption ? h('caption', { class: 'sr' }, o.caption) : null, thead, tbody)));
  /** @param {T[]} rows */
  const update = rows => { o.rows = rows; draw(); };
  return { update };
}

// ---------------------------------------------------------------- SVG line chart --------------------------------
/**
 * Lines over a shared x index. Values are plotted as received; null = gap (line breaks), never zero.
 * @param {Element} host
 * @param {{ series: { values: (number|null)[], cls: string, label: string }[], refs?: { y: number, cls: string, label: string }[], height?: number, yFmt?: (v: number) => string, xLabels?: string[], ariaLabel: string, domain?: [number, number] }} o
 */
export function lineChart(host, o) {
  const W = 600, H = o.height ?? 120, padT = 8, padB = o.xLabels ? 16 : 6, padL = 2;
  const all = /** @type {number[]} */ ([...o.series.flatMap(x => x.values), ...(o.refs || []).map(r => r.y)].filter(v => v != null && Number.isFinite(v)));
  if (!all.length) { naState(host, 'NOT AVAILABLE', 'Tidak ada titik data.'); return; }
  let [lo, hi] = o.domain ?? [Math.min(...all), Math.max(...all)]; if (hi === lo) { hi += 1; lo -= 1; }
  const n = Math.max(...o.series.map(x => x.values.length));
  const X = (/** @type {number} */ i) => padL + (n <= 1 ? 0 : i * (W - padL * 2) / (n - 1));
  const Y = (/** @type {number} */ v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': o.ariaLabel, preserveAspectRatio: 'none', style: `height:${H}px` });
  for (const r of o.refs || []) {
    svg.append(s('line', { x1: 0, x2: W, y1: Y(r.y), y2: Y(r.y), class: r.cls }));
    const t = s('text', { x: W - 2, y: Y(r.y) - 3, 'text-anchor': 'end' }); t.textContent = r.label; svg.append(t);
  }
  for (const ser of o.series) {
    let d = '', pen = false;
    ser.values.forEach((v, i) => { if (v == null || !Number.isFinite(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); pen = true; });
    svg.append(s('path', { d, class: ser.cls }));
  }
  if (o.xLabels) for (const i of [0, Math.floor((n - 1) / 2), n - 1]) {
    const t = s('text', { x: X(i), y: H - 3, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }); t.textContent = o.xLabels[i] ?? ''; svg.append(t);
  }
  mount(host, svg);
}

// ---------------------------------------------------------------- shell -----------------------------------------
/** @typedef {{ id: string, label: string, href?: string, tag?: [string, string] }} NavItem */
/** @type {{ group: string, items: NavItem[] }[]} */
export const NAV = [
  { group: '01 PASAR', items: [{ id: 'home', label: 'Market Intelligence', href: './index.html' }, { id: 'regime', label: 'Regime & Breadth', href: './regime.html' }, { id: 'sektor', label: 'Sektor & Heatmap', href: './sektor.html' }] },
  { group: '02 SAHAM', items: [{ id: 'peluang', label: 'Stock Opportunity', href: './peluang.html' }, { id: 'setup', label: 'Setup Discovery', href: './setup.html' }, { id: 'saham', label: 'Stock Detail', href: './saham.html' }, { id: 'watch', label: 'Watchlist', href: './watchlist.html' }] },
  { group: '03 TEKNIKAL', items: [{ id: 'rs26', label: 'RS26 Alert', href: './rs26.html', tag: ['INFO', 'info'] }] },
  { group: '04 ORDER FLOW', items: [{ id: 'terminal', label: 'Terminal intraday', href: './terminal.html', tag: ['LOKAL', 'warn'] }, { id: 'of', label: 'Overview & Data Gap', href: './orderflow.html', tag: ['LOKAL', 'warn'] }] },
  { group: '05 RISET & VALIDASI', items: [{ id: 'riset', label: 'Research Center', href: './riset.html' }, { id: 'riset-fwd', label: 'Forward Validation', href: './forward.html' }] },
  { group: '06 AI LEARNING', items: [{ id: 'ai', label: 'Learning Status', href: './ai.html' }] },
  { group: '07 DATA CENTER', items: [{ id: 'data', label: 'Data Center', href: './data.html' }] },
  { group: 'SISTEM', items: [{ id: 'komponen', label: 'Design system', href: './components.html' }] },
];
/**
 * Builds the left rail. Pages that are not built yet are shown as plain text marked "fase 4+" — never a dead link.
 * @param {Element} host @param {string} current
 */
export function renderNav(host, current) {
  // collapsible on narrow screens (≤860px, CSS); the button is hidden on wide screens
  const toggle = h('button', { class: 'btn nav-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': host.id || null,
    onclick: () => { const open = host.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(open)); mount(toggle, open ? 'Tutup' : 'Menu'); } }, 'Menu');
  // global search → Stock Detail page
  const input = /** @type {HTMLInputElement} */ (h('input', { id: 'gsearch', type: 'search', placeholder: 'Kode saham…  Enter', autocomplete: 'off', maxlength: '10', 'aria-describedby': 'gsearch-hint' }));
  const hint = h('span', { id: 'gsearch-hint', class: 'sr' }, 'Ketik kode saham lalu Enter untuk membuka Stock Detail');
  const form = h('form', { class: 'search', role: 'search', onsubmit: (/** @type {Event} */ e) => {
    e.preventDefault(); const c = input.value.trim().toUpperCase();
    if (/^[A-Z0-9-]{2,10}$/.test(c)) location.href = './saham.html?s=' + encodeURIComponent(c); else input.setCustomValidity('Kode saham 2–10 huruf/angka'), input.reportValidity();
  } }, h('label', { class: 'sr', for: 'gsearch' }, 'Cari saham'), input, hint);
  input.addEventListener('input', () => input.setCustomValidity(''));
  const kids = [h('div', { class: 'brand' }, h('div', { class: 'brand-mark', 'aria-hidden': 'true' }, 'IS'), h('b', null, 'IDX Swing'), h('span', { class: 'tag info' }, 'V2'), toggle), form];
  for (const g of NAV) {
    kids.push(h('div', { class: 'nav-group' }, g.group));
    for (const it of g.items) {
      const tag = it.tag ? h('span', { class: 'tag ' + it.tag[1] }, it.tag[0]) : null;
      kids.push(it.href ? h('a', { class: 'nav-item', href: it.href, 'aria-current': it.id === current ? 'page' : null }, it.label, tag)
        : h('span', { class: 'nav-item soon', title: 'Belum dibangun — fase berikutnya' }, it.label, h('span', { class: 'tag' }, 'segera')));
    }
  }
  const theme = h('button', { class: 'btn', type: 'button', onclick: () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light') }, 'Ganti tema');
  kids.push(h('div', { class: 'rail-foot' }, theme, h('span', null, 'V1 tetap tersedia sebagai fallback.')));
  mount(host, ...kids);
}
/** @param {'dark'|'light'} t */
export function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('idx-v2-theme', t); } catch { /* storage blocked */ } document.dispatchEvent(new CustomEvent('v2-theme', { detail: t })); }
/** link to the Stock Detail page @param {string} code @param {Record<string, any>} [attrs] */
export const stockLink = (code, attrs) => h('a', { href: './saham.html?s=' + encodeURIComponent(code), ...(attrs || {}) }, h('b', null, code));
/** read a CSS custom property (theme-aware colours for canvas charts) @param {string} name */
export const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export function initTheme() { let t = null; try { t = localStorage.getItem('idx-v2-theme'); } catch { /* storage blocked */ } document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark'; }

/** freshness: session age in calendar days and the last pipeline run  @param {import('./types.js').Meta} meta */
export function freshness(meta) {
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const age = meta.latest_session ? Math.round((Date.parse(today) - Date.parse(meta.latest_session)) / 864e5) : null;
  const run = meta.last_run;
  return [
    h('span', null, h('span', { class: 'dot ' + (run?.status === 'done' ? 'ok' : 'bad') }), `EOD sesi ${dd(meta.latest_session)} · pipeline #${run?.run_id ?? '—'} ${run?.status ?? '—'} ${dt(run?.finished_at)}`),
    h('span', null, h('span', { class: 'dot ' + (age != null && age <= 1 ? 'ok' : 'warn') }), age == null ? 'umur data tidak diketahui' : age <= 1 ? 'data terbaru' : `data T+${age} hari kalender`),
    h('span', null, h('span', { class: 'dot ' + (meta.mode === 'local' ? 'warn' : 'ok') }), meta.mode === 'local' ? 'MODE LOKAL (data Ajaib aktif)' : 'MODE PUBLIK'),
  ];
}
