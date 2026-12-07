import { authBaseUrl } from "@/lib/auth";
import { closed } from "./setup";
import { isLocalBoardServer } from "./local-board";

const local = isLocalBoardServer();
const protectionCheckTtlMs = 60_000;
let protectionCheck:
  | { host: string; checkedAt: number; result: Promise<boolean | Error> }
  | undefined;

const deploymentProtection = (host: string) => {
  if (
    protectionCheck?.host === host &&
    Date.now() - protectionCheck.checkedAt < protectionCheckTtlMs
  ) {
    return protectionCheck.result;
  }
  const result = closed(host, fetch);
  protectionCheck = { host, checkedAt: Date.now(), result };
  void result.then((value) => {
    if (value instanceof Error && protectionCheck?.result === result) {
      protectionCheck = undefined;
    }
  });
  return result;
};

export const boardOriginResponse = async (
  url: URL,
  page = false
): Promise<Response | undefined> => {
  if (local) {
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      return;
    }
    return new Response("Open the local Board on a loopback URL.", {
      status: 403,
    });
  }
  const origin = URL.parse(authBaseUrl);
  const deployment = process.env.VERCEL_URL;
  const protectedOrigin = origin?.protocol === "https:" && Boolean(deployment);
  if (
    protectedOrigin &&
    page &&
    url.origin === `https://${deployment}` &&
    url.origin !== origin.origin
  ) {
    return new Response(null, {
      status: 307,
      headers: {
        location: origin.origin + url.pathname + url.search,
        "cache-control": "no-store",
      },
    });
  }
  const status =
    protectedOrigin && url.origin === origin.origin
      ? await deploymentProtection(origin.host)
      : false;
  if (status === true) {
    return;
  }
  return new Response("Open the Board on its protected app URL.", {
    status: status instanceof Error ? 503 : 403,
    headers: { "cache-control": "no-store" },
  });
};
