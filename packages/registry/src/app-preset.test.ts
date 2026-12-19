import {
  applications,
  pluginIssue,
  requestedPluginIssue,
  hasAppPlugins,
} from "../applications";
import { defineApplication } from "../define-application";
import { expect, test } from "bun:test";
import {
  encodeAppPreset,
  decodeAppPreset,
  readInstallationInput,
} from "../app-preset";
import { applyAgentPreset } from "../agent-presets";
import { resolveProject } from "../project-plan";
import { installationSelectionSchema } from "../installation";

test("complete agent configuration round trips Unicode, skills and public provider options", () => {
  const selection = installationSelectionSchema.parse({
    gateway: "vercel",
    tools: ["generate-image", "@custom/tool"],
    storage: { source: "s3", options: { bucket: "team’s files" } },
    eve: ["@skills/vercel-labs/agent-skills/vercel-react-best-practices"],
    agent: {
      model: "provider/model",
      disabledDefaultTools: ["tool/bash"],
    },
  });
  expect(decodeAppPreset(encodeAppPreset(selection))).toEqual(selection);
  expect(readInstallationInput(JSON.stringify(selection))).toEqual(selection);
});

test("rejects an invalid default tool ID or an install in a disabled tool slot", () => {
  expect(() =>
    installationSelectionSchema.parse({
      agent: { disabledDefaultTools: ["tool/../../agent"] },
    })
  ).toThrow();
  expect(() =>
    installationSelectionSchema.parse({
      agent: { disabledDefaultTools: ["tool/bash"] },
      eve: ["tool/bash"],
    })
  ).toThrow("Remove the disable override before installing tool/bash.");
});

test("obsolete presets and invalid authored configuration fail instead of losing choices", () => {
  for (const input of ["a9p", "agent2_abc", "agent1_!", "agent1_e30="]) {
    expect(() => decodeAppPreset(input)).toThrow();
  }
  expect(() =>
    installationSelectionSchema.parse({ agent: { apiKey: "secret" } })
  ).toThrow();
  for (const field of ["instructions", "skills", "specialists"]) {
    expect(() =>
      installationSelectionSchema.parse({ agent: { [field]: [] } })
    ).toThrow();
  }
});

test("Research exports portable intent while Chat installs a single account tool", () => {
  const manual = installationSelectionSchema.parse({
    tools: ["generate-image"],
    eve: ["memory/file"],
  });
  const plan = resolveProject(applyAgentPreset(manual, "research"));
  expect(plan.distribution.tools).toEqual([
    "generate-image",
    "@chatjs/deep-research",
  ]);
  expect(plan.capabilities.native).not.toContain("@chatjs/deep-research");
  const reopened = decodeAppPreset(encodeAppPreset(plan.selection));
  expect(reopened.eve).toContain("@chatjs/deep-research");
  const general = resolveProject(applyAgentPreset(reopened, "general"));
  expect(general.selection.eve).toContain("memory/file");
  expect(general.distribution.tools).toEqual(["generate-image"]);
  expect(general.selection.eve).not.toContain("@chatjs/deep-research");
  const explicit = applyAgentPreset(
    { ...manual, tools: ["deep-research"] },
    "research"
  );
  expect(explicit.eve).not.toContain("@chatjs/deep-research");
  expect(applyAgentPreset(explicit, "general").tools).toEqual([
    "deep-research",
  ]);
});

test("presets cannot smuggle a plugin into an incompatible host", () => {
  const app = { kind: "board", backend: "postgres" } as const;
  for (const id of ["projects", "sharing"]) {
    expect(() =>
      readInstallationInput(JSON.stringify({ app, plugins: [`@chatjs/${id}`] }))
    ).toThrow("conversation host");
  }
  expect(() => readInstallationInput('{"plugins":["search-board"]}')).toThrow(
    "board host"
  );
  const valid = {
    app,
    plugins: [
      "@chatjs/search",
      "image-viewer",
      "@chatjs/video-viewer",
      "spreadsheet-viewer",
      "feedback",
      "streamdown-math",
      "@chatjs/streamdown-mermaid",
    ],
    tools: [],
  };
  expect(decodeAppPreset(encodeAppPreset(valid))).toEqual(valid);
});

test("a new web starter opts into its own slot contract without an installer allowlist", () => {
  const starter = defineApplication((z) => ({
    ...applications.chat,
    selection: z.strictObject({ kind: z.literal("notebook") }),
    label: "Notebook",
    template: "notebook-app",
    plugins: { host: "notebook" },
  }));
  expect(requestedPluginIssue(starter, "@custom/index")).toBeUndefined();
  expect(
    pluginIssue(starter, { id: "index", requiresHost: "notebook" })
  ).toBeUndefined();
  expect(
    pluginIssue(starter, { id: "history", requiresHost: "notebook" })
  ).toBeUndefined();
  expect(requestedPluginIssue(starter, "search-board")).toContain("board host");
  expect(requestedPluginIssue(starter, "search")).toContain(
    "conversation host"
  );
  expect(requestedPluginIssue(starter, "image-viewer")).toContain(
    "file-viewer-actions"
  );
  for (const id of ["streamdown-math", "@chatjs/streamdown-mermaid"]) {
    expect(requestedPluginIssue(starter, id)).toContain("markdown");
    for (const app of [applications.chat, applications.board]) {
      expect(requestedPluginIssue(app, id)).toBeUndefined();
      expect(app.plugins.defaults).not.toContain(id.split("/").at(-1));
    }
  }
  const files = {
    ...starter,
    plugins: { host: "notebook", capabilities: ["file-viewer-actions"] },
  };
  for (const id of [
    "image-viewer",
    "@chatjs/video-viewer",
    "spreadsheet-viewer",
  ]) {
    expect(requestedPluginIssue(files, id)).toBeUndefined();
    expect(requestedPluginIssue(applications.none, id)).toContain(
      "file-viewer-actions"
    );
  }
  expect(
    pluginIssue(files, {
      id: "editor",
      requiresCapabilities: ["file-viewer-actions", "editing"],
    })
  ).toContain("editing");
  expect(
    pluginIssue(files, {
      id: "gallery",
      requiresHost: "conversation",
      requiresCapabilities: ["file-viewer-actions"],
    })
  ).toContain("conversation host");
  const plain = { ...starter, plugins: undefined };
  expect(hasAppPlugins(plain)).toBe(false);
  expect(requestedPluginIssue(plain, "@custom/index")).toBeDefined();
});

test("Electron requires Desktop without changing the editable plugin selection", () => {
  for (const plugins of [[], ["desktop"], ["@chatjs/desktop"]]) {
    const selection = installationSelectionSchema.parse({
      plugins,
      targets: ["electron"],
    });
    const plan = resolveProject(decodeAppPreset(encodeAppPreset(selection)));
    expect(plan.selection).toEqual(selection);
    expect(plan.distribution.plugins).toEqual(
      plugins.length ? plugins : ["desktop"]
    );
  }
  const web = resolveProject(
    installationSelectionSchema.parse({ plugins: ["desktop"] })
  );
  expect(web.selection.targets).toBeUndefined();
});

test("Electron is available on Board and unavailable to standalone agents", () => {
  expect(
    installationSelectionSchema.parse({
      app: { kind: "board", backend: "postgres" },
      targets: ["electron"],
    }).targets
  ).toEqual(["electron"]);
  expect(() =>
    installationSelectionSchema.parse({
      app: { kind: "none" },
      targets: ["electron"],
    })
  ).toThrow("does not support the Electron desktop companion");
});
