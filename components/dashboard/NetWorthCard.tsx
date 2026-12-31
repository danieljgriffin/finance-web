'use client';

import { lazy, Suspense, useState, useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { HistoricalDataPoint, NetWorthDashboardSummary } from '@/lib/apiClient';
import { dashboardPeriod, reportingDate } from '@/lib/portfolioMetrics';
import { pounds, amount, percent, historyForDisplay, type Period } from '@/lib/worth';
import { tint } from './Attribution';
import s from './Dashboard.module.css';

const InteractiveChart = lazy(() => import('./InteractiveChart'));
const subscribe = () => () => {};
const ranges = ['24H','1W','1M','3M','6M','1Y','YTD','Max'];
const periods = ['month','year'] as const;

function Chart({ data, message, range, hidden, current }: {
    data: HistoricalDataPoint[]; message: string; range: string; hidden: boolean; current: number;
}) {
    const interactive = useSyncExternalStore(subscribe, () => true, () => false);
    const points = data.map(({date,value}) => {
        // Intraday snapshots are stored as naive UTC in the API.
        const utc = date.includes('T') && !/(Z|[+-]\d\d:\d\d)$/i.test(date) ? date+'Z' : date;
        return { date, value, time:Date.parse(utc) };
    }).filter(p => Number.isFinite(p.value) && Number.isFinite(p.time));
    if (!points.length) return <div role="status" className={s.blank}>{message}</div>;
    // On daily and monthly ranges, end at the same observed balance shown in the header.
    if (['YTD','6M','1Y','Max'].includes(range)) {
        const date = reportingDate();
        if (points[points.length-1].date === date) points[points.length-1].value = current;
        else if (date > points[points.length-1].date) points.push({ date, value:current, time:Date.parse(date) });
    }
    const series = historyForDisplay(points, hidden);
    const trace = <OpeningTrace points={series}/>;
    return interactive ? (
        <Suspense fallback={trace}>
            <InteractiveChart points={series} hidden={hidden} range={range}/>
        </Suspense>
    ) : trace;
}

// Render the real series in the first HTML response. The interactive chart
// measures its container and adds labels and tooltips only on the client.
function OpeningTrace({points}:{points:{time:number; value:number}[]}) {
    const values = points.map(p => p.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const first = points[0].time;
    const span = points[points.length - 1].time - first;
    if (span <= 0) return <div className={s.blank} aria-hidden="true">•</div>;
    const path = points.map(({time,value}, index) => {
        const x = 600 * (time - first) / span;
        const y = high > low ? 132 - 124 * (value - low) / (high - low) : 70;
        return (index ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join('');
    return <svg aria-hidden="true" viewBox="0 0 600 144" preserveAspectRatio="none" width="100%" height="88%">
        <defs><linearGradient id="opening-fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#62a3ff" stopOpacity=".35"/><stop offset="1" stopColor="#62a3ff" stopOpacity="0"/>
        </linearGradient></defs>
        <path d={path + 'L600 144L0 144Z'} fill="url(#opening-fill)"/>
        <path d={path} stroke="#82c4ff" fill="none" vectorEffect="non-scaling-stroke" strokeWidth="2.3"/>
    </svg>;
}

interface NetWorthCardProps {
    summary: NetWorthDashboardSummary;
    chartData: HistoricalDataPoint[];
    chartMessage: string;
    range: string;
    setRange: (range:string) => void;
    period: Period;
    setPeriod: (period:Period) => void;
    hidden: boolean;
    toggleHidden: () => void;
}

export function NetWorthCard({ summary, chartData, chartMessage, range, setRange, period, setPeriod,
    hidden, toggleHidden }: NetWorthCardProps) {
    const [returns, setReturns] = useState(false);

    return (
        <section className={s.main} aria-label="Net worth and investment returns">
            <div className={s.top}>
                <div>
                    <div className={s.kicker}>
                        Net worth
                        <button type="button" onClick={toggleHidden} aria-label={hidden ? 'Show balances' : 'Hide balances'} aria-pressed={hidden}>
                            {hidden ? <EyeOff size={17}/> : <Eye size={17}/>}
                        </button>
                    </div>
                    <h1>{hidden ? '••••••' : pounds(summary.total_networth)}</h1>
                </div>
                <div className={s.switch} role="group" aria-label="Comparison" data-return={returns}>
                    <button type="button" aria-pressed={!returns} onClick={() => setReturns(false)}>Change</button>
                    <button type="button" aria-pressed={returns} onClick={() => setReturns(true)}>Return</button>
                </div>
            </div>
            {summary.sync_warning && <div className={s.warning} role="status">{summary.sync_warning}</div>}
            <div className={s.numbers} role="group" aria-label="Reporting period for accounts and What changed">
                {periods.map(which => {
                    const metric = dashboardPeriod(summary,which,returns ? 'performance' : 'net_worth');
                    const money = metric?.amount ?? null;
                    const rate = metric?.percent ?? null;
                    return (
                        <button type="button" key={which} onClick={() => setPeriod(which)} aria-pressed={period === which}>
                            <span>This {which}{metric?.estimated && ' · est.'}</span>
                            <div className={s.metrics} key={String(returns)}>
                                <b className={tint(returns ? rate : money)}>{returns ? percent(rate) : amount(money)}</b>
                                <small className={tint(returns ? money : rate)}>{!metric ? 'Unavailable' : returns ? amount(money) : percent(rate)}</small>
                            </div>
                        </button>
                    );
                })}
            </div>
            <div className={s.graph}>
                <Chart data={chartData} range={range} hidden={hidden} message={chartMessage} current={summary.total_networth} />
            </div>
            <div className={s.history}>
                <h2>{hidden ? 'Change from start · GBP' : 'Net worth · GBP'}</h2>
                <div role="group" aria-label="Chart range">
                    {ranges.map(label => (
                        <button type="button" key={label} aria-pressed={range===label} onClick={() => setRange(label)}>{label}</button>
                    ))}
                </div>
            </div>
        </section>
    );
}
