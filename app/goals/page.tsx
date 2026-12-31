'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Edit2, Plus, Target, Trash2, Trophy, X } from 'lucide-react';
import { api, type Goal } from '@/lib/apiClient';
import { ReturnDial, TargetSettings } from '@/components/dashboard/ReturnDial';
import { reportingDate } from '@/lib/portfolioMetrics';
import { pounds, primaryFirst } from '@/lib/worth';
import s from '@/components/dashboard/Dashboard.module.css';
import g from './goals.module.css';

type Status = 'active' | 'completed' | 'paused';
function status(goal: Goal): Status {
    const value = goal.status.toLowerCase();
    if (['completed','achieved','done'].includes(value)) return 'completed';
    return value === 'active' ? 'active' : 'paused';
}
function dateLabel(date: string, full = true) {
    return new Date(date).toLocaleDateString('en-GB', {
        timeZone: 'UTC', day: full ? 'numeric' : undefined, month:'short', year:'numeric',
    });
}
function autoTitle(amount: number, date: string) {
    if (!(amount > 0) || !date || !Number.isFinite(Date.parse(date))) return '';
    return pounds(amount) + ' by ' + dateLabel(date,false);
}

export default function GoalsPage() {
    const queryClient = useQueryClient();
    const {data:goals = [], isError, isLoading} = useQuery({
        queryKey:['goals'], queryFn: () => api.getGoals(), refetchOnMount:'always',
    });
    const summary = useQuery({
        queryKey:['dashboardSummary'], queryFn: () => api.getDashboardSummary(), refetchOnMount:'always',
    });
    const [tab, setTab] = useState<Status>('active');
    const [editing, setEditing] = useState<Goal | null>(null);
    const [title, setTitle] = useState('');
    const [amount, setAmount] = useState('');
    const [deadline, setDeadline] = useState('');
    const [goalStatus, setGoalStatus] = useState<Status>('active');
    const dialog = useRef<HTMLDialogElement>(null);
    const mutation = useMutation({
        mutationFn: async (submit: () => Promise<unknown>) => { await submit(); },
        onSuccess: async () => {
            dialog.current?.close();
            await queryClient.invalidateQueries({queryKey:['goals']});
        },
    });

    function edit(goal: Goal | null) {
        mutation.reset();
        setEditing(goal);
        setTitle(goal && goal.title !== autoTitle(goal.target_amount, goal.target_date) ? goal.title : '');
        setDeadline(goal?.target_date ?? reportingDate());
        setAmount(goal ? String(goal.target_amount) : '');
        setGoalStatus(goal ? status(goal) : 'active');
        dialog.current?.showModal();
    }

    function save(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = {
            title:title.trim() || autoTitle(Number(amount),deadline),
            target_amount:Number(amount), target_date:deadline, status:goalStatus,
        };
        mutation.mutate(async () => {
            if (editing) await api.updateGoal(editing.id,data);
            else await api.createGoal(data);
            setTab(goalStatus);
        });
    }

    const netWorth = summary.data?.total_networth;
    const [primary,...others] = primaryFirst(goals, netWorth ?? 0, reportingDate());
    const view = tab === 'active' ? others : goals.filter(goal => status(goal) === tab)
        .sort((a,b) => (b.completed_date || b.target_date).localeCompare(a.completed_date || a.target_date));
    const feedback = mutation.isError ? <p role="alert" className={s.loss}>Could not save this change. Please try again.</p> : null;

    function row(goal: Goal, focus = false) {
        const done = status(goal) === 'completed';
        const ratio = netWorth == null || goal.target_amount <= 0 ? null :
            Math.min(100,Math.max(0,netWorth / goal.target_amount * 100));
        const left = netWorth == null ? null : goal.target_amount - netWorth;
        const quickStatus = status(goal) === 'active' ? 'completed' : 'active';
        const update = (changes:Partial<Goal>) => mutation.mutate(() => api.updateGoal(goal.id,changes));
        return (
            <article key={goal.id} className={g.row} data-focus={focus}>
                <div className={g.header}>
                    <div>
                        {focus && <span className={g.focus}>Current net worth goal</span>}
                        <h3>{goal.title}</h3>
                        <p>{done && goal.completed_date ? 'Achieved '+dateLabel(goal.completed_date) : 'Target date '+dateLabel(goal.target_date)}</p>
                    </div>
                    <fieldset className={g.actions} disabled={mutation.isPending}>
                        {!focus && tab === 'active' &&
                            <button type="button" title="Set as current goal" onClick={() => update({is_primary:true})}>
                                <Target size={17}/>
                            </button>}
                        <button type="button" title={quickStatus === 'completed' ? 'Mark complete' : 'Mark active'}
                            onClick={() => update({status:quickStatus})}><CheckCircle size={17}/></button>
                        <button type="button" title="Edit goal" onClick={() => edit(goal)}><Edit2 size={16}/></button>
                        <button type="button" title="Delete goal" onClick={() => {
                            if (confirm('Delete this goal?')) mutation.mutate(() => api.deleteGoal(goal.id));
                        }}><Trash2 size={16}/></button>
                    </fieldset>
                </div>
                <div className={g.figures}>
                    <b>{pounds(goal.target_amount)}</b>
                    {done ? <span><Trophy size={16}/> Achieved</span> :
                        <span>{ratio == null ? 'Progress unavailable' : ratio.toFixed(1)+'% achieved'}</span>}
                </div>
                {!done && ratio != null &&
                    <div className={s.track}><span style={{width:ratio+'%'}}/></div>}
                {focus && left != null && netWorth != null && <div className={s.deadline}>
                    <span>{pounds(netWorth)} today</span>
                    <span>{left <= 0 ? 'Target reached' : pounds(left)+' remaining'}</span>
                </div>}
            </article>
        );
    }

    return (
        <div className={g.goals}>
            <div className={g.header}>
                <h1>Financial goals</h1>
                <button className={g.cta} type="button" onClick={() => edit(null)}>
                    <Plus size={17}/> New goal
                </button>
            </div>
            <div className={s.targetBox}>
                <section className={s.targetLayout}>
                    <ReturnDial year={summary.data?.portfolio_performance?.year}/>
                    <TargetSettings/>
                </section>
                <div className={g.tabs} role="group" aria-label="Net worth goals">
                    {(['active','completed','paused'] as const).map(state =>
                        <button type="button" key={state} aria-pressed={tab===state} onClick={() => setTab(state)}>
                            {state==='active' ? 'Active goals' : state==='completed' ? 'Completed' : 'Paused'}
                        </button>
                    )}
                </div>
                {feedback}
                {isError || summary.isError ? <p role="alert">Could not load goal progress.</p> :
                    isLoading || summary.isLoading ? <p role="status">Loading your goals…</p> :
                    <>
                        {tab === 'active' && primary && row(primary,true)}
                        {tab === 'active' && view.length > 0 && <h2 className={g.subtitle}>Other net worth goals</h2>}
                        {view.length ? <div className={g.grid}>{view.map(goal => row(goal))}</div> :
                            (tab !== 'active' || !primary) && <p>No {tab} net worth goals.</p>}
                    </>}
            </div>
            <dialog ref={dialog} className={g.modal} aria-labelledby="worth-goal-title">
                <div className={g.header}>
                    <h2 id="worth-goal-title">{editing ? 'Edit net worth goal' : 'New net worth goal'}</h2>
                    <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={20}/></button>
                </div>
                <form key={editing?.id ?? 'new'} onSubmit={save}>
                    <label>Goal title
                        <input value={title} onChange={e => setTitle(e.target.value)}
                            placeholder={autoTitle(Number(amount),deadline) || 'Create from amount and date'}/>
                    </label>
                    <label>Target (£)
                        <input type="number" value={amount} min="0.01" step="0.01" required onChange={e => setAmount(e.target.value)}/>
                    </label>
                    <label>Target date
                        <input type="date" value={deadline} required onChange={e => setDeadline(e.target.value)}/>
                    </label>
                    <label>Status
                        <select name="status" value={goalStatus} onChange={e => setGoalStatus(e.target.value as Status)}>
                            <option value="active">Active</option>
                            <option value="completed">Completed</option>
                            <option value="paused">Paused</option>
                        </select>
                    </label>
                    {feedback}
                    <div className={g.footer}>
                        <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
                        <button className={g.cta} type="submit" disabled={mutation.isPending}>
                            {editing ? 'Save changes' : 'Create goal'}
                        </button>
                    </div>
                </form>
            </dialog>
        </div>
    );
}
