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
| / | [Page](app/page.tsx), [dashboard controls](components/dashboard/Dashboard.tsx), [metric selection](lib/portfolioMetrics.ts), [reconciliation and dial](lib/worth.ts). Change is raw net worth movement. Return is portfolio performance after external flows. The chart opens on 24H and the reporting period opens on This month. |
| /portfolio | [Holdings](app/portfolio/page.tsx), [cost conversion](lib/investmentCost.ts), [broker cash](components/investments/OrderCash.tsx). Mobile shows investments and broker cash, then bank cash and net worth. Desktop's total includes bank cash. Open profit compares held positions with their cost. Cash does not generate open profit. |
| /tracker | [Payday, investments and transfers](components/tracker/Activity.tsx), [account routing](lib/trackerActions.ts), [yearly table](app/tracker/page.tsx), [income overview](components/tracker/IncomeInvestmentTable.tsx). An activity records a dated movement. Observed balances are updated separately. |
| /cash | [Bank balances](app/cash/page.tsx). Enter each bank's actual balance, including credited interest. Keep savings plans in Finance plan. |
| /goals | [Net worth goals](app/goals/page.tsx) and [annual return target](components/dashboard/ReturnDial.tsx). GET and PUT /goals/return-target use the stored percentage in the API user's preferences. The default is 10%. Gains above the target light up red. |
| /tracker/plan | [Finance plan](app/tracker/plan/page.tsx) and [totals](lib/financePlan.ts). A planned allocation affects free spending. It creates no investment flow until recorded. |

Reporting dates use Europe/London. Historical reporting through 2026 is retained. Starting 1 January 2027 the API checks the prior close, daily observations and dated contributions and withdrawals. Investment result in pounds equals ending portfolio value less opening portfolio value, less deposits, plus withdrawals. The API compounds daily return factors. The frontend displays the supplied status and reason codes, including unavailable percentages where the pound result remains known. It computes other net change as net worth change less investment result using rounded pennies. This residual can include retained pay, spending, bank interest and corrections.

For unsettled InvestEngine or HL orders, record funding once on the broker credit date and put the credited amount in **Awaiting shares**. Confirm the sending bank balance separately. Once orders fill, update holdings and reduce the waiting amount by the amount converted. Other broker cash excludes all waiting cash. Never add the same contribution a second time. Sales left with a broker and direct broker-to-broker transfers are internal to investment performance. A payment to a bank is a withdrawal.

## Bank balances and Portfolio

On [Cash](app/cash/page.tsx), empty fields mean the owner has yet to assign the saved total. Enter zero explicitly for an empty account. The last blank row can use the remaining amount when the bank statement agrees with it. **Save balances** submits all active bank IDs together. Changing the total during the first allocation or a reconciliation requires extra confirmation. [Input rules](lib/banks.ts) parse UK pound amounts into pence. Typing alone changes only the preview.

**Add account** creates a named row with zero saved cash and focuses the balance field. Other unsaved amounts stay in the form. Saving the balances records the allocation. Account settings manage names, optional rates, offer dates and archiving eligible empty accounts. Metadata edits preserve the previous monthly field for compatibility. The UI ignores that field, including in transfers. Switching a bank carries over its balance and archives the previous account. **Move money** records a completed bank transfer only when both balances still need updating.

The shared `['banks']` query holds the complete `/banks` response. Each draft pins the original revision and expected total. Background changes and HTTP 409 require a refresh. After a save, the returned allocation replaces the query and dependent views are invalidated. [Portfolio](app/portfolio/BankCashSection.tsx) shows the active banks under the aggregate Cash account. [Consistency checks](app/portfolio/portfolioCash.ts) suppress amounts when either snapshot is stale or unreconciled. Dashboard, Portfolio and net worth each count only the single Cash platform. Broker cash remains part of its investment account.

## Dashboard controls

- **This month / This year** selects one reporting period for both **What changed** and **Net worth breakdown**. The upper cards and the dropdown update the same state. The API supplies month_change_amount, month_change_percent, year_change_amount and year_change_percent for each account. The matching availability flag must allow the comparison. An unavailable period stays blank, and a zero opening balance can have a pound change without a meaningful percentage. Account changes include cash movements.
- **Change / Return** switches the upper cards between net worth movement and portfolio performance after funding. The annual dial always shows the year’s portfolio return. Choosing a range on the graph changes only the net worth history shown.
- **Hide balances** masks dashboard net worth, individual account balances and goal amounts. The chart and its tooltip use pound changes from the first displayed observation. Gains, returns, allocation percentages and progress remain visible. The whole **What changed** section stays readable, including the opening and current portfolio totals when someone expands **Investment result**. The host-only `worth-mask` preference remembers the switch for up to a year in each browser or phone separately. This is a visual control. Authenticated responses still contain the underlying financial data and changes can reveal approximate balances. Other screens and Home Screen widgets are independent.

