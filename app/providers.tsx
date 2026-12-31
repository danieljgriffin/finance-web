'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

export default function Providers({ children }: { children: React.ReactNode }) {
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

    return (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    );
}
