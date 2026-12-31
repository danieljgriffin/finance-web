'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, Investment } from '@/lib/apiClient';
import type { BankState } from '@/lib/banks';
import { splitPortfolio } from './portfolioCash';
import { BankCashSection } from './BankCashSection';
import { InvestmentPlatformCard } from '@/components/investments/InvestmentPlatformCard';
import { InvestmentSummaryCard } from '@/components/investments/InvestmentSummaryCard';
import { EditInvestmentModal } from '@/components/investments/EditInvestmentModal';
import { EditPlatformModal } from '@/components/investments/EditPlatformModal';
import { AddInvestmentModal } from '@/components/investments/AddInvestmentModal';

// 1. Define Backend Response Types
interface PlatformSummary {
    name: string;
    total_value: number;
    total_invested: number;
    total_pl: number;
    total_pl_percent: number;
    cash_balance: number;
    investments: Investment[];
    color: string;
}

interface PortfolioSummary {
    total_value: number;
    total_invested: number;
    total_pl: number;
    total_pl_percent: number;
    platforms: PlatformSummary[];
}

export default function InvestmentsPage() {
    const queryClient = useQueryClient();

    // The bank allocation can load independently without blocking holdings.
    const { data, isLoading: isLoadingHoldings, isError, error, refetch } = useQuery<PortfolioSummary>({
        queryKey: ['portfolio'],
        queryFn: () => api.fetch<PortfolioSummary>('/holdings/portfolio'),
        refetchInterval: 30000,
    });
    const banks = useQuery({
        queryKey: ['banks'],
        queryFn: () => api.fetch<BankState>('/banks'),
        refetchInterval: 30000,
    });

    const loaded = !!data;
    useEffect(() => {
        // Account rows only exist once the snapshot has arrived.
        const fragment = window.location.hash.slice(1);
        if (!loaded || !fragment.startsWith('account-')) return;
        const frame = requestAnimationFrame(() => {
            const card = document.getElementById(fragment);
            card?.scrollIntoView({ block: 'start' });
        });
        return () => cancelAnimationFrame(frame);
    }, [loaded]);

    const refreshValuation = () => {
        void queryClient.invalidateQueries({ queryKey: ['banks'] });
        void queryClient.invalidateQueries({ queryKey: ['financePlanPlatforms'] });
        void queryClient.invalidateQueries({ queryKey: ['portfolio'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] });
    };

    // Mutations
    const updateInvestmentMutation = useMutation({
        mutationFn: ({ id, updates }: { id: number, updates: Partial<Investment> }) => api.updateInvestment(id, updates),
        onSuccess: refreshValuation
    });

    const deleteInvestmentMutation = useMutation({
        mutationFn: (id: number) => api.deleteInvestment(id),
        onSuccess: refreshValuation
    });

    const updateCashMutation = useMutation({
        mutationFn: ({ platform, amount }: { platform: string, amount: number }) => api.updatePlatformCash(platform, amount),
        onSuccess: refreshValuation
    });

    const updatePlatformMutation = useMutation({
        mutationFn: async ({ oldName, newName, newColor }: { oldName: string, newName: string, newColor?: string }) => {
            if (oldName !== newName) await api.renamePlatform(oldName, newName);
            if (newColor) await api.updatePlatformColor(newName, newColor);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['portfolio'] });
        }
    });

    // Modal State
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [selectedInvestment, setSelectedInvestment] = useState<Investment | null>(null);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isPlatformEditModalOpen, setIsPlatformEditModalOpen] = useState(false);
    const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);

    // Handlers
    const handleEdit = (inv: Investment) => {
        setSelectedInvestment(inv);
        setIsEditModalOpen(true);
    };

    const handleDelete = async (id: number) => {
        if (confirm('Are you sure you want to delete this investment?')) {
            deleteInvestmentMutation.mutate(id);
        }
    };

    const handleSaveInvestment = async (id: number, updates: Partial<Investment>) => {
        await updateInvestmentMutation.mutateAsync({ id, updates });
        setIsEditModalOpen(false);
    };

    const handleAddInvestment = () => setIsAddModalOpen(true);

    const handleSaveNewInvestment = () => {
        refreshValuation();
        setIsAddModalOpen(false);
    };

    const handleUpdateCash = async (platform: string, amount: number) => {
        await updateCashMutation.mutateAsync({ platform, amount });
    };

    const handleEditPlatform = (platform: string) => {
        setSelectedPlatform(platform);
        setIsPlatformEditModalOpen(true);
    };

    const handleSavePlatform = async (oldName: string, newName: string, newColor?: string) => {
        await updatePlatformMutation.mutateAsync({ oldName, newName, newColor });
        setIsPlatformEditModalOpen(false);
        setSelectedPlatform(null);
    };

    if (isLoadingHoldings) {
        return (
            <div className="space-y-6">
                <h1 className="text-2xl font-bold text-white mb-6">Investments</h1>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 h-48 animate-pulse mb-8" />
                {[1, 2, 3].map(i => (
                    <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-6 h-32 animate-pulse" />
                ))}
            </div>
        );
    }

    if (isError || !data) {
        return (
            <div className="text-center py-20">
                <h2 className="text-red-500 text-xl font-bold">Error</h2>
                <p className="text-slate-400">{error?.message || "No data available"}</p>
            </div>
        );
    }

    const { brokers, bankCash } = splitPortfolio(data.platforms);
    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-2xl font-bold text-white">Portfolio</h1>
                <button
                    onClick={handleAddInvestment}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    Add Investment
                </button>
            </div>

            <InvestmentSummaryCard
                totalPortfolioValue={data.total_value}
                bankCash={bankCash}
                totalInvested={data.total_invested}
                totalProfit={data.total_pl}
                totalProfitPercent={data.total_pl_percent}
            />

            <div className="space-y-6">
                {brokers.map((platform) => (
                    <InvestmentPlatformCard
                        key={platform.name}
                        platformName={platform.name}
                        investments={platform.investments}
                        totalValue={platform.total_value}
                        platformCash={platform.cash_balance}
                        onEdit={handleEdit}
                        onDelete={handleDelete}
                        onUpdateCash={handleUpdateCash}
                        onEditPlatform={handleEditPlatform}
                    />
                ))}
                <BankCashSection total={bankCash} banks={banks.data} failed={banks.isError}
                    retry={() => { void refetch(); void banks.refetch(); }} />
            </div>

            {/* Modals */}
            <AddInvestmentModal
                isOpen={isAddModalOpen}
                onClose={() => setIsAddModalOpen(false)}
                onSave={handleSaveNewInvestment}
                existingPlatforms={brokers.map(p => p.name)}
                platformsData={brokers.map(p => ({ name: p.name, investments: p.investments }))}
            />

            {isEditModalOpen && selectedInvestment && (
                <EditInvestmentModal
                    investment={selectedInvestment}
                    isOpen={isEditModalOpen}
                    onClose={() => setIsEditModalOpen(false)}
                    onSave={handleSaveInvestment}
                />
            )}

            {selectedPlatform && (
                <EditPlatformModal
                    key={selectedPlatform}
                    platformName={selectedPlatform}
                    isOpen={isPlatformEditModalOpen}
                    onClose={() => {
                        setIsPlatformEditModalOpen(false);
                        setSelectedPlatform(null);
                    }}
                    onSave={handleSavePlatform}
                />
            )}
        </div>
    );
}