### Dashboard startup

The server validates the web session before requesting the dashboard summary and 24-hour graph in parallel. All data is request-scoped, private and uncached. The first HTML response includes the balances or masked view and a lightweight chart if available. The [interactive chart](components/dashboard/InteractiveChart.tsx) loads separately for hover and touch support. Only dates and values from the graph are sent in that first response. The API token stays on the server.

Preloading has a 1.2-second timeout per call. Once the summary is ready, the server waits up to 115 ms for the chart. Missing reads retry in the browser via the authenticated proxy. React Query treats fresh results as current for three seconds to avoid duplicating the server request on mount. Goals and the annual target load independently. For slow startup, compare time to the first page response, the API summary and chart timings, then the JS bundle and proxy calls. Check the sign-in redirect and private cache headers before investigating incorrect first paint. The smoke test covers both masked and unmasked responses.
- [Control tests](lib/dashboardControls.test.mjs) cover reporting defaults, account comparisons, unavailable periods and private chart data. Troubleshoot differences by checking the selected period and comparing the matching API fields before reviewing the graph range.

### Switching pages

[Navigation](components/Navigation.tsx) prepares the six route shells for web links and the native bridge. A normal launch can start six extra authenticated GETs for likely destinations after 180 ms, at most two speculative data requests concurrently. Hidden, offline, Save-Data and detected 2G clients skip background work while those conditions apply. A tap can start the relevant queries immediately. A Dashboard-only visit can therefore use more requests, while a multi-page visit avoids repeated reads.

[Page queries](lib/pageQueries.ts) define the exact keys used for preparation and display. Results are in the signed-in tab’s memory. Summary and graph become stale after three seconds, banks and holdings after five, and the remaining shared reads after fifteen. These windows suppress redundant requests. Older cached results can paint while a refresh runs. The normal focus, polling, mutation and server-side revision checks remain active. Tracker now shares the Dashboard total and Portfolio’s registered platforms. Its income and activity reads can start alongside monthly history. No historical or return formula changed.

A full document requests the private Dashboard seed. Route-only requests skip it. [Providers](app/providers.tsx) applies the seed only during document hydration so that Back cannot restore pre-edit figures. Only a session deadline reaches the browser from the HttpOnly session. Expiry clears the client, a signed-out tab broadcasts sign-out to its peers, and a restored document reloads. The server still authenticates every request. The current mask is read on return.

[After an edit](lib/queryRefresh.ts), cancel affected pending reads, evict inactive copies and invalidate mounted queries. If a save returns the complete record, cancel any competing read and put that record into its key. Preserve local drafts during refresh. Test Cash → change a balance → Dashboard → Portfolio and confirm the previous total never flashes. When comparing speed, use a production build with a disposable backend, timed from a click or `worthNavigate` to the correct figures at the expected path. Measure an immediate first tap separately from a tour after startup and repeat visits. Recheck both mask states and the signed-out path after a Next.js upgrade, including full dynamic route prefetch.

## iPhone integration

The iPhone presents the same authenticated site under the WorthPhone user-agent marker. [Navigation](components/Navigation.tsx) omits web tabs and reports the current route and modal state to the native worth message handler. The host calls window.worthNavigate with one of the six routes. The native app handles the Liquid Glass tab bar and the top safe area. The web layout leaves space below content. Ordinary mobile browsers get a translucent CSS tab bar with a moving underline and reduced-transparency fallback. The user-agent marker never grants access.

The app opens the gallery through worth://widgets. From WORTH 2.4 all Home Screen widgets open Dashboard via worth://dashboard. The native host also directs older worth://portfolio widget links to Dashboard. The host exchanges its valid web cookie at [GET /api/widget/access](app/api/widget/access/route.ts), supplying Origin equal to the site origin and X-Worth-Widget set to 1. Only a signed read-only credential goes to the widget extension. It expires with the original session and has its own signing context. The extension supplies this credential as a Bearer token to GET /api/proxy/net-worth/widget without query parameters. iOS decides when to reload a widget. Read the timestamp before comparing it with a live dashboard.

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
