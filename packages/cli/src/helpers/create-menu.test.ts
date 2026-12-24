import { pluginFixture } from "../../../registry/test/plugin";

import { factoryProject } from "../../../registry/project-templates";
import { expect, it, spyOn } from "bun:test";
import { rejects } from "node:assert/strict";
import * as clack from "@clack/prompts";
import * as registry from "#cli/registry/shadcn";
import { stdin } from "node:process";
import { createSelectionFromFlags, promptCreateMenu } from "./create-menu";
import { editAgent } from "./create-agent";
import { storageItems } from "../../../registry/src/storage/items";
import { registryResolution } from "#cli/registry/resolution-context";
import { capabilityPolicy } from "../../../registry/agent-capabilities";
import { eveDefaultToolIds } from "../../../registry/agent-configuration";
import { agentPresetIds, agentPresets } from "../../../registry/agent-presets";
import { DEFAULT_PRESET_CONFIG, encodePreset } from "shadcn/preset";
import { ProviderRequirementError } from "#cli/utils/installation-requirements";

const desktopItem = pluginFixture("desktop");

const project = { projectName: "review-app", targetDir: "/unused/review-app" };

it("routes a failed review to the existing File storage menu and validates again before confirmation", async () => {
  const select = spyOn(clack, "select")
    .mockResolvedValueOnce("review")
    .mockResolvedValueOnce("configure")
    .mockResolvedValueOnce("vercel-blob")
    .mockResolvedValueOnce("review")
    .mockResolvedValueOnce("create");
  let reviews = 0;
  try {
    const selection = await createSelectionFromFlags(project.targetDir, {
      attachments: true,
      storageProvider: "memory",
    });
    const blob = storageItems.find(
      (item) => item.name === "vercel-blob-storage"
    );
    if (!blob) {
      throw new Error("Test requires the Vercel Blob registry item.");
    }
    const result = await registryResolution.run(
      new Map([["@chatjs/vercel-blob-storage", blob]]),
      async () =>
        await promptCreateMenu(project, selection, [], async (draft) => {
          reviews += 1;
          if (draft.selection.storage?.source === "memory") {
            throw new ProviderRequirementError(
              "storage",
              "Attachment uploads need persistent storage."
            );
          }
          return await Promise.resolve({
            selection: draft.selection,
            setup: draft.selection.storage?.source,
          });
        })
    );
    expect(select.mock.calls.map(([options]) => options.message)).toEqual([
      "Create review-app",
      "Complete setup before creating the app",
      "Where should the app store files?",
      "Create review-app",
      "Ready to create review-app?",
    ]);
    expect(result.setup).toBe("vercel-blob");
    expect(reviews).toBe(2);
  } finally {
    select.mockRestore();
  }
});

it("keeps explicit plugin flags separate from the default picker", async () => {
  expect(
    await createSelectionFromFlags(project.targetDir, {
      projects: false,
      mcp: true,
      electron: true,
    })
  ).toEqual({
    targets: ["electron"],
    plugins: ["mcp"],
    tools: [],
    gateway: "vercel",
    sandbox: "default",
    storage: { source: "vercel-blob", options: {} },
  });
});

it("honors explicit opt-outs after resolving Board defaults", async () => {
  const selection = await createSelectionFromFlags(project.targetDir, {
    app: "board",
    attachments: false,
  });
  expect(selection.plugins).not.toContain("attachment-uploads");
  expect(selection.plugins).toContain("search");
});

