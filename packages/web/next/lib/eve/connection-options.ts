import { connectAgent, workerOrigin } from "./worker-host";
import { getEveEnv } from "./connection-env";
import { getEveDeploymentHeaders } from "./deployment-headers";

/**
 * Credentials for the app-to-EVE boundary, shared by HTTP and SDK clients.
 * @param {string} ownerId - Owner identity sent to the trusted EVE gateway.
 * @param {string} host - Gateway URL whose origin determines eligibility for deployment authentication.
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
  // Scoped browser sessions may supply the web deployment as a local hint.
  // A separate worker must always receive requests at its configured origin.
  const baseUrl = workerOrigin(
    connectAgent ? getEveEnv().EVE_INTERNAL_ORIGIN : host
  );
  const url = URL.parse(baseUrl);
  return {
    auth: { bearer: getEveEnv().EVE_GATEWAY_SECRET },
    headers: {
      "x-chatjs-owner": ownerId,
      ...(url === null ? {} : getEveDeploymentHeaders(url)),
    },
    baseUrl,
    redirect: "error",
  };
};
