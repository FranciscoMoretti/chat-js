import { authProviders } from "./auth-providers.mts";
import { z } from "zod";

const authenticationConfigSchema = z
  .strictObject({
    github: z.boolean().default(authProviders.github.enabledByDefault),
    google: z.boolean().default(authProviders.google.enabledByDefault),
    vercel: z.boolean().default(authProviders.vercel.enabledByDefault),
  })
  .prefault({});

export const AUTHENTICATION_DEFAULTS = authenticationConfigSchema.parse({});

export const webConfigSchema = z.strictObject({
  appDescription: z.string().default("Powered by ChatJS"),
  appName: z.string().trim().min(1).default("My app"),
  appPrefix: z.string().default("chatjs"),
  appUrl: z.url().optional(),
  restrictedAccess: z.boolean().default(false),
  authentication: authenticationConfigSchema,
});

export type AuthenticationConfig = z.infer<typeof authenticationConfigSchema>;
