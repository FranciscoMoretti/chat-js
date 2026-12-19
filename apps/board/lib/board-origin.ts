import { authBaseUrl } from "@/lib/auth";

export const boardWriteOriginMatches = (headers: Pick<Headers, "get">) => {
  const origin = URL.parse(authBaseUrl);
  return origin !== null && headers.get("origin") === origin.origin;
};

export const boardOriginResponse = (
  url: URL,
  headers: Pick<Headers, "get">,
  page = false
): Response | undefined => {
  const origin = URL.parse(authBaseUrl);
  if (origin) {
    // Next can normalize the request URL to its listener. Compare the actual Host
    // to the configured public origin, including TLS terminated at a reverse proxy.
    const protocol =
      headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
    if (
      origin.origin === url.origin ||
      (origin.host === headers.get("host") &&
        origin.protocol === `${protocol}:`)
    ) {
      return undefined;
    }
  }
  if (page && origin) {
    origin.pathname = url.pathname;
    origin.search = url.search;
    return Response.redirect(origin, 307);
  }
  return new Response("Open Board from this app’s configured URL.", {
    status: 403,
    headers: { "cache-control": "no-store" },
  });
};
