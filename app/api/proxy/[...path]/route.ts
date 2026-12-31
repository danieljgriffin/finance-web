import { NextRequest, NextResponse } from "next/server";
import { allowedHost, canAccessWeb, canReadWidget, sameOrigin, usesLocalAccess } from "@/lib/webAccess";

type ProxyContext = { params: Promise<{ path?: string[] }> };

async function proxy(req: NextRequest, ctx: ProxyContext) {
    const headers = { "Cache-Control": "private, no-store" };
    const fail = (status: number, error: string) => NextResponse.json({error}, {status, headers});
    if (!allowedHost(req)) return fail(403, "Invalid request host.");
    const web = canAccessWeb(req);
    if (!web && !canReadWidget(req)) return fail(401, "Sign in to WORTH.");
    const local = usesLocalAccess();
    if (req.method !== "GET" && !local && !sameOrigin(req)) return fail(403, "Invalid request origin.");

    const base = process.env.FINANCE_API_BASE_URL ?? (local ? "http://127.0.0.1:8000" : undefined);
    const token = process.env.PERSONAL_API_TOKEN ?? (local ? "dev-token-123" : undefined);
    if (!base || !token) return fail(503, "Finance service is unavailable.");

    const {path: parts = []} = await ctx.params;
    if (!parts.length || parts.some(p => !p || p === "." || p === "..")) return fail(400, "Invalid route.");
    const path = parts.map(encodeURIComponent).join("/");
    if (!web && path !== "net-worth/widget") return fail(403, "Invalid widget route.");
    // FastAPI expects the trailing slash only on these collection endpoints.
    const suffix = path === "holdings" || path === "goals" ? "/" : "";
    const url = base.replace(/\/+$/, "") + "/" + path + suffix + req.nextUrl.search;
    try {
        const upstream = await fetch(url, {
            method: req.method,
            headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/json",
            },
            body: req.method === "GET" || req.method === "HEAD" ? null : await req.text(),
            cache: "no-store",
            redirect: "error",
        });
        if (upstream.status >= 500) return fail(upstream.status, "Finance service is unavailable.");
        // A failed server-to-server authentication is distinct from an expired web session.
        if (upstream.status === 401) return fail(502, "Finance service authentication failed.");
        return new NextResponse(upstream.status === 204 ? null : await upstream.text(), {
            status: upstream.status,
            headers: { ...headers, "content-type": "application/json" },
        });
    } catch {
        return fail(502, "Finance service is unavailable.");
    }
}

export {proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE};
