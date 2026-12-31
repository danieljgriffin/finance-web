import assert from 'node:assert/strict';
import test from 'node:test';
import {
    DEFAULT_PERIOD, DEFAULT_RANGE, accountChange, amount, balanceLabel, historyForDisplay,
    percent, reconcile,
} from './worth.ts';
import {dashboardPeriod} from './portfolioMetrics.ts';

const account = {
    platform: 'ISA', value: 1050,
    month_change_amount: -50, month_change_percent: -4.54545,
    year_change_amount: 210, year_change_percent: 25,
};
const summary = {
    platforms: [account], month_change_available: true, year_change_available: true,
    mom_change: -80, ytd_change: 230, mom_change_percent: -5, ytd_change_percent: 12,
    portfolio_performance: {month: {amount: -100, percent: -9}, year: {amount: 160, percent: 19}},
};

test('the dashboard opens at 24H and this month, with annual account and attribution figures independent of chart range', () => {
    assert.equal(DEFAULT_RANGE, '24H');
    assert.equal(DEFAULT_PERIOD, 'month');
    assert.deepEqual(accountChange(summary,account,DEFAULT_PERIOD), {delta:-50, rate:-4.54545});
    assert.deepEqual(reconcile(summary,DEFAULT_PERIOD), {investment:-100, other:20, total:-80});
    assert.deepEqual(accountChange(summary,account,'year'), {delta:210, rate:25});
    assert.deepEqual(reconcile(summary,'year'), {investment:160, other:70, total:230});
    assert.deepEqual(dashboardPeriod(summary,'year','performance'), {amount:160, percent:19, estimated:false});
});

test('an unverified opening never substitutes monthly account figures for annual figures', () => {
    const none = {delta:null,rate:null};
    assert.deepEqual(accountChange({...summary, year_change_available:false},account,'year'), none);
    assert.deepEqual(accountChange({...summary, month_change_available:false},account,'month'), none);
    assert.deepEqual(accountChange(summary,{...account, year_change_amount:undefined},'year'),none);
    assert.deepEqual(accountChange(summary,{...account, year_change_amount:null},'year'),none);
    assert.deepEqual(accountChange(summary,{...account, year_change_amount:1050},'year'),{delta:1050, rate:null});
    assert.deepEqual(accountChange(summary,{...account, month_change_amount:0, month_change_percent:0},'month'),{delta:0, rate:0});
});

test('dashboard masking only suppresses balances, leaving gains and percentages available', () => {
    assert.equal(balanceLabel(1050,true), '••••');
    assert.equal(balanceLabel(840,true,true), '••••');
    assert.equal(balanceLabel(1050,false), '£1,050');
    assert.equal(balanceLabel(null,false), '—');
    const {delta, rate} = accountChange(summary,account,'year');
    assert.equal(amount(delta), '+£210');
    assert.equal(percent(rate), '+25.00%');
});

test('masked chart and tooltip use changes from the first visible point without mutating source data', () => {
    const rows = [
        {time:1,value:1200,platform_breakdown:{ISA:1000}},
        {time:2,value:1100.25},
        {time:3,value:1330.50},
    ];
    assert.deepEqual(historyForDisplay(rows,true),[{time:1,value:0},{time:2,value:-99.75},{time:3,value:130.5}]);
    assert.deepEqual(historyForDisplay(rows.slice(1),true),[{time:2,value:0},{time:3,value:230.25}]);
    assert.deepEqual(historyForDisplay(rows,false),[{time:1,value:1200},{time:2,value:1100.25},{time:3,value:1330.5}]);
    assert.deepEqual(historyForDisplay([],true),[]);
    assert.equal(rows[0].platform_breakdown.ISA,1000);
});
