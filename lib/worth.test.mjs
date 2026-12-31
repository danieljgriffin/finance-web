import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolioChange, reconcile, returnNote, returnScale, primaryFirst, REDLINE_BARS, targetValue } from './worth.ts';

test('raw portfolio change includes funding and can differ from performance', () => {
    const period = {start_value: 1000, current_value: 2100, contributions: 1000, amount: 100, percent: 10};
    const {delta, rate} = portfolioChange(period);
    assert.equal(delta, 1100);
    assert.equal(rate.toFixed(2), '110.00');
    assert.deepEqual(portfolioChange({...period, start_value: 0}), {delta: 2100, rate: null});
    assert.deepEqual(portfolioChange({...period, start_value: null}), {delta: null, rate: null});
});

test('explain missing or estimated percentages without implying a zero return', () => {
    const note = (status, ...reasons) => returnNote({status, reasons}, 'year');
    assert.equal(note('available'), null);
    assert.match(note('estimated', 'dated_flows'), /Times of day/);
    assert.match(note('unavailable', 'dated_flows', 'missing_flow_close'), /£ result/);
    assert.match(note('unavailable', 'missing_opening'), /previous UK closing/);
    assert.match(note('unavailable', 'daily_gap'), /Too many/);
    assert.match(note('estimated', 'legacy_annual_totals'), /annual funding/);
});

test('return dial lights only earned segments beyond target', () => {
    for (const value of [null, -3, 0, NaN]) {
        const { red, blue } = returnScale(value, 10);
        assert.equal(blue + red, 0);
    }
    const hit = returnScale(10,10);
    assert.equal(hit.blue, hit.ceiling);
    assert.equal(hit.red, 0);
    assert.ok(returnScale(9.99,10).blue < hit.ceiling);
    for (const value of [10.01, 12, 13.32, 75, 245.8, 2000]) {
        const { red, blue, ceiling } = returnScale(value, 10);
        assert.equal(blue,ceiling);
        assert.ok(red > 0 && red + blue <= REDLINE_BARS);
    }
    assert.equal(returnScale(12, 14).red, 0);
    assert.equal(targetValue('invalid'), 10);
    assert.equal(targetValue('8.5'), 8.5);
});

test('reconciliation is exact to the penny even when the portfolio loses money', () => {
    const summary = {
        ytd_change: 550.01, month_change_available: false,
        portfolio_performance: {year: {amount: -50.5}, month: {amount: 0}}
    };
    assert.deepEqual(reconcile(summary,'year'), {investment:-50.5,other:600.51,total:550.01});
    assert.deepEqual(reconcile(summary,'month'), {investment:0,other:null,total:null});
    delete summary.portfolio_performance;
    assert.deepEqual(reconcile(summary,'year'), {investment:null,other:null,total:550.01});
});

test('primary goal takes precedence and uncompleted milestones follow in date order', () => {
    const goals = [12,9,3,1].map(m => ({status:m === 1 ? 'completed':'active',target_date:'2027-'+String(m).padStart(2,'0')+'-01',is_primary:m===12,id:m}));
    assert.deepEqual(primaryFirst(goals).map(g=>g.id),[12,3,9]);
});

test('no primary selects the next unmet goal without completing expired entries', () => {
    const rows = [1,3,9].map(m => ({id:m,status:'active',target_date:'2027-0'+m+'-01',target_amount:m*100}));
    const [primary, ...others] = primaryFirst(rows, 350, '2027-02-01');
    assert.equal(primary.target_amount,900);
    assert.equal(others.length,2);
    assert.deepEqual(primaryFirst([]),[]);
});
