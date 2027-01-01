'use client';

import { income, refreshAfterEdit } from '@/lib/pageQueries';

import { useMemo, useRef, useState } from 'react';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { api, IncomeData } from '@/lib/apiClient';
import { Edit2, LoaderCircle, Save, X, Plus, Trash2 } from 'lucide-react';

export default function IncomeInvestmentTable() {
    const { data: raw, isLoading, isError } = useQuery(income);
    const data = useMemo(() => [...(raw ?? [])].sort((a, b) => a.year.localeCompare(b.year)), [raw]);
    const [isSaving, setIsSaving] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const saveInFlightRef = useRef(false);
    const queryClient = useQueryClient();

    // Edit state
    const [editData, setEditData] = useState<IncomeData[]>([]);
    const initialTotals = useRef<IncomeData[]>([]);

    const handleEdit = () => {
        initialTotals.current = data;
        setEditData([...data]);
        setIsEditing(true);
    };

    const handleCancel = () => {
        setIsEditing(false);
        setEditData([...data]);
    };

    const handleSave = async () => {
        if (saveInFlightRef.current) return;

        const years = editData.map((item) => item.year.trim());
        if (years.some((year) => !/^\d{4}$/.test(year))) {
            alert('Each row needs a valid four-digit year.');
            return;
        }
        if (new Set(years).size !== years.length) {
            alert('Each year can only appear once.');
            return;
        }

        const originalsByYear = new Map(initialTotals.current.map((item) => [item.year, item]));
        const changedRows = editData.filter((item) => {
            const original = originalsByYear.get(item.year);
            return !original
                || Number(original.income) !== Number(item.income)
                || Number(original.investment) !== Number(item.investment);
        });

        if (changedRows.some(row => {
            const old = originalsByYear.get(row.year);
            const latest = data.find(item => item.year === row.year);
            return old?.income !== latest?.income || old?.investment !== latest?.investment;
        })) {
            alert('A recent activity changed these totals. Cancel and reopen Edit totals to use the latest figures.');
            return;
        }
        if (changedRows.length === 0) {
            setIsEditing(false);
            return;
        }

        saveInFlightRef.current = true;
        setIsSaving(true);
        try {
            await api.fetch('/cashflow/legacy-totals', {
                method: 'PUT', body: JSON.stringify(changedRows.map(({ year, income, investment }) => ({ year, income, investment }))),
            });
            await refreshAfterEdit(queryClient);
            setIsEditing(false);
        } catch (error) {
            console.error("Failed to save data", error);
            alert('Check your totals. Use pounds and pence. From 2027, correct dated entries in Activity.');
        } finally {
            saveInFlightRef.current = false;
            setIsSaving(false);
        }
    };

    const handleInputChange = (index: number, field: 'income' | 'investment' | 'year', value: string | number) => {
        const newData = [...editData];
        newData[index] = { ...newData[index], [field]: value };
        setEditData(newData);
    };

    const addNewRow = () => {
        setEditData([...editData, { year: '', income: 0, investment: 0 }]);
    };

    const removeRow = (index: number) => {
        const newData = [...editData];
        newData.splice(index, 1);
        setEditData(newData);
    };

    // Calculate totals
    const totals = useMemo(() => {
        const sourceData = isEditing ? editData : data;
        const totalIncome = sourceData.reduce((sum, item) => sum + (Number(item.income) || 0), 0);
        const totalInvested = sourceData.reduce((sum, item) => sum + (Number(item.investment) || 0), 0);
        const percentInvested = totalIncome > 0 ? (totalInvested / totalIncome) * 100 : 0;
        return { totalIncome, totalInvested, percentInvested };
    }, [data, editData, isEditing]);

    if (isLoading && data.length === 0) {
        return <div className="animate-pulse bg-slate-900 h-64 rounded-xl border border-slate-800" />;
    }

    if (isError && !raw) return <p role="alert">Unable to load annual totals.</p>;
    const displayData = isEditing ? editData : data;

    return (
        <div id="income" className="space-y-4 pt-3">
            {/* Header */}
            <div className="flex flex-wrap gap-3 justify-between items-center">
                <div>
                    <h2 className="text-[22px] tracking-tight font-semibold text-white">Income vs Investments Overview</h2>
                    <p className="text-slate-400 text-sm">{isEditing ? 'Edit totals through 2026. For dated pay or deposits, edit Activity above.' : 'Annual take-home pay and gross investment funding'}</p>
                </div>
                <div className="flex items-center gap-2">
                    {!isEditing ? (
                        <>
                            <a
                                href="#record-activity"
                                className="flex items-center gap-2 rounded-full bg-[#78B5FF] px-3 py-2 text-sm font-semibold text-[#081321] transition-colors hover:bg-[#A0DFFF]"
                            >
                                <Plus className="w-4 h-4" />
                                Record activity
                            </a>
                            <button
                                onClick={handleEdit}
                                className="flex items-center gap-2 px-3 py-1.5 bg-[#193553] hover:bg-[#21476F] text-[#CEEAFF] rounded-full text-sm font-medium transition-colors"
                            >
                                <Edit2 className="w-4 h-4" />
                                Edit totals
                            </button>
                        </>
                    ) : (
                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleCancel}
                                disabled={isSaving}
                                className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                                Cancel
                            </button>
                            <button
                                onClick={handleSave}
                                disabled={isSaving}
                                className="flex items-center gap-2 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {isSaving ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                {isSaving ? 'Saving…' : 'Save'}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Table */}
            <div className="bg-[#0E1E33] border border-white/[.09] rounded-3xl overflow-hidden tabular-nums">
                <div className="overflow-x-auto">
                    <table aria-label="Income vs Investments Overview" className="w-full text-left">
                        <thead>
                            <tr className="bg-[#13253C] border-b border-slate-800">
                                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Year</th>
                                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Take Home Income</th>
                                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Invested</th>
                                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">% Invested</th>
                                {isEditing && <th className="p-4 w-10"></th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                            {displayData.map((row, index) => {
                                const income = Number(row.income) || 0;
                                const invested = Number(row.investment) || 0;
                                const percent = income > 0 ? (invested / income) * 100 : 0;

                                const legacy = !data[index] || Number(row.year) <= 2026;
                                return (
                                    <tr key={index} className="hover:bg-slate-800/30 transition-colors">
                                        <td className="px-4 py-3 text-white font-medium">
                                            {isEditing && !data[index] ? (
                                                <input
                                                    type="text"
                                                    value={row.year}
                                                    onChange={(e) => handleInputChange(index, 'year', e.target.value)}
                                                    className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white w-32 focus:outline-none focus:border-blue-500"
                                                    placeholder="Year"
                                                />
                                            ) : (
                                                row.year
                                            )}
                                        </td>
                                        <td className="p-3 text-right">
                                            {isEditing && legacy ? (
                                                <div className="flex items-center justify-end gap-2">
                                                    <span className="text-slate-500">£</span>
                                                    <input
                                                        type="number"
                                                        value={row.income}
                                                        onChange={(e) => handleInputChange(index, 'income', Number(e.target.value))}
                                                        className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white w-32 text-right focus:outline-none focus:border-blue-500"
                                                    />
                                                </div>
                                            ) : (
                                                <span className="bg-white/[.045] border border-white/[.06] rounded-lg px-2 py-1.5 text-slate-300 text-sm font-medium">
                                                    £{income.toLocaleString('en-GB', { maximumFractionDigits: 2 })}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3 text-right">
                                            {isEditing && legacy ? (
                                                <div className="flex items-center justify-end gap-2">
                                                    <span className="text-slate-500">£</span>
                                                    <input
                                                        type="number"
                                                        value={row.investment}
                                                        onChange={(e) => handleInputChange(index, 'investment', Number(e.target.value))}
                                                        className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white w-32 text-right focus:outline-none focus:border-blue-500"
                                                    />
                                                </div>
                                            ) : (
                                                <span className="bg-white/[.045] border border-white/[.06] rounded-lg px-2 py-1.5 text-slate-300 text-sm font-medium">
                                                    £{invested.toLocaleString('en-GB', { maximumFractionDigits: 2 })}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3 text-right">
                                            <span className="text-slate-300 font-medium">
                                                {percent.toFixed(1)}%
                                            </span>
                                        </td>
                                        {isEditing && (
                                            <td className="p-4 text-center">
                                                <button
                                                    aria-label="Remove unsaved year" hidden={!!data[index]}
                                                    onClick={() => removeRow(index)}
                                                    className="text-slate-500 hover:text-red-500"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}

                            {/* Total Row */}
                            <tr className="bg-[#13253C] font-bold border-t-2 border-slate-700">
                                <td className="px-4 py-3 text-white">TOTAL</td>
                                <td className="p-3 text-right text-white">£{totals.totalIncome.toLocaleString('en-GB', { maximumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right text-white">£{totals.totalInvested.toLocaleString('en-GB', { maximumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right text-[#67E1B4]">{totals.percentInvested.toFixed(1)}%</td>
                                {isEditing && <td></td>}
                            </tr>
                        </tbody>
                    </table>

                    {isEditing && (
                        <div className="p-4 border-t border-slate-800">
                            <button
                                onClick={addNewRow}
                                className="flex items-center gap-2 text-sm text-blue-500 hover:text-blue-400 font-medium"
                            >
                                <Plus className="w-4 h-4" />
                                Add Year
                            </button>
                        </div>
                    )}
                </div>
            </div>

        </div>
    );
}
