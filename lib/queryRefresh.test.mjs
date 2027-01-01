import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { refreshAfterEdit } from './queryRefresh.ts';

test('a save during the first active read replaces the request and never displays its old result', async t => {
    const client = new QueryClient();
    const old = Promise.withResolvers();
    let calls = 0;
    const query = {
        queryKey: ['portfolio'],
        queryFn: () => ++calls === 1 ? old.promise : Promise.resolve(125),
    };
    const first = client.prefetchQuery(query);
    const seen = [];
    const observer = new QueryObserver(client, query);
    t.after(observer.subscribe(({ data }) => { if (data !== undefined) seen.push(data); }));
    assert.equal(calls, 1);

    // Simulate a network response that arrives even though the request was cancelled.
    const refresh = refreshAfterEdit(client);
    old.resolve(100);
    await Promise.all([first, refresh]);
    assert.equal(calls, 2);
    assert.equal(observer.getCurrentResult().data, 125);
    assert.ok(!seen.includes(100));
});

test('an edit evicts inactive prefetched totals and blocks their late responses', async () => {
    const client = new QueryClient();
    const old = Promise.withResolvers();
    const key = ['dashboardSummary'];
    client.setQueryData(key, 90);
    const pending = client.prefetchQuery({ queryKey: key, queryFn: () => old.promise, staleTime: 0 });
    await refreshAfterEdit(client, { queryKey: key });
    assert.equal(client.getQueryData(key), undefined);
    const next = await client.fetchQuery({ queryKey: key, queryFn: async () => 125 });
    old.resolve(100);
    await pending;
    assert.equal(next, 125);
    assert.equal(client.getQueryData(key), 125);
});

test('a targeted refresh leaves unrelated saved values and requests intact', async () => {
    const client = new QueryClient();
    client.setQueryData(['banks'], 30);
    client.setQueryData(['portfolio'], 90);
    const plan = Promise.withResolvers();
    const pending = client.prefetchQuery({ queryKey: ['financePlan'], queryFn: () => plan.promise });
    await refreshAfterEdit(client, { predicate: query => query.queryKey[0] === 'portfolio' });
    plan.resolve(500);
    await pending;
    assert.equal(client.getQueryData(['portfolio']), undefined);
    assert.equal(client.getQueryData(['banks']), 30);
    assert.equal(client.getQueryData(['financePlan']), 500);
});

test('background preparation, a tap and a repeat visit share one fresh read', async () => {
    const client = new QueryClient();
    const response = Promise.withResolvers();
    let calls = 0;
    const query = {
        queryKey: ['banks'], staleTime: 5000,
        queryFn: () => { calls++; return response.promise; },
    };
    const prepared = client.prefetchQuery(query);
    const tapped = client.fetchQuery(query);
    response.resolve(45);
    await prepared;
    assert.equal(await tapped, 45);
    assert.equal(await client.fetchQuery(query), 45);
    assert.equal(calls, 1);
});
