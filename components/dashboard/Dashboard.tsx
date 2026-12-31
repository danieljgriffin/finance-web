'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/apiClient';
import { NetWorthCard } from '@/components/dashboard/NetWorthCard';
import { PlatformBreakdown } from '@/components/dashboard/PlatformBreakdown';
import { GoalsWidget } from '@/components/dashboard/GoalsWidget';
import { ReturnDial } from '@/components/dashboard/ReturnDial';
import { Attribution } from '@/components/dashboard/Attribution';
import { DEFAULT_RANGE, DEFAULT_PERIOD, type Period } from '@/lib/worth';
import s from '@/components/dashboard/Dashboard.module.css';

export default function Dashboard({ initiallyHidden }: { initiallyHidden: boolean }) {
    const [range, setRange] = useState<string>(DEFAULT_RANGE);
    const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD);
    const [hidden, setHidden] = useState(initiallyHidden);
    function toggleHidden() {
        const next = !hidden;
        // The server must know this preference before painting a balance.
        // The cookie stores one bit only. It grants no account access.
        document.cookie = 'worth-mask=' + (next ? '1' : '0') +
            '; Path=/; SameSite=Lax; Max-Age=31536000' + (location.protocol === 'https:' ? '; Secure' : '');
        setHidden(next);
    }
    const summary = useQuery({
        queryKey: ['dashboardSummary'], queryFn: () => api.getDashboardSummary(), refetchInterval: 30000, staleTime: 3000,
    });
    const goals = useQuery({ queryKey: ['goals'], queryFn: () => api.getGoals(), refetchInterval: 60000, refetchOnMount: 'always' });
    const chart = useQuery({
        queryKey: ['chart', range], queryFn: () => api.getGraphData(range), staleTime: 3000, refetchInterval: range === '24H' ? 60000 : 300000,
    });

    if (!summary.data) return summary.isError ? (
        <section role="alert" className="py-12 text-center">
            <p>Could not load your dashboard.</p>
            <button type="button" className="mt-4 text-blue-300" onClick={() => summary.refetch()}>Try again</button>
        </section>
    ) : <DashboardPlaceholder/>;

    return (
        <div className={s.container}>
            {summary.isError && <div className={s.warning} role="status">Refresh failed. Showing the last available balances.</div>}
            <div className={s.board}>
                <NetWorthCard
                    summary={summary.data}
                    chartData={chart.data ?? []}
                    chartMessage={chart.isLoading ? 'Loading history…' : chart.isError ? 'History unavailable.' : 'No snapshots for this period.'}
                    range={range} setRange={setRange}
                    period={period} setPeriod={setPeriod}
                    hidden={hidden} toggleHidden={toggleHidden}
                />
                <ReturnDial year={summary.data.portfolio_performance?.year}/>
                <PlatformBreakdown summary={summary.data} period={period} hidden={hidden}/>
                <div className={s.explain}>
                    <GoalsWidget goals={goals.data ?? []} netWorth={summary.data.total_networth}
                        loading={goals.isLoading} error={goals.isError} hidden={hidden}/>
                    <Attribution summary={summary.data} period={period} setPeriod={setPeriod} hidden={hidden}/>
                </div>
            </div>
        </div>
    );
}

function DashboardPlaceholder() {
    return <section role="status" aria-label="Refreshing balances" className={s.container}>
        <div className={s.board} aria-hidden="true">
            <div className={s.main}>
                <div className={s.kicker}>Net worth</div>
                <div className="my-3 h-12 w-48 rounded-xl bg-slate-700/40" />
                <div className={s.numbers}>{['This month','This year'].map(label =>
                    <div key={label} className="text-sm text-slate-400">{label}
                        <div className="mt-2 h-6 w-24 rounded-md bg-slate-700/40"/>
                    </div>)}
                </div>
                <div className={s.graph + ' rounded-xl bg-slate-800/40 motion-safe:animate-pulse'}/>
            </div>
            <div className={s.instrument}><div className={s.dialTitle}>Annual return</div></div>
        </div>
    </section>;
}
