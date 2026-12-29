import { serverEnvSchema } from "./env-schema";
import { z } from "zod";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

// Worker tools need the public origin without loading OAuth or session credentials.
const originEnv = z.object({
  APP_URL: serverEnvSchema.APP_URL,
  VERCEL_ENV: serverEnvSchema.VERCEL_ENV,
  VERCEL_BRANCH_URL: serverEnvSchema.VERCEL_BRANCH_URL,
  VERCEL_URL: serverEnvSchema.VERCEL_URL,
});

/**
 * Returns the base URL for the application.
 * Priority: APP_URL > preview branch URL > VERCEL_URL > localhost
 * @returns {string} Configured app URL, deployed HTTPS origin, or localhost origin using the active listener port.
 */
export const getBaseUrl = (): string => {
  const env = originEnv.parse(process.env);
  if (typeof env.APP_URL === "string" && env.APP_URL !== "") {
    return env.APP_URL;
  }
  if (
    env.VERCEL_ENV === "preview" &&
    typeof env.VERCEL_BRANCH_URL === "string" &&
    env.VERCEL_BRANCH_URL !== ""
  ) {
    return `https://${env.VERCEL_BRANCH_URL}`;
  }
  if (typeof env.VERCEL_URL === "string" && env.VERCEL_URL !== "") {
    return `https://${env.VERCEL_URL}`;
  }
  // Next sets PORT to the actual listener, including --port and automatic fallback.
  const port = process.env.PORT;
  return `http://localhost:${typeof port === "string" && port !== "" ? port : "3000"}`;
};

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Keep share links on the deployed app even when the scaffold has a local URL. */
export const getMetadataBaseUrl = (configuredUrl: string): string => {
  const env = originEnv.parse(process.env);
  if (isNonEmptyString(env.APP_URL)) {
    return env.APP_URL;
  }
  if (env.VERCEL_ENV === "preview") {
    return getBaseUrl();
  }
  const host = new URL(configuredUrl).hostname;
  if (host !== "your-domain.com" && !loopbackHosts.has(host)) {
    return configuredUrl;
  }
  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return env.VERCEL_ENV === "production" && isNonEmptyString(productionHost)
    ? `https://${productionHost}`
    : getBaseUrl();
};

export const getAuthBaseUrl = (configuredUrl: string): string => {
  const env = originEnv.parse(process.env);
  if (isNonEmptyString(env.APP_URL)) {
    return env.APP_URL;
  }
  if (env.VERCEL_ENV === "production") {
    const host = URL.parse(configuredUrl)?.hostname;
    if (isNonEmptyString(host) && !loopbackHosts.has(host)) {
      return configuredUrl;
    }
    const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (isNonEmptyString(productionHost)) {
      return `https://${productionHost}`;
    }
    return isNonEmptyString(env.VERCEL_URL)
      ? `https://${env.VERCEL_URL}`
      : configuredUrl;
  }
  return getBaseUrl();
};
