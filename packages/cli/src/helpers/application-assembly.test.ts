import { expect, test } from "bun:test";
import {
  applications,
  applicationIds,
  pluginItemFor,
} from "../../../registry/applications";
import { installationSelectionSchema } from "../../../registry/installation";
import {
  agentCapability,
  resolveAgentCapabilities,
} from "../../../registry/agent-capabilities";
import { planApplication } from "./application-assembly";
import preset from "../../../agent/presets/capabilities.json";
import chatPackage from "../../../../apps/chat/package.json";
import boardPackage from "../../../../apps/board/package.json";
import standalone from "../../../agent/scaffold/package.json";
import registry from "../../../registry/package.json";

test("Chat and standalone starters target the registry EVE version, Board meets its extension peer", () => {
  const versions = [
    registry.devDependencies.eve,
    preset.runtime,
    chatPackage.dependencies.eve,
    standalone.dependencies.eve,
  ];
  expect(new Set(versions).size).toBe(1);
  expect(boardPackage.dependencies.eve).toBe("1.28.0");
  expect(boardPackage.dependencies["@eve/board"]).toBe("0.7.0");
});

test.each(applicationIds)(
  "the %s adapter matches its descriptor and channels stay out of EVE installs",
  (id) => {
    const selection = installationSelectionSchema.parse({
      app: { kind: id },
      eve: ["channel/slack", "memory/file"],
    });
    const plan = planApplication(selection, "bun");
    expect(plan.assembly.web?.product).toBe(id === "none" ? undefined : id);
    expect(Boolean(plan.assembly.scaffold)).toBe(!applications[id].web);
    expect(plan.selection.channels).toEqual(["slack"]);
    expect(plan.capabilities.native).toEqual(["memory/file"]);
  }
);

test("Board projects separate required, local and registry items and reject incompatible imports before staging", () => {
  const selection = installationSelectionSchema.parse({
    app: { kind: "board" },
    agent: { disabledDefaultTools: ["tool/web_fetch"] },
    eve: ["tool/glob", "memory/file", "@chatjs/deep-research"],
  });
  const { capabilities } = planApplication(selection, "bun");
  expect(capabilities.native).toEqual([
    "tool/glob",
    "memory/file",
    "@chatjs/deep-research",
  ]);
  expect(capabilities.selected).toContain("tool/glob");
  expect(capabilities.selected).not.toContain("tool/web_fetch");
  expect(capabilities.required).toEqual(["channel/board"]);
  for (const id of [
    "channel/board",
    "tool/agent",
    "@acme/custom",
    "https://example.com/tool.json",
    "channel/web",
  ]) {
    const { issue } = agentCapability("board", id);
    expect(issue).toBeDefined();
    const project = { ...selection, eve: [id] };
    expect(issue).toBe(
      resolveAgentCapabilities("board", project).excluded[0].issue
    );
    expect(() => installationSelectionSchema.parse(project)).toThrow(id);
  }
});

test("Board can run a native worker without Factory while retaining its channel constraints", () => {
  const selection = installationSelectionSchema.parse({
    app: { kind: "board" },
    agent: { defaultTools: false },
    channels: ["slack"],
    eve: ["memory/file"],
  });
  const { capabilities } = planApplication(selection, "bun");
  expect(capabilities.selected).toEqual(["memory/file"]);
  expect(capabilities.required).toEqual(["channel/board"]);
  expect(capabilities.native).toEqual(["memory/file"]);
  expect(agentCapability("board", "tool/bash").kind).toBe("native");
  expect(() =>
    installationSelectionSchema.parse({ ...selection, eve: ["tool/agent"] })
  ).toThrow("tool/agent");
  expect(() =>
    installationSelectionSchema.parse({
      ...selection,
      agent: { approval: "always" },
    })
  ).toThrow("unattended");
  expect(() =>
    installationSelectionSchema.parse({
      app: { kind: "none" },
      agent: { preset: "factory" },
    })
  ).toThrow("preset");
});

