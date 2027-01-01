import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, type Investment, type MonthlyTrackerData } from '@/lib/apiClient';
import type { BankState } from '@/lib/banks';
import type { Movement } from '@/lib/trackerActions';
import { DEFAULT_RANGE } from '@/lib/worth';

export { refreshAfterEdit } from './queryRefresh';

type Totals = { total_value: number; total_invested: number; total_pl: number; total_pl_percent: number };
type Platform = Totals & { name: string; color: string; cash_balance: number; investments: Investment[] };
type Portfolio = Totals & { platforms: Platform[] };
export type ActivityRow = {
    id: number | string; kind: 'pay' | Movement; day: string; amount: number; note?: string | null;
    origin?: string | null; destination?: string | null; editable: boolean;
};

// A single query per resource across page renders, native tab switches and
// background preparation. Never persist these values outside the current tab.
function read<T>(key: string, queryFn: () => Promise<T>, staleTime = 15_000) {
    return queryOptions({queryKey: [key], queryFn, staleTime});
}
export const portfolio = read('portfolio', () => api.fetch<Portfolio>('/holdings/portfolio'), 5_000);
export const banks = queryOptions({
    queryKey: ['banks'], queryFn: ({signal}) => api.fetch<BankState>('/banks', {signal}), staleTime: 5_000,
});
export const summary = read('dashboardSummary', () => api.getDashboardSummary(), 3_000);
export const goals = read('goals', () => api.getGoals());
export const plan = read('financePlan', () => api.getFinancePlan());
export const activity = read('worthActivity', () => api.fetch<ActivityRow[]>('/cashflow/activity'));
export const income = read('worthIncome', () => api.getIncomeData());
export const tracker = read('monthlyTracker', async (): Promise<MonthlyTrackerData[]> => {
    const result = await api.getMonthlyTracker();
    const rows = result && typeof result === 'object' && 'data' in result ? result.data : result;
    if (!Array.isArray(rows)) throw new Error('Incomplete tracker data');
    return rows;
});
export const historyQuery = (range: string) => queryOptions({
    queryKey: ['chart', range], queryFn: () => api.getGraphData(range), staleTime: 3_000,
});

// Start secondary reads in parallel with the main Tracker queries, even on
// direct visits. The child components join the same requests when they mount.
export function prepareActivity(client: QueryClient) {
    return Promise.all([client.prefetchQuery(activity), client.prefetchQuery(income), client.prefetchQuery(banks)]);
}

// Two workers drain this list once, after the current page has rendered.
// A click can bypass the queue. React Query joins any read already underway.
export function initialReads(client: QueryClient, path: string) {
    const reads = [
        () => client.prefetchQuery({...portfolio, retry: false}),
        () => client.prefetchQuery({...banks, retry: false}),
        () => client.prefetchQuery({...tracker, retry: false}),
        () => client.prefetchQuery({...activity, retry: false}),
        () => client.prefetchQuery({...income, retry: false}),
        () => client.prefetchQuery({...plan, retry: false}),
    ];
    if (path !== '/') {
        reads.unshift(() => client.prefetchQuery({...summary, retry: false}));
        reads.push(() => client.prefetchQuery({...goals, retry: false}),
            () => client.prefetchQuery({...historyQuery(DEFAULT_RANGE), retry: false}));
    }
    return reads;
}

// Start the requested data at the tap, in parallel with any missing route
// chunks. For a warm page these calls just reuse current or in-flight data.
export function prepareDestination(client: QueryClient, path: string) {
    switch (path) {
        case '/portfolio':
            void client.prefetchQuery(portfolio);
            void client.prefetchQuery(banks);
            break;
        case '/tracker':
            void client.prefetchQuery(tracker);
            void client.prefetchQuery(portfolio);
            void client.prefetchQuery(summary);
            void prepareActivity(client);
            break;
        case '/cash':
            void client.prefetchQuery(banks);
            break;
        case '/goals':
            void client.prefetchQuery(goals);
            void client.prefetchQuery(summary);
            break;
        case '/tracker/plan':
            void client.prefetchQuery(plan);
            break;
        case '/':
            void client.prefetchQuery(summary);
            void client.prefetchQuery(historyQuery(DEFAULT_RANGE));
            void client.prefetchQuery(goals);
            break;
    }
}
