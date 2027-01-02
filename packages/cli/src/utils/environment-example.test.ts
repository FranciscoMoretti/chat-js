import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";

import path from "node:path";
import { tmpdir } from "node:os";

import {
  planEnvironment,
  updateEnvironmentExample,
} from "./environment-example";

test("replacement updates owned credential examples while preserving user entries and real credentials", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-env-example-"));
  const example = path.join(cwd, ".env.example");
  const local = path.join(cwd, ".env.local");
  try {
    await writeFile(
      example,
      "# My configuration\nCUSTOM=value\nFIRECRAWL_API_KEY=example-only\n"
    );
    await writeFile(local, "TAVILY_API_KEY=local-fixture\n");
    await updateEnvironmentExample(cwd, "installed-capabilities", [
      "TAVILY_API_KEY",
    ]);
    await updateEnvironmentExample(cwd, "installed-capabilities", [
      "FIRECRAWL_API_KEY",
    ]);
    const result = await readFile(example, "utf-8");
    expect(result).toStartWith(
      "# My configuration\nCUSTOM=value\nFIRECRAWL_API_KEY=example-only\n"
    );
    expect(result).not.toContain("TAVILY_API_KEY=");
    expect(await readFile(local, "utf-8")).toBe(
      "TAVILY_API_KEY=local-fixture\n"
    );
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
});
test("independent provider sections retain shared credentials and preserve unmarked legacy entries", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-shared-env-"));
  const file = path.join(cwd, ".env.example");
  try {
    await writeFile(file, "OPENAI_API_KEY=legacy-example\n");
    await updateEnvironmentExample(cwd, "storage-provider", [
      "VERCEL_OIDC_TOKEN",
      "BLOB_STORE_ID",
    ]);
    await updateEnvironmentExample(cwd, "gateway-provider", [
      "VERCEL_OIDC_TOKEN",
      "AI_GATEWAY_API_KEY",
    ]);
    const both = await readFile(file, "utf-8");
    expect(both.match(/^VERCEL_OIDC_TOKEN=$/gmu)).toHaveLength(1);
    await updateEnvironmentExample(cwd, "storage-provider", ["AWS_REGION"]);
    expect(await readFile(file, "utf-8")).toMatch(/^VERCEL_OIDC_TOKEN=$/mu);
    await updateEnvironmentExample(cwd, "storage-provider", [
      "VERCEL_OIDC_TOKEN",
      "BLOB_STORE_ID",
    ]);
    await updateEnvironmentExample(cwd, "gateway-provider", ["OPENAI_API_KEY"]);
    const result = await readFile(file, "utf-8");
    await updateEnvironmentExample(cwd, "storage-provider", [
      "BLOB_STORE_ID",
      "VERCEL_OIDC_TOKEN",
    ]);
    expect(await readFile(file, "utf-8")).toBe(result);
    expect(result).toContain("VERCEL_OIDC_TOKEN=");
    expect(result).not.toContain("AI_GATEWAY_API_KEY=");
    expect(result).toStartWith("OPENAI_API_KEY=legacy-example\n");
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
});

test("connected Board sync keeps only local credentials and leaves developer entries intact", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-connected-env-"));
  const file = path.join(cwd, ".env.example");
  const custom = "CUSTOM=value\nUSER_OWNED=example\n";
  const tools = [{ envRequirements: [{ options: [["REMOTE_SECRET"]] }] }];
  const plugins = [
    {
      requiresGateway: true,
      envRequirements: [{ options: [["PLUGIN_SECRET"]] }],
    },
  ];
  try {
    await writeFile(file, custom);
    await writeFile(
      path.join(cwd, "package.json"),
      JSON.stringify({
        chatjs: { app: "board", backend: "managed", connectAgent: true },
      })
    );
    await mkdir(path.join(cwd, "chatjs/providers"), { recursive: true });
    await writeFile(
      path.join(cwd, "chatjs/providers/gateway-defaults.ts"),
      'export const gatewayEnvVariables = ["CUSTOM_GATEWAY_KEY", "USER_OWNED"] as const;\nthrow new Error("do not run provider code");'
    );
    const added = await planEnvironment(cwd, plugins, tools);
    expect(added).toContain("CUSTOM_GATEWAY_KEY=");
    expect(added).toContain("PLUGIN_SECRET=");
    expect(added).not.toContain("REMOTE_SECRET");
    await writeFile(file, added ?? "");
    expect(await planEnvironment(cwd, plugins, tools)).toBeNull();
    const removed = await planEnvironment(cwd, [], tools);
    expect(removed).toStartWith(custom);
    expect(removed).not.toContain("CUSTOM_GATEWAY_KEY");
    expect(removed).not.toContain("PLUGIN_SECRET");
    await writeFile(file, removed ?? "");
    expect(await planEnvironment(cwd, [], tools)).toBeNull();
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
});
