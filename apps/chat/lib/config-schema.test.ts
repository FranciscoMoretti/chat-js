import { defineModelPolicy } from "./ai/model-policy";
import { catalogPolicySchema } from "./ai/gateways/models";

import { expect, test, vi } from "vitest";
import { gatewayModelDefaults } from "@/chatjs/providers/gateway-defaults";

test("web model settings are independent of installed features", () => {
  const input = {
    curatedDefaults: [gatewayModelDefaults.defaultModel],
  } as const;
  const config = catalogPolicySchema.parse(input);
  expect(config.curatedDefaults).toEqual(input.curatedDefaults);
  expect(config).not.toHaveProperty("tools");
  expect(
    catalogPolicySchema.safeParse({
      tools: { aiTitles: { default: "example/model" } },
    }).success
  ).toBe(false);
});
test("picker policy validates dynamic IDs and keeps the allowlist independent of the gateway default", () => {
  const model = "fixture/new-model-reasoning";
  expect(defineModelPolicy({ model, modelIds: [model] })).toMatchObject({
    model,
    modelIds: [model],
  });
  expect(() => defineModelPolicy({ model: " " })).toThrow();
  expect(() => defineModelPolicy({ modelIds: [""] })).toThrow();
});

test("shared model policy rejects picker-only keys and obsolete workflow settings", () => {
  expect(catalogPolicySchema.safeParse({ modelIds: ["model"] }).success).toBe(
    false
  );
  expect(
    catalogPolicySchema.safeParse({ workflows: { title: "orphan" } }).success
  ).toBe(false);
});

test("the browser config validates public settings without agent or credential fields", async () => {
  const { config } = await import("./config");
  const { webConfigSchema } = await import("./web-config");
  expect(config).not.toHaveProperty("ai");
  const defaults = webConfigSchema.parse({});
  expect(defaults.restrictedAccess).toBe(false);
  expect(
    webConfigSchema.parse({ restrictedAccess: true }).restrictedAccess
  ).toBe(true);
  expect(
    webConfigSchema.parse({ authentication: { google: true } }).authentication
  ).toEqual({ github: true, google: true, vercel: false });
  expect(
    webConfigSchema.parse({ authentication: { github: false } }).authentication
      .github
  ).toBe(false);
  expect(defaults).not.toHaveProperty("appUrl");
  expect(webConfigSchema.parse({ appName: "Studio" }).appName).toBe("Studio");
  for (const unexpected of [
    { ai: { gateway: "private" } },
    { secret: "private" },
    { authentication: { gitub: true } },
    { attachments: { maxBytes: 128 } },
    { appTitle: "Title" },
    { appUrl: "invalid" },
  ]) {
    expect(webConfigSchema.safeParse(unexpected).success).toBe(false);
  }
  expect(webConfigSchema.safeParse({ appName: "  " }).success).toBe(false);
});

test("web preferences do not load plugin registrations or worker settings", async () => {
  vi.resetModules();
  vi.doMock("@/chatjs/generated/installed", () => {
    throw new Error("Web preferences should not load plugin registrations");
  });
  vi.doMock("@/agent/options", () => {
    throw new Error("Worker settings reached the browser config");
  });
  try {
    const { config } = await import("./config");
    expect(config).not.toHaveProperty("features");
  } finally {
    vi.doUnmock("@/chatjs/generated/installed");
    vi.doUnmock("@/agent/options");
    vi.resetModules();
  }
});
