import type { MonthlyTrackerData, NetWorthDashboardSummary } from './apiClient';

// Calendar days in the ledger stay UK dates even when travelling.
export function reportingDate(now = new Date()) {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
}

export const MONTHS = [
    '1st Jan', '1st Feb', '1st Mar', '1st Apr', '1st May', '1st Jun',
    '1st Jul', '1st Aug', '1st Sep', '1st Oct', '1st Nov', '1st Dec'
];

export function monthlyChangePercent(snapshots: MonthlyTrackerData[], year: number, monthIndex: number) {
    const previousYear = monthIndex ? year : year - 1;
    const previousMonth = MONTHS[(monthIndex + 11) % 12];
    const opening = snapshots.find(row => row.year === previousYear &&
        (row.month === previousMonth || (monthIndex === 0 && row.month === 'Dec')))?.total_networth;
    const closing = snapshots.find(row => row.year === year && row.month === MONTHS[monthIndex])?.total_networth;
    if (closing == null || opening == null || opening <= 0) return null;
    const change = (closing - opening) / opening * 100;
    return year < 2027 && change === 0 ? null : change;
}

export function dashboardPeriod(summary: NetWorthDashboardSummary, period: 'month' | 'year', mode: 'net_worth' | 'performance') {
    const isMonth = period === 'month';
    if (mode === 'performance') {
        const data = summary.portfolio_performance?.[period];
        if (!data || data.amount == null) return null;
        // A gap inside the period may prevent compounding even when both
        // endpoint valuations and the gain in pounds are available.
        return {
            amount: data.amount,
            percent: data.status === 'unavailable' ? null : data.percent,
            estimated: data.status === 'estimated',
        };
    }
    if ((isMonth ? summary.month_change_available : summary.year_change_available) === false) return null;
    return {
        amount: isMonth ? summary.mom_change : summary.ytd_change,
        percent: isMonth ? summary.mom_change_percent : summary.ytd_change_percent,
        estimated: false,
    };
}

export function yearlyChangePercent(
    snapshots: MonthlyTrackerData[], year: number, currentYear: number, liveValue: number | null,
) {
    const january = (y: number) => snapshots.find(row => row.year === y && row.month === '1st Jan')?.total_networth;
    const opening = january(year);
    if (opening == null || opening <= 0) return year < 2027 ? 0 : null;

    let closing: number | null | undefined;
    if (year === currentYear && liveValue != null && (liveValue > 0 || year >= 2027)) {
        closing = liveValue;
    } else if (year >= 2027) {
        closing = year < currentYear ? january(year + 1) : null;
    } else {
        // Preserve the historical January-to-last-saved-opening comparison.
        closing = [...MONTHS].reverse().map(month =>
            snapshots.find(row => row.year === year && row.month === month)?.total_networth
        ).find(total => total != null);
    }
    return closing == null ? null : ((closing - opening) / opening) * 100;
}
