import assert from 'node:assert/strict';
import test from 'node:test';
import { costFieldText, holdingCost, investmentCost } from './investmentCost.ts';
import { dashboardPeriod, yearlyChangePercent } from './portfolioMetrics.ts';

test('switching cost fields converts units without reinterpreting the last pasted input', () => {
    const total = { kind: 'amount_spent', text: '£12,345.00' };
    const cost = investmentCost('1,234.5', total.text, total.kind);
    assert.equal(costFieldText(total, 'avg_price', cost), '10');
    assert.equal(costFieldText(total, 'amount_spent', cost), total.text);
    assert.equal(costFieldText(total, 'avg_price', investmentCost('', total.text, total.kind)), '');
    const average = { kind: 'avg_price', text: '1,000p' };
    assert.equal(costFieldText(average, 'amount_spent', investmentCost('1,234.5', average.text, average.kind)), '12345');
    const fraction = { kind: 'avg_price', text: '£0.12345' };
    assert.equal(costFieldText(fraction, 'amount_spent', investmentCost('0.25', fraction.text, fraction.kind)), '0.0308625');
    const thirds = investmentCost('3', '100', 'amount_spent');
    assert.equal(Number(costFieldText({ kind: 'amount_spent', text: '100' }, 'avg_price', thirds)), 100 / 3);
});

test('pasted fractional holdings and UK price or cost produce the same position', () => {
    const fromAverage = investmentCost('1,234.5', '£2.50', 'avg_price');
    const fromPence = investmentCost('1,234.5', '250p', 'avg_price');
    const fromTotal = investmentCost('1,234.5', '£3,086.25', 'amount_spent');
    assert.deepEqual(fromAverage, { holdings: 1234.5, amount_spent: 3086.25, average_buy_price: 2.5 });
    assert.deepEqual(fromPence, fromAverage);
    assert.deepEqual(fromTotal, fromAverage);
    assert.equal(investmentCost('3', '100', 'amount_spent').average_buy_price, 100 / 3);
    assert.equal(holdingCost({ ...fromAverage, amount_spent: 0 }), 3086.25);
});

test('invalid amounts and foreign prices cannot become a quote', () => {
    for (const value of ['0', '-1', '£5p', '$4', '1,23', 'Infinity', '', '1.1.1']) {
        assert.equal(investmentCost('2', value, 'avg_price'), null);
    }
    assert.equal(investmentCost('£20', '4', 'amount_spent'), null);
    assert.equal(investmentCost('0', '4', 'avg_price'), null);
});

test('show flags and unavailable returns without substituting balance change', () => {
    const summary = {
        mom_change: 0, mom_change_percent: 0, month_change_available: false,
        ytd_change: 150, ytd_change_percent: 15,
        portfolio_performance: {
            month: { amount: 12, percent: 1, status: 'estimated' },
            year: { status: 'unavailable', amount: null, percent: null },
        },
    };
    assert.equal(dashboardPeriod(summary, 'month', 'net_worth'), null);
    assert.equal(dashboardPeriod(summary, 'year', 'performance'), null);
    assert.deepEqual(dashboardPeriod(summary, 'month', 'performance'), { amount: 12, percent: 1, estimated: true });
    assert.deepEqual(dashboardPeriod(summary, 'year', 'net_worth'), { amount: 150, percent: 15, estimated: false });
    summary.portfolio_performance.year.amount = 123;
    assert.deepEqual(dashboardPeriod(summary, 'year', 'performance'), { amount: 123, percent: null, estimated: false });
    delete summary.portfolio_performance;
    assert.equal(dashboardPeriod(summary, 'year', 'performance'), null);
});

test('preserve 2026, then close each year at the next January opening and use live YTD', () => {
    const rows = [
        [2026, 'Jan', 100], [2026, 'Dec', 140], [2027, 'Jan', 200],
        [2027, 'Dec', 220], [2028, 'Jan', 250],
    ].map(([year, month, total_networth]) => ({ year, month: '1st ' + month, total_networth }));
    assert.equal(yearlyChangePercent(rows, 2026, 2028, 500), 40);
    assert.equal(yearlyChangePercent(rows, 2027, 2028, 500), 25);
    assert.equal(yearlyChangePercent(rows.slice(0, -1), 2027, 2028, 500), null);
    assert.equal(yearlyChangePercent(rows, 2028, 2028, 500), 100);
    assert.equal(yearlyChangePercent(rows, 2028, 2028, null), null);
    assert.equal(yearlyChangePercent(rows, 2028, 2028, 0), -100);
});
