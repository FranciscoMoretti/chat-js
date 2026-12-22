import { writeProjectFixture } from "../../test/project-fixture";
import { rejects } from "node:assert/strict";
import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";

import path from "node:path";
import { tmpdir } from "node:os";

import { registryResolution } from "#cli/registry/resolution-context";
import { toolDefinitionSchema } from "../../../registry/metadata";

import { planInstallation } from "./installation-plan";

const roots: string[] = [];
afterEach(async (): Promise<void> => {
  await Promise.all(
    roots.splice(0).map(async (root): Promise<void> => {
      await rm(root, { force: true, recursive: true });
    })
  );
});

test("requested plugins can repair incomplete installations while unrelated installs still reject them", async (): Promise<void> => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-plugin-repair-"));
  roots.push(root);
  await writeProjectFixture(root);
  const directory = path.join(root, "chatjs/plugins/team-notes");
  await mkdir(directory, { recursive: true });
  const definition = {
    contractVersion: 4,
    requiresApp: "chat",
    id: "team-notes",
    kind: "plugin",
    files: ["chatjs/plugins/team-notes/router.ts"],
  };
  await writeFile(
    path.join(directory, "plugin.json"),
    JSON.stringify(definition)
  );
  const server = Bun.serve({
    fetch(): Response {
      return Response.json({
        meta: { chatjs: definition },
        name: "team-notes",
        type: "registry:item",
      });
    },
    hostname: "127.0.0.1",
    port: 0,
  });
  try {
    await rejects(
      planInstallation(root, { plugins: [], tools: [] }),
      /installation is incomplete/u
    );
    const plan = await planInstallation(root, {
      plugins: [`http://127.0.0.1:${server.port}/team-notes.json`],
      tools: [],
    });
    expect(plan.plugins.map((plugin) => plugin.id)).toEqual(["team-notes"]);
    expect(await Bun.file(path.join(directory, "router.ts")).exists()).toBe(
      false
    );
  } finally {
    await server.stop(true);
  }
});

test("a picker supplied by registry URL or local file takes precedence over the default", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-plan-picker-"));
  roots.push(root);
  await writeProjectFixture(root);
  const picker = {
    name: "team-picker",
    type: "registry:item",
    meta: {
      chatjs: {
        id: "team-picker",
        kind: "plugin",
        contractVersion: 4,
        requiresApp: "chat",
        files: ["chatjs/plugins/team-picker/conversation/turn-models.ts"],
      },
    },
  };
  const local = path.join(root, "picker.json");
  await writeFile(local, JSON.stringify(picker));
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => Response.json(picker),
  });
  await Promise.all(
    [local, `http://127.0.0.1:${server.port}/custom.json`].map(
      async (source) => {
        const plan = await planInstallation(
          root,
          { plugins: [source], tools: [] },
          { fresh: true, useDefaultModelPicker: true }
        );
        expect(plan.plugins.map(({ id }) => id)).toEqual(["team-picker"]);
        expect(plan.selection.plugins).toEqual([source]);
      }
    )
  );
});

test("records the default picker in the installation plan when requested", async () => {
  const root = await mkdtemp(
    path.join(tmpdir(), "chatjs-plan-picker-default-")
  );
  roots.push(root);
  await writeProjectFixture(root);
  const source = "@chatjs/model-picker";
  const picker = {
    name: "model-picker",
    type: "registry:item" as const,
    meta: {
      chatjs: {
        id: "model-picker",
        kind: "plugin",
        contractVersion: 4,
        requiresApp: "chat",
        files: ["chatjs/plugins/model-picker/conversation/turn-models.ts"],
      },
    },
  };
  await registryResolution.run(new Map([[source, picker]]), async () => {
    const selection = { plugins: [], tools: [] };
    const implicit = await planInstallation(root, selection, {
      fresh: true,
      useDefaultModelPicker: true,
    });
    expect(implicit.plugins.map(({ id }) => id)).toEqual(["model-picker"]);
    expect(implicit.selection.plugins).toEqual(["model-picker"]);
    expect(
      await planInstallation(root, selection, { fresh: true })
    ).toMatchObject({
      plugins: [],
      selection: { plugins: [] },
    });
  });
});

