'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import type { BankState } from '@/lib/banks';
import { getPlatformColor } from '@/lib/constants';
import { pounds } from '@/lib/worth';
import { bankBreakdown } from './portfolioCash';

export function BankCashSection({ total, banks, failed, retry }: {
    total: number; banks?: BankState; failed: boolean; retry: () => void;
}) {
    const [open, setOpen] = useState(true);
    const breakdown = banks && !failed ? bankBreakdown(total, banks) : null;
    const status = breakdown?.status;
    const message = failed ? 'Couldn’t refresh bank balances.' :
        !banks ? 'Loading bank balances…' :
        status === 'changed' ? 'Cash changed since this page loaded.' :
        status === 'mismatch' ? 'Check your bank balances in Cash. They no longer match this total.' :
        status === 'unconfirmed' ? 'Enter your bank balances to see how this total is split.' : null;

    return (
        <section id="account-Cash" className="bg-[#0B101B] border border-slate-800 rounded-[20px] md:rounded-xl tabular-nums [overflow-wrap:anywhere]">
            <h2>
                <button type="button" aria-expanded={open} aria-controls="bank-balances" onClick={() => setOpen(!open)}
                    className="flex w-full items-center gap-4 p-4 md:px-6 text-left rounded-[inherit]">
                    <span className="flex flex-1 min-w-0 flex-col gap-1 md:flex-row md:justify-between md:items-center">
                        <span className="flex items-center gap-2 md:gap-3 text-sm font-semibold md:text-lg">
                            <span aria-hidden className={`size-2.5 md:size-3 rounded-full ${getPlatformColor('Cash')}`} />
                            Cash
                        </span>
                        <span className="text-[23px] font-semibold leading-tight md:text-xl">{pounds(total, true)}</span>
                    </span>
                    <ChevronDown aria-hidden size={20} className={`shrink-0 text-blue-300 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
            </h2>
            <div id="bank-balances" hidden={!open} className="border-t border-slate-800 px-4 md:px-6">
                {message && <p role="status" className="pt-3 text-sm text-slate-300">
                    {message}
                    {(failed || status === 'changed') && <button type="button" onClick={retry}
                        className="ml-2 min-h-11 font-semibold text-blue-300 hover:underline">Refresh</button>}
                </p>}
                {!!breakdown?.accounts.length && <dl className="divide-y divide-slate-800">
                    {breakdown.accounts.map(bank => (
                        <div key={bank.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                            <dt className="flex items-center gap-3 min-w-0 text-slate-200">
                                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-xl bg-slate-800 text-blue-300 font-semibold">
                                    {bank.name.slice(0, 1).toUpperCase()}
                                </span>
                                {bank.name}
                            </dt>
                            <dd className="text-right font-semibold">
                                {bank.balance == null ? <><span aria-hidden>—</span><span className="sr-only">Unconfirmed</span></> : pounds(bank.balance, true)}
                            </dd>
                        </div>
                    ))}
                </dl>}
                <Link href="/cash" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-blue-300 hover:underline">
                    {status === 'unconfirmed' ? 'Enter bank balances' : 'Manage bank balances'} <ArrowUpRight aria-hidden size={15}/>
                </Link>
            </div>
        </section>
    );
}
