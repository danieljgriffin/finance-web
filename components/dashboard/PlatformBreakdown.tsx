'use client';

import type { NetWorthDashboardSummary } from '@/lib/apiClient';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { getPlatformColor } from '@/lib/constants';
import { accountChange, amount, balanceLabel, percent, type Period } from '@/lib/worth';
import { tint } from './Attribution';
import s from './Dashboard.module.css';

export function PlatformBreakdown({ summary, period, hidden }: {
    summary: NetWorthDashboardSummary; period: Period; hidden: boolean;
}) {
    const total = summary.total_networth;

    return (
        <section className={s.accounts}>
            <div className={s.heading}>
                <h2>Net worth breakdown</h2>
                <Link prefetch={false} href="/portfolio">Portfolio <ArrowUpRight size={15} /></Link>
            </div>
            <div className={s.legend}><span>Account</span><span>Balance</span><span>This {period}</span></div>
            {summary.platforms.map(p => {
                const percentage = total > 0 ? p.value / total * 100 : null;
                const {delta, rate} = accountChange(summary, p, period);
                const cash = p.platform.trim().toLowerCase() === 'cash';
                return (
                    <Link prefetch={false} key={p.platform} href={cash ? '/cash' : '/portfolio#account-' + encodeURIComponent(p.platform)} className={s.account}>
                        <div className={s.platform}>
                            <span className={getPlatformColor(p.platform)} />
                            <div>
                                <div>{p.platform}</div>
                                <div className={s.share}>
                                    <div><i style={{width: Math.max(0, Math.min(100,percentage ?? 0))+'%'}}/></div>
                                    {percentage == null ? '—' : percentage.toFixed(1)+'%'}
                                </div>
                            </div>
                        </div>
                        <div>{balanceLabel(p.value, hidden)}</div>
                        <div className={s.delta}>
                            <small className={tint(delta)}>{amount(delta)}</small>
                            <span className={tint(rate)}>{percent(rate)}</span>
                        </div>
                    </Link>
                );
            })}
            <p className={s.note}>Balance changes this {period} include money moved in or out.</p>
        </section>
    );
}
