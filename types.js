// @ts-check
// Data contracts of /api/v2/* (scripts/server/v2/service-v2.mjs). Frontend code is type-checked against these with
// `tsc --noEmit -p jsconfig.json`. Keep in sync with the service; the API is the source of truth.
export {};

/** @typedef {{ status: 'NOT_AVAILABLE', reason: string }} NotAvailable */
/** @typedef {'BULL'|'BEAR'|'NETRAL'|null} Regime */

/** @typedef {{ run_id: number, kind: string, status: string, started_at: string, finished_at: string|null }} RunRef */
/** @typedef {{ mode: 'public'|'local', latest_session: string|null, last_run: RunRef|null, generated_at: string, source: string }} Meta */

/**
 * @typedef {{ date: string, jkse_close: number|null, jkse_sma50: number|null, jkse_sma200: number|null,
 *   pct_above_ma20: number|null, pct_above_ma50: number|null, pct_above_ma200: number|null,
 *   pct_above_ma20_liquid: number|null, pct_above_ma50_liquid: number|null, pct_above_ma200_liquid: number|null,
 *   advancers: number|null, decliners: number|null, new_high250: number|null, new_low250: number|null, regime: Regime }} MarketPoint
 */
/**
 * @typedef {{ session: string,
 *   ihsg: { close: number|null, prev_close: number|null, chg_pct: number|null, sma50: number|null, sma200: number|null, chg20_pct: number|null },
 *   regime: { value: Regime, since: string|null, rule: string, confidence: NotAvailable, history: {date: string, regime: Regime, prev: Regime}[] },
 *   breadth: { n_all: number, n_traded: number, n_liquid: number, advancers: number, decliners: number, unchanged: number|null,
 *     pct_above_ma20: number, pct_above_ma200: number, pct_above_ma20_liquid: number, pct_above_ma200_liquid: number,
 *     pct_above_ma50: number|NotAvailable, pct_above_ma50_liquid: number|null, n_ma50: number|null,
 *     new_high250: number, new_low250: number, breakout20: number, breakdown20: number, total_value: number },
 *   series: MarketPoint[] }} Market
 */
/** @typedef {{ code: string, chg1: number, chg5: number }} Riser */
/** @typedef {{ name: string, rank: number, rs: number, delta_rank: number, n: number, risers: Riser[] }} Sector */
/** @typedef {{ asof?: string, days?: string[], daily: Sector[], fived?: Sector[]|null, note?: string, status?: string, reason?: string, sectors?: [] }} Sectors */
/**
 * @typedef {{ date: string, rank: number, code: string, name: string, price: number, chg1: number, chg20: number, rs_jkse_60: number,
 *   above_ma20: number, above_ma200: number, rsi14: number, atr_pct: number, value_ratio: number, avg_value_bn: number, score: number,
 *   signals: string[], sector: string|null, rs26: boolean }} OpportunityRow
 */
/** @typedef {{ session: string, total: number, market_regime: Regime, score_formula: string, sectors: string[], data: OpportunityRow[] }} Opportunity */
/** @typedef {{ n: number, win_pct: number, x5: number, ci: [number, number], verdict: string }} LabStat */
/** @typedef {{ signal: string, name: string, group: string|null, active_today: number, lab_all: LabStat|null, lab_regime: LabStat|null }} SetupSignal */
/** @typedef {{ session: string, universe: number, market_regime: Regime, lab: { panel_from: string|null, panel_to: string|null, computed_at: string|null, universe: string|null, costs_included: boolean, walk_forward: boolean }, signals: SetupSignal[] }} Setups */
/**
 * @typedef {{ session: string, code: string, variant: string, rs_line: number, rs_line_high130: number, rs_rating: number, close: number,
 *   regime: string, created_at: string, exit_date: string|null, x5_ihsg: number|null, net: number|null, outcome: 'PENDING'|'MATURED' }} Rs26Signal
 */
/**
 * @typedef {{ label: string, definition: string|null, start: string|null,
 *   forward: { sessions: number|null, sessions_target: number, matured: number, matured_target: number, status: string },
 *   caveats: string[], last_run: { run_at: string, session: string, signals: number, labelled: number }|null, signals: Rs26Signal[], status?: string, reason?: string }} Rs26
 */
/**
 * @typedef {{ learning_definition: string, patterns: any, models: NotAvailable, production_approved: { count: number, source: string, note: string },
 *   validation_lab: { results: number, verdicts: {verdict: string, n: number}[], computed_at: string|null, costs_included: boolean, walk_forward: boolean },
 *   backtest_runs: number, research: { source: string, curated_at: string|null, programs: { program: string, n: number, by_status: Record<string, number> }[] } }} Learning
 */
