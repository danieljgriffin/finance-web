'use client';

import { refreshAfterEdit } from '@/lib/pageQueries';

import { useRef, useState, type FormEvent } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Clock3, Wallet, X } from 'lucide-react';
import { api } from '@/lib/apiClient';
import { cashAmounts } from '@/lib/trackerActions';
import { pounds } from '@/lib/worth';

type OrderCash = { platform: string; total: number; waiting: number; revision: number };
export type CashReview = { platform: string; deposit?: number; saved?: string };
const endpoint = '/holdings/order-cash';
const key = ['orderCash'];
const input = 'block w-full bg-[#081321] text-base font-medium rounded-xl px-3.5 py-2.5 text-white border border-white/15 focus:border-[#62A3FF] tabular-nums mt-1.5';

export function useOrderCash() {
    return useQuery({ queryKey: key, queryFn: () => api.fetch<OrderCash[]>(endpoint), refetchOnMount: 'always' });
}

export function OrderCashDialog({ review, close }: { review: CashReview; close: (saved?: boolean) => void }) {
    const query = useOrderCash();
    const row = query.data?.find(r => r.platform === review.platform);
    const [busy, setBusy] = useState(false);
    const cancel = () => { if (!busy) close(); };
    return <Dialog open onClose={cancel} className="relative z-[110]">
        <DialogBackdrop className="fixed inset-0 bg-[#030a15]/75 backdrop-blur-md" />
        <div className="fixed inset-0 overflow-auto flex items-start py-6 px-3 sm:p-8">
            <DialogPanel transition className="w-full max-w-lg m-auto p-5 sm:p-6 rounded-3xl border border-white/10 bg-[#10223a] text-[#F2F7FF] motion-safe:transition motion-safe:data-[closed]:opacity-0">
                <div className="flex items-center justify-between mb-1">
                    <p className="text-[#a0dfff] text-sm font-medium">{review.platform}</p>
                    <button type="button" aria-label="Close" disabled={busy} onClick={cancel} className="p-2 rounded-full hover:bg-white/10"><X size={18}/></button>
                </div>
                <DialogTitle className="text-2xl font-semibold tracking-tight">Check cash</DialogTitle>
                {review.saved && <p role="status" className="text-[#67E1B4] text-sm mt-2">{review.saved} This step only updates the balance.</p>}
                {row ? <BalanceForm initial={row} review={review} close={close} busy={busy} setBusy={setBusy}/> :
                    <p className="text-sm py-5" role="status">{query.isLoading ? 'Reading balances…' : 'Unable to load cash. Close and try again.'}</p>}
            </DialogPanel>
        </div>
    </Dialog>;
}

