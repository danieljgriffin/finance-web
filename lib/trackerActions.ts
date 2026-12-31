export type Task = 'pay' | 'invest' | 'move';
export type Movement = 'contribution' | 'withdrawal' | 'transfer' | 'cash';
export type Route = { origin: string; destination: string };

export function accountRoute(kind: Movement, bank: string, investment: string, other: string): Route {
    switch (kind) {
        case 'contribution': return {origin: bank, destination: investment};
        case 'withdrawal': return {origin: investment, destination: bank};
        case 'transfer': return {origin: investment, destination: other};
        case 'cash': return {origin: bank, destination: other};
    }
}

export function manualBroker(platform?: string | null) {
    return platform === 'InvestEngine ISA' || platform === 'HL Stocks & Shares LISA';
}

// Both inputs are current balances for the whole account. A Tracker amount
// never gets added here. Integer pence keep repeat confirmations stable.
export function cashAmounts(ordinary: string, pending: string) {
    const values = [ordinary, pending].map(v => /^\d{1,11}(?:\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : NaN);
    if (values.some(n => !Number.isSafeInteger(n))) return null;
    const [available, reserved] = values;
    return {total: (available + reserved) / 100, waiting: reserved / 100};
}