test("plans transitive dependencies and repairs against the complete resulting installation without writing", async (): Promise<void> => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-plan-"));
  roots.push(root);
  await writeProjectFixture(root);
  const reader = toolDefinitionSchema.parse({
    contractVersion: 1,
    id: "fetch-data",
    kind: "tool",
    tools: [{ toolExport: "fetchData" }],
  });
  const documents = toolDefinitionSchema.parse({
    contractVersion: 1,
    id: "report-tools",
    kind: "tool",
    requiresTools: ["fetchData"],
    tools: [{ toolExport: "createReport" }],
  });
  const server = Bun.serve({
    fetch(request: Readonly<Pick<Request, "url">>): Response {
      const isReader = new URL(request.url).pathname.includes("fetch-data");
      const definition = isReader ? reader : documents;
      return Response.json({
        meta: { chatjs: definition },
        name: definition.id,
        registryDependencies: isReader
          ? []
          : [`http://127.0.0.1:${server.port}/fetch-data.json`],
        type: "registry:item",
      });
    },
    hostname: "127.0.0.1",
    port: 0,
  });
  try {
    const source = `http://127.0.0.1:${server.port}`;

    const first = await planInstallation(root, {
      plugins: [],
      tools: [`${source}/report-tools.json`],
    });
    expect(
      first.expected
        .map((item: { readonly id: string }): string => item.id)
        .toSorted()
    ).toEqual(["fetch-data", "report-tools"]);
    expect(
      await Bun.file(path.join(root, "chatjs/generated/tools.ts")).exists()
    ).toBe(false);
    const dir = path.join(root, "chatjs/tools/report-tools");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "chatjs.json"), JSON.stringify(documents));
    await writeFile(
      path.join(dir, "tool.ts"),
      "export const createReport = {};\n"
    );
    await rejects(
      planInstallation(root, { plugins: [], tools: [] }),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow("requires installed tools: fetchData");
        return true;
      }
    );
    const repair = await planInstallation(root, {
      plugins: [],
      tools: [`${source}/fetch-data.json`],
    });
    expect(repair.expected).toEqual([reader]);
    expect(await readFile(path.join(dir, "tool.ts"), "utf-8")).toContain(
      "createReport"
    );
  } finally {
    await server.stop(true);
  }
});