it("configures the Board worker through Board flags and the interactive tool picker", async () => {
  const initial = await createSelectionFromFlags(project.targetDir, {
    app: "board",
    disabledDefaultTool: ["tool/web_fetch"],
    eveItem: ["@chatjs/deep-research"],
  });
  expect(initial.agent?.disabledDefaultTools).toEqual(["tool/web_fetch"]);
  expect(initial.plugins).toEqual([
    "search",
    "image-viewer",
    "video-viewer",
    "attachment-uploads",
    "reactions",
    "device-notifications",
  ]);
  expect(initial.app).toMatchObject({
    kind: "board",
    backend: "managed",
  });
  const select = spyOn(clack, "select");
  for (const answer of [
    "agent",
    "tool",
    "default",
    "back",
    "back",
    "setup",
    "back",
    "review",
    "create",
  ]) {
    select.mockResolvedValueOnce(answer);
  }
  const multi = spyOn(clack, "multiselect").mockResolvedValueOnce([
    "tool/read_file",
    "tool/glob",
  ]);
  try {
    const result = await promptCreateMenu(
      project,
      initial,
      [],
      async ({ selection }) =>
        await Promise.resolve({ selection, setup: selection })
    );
    expect(multi.mock.calls[0]?.[0].initialValues).not.toContain(
      "tool/web_fetch"
    );
    expect(multi.mock.calls[0]?.[0].initialValues).toContain("tool/web_search");
    expect(
      multi.mock.calls[0]?.[0].options.map(({ value }) => value)
    ).toContain("tool/web_fetch");
    expect(select.mock.calls[1]?.[0].options).not.toContainEqual(
      expect.objectContaining({ value: "sandbox" })
    );
    expect(select.mock.calls[2]?.[0].options.map(({ value }) => value)).toEqual(
      ["default", "eve", "back"]
    );
    expect(select.mock.calls[6]?.[0].options).not.toContainEqual(
      expect.objectContaining({ value: "platforms" })
    );
    expect(result.setup.app).toEqual({
      kind: "board",
      backend: "managed",
    });
    expect(result.setup.agent?.defaultTools).toBe(false);
    expect(result.setup.eve).toEqual([
      "@chatjs/deep-research",
      "tool/read_file",
      "tool/glob",
    ]);
  } finally {
    multi.mockRestore();
    select.mockRestore();
  }
});

it("preselects the generated standalone default tools when the agent settings are absent", async () => {
  const selection = await createSelectionFromFlags(project.targetDir, {
    app: "none",
  });
  const select = spyOn(clack, "select")
    .mockResolvedValueOnce("tool")
    .mockResolvedValueOnce("default")
    .mockResolvedValueOnce("back")
    .mockResolvedValueOnce("back");
  const multi = spyOn(clack, "multiselect").mockResolvedValueOnce([
    ...eveDefaultToolIds,
  ]);
  try {
    await editAgent(selection, project.targetDir);
    expect(multi.mock.calls[0]?.[0].initialValues).toEqual([
      ...eveDefaultToolIds,
    ]);
    expect(selection.agent?.defaultTools).toBe(false);
    expect(selection.eve).toEqual([...eveDefaultToolIds]);
  } finally {
    select.mockRestore();
    multi.mockRestore();
  }
});

it("expands presets without a runtime mode or automatic repository access", async () => {
  await Promise.all(
    (["none", "chat", "board"] as const).flatMap((app) =>
      agentPresetIds.map(async (agentPreset) => {
        const draft = await createSelectionFromFlags(".", { app, agentPreset });
        expect(draft.agent).toMatchObject({ defaultTools: false });
        expect(draft.agent).not.toHaveProperty("preset");
        expect(draft.eve).toEqual(agentPresets[agentPreset].items);
      })
    )
  );
  const factory = await createSelectionFromFlags(".", {
    projectTemplate: "factory",
    disabledDefaultTool: ["tool/bash"],
  });
  expect(factory.app).toEqual(factoryProject.app);
  expect(factory.eve).toContain("integration/board-repository");
  expect(factory.eve).not.toContain("tool/bash");
  expect(capabilityPolicy("board").selectable).toEqual(
    eveDefaultToolIds.filter((id) => id !== "tool/agent")
  );
});

it("resolves Board desktop flags and rejects unsupported agent settings", async () => {
  const board = { app: "board" } as const;
  const selection = await createSelectionFromFlags(project.targetDir, {
    ...board,
    agentConfig: { reasoning: "low", defaultTools: true, approval: "never" },
  });
  expect(selection.agent?.reasoning).toBe("low");
  const electron = await createSelectionFromFlags(project.targetDir, {
    ...board,
    electron: true,
  });
  const explicit = await createSelectionFromFlags(project.targetDir, {
    ...board,
    plugin: ["@chatjs/desktop"],
  });
  expect(electron.plugins).not.toContain("desktop");
  expect(electron.targets).toEqual(["electron"]);
  expect(explicit.plugins).toContain("@chatjs/desktop");
  await rejects(
    createSelectionFromFlags(project.targetDir, {
      ...board,
      agentConfig: { approval: "always", defaultTools: true, reasoning: "low" },
    }),
    /Board runs unattended/u
  );
  await rejects(
    createSelectionFromFlags(project.targetDir, {
      ...board,
      disabledDefaultTool: ["tool/web_fetch"],
      eveItem: ["tool/web_fetch"],
    }),
    /Remove the disable override/u
  );
});

