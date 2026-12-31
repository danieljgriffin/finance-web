'use client';

import { ChevronRight } from 'lucide-react';
import type { NetWorthDashboardSummary } from '@/lib/apiClient';
import { amount, balanceLabel, percent, pounds, portfolioChange, reconcile, returnNote, type Period } from '@/lib/worth';
import s from './Dashboard.module.css';

export function tint(n: number | null) {
    return n == null || n === 0 ? s.neutral : n > 0 ? s.gain : s.loss;
}

export function Attribution({ summary, period, setPeriod, hidden }: {
    summary: NetWorthDashboardSummary; period: Period; setPeriod: (period: Period) => void; hidden: boolean;
}) {
    const { investment, other, total } = reconcile(summary, period);
    const performance = summary.portfolio_performance?.[period];
    const legacy = performance?.reasons?.includes('legacy_annual_totals');
    const note = performance ? returnNote(performance, period) : null;
    const change = performance && portfolioChange(performance);
    const balance = (value: number | null) => value == null ? '—' : pounds(value, true);
    const render = (n: number | null) =>
        <strong className={tint(n)}>{amount(n,true)}</strong>;

    return (
        <section className={s.inset}>
            <div className={s.heading}>
                <h2>What changed</h2>
                <select aria-label="Breakdown period" value={period}
                    onChange={e => setPeriod(e.target.value as Period)}>
                    <option value="month">This month</option>
                    <option value="year">This year</option>
                </select>
            </div>
            <details className={s.entry}>
                <summary><span>Investment result <ChevronRight size={14}/></span>{render(investment)}</summary>
                {performance && change && <dl className={s.calculation}>
                    <dt>Opening portfolio</dt><dd>{balanceLabel(performance.start_value, hidden, true)}</dd>
                    <dt>Current portfolio</dt><dd>{balanceLabel(performance.current_value, hidden, true)}</dd>
                    <dt>Balance change</dt><dd>{amount(change.delta, true)} · {percent(change.rate)}</dd>
                    <dt>Subtract deposits</dt><dd>{balance(performance.contributions)}</dd>
                    <dt>Add withdrawals</dt><dd>{balance(performance.withdrawals)}</dd>
                    <dt>Investment result</dt><dd>{amount(investment, true)}</dd>
                    <dt>Portfolio return{performance.status === 'estimated' && ' · est.'}</dt>
                    <dd>{percent(performance.status === 'unavailable' ? null : performance.percent)}</dd>
                </dl>}
                <p>Includes investments and broker cash. Bank balances are excluded. {legacy ?
                    'The historical percentage divides the result by the opening balance plus net funding.' :
                    'Daily returns are compounded. Deposits count at the start of their effective day and withdrawals at the end.'}</p>
            </details>
            <details className={s.entry}>
                <summary><span>Other net change <ChevronRight size={14}/></span>{render(other)}</summary>
                <p>Net worth change less the investment result. Includes savings held in cash or moved to investments, bank interest and adjustments.</p>
            </details>
            <div className={s.total}><span>Net worth change</span>{render(total)}</div>
            {note ? <p className={s.note}>{note}</p> : (investment == null || total == null) &&
                <p className={s.note}>A valuation is missing for this period.</p>}
        </section>
    );
}