test("validates plugin dependencies and exclusive storage slots before writing", async (): Promise<void> => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-plan-plugin-"));
  roots.push(root);
  await writeProjectFixture(root);
  const server = Bun.serve({
    fetch(request: Readonly<Pick<Request, "url">>): Response {
      const name = new URL(request.url).pathname.slice(1).replace(".json", "");
      const chatjs =
        name === "custom-service"
          ? {
              contractVersion: 4,
              requiresApp: "chat",
              id: "custom-service",
              kind: "plugin",
              requiresPlugins: ["mcp"],
            }
          : {
              contractVersion: name === "mcp" ? 4 : 1,
              id: name,
              kind: name === "mcp" ? "plugin" : "storage",
            };
      return Response.json({
        meta: { chatjs },
        name,
        registryDependencies:
          name === "first"
            ? [`http://127.0.0.1:${server.port}/second.json`]
            : [],
        type: "registry:item",
      });
    },
    hostname: "127.0.0.1",
    port: 0,
  });
  const source = `http://127.0.0.1:${server.port}`;
  try {
    await rejects(
      planInstallation(root, {
        plugins: [`${source}/custom-service.json`],
        tools: [],
      }),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow("requires installed plugin: mcp");
        return true;
      }
    );
    const plan = await planInstallation(root, {
      plugins: [`${source}/mcp.json`, `${source}/custom-service.json`],
      tools: [],
    });
    expect(
      plan.plugins
        .map((plugin: { readonly id: string }): string => plugin.id)
        .toSorted()
    ).toEqual(["custom-service", "mcp"]);
    await rejects(
      planInstallation(root, {
        plugins: [`${source}/mcp.json`],
        gateway: `${source}/mcp.json`,
        tools: [],
      }),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow("Selected gateway item has incompatible ChatJS metadata");
        return true;
      }
    );
    const dir = path.join(root, "chatjs/plugins/mcp");
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, "plugin.json"),
      JSON.stringify({
        contractVersion: 4,
        requiresApp: "chat",
        id: "mcp",
        kind: "plugin",
      })
    );
    expect(
      await planInstallation(root, {
        plugins: [`${source}/custom-service.json`],
        tools: [],
      })
    ).toMatchObject({ plugins: [{ id: "custom-service" }] });
    await rejects(
      planInstallation(root, {
        plugins: [],
        storage: { options: {}, source: `${source}/first.json` },
        tools: [],
      }),
      (reason: unknown) => {
        expect(() => {
          throw reason;
        }).toThrow("Only one storage provider");
        return true;
      }
    );
    expect(
      await Bun.file(
        path.join(root, "chatjs/generated/installed-routers.ts")
      ).exists()
    ).toBe(false);
  } finally {
    await server.stop(true);
  }
});

test("add checks plugins against the installed identity even when the request omits the app", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-add-board-"));
  roots.push(root);
  await writeProjectFixture(root, "board");
  await rejects(
    planInstallation(root, { plugins: ["projects"], tools: [] }),
    /chat app/u
  );
});

const pickerDefinition = (id: string) => ({
  id,
  contractVersion: 4,
  requiresApp: "chat",
  kind: "plugin",
  files: [`chatjs/plugins/${id}/conversation/turn-models.ts`],
});

test("an installed picker blocks a second owner during planning, including with --replace", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-picker-conflict-"));
  roots.push(root);
  await writeProjectFixture(root);
  const directory = path.join(root, "chatjs/plugins/model-picker");
  await mkdir(path.join(directory, "conversation"), { recursive: true });
  await writeFile(
    path.join(directory, "plugin.json"),
    JSON.stringify(pickerDefinition("model-picker"))
  );
  await writeFile(
    path.join(directory, "conversation/turn-models.ts"),
    "export {};"
  );
  const item = path.join(root, "parallel-responses.json");
  await writeFile(
    item,
    JSON.stringify({
      name: "parallel-responses",
      type: "registry:item",
      meta: { chatjs: pickerDefinition("parallel-responses") },
    })
  );
  await Promise.all(
    [true, false].map(async (replace) => {
      await rejects(
        planInstallation(root, { plugins: [item], tools: [] }, { replace }),
        /Only one plugin may supply the turn model picker/u
      );
    })
  );
});

test("an external desktop integration does not select a native target", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-external-desktop-"));
  roots.push(root);
  await writeProjectFixture(root);
  const plugin = {
    id: "team-desktop",
    kind: "plugin",
    contractVersion: 4,
    requiresCapabilities: ["desktop"],
    files: ["chatjs/plugins/team-desktop/auth/provider.ts"],
  };
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () =>
      Response.json({
        meta: { chatjs: plugin },
        name: plugin.id,
        type: "registry:item",
      }),
  });
  const source = `http://127.0.0.1:${server.port}/team-desktop.json`;
  await Promise.all(
    ([{ kind: "board", backend: "postgres" }, { kind: "chat" }] as const).map(
      async (app) => {
        const plan = await planInstallation(
          root,
          { app, plugins: [source], tools: [] },
          { fresh: true }
        );
        expect(plan.selection.targets).toBeUndefined();
        expect(plan.plugins.map(({ id }) => id)).toContain(plugin.id);
        expect(plan.selection.plugins).toEqual([source]);
      }
    )
  );
});
