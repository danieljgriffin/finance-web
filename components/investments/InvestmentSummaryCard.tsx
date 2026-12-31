'use client';

import { amount, percent, pounds } from '@/lib/worth';

interface InvestmentSummaryCardProps {
    totalPortfolioValue: number;
    bankCash: number;
    totalInvested: number;
    totalProfit: number;
    totalProfitPercent: number;
}

export function InvestmentSummaryCard({ totalPortfolioValue, bankCash, totalInvested, totalProfit, totalProfitPercent }: InvestmentSummaryCardProps) {
    const isPositive = totalProfit >= 0;

    return (
        <div className="bg-[#0B101B] border border-slate-800 rounded-2xl md:p-6 md:mb-8">
            <h2 className="text-white font-semibold max-md:sr-only md:mb-6">Portfolio Summary</h2>

            <dl className="md:hidden grid grid-cols-2 gap-y-3 px-4 py-4 tabular-nums [overflow-wrap:anywhere]">
                <div className="col-span-2 border-b border-white/10 pb-3">
                    <dt className="text-[13px] font-medium text-slate-300">Investments and broker cash</dt>
                    <dd className="text-[29px] tracking-[-.04em] font-semibold leading-tight mt-1">{pounds(totalPortfolioValue - bankCash, true)}</dd>
                </div>
                <div className="col-span-2 grid grid-cols-2 gap-x-3 text-xs text-slate-400">
                    <dt>Bank cash</dt>
                    <dd className="text-right text-slate-200">{pounds(bankCash, true)}</dd>
                </div>
                <div className="col-span-2 grid grid-cols-2 gap-x-3 text-xs text-slate-400 border-b border-white/10 pb-3 -mt-1.5">
                    <dt>Net worth</dt>
                    <dd className="text-right text-slate-200">{pounds(totalPortfolioValue, true)}</dd>
                </div>
                <div className="pr-2">
                    <dt className="text-xs text-slate-400">Amount spent</dt>
                    <dd className="mt-1 text-[16px] font-semibold tracking-tight">{pounds(totalInvested, true)}</dd>
                </div>
                <div className="pl-2 text-right">
                    <dt className="text-xs text-slate-400">Open profit / loss</dt>
                    <dd className={`mt-1 font-semibold tracking-tight ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {amount(totalProfit, true)}
                        <span className="block text-[13px] font-medium">{percent(totalInvested > 0 ? totalProfitPercent : null)}</span>
                    </dd>
                </div>
            </dl>
            <div className="hidden md:grid md:grid-cols-4 gap-8">
                {/* Total Portfolio Value */}
                <div className="text-center md:text-left">
                    <div className="text-3xl font-bold text-white mb-1">
                        £{totalPortfolioValue.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-xs text-slate-500 uppercase tracking-wider">Total Portfolio Value</div>
                </div>

                {/* Total Spent */}
                <div className="text-center md:text-left">
                    <div className="text-3xl font-bold text-white mb-1">
                        £{totalInvested.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-xs text-slate-500 uppercase tracking-wider">Total Amount Spent</div>
                </div>

                {/* Percentage P/L */}
                <div className="text-center md:text-left">
                    <div className={`text-3xl font-bold mb-1 ${isPositive ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {isPositive ? '+' : ''}{totalProfitPercent.toFixed(2)}%
                    </div>
                    <div className="text-xs text-slate-500 uppercase tracking-wider">Percentage Profit/Loss</div>
                </div>

                {/* Total P/L */}
                <div className="text-center md:text-left">
                    <div className={`text-3xl font-bold mb-1 ${isPositive ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {isPositive ? '+' : ''}£{totalProfit.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-xs text-slate-500 uppercase tracking-wider">Total Profit/Loss</div>
                </div>
            </div>
        </div>
    );
}
