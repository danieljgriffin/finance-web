'use client';

import { useEffect, useState, useMemo } from 'react';
import { api, MonthlyTrackerData } from '@/lib/apiClient';
import { MONTHS, monthlyChangePercent, reportingDate, yearlyChangePercent } from '@/lib/portfolioMetrics';
import { Plus, Edit2, Save, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Activity } from '@/components/tracker/Activity';
import { cn } from '@/lib/utils';
import IncomeInvestmentTable from '@/components/tracker/IncomeInvestmentTable';

function sortPlatformNames(names: string[]) {
    return names.sort((a, b) => {
        if (a.trim().toLowerCase() === 'cash') return 1;
        if (b.trim().toLowerCase() === 'cash') return -1;
        return a.localeCompare(b);
    });
}

export default function TrackerPage() {
    const [trackerData, setTrackerData] = useState<MonthlyTrackerData[] | null>(null);
    const [customColors, setCustomColors] = useState<Record<string, string>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const currentYear = Number(reportingDate().slice(0, 4));
    const lastEditableYear = Math.min(currentYear, 2026);
    const [selectedYear, setSelectedYear] = useState<number>(currentYear);
    const [availableYears, setAvailableYears] = useState<number[]>([]);
    const [currentNetWorth, setCurrentNetWorth] = useState<number | null>(null);
    const [registeredPlatforms, setRegisteredPlatforms] = useState<string[]>([]);
    const [editing, setEditing] = useState(false);
    const [adding, setAdding] = useState(false);
    const [newYear, setNewYear] = useState('');
    const [changes, setChanges] = useState<Record<string, Record<string, string>>>({});
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const [reload, setReload] = useState(0);
    const queryClient = useQueryClient();

    useEffect(() => {
        async function fetchData() {
            try {
                setIsLoading(true);
                const [data, colors, summary, holdings] = await Promise.all([
                    api.getMonthlyTracker(),
                    api.getPlatformColors(),
                    api.getNetWorthSummary(),
                    api.getHoldings(),
                ]);

                setCustomColors(colors || {});
                setRegisteredPlatforms(Object.keys(holdings || {}));
                if (summary?.total_networth != null) {
                    setCurrentNetWorth(summary.total_networth);
                }

                const nestedData = typeof data === 'object' && data !== null && 'data' in data
                    ? data.data
                    : undefined;

                if (Array.isArray(data)) {
                    setTrackerData(data);

                    // Distinct years for dropdown - always include current year for "auto creation" effect
                    const dbYears = data.map(d => d.year);
                    // Merge DB years with current year, unique and sorted descending
                    const distinctYears = Array.from(new Set([...dbYears, currentYear])).sort((a, b) => b - a);

                    setAvailableYears(distinctYears);

                    // Auto-select most recent year if not set
                    setSelectedYear(year => distinctYears.includes(year) ? year : currentYear);
                } else if (Array.isArray(nestedData)) {
                    setTrackerData(nestedData as MonthlyTrackerData[]);
                } else {
                    setTrackerData([]);
                }
            } catch (err) {
                console.error("Failed to load tracker data", err);
                setError("Failed to load tracker data.");
            } finally {
                setIsLoading(false);
            }
        }
        fetchData();
    }, [currentYear, reload]);

    // Process data for the selected year
    const yearData = useMemo(() => {
        if (!trackerData) return [];
        return trackerData.filter(d => d.year === selectedYear);
    }, [trackerData, selectedYear]);

    // Preserve historical columns while immediately including newly registered platforms.
    const platforms = useMemo(() => {
        const platformSet = new Set<string>(registeredPlatforms);
        trackerData?.forEach(month => {
            if (month.platform_breakdown) {
                Object.keys(month.platform_breakdown).forEach(p => platformSet.add(p));
            }
        });
        return sortPlatformNames(Array.from(platformSet));
    }, [registeredPlatforms, trackerData]);

    // Activity entry should offer platforms that currently exist, rather than
    // obsolete names retained only in historical tracker records.
    const activityPlatforms = useMemo(() => {
        const source = registeredPlatforms.length > 0 ? registeredPlatforms : platforms;
        return sortPlatformNames(Array.from(new Set(source))).filter(
            platform => platform.trim().toLowerCase() !== 'cash'
        );
    }, [platforms, registeredPlatforms]);

    // Helper to get value for a cell
    const getValue = (platform: string, month: string) => {
        const monthData = yearData.find(d => d.month === month);
        return monthData?.platform_breakdown?.[platform];
    };

    // Helper to get total for a month
    const getMonthTotal = (month: string) => {
        const monthData = yearData.find(d => d.month === month);
        return monthData?.total_networth;
    };

    const yearlyIncrease = yearlyChangePercent(
        trackerData ?? [], selectedYear, currentYear, currentNetWorth,
    );

    const beginYear = () => {
        const year = Number(newYear);
        if (!/^\d{4}$/.test(newYear) || year < 1900 || year > lastEditableYear || availableYears.includes(year)) {
            setProblem('Choose an unlisted year between 1900 and ' + lastEditableYear + '.');
            return;
        }
        setProblem('');
        setSelectedYear(year);
        setEditing(true);
    };

    const stopEditing = () => {
        if (adding) setSelectedYear(currentYear);
        setChanges({});
        setEditing(false);
        setAdding(false);
        setNewYear('');
        setProblem('');
    };

    const save = async () => {
        const items = Object.entries(changes).flatMap(([month, fields]) => {
            const edited = Object.entries(fields).filter(([platform, v]) => v !== '' && Number(v) !== getValue(platform, month));
            const first = selectedYear + '-' + String(MONTHS.indexOf(month) + 1).padStart(2, '0') + '-01';
            return edited.length ? [{ month: first, values: Object.fromEntries(edited) }] : [];
        });
        if (!items.length) {
            setProblem('Change a balance or choose Cancel. Enter zero to record an empty balance.');
            return;
        }
        setSaving(true);
        try {
            await api.fetch('/cashflow/openings', { method: 'PUT', body: JSON.stringify(items) });
            setEditing(false);
            setAdding(false);
            setProblem('');
            setNewYear('');
            setChanges({});
            setReload(v => v + 1);
            void queryClient.invalidateQueries();
        } catch {
            setProblem('Could not save. Use non-negative balances in pounds and pence.');
        } finally { setSaving(false); }
    };

    if (isLoading) {
        return <div className="p-8 text-center text-slate-400 animate-pulse">Loading tracker data...</div>;
    }

    if (error) {
        return <div className="p-8 text-center text-red-500">{error}</div>;
    }

    // Colors for platform rows dots - use custom or preset hash
    // Correcting the helper above to return consistent prop object or handle class vs style
    const renderPlatformDot = (platform: string) => {
        const custom = customColors[platform];
        if (custom) {
            return <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: custom }} />;
        }

        const colors = ['bg-blue-500', 'bg-emerald-500', 'bg-rose-500', 'bg-orange-500', 'bg-purple-500', 'bg-sky-500'];
        let hash = 0;
        for (let i = 0; i < platform.length; i++) {
            hash = platform.charCodeAt(i) + ((hash << 5) - hash);
        }
        const colorClass = colors[Math.abs(hash) % colors.length];
        return <div className={`w-2.5 h-2.5 rounded-full ${colorClass}`} />;
    };

    return (
        <div className="space-y-5 min-w-0 max-w-full">
            <Activity platforms={activityPlatforms} />
            {/* Header */}
            <div id="yearly" className="flex flex-wrap justify-between items-center gap-3 pt-3">
                <h2 className="text-[22px] font-semibold tracking-tight text-white">Yearly Tracker</h2>

                <div className="flex flex-wrap items-center gap-3">
                    {adding && !editing ? <>
                        <input aria-label="New tracker year" placeholder="Year" type="number" min="1900" max={lastEditableYear}
                            className="bg-slate-900 border border-slate-700 text-white text-sm rounded-lg px-3 py-1.5 w-24"
                            value={newYear} onChange={e => setNewYear(e.target.value)} />
                        <button className="text-[#a0dfff] text-sm font-semibold" onClick={beginYear}>Add balances</button>
                    </> : !editing && <div className="flex items-center gap-2">
                        <label htmlFor="year-select" className="text-slate-400 text-sm">Year</label>
                        <select
                            id="year-select"
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(Number(e.target.value))}
                            className="bg-slate-900 border border-slate-700 text-white text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:border-blue-500"
                        >
                            {availableYears.map(year => (
                                <option key={year} value={year}>{year}</option>
                            ))}
                        </select>
                    </div>}

                    {!adding && !editing ? <>
                        <button onClick={() => setAdding(true)} className="flex items-center gap-2 px-3 py-2 bg-[#193553] hover:bg-[#21476F] text-[#CEEAFF] rounded-full text-sm font-medium transition-colors">
                            <Plus className="w-4 h-4" />
                            Add Year
                        </button>
                        {selectedYear <= lastEditableYear && <button onClick={() => setEditing(true)} className="flex items-center gap-2 px-3 py-2 bg-[#193553] hover:bg-[#21476F] text-[#CEEAFF] rounded-full text-sm font-medium transition-colors">
                            <Edit2 className="w-4 h-4" />
                            Edit
                        </button>}

                    </> : <>
                        <button onClick={stopEditing} disabled={saving} className="flex items-center gap-1.5 text-sm text-slate-300"><X size={16} />Cancel</button>
                        {editing && <button onClick={save} disabled={saving} className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-full bg-[#78B5FF] text-[#081321] font-semibold"><Save size={16} />Save</button>}
                    </>}
                </div>
            </div>
            {problem && <p role="alert" className="text-sm text-[#ff958e]">{problem}</p>}

            {/* Main Content Card */}
            <div className="bg-[#0E1E33] border border-white/[.09] rounded-3xl overflow-hidden shadow-sm tabular-nums">

                {/* Card Header with Metric */}
                <div className="p-4 sm:px-6 sm:py-5 border-b border-slate-800 flex flex-wrap gap-3 justify-between items-center">
                    <div>
                        <h3 className="text-lg font-semibold tracking-tight text-white mb-1">{selectedYear} Monthly Net Worth Tracking</h3>
                        <p className="text-slate-400 text-sm">{editing ? 'Edit first-of-month balances. Totals update on save.' : selectedYear >= 2027 ? 'Each month opens at the previous UK close. Missing closes stay blank.' : 'Platform values on the first day of each month'}</p>
                    </div>
                    <div className="text-right">
                        <div className="text-slate-400 text-xs font-medium uppercase tracking-wider mb-1">{selectedYear === currentYear ? 'Year-to-date net worth change' : 'Net worth change'}</div>
                        <div className={cn("text-2xl font-bold", yearlyIncrease == null ? 'text-slate-400' : yearlyIncrease >= 0 ? "text-[#67E1B4]" : "text-[#FF958E]")}>
                            {yearlyIncrease == null ? '—' : (yearlyIncrease > 0 ? '+' : '') + yearlyIncrease.toFixed(1) + '%'}
                        </div>
                    </div>
                </div>

                {/* Table Container */}
                <div className="overflow-x-auto">
                    <table aria-label="Monthly net worth by platform" className="w-full text-left border-collapse min-w-[1200px]">
                        <thead>
                            <tr className="bg-[#13253C] border-b border-slate-800">
                                <th
                                    className="sticky left-0 z-20 bg-[#13253C] p-3 text-xs font-semibold text-slate-400 uppercase tracking-wider border-r border-slate-800 w-48 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.5)]"
                                    style={{ position: 'sticky', left: 0 }}
                                >
                                    Platform
                                </th>
                                {MONTHS.map(month => (
                                    <th key={month} className="p-3 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right min-w-[105px]">
                                        {month.toUpperCase()}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                            {/* Platform Rows */}
                            {platforms.map(platform => (
                                <tr key={platform} className="hover:bg-slate-800/30 transition-colors group">
                                    <td
                                        className="sticky left-0 z-20 bg-[#0E1E33] group-hover:bg-[#172F4A] p-0 border-r border-slate-800 transition-colors shadow-[2px_0_5px_-2px_rgba(0,0,0,0.5)]"
                                        style={{ position: 'sticky', left: 0 }}
                                    >
                                        <div className="flex items-center gap-2 p-3 h-full w-full">
                                            {renderPlatformDot(platform)}
                                            <span className="text-white font-medium text-sm truncate max-w-[110px] sm:max-w-[180px]" title={platform}>{platform}</span>
                                        </div>
                                    </td>
                                    {MONTHS.map(month => {
                                        const value = getValue(platform, month);
                                        return (
                                            <td key={month} className="px-3 py-3 text-right">
                                                {editing && (selectedYear < currentYear || Number(reportingDate().slice(5, 7)) > MONTHS.indexOf(month)) ? (
                                                    <input aria-label={platform + ' ' + month} type="number" inputMode="decimal" min="0" step="0.01"
                                                        className="rounded-lg bg-[#081321] text-white border border-slate-600 py-1 px-2 text-right w-28 text-sm"
                                                        value={changes[month]?.[platform] ?? value ?? ''}
                                                        onChange={e => setChanges({ ...changes, [month]: { ...changes[month], [platform]: e.target.value } })} />
                                                ) : value != null && (selectedYear >= 2027 || value > 0) ? (
                                                    <div className="bg-white/[.045] border border-white/[.06] rounded-lg px-2 py-1.5 text-slate-300 text-sm font-medium">
                                                        {Math.round(value).toLocaleString()}
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-500">—</span>
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}

                            {/* Spacer Row */}
                            <tr className="h-4 bg-[#13253C]/50">
                                <td className="sticky left-0 z-20 bg-[#13253C]/50 border-r border-slate-800" style={{ position: 'sticky', left: 0 }} />
                                <td colSpan={12} />
                            </tr>

                            {/* Total Net Worth Row */}
                            <tr className="bg-[#13253C] font-bold">
                                <td
                                    className="sticky left-0 z-20 bg-[#13253C] p-4 text-white text-sm border-r border-slate-800 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.5)]"
                                    style={{ position: 'sticky', left: 0 }}
                                >
                                    Total Net Worth
                                </td>
                                {MONTHS.map(month => {
                                    const total = getMonthTotal(month);
                                    return (
                                        <td key={month} className="px-3 py-3 text-right text-white">
                                            {total != null && (selectedYear >= 2027 || total > 0) ? `£${Math.round(total).toLocaleString()}` : '-'}
                                        </td>
                                    );
                                })}
                            </tr>

                            {/* Month-on-Month Change Row */}
                            <tr className="bg-[#13253C] border-t border-slate-800">
                                <td
                                    className="sticky left-0 z-20 bg-[#13253C] p-3 text-slate-400 text-sm border-r border-slate-800 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.5)]"
                                    style={{ position: 'sticky', left: 0 }}
                                >
                                    Month-on-Month Change
                                </td>
                                {MONTHS.map((month, idx) => {
                                    const percent = monthlyChangePercent(trackerData ?? [], selectedYear, idx);
                                    return (
                                        <td key={month} className="px-3 py-3 text-right text-sm">
                                            {percent != null ? (
                                                <span className={percent === 0 ? 'text-slate-400' : percent > 0 ? 'text-[#67E1B4]' : 'text-[#FF958E]'}>
                                                    {percent > 0 ? '+' : ''}{percent.toFixed(1)}%
                                                </span>
                                            ) : '-'}
                                        </td>
                                    );
                                })}
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Income vs Investment Section */}
            <IncomeInvestmentTable />
        </div>
    );
}
