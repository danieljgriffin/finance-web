import { useState, useEffect, useRef, useMemo, useCallback, Fragment } from 'react';
import { CostEntry, CostInput, costFieldText, holdingCost, investmentCost } from '@/lib/investmentCost';
import { Dialog, Transition } from '@headlessui/react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api, Investment, InstrumentReference, SearchResult } from '@/lib/apiClient';

interface PlatformData {
    name: string;
    investments: Investment[];
}

interface AddInvestmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: () => void;
    existingPlatforms: string[];
    platformsData?: PlatformData[];
}

type ViewState = 'selection' | 'manual' | 'trading212' | 'plan';
type PlanChoice = { platform: string; name: string; amount_pence: number; instrument: InstrumentReference };
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

export function AddInvestmentModal({ isOpen, onClose, onSave, existingPlatforms, platformsData }: AddInvestmentModalProps) {
    const [view, setView] = useState<ViewState>('selection');
    const [isLoading, setIsLoading] = useState(false);
    const submitLock = useRef(false);
    const [plannedPurchase, setPlannedPurchase] = useState<(PlanChoice & { entryKey: string }) | null>(null);
    const [purchaseError, setPurchaseError] = useState('');
    const plan = useQuery({
        queryKey: ['financePlan'],
        queryFn: () => api.getFinancePlan(),
        enabled: isOpen,
    });
    const plannedChoices = (plan.data?.allocations ?? []).flatMap(({ platform, funds }) =>
        existingPlatforms.includes(platform) ? funds.flatMap(({ name, amount_pence, instrument }) =>
            instrument ? [{ platform, name, amount_pence, instrument }] : []
        ) : []
    );

    // Manual Form State
    const [platform, setPlatform] = useState('');
    const [isNewPlatform, setIsNewPlatform] = useState(false);
    const [newPlatformName, setNewPlatformName] = useState('');
    const [name, setName] = useState('');
    const [holdings, setHoldings] = useState('');
    const [inputType, setInputType] = useState<CostInput>('amount_spent');
    const [entry, setEntry] = useState<CostEntry>({ kind: 'amount_spent', text: '' });
    const [symbol, setSymbol] = useState('');
    const cost = investmentCost(holdings, entry.text, entry.kind);
    const amount = costFieldText(entry, inputType, cost);

    // Investment search/dropdown state
    const [investmentSearch, setInvestmentSearch] = useState('');
    const [showInvestmentDropdown, setShowInvestmentDropdown] = useState(false);
    const [selectedExistingInvestment, setSelectedExistingInvestment] = useState<Investment | null>(null);
    const [isNewInvestment, setIsNewInvestment] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // Market search state (for new investments)
    const [marketSearchResults, setMarketSearchResults] = useState<SearchResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [showMarketDropdown, setShowMarketDropdown] = useState(false);
    const [selectedMarketResult, setSelectedMarketResult] = useState<SearchResult | null>(null);
    const marketDropdownRef = useRef<HTMLDivElement>(null);
    const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Trading212 Form State
    const [apiKeyId, setApiKeyId] = useState('');
    const [apiSecretKey, setApiSecretKey] = useState('');
    const [trading212AccountType, setTrading212AccountType] = useState<'isa' | 'gia'>('gia');

    // Get investments for the selected platform
    const platformInvestments = useMemo(() => {
        if (!platformsData || !platform || isNewPlatform) return [];
        const found = platformsData.find(p => p.name === platform);
        return found?.investments || [];
    }, [platformsData, platform, isNewPlatform]);

    // Filtered investments based on search
    const filteredInvestments = useMemo(() => {
        if (!investmentSearch.trim()) return platformInvestments;
        const query = investmentSearch.toLowerCase();
        return platformInvestments.filter(inv =>
            inv.name.toLowerCase().includes(query) ||
            (inv.symbol && inv.symbol.toLowerCase().includes(query))
        );
    }, [platformInvestments, investmentSearch]);

    // Close dropdown when clicking outside
    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setShowInvestmentDropdown(false);
            }
            if (marketDropdownRef.current && !marketDropdownRef.current.contains(e.target as Node)) {
                setShowMarketDropdown(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Reset investment selection when platform changes
    useEffect(() => {
        setSelectedExistingInvestment(null);
        setIsNewInvestment(false);
        setInvestmentSearch('');
        setName('');
        setSymbol('');
        setSelectedMarketResult(null);
        setMarketSearchResults([]);
        setShowMarketDropdown(false);
    }, [platform, isNewPlatform]);

    // Debounced market search when typing a new investment name
    const performMarketSearch = useCallback((query: string) => {
        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }

        if (!query || query.trim().length < 2) {
            setMarketSearchResults([]);
            setIsSearching(false);
            setShowMarketDropdown(false);
            return;
        }

        setIsSearching(true);
        searchTimeoutRef.current = setTimeout(async () => {
            try {
                const results = await api.searchInvestments(query.trim(), 12);
                setMarketSearchResults(results);
                setShowMarketDropdown(results.length > 0);
            } catch (err) {
                console.error('Market search failed:', err);
                setMarketSearchResults([]);
            } finally {
                setIsSearching(false);
            }
        }, 300);
    }, []);

    // Cleanup search timeout on unmount
    useEffect(() => {
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, []);

    // Handle selecting a market search result
    const handleSelectMarketResult = (result: SearchResult) => {
        setSelectedMarketResult(result);
        setName(result.name);
        setSymbol(result.symbol);
        setShowMarketDropdown(false);
        setMarketSearchResults([]);
    };

    // Type badge colors
    const getTypeBadge = (type: string) => {
        switch (type) {
            case 'stock': return { label: 'Stock', color: 'text-emerald-400 bg-emerald-400/10' };
            case 'etf': return { label: 'ETF', color: 'text-blue-400 bg-blue-400/10' };
            case 'crypto': return { label: 'Crypto', color: 'text-yellow-400 bg-yellow-400/10' };
            case 'fund': return { label: 'Fund', color: 'text-purple-400 bg-purple-400/10' };
            case 'index': return { label: 'Index', color: 'text-orange-400 bg-orange-400/10' };
            default: return { label: type, color: 'text-slate-400 bg-slate-400/10' };
        }
    };

    const handleSelectExistingInvestment = (inv: Investment) => {
        setSelectedExistingInvestment(inv);
        setIsNewInvestment(false);
        setName(inv.name);
        setSymbol(inv.symbol || '');
        setInvestmentSearch(inv.name);
        setShowInvestmentDropdown(false);
    };

    const handleSelectNewInvestment = () => {
        setSelectedExistingInvestment(null);
        setIsNewInvestment(true);
        setName('');
        setSymbol('');
        setInvestmentSearch('');
        setShowInvestmentDropdown(false);
        setSelectedMarketResult(null);
        setMarketSearchResults([]);
        // Focus the input after state update
        setTimeout(() => inputRef.current?.focus(), 50);
    };

    const handleClose = () => {
        onClose();
        // Reset view after animation
        setTimeout(() => {
            setView('selection');
            setPlannedPurchase(null);
            setPurchaseError('');
            setSelectedExistingInvestment(null);
            setIsNewInvestment(false);
            setInvestmentSearch('');
            setSelectedMarketResult(null);
            setMarketSearchResults([]);
            setShowMarketDropdown(false);
            setApiKeyId('');
            setApiSecretKey('');
            setTrading212AccountType('gia');
        }, 300);
    };

    const startPlannedPurchase = (choice: PlanChoice) => {
        const existing = platformsData?.find((account) => account.name === choice.platform)?.investments
            .find((investment) => investment.symbol?.toUpperCase() === choice.instrument.symbol.toUpperCase());
        setSelectedExistingInvestment(existing ?? null);
        setPlannedPurchase({ ...choice, entryKey: crypto.randomUUID() });
        setHoldings('');
        setEntry({ kind: 'amount_spent', text: '' });
        setInputType('amount_spent');
        setPurchaseError('');
        setView('manual');
    };

    const handleManualSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitLock.current) return;
        submitLock.current = true;
        setPurchaseError('');
        setIsLoading(true);

        try {
            const finalPlatform = (plannedPurchase?.platform ?? (isNewPlatform ? newPlatformName : platform)).trim();
            if (!finalPlatform || !cost) {
                setPurchaseError('Choose a platform and enter positive units and either an average price or total paid.');
                return;
            }

            if (plannedPurchase) {
                await api.recordPlannedPurchase({
                    entry_key: plannedPurchase.entryKey,
                    platform: finalPlatform,
                    symbol: plannedPurchase.instrument.symbol,
                    holdings: cost.holdings,
                    amount_spent: cost.amount_spent,
                });
            } else {
                const investmentName = (selectedExistingInvestment?.name ?? name).trim();
                if (!investmentName) {
                    setPurchaseError('Choose or name the investment.');
                    return;
                }
                await api.addInvestment({
                    platform: finalPlatform,
                    name: investmentName,
                    ...cost,
                    symbol: symbol.trim() || undefined,
                    // A new position starts at cost in GBP until the first quote.
                    current_price: cost.average_buy_price,
                });
            }

            onSave();
            handleClose();
            // Reset form
            setName('');
            setHoldings('');
            setEntry({ kind: 'amount_spent', text: '' });
            setInputType('amount_spent');
            setSymbol('');
            setSelectedExistingInvestment(null);
            setIsNewInvestment(false);
            setInvestmentSearch('');
            setSelectedMarketResult(null);
            setMarketSearchResults([]);
            setShowMarketDropdown(false);
        } catch (err) {
            console.error(err);
            setPurchaseError(plannedPurchase
                ? 'Couldn’t confirm the purchase. Retry this entry or check your holdings before starting another.'
                : 'Couldn’t confirm the save. Check your holdings before retrying.');
        } finally {
            submitLock.current = false;
            setIsLoading(false);
        }
    };

    const handleT212Submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);

        try {
            const result = await api.importTrading212(
                apiKeyId,
                apiSecretKey,
                trading212AccountType,
            );
            const cashMessage = result.cash_balance != null
                ? ` Cash: £${result.cash_balance.toFixed(2)}.`
                : '';
            alert(`${result.platform || 'Trading 212'} connected successfully.${cashMessage}`);
            onSave();
            handleClose();
        } catch (err: unknown) {
            console.error(err);
            alert('Failed to connect. Please REVOKE your current key in Trading212 and GENERATE A NEW ONE. Ensure "Account Data" and "Portfolio" are checked.');
        } finally {
            setIsLoading(false);
        }
    };

    const hasPlatformInvestments = platformInvestments.length > 0;
    const showSearchableDropdown = !isNewPlatform && platform && hasPlatformInvestments && !isNewInvestment;

    return (
        <Transition appear show={isOpen} as={Fragment}>
            <Dialog as="div" className="relative z-50" onClose={() => { if (!isLoading) handleClose(); }}>
                <Transition.Child
                    as={Fragment}
                    enter="ease-out duration-300"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ease-in duration-200"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-black/80" />
                </Transition.Child>

                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center p-4">
                        <Transition.Child
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <Dialog.Panel className="w-full max-w-lg transform overflow-hidden rounded-2xl bg-slate-900 border border-slate-800 p-6 text-left align-middle shadow-xl transition-all">
                                <Dialog.Title as="div" className="flex justify-between items-center mb-6">
                                    <h3 className="text-xl font-bold text-white">
                                        {view === 'selection' && 'Add Investment'}
                                        {view === 'manual' && (plannedPurchase ? 'Record purchase' : 'Add Manual Investment')}
                                        {view === 'plan' && 'From your plan'}
                                        {view === 'trading212' && 'Connect Trading 212'}
                                    </h3>
                                    {view !== 'selection' && (
                                        <button
                                            disabled={isLoading}
                                            onClick={() => {
                                                setPurchaseError('');
                                                setView(plannedPurchase ? 'plan' : 'selection');
                                                if (plannedPurchase) setSelectedExistingInvestment(null);
                                                setPlannedPurchase(null);
                                            }}
                                            className="text-slate-400 hover:text-white text-sm"
                                        >
                                            Back
                                        </button>
                                    )}
                                </Dialog.Title>

                                {view === 'selection' && (
                                    <div className="space-y-4">
                                        <p className="text-slate-400 text-sm mb-6">Choose how you&apos;d like to add investments:</p>

                                        <button type="button" onClick={() => setView('plan')}
                                            className="w-full rounded-xl border border-slate-700 p-4 text-left transition-colors hover:border-blue-500 hover:bg-slate-800">
                                            <span className="block font-medium text-white">From your plan</span>
                                            <span className="mt-1 block text-sm text-slate-400">Record a purchase using an investment you linked in your Finance plan</span>
                                        </button>

                                        <button
                                            onClick={() => setView('manual')}
                                            className="w-full group relative flex items-center p-4 border border-blue-500 rounded-xl hover:bg-slate-800 transition-colors text-left"
                                        >
                                            <div className="flex-shrink-0 h-10 w-10 flex items-center justify-center rounded-lg bg-blue-500/10 text-blue-500">
                                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                                </svg>
                                            </div>
                                            <div className="ml-4 flex-1">
                                                <h4 className="text-base font-medium text-white group-hover:text-blue-400 transition-colors">Add Manual Investment</h4>
                                                <p className="text-sm text-slate-400 mt-1">Manually enter investment details for any platform</p>
                                            </div>
                                            <div className="ml-2 text-slate-500">
                                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                </svg>
                                            </div>
                                        </button>

                                        <button
                                            onClick={() => setView('trading212')}
                                            className="w-full group relative flex items-center p-4 border border-slate-700 rounded-xl hover:border-green-500 hover:bg-slate-800 transition-all text-left"
                                        >
                                            <div className="flex-shrink-0 h-10 w-10 flex items-center justify-center rounded-lg bg-green-500/10 text-green-500">
                                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                                                </svg>
                                            </div>
                                            <div className="ml-4 flex-1">
                                                <h4 className="text-base font-medium text-white group-hover:text-green-400 transition-colors">Connect to Trading 212</h4>
                                                <p className="text-sm text-slate-400 mt-1">Automatically sync your Trading 212 portfolio</p>
                                            </div>
                                            <div className="ml-2 text-slate-500">
                                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                </svg>
                                            </div>
                                        </button>

                                        <div className="flex justify-end mt-6">
                                            <button
                                                type="button"
                                                onClick={handleClose}
                                                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {view === 'plan' && (
                                    <div className="space-y-3">
                                        {plan.isPending ? <p role="status" className="text-sm text-slate-400">Loading Finance plan…</p>
                                            : plan.isError ? <p className="text-sm text-slate-400">
                                                Couldn’t load the Finance plan. <button type="button" className="underline" onClick={() => void plan.refetch()}>Try again</button>
                                            </p> : plannedChoices.length === 0 ? <p className="text-sm text-slate-400">
                                                Use Find investment in your <Link href="/tracker/plan" className="text-blue-400 underline">Finance plan</Link> to link a fund on a Portfolio account.
                                            </p> : <>
                                                <p className="text-sm text-slate-400">Choose an investment you’ve already bought.</p>
                                                <ul className="max-h-80 space-y-2 overflow-y-auto">
                                                    {plannedChoices.map((choice, index) => <li key={index}>
                                                        <button type="button" onClick={() => startPlannedPurchase(choice)}
                                                            className="w-full rounded-lg border border-slate-700 px-3 py-2 text-left text-sm hover:bg-slate-800">
                                                            <span className="block font-medium text-white">{choice.name}</span>
                                                            <span className="block text-slate-400">
                                                                {choice.platform} · {choice.instrument.isin ?? choice.instrument.symbol} · {gbp.format(choice.amount_pence / 100)}/month planned
                                                            </span>
                                                        </button>
                                                    </li>)}
                                                </ul>
                                            </>}
                                    </div>
                                )}

                                {view === 'manual' && (
                                    <form onSubmit={handleManualSubmit} className="space-y-4">
                                        {plannedPurchase ? <div className="space-y-1 rounded-lg border border-slate-800 bg-slate-950 p-3">
                                            <p className="font-medium text-white">{plannedPurchase.name}</p>
                                            <p className="text-sm text-slate-400">
                                                {plannedPurchase.platform} · {plannedPurchase.instrument.isin ?? plannedPurchase.instrument.symbol}
                                            </p>
                                            <p className="pt-1 text-xs text-slate-400">Enter the units and cost from your purchase confirmation. Your monthly plan stays in place.</p>
                                        </div> : <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-xs font-medium text-slate-400 mb-1">Platform</label>
                                                <select
                                                    value={isNewPlatform ? 'new' : platform}
                                                    onChange={(e) => {
                                                        if (e.target.value === 'new') {
                                                            setIsNewPlatform(true);
                                                        } else {
                                                            setIsNewPlatform(false);
                                                            setPlatform(e.target.value);
                                                        }
                                                    }}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                >
                                                    <option value="" disabled>Select Platform</option>
                                                    {existingPlatforms.map(p => (
                                                        <option key={p} value={p}>{p}</option>
                                                    ))}
                                                    <option value="new">+ Add New Platform</option>
                                                </select>
                                            </div>
                                            {isNewPlatform && (
                                                <div>
                                                    <label className="block text-xs font-medium text-slate-400 mb-1">New Platform Name</label>
                                                    <input
                                                        type="text"
                                                        value={newPlatformName}
                                                        onChange={(e) => setNewPlatformName(e.target.value)}
                                                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                        placeholder="e.g. Coinbase"
                                                        required
                                                    />
                                                </div>
                                            )}

                                            {/* Investment Name - Searchable Dropdown or Free Text */}
                                            <div className={isNewPlatform ? "col-span-2" : ""} ref={dropdownRef}>
                                                <label className="block text-xs font-medium text-slate-400 mb-1">
                                                    Investment Name
                                                </label>

                                                {showSearchableDropdown ? (
                                                    /* Searchable dropdown for existing platform */
                                                    <div className="relative">
                                                        <div className="relative">
                                                            <input
                                                                type="text"
                                                                value={investmentSearch}
                                                                onChange={(e) => {
                                                                    setInvestmentSearch(e.target.value);
                                                                    setShowInvestmentDropdown(true);
                                                                    if (selectedExistingInvestment) {
                                                                        setSelectedExistingInvestment(null);
                                                                    }
                                                                }}
                                                                onFocus={() => setShowInvestmentDropdown(true)}
                                                                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 pr-8 text-white text-sm focus:outline-none focus:border-blue-500"
                                                                placeholder="Search investments..."
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowInvestmentDropdown(!showInvestmentDropdown)}
                                                                className="absolute inset-y-0 right-0 flex items-center pr-2 text-slate-500 hover:text-slate-300"
                                                            >
                                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                                                </svg>
                                                            </button>
                                                        </div>

                                                        {showInvestmentDropdown && (
                                                            <div className="absolute z-50 w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg shadow-xl max-h-52 overflow-y-auto">
                                                                {/* New investment option */}
                                                                <button
                                                                    type="button"
                                                                    onClick={handleSelectNewInvestment}
                                                                    className="w-full px-3 py-2.5 text-left flex items-center gap-2 hover:bg-slate-800 border-b border-slate-800 transition-colors"
                                                                >
                                                                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 text-xs font-bold flex-shrink-0">+</span>
                                                                    <span className="text-sm text-blue-400 font-medium">Add New Investment</span>
                                                                </button>

                                                                {/* Existing investments */}
                                                                {filteredInvestments.length > 0 ? (
                                                                    filteredInvestments.map(inv => (
                                                                        <button
                                                                            key={inv.id}
                                                                            type="button"
                                                                            onClick={() => handleSelectExistingInvestment(inv)}
                                                                            className={`w-full px-3 py-2.5 text-left hover:bg-slate-800 transition-colors ${selectedExistingInvestment?.id === inv.id ? 'bg-slate-800 border-l-2 border-blue-500' : ''
                                                                                }`}
                                                                        >
                                                                            <div className="flex items-center justify-between">
                                                                                <div className="min-w-0">
                                                                                    <p className="text-sm text-white truncate">{inv.name}</p>
                                                                                    <p className="text-[11px] text-slate-500">
                                                                                        {inv.symbol && <span className="text-slate-400 font-mono">{inv.symbol}</span>}
                                                                                        {inv.symbol && ' · '}
                                                                                        {inv.holdings.toFixed(2)} shares · £{inv.amount_spent.toFixed(2)} invested
                                                                                    </p>
                                                                                </div>
                                                                                <div className="text-right flex-shrink-0 ml-2">
                                                                                    <p className="text-xs text-slate-400">£{(inv.holdings * inv.current_price).toFixed(2)}</p>
                                                                                </div>
                                                                            </div>
                                                                        </button>
                                                                    ))
                                                                ) : (
                                                                    <div className="px-3 py-3 text-center text-xs text-slate-500">
                                                                        No matching investments found
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}

                                                        {/* Selected existing investment badge */}
                                                        {selectedExistingInvestment && (
                                                            <div className="mt-2 flex items-center gap-2 px-2.5 py-1.5 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                                                                <svg className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                                                </svg>
                                                                <span className="text-[11px] text-blue-300">
                                                                    Adding to existing · {selectedExistingInvestment.holdings.toFixed(2)} shares @ avg £{selectedExistingInvestment.average_buy_price.toFixed(2)}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    /* New investment input with market search autocomplete */
                                                    <div className="relative" ref={marketDropdownRef}>
                                                        <div className="relative">
                                                            <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                                            </svg>
                                                            <input
                                                                ref={inputRef}
                                                                type="text"
                                                                value={name}
                                                                onChange={(e) => {
                                                                    const val = e.target.value;
                                                                    setName(val);
                                                                    setSelectedMarketResult(null);
                                                                    performMarketSearch(val);
                                                                }}
                                                                onFocus={() => {
                                                                    if (marketSearchResults.length > 0) {
                                                                        setShowMarketDropdown(true);
                                                                    }
                                                                }}
                                                                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                                placeholder="Search stocks, ETFs, crypto..."
                                                                required={!selectedExistingInvestment}
                                                                autoComplete="off"
                                                            />
                                                            {isSearching && (
                                                                <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                                                                    <div className="w-3.5 h-3.5 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Market search results dropdown */}
                                                        {showMarketDropdown && marketSearchResults.length > 0 && (
                                                            <div className="absolute z-50 w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg shadow-xl max-h-52 overflow-y-auto">
                                                                {marketSearchResults.map((result, idx) => {
                                                                    const badge = getTypeBadge(result.type);
                                                                    return (
                                                                        <button
                                                                            key={`${result.symbol}-${idx}`}
                                                                            type="button"
                                                                            onClick={() => handleSelectMarketResult(result)}
                                                                            className="w-full px-3 py-2.5 text-left hover:bg-slate-800 transition-colors border-b border-slate-800/50 last:border-0"
                                                                        >
                                                                            <div className="flex items-center justify-between gap-2">
                                                                                <div className="min-w-0 flex-1">
                                                                                    <div className="flex items-center gap-2">
                                                                                        <span className="text-sm text-white font-medium truncate">{result.name}</span>
                                                                                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${badge.color}`}>
                                                                                            {badge.label}
                                                                                        </span>
                                                                                    </div>
                                                                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                                                                        <span className="text-slate-400 font-mono">{result.symbol}</span>
                                                                                        {result.exchange && <> · {result.exchange}</>}
                                                                                    </p>
                                                                                </div>
                                                                            </div>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        {/* Selected market result badge */}
                                                        {selectedMarketResult && (
                                                            <div className="mt-2 flex items-center gap-2 px-2.5 py-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg">
                                                                <svg className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                                                </svg>
                                                                <span className="text-[11px] text-emerald-300">
                                                                    Matched: {selectedMarketResult.symbol} · {selectedMarketResult.exchange} · Live price tracking enabled
                                                                </span>
                                                            </div>
                                                        )}

                                                        {/* Back to existing investments link */}
                                                        {isNewInvestment && hasPlatformInvestments && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setIsNewInvestment(false);
                                                                    setInvestmentSearch('');
                                                                    setName('');
                                                                    setSelectedMarketResult(null);
                                                                    setMarketSearchResults([]);
                                                                    setShowMarketDropdown(false);
                                                                }}
                                                                className="mt-1 text-[11px] text-blue-400 hover:text-blue-300 transition-colors"
                                                            >
                                                                ← Back to existing investments
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>}

                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label htmlFor="purchase-quantity" className="block text-xs font-medium text-slate-400 mb-1">
                                                    {plannedPurchase ? 'Units received' : selectedExistingInvestment ? 'New Shares to Add' : 'Holdings (Quantity)'}
                                                </label>
                                                <input
                                                    id="purchase-quantity"
                                                    type="text"
                                                    inputMode="decimal"
                                                    disabled={isLoading}
                                                    value={holdings}
                                                    onChange={(e) => {
                                                        // When quantity changes, keep the visible price or total fixed.
                                                        if (inputType !== entry.kind) setEntry({ kind: inputType, text: amount });
                                                        setHoldings(e.target.value);
                                                    }}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                    placeholder="e.g. 15.5"
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-medium text-slate-400 mb-1">Input Type</label>
                                                <select
                                                    value={inputType}
                                                    disabled={isLoading}
                                                    onChange={(e) => setInputType(e.target.value as CostInput)}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                >
                                                    <option value="amount_spent">Total Amount Spent</option>
                                                    <option value="avg_price">Avg Buy Price</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div>
                                            <label htmlFor="purchase-cost" className="block text-xs font-medium text-slate-400 mb-1">
                                                {inputType === 'amount_spent' ? 'Total Amount Spent (£)' : 'Average Buy Price (£ or p)'}
                                            </label>
                                            <input
                                                id="purchase-cost"
                                                type="text"
                                                inputMode="decimal"
                                                disabled={isLoading}
                                                value={amount}
                                                onChange={(e) => setEntry({ kind: inputType, text: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                placeholder="0.00"
                                                required
                                            />
                                        </div>

                                        {/* Preview of updated totals when adding to existing */}
                                        {selectedExistingInvestment && cost && (
                                            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5">
                                                <p className="text-[11px] text-slate-500 font-medium uppercase tracking-wider">After this transaction</p>
                                                {(() => {
                                                    const totalHoldings = selectedExistingInvestment.holdings + cost.holdings;
                                                    const totalSpent = holdingCost(selectedExistingInvestment) + cost.amount_spent;
                                                    const newAvgPrice = totalHoldings > 0 ? totalSpent / totalHoldings : 0;
                                                    return (
                                                        <div className="grid grid-cols-3 gap-2 text-center">
                                                            <div>
                                                                <p className="text-[10px] text-slate-500">Total Shares</p>
                                                                <p className="text-sm text-white font-medium">{totalHoldings.toFixed(4)}</p>
                                                            </div>
                                                            <div>
                                                                <p className="text-[10px] text-slate-500">Total Spent</p>
                                                                <p className="text-sm text-white font-medium">£{totalSpent.toFixed(2)}</p>
                                                            </div>
                                                            <div>
                                                                <p className="text-[10px] text-slate-500">Avg Buy Price</p>
                                                                <p className="text-sm text-emerald-400 font-medium">£{newAvgPrice.toFixed(4)}</p>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        )}

                                        {!plannedPurchase && <div>
                                            <label className="block text-xs font-medium text-slate-400 mb-1">Symbol (Optional)</label>
                                            <input
                                                type="text"
                                                value={symbol}
                                                onChange={(e) => setSymbol(e.target.value)}
                                                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                                                placeholder="e.g. TSLA, BTC-USD"
                                                disabled={!!selectedExistingInvestment?.symbol || !!selectedMarketResult}
                                            />
                                            <p className="text-[10px] text-slate-500 mt-1">
                                                {selectedExistingInvestment?.symbol
                                                    ? 'Symbol inherited from existing investment'
                                                    : selectedMarketResult
                                                    ? 'Symbol auto-filled from search'
                                                    : 'Required for live price updates'}
                                            </p>
                                        </div>}

                                        {purchaseError && <p role="alert" className="text-sm text-rose-300">{purchaseError}</p>}
                                        <div className="flex justify-end gap-3 mt-6">
                                            <button
                                                type="button"
                                                onClick={handleClose}
                                                disabled={isLoading}
                                                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={isLoading || (!plannedPurchase && !name && !selectedExistingInvestment)}
                                                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors disabled:opacity-50"
                                            >
                                                {isLoading ? 'Saving...' : plannedPurchase ? 'Record purchase' : selectedExistingInvestment ? 'Add to Investment' : 'Save'}
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {view === 'trading212' && (
                                    <form onSubmit={handleT212Submit} className="space-y-6">
                                        <div>
                                            <label className="block text-xs font-medium text-slate-400 mb-2">Account to connect</label>
                                            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1 border border-slate-800">
                                                <button
                                                    type="button"
                                                    onClick={() => setTrading212AccountType('gia')}
                                                    className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${trading212AccountType === 'gia' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
                                                >
                                                    General Invest
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setTrading212AccountType('isa')}
                                                    className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${trading212AccountType === 'isa' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                                                >
                                                    Stocks ISA
                                                </button>
                                            </div>
                                        </div>

                                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 mb-4 space-y-3">
                                            <h4 className="text-sm font-semibold text-white">How to connect:</h4>
                                            <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300">
                                                <li>Open Trading 212 and switch to your <strong>{trading212AccountType === 'gia' ? 'General Invest' : 'Stocks ISA'}</strong> account</li>
                                                <li>Go to <strong>Settings</strong> → <strong>API (Beta)</strong></li>
                                                <li>Click <strong>Generate API key</strong></li>
                                                <li>Enable read-only access for:
                                                    <ul className="list-disc list-inside ml-4 mt-1 text-slate-400">
                                                        <li>Account Data</li>
                                                        <li>Portfolio</li>
                                                    </ul>
                                                </li>
                                                <li>Copy the new API Key ID and Secret below</li>
                                            </ol>
                                        </div>

                                        <div className="space-y-4">
                                            <div>
                                                <label className="block text-xs font-medium text-slate-400 mb-1">API Key ID</label>
                                                <input
                                                    type="text"
                                                    value={apiKeyId}
                                                    onChange={(e) => setApiKeyId(e.target.value)}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-green-500"
                                                    placeholder="Enter your API Key ID"
                                                    required
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-medium text-slate-400 mb-1">Secret Key</label>
                                                <input
                                                    type="password"
                                                    value={apiSecretKey}
                                                    onChange={(e) => setApiSecretKey(e.target.value)}
                                                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-green-500"
                                                    placeholder="Enter your Secret Key"
                                                    required
                                                />
                                                <p className="text-[10px] text-slate-500 mt-1">The secret is encrypted and stored only by your backend.</p>
                                            </div>
                                        </div>

                                        <div className="flex justify-end gap-3 mt-6">
                                            <button
                                                type="button"
                                                onClick={handleClose}
                                                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={isLoading}
                                                className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-500 transition-colors disabled:opacity-50"
                                            >
                                                {isLoading ? 'Connecting...' : `Connect ${trading212AccountType === 'gia' ? 'GIA' : 'ISA'} & Sync`}
                                            </button>
                                        </div>
                                    </form>
                                )}
                            </Dialog.Panel>
                        </Transition.Child>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
