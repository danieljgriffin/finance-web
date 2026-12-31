import { NextRequest, NextResponse } from "next/server";
import { allowedHost, canAccessWeb, canReadWidget, webOrigin } from "@/lib/webAccess";

export function proxy(request: NextRequest) {
    const path = request.nextUrl.pathname;
    const headers = { "Cache-Control": "private, no-store" };
    if (!allowedHost(request)) return new NextResponse(null, { status: 403, headers });
    if (path === "/api/sign-in" || path === "/api/sign-out") return NextResponse.next();
    const allowed = canAccessWeb(request);
    if (path === "/sign-in") {
        const response = allowed ? NextResponse.redirect(new URL("/", webOrigin(request)), { headers }) : NextResponse.next({headers});
        const release = process.env.RENDER_GIT_COMMIT?.slice(0, 8);
        if (release && /^[a-f0-9]{8}$/i.test(release)) response.headers.set("X-Worth-Release", release);
        return response;
    }
    if (allowed || canReadWidget(request)) return NextResponse.next();
    if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Sign in to WORTH." }, { status: 401, headers });
    }
    return NextResponse.redirect(new URL("/sign-in", webOrigin(request)), { headers });
}

export const config = {
    matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.jpg|apple-icon.png).*)"],
};