test("repository permissions are never inferred from a workflow or a portable preset", () => {
  const board = { app: { kind: "board" } };
  const repository = "integration/board-repository";
  const github = "integration/board-github";
  expect(() =>
    installationSelectionSchema.parse({ ...board, eve: [repository] })
  ).toThrow("requires GitHub sync");
  const workflow = "instructions/board-workflow";
  expect(agentCapability("chat", github).kind).toBe("unavailable");
  expect(
    resolveAgentCapabilities("board", {
      eve: [repository, workflow],
      agent: { defaultTools: false },
    }).selected
  ).toEqual([]);
  expect(() =>
    installationSelectionSchema.parse({ ...board, eve: [workflow] })
  ).toThrow("requires Repository sandbox");
  expect(() =>
    installationSelectionSchema.parse({
      app: { kind: "none" },
      eve: [repository],
    })
  ).toThrow(repository);
  const project = installationSelectionSchema.parse({
    ...board,
    agent: { defaultTools: false },
    eve: [github, repository, workflow],
  });
  expect(planApplication(project, "bun").capabilities.selected).toEqual([
    github,
    repository,
    workflow,
  ]);
  expect(agentCapability("chat", "extension/agent-browser").kind).toBe(
    "native"
  );
});

test("Board Slack mirroring and direct EVE Slack are mutually exclusive", () => {
  const app = { kind: "board" };
  const mirror = "integration/board-slack";
  for (const selection of [
    { app, channels: ["slack"], eve: [mirror] },
    { app, eve: [mirror, "channel/slack"] },
  ]) {
    expect(() => installationSelectionSchema.parse(selection)).toThrow(
      "Slack sync"
    );
  }
  const project = installationSelectionSchema.parse({
    app,
    eve: [mirror, "integration/board-github", "integration/board-repository"],
    channels: ["teams"],
  });
  expect(planApplication(project, "bun").capabilities.selected).toContain(
    mirror
  );
  expect(agentCapability("chat", mirror).kind).toBe("unavailable");
});

test.each(applicationIds)(
  "explicit EVE tools in %s use the native installer, implicit defaults need no files",
  (id) => {
    const app = { kind: id };
    const defaults = planApplication(
      installationSelectionSchema.parse({ app }),
      "bun"
    );
    expect(defaults.capabilities.native).toEqual([]);
    const eve = preset.tools
      .map((tool) => tool.id)
      .filter((tool) => agentCapability(id, tool).issue === undefined);
    const project = planApplication(
      installationSelectionSchema.parse({
        app,
        agent: { defaultTools: false },
        eve,
      }),
      "bun"
    );
    expect(project.capabilities.native).toEqual(eve);
  }
);

test("only a Board repository sandbox overrides the selected bash entry", () => {
  const app = { kind: "board" };
  const eve = [
    "tool/bash",
    "tool/glob",
    "integration/board-github",
    "integration/board-repository",
  ];
  const project = planApplication(
    installationSelectionSchema.parse({ app, eve }),
    "bun"
  );
  expect(project.capabilities.selected).toContain("tool/bash");
  expect(project.capabilities.native).toEqual(["tool/glob"]);
});

test("Multi-Agent contributes routing to the starter’s single EVE Board mount", () => {
  const selection = installationSelectionSchema.parse({
    app: { kind: "board" },
    plugins: ["multi-agent"],
  });
  const plan = planApplication(selection, "bun");
  const plugin = pluginItemFor(applications.board, "multi-agent");
  expect(plan.selection.plugins).toContain("multi-agent");
  expect(plan.capabilities.native).toEqual([]);
  expect(plugin?.meta.chatjs.files).toContain(
    "chatjs/plugins/multi-agent/board/agent-runtime.ts"
  );
  expect(plugin?.meta.chatjs.files).not.toContain("agent/extensions/board.ts");
  expect(plugin?.dependencies).not.toContain("@eve/board@0.7.0");
  expect(pluginItemFor(applications.chat, "multi-agent")).toBeUndefined();
});
