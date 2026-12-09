import { NextResponse } from "next/server";
import { application } from "./application.config";
import { boardMembership } from "./integrations/factory/lib/board-membership";
import { boardOriginResponse } from "./integrations/factory/lib/board-origin";

import { auth } from "@/lib/auth";
import { authentication } from "@/integrations/auth/server";
import { isPlaywrightTestEnvironment } from "@/lib/constants";

const EVE_CHAT_PAGE = /^\/chat\/[^/]+$/u;

const isPublicApiRoute = (pathname: string): boolean =>
  // Eve routes enforce their own gateway authentication in the worker.
  pathname.startsWith("/eve/") ||
  pathname.startsWith("/api/auth") ||
  pathname.startsWith("/api/trpc");

const isMetadataRoute = (pathname: string): boolean =>
  pathname === "/sitemap.xml" ||
  pathname === "/robots.txt" ||
  pathname === "/manifest.webmanifest";

const isPublicPage = (pathname: string): boolean => {
  // EVE pages resolve registered/guest principals and enforce conversation ownership.
  if (EVE_CHAT_PAGE.test(pathname)) {
    return true;
  }
  if (pathname === "/") {
    return true;
  }
  return (
    pathname.startsWith("/models") ||
    pathname.startsWith("/compare") ||
    pathname.startsWith("/share/")
  );
};

const isAuthPage = (pathname: string): boolean =>
  pathname.startsWith("/login") || pathname.startsWith("/register");

const getSafeReturnTo = (
  url: Readonly<{ searchParams: Readonly<{ get: URLSearchParams["get"] }> }>
): string => {
  const returnTo = url.searchParams.get("returnTo");
  if (returnTo?.startsWith("/") !== true || returnTo.startsWith("//")) {
    return "/";
  }
  return returnTo;
};
type ReadonlyRedirectUrl = Readonly<
  Omit<URL, "searchParams"> & { searchParams: Readonly<URLSearchParams> }
>;

const resolvePageResponse = ({
  isPluginAuthRoute,
  isLoggedIn,
  pathname,
  returnTo,
  url,
}: {
  readonly isPluginAuthRoute: boolean;
  readonly isLoggedIn: boolean;
  readonly pathname: string;
  readonly returnTo: string;
  readonly url: ReadonlyRedirectUrl;
}): NextResponse | undefined => {
  if (isLoggedIn && isAuthPage(pathname) && !isPluginAuthRoute) {
    const destination = URL.parse(returnTo, url);
    return NextResponse.redirect(
      destination?.origin === url.origin ? destination : new URL("/", url)
    );
  }

  if (isPluginAuthRoute || isAuthPage(pathname) || isPublicPage(pathname)) {
    return undefined;
  }

  if (!isLoggedIn) {
    return NextResponse.redirect(new URL("/login", url));
  }
  return undefined;
};

export const proxy = async (
  req: Readonly<{
    headers: Readonly<Headers>;
    nextUrl: ReadonlyRedirectUrl;
  }>
): Promise<NextResponse | undefined> => {
  const url = req.nextUrl;
  const { pathname } = url;
  if (pathname === "/board" || pathname.startsWith("/board/")) {
    if (!application.interfaces.board) return new NextResponse("Not found", { status: 404 });
    const blocked = boardOriginResponse(new URL(url.href), req.headers, true);
    if (blocked) return new NextResponse(blocked.body, { status: blocked.status, headers: blocked.headers });
    const session = await auth.api.getSession({ headers: req.headers, query: { disableCookieCache: true } });
    if (session?.user) {
      if (boardMembership(session.user)) return undefined;
      return new NextResponse("This account has not been invited to the Board.", {
        status: 403,
        headers: { "cache-control": "private, no-store" },
      });
    }
    const login = new URL("/login", url);
    login.searchParams.set("returnTo", pathname + url.search);
    return NextResponse.redirect(login, 303);
  }
  if (
    !application.interfaces.chat &&
    (pathname === "/" || pathname.startsWith("/chat/"))
  ) {
    return application.interfaces.board && pathname === "/"
      ? NextResponse.redirect(new URL("/board", url))
      : new NextResponse("Not found", { status: 404 });
  }

  if (
    isPublicApiRoute(pathname) ||
    isMetadataRoute(pathname) ||
    isPlaywrightTestEnvironment
  ) {
    // API/metadata and anonymous Playwright requests never reach session I/O.
    return undefined;
  }

  const session = await auth.api.getSession({ headers: req.headers });
  const isLoggedIn = Boolean(session?.user);
  const isPluginAuthRoute = authentication.isAuthRoute(url);
  const returnTo = getSafeReturnTo(url);

  return resolvePageResponse({
    isPluginAuthRoute,
    isLoggedIn,
    pathname,
    returnTo,
    url,
  });
};

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, opengraph-image (favicon and og image)
     * - manifest files (.json, .webmanifest)
     * - Images and other static assets (.svg, .png, .jpg, .jpeg, .gif, .webp, .ico)
     * - models
     * - compare
     * - docs (Blume documentation)
     */
    "/((?!api|docs|_next/static|_next/image|favicon.ico|opengraph-image|manifest|models|compare|.*[.](?:svg|png|jpg|jpeg|gif|webp|ico|json|webmanifest)$).*)",
  ],
};
