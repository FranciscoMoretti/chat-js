import { expect, test } from "bun:test";
import { rejects } from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { syncApplicationIndex } from "../../../registry/scripts/application-index";
import { defineWebApplication } from "../../../registry/define-application";
import {
  applications,
  hasAppPlugins,
  pluginIssue,
} from "../../../registry/applications";
import { renderModelPolicy } from "./config-builder";
import { webAssembly } from "./web-assembly";

test("a standard web starter can run a native worker without any conversation files", async () => {
  const starter = defineWebApplication("fixture", { label: "Fixture" });
  expect(hasAppPlugins(starter)).toBe(false);
  expect(pluginIssue(starter, { id: "search" })).toContain(
    "does not support plugins"
  );
  const { web } = webAssembly("fixture", starter);
  const cwd = await mkdtemp(path.join(tmpdir(), "web-assembly-"));
  try {
    await web.configure({
      cwd,
      selection: { plugins: [], tools: [], eve: ["tool/web_fetch"] },
      app: "export const config = {};",
    });
    expect(await readFile(path.join(cwd, "app.config.ts"), "utf-8")).toContain(
      "export const config = {};"
    );
    expect(
      await readFile(path.join(cwd, "agent/options.ts"), "utf-8")
    ).toContain("agentOptions");
    expect(await Bun.file(path.join(cwd, "agent.config.ts")).exists()).toBe(
      false
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("a web starter is discovered by directory, and removing it invalidates the index", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "app-discovery-"));
  try {
    const directory = path.join(root, "apps/help-desk");
    const registry = path.join(root, "packages/registry");
    await mkdir(directory, { recursive: true });
    await mkdir(registry, { recursive: true });
    const definition = path.resolve(
      import.meta.dir,
      "../../../registry/define-application.ts"
    );
    await writeFile(
      path.join(directory, "application.mts"),
      `
      import { defineWebApplication } from ${JSON.stringify(definition)};
      export const application = defineWebApplication("help-desk", {label:"Help Desk"});
    `
    );
    await syncApplicationIndex(root, false);
    await syncApplicationIndex(root, true);
    const generated = path.join(registry, "applications.generated.ts");
    const loaded: unknown = await import(generated);
    expect(loaded).toMatchObject({
      webApplications: {
        "help-desk": {
          label: "Help Desk",
          template: "help-desk-app",
          web: true,
        },
      },
    });
    await rm(directory, { recursive: true });
    await rejects(syncApplicationIndex(root, true), /bun template:sync/u);
    await syncApplicationIndex(root, false);
    expect(await readFile(generated, "utf-8")).not.toContain("help-desk");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a third starter gets a model picker without a Chat integration", () => {
  const starter = defineWebApplication("help-desk", {
    label: "Help Desk",
    modelPicker: true,
  });
  const app = starter.selection.parse({
    kind: "help-desk",
    modelIds: ["test/model"],
  });
  expect(renderModelPolicy(app.modelIds)).toContain('modelIds: ["test/model"]');
});

test("Chat writes the conversation allowlist only in the application policy", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "web-picker-"));
  try {
    await mkdir(path.join(cwd, "lib"));
    await webAssembly("chat", applications.chat).web.configure({
      cwd,
      selection: {
        plugins: [],
        tools: [],
        app: { kind: "chat", modelIds: ["test/model"] },
      },
      app: "export const config = {};",
    });
    expect(
      await readFile(path.join(cwd, "lib/model-policy.ts"), "utf-8")
    ).toContain('modelIds: ["test/model"]');
    expect(
      await readFile(path.join(cwd, "agent/options.ts"), "utf-8")
    ).not.toContain("test/model");
    expect(
      await Bun.file(path.join(cwd, "integrations/chat/models.ts")).exists()
    ).toBe(false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
