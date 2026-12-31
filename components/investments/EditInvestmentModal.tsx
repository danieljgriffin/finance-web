'use client';

import { useState } from 'react';
import { CostEntry, costFieldText, holdingCost, investmentCost } from '@/lib/investmentCost';
import { Investment } from '@/lib/apiClient';
import { X, Save } from 'lucide-react';

interface EditInvestmentModalProps {
    investment: Investment;
    isOpen: boolean;
    onClose: () => void;
    onSave: (id: number, updates: Partial<Investment>) => Promise<void>;
}

export function EditInvestmentModal({ investment, isOpen, onClose, onSave }: EditInvestmentModalProps) {
    const [holdings, setHoldings] = useState(investment.holdings.toString());
    const [entry, setEntry] = useState<CostEntry>({ kind: 'amount_spent', text: holdingCost(investment).toString() });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    // Keep the last manually entered price or total authoritative, even if
    // quantity is pasted last. Display rounding never changes the saved cost.
    const cost = investmentCost(holdings, entry.text, entry.kind);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaving) return;
        if (!cost) {
            setError('Enter positive shares and either an average price or a total paid.');
            return;
        }
        setError('');
        setIsSaving(true);
        try {
            await onSave(investment.id, investment.current_price > 0 ? cost : {
                ...cost, current_price: cost.average_buy_price,
            });
        } catch {
            setError('Couldn’t save the holding. Your changes are still here.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div role="dialog" aria-modal="true" aria-label="Edit investment" className="fixed inset-0 z-50 overflow-y-auto flex items-start justify-center py-6 px-3 bg-black/50 backdrop-blur-sm">
            <div className="bg-[#0B101B] border border-slate-800 rounded-2xl p-6 w-full my-auto max-w-md shadow-2xl">
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xl font-bold text-white">Edit Investment</h2>
                    <button disabled={isSaving} onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="mb-6">
                    <div className="flex items-center gap-3 mb-1">
                        <div className="text-lg font-semibold text-white">{investment.name}</div>
                        <span className="bg-slate-800 text-blue-400 text-xs px-2 py-0.5 rounded font-medium">
                            {investment.symbol}
                        </span>
                    </div>
                    <div className="text-sm text-slate-500">{investment.platform}</div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-400 mb-1">Holdings (Shares)</label>
                        <input
                            type="text"
                            inputMode="decimal"
                            disabled={isSaving}
                            value={holdings}
                            onChange={(e) => setHoldings(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-400 mb-1">Average Buy Price (£)</label>
                        <input
                            type="text"
                            inputMode="decimal"
                            disabled={isSaving}
                            value={costFieldText(entry, 'avg_price', cost)}
                            onChange={(e) => setEntry({ kind: 'avg_price', text: e.target.value })}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-400 mb-1">Total Amount Spent (£)</label>
                        <input
                            type="text"
                            inputMode="decimal"
                            disabled={isSaving}
                            value={costFieldText(entry, 'amount_spent', cost)}
                            onChange={(e) => setEntry({ kind: 'amount_spent', text: e.target.value })}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors"
                        />
                        <p className="text-xs text-slate-500 mt-1">
                            Enter total shares and either the average price (£ or p) or total paid (£).
                        </p>
                    </div>

                    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
                    <div className="flex gap-3 mt-8">
                        <button
                            type="button"
                            disabled={isSaving} onClick={onClose}
                            className="flex-1 px-4 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-700 font-medium transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                        >
                            <Save className="w-4 h-4" />
                            {isSaving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

