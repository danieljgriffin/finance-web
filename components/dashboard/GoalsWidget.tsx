'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, CheckCircle } from 'lucide-react';
import confetti from 'canvas-confetti';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Goal } from '@/lib/apiClient';
import { pounds, primaryFirst } from '@/lib/worth';
import { reportingDate } from '@/lib/portfolioMetrics';
import s from './Dashboard.module.css';

function displayDate(text: string) {
    return new Date(text).toLocaleDateString('en-GB', { timeZone:'UTC',day:'numeric',month:'short',year:'numeric' });
}

export function GoalsWidget({ goals, netWorth, loading, error, hidden }: {
    goals: Goal[]; netWorth: number; loading: boolean; error: boolean; hidden: boolean;
}) {
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const today = reportingDate();
    const [goal, ...others] = primaryFirst(goals, netWorth, today);
    const upcoming = others.filter(g => g.target_date >= today && g.target_date >= goal.target_date).slice(0,3);

    const heading = <div className={s.heading}>
        <h2>Net worth goal</h2>
        <Link href="/goals">Goals <ArrowUpRight size={15}/></Link>
    </div>;
    if (!goal || loading || error) return <section className={s.inset}>
        {heading}
        <p className={s.note}>{loading ? 'Loading goals…' : error ? 'Goals unavailable.' : 'No active net worth goal.'}</p>
        {!loading && !error && <Link className={s.action} href="/goals">Set a goal</Link>}
    </section>;

    const progress = goal.target_amount > 0 ? Math.min(Math.max(0, netWorth / goal.target_amount * 100),100) : 0;
    const remaining = goal.target_amount - netWorth;
    const days = Math.round((Date.parse(goal.target_date) - Date.parse(today)) / 86400000);

    async function markComplete() {
        setBusy(true);
        setFailed(false);
        try {
            const completed = await api.updateGoal(goal.id, { status: 'completed' });
            queryClient.setQueryData<Goal[]>(['goals'], rows => rows?.map(row => row.id === completed.id ? completed : row));
            await queryClient.invalidateQueries({ queryKey: ['goals'] });
            confetti({ particleCount: 80, spread: 65, colors:['#62A3FF','#A0DFFF','#67E1B4'], disableForReducedMotion:true });
        } catch { setFailed(true); } finally { setBusy(false); }
    }

    return (
        <section className={s.inset}>
            {heading}
            {hidden ? <div className={s.milestone}>••••</div> : <>
                <div className={s.milestone}>
                    <b>{pounds(goal.target_amount)}</b><span>{progress.toFixed(1)}%</span>
                </div>
                <div className={s.track}><span style={{ width: progress+'%' }}/></div>
                <div className={s.deadline}>
                    <span>{remaining <= 0 ? 'Target reached' : pounds(remaining)+' to go'}</span>
                    <span>{displayDate(goal.target_date)}</span>
                </div>
                {remaining <= 0 ?
                    <button className={s.action} disabled={busy} onClick={markComplete}>
                        <CheckCircle size={15}/>{busy ? 'Completing…' : 'Complete goal'}
                    </button>
                    : <div className={s.note}>{days < 0 ? 'Target date passed' : days === 0 ? 'Due today' : days+' day'+(days === 1 ? '' : 's')+' remaining'}</div>}
                {failed && <p role="alert" className={s.loss}>Could not complete goal.</p>}
                {upcoming.length > 0 && <details className={s.upcoming}>
                    <summary>Upcoming goals</summary>
                    {upcoming.map(g => <div key={g.id} className={s.deadline}>
                        <span>{pounds(g.target_amount)}</span><span>{displayDate(g.target_date)}</span>
                    </div>)}
                </details>}
            </>}
        </section>
    );
}
