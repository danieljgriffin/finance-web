import test from 'node:test';
import assert from 'node:assert/strict';
import {accountRoute, cashAmounts, manualBroker} from './trackerActions.ts';

test('investment cash flows cross the bank boundary and internal transfers never do', () => {
    const bank='Barclays', isa='Trading212 ISA', second='InvestEngine ISA';
    assert.deepEqual(accountRoute('contribution',bank,second,''), {origin:bank,destination:second});
    assert.deepEqual(accountRoute('withdrawal',bank,isa,''), {origin:isa,destination:bank});
    assert.deepEqual(accountRoute('transfer',bank,isa,second), {origin:isa,destination:second});
    assert.deepEqual(accountRoute('cash',bank,'','Chase'), {origin:bank,destination:'Chase'});
});

test('order cash belongs to supported manual accounts only', () => {
    for (const name of ['InvestEngine ISA', 'HL Stocks & Shares LISA']) assert.equal(manualBroker(name),true);
    for (const name of ['Trading212 ISA','Trading212 GIA','Cash','',null]) assert.equal(manualBroker(name),false);
});

test('cash awaiting shares is a component of the total and can fall to zero', () => {
    assert.deepEqual(cashAmounts('20.01','880'), {total:900.01,waiting:880});
    assert.deepEqual(cashAmounts('20.01','380'), {total:400.01,waiting:380});
    assert.deepEqual(cashAmounts('20.01','0'), {total:20.01,waiting:0});
    assert.deepEqual(cashAmounts('0.10','0.20'), {total:0.30,waiting:0.20});
    for (const value of ['', ' ', 'NaN', 'Infinity', '1.001','-1','2e5']) {
        assert.equal(cashAmounts(value,'0'),null);
        assert.equal(cashAmounts('20',value),null);
    }
});
