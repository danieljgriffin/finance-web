'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/apiClient';
import { NetWorthCard } from '@/components/dashboard/NetWorthCard';
import { PlatformBreakdown } from '@/components/dashboard/PlatformBreakdown';
import { GoalsWidget } from '@/components/dashboard/GoalsWidget';
import { ReturnDial } from '@/components/dashboard/ReturnDial';
import { Attribution } from '@/components/dashboard/Attribution';
import type { Period } from '@/lib/worth';
import s from '@/components/dashboard/Dashboard.module.css';

export default function Dashboard() {
    const [range, setRange] = useState('YTD');
    const [period, setPeriod] = useState<Period>('year');
    const [hidden, setHidden] = useState(false);
    const summary = useQuery({
        queryKey: ['dashboardSummary'], queryFn: () => api.getDashboardSummary(), refetchInterval: 30000, refetchOnMount: 'always',
    });
    const goals = useQuery({ queryKey: ['goals'], queryFn: () => api.getGoals(), refetchInterval: 60000, refetchOnMount: 'always' });
    const chart = useQuery({
        queryKey: ['chart', range], queryFn: () => api.getGraphData(range), refetchInterval: range === '24H' ? 60000 : 300000,
    });

    if (!summary.data) return summary.isError ? (
        <section role="alert" className="py-12 text-center">
            <p>Could not load your dashboard.</p>
            <button type="button" className="mt-4 text-blue-300" onClick={() => summary.refetch()}>Try again</button>
        </section>
    ) : <div role="status" className="py-20 text-center text-slate-400">Loading your dashboard…</div>;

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
                    hidden={hidden} toggleHidden={() => setHidden(h => !h)}
                />
                <ReturnDial key={String(hidden)} year={summary.data.portfolio_performance?.year} privateMode={hidden}/>
                <PlatformBreakdown summary={summary.data} hidden={hidden}/>
                <div className={s.explain}>
                    <GoalsWidget goals={goals.data ?? []} netWorth={summary.data.total_networth}
                        loading={goals.isLoading} error={goals.isError} hidden={hidden}/>
                    <Attribution summary={summary.data} period={period} setPeriod={setPeriod} hidden={hidden}/>
                </div>
            </div>
        </div>
    );
}