it("selects one picker across registry addresses and can remove it in the menu", async () => {
  const initial = await createSelectionFromFlags(project.targetDir, {
    plugin: ["@chatjs/parallel-responses", "projects"],
  });
  expect(initial.plugins).toEqual(["@chatjs/parallel-responses", "projects"]);
  const list = spyOn(registry, "listRegistryItems").mockResolvedValue([]);
  const select = spyOn(clack, "select");
  for (const answer of [
    "plugins",
    "picker",
    "none",
    "back",
    "review",
    "create",
  ]) {
    select.mockResolvedValueOnce(answer);
  }
  try {
    const { setup } = await promptCreateMenu(
      project,
      initial,
      [],
      async ({ selection, useDefaultModelPicker }) => {
        expect(useDefaultModelPicker).toBe(false);
        return await Promise.resolve({ selection, setup: selection.plugins });
      }
    );
    expect(setup).toEqual(["projects"]);
    expect(select.mock.calls[2]?.[0].initialValue).toBe("parallel");
    expect(
      createSelectionFromFlags(project.targetDir, {
        plugin: ["model-picker", "@chatjs/parallel-responses"],
      })
    ).rejects.toThrow("Choose one model picker");
  } finally {
    list.mockRestore();
    select.mockRestore();
  }
});

it("edits registry addresses consistently across plugin groups, platform choices and flags", async () => {
  const list = spyOn(registry, "listRegistryItems").mockResolvedValue([
    desktopItem,
    {
      name: "team-bundle",
      type: "registry:item",
      meta: { chatjs: { kind: "plugin", contractVersion: 4, id: "team" } },
    },
  ]);
  const select = spyOn(clack, "select");
  for (const answer of [
    "plugins",
    "Other plugins",
    "back",
    "platforms",
    "review",
    "create",
  ]) {
    select.mockResolvedValueOnce(answer);
  }
  const multi = spyOn(clack, "multiselect")
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([]);
  try {
    const initial = await createSelectionFromFlags(project.targetDir, {
      electron: true,
      plugin: ["team-bundle", "@chatjs/mcp", "@chatjs/desktop", "@acme/mcp"],
      mcp: false,
    });
    const { setup } = await promptCreateMenu(
      project,
      initial,
      [],
      async ({ selection }) =>
        await Promise.resolve({ selection, setup: selection })
    );
    expect(multi.mock.calls[0]?.[0].initialValues).toEqual([
      "@chatjs/team-bundle",
    ]);
    expect(multi.mock.calls[1]?.[0].initialValues).toEqual(["electron"]);
    expect(setup.targets).toBeUndefined();
    expect(setup.plugins).toEqual(["@chatjs/desktop", "@acme/mcp"]);
  } finally {
    multi.mockRestore();
    select.mockRestore();
    list.mockRestore();
  }
});

it("passes an interactive appearance code to native shadcn and the recipe", async () => {
  const code = encodePreset(DEFAULT_PRESET_CONFIG);
  const select = spyOn(clack, "select")
    .mockResolvedValueOnce("appearance")
    .mockResolvedValueOnce("preset")
    .mockResolvedValueOnce("review")
    .mockResolvedValueOnce("create");
  const text = spyOn(clack, "text").mockResolvedValueOnce(code);
  try {
    const selection = await createSelectionFromFlags(project.targetDir, {});
    const result = await promptCreateMenu(
      project,
      selection,
      ["--base", "radix"],
      async (draft) =>
        await Promise.resolve({ selection: draft.selection, setup: "prepared" })
    );
    expect(result.appearance).toEqual(["--base", "radix", "--preset", code]);
  } finally {
    text.mockRestore();
    select.mockRestore();
  }
});

