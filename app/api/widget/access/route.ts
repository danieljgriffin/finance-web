import { NextRequest, NextResponse } from "next/server";
import { issueWidgetToken, sameOrigin } from "@/lib/webAccess";

export function GET(request: NextRequest) {
    const headers = { "Cache-Control": "private, no-store" };
    if (!sameOrigin(request) || request.headers.get("x-worth-widget") !== "1") {
        return new NextResponse(null, { status: 403, headers });
    }
    const token = issueWidgetToken(request);
    if (!token) return new NextResponse(null, { status: 401, headers });
    return NextResponse.json({ token }, { headers });
}
