export type Bank = {
    id: string; name: string; balance: number | null; confirmed: string | null; archived: boolean;
    rate: number | null; ends: string | null; monthly: number;
};
export type BankChange = {
    id: string; date: string; kind: 'transfer' | 'switch' | 'add' | 'edit' | 'archive' | 'balances';
    amount: number; from_name: string; to_name: string; accounts: Bank[]; total: number;
};
export type BankState = {
    today: string; revision: number; ready: boolean; mismatch: boolean;
    accounts: Bank[]; total: number; history: BankChange[];
};
export type BankFields = Record<string, string>;
export const activeBanks = (state: BankState) => state.accounts.filter(bank => !bank.archived);
export const bankFields = (state: BankState): BankFields => Object.fromEntries(
    activeBanks(state).map(bank => [bank.id, bank.balance == null ? '' : bank.balance.toFixed(2)])
);

// Parse the actual amount on a bank statement. Keep an unentered balance
// distinct from £0, and reject partial input, scientific notation and rounding.
export function bankPence(raw: string): number | null {
    const text = raw.trim().replace(/^£\s*/, '');
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(text)) return null;
    const [whole, fraction = ''] = text.replaceAll(',', '').split('.');
    const pounds = Number(whole);
    return pounds <= 99999999999 ? pounds * 100 + Number(fraction.padEnd(2, '0')) : null;
}

export function bankPreview(state: BankState, fields: BankFields) {
    const missing: string[] = [];
    const invalid: string[] = [];
    const balances: BankFields = {};
    let entered = 0;
    const banks = activeBanks(state);
    for (const {id} of banks) {
        const value = fields[id]?.trim();
        if (!value) { missing.push(id); continue; }
        const pennies = bankPence(value);
        if (pennies == null) { invalid.push(id); continue; }
        entered += pennies;
        balances[id] = (pennies / 100).toFixed(2);
    }
    const complete = banks.length > 0 && !missing.length && !invalid.length;
    const difference = entered - Math.round(state.total * 100);
    return {balances, entered, difference, missing, invalid, complete,
        needsConfirmation: complete && !state.ready && difference !== 0};
}

// Never silently attach an older edit to a newer revision on a focus refetch.
export function banksChanged(base: BankState, latest: BankState) {
    return base.revision !== latest.revision || Math.round(base.total * 100) !== Math.round(latest.total * 100);
}
