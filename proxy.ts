import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { recordCrawler } from "@/lib/crawlers";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;

  if (pathname !== "/admin" && !pathname.startsWith("/admin/")) {
    // Only requests that name themselves as crawlers get here; see the matcher. The page is served
    // as usual and the visit is counted in the background.
    event.waitUntil(recordCrawler(request.headers.get("user-agent") ?? "", pathname).catch(() => {}));
    return NextResponse.next();
  }

  // Optimistic gate for admin pages. Every admin page and Server Action re-checks the session itself.
  if (pathname.startsWith("/admin/login")) return NextResponse.next();
  if (await verifySession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const login = new URL("/admin/login/", request.url);
  login.searchParams.set("next", pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    {
      // Public pages, only when the user agent is a self-declared crawler, so people never wait on this.
      source: "/((?!api|admin|_next|assets).*)",
      has: [
        {
          type: "header",
          key: "user-agent",
          value: ".*([Bb]ot|[Cc]rawler|[Ss]pider|ChatGPT-User|Claude-User|Claude-Web|anthropic-ai|Perplexity-User|MistralAI-User|meta-external|facebookexternalhit|WhatsApp|GoogleOther|Google-InspectionTool).*",
        },
      ],
    },
  ],
};
