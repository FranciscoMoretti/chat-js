import { builtInGateways } from "../src/gateways/catalog";
import { generateDemo } from "../scripts/demo-generator";
import { createDemoMirror } from "../scripts/demo-mirror";
import { expect, test } from "bun:test";

const GENERATION_TIMEOUT_MS = 60_000;

const required = (
  expected: Readonly<Record<string, string>>,
  file: string
): string => {
  const source = expected[file];
  if (typeof source !== "string") {
    throw new TypeError(`Missing canonical demo file: ${file}`);
  }
  return source;
};

const verifyGatewayAndTool = (
  expected: Readonly<Record<string, string>>
): void => {
  const gateway = builtInGateways.find(
    (item) => item.meta.chatjs.id === "vercel"
  );
  expect(gateway).toBeDefined();
  expect(required(expected, "chatjs/providers/gateway-defaults.ts")).toContain(
    `defaultModel: "${gateway?.meta.chatjs.defaults.defaultModel}"`
  );
  expect(
    required(expected, "chatjs/tools/attach-workspace-file/renderer.tsx")
  ).toContain('from "@/chatjs/shared/artifacts/file-artifact-card"');
};

const verifyPlugins = (expected: Readonly<Record<string, string>>): void => {
  for (const id of ["mcp", "attachment-uploads"]) {
    expect(Object.hasOwn(expected, `chatjs/plugins/${id}/plugin.json`)).toBe(
      true
    );
    expect(required(expected, "chatjs/generated/installed.ts")).toContain(
      `"${id}"`
    );
  }
  expect(required(expected, "chatjs/generated/installed-uploads.ts")).toContain(
    "@/chatjs/plugins/attachment-uploads/conversation/uploads"
  );
};

const verifyEnvironmentBoundaries = (
  expected: Readonly<Record<string, string>>
): void => {
  for (const [file, reader] of [
    ["chatjs/plugins/mcp/setup.ts", "./validate-env"],
    [
      "chatjs/plugins/mcp/oauth/mcp-oauth-provider.ts",
      "@/chatjs/shared/postgres/lock",
    ],
    ["chatjs/shared/postgres/lock.ts", "@/lib/db/client"],
    ["lib/db/client.ts", "./env-schema"],
  ] as const) {
    expect(required(expected, file)).toContain(`from "${reader}"`);
    expect(required(expected, file)).not.toContain('from "@/lib/env"');
  }
  for (const file of [
    "chatjs/plugins/followup-suggestions/generate-suggestions.ts",
    "chatjs/tools/generate-image/image-model.ts",
    "chatjs/tools/generate-video/tool.ts",
  ]) {
    expect(required(expected, file)).not.toContain('from "@/lib/config"');
  }
};

const verifyExcludedFiles = (
  expected: Readonly<Record<string, string>>
): void => {
  for (const file of [
    "chatjs/tools/text-documents/tool.ts",
    "chatjs/tools/code-documents/tool.ts",
    "chatjs/tools/sheet-documents/tool.ts",
    "chatjs/tools/saved-code-execution/tool.ts",
    "chatjs/plugins/slack-documents/slack-store.ts",
    "test-json.ts",
    "chatjs/plugins/test-runtime.ts",
    "composer-controls.ts",
    "composition/custom/custom-tools.ts",
    "composition/custom/custom-ui.ts",
  ]) {
    expect(Object.hasOwn(expected, file)).toBe(false);
  }
};

test(
  "demo stays aligned with full canonical installation source",
  async () => {
    const { files: expected } = await generateDemo();
    const source = Object.fromEntries(expected);
    verifyGatewayAndTool(source);
    verifyPlugins(source);
    verifyEnvironmentBoundaries(source);
    verifyExcludedFiles(source);
    await createDemoMirror().run({ check: true });
  },
  GENERATION_TIMEOUT_MS
);
