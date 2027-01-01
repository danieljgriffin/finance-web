// Run after npm run build. No real credentials, backend or database involved.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';

const bind = '127.0.0.1';
async function listen(server) {
    server.listen(0, bind);
    await once(server, 'listening');
    return server.address().port;
}

test('signed web session, private proxy, WORTH phone and scoped widget', {timeout: 60000}, async t => {
    assert.ok(existsSync('.next/BUILD_ID'), 'Run npm run build before this check.');
    const password = randomBytes(24).toString('hex');
    const serverKey = randomBytes(24).toString('hex');
    const calls = [];
    const backend = createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer ' + serverKey) return res.writeHead(401).end();
        calls.push(req.method + ' ' + req.url);
        if (req.method === 'DELETE') return res.writeHead(204).end();
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/net-worth/dashboard-summary') {
            return res.end(JSON.stringify({
                total_networth:12450, mom_change:125, mom_change_percent:1.01, ytd_change:2450, ytd_change_percent:24.5,
                month_change_available:true, year_change_available:true, platform_breakdown:{Test:12450},
                platforms:[{platform:'Test', value:12450, month_change_amount:125, month_change_percent:1.01,
                    year_change_amount:2450,year_change_percent:24.5}],
                portfolio_performance:{month:{start_value:10000,current_value:10120,contributions:100,
                    withdrawals:0,amount:20,percent:0.198,status:'estimated'}},
            }));
        }
        if (req.url === '/net-worth/graph-data?period=24H') {
            return res.end(JSON.stringify([{date:'2026-12-31T12:00:00',value:12345,platform_breakdown:{omitThis:12345}}]));
        }
        res.end(JSON.stringify({percent: 10}));
    });
    const apiPort = await listen(backend);
    t.after(() => backend.close());
    const temporary = createServer();
    const port = await listen(temporary);
    await new Promise(resolve => temporary.close(resolve));
    const origin = 'http://' + bind + ':' + port;
    const web = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-H',bind,'-p',String(port)], {
        env: {
            PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED:'1',
            RENDER:'true', RENDER_GIT_COMMIT:'1234abcde', RENDER_EXTERNAL_URL:origin, NODE_ENV:'production',
            WEB_APP_PASSWORD:password, PERSONAL_API_TOKEN:serverKey,
            FINANCE_API_BASE_URL:'http://' + bind + ':' + apiPort,
        }, stdio: ['ignore','ignore','inherit'],
    });
    t.after(() => web.kill());
    const call = (path, headers = {}, method = 'GET', body) => fetch(origin + path, {headers, method, body, redirect: 'manual'});
    let signedOut;
    for (let i = 0; i < 100; i++) {
        if (web.exitCode != null) assert.fail('Next.js failed to start.');
        try { signedOut = await call('/'); break; }
        catch { await wait(100); }
    }
    assert.equal(signedOut?.status, 307);
    assert.equal(new URL(signedOut.headers.get('location'),origin).href, origin + '/sign-in');
    const signIn = await call('/sign-in');
    assert.equal(signIn.headers.get('x-worth-release'), '1234abcd');
    const login = await signIn.text();
    assert.match(login, /action="\/api\/sign-in"/);
    assert.doesNotMatch(login, /class="worth-nav"/);
    assert.equal((await call('/api/proxy/goals')).status, 401);
    assert.deepEqual(calls, [], 'no financial reads before authentication');
    const session = await call('/api/sign-in',{origin},'POST',new URLSearchParams({password}));
    assert.equal(session.status, 303);
    const cookie = session.headers.get('set-cookie').split(';')[0];
    assert.ok(cookie.startsWith('__Host-axiom-session='));
    for (const attr of ['Secure','HttpOnly','SameSite=lax','Max-Age=5184000']) {
        assert.ok(session.headers.get('set-cookie').includes(attr));
    }
    for (const path of ['/','/portfolio','/tracker','/cash','/goals','/tracker/plan']) {
        const page = await call(path, {cookie, 'sec-fetch-dest':'document'});
        assert.equal(page.status, 200);
        const html = await page.text();
        assert.match(html, /class="worth-nav"/);
        assert.match(html, /action="\/api\/sign-out"/);
        assert.doesNotMatch(html, /Local preview|WorthSimulator|Axiom Wealth/i);
        assert.ok(!html.includes(serverKey) && !html.includes(password));
        assert.ok(!html.includes(cookie.split('=')[1]), 'only the deadline may reach the client');
        if (path === '/') {
            assert.match(page.headers.get('cache-control'), /no-store/);
            assert.match(html,/£12,450/);
            assert.match(html,/\+£125/);
            assert.match(html,/aria-pressed="true"[^>]*>24H/);
            assert.match(html.replaceAll('<!-- -->',''),/aria-pressed="true"><span>This month/);
            assert.doesNotMatch(html,/Loading your dashboard|omitThis/);
        }
    }
    const masked = await call('/',{cookie:cookie+'; worth-mask=1','User-Agent':'WorthPhone', accept:'text/html'});
    const maskedHtml = await masked.text();
    assert.match(maskedHtml,/Show balances/);
    assert.doesNotMatch(maskedHtml,/£12,450|omitThis/);
    assert.match(maskedHtml,/\+£125/);
    assert.match(maskedHtml,/\+£2,450/);
    assert.match(maskedHtml,/What changed/);
    // The owner wants the entire expandable calculation available in this mode.
    assert.match(maskedHtml,/Opening portfolio<\/dt><dd>£10,000\.00/);
    assert.match(maskedHtml,/Current portfolio<\/dt><dd>£10,120\.00/);
    assert.match(maskedHtml,/\+£20\.00/);
    assert.match(maskedHtml,/\+£105\.00/);
    assert.deepEqual(calls.splice(0).sort(), [
        'GET /net-worth/dashboard-summary','GET /net-worth/graph-data?period=24H',
        'GET /net-worth/dashboard-summary','GET /net-worth/graph-data?period=24H'
    ].sort());
    // A cached route must never bring the old Dashboard snapshot back after
    // a save. Exercise a browser navigation and a WebView without Fetch Metadata.
    for (const hint of [{'sec-fetch-dest':'empty'}, {RSC:'1'}]) {
        let shell = await call('/', {cookie, ...hint});
        if (shell.status === 307) {
            const target = new URL(shell.headers.get('location'), origin);
            assert.equal(target.origin, origin);
            assert.equal(target.pathname, '/');
            assert.ok(target.searchParams.has('_rsc'));
            shell = await call('/' + target.search, {cookie, ...hint});
        }
        assert.equal(shell.status, 200);
        assert.doesNotMatch(await shell.text(), /"total_networth"|£12,450|omitThis/);
        assert.equal((await call('/', hint)).status, 307);
    }
    assert.deepEqual(calls, [], 'no backend reads for a route-only navigation');
    const phone = await call('/portfolio', {cookie, 'User-Agent':'WorthPhone'});
    const phoneHtml = await phone.text();
    assert.match(phoneHtml, /worth:\/\/widgets/);
    assert.doesNotMatch(phoneHtml, /class="worth-nav"/);
    const proxy = '/api/proxy/';
    assert.equal((await call(proxy + 'goals',{cookie})).status, 200);
    assert.equal((await call(proxy + 'goals/return-target',{cookie,origin},'PUT','{"percent":10}')).status, 200);
    assert.equal((await call(proxy + 'goals/1',{cookie,origin},'DELETE')).status, 204);
    const access = await call('/api/widget/access',{cookie,origin,'x-worth-widget':'1'});
    assert.equal(access.status, 200);
    assert.match(access.headers.get('cache-control'), /no-store/);
    const {token} = await access.json();
    assert.ok(token && !cookie.includes(token));
    const headers = {Authorization:'Bearer ' + token};
    const widget = await call(proxy + 'net-worth/widget',headers);
    assert.equal(widget.status, 200);
    assert.match(widget.headers.get('cache-control'), /no-store/);
    assert.equal((await call(proxy + 'goals',headers)).status, 401);
    assert.equal((await call(proxy + 'net-worth/widget',headers,'POST')).status, 401);
    assert.equal((await call(proxy + 'goals/1',{cookie},'DELETE')).status, 403);
    assert.deepEqual(calls, ['GET /goals/', 'PUT /goals/return-target', 'DELETE /goals/1','GET /net-worth/widget']);
    const signOut = await call('/api/sign-out',{cookie,origin},'POST');
    assert.equal(signOut.status, 303);
    assert.match(signOut.headers.get('set-cookie'), /Max-Age=0/);
});
