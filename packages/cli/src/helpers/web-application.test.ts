import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineApplication } from "../../../registry/define-application";
import { hasAppPlugins, pluginIssue } from "../../../registry/applications";
import { webAssembly } from "./web-application";

test("a standard web starter can run a native worker without any conversation files", async () => {
  const starter = defineApplication((z) => ({
    selection: z.strictObject({ kind: z.literal("fixture") }),
    label: "Fixture",
    web: true,
    dependencies: ["database"],
    infrastructure: { database: true, files: true, sandbox: false },
    modelPicker: false,
    desktop: false,
    setup: [],
    template: "fixture-app",
    workerRoot: ".",
    chatSdk: "4.44.0",
    interactiveApproval: true,
    requiresBun: false,
    optional: [],
    required: [],
    unavailable: {},
  }));
  expect(hasAppPlugins(starter)).toBe(false);
  expect(pluginIssue(starter, { id: "search" })).toContain("conversation host");
  const { web } = webAssembly("fixture", starter);
  const cwd = await mkdtemp(path.join(tmpdir(), "web-assembly-"));
  try {
    await web.configure({
      cwd,
      selection: { plugins: [], tools: [], eve: ["tool/web_fetch"] },
      app: "export const config = {};",
      agent: "export const ai = {};",
      gateway: "vercel",
      defaultModel: "test",
    });
    expect(await readFile(path.join(cwd, "app.config.ts"), "utf-8")).toContain(
      'dependencies: ["database"]'
    );
    expect(
      await readFile(path.join(cwd, "agent.config.ts"), "utf-8")
    ).toContain("agentOptions");
    expect(
      await Bun.file(path.join(cwd, "integrations/chat/models.ts")).exists()
    ).toBe(false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
