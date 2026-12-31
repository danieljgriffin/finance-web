import assert from 'node:assert/strict';
import test from 'node:test';
import { bankBreakdown, splitPortfolio } from '../app/portfolio/portfolioCash.ts';

const banks = {
    ready: true, mismatch: false, total: 100.30,
    accounts: [
        { id: 'a', name: 'Barclays', balance: 100.10, archived: false },
        { id: 'b', name: 'Chase', balance: 0.20, archived: false },
        { id: 'c', name: 'New account', balance: 0, archived: false },
        { id: 'd', name: 'Closed', balance: 0, archived: true },
    ],
};

test('only the standalone Cash platform supplies bank cash, preserving all broker values', () => {
    const broker = { name: 'Broker', cash_balance: 15, total_value: 250 };
    const other = { name: 'Cash ISA', cash_balance: 50, total_value: 50 };
    const result = splitPortfolio([broker, { name: ' Cash ', total_value: 100.30 }, other]);
    assert.deepEqual(result, { brokers: [broker, other], bankCash: 100.30 });
    const view = bankBreakdown(result.bankCash, banks);
    assert.equal(view.status, 'ready');
    assert.deepEqual(view.accounts, banks.accounts.slice(0, 3));
});

test('a partial split shows active names without assigning balances, including temporary zeroes', () => {
    const view = bankBreakdown(banks.total, { ...banks, ready: false });
    assert.equal(view.status, 'unconfirmed');
    assert.deepEqual(view.accounts.map(b => b.name), ['Barclays', 'Chase', 'New account']);
    assert.ok(view.accounts.every(b => b.balance === null));
    assert.equal(banks.accounts[0].balance, 100.10);
});

test('exclude stale or inconsistent bank rows until the pence match the portfolio snapshot', () => {
    assert.deepEqual(bankBreakdown(100.31, banks), { status: 'changed', accounts: [] });
    for (const state of [{ ...banks, mismatch: true }, { ...banks, total: 100.29 },
        { ...banks, accounts: [{ balance: null }] }]) {
        assert.deepEqual(bankBreakdown(state.total, state), { status: 'mismatch', accounts: [] });
    }
});
