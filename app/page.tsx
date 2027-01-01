import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { InitialData } from './providers';
import { dehydrate, QueryClient } from '@tanstack/react-query';
import Dashboard from '@/components/dashboard/Dashboard';
import { DEFAULT_RANGE } from '@/lib/worth';
import { sessionCookie, usesLocalAccess, validWebSession } from '@/lib/webAccess';
import type { HistoricalDataPoint, NetWorthDashboardSummary } from '@/lib/apiClient';

// Start the two critical reads during the original page request. Never share a
// QueryClient between requests, put owner data in a public cache or follow an
// upstream redirect with credentials. The browser can retry either missing read.
async function preloadDashboard() {
    const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
    const local = usesLocalAccess();
    const base = process.env.FINANCE_API_BASE_URL ?? (local ? 'http://127.0.0.1:8000' : undefined);
    const key = process.env.PERSONAL_API_TOKEN ?? (local ? 'dev-token-123' : undefined);
    if (!base || !key) return dehydrate(client);
    async function read<T>(path: string): Promise<T> {
        const result = await fetch(base!.replace(/\/+$/, '') + path, {
            headers:{Authorization:'Bearer ' + key}, redirect:'error', cache:'no-store',
            signal:AbortSignal.timeout(1200),
        });
        if (!result.ok) throw new Error('Dashboard data unavailable');
        return result.json();
    }

    const summary = client.prefetchQuery({
        queryKey:['dashboardSummary'],
        queryFn:async () => {
            const data = await read<NetWorthDashboardSummary>('/net-worth/dashboard-summary');
            if (!Number.isFinite(data?.total_networth) || !Array.isArray(data?.platforms)) {
                throw new Error('Incomplete dashboard summary');
            }
            return data;
        },
    });
    const chart = client.prefetchQuery({
        queryKey:['chart', DEFAULT_RANGE],
        queryFn:async () => {
            const data = await read<HistoricalDataPoint[]>('/net-worth/graph-data?period=' + DEFAULT_RANGE);
            // Omit hundreds of redundant account breakdowns from the startup HTML.
            return data.map(({date,value}) => ({date,value}));
        },
    });
    // History is secondary. Give it a short grace period if balances finish first.
    await summary;
    await Promise.race([chart, new Promise(resolve => setTimeout(resolve, 115))]);
    return dehydrate(client);
}

export default async function Home() {
    const jar = await cookies();
    if (!validWebSession(jar.get(sessionCookie)?.value)) redirect('/sign-in');
    // Real document loads still get private server-rendered figures. A client
    // navigation already has the QueryClient and should only fetch the shell.
    // Never package a balance into Next's reusable navigation prefetch.
    const request = await headers();
    const destination = request.get('sec-fetch-dest');
    const documentLoad = destination ? destination === 'document' : request.get('accept')?.includes('text/html');
    if (!documentLoad) {
        return <Dashboard initiallyHidden={jar.get('worth-mask')?.value === '1'}/>;
    }
    return (
        <InitialData state={await preloadDashboard()}>
            <Dashboard initiallyHidden={jar.get('worth-mask')?.value === '1'}/>
        </InitialData>
    );
}
