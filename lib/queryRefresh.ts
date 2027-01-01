import type { QueryClient, QueryFilters } from '@tanstack/react-query';

// A write can race a prefetch for a different tab. Discard inactive copies
// (including in-flight reads) so the next mount never paints pre-edit totals.
export function refreshAfterEdit(client: QueryClient, filters: QueryFilters = {}) {
    void client.cancelQueries(filters);
    client.removeQueries({...filters, type: 'inactive'});
    return client.invalidateQueries(filters);
}
