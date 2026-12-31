# WORTH web

WORTH is a private, single-user wealth tracker. This repository contains the Next.js 16 App Router frontend, sign-in handlers and server-side proxy. Financial calculations and storage belong to the separate FastAPI application on Render and its Neon PostgreSQL database. The browser and iPhone use the same web application and API. The offline development preview lives in a separate project and has no production credentials or scheduler.

## Request path

1. Render serves [WORTH](https://finance-web-7xy2.onrender.com/). [proxy.ts](proxy.ts) checks the request host and signed session before pages and API routes. Public icon and framework assets are separate. Unauthenticated page requests redirect to the sign-in screen. API requests return 401.
2. The [sign-in handler](app/api/sign-in/route.ts) accepts a same-origin form. [webAccess.ts](lib/webAccess.ts) retains the existing host-only session cookie and 60-day lifetime across the rename. Sign-out clears it. The signing secret is also the single user's web password. Rotating it invalidates all issued sessions and widget credentials. Sign-out alone clears the client copy. There is no server-side revocation list.
3. [apiClient.ts](lib/apiClient.ts) routes browser requests to the [same-origin proxy](app/api/proxy/%5B...path%5D/route.ts). The proxy rechecks access, enforces the canonical origin for writes, encodes path segments, adds the server credential and disables caching and redirects. The browser never needs the API key or a database connection. A 204 success has no body.
4. [Providers](app/providers.tsx) creates a React Query client for each page session. Changes invalidate affected queries. The dashboard polls balances every 30 seconds and refetches on focus. Portfolio refreshes every 30 seconds. Reopening the dashboard does not trigger a provider job. The backend scheduler refreshes market quotes and Trading 212. Wallet quantities change on connection or an explicit wallet sync. A fresh browser response alone cannot establish a fresh market quote.

## Render configuration

| Setting | Purpose |
| --- | --- |
| WEB_APP_PASSWORD | Server-only sign-in secret, at least 16 characters. Keep it private. |
| FINANCE_API_BASE_URL | Canonical HTTPS FastAPI base URL. The proxy declines redirects. |
| PERSONAL_API_TOKEN | Server-only credential matching the API service's token. |
| RENDER, RENDER_EXTERNAL_URL | Render platform context and canonical web origin. A mismatched host or form origin fails closed. |
| RENDER_GIT_COMMIT | First eight characters are exposed as X-Worth-Release on /sign-in for deployment checks. |

Keep local demo flags unset on Render. Never put credentials in NEXT_PUBLIC variables, files under public, browser storage or the iOS bundle. Do not point dev tools or tests at personal records. No Neon connection string belongs on the web service.

## Routes and data

| Screen | Implementation and behaviour |
| --- | --- |
| / | [Dashboard](app/page.tsx), [metric selection](lib/portfolioMetrics.ts), [reconciliation and dial](lib/worth.ts). Change is raw net worth movement. Return is portfolio performance after external flows. The graph always charts net worth. Account rows show monthly balance change. |
| /portfolio | [Holdings](app/portfolio/page.tsx), [cost conversion](lib/investmentCost.ts), [broker cash](components/investments/OrderCash.tsx). Mobile shows investments and broker cash, then bank cash and net worth. Desktop's total includes bank cash. Open profit compares held positions with their cost. Cash does not generate open profit. |
| /tracker | [Payday, investments and transfers](components/tracker/Activity.tsx), [account routing](lib/trackerActions.ts), [yearly table](app/tracker/page.tsx), [income overview](components/tracker/IncomeInvestmentTable.tsx). An activity records a dated movement. Observed balances are updated separately. |
| /cash | [Bank balances and savings](app/cash/page.tsx). Split the existing combined amount once. Interest rate and monthly plan are reminders. Record actual credited interest with the confirmed bank balance. |
| /goals | [Net worth goals](app/goals/page.tsx) and [annual return target](components/dashboard/ReturnDial.tsx). GET and PUT /goals/return-target use the stored percentage in the API user's preferences. The default is 10%. Gains above the target light up red. |
| /tracker/plan | [Finance plan](app/tracker/plan/page.tsx) and [totals](lib/financePlan.ts). A planned allocation affects free spending. It creates no investment flow until recorded. |

Reporting dates use Europe/London. Historical reporting through 2026 is retained. Starting 1 January 2027 the API checks the prior close, daily observations and dated contributions and withdrawals. Investment result in pounds equals ending portfolio value less opening portfolio value, less deposits, plus withdrawals. The API compounds daily return factors. The frontend displays the supplied status and reason codes, including unavailable percentages where the pound result remains known. It computes other net change as net worth change less investment result using rounded pennies. This residual can include retained pay, spending, bank interest and corrections.

For unsettled InvestEngine or HL orders, record funding once on the broker credit date and put the credited amount in **Awaiting shares**. Confirm the sending bank balance separately. Once orders fill, update holdings and reduce the waiting amount by the amount converted. Other broker cash excludes all waiting cash. Never add the same contribution a second time. Sales left with a broker and direct broker-to-broker transfers are internal to investment performance. A payment to a bank is a withdrawal.

## iPhone integration

The iPhone presents the same authenticated site under the WorthPhone user-agent marker. [Navigation](components/Navigation.tsx) omits web tabs and reports the current route and modal state to the native worth message handler. The host calls window.worthNavigate with one of the six routes. The native app handles the Liquid Glass tab bar and the top safe area. The web layout leaves space below content. Ordinary mobile browsers get a translucent CSS tab bar with a moving underline and reduced-transparency fallback. The user-agent marker never grants access.

The app opens the gallery through worth://widgets. Net worth opens worth://dashboard. Portfolio week opens worth://portfolio. The host exchanges its valid web cookie at [GET /api/widget/access](app/api/widget/access/route.ts), supplying Origin equal to the site origin and X-Worth-Widget set to 1. Only a signed read-only credential goes to the widget extension. It expires with the original session and has its own signing context. The extension supplies this credential as a Bearer token to GET /api/proxy/net-worth/widget without query parameters. iOS decides when to reload a widget. Read the timestamp before comparing it with a live dashboard.

## Verification and troubleshooting

Use Node 24 with npm. Run these commands from this repository. The smoke check starts two temporary loopback listeners with synthetic values. It does not use the production backend or issue transactions.

```sh
npm ci
npm run lint
node --test lib/*.test.mjs
npm run build
node --test tests/web-smoke.mjs
```

The default build uses Turbopack. For a constrained local environment, npm run build -- --webpack is an alternate build check. Local development requires a separate test API on loopback with isolated data and external integrations disabled. Never run an unprotected web preview against a real account.

| Symptom | First checks |
| --- | --- |
| Old site after push | Compare X-Worth-Release on GET /sign-in with the intended commit and Render's deploy log. Verify the API release first. |
| Redirect to sign-in or 401 | Check the canonical hostname, session expiry and server password configuration. Sign in again. |
| 403 on saves | Confirm browser Origin and Host match RENDER_EXTERNAL_URL. Keep same-origin form referrers. Do not disable the origin check. |
| 502 or 503 at the proxy | Check FastAPI health and deploy logs, base URL, path shape, matching server credentials and scheduler health. Never print credentials or response bodies in shared logs. |
| Blank or estimated return | Inspect availability flags and reasons in the authenticated dashboard summary. Check UK closing times, missing daily coverage, flow dates, broker cash and stale providers before correcting records. |
| Missing phone tabs or widget | Confirm WorthPhone, message handler, cookie and native app versions. Check widget exchange status and the read-only feed separately. Sign in to renew expired access. |

For rollback use the last known working web deployment on Render, keeping the newer API backward compatible. Rolling back a UI release does not undo financial records. Never restore an older database just to fix an interface issue.