it("returns from a preset code and registry address without changing the draft", async () => {
  const select = spyOn(clack, "select")
    .mockResolvedValueOnce("appearance")
    .mockResolvedValueOnce("preset")
    .mockResolvedValueOnce("back")
    .mockResolvedValueOnce("agent")
    .mockResolvedValueOnce("tool")
    .mockResolvedValueOnce("media")
    .mockResolvedValueOnce("video")
    .mockResolvedValueOnce("back")
    .mockResolvedValueOnce("back")
    .mockResolvedValueOnce("back")
    .mockResolvedValueOnce("review")
    .mockResolvedValueOnce("create");
  const text = spyOn(clack, "text").mockImplementation(async () => {
    stdin.emit("keypress", undefined, {
      name: "escape",
      sequence: "\u001B",
      meta: true,
    });
    return await Promise.resolve(clack.CANCEL_SYMBOL);
  });
  try {
    const selection = await createSelectionFromFlags(project.targetDir, {});
    const result = await promptCreateMenu(
      project,
      selection,
      [],
      async ({ selection: current }) =>
        await Promise.resolve({ selection: current, setup: current.tools })
    );
    expect(text.mock.calls).toHaveLength(2);
    expect(text.mock.calls[0]?.[0].message).toContain(
      "Enter your shadcn preset code"
    );
    expect(text.mock.calls[1]?.[0].message).toContain(
      "Enter an external video generation tool registry address"
    );
    const menus = select.mock.calls.map(([options]) => options.message);
    expect(
      menus.filter((message) => message.startsWith("Which appearance preset"))
    ).toHaveLength(2);
    expect(
      menus.filter((message) => message.startsWith("Which media tool"))
    ).toHaveLength(2);
    expect(result.appearance).toEqual([]);
    expect(result.setup).toEqual([]);
  } finally {
    text.mockRestore();
    select.mockRestore();
  }
});

it("replays an interactive live EVE item and sign-in selection through the same flags", async () => {
  const { createCatalog } = await import("../../../registry/create-catalog");
  const { parseEveCatalog } = await import("../../../registry/eve-catalog");
  const { selectionCommand, parseCreateFlags } =
    await import("./selection-options");
  const id = "future-category/new-in-catalog";
  const load = spyOn(createCatalog.eveItem.choices, "load").mockResolvedValue(
    parseEveCatalog({ items: [{ name: id, title: "New service" }] })
  );
  const select = spyOn(clack, "select");
  for (const answer of [
    "agent",
    "other",
    "back",
    "setup",
    "auth",
    "restricted",
    "back",
    "review",
    "create",
  ]) {
    select.mockResolvedValueOnce(answer);
  }
  const multi = spyOn(clack, "multiselect")
    .mockResolvedValueOnce([id])
    .mockResolvedValueOnce(["google"]);
  try {
    const initial = await createSelectionFromFlags(project.targetDir, {});
    const { setup } = await promptCreateMenu(
      project,
      initial,
      [],
      async ({ selection }) =>
        await Promise.resolve({ selection, setup: selection })
    );
    expect(multi.mock.calls[0]?.[0].options).toContainEqual({
      value: id,
      label: "New service",
      hint: "",
    });
    const command = selectionCommand("create").parse(
      ["--eve-item", id, "--auth", "google", "--restrict-access"],
      { from: "user" }
    );
    expect(
      await createSelectionFromFlags(
        project.targetDir,
        parseCreateFlags(command.opts())
      )
    ).toEqual(setup);
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    multi.mockRestore();
    select.mockRestore();
    load.mockRestore();
  }
});

it("rejects mismatched app plugins from flags before staging", async () => {
  await rejects(
    createSelectionFromFlags(project.targetDir, {
      app: "board",
      plugin: ["sharing"],
    }),
    /chat app/u
  );
  await rejects(
    createSelectionFromFlags(project.targetDir, {
      app: "chat",
      plugin: ["search-board"],
    }),
    /board app/u
  );
});

it.each(["chat", "board", "none"] as const)(
  "edits the %s model through Agent and preserves unrelated settings",
  async (app) => {
    const selection = await createSelectionFromFlags(project.targetDir, {
      app,
      agentConfig: {
        approval: "never",
        reasoning: "low",
        defaultTools: false,
        limits: { sessionTimeoutMs: 1234 },
      },
    });
    const select = spyOn(clack, "select")
      .mockResolvedValueOnce("model")
      .mockResolvedValueOnce("high")
      .mockResolvedValueOnce("back");
    const text = spyOn(clack, "text").mockResolvedValueOnce("test/model");
    try {
      await editAgent(selection, project.targetDir);
      expect(
        select.mock.calls[0]?.[0].options.some(
          (item) => item.value === "gateway"
        )
      ).toBe(app !== "none");
      expect(selection.agent).toMatchObject({
        model: "test/model",
        reasoning: "high",
        defaultTools: false,
        limits: { sessionTimeoutMs: 1234 },
      });
    } finally {
      text.mockRestore();
      select.mockRestore();
    }
  }
);

it("rejects a malformed model from flags before staging", async () => {
  await rejects(
    createSelectionFromFlags(project.targetDir, {
      app: "chat",
      agentConfig: {
        model: "two words",
        defaultTools: true,
        approval: "never",
        reasoning: "low",
      },
    }),
    /model ID/u
  );
});
