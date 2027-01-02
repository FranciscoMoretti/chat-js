import { APIError } from "better-auth/api";
import type { ReadonlyNativeSurface } from "./readonly-native-surface";
import { accessEnvSchema, accessPolicy } from "./app-access";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

import { authSessionOptions } from "./auth-session-options";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { serverEnvSchema } from "./env-schema";
import { z } from "zod";
import { lastLoginMethod } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";

import { config } from "./config";
import { getDb } from "./db/client";
import { schema } from "./db/schema";
import { authentication } from "@/integrations/auth/server";
import { getAuthBaseUrl, isPublicAppUrl } from "./url";

export const authBaseUrl = getAuthBaseUrl(config.appUrl);

const credentials = (
  provider: keyof typeof config.authentication,
  clientId?: string,
  clientSecret?: string
) =>
  config.authentication[provider] &&
  isNonEmptyString(clientId) &&
  isNonEmptyString(clientSecret)
    ? { clientId, clientSecret }
    : undefined;

export const appAccess = accessPolicy(
  config.restrictedAccess,
  accessEnvSchema.parse(process.env)
);

const denied = () =>
  new APIError("FORBIDDEN", {
    message: "This account does not have access to this app.",
  });

const authEnv = z.object(serverEnvSchema).pick({
  AUTH_GITHUB_ID: true,
  AUTH_GITHUB_SECRET: true,
  AUTH_GOOGLE_ID: true,
  AUTH_GOOGLE_SECRET: true,
  AUTH_SECRET: true,
  DATABASE_URL: true,
  NODE_ENV: true,
  VERCEL_APP_CLIENT_ID: true,
  VERCEL_APP_CLIENT_SECRET: true,
  VERCEL_URL: true,
});

const createAuth = () => {
  const env = authEnv.parse(process.env);
  return betterAuth({
    databaseHooks: config.restrictedAccess
      ? {
          user: {
            create: {
              // oxlint-disable-next-line eslint/require-await -- Better Auth requires an async hook even when the profile check needs no I/O.
              before: async (user) => {
                if (!appAccess.allows(user)) {
                  throw denied();
                }
              },
            },
          },
          session: {
            create: {
              before: async (session, ctx) => {
                const account = await ctx?.context.internalAdapter.findUserById(
                  session.userId
                );
                if (!account || !appAccess.allows(account)) {
                  throw denied();
                }
              },
            },
          },
        }
      : undefined,
    baseURL: authBaseUrl,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    plugins: [lastLoginMethod(), nextCookies(), ...authentication.plugins],
    secret: env.AUTH_SECRET,

    ...authSessionOptions({
      baseUrl: authBaseUrl,
      databaseUrl: env.DATABASE_URL,
      development: env.NODE_ENV === "development",
    }),

    socialProviders: {
      github: credentials("github", env.AUTH_GITHUB_ID, env.AUTH_GITHUB_SECRET),
      google: credentials("google", env.AUTH_GOOGLE_ID, env.AUTH_GOOGLE_SECRET),
      vercel: credentials(
        "vercel",
        env.VERCEL_APP_CLIENT_ID,
        env.VERCEL_APP_CLIENT_SECRET
      ),
    },
    trustedOrigins: [
      authBaseUrl,
      // Vercel URL for preview branches
      ...(isNonEmptyString(env.VERCEL_URL)
        ? [`https://${env.VERCEL_URL}`]
        : []),
      ...(isPublicAppUrl(config.appUrl) ? [config.appUrl] : []),
      ...authentication.trustedOrigins,
    ],
  });
};

type Auth = ReturnType<typeof createAuth>;
let auth: Auth | undefined;
export const getAuth = (): Auth => (auth ??= createAuth());
export type Session = Auth["$Infer"]["Session"];

// Existing sessions must follow later policy changes, including a removed
// contractor. A cached identity is insufficient when access depends on email.
export const getAppSession = async (input: {
  headers: ReadonlyNativeSurface<Headers>;
  query?: { disableCookieCache?: boolean };
}) => {
  const session = await getAuth().api.getSession(
    config.restrictedAccess
      ? { headers: input.headers, query: { disableCookieCache: true } }
      : input
  );
  return session && appAccess.allows(session.user) ? session : null;
};