function BalanceForm({initial, review, close, busy, setBusy}: {
    initial: OrderCash; review: CashReview; close: (saved?: boolean) => void; busy: boolean; setBusy: (value: boolean) => void;
}) {
    // Retain the revision the user actually saw, even across a background refresh.
    const [base] = useState(initial);
    const [other, setOther] = useState((base.total - base.waiting).toFixed(2));
    const [waiting, setWaiting] = useState(String(base.waiting));
    const [error, setError] = useState('');
    const cache = useQueryClient();
    const lock = useRef(false);
    const values = cashAmounts(other, waiting);
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!values || lock.current) return;
        lock.current = true;
        setBusy(true);
        try {
            const updated = await api.fetch<OrderCash>(endpoint, {method:'PUT', body:JSON.stringify({
                platform: base.platform, revision: base.revision, expected_total: base.total, ...values,
            })});
            cache.setQueryData<OrderCash[]>(key, prev => prev?.map(r => r.platform === updated.platform ? updated : r));
            void refreshAfterEdit(cache);
            close(true);
        } catch (e) {
            if (String(e).includes('409')) {
                void cache.invalidateQueries({queryKey:key});
                setError('This balance changed. Close and reopen Check cash to use the latest figures.');
            } else setError('Unable to confirm cash. Check both amounts and try again.');
        } finally { lock.current = false; setBusy(false); }
    };
    return <form onSubmit={submit} className="space-y-4 mt-3 text-sm">
        <p className="text-slate-300 leading-relaxed">Enter today’s balances for the whole account. Include money the broker has received but hasn’t converted to shares yet.</p>
        <div>
            <div className="flex items-center justify-between gap-2">
                <label htmlFor="waiting" className="font-medium">Awaiting shares (£)</label>
                {base.waiting > 0 ?
                    <button type="button" className="text-[#a0dfff] hover:underline" onClick={() => setWaiting('0')}>All filled · Set to £0</button>
                : review.deposit != null &&
                    <button type="button" className="text-[#a0dfff] hover:underline" onClick={() => setWaiting(String(review.deposit))}>Use {pounds(review.deposit, true)}</button>}
            </div>
            <input id="waiting" type="number" required min="0" step="0.01" inputMode="decimal" className={input} value={waiting} onChange={e=>setWaiting(e.target.value)}/>
            <p className="text-xs text-slate-400 mt-1.5">Include only credited money still waiting for shares. Leave out transfers in transit. Reduce this as you update your holdings.</p>
        </div>
        <label className="block font-medium">Other broker cash (£)
            <input type="number" required min="0" step="0.01" inputMode="decimal" className={input} value={other} onChange={e=>setOther(e.target.value)}/>
            <span className="block text-xs font-normal text-slate-400 mt-1.5">Exclude anything you entered above, even if it appears in the broker’s cash total.</span>
        </label>
        <div className="bg-[#081321]/70 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
                <span>Cash balance</span>
                <span className="inline-flex items-center gap-2 tabular-nums text-slate-400">{pounds(base.total,true)} <ArrowRight size={14}/><b className="text-[#a0dfff]">{values ? pounds(values.total,true) : '—'}</b></span>
            </div>
            <p className="text-xs text-slate-300 mt-2">This replaces the broker’s cash balance. Check the sending account separately so the same money only appears once.</p>
        </div>
        {error && <p role="alert" className="text-[#ff958e]">{error}</p>}
        <div className="flex items-center justify-end gap-4 pt-1">
            <button type="button" disabled={busy} onClick={()=>close()} className="px-2 py-2 text-slate-300">{review.saved ? 'Later' : 'Cancel'}</button>
            <button type="submit" disabled={busy || !values} className="rounded-full bg-[#78b5ff] hover:bg-[#a0dfff] py-2.5 px-5 text-[#081321] font-semibold disabled:opacity-50">{busy ? 'Saving…' : 'Confirm cash'}</button>
        </div>
    </form>;
}

export function ManualCashBar({platform, total}: {platform: string; total: number}) {
    const [open, setOpen] = useState(false);
    const {data} = useOrderCash();
    const row = data?.find(item=>item.platform === platform);
    return <div className="px-4 py-4 flex gap-3 justify-between items-center bg-slate-900/30 border-t border-slate-800 flex-wrap">
        <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
                <Wallet size={16} className="text-slate-400"/>Cash Balance <span className="text-white">{pounds(row?.total ?? total,true)}</span>
            </div>
            {row && row.waiting > 0 ? <p className="flex items-start gap-1.5 text-[#a0dfff] text-xs mt-2">
                <Clock3 size={14} className="shrink-0"/>Includes {pounds(row.waiting,true)} awaiting shares. Reduce this when you enter the shares.
            </p> : <p className="text-xs text-slate-400 mt-1 pl-6">Include cash awaiting shares here.</p>}
        </div>
        <button type="button" className="bg-[#193553] hover:bg-[#21476F] text-[#CEEAFF] rounded-full text-sm font-medium py-2 px-4" onClick={()=>setOpen(true)}>Check cash</button>
        {open && <OrderCashDialog review={{platform}} close={()=>setOpen(false)}/>}
    </div>;
}
