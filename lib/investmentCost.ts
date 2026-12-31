import type { Investment } from './apiClient';

export type CostInput = 'amount_spent' | 'avg_price';
export type CostEntry = { kind: CostInput; text: string };

const decimal = new Intl.NumberFormat('en-GB', { useGrouping: false, maximumSignificantDigits: 17 });

// Keep the original input while switching views. Converting a recurring
// decimal back to pounds must not change the amount the user pasted.
export function costFieldText(entry: CostEntry, field: CostInput, cost: ReturnType<typeof investmentCost>) {
    if (entry.kind === field) return entry.text;
    if (!cost) return '';
    return decimal.format(field === 'avg_price' ? cost.average_buy_price : cost.amount_spent);
}

// Accept UK-formatted figures copied from a broker. Only an explicit pence
// suffix changes units. Never infer the currency from the size of a price.
export function parseHoldingNumber(input: string, kind: CostInput | 'quantity'): number | null {
    let text = input.trim();
    const pence = kind === 'avg_price' && /p$/i.test(text);
    if (pence) text = text.slice(0, -1).trim();
    else if (kind !== 'quantity') text = text.replace(/^£\s*/, '');
    if (!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(text)) return null;
    const value = Number(text.replaceAll(',', '') + (pence ? 'e-2' : ''));
    return Number.isFinite(value) && value > 0 ? value : null;
}

export function investmentCost(quantity: string, input: string, kind: CostInput) {
    const holdings = parseHoldingNumber(quantity, 'quantity');
    const value = parseHoldingNumber(input, kind);
    if (holdings == null || value == null) return null;
    const amount_spent = kind === 'amount_spent' ? value : holdings * value;
    const average_buy_price = kind === 'avg_price' ? value : value / holdings;
    if (![amount_spent, average_buy_price].every(n => Number.isFinite(n) && n > 0)) return null;
    return { holdings, amount_spent, average_buy_price };
}

export function holdingCost(investment: Investment) {
    return investment.amount_spent || investment.holdings * investment.average_buy_price;
}
