import type { Goal, NetWorthDashboardSummary, PortfolioPerformancePeriod } from './apiClient';

export const DEFAULT_TARGET = 10;
export const REDLINE_BARS = 88;

export function targetValue(raw: unknown) {
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0.1 && value <= 100 ? value : DEFAULT_TARGET;
}

// Start with a quarter of the scale available for overperformance. Expand the
// range for exceptional years so the value and the target remain distinct.
export function returnScale(percent: number | null, target: number) {
    const rate = percent == null || !Number.isFinite(percent) ? null : Number(percent.toFixed(2));
    const goal = targetValue(target);
    const positive = Math.max(0, rate ?? 0);
    const maximum = Math.max(goal * 4 / 3, positive);
    const ceiling = Math.max(1, Math.min(REDLINE_BARS - 1, Math.round(goal / maximum * REDLINE_BARS)));
    const blue = positive >= goal ? ceiling : Math.min(ceiling - 1, Math.round(positive / goal * ceiling));
    const red = positive <= goal ? 0 : Math.max(1,
        Math.round((positive - goal) / (maximum - goal) * (REDLINE_BARS - ceiling)));
    return { rate, blue, red, ceiling };
}

export const pounds = (n: number, cents = false) => n.toLocaleString('en-GB', {
    style: 'currency', currency: 'GBP', minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
});

function sign(n: number) {
    return n < 0 ? '−' : n > 0 ? '+' : '';
}

export function amount(n: number | null, cents = false) {
    if (n == null) return '—';
    const showPence = cents || (Math.abs(n) < 1 && n !== 0);
    const rounded = Number(n.toFixed(showPence ? 2 : 0));
    return sign(rounded) + pounds(Math.abs(rounded), showPence);
}

export function percent(n: number | null) {
    if (n == null) return '—';
    const rounded = Number(n.toFixed(2));
    return sign(rounded) + Math.abs(rounded).toFixed(2) + '%';
}

export function primaryFirst(goals: Goal[], netWorth = 0, today = '') {
    const ordered = goals.filter(g => g.status.toLowerCase() === 'active')
        .sort((a,b) => a.target_date.localeCompare(b.target_date) || a.target_amount - b.target_amount);
    const first = ordered.find(g => g.is_primary)
        ?? ordered.find(g => g.target_date >= today && g.target_amount > netWorth)
        ?? ordered.find(g => g.target_date >= today)
        ?? ordered.find(g => g.target_amount > netWorth)
        ?? ordered[ordered.length - 1];
    return first ? [first, ...ordered.filter(g => g.id !== first.id)] : [];
}

export type Period = 'month' | 'year';
export const DEFAULT_PERIOD: Period = 'month';
export const DEFAULT_RANGE = '24H';

// The graph range does not determine the reporting period. Each platform
// uses its own opening value and the same period as the attribution panel.
export function accountChange(summary: NetWorthDashboardSummary, row: NetWorthDashboardSummary['platforms'][number], period: Period) {
    const monthly = period === 'month';
    const available = monthly ? summary.month_change_available : summary.year_change_available;
    const difference = monthly ? row.month_change_amount : row.year_change_amount;
    const rate = monthly ? row.month_change_percent : row.year_change_percent;
    if (available === false || difference == null || !Number.isFinite(difference)) return {delta:null, rate:null};
    const validBase = row.value - difference > 0.001;
    return {delta:difference, rate:validBase && rate != null && Number.isFinite(rate) ? rate : null};
}

// Pass changes only to Recharts in private mode so its tooltip and screen
// reader output cannot display absolute balances. Drop any extra source data.
export function historyForDisplay(points: {time:number; value:number}[], hidden: boolean) {
    const base = hidden ? points[0]?.value ?? 0 : 0;
    return points.map(({time, value}) => ({time, value: value - base}));
}

export function balanceLabel(value: number | null, hidden: boolean, cents = false) {
    return hidden ? '••••' : value == null ? '—' : pounds(value, cents);
}

// Includes money moved, unlike the cash-flow-adjusted investment result.
export function portfolioChange(period: PortfolioPerformancePeriod) {
    const {start_value: start, current_value: end} = period;
    if (start == null || end == null) return {delta: null, rate: null};
    const delta = end - start;
    return {delta, rate: start > 0 ? delta / start * 100 : null};
}

export function returnNote(period: PortfolioPerformancePeriod, which: Period) {
    const reasons = period.reasons ?? [];
    if (reasons.includes('missing_opening')) return 'The previous UK closing balance is missing or could not be verified. This period needs that opening balance.';
    if (reasons.includes('missing_current')) return 'The latest portfolio value is incomplete.';
    if (reasons.includes('invalid_flow')) return 'Check the amounts in Tracker. A deposit or withdrawal is invalid.';
    if (reasons.includes('missing_flow_close')) return 'A daily close needed to separate a money movement from investment growth is missing. Only the £ result is available.';
    if (reasons.includes('no_invested_capital')) return 'There was no invested capital to measure a percentage return against.';
    if (reasons.includes('unexplained_balance')) return 'A balance appeared without recorded funding. Check Tracker for a missing deposit.';
    if (period.status === 'unavailable') return reasons.includes('daily_gap')
        ? 'Too many daily closes are missing to calculate the return percentage.'
        : 'The return percentage could not be verified. Check account values and dated movements.';
    if (reasons.includes('legacy_annual_totals')) return which === 'year'
        ? 'Historical estimate using the annual funding total. Daily returns start in January 2027.'
        : 'Historical estimate using dated funding. Daily returns start in January 2027.';
    if (reasons.includes('partial_refresh')) return 'Estimated using the last available account values. A refresh was incomplete.';
    if (reasons.includes('daily_gap')) return 'Estimated across a short gap in daily closing balances.';
    if (reasons.includes('dated_flows')) return 'Estimated using the dates of deposits and withdrawals. Times of day are unknown.';
    return null;
}

export function reconcile(summary: NetWorthDashboardSummary, period: Period) {
    const available = period === 'month' ? summary.month_change_available : summary.year_change_available;
    const delta = period === 'month' ? summary.mom_change : summary.ytd_change;
    const change = available === false ? null : Math.round(delta * 100);
    const result = summary.portfolio_performance?.[period]?.amount;
    const investment = result == null ? null : Math.round(result * 100);
    return {
        investment: investment == null ? null : investment / 100,
        other: investment == null || change == null ? null : (change - investment) / 100,
        total: change == null ? null : change / 100,
    };
}
