import { z } from "zod";

const createAcceptedAttachmentTypesSchema = (): z.ZodObject<{
  "application/pdf": z.ZodArray<z.ZodString>;
  "image/jpeg": z.ZodArray<z.ZodString>;
  "image/png": z.ZodArray<z.ZodString>;
}> =>
  z.object({
    "application/pdf": z.array(z.string()),
    "image/jpeg": z.array(z.string()),
    "image/png": z.array(z.string()),
  });

const attachmentsConfigObjectSchema = z.object({
  acceptedTypes: createAcceptedAttachmentTypesSchema().describe(
    "Accepted MIME types with their file extensions"
  ),
  maxBytes: z.number().describe("Max file size in bytes after compression"),
  maxDimension: z.number().describe("Max image dimension"),
});

const BYTES_PER_KIBIBYTE = 1024;
const ATTACHMENTS_DEFAULTS = {
  acceptedTypes: {
    "application/pdf": [".pdf"],
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
  },
  maxBytes: BYTES_PER_KIBIBYTE * BYTES_PER_KIBIBYTE,
  maxDimension: 2048,
};

const attachmentsConfigSchema =
  attachmentsConfigObjectSchema.default(ATTACHMENTS_DEFAULTS);

const featuresConfigObjectSchema = z.strictObject({
  parallelResponses: z
    .boolean()
    .default(true)
    .describe(
      "Show multi-response selection when Parallel Responses is installed"
    ),
});

const FEATURES_DEFAULTS = {
  parallelResponses: true,
};

const featuresConfigSchema =
  featuresConfigObjectSchema.default(FEATURES_DEFAULTS);

const authenticationConfigObjectSchema = z.object({
  github: z
    .boolean()
    .describe("GitHub OAuth (requires AUTH_GITHUB_ID + AUTH_GITHUB_SECRET)"),
  google: z
    .boolean()
    .describe("Google OAuth (requires AUTH_GOOGLE_ID + AUTH_GOOGLE_SECRET)"),
  vercel: z
    .boolean()
    .describe(
      "Vercel OAuth (requires VERCEL_APP_CLIENT_ID + VERCEL_APP_CLIENT_SECRET)"
    ),
});

const AUTHENTICATION_DEFAULTS = {
  github: true,
  google: false,
  vercel: false,
};

const authenticationConfigSchema = authenticationConfigObjectSchema.default(
  AUTHENTICATION_DEFAULTS
);

const webDescriptionSchema = z.object({
  appDescription: z.string().default("AI chat powered by ChatJS"),
  appName: z.string().default("My AI Chat"),
  appPrefix: z.string().default("chatjs"),
  appTitle: z
    .string()
    .optional()
    .describe("Browser tab title (defaults to appName)"),
  appUrl: z.url().default("https://your-domain.com"),
  attachments: attachmentsConfigObjectSchema,
  authentication: authenticationConfigObjectSchema,
  features: featuresConfigObjectSchema,
});

const webConfigSchema = z.object({
  appDescription: z.string().default("AI chat powered by ChatJS"),
  appName: z.string().default("My AI Chat"),
  appPrefix: z.string().default("chatjs"),
  appTitle: z
    .string()
    .optional()
    .describe("Browser tab title (defaults to appName)"),
  appUrl: z.url().default("https://your-domain.com"),
  attachments: attachmentsConfigSchema,
  authentication: authenticationConfigSchema,
  features: featuresConfigSchema,
});

export type AuthenticationConfig = z.infer<typeof authenticationConfigSchema>;
export type AppConfig = z.input<typeof webConfigSchema>;

export {
  webDescriptionSchema,
  webConfigSchema,
  ATTACHMENTS_DEFAULTS,
  attachmentsConfigObjectSchema,
  attachmentsConfigSchema,
  AUTHENTICATION_DEFAULTS,
  authenticationConfigObjectSchema,
  authenticationConfigSchema,
  featuresConfigObjectSchema,
  featuresConfigSchema,
};
