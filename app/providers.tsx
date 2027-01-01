'use client';

import { QueryClient, QueryClientProvider, HydrationBoundary, type DehydratedState } from '@tanstack/react-query';
import { useState, useEffect, useSyncExternalStore } from 'react';

const subscribe = () => () => {};
const clientRender = () => false;
const serverRender = () => true;

// Apply the server snapshot only on the initial document. Back/forward can
// replay the initial route tree after a save evicts the old summary.
export function InitialData({state, children}: {state: DehydratedState; children: React.ReactNode}) {
    const hydrating = useSyncExternalStore(subscribe, clientRender, serverRender);
    return <HydrationBoundary state={hydrating ? state : undefined}>{children}</HydrationBoundary>;
}

export default function Providers({ children, expires }: { children: React.ReactNode; expires: number | null }) {
    const [queryClient] = useState(() => new QueryClient({
        defaultOptions: {
            queries: {
                // An edit on another page can change this page's totals.
                staleTime: 0,
                // Refetch on window focus ensures data is current when user returns
                refetchOnWindowFocus: true,
                // Auto-refresh every 15 minutes (in milliseconds)
                refetchInterval: 15 * 60 * 1000,
            },
        },
    }));

    // Prepared routes can render without another request. Expire the tab's
    // memory with the signed session even after the phone has been asleep.
    useEffect(() => {
        const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('worth-session');
        if (expires === null) {
            if (location.pathname === '/sign-in') channel?.postMessage('signed-out');
            channel?.close();
            return;
        }
        let timer: number;
        function endSession() {
            clearTimeout(timer);
            queryClient.clear();
            document.body.hidden = true;
            window.location.replace('/sign-in');
        }
        function check() {
            clearTimeout(timer);
            const left = expires! - Date.now();
            if (left <= 0) return endSession();
            timer = window.setTimeout(check, Math.min(left, 86_400_000));
        }
        function restored(event: PageTransitionEvent) {
            if (event.persisted) window.location.reload();
        }
        if (channel) channel.onmessage = e => { if (e.data === 'signed-out') endSession(); };
        check();
        window.addEventListener('pageshow', restored);
        document.addEventListener('visibilitychange', check);
        return () => {
            clearTimeout(timer);
            channel?.close();
            window.removeEventListener('pageshow', restored);
            document.removeEventListener('visibilitychange', check);
        };
    }, [expires, queryClient]);

    return (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    );
}
