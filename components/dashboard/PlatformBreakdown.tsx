'use client';

import type { NetWorthDashboardSummary } from '@/lib/apiClient';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { getPlatformColor } from '@/lib/constants';
import { amount, percent, pounds } from '@/lib/worth';
import { tint } from './Attribution';
import s from './Dashboard.module.css';

export function PlatformBreakdown({ summary, hidden }: {
    summary: NetWorthDashboardSummary; hidden: boolean;
}) {
    const available = summary.month_change_available !== false;
    const total = summary.total_networth;

    return (
        <section className={s.accounts}>
            <div className={s.heading}>
                <h2>Net worth breakdown</h2>
                <Link href="/portfolio">Portfolio <ArrowUpRight size={15} /></Link>
            </div>
            <div className={s.legend}><span>Account</span><span>Balance</span><span>This month</span></div>
            {summary.platforms.map(p => {
                const percentage = total > 0 ? p.value / total * 100 : null;
                const delta = available ? p.month_change_amount : null;
                const rate = delta == null || p.value - delta <= .001 ? null : p.month_change_percent;
                const cash = p.platform.trim().toLowerCase() === 'cash';
                return (
                    <Link key={p.platform} href={cash ? '/cash' : '/portfolio#account-' + encodeURIComponent(p.platform)} className={s.account}>
                        <div className={s.platform}>
                            <span className={getPlatformColor(p.platform)} />
                            <div>
                                <div>{p.platform}</div>
                                {!hidden && <div className={s.share}>
                                    <div><i style={{width: Math.max(0, Math.min(100,percentage ?? 0))+'%'}}/></div>
                                    {percentage == null ? '—' : percentage.toFixed(1)+'%'}
                                </div>}
                            </div>
                        </div>
                        <div>{hidden ? '••••' : pounds(p.value)}</div>
                        <div className={s.delta}>
                            {hidden ? '••••' :
                                <><small className={tint(delta)}>{amount(delta)}</small>
                                    <span className={tint(rate)}>{percent(rate)}</span></>}
                        </div>
                    </Link>
                );
            })}
            <p className={s.note}>Monthly balance changes include money moved in or out.</p>
        </section>
    );
}