/**
 * @typedef {{ run_id: number, kind: string, status: string, started_at: string, finished_at: string|null, error: string|null,
 *   steps_ok: number, steps_failed: string[], steps_total: number }} RunInfo
 */
/**
 * @typedef {{ latest_session: string, runs: RunInfo[], coverage: {status: string, n: number}[],
 *   api_health: { checked_at: string, ok: number, latest_date: string }|null, ksei: { latest_snapshot: string|null, undated_rows: number|null },
 *   site_export: { generated: string|null, session: string|null }|NotAvailable, pending_validation: string[] }} Health
 */
/**
 * @typedef {{ mode: 'public'|'local', meta: Meta, market: Market, sectors: Sectors, opportunity: Opportunity, setups: Setups,
 *   rs26: Rs26, learning: Learning, health: Health, local: NotAvailable|null }} Home
 */
// ---- local mode only ----
/**
 * @typedef {{ trade_date: string, status: string, capture_ratio_day: number, capture_ratio_after_start: number|null, first_trade_wib: string|null,
 *   last_trade_wib: string|null, session_minutes: number|null, minutes_with_trades: number|null, gap_minutes: number|null, n_trades: number }} OfSession
 */
/** @typedef {{ label: string, holdout_start: string|null, tally: {status: string, n: number}[], events: {detector: string, n: number}[], sessions: OfSession[] }} OrderflowSessions */
/**
 * @typedef {{ date: string, trades_today: number, first_trade: string|null, last_trade: string|null, last_trade_age_s: number|null,
 *   gap_before_first_trade: {from: string, to: string|null}|null, orderbooks_last_10m: number, orderbook_age_s: number|null, status: 'NO_DATA'|'RECEIVING'|'STALE' }} Recorder
 */
/** @typedef {{ types: {type: string, n: number, win_pct: number, r_close_pct: number}[], from: string|null, to: string|null }} AlertOutcomes */

// ---- Stock Detail (/api/v2/stock/:code, /bars, /local/stock/:code/orderflow) ----
/** @typedef {{ rank: number, of: number, rs: number|null, delta_rank: number|null }} SectorPos */
/**
 * @typedef {{ signal: string, name: string, segment_type: string, segment: string, n: number, win_pct: number, x5: number,
 *   x5_ci_lo: number, x5_ci_hi: number, verdict: string }} LabRow
 */
/**
 * @typedef {{ code: string, name: string|null, session: string, market_regime: Regime,
 *   profile: { sector: string|null, board: string|null, free_float: number|null, special_board: number|null, as_of: string|null }|NotAvailable,
 *   price: { date: string, open: number, high: number, low: number, close: number, prev: number|null, volume: number, value: number, frequency: number|null,
 *     foreign_buy: number|null, foreign_sell: number|null, traded: number, chg_pct: number|null, basis: string }|NotAvailable,
 *   indicators: Record<string, any>|NotAvailable,
 *   screener: { date: string, rank: number, score: number, signals: string[], universe: number, price: number, chg1: number|null, chg20: number|null, rs_jkse_60: number|null,
 *     above_ma20: number|null, above_ma200: number|null, rsi14: number|null, atr_pct: number|null, value_ratio: number|null, avg_value_bn: number|null }|{ status: 'NOT_IN_UNIVERSE', reason: string, universe: number },
 *   sessions: Record<'market'|'price'|'indicators'|'screener'|'export_v1'|'sector_rotation'|'lab_panel_to'|'profile_as_of', string|null>, lagging: string[],
 *   sector_context: { sector: string, asof: string, daily: SectorPos|null, fived: SectorPos|null, rule: string, source: string, note: string, sector_ref_as_of: string|null }|NotAvailable,
 *   signal_defs: { signal: string, name: string|null, group: string|null, desc: string|null, in_lab: boolean, known: boolean }[],
 *   score_detail: { formula: string, components: NotAvailable },
 *   stock_regime: { label: string, confidence: number|null, scores: Record<string, number>|null, explanation: string|null, checklist: any[][]|null, source: string, export_session: string|null }|NotAvailable,
 *   levels: { S1: number|null, S2: number|null, R1: number|null, R2: number|null, hi20: number|null, lo20: number|null, hi60: number|null, lo60: number|null,
 *     projected: { R1: boolean, R2: boolean }, source: string, export_session: string|null }|NotAvailable,
 *   lab: { rows: LabRow[], panel_from: string|null, panel_to: string|null, computed_at: string|null, universe: string|null, costs_included: boolean, walk_forward: boolean, note: string },
 *   rs26: { label: string, rows: { session: string, variant: string, rs_line: number, rs_line_high130: number, rs_rating: number, close: number, regime: string, x5_ihsg: number|null, net: number|null, outcome: string }[] }|NotAvailable,
 *   corporate_actions: { date: string, kind: string, ratio: number|null, prior_close: number|null, reference_price: number|null }[],
 *   dividends: { ex_date: string, cum_date: string|null, payment_date: string|null, dividend_per_share: number|null, fiscal_year: string|null }[],
 *   insiders: { date: string, holder: string, action_type: string, nationality: string|null, change_shares: number|null, cur_pct: number|null, price: number|null }[],
 *   ksei: { snapshot_date: string|null, holders_1pct: { investor_name: string, investor_class: string|null, local_foreign: string|null, total_shares: number, pct: number }[], undated_5pct_rows: number, note: string|null },
 *   poc: { status: string, reason: string } }} Stock
 */
