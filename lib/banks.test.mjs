import assert from 'node:assert/strict';
import test from 'node:test';
import { activeBanks, bankFields, bankPence, bankPreview, banksChanged } from './banks.ts';

const state = {
    total:1200.01, revision:1, ready:false, mismatch:false,
    accounts:[
        {id:'barclays',balance:null,monthly:0},
        {id:'chase',balance:null,monthly:300,rate:6.5},
        {id:'old',balance:0,archived:true},
    ],
};

test('existing cash stays unassigned until each actual amount is entered', () => {
    const fields = bankFields(state);
    assert.deepEqual(fields, {barclays:'',chase:''});
    assert.equal(bankPreview(state, fields).complete,false);
    assert.deepEqual(activeBanks(state).map(b => b.id), ['barclays','chase']);
    const entry = bankPreview(state, {barclays:'900.01',chase:'',old:'999'});
    assert.equal(entry.difference,-30000);
    assert.deepEqual(entry.missing,['chase']);
    assert.equal(entry.complete,false);
    assert.equal(bankPreview(state,{barclays:'1,200.01',chase:'0'}).complete,true);
});

test('bank amounts preserve pennies and reject partial or invalid entries', () => {
    assert.equal(bankPence(' £1,230.50 '),123050);
    assert.equal(bankPence('0.1'),10);
    assert.equal(bankPence('0'),0);
    for (const invalid of ['', ' ', '1.234', '1,12', '1e3', '-10', '12x', '100000000000']) {
        assert.equal(bankPence(invalid), null, invalid);
    }
});

test('first allocation reconciles exactly and requires confirmation for a changed total', () => {
    const plan = bankPreview(state,{barclays:'£1,000.01',chase:'200'});
    assert.deepEqual(plan.balances,{barclays:'1000.01',chase:'200.00'});
    assert.equal(plan.difference,0);
    assert.equal(plan.needsConfirmation,false);
    const different = {barclays:'999.99',chase:'200.01'};
    assert.equal(bankPreview(state,different).needsConfirmation,true);
    assert.equal(bankPreview(state,different).difference,-1);
    assert.equal(bankPreview({...state,ready:true},different).needsConfirmation,false);
    assert.equal(bankPreview({...state,mismatch:true},different).needsConfirmation,true);
});

test('multiple accounts, stale revisions and unexpected changes to the Cash platform', () => {
    const withNew = {...state,accounts:[...state.accounts,{id:'third',balance:0}]};
    const fields = {barclays:'850',chase:'300'};
    assert.equal(bankPreview(withNew, fields).complete,false);
    assert.equal(bankPreview(withNew, {...fields, third:'50.01'}).difference,0);
    assert.equal(banksChanged(state, {...state, revision:2}),true);
    assert.equal(banksChanged(state, {...state, total:1200}),true);
    assert.equal(banksChanged(state, {...state}),false);
});
