import type { BankState } from '@/lib/banks';

// The holdings snapshot already includes bank cash. Individual banks only
// explain that total and never change investments, net worth or open profit.
export function splitPortfolio<T extends { name: string; total_value: number }>(platforms: T[]) {
    const brokers: T[] = [];
    let bankCash = 0;
    for (const platform of platforms) {
        if (platform.name.trim().toLowerCase() === 'cash') bankCash += platform.total_value;
        else brokers.push(platform);
    }
    return { brokers, bankCash };
}

const pence = (value: number) => Math.round(value * 100);

// Two independently refreshed reads can span a balance update. Show the
// portfolio total alone until the allocation agrees with the same snapshot.
export function bankBreakdown(total: number, banks: BankState) {
    const mismatch = { status: 'mismatch', accounts: [] } as const;
    if (pence(banks.total) !== pence(total)) return { status: 'changed', accounts: [] } as const;
    if (banks.mismatch || !Array.isArray(banks.accounts)) return mismatch;
    const accounts = banks.accounts.filter(account => !account.archived);
    if (!accounts.length) return mismatch;
    if (!banks.ready) {
        return { status: 'unconfirmed', accounts: accounts.map(({ id, name }) => ({ id, name, balance: null })) } as const;
    }
    let sum = 0;
    for (const bank of accounts) {
        if (bank.balance == null) return mismatch;
        sum += pence(bank.balance);
    }
    if (sum !== pence(total)) return mismatch;
    return { status: 'ready', accounts } as const;
}
