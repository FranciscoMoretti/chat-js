import { expect, test } from "bun:test";
import {
  scaffoldCompatibilityScope,
  scaffoldValidationPattern,
} from "./scaffold-validation-scope";

const emptyOpenAI =
  "openai: the manifest-derived empty installation typechecks";
const emptyVercel =
  "vercel: the manifest-derived empty installation typechecks";

test("only the root README can skip scaffold validation", () => {
  expect(scaffoldValidationPattern(["README.md"])).toBeNull();
  expect(scaffoldValidationPattern(["apps/chat/README.md"])).not.toBeNull();
  expect(
    scaffoldValidationPattern([
      "README.md",
      ".github/workflows/cli-scaffold.yml",
    ])
  ).not.toBeNull();
});

test("gateway and dependency changes, missing diffs, and empty diffs check all adapters", () => {
  for (const paths of [
    undefined,
    [],
    ["bun.lock"],
    ["packages/registry/package.json"],
    ["packages/registry/src/gateways/litellm/src/gateway.ts"],
    ["apps/chat/chatjs/core/gateway/runtime.ts"],
    ["apps/chat/lib/ai/model-policy.ts"],
    ["apps/board/lib/ai/model-policy.ts"],
    ["packages/agent/next/lib/ai/gateways/models.ts"],
    ["packages/cli/src/helpers/agent-configuration.ts"],
    ["packages/web/next/lib/web-config.ts"],
    ["packages/cli/src/helpers/gateway-provider.ts"],
  ]) {
    const pattern = new RegExp(scaffoldValidationPattern(paths) ?? "^$", "u");
    expect(pattern.test(emptyOpenAI)).toBe(true);
    expect(pattern.test(emptyVercel)).toBe(true);
  }
});

test("changes to known items select their isolated cases plus the default and full preset", () => {
  const pattern = new RegExp(
    scaffoldValidationPattern([
      "packages/registry/src/plugins/projects/plugin.json",
      "packages/registry/src/tools/generate-image/src/tool.ts",
    ]) ?? "^$",
    "u"
  );
  expect(pattern.test(emptyVercel)).toBe(true);
  expect(
    pattern.test("full feature preset: metadata-derived composition typechecks")
  ).toBe(true);
  expect(
    pattern.test("projects: catalog-derived plugin selection typechecks")
  ).toBe(true);
  expect(
    pattern.test("image generation installs and typechecks with viewer=false")
  ).toBe(true);
  expect(
    pattern.test("guest-chat: catalog-derived plugin selection typechecks")
  ).toBe(false);
  expect(pattern.test(emptyOpenAI)).toBe(false);
});

test("sandbox changes select the affected adapter or all adapters for the shared catalog", () => {
  const vercelCase = "native vercel environment generates a type-correct agent";
  const dockerCase = "native docker environment generates a type-correct agent";
  const adapter = new RegExp(
    scaffoldValidationPattern([
      "packages/registry/src/sandboxes/vercel/src/sandbox.ts",
    ]) ?? "^$",
    "u"
  );
  const catalog = new RegExp(
    scaffoldValidationPattern(["packages/registry/src/sandboxes/catalog.ts"]) ??
      "^$",
    "u"
  );
  expect(adapter.test(vercelCase)).toBe(true);
  expect(adapter.test(dockerCase)).toBe(false);
  expect(catalog.test(vercelCase)).toBe(true);
  expect(catalog.test(dockerCase)).toBe(true);
});

test("shared composition changes run the installation matrix and gateway changes run the external adapter", () => {
  expect(
    scaffoldCompatibilityScope([
      "packages/registry/scripts/installation-generator.ts",
    ])
  ).toEqual({ exhaustive: true, externalGateway: false });
  expect(
    scaffoldCompatibilityScope([
      "packages/registry/src/gateways/litellm/src/gateway.ts",
    ])
  ).toEqual({ exhaustive: false, externalGateway: true });
  expect(
    scaffoldCompatibilityScope([
      "packages/registry/src/plugins/projects/plugin.json",
    ])
  ).toEqual({ exhaustive: false, externalGateway: false });
  expect(scaffoldCompatibilityScope()).toEqual({
    exhaustive: true,
    externalGateway: true,
  });
});
