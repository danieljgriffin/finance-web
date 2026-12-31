import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

// Preserve the existing cookie and signing context across the WORTH rename.
export const sessionCookie = "__Host-axiom-session";
const webContext = "axiom-web-session:";
const widgetContext = "worth-widget-v1:";
const widgetPath = "/api/proxy/net-worth/widget";
export const sessionOptions = {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 24 * 60 * 60,
} as const;

export function usesLocalAccess() {
    if (process.env.RENDER === "true") return false;
    if (process.env.NODE_ENV !== "development" && process.env.NEXT_PUBLIC_LOCAL_DEMO_MODE !== "true") return false;
    try {
        const base = new URL(process.env.FINANCE_API_BASE_URL ?? "http://127.0.0.1:8000");
        return base.hostname === "127.0.0.1" || base.hostname === "localhost";
    } catch {
        return false;
    }
}

function password() {
    const configured = process.env.WEB_APP_PASSWORD;
    return configured && configured.length >= 16 ? configured : undefined;
}

export function isSignInConfigured() {
    return Boolean(password());
}

export function validPassword(value: string) {
    const configured = password();
    if (!configured || value.length > 1024) return false;
    const digest = (input: string) => createHash("sha256").update(input).digest();
    return timingSafeEqual(digest(configured), digest(value));
}

function signature(payload: string, configured: string, context: string) {
    return createHmac("sha256", configured).update(context + payload).digest();
}

export function createSession() {
    const configured = password();
    if (!configured) throw new Error("Web sign-in is not configured");
    const expiry = Math.floor(Date.now() / 1000) + sessionOptions.maxAge;
    const payload = expiry + "." + randomBytes(16).toString("hex");
    return payload + "." + signature(payload, configured, webContext).toString("hex");
}

function checkedPayload(value: string, context: string) {
    const configured = password();
    if (!configured || !/^\d{10,12}\.[0-9a-f]{32}\.[0-9a-f]{64}$/.test(value)) return null;
    const [expiry, nonce, proof] = value.split(".");
    if (Number(expiry) <= Math.floor(Date.now() / 1000)) return null;
    const payload = expiry + "." + nonce;
    return timingSafeEqual(signature(payload, configured, context), Buffer.from(proof, "hex")) ? payload : null;
}

export function validWebSession(value?: string) {
    return usesLocalAccess() || !!checkedPayload(value ?? "", webContext);
}

export function canAccessWeb(request: NextRequest) {
    return validWebSession(request.cookies.get(sessionCookie)?.value);
}

// The phone keeps the full session in WebKit. The WidgetKit extension can
// read just one summary and cannot issue a new token or extend the session.
export function issueWidgetToken(request: NextRequest) {
    const configured = password();
    const payload = checkedPayload(request.cookies.get(sessionCookie)?.value ?? "", webContext);
    if (!configured || !payload) return null;
    return payload + "." + signature(payload, configured, widgetContext).toString("hex");
}

export function canReadWidget(request: NextRequest) {
    if (request.method !== "GET" || request.nextUrl.pathname !== widgetPath || request.nextUrl.search) return false;
    const header = request.headers.get("authorization");
    return !!header?.startsWith("Bearer ") && !!checkedPayload(header.slice(7), widgetContext);
}

export function webOrigin(request: NextRequest) {
    if (process.env.RENDER_EXTERNAL_URL) return new URL(process.env.RENDER_EXTERNAL_URL).origin;
    if (process.env.RENDER === "true") return "https://finance-web-7xy2.onrender.com";
    return request.nextUrl.origin;
}

export function allowedHost(request: NextRequest) {
    if (process.env.RENDER !== "true" && !process.env.RENDER_EXTERNAL_URL) return true;
    const allowed = new URL(webOrigin(request));
    const host = request.headers.get("host")?.toLowerCase();
    return host === allowed.host || (allowed.protocol === "https:" && host === allowed.hostname + ":443");
}

export function sameOrigin(request: NextRequest) {
    return allowedHost(request) && request.headers.get("origin") === webOrigin(request);
}