/** @typedef {{ time: string, open: number, high: number, low: number, close: number, volume: number|null, sma20?: number|null, sma50?: number|null, sma200?: number|null, days?: number }} Bar */
/** @typedef {{ code: string, tf: 'D'|'W'|'M', basis: string, mas: string[], ma_note?: string, bars: Bar[] }} Bars */
/**
 * @typedef {{ code: string, label: string, note: string, sessions: { trade_date: string, status: string, capture_ratio_day: number, gap_minutes: number|null,
 *   recorded_from: string|null, recorded_to: string|null, trades: number, value: number|null, buy_value: number|null, sell_value: number|null, buy_share_pct: number|null,
 *   first: string|null, last: string|null }[], status?: string, reason?: string }} StockOrderflow
 */

// ---- Research Center (Phase 5) ----
/**
 * @typedef {{ path: string, ref: string }} StudySource
 * @typedef {{ id: string, name: string, program?: string, restricted: boolean, hypothesis?: string, status: string, status_note?: string,
 *   definition?: { version: string, sha256_prefix: string|null }|null, sample?: { n_oos: number|null, dates_oos?: number, events?: number, sessions?: number, unit: string },
 *   metric?: string|null, in_sample?: Record<string, any>|null, out_of_sample?: Record<string, any>|null, excess_return?: number|null, win_rate_pct?: number|null,
 *   median_return?: number|null, max_drawdown_pct?: number|null, net_return?: number|null, costs_included?: boolean, costs_note?: string, walk_forward?: boolean,
 *   regimes?: Record<string, number|null>|null, annual?: Record<string, number|null>|null, annual_metric?: string, regime_note?: string,
 *   distribution?: { metric: string, buckets: string[], pct: number[] }, decision_date?: string|null, sources?: StudySource[], metrics_hidden?: string }} Study
 */
/**
 * @typedef {{ run_id: number, name: string, created_at: string, data_to: string, period: string|null, trades: number|null, total_return_pct: number|null,
 *   cagr_pct: number|null, max_drawdown_pct: number|null, win_rate_pct: number|null, profit_factor: number|null }} BacktestRef
 */
/**
 * @typedef {{ statuses: string[], curated_at: string, counts: Record<string, number>, studies: Study[], backtests: BacktestRef[],
 *   forward: { rs26: { definition: string|null, start: string|null, sessions: number|null, sessions_target: number, matured: number, matured_target: number, status: string, signals: number } }|NotAvailable,
 *   orderflow_sessions: { tally: {status: string, n: number}[], label: string }|NotAvailable, caveats: string[] }} Research
 */
/**
 * @typedef {{ signal: string, name: string, grp: string, segment_type: string, segment: string, n: number, n_dates: number, win_pct: number,
 *   r1: number, r5: number, r10: number, x5: number, x5_ci_lo: number, x5_ci_hi: number, mfe: number, mae: number, years_pos: number, years_total: number, verdict: string }} ResearchLabRow
 */
/** @typedef {{ signals: {signal: string, name: string, grp: string}[], segment_types: string[], filter: any, meta: Record<string, any>, rows: ResearchLabRow[] }} ResearchLab */
/**
 * @typedef {{ strategy: string, regime: string, n: number, dates: number, win1: number, gap: number, r1: number, r3: number, r5: number, x1: number,
 *   ci_lo: number, ci_hi: number, verdict: string, from_date: string, computed_at: string }} RegimeStudyRow
 */
/**
 * @typedef {{ run_id: number, name: string, created_at: string, data_to: string, config: any, metrics: any, costs_included: boolean, costs: any, walk_forward: boolean,
 *   equity: {date: string, equity: number}[], drawdown: {date: string, dd_pct: number}[], annual_return_pct: Record<string, number>|null,
 *   distribution: { metric: string, n: number, median_pct: number|null, buckets: {label: string, n: number}[] } }} Backtest
 */

