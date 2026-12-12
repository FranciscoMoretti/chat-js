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
