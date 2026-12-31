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
    const session = await call('/api/sign-in',{origin},'POST',new URLSearchParams({password}));
    assert.equal(session.status, 303);
    const cookie = session.headers.get('set-cookie').split(';')[0];
    assert.ok(cookie.startsWith('__Host-axiom-session='));
    for (const attr of ['Secure','HttpOnly','SameSite=lax','Max-Age=5184000']) {
        assert.ok(session.headers.get('set-cookie').includes(attr));
    }
    for (const path of ['/','/portfolio','/tracker','/cash','/goals','/tracker/plan']) {
        const page = await call(path, {cookie});
        assert.equal(page.status, 200);
        const html = await page.text();
        assert.match(html, /class="worth-nav"/);
        assert.match(html, /action="\/api\/sign-out"/);
        assert.doesNotMatch(html, /Local preview|WorthSimulator|Axiom Wealth/i);
        assert.ok(!html.includes(serverKey) && !html.includes(password));
    }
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