// ---- Phase 6: AI Learning (/api/v2/ai) ----
/** @typedef {{ count: number, source: string, note: string|null }} FunnelCount */
/**
 * @typedef {{ total: number, hypothesis: number, researching: number, passed_historical: number, forward_validation: number, failed: number,
 *   production_approved: number, source: string, curated_at: string }} StudyFunnel
 */
/**
 * @typedef {{ mode: 'public'|'local',
 *   learning_definition: string, processes: { id: string, name: string, kind: string, schedule: string, last: { run_id?: number, at: string, status: string }|null, last_ok: { run_id?: number, at: string }|null, output: string, source: string, link: string }[],
 *   funnel: { patterns: { statuses: string[], counts: Record<string, number>, total: number, approved_with_signoff: number, source: string, note: string|null, no_validated_stage: string }|NotAvailable,
 *     studies: StudyFunnel|NotAvailable,
 *     validation_lab: { results: number, verdicts: {verdict: string, n: number}[], computed_at: string|null, panel_from: string|null, panel_to: string|null, costs_included: boolean, walk_forward: boolean } },
 *   registries: { tables: Record<string, number|null>, source: string }|NotAvailable,
 *   models: NotAvailable, feature_importance: NotAvailable,
 *   promotion: { id: string, name: string, program: string|null, status: string, decision_date: string|null, promoted: boolean }[],
 *   history: { lab_runs: { run_id: number, date: string, step: string, status: string, seconds: number|null }[], lab_computed_at: string|null, note: string,
 *     research_decisions: { date: string, name: string, status: string }[] },
 *   local: NotAvailable|null|{
 *     alerts: { types: { type: string, n: number, muted: number, win_pct: number }[], from: string, to: string, days: number }|NotAvailable,
 *     mute_decisions: { run_id: number, date: string, note: string }[],
 *     orderflow: { label: string, holdout_start: string|null, detectors: { detector: string, events: number, holdout_events: number, sessions: number }[],
 *       outcomes: { horizon: string, n: number }[], runs: { n: number, last: string|null } }|NotAvailable } }} AiStatus
 */
// ---- Phase 6: Data Center (/api/v2/data, /api/v2/data/coverage) ----
/** @typedef {{ name: string, status: string, seconds: number|null, reason: string|null, error: string|null, note: string|null }} RunStep */
/**
 * @typedef {{ dataset: string, table: string, latest: string|null, earliest?: string|null, rows?: number|null, codes?: number|null, note?: string|null }} Freshness
 */
/**
 * @typedef {{ mode: 'public'|'local',
 *   runs: { run_id: number, kind: string, status: string, started_at: string, finished_at: string|null, error: string|null, steps: RunStep[] }[],
 *   freshness: Freshness[],
 *   coverage: { tally: { status: string, n: number, missing: number, ca: number, checked: string }[], history: { earliest: string, latest: string, price_rows: number }, source: string },
 *   corporate_actions: { code: string, date: string, kind: string, ratio: number, prior_close: number, reference_price: number, source: string }[],
 *   ksei: { latest_snapshot: string|null, snapshots: number|null, rows: number|null, undated_rows: number|null, by_list: { list_type: string, n: number, latest: string|null, undated: number }[] },
 *   insiders: { date: string, code: string, holder: string|null, action_type: string|null, change_shares: number|null, cur_pct: number|null, price: number|null }[],
 *   dividends: { code: string, ex_date: string, cum_date: string|null, payment_date: string|null, dps: number, fiscal_year: string|null }[],
 *   quality: { duplicate_dividends: { rule: string, count: number, affected_codes: number, rows: { code: string, ex_a: string, ex_b: string, dps: number, fy: string|null }[], action: string },
 *     api_health: { checked_at: string, ok: number, latest_date: string, used_today: number, detail: string|null }[], qc: { source: string, checked_at: string|null }|NotAvailable },
 *   pending_decisions: string[],
 *   local: NotAvailable|null|{
 *     recorder: Recorder|NotAvailable,
 *     supervisor: { date: string, last_event: { time: string, type: string }|null, events: Record<string, number> }|NotAvailable,
 *     orderflow: { label: string, tally: { status: string, n: number, avg_capture: number }[] }|NotAvailable,
 *     receipts: { dataset: string, n: number, complete: number, last_checked: string, last_session: string }[]|NotAvailable,
 *     backups: { name: string, kind: string, bytes: number|null, modified: string }[]|NotAvailable }, health: any }} DataCenter
 */
/**
 * @typedef {{ filter: { status: string|null, q: string|null }, page: number, page_size: number, total: number, pages: number,
 *   rows: { code: string, earliest_date: string, latest_date: string, total_records: number, expected_sessions: number, missing_sessions: number,
 *     missing_periods: string|null, ca_suspects: string|null, status: string, checked_at: string }[] }} CoveragePage
 */
