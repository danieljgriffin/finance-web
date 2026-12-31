import assert from 'node:assert/strict';
import test from 'node:test';
import { reportingDate, monthlyChangePercent } from './portfolioMetrics.ts';

test('Tracker dates match UK reporting days during GMT and BST', () => {
    assert.equal(reportingDate(new Date('2026-12-31T23:59:59Z')), '2026-12-31');
    assert.equal(reportingDate(new Date('2027-01-01T00:00Z')), '2027-01-01');
    assert.equal(reportingDate(new Date('2027-06-30T23:00Z')), '2027-07-01');
});

test('Tracker distinguishes a flat month, a full withdrawal and an absent close', () => {
    const snapshots = [
        { year: 2026, month: '1st Dec', total_networth: 100 },
        { year: 2027, month: '1st Jan', total_networth: 100 },
        { year: 2027, month: '1st Feb', total_networth: 0 },
        { year: 2027, month: '1st Apr', total_networth: 150 },
    ];
    assert.equal(monthlyChangePercent(snapshots, 2027, 0), 0);
    assert.equal(monthlyChangePercent(snapshots, 2027, 1), -100);
    assert.equal(monthlyChangePercent(snapshots, 2027, 2), null);
    assert.equal(monthlyChangePercent(snapshots, 2027, 3), null);
});
