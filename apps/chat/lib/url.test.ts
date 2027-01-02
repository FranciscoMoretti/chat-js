import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { webConfigSchema } from "./web-config";
import { authSessionOptions } from "./auth-session-options";
import { getAuthBaseUrl, getBaseUrl, getMetadataBaseUrl } from "./url";

beforeEach(() => {
  vi.stubEnv("APP_URL", undefined);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_BRANCH_URL", "branch.example.com");
  vi.stubEnv("VERCEL_URL", "deployment.example.com");
});
it("preserves explicitly configured origins", () => {
  vi.stubEnv("APP_URL", "https://custom.example.com");
  expect(getBaseUrl()).toBe("https://custom.example.com");
});
it("does not use the preview branch hostname outside previews", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  expect(getBaseUrl()).toBe("https://deployment.example.com");
});

it("uses the same deployment origin for sign-in and metadata without an authored URL", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "board.example.org");
  const { appUrl } = webConfigSchema.parse({});
  expect(getAuthBaseUrl(appUrl)).toBe("https://board.example.org");
  expect(getMetadataBaseUrl(appUrl)).toBe(getAuthBaseUrl(appUrl));
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
  expect(getAuthBaseUrl(appUrl)).toBe("https://deployment.example.com");
});

it("shares the configured URL between account callbacks and hosted routes", () => {
  const scaffoldDefault = "http://localhost:3000";
  expect(getAuthBaseUrl(scaffoldDefault)).toBe("https://branch.example.com");

  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "project.example.com");
  expect(getAuthBaseUrl(scaffoldDefault)).toBe("https://project.example.com");
  expect(getAuthBaseUrl("https://custom.example.com")).toBe(
    "https://custom.example.com"
  );

  vi.stubEnv("APP_URL", "https://explicit.example.com");
  expect(getAuthBaseUrl(scaffoldDefault)).toBe("https://explicit.example.com");
});

it.each(["http://localhost:3000", "http://127.0.0.1:3229"])(
  "resolves deployed metadata for the starter URL %s",
  (url) => {
    expect(getMetadataBaseUrl(url)).toBe("https://branch.example.com");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "project.example.com");
    expect(getMetadataBaseUrl(url)).toBe("https://project.example.com");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
    expect(getMetadataBaseUrl(url)).toBe("https://deployment.example.com");
    vi.stubEnv("APP_URL", "https://public.example.com");
    expect(getMetadataBaseUrl(url)).toBe("https://public.example.com");
  }
);

it("preserves a configured public domain on self-hosted installations", () => {
  vi.stubEnv("VERCEL_ENV", undefined);
  expect(getMetadataBaseUrl("https://custom.example.com")).toBe(
    "https://custom.example.com"
  );
});

afterEach(() => vi.unstubAllEnvs());

const localPrefix = (): string =>
  authSessionOptions({
    baseUrl: getBaseUrl(),
    databaseUrl: "postgres://dev:secret@localhost:5432/chat",
    development: true,
  }).advanced.cookiePrefix;

it("isolates direct Next starts using the actual listener port without APP_URL", () => {
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("VERCEL_URL", "");
  vi.stubEnv("PORT", "3100");
  expect(getBaseUrl()).toBe("http://localhost:3100");
  const first = localPrefix();
  vi.stubEnv("PORT", "3200");
  expect(getBaseUrl()).toBe("http://localhost:3200");
  expect(localPrefix()).not.toBe(first);
  vi.stubEnv("PORT", undefined);
  expect(getBaseUrl()).toBe("http://localhost:3000");
});
