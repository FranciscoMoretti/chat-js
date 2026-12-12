import { getEveEnv } from "./connection-env";
import { getVercelOidcTokenSync } from "@vercel/oidc";

export const getEveDeploymentHeaders = (url: URL): Record<string, string> => {
  const env = getEveEnv();
  const sameDeployment = [env.VERCEL_URL, env.VERCEL_BRANCH_URL].some(
    (hostname) => Boolean(hostname) && url.origin === `https://${hostname}`
  );
  if (sameDeployment && env.VERCEL === "1") {
    return { "x-vercel-trusted-oidc-idp-token": getVercelOidcTokenSync() };
  }
  return {};
};

/**
 * Credentials for the app-to-EVE boundary, shared by HTTP and SDK clients.
 * @param {string} ownerId Owner identity sent to the trusted EVE gateway.
 * @param {string} host Gateway URL whose origin determines eligibility for deployment authentication.
 * @returns {{ auth: { bearer: string }; headers: Record<string, string>; baseUrl: string; redirect: "error"; }} Gateway credentials and owner headers, with project identity restricted to this deployment.
 */
export const getEveConnectionOptions = (
  ownerId: string,
  host = getEveEnv().EVE_INTERNAL_ORIGIN
): {
  auth: { bearer: string };
  headers: Record<string, string>;
  baseUrl: string;
  redirect: "error";
} => {
  const url = URL.parse(host);
  return {
    auth: { bearer: getEveEnv().EVE_GATEWAY_SECRET },
    headers: {
      "x-chatjs-owner": ownerId,
      ...(url === null ? {} : getEveDeploymentHeaders(url)),
    },
    baseUrl: host,
    redirect: "error",
  };
};
