import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import type { Investment } from '@/lib/apiClient';
import { holdingCost } from '@/lib/investmentCost';
import { amount, percent, pounds } from '@/lib/worth';

type Props = {
    investments: Investment[];
    value: number;
    spent: number;
    onEdit: (investment: Investment) => void;
    onDelete: (id: number) => void;
};

function Profit({ value, cost }: { value: number; cost: number }) {
    const gain = value - cost;
    const colour = gain > 0 ? 'text-emerald-400' : gain < 0 ? 'text-rose-400' : 'text-slate-300';
    return (
        <span className={`flex flex-wrap justify-end gap-x-1.5 text-xs font-medium ${colour}`}>
            <span className="sr-only">Unrealised profit or loss</span>
            <span>{amount(gain, true)}</span>
            <span>{percent(cost > 0 ? gain / cost * 100 : null)}</span>
        </span>
    );
}

const unitPrice = (value: number) => value.toLocaleString('en-GB', {
    style: 'currency', currency: 'GBP', maximumFractionDigits: 8,
});

export function MobileHoldings({ investments, value, spent, onEdit, onDelete }: Props) {
    return (
        <div className="md:hidden tabular-nums">
            <div className="flex justify-between gap-3 bg-[#13263e] px-4 py-2 text-[11px] font-medium tracking-wide text-slate-400">
                <span>Holding</span>
                <span>Value and open P/L</span>
            </div>
            <div className="divide-y divide-white/[.07]">
                {investments.map(inv => {
                    const current = inv.current_price * inv.holdings;
                    const cost = holdingCost(inv);
                    return (
                        <details key={inv.id} className="group open:bg-[#122740]">
                            <summary className="flex list-none items-center gap-2 px-4 py-3.5 focus-visible:-outline-offset-2 active:bg-white/5 [&::-webkit-details-marker]:hidden">
                                <span className="flex-1 min-w-0 text-[13px] leading-snug font-medium text-slate-100 [overflow-wrap:anywhere]">
                                    <span className="line-clamp-2 group-open:line-clamp-none">{inv.name}</span>
                                    {inv.symbol && <span className="mt-1 block text-[11px] font-semibold tracking-wide text-blue-300">{inv.symbol}</span>}
                                </span>
                                <span className="max-w-[52%] min-w-0 text-right [overflow-wrap:anywhere]">
                                    <span className="mb-0.5 block text-[15px] font-semibold tracking-tight">{pounds(current, true)}</span>
                                    <Profit value={current} cost={cost} />
                                </span>
                                <ChevronDown aria-hidden size={15} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                            </summary>
                            <div className="px-4 pb-3">
                                <dl className="grid grid-cols-2 gap-x-3 gap-y-3 border-t border-white/10 py-3 text-sm [overflow-wrap:anywhere]">
                                    <div><dt className="text-xs text-slate-400">Units held</dt>
                                        <dd>{inv.holdings.toLocaleString('en-GB', {maximumSignificantDigits: 15})}</dd></div>
                                    <div><dt className="text-xs text-slate-400">Current price</dt>
                                        <dd>{unitPrice(inv.current_price)}</dd></div>
                                    <div><dt className="text-xs text-slate-400">Average buy price</dt>
                                        <dd>{unitPrice(inv.average_buy_price)}</dd></div>
                                    <div><dt className="text-xs text-slate-400">Amount spent</dt>
                                        <dd>{pounds(cost, true)}</dd></div>
                                </dl>
                                <div className="flex items-center justify-between gap-3 text-sm font-semibold">
                                    <button type="button" onClick={() => onEdit(inv)} aria-label={'Edit holding ' + inv.name}
                                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#203f60] text-blue-300 active:bg-[#29527e]">
                                        <Pencil size={15} aria-hidden />Edit holding
                                    </button>
                                    <button type="button" onClick={() => onDelete(inv.id)} aria-label={'Delete holding ' + inv.name}
                                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-rose-400 active:bg-rose-400/10">
                                        <Trash2 size={15} aria-hidden />Delete
                                    </button>
                                </div>
                            </div>
                        </details>
                    );
                })}
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-white/10 bg-[#12243b] px-4 py-3 text-sm font-semibold">
                <div className="min-w-0 [overflow-wrap:anywhere]">All holdings
                    <div className="mt-0.5 text-xs font-normal text-slate-400">{pounds(spent, true)} spent</div>
                </div>
                <div className="min-w-0 max-w-[54%] text-right [overflow-wrap:anywhere]">
                    <div className="mb-0.5">{pounds(value, true)}</div>
                    <Profit value={value} cost={spent} />
                </div>
            </div>
        </div>
    );
}
