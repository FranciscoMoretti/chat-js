import { APIError } from "better-auth/api";
import type { ReadonlyNativeSurface } from "./readonly-native-surface";
import { accessPolicy } from "./app-access";
import { restrictedAccess } from "./access-config";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

import { authSessionOptions } from "./auth-session-options";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { env } from "@/lib/env";
import { lastLoginMethod } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";

import { config } from "./config";
import { db } from "./db/client";
import { schema } from "./db/schema";
import { authentication } from "@/integrations/auth/server";
import { getAuthBaseUrl } from "./url";

export const authBaseUrl = getAuthBaseUrl(config.appUrl);

interface SocialProviderCredentials {
  clientId: string;
  clientSecret: string;
}

export const appAccess = accessPolicy(restrictedAccess, env);

const denied = () =>
  new APIError("FORBIDDEN", {
    message: "This account does not have access to this app.",
  });

export const auth = betterAuth({
  databaseHooks: restrictedAccess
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
  database: drizzleAdapter(db, {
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

  socialProviders: ((): {
    readonly github: SocialProviderCredentials | undefined;
    readonly google: SocialProviderCredentials | undefined;
    readonly vercel: SocialProviderCredentials | undefined;
  } => {
    const googleId = env.AUTH_GOOGLE_ID;
    const googleSecret = env.AUTH_GOOGLE_SECRET;
    const githubId = env.AUTH_GITHUB_ID;
    const githubSecret = env.AUTH_GITHUB_SECRET;
    const vercelId = env.VERCEL_APP_CLIENT_ID;
    const vercelSecret = env.VERCEL_APP_CLIENT_SECRET;

    const google =
      typeof googleId === "string" &&
      googleId.length > 0 &&
      typeof googleSecret === "string" &&
      googleSecret.length > 0
        ? { clientId: googleId, clientSecret: googleSecret }
        : undefined;

    const github =
      typeof githubId === "string" &&
      githubId.length > 0 &&
      typeof githubSecret === "string" &&
      githubSecret.length > 0
        ? { clientId: githubId, clientSecret: githubSecret }
        : undefined;

    const vercel =
      typeof vercelId === "string" &&
      vercelId.length > 0 &&
      typeof vercelSecret === "string" &&
      vercelSecret.length > 0
        ? { clientId: vercelId, clientSecret: vercelSecret }
        : undefined;

    return { github, google, vercel };
  })(),
  trustedOrigins: [
    authBaseUrl,
    // Vercel URL for preview branches
    ...(isNonEmptyString(env.VERCEL_URL) ? [`https://${env.VERCEL_URL}`] : []),
    config.appUrl,
    ...authentication.trustedOrigins,
  ],
});

// Infer session type from the auth instance for type safety
export type Session = typeof auth.$Infer.Session;

// Existing sessions must follow later policy changes, including a removed
// contractor. A cached identity is insufficient when access depends on email.
export const getAppSession = async (input: {
  headers: ReadonlyNativeSurface<Headers>;
  query?: { disableCookieCache?: boolean };
}) => {
  const session = await auth.api.getSession(
    restrictedAccess
      ? { headers: input.headers, query: { disableCookieCache: true } }
      : input
  );
  return session && appAccess.allows(session.user) ? session : null;
};
