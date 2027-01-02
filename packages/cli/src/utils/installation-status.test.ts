import { writeProjectFixture } from "../../test/project-fixture";
import { rejects } from "node:assert/strict";
import { afterEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { planSync } from "./composition";
import { directoryFiles } from "./installation-files";
import {
  installationStatus,
  formatInstallationStatus,
} from "./installation-status";
import { recordInstalledSource, sourceBaselineFile } from "./source-receipt";
import { loadSourceFormatter } from "./source-formatter";
import { removePlugins } from "./remove-plugins";

// These tests include a fresh Bun process and its dependency imports.
const CLI_PROCESS_TEST_TIMEOUT_MS = 30_000;

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map(async (root) => {
      await rm(root, { recursive: true, force: true });
    })
  );
});
const fixture = async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-status-"));
  roots.push(root);
  await writeProjectFixture(root);
  await mkdir(path.join(root, "chatjs/plugins/alpha"), { recursive: true });
  return root;
};
const put = async (root: string, file: string, source: string) => {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), source);
};
const snapshot = async (root: string) => {
  const files = await directoryFiles(root, ".");
  return new Map(
    await Promise.all(
      files.map(
        async (file) =>
          [file, await readFile(path.join(root, file), "utf-8")] as const
      )
    )
  );
};

const checkStatusInventory = async (): Promise<void> => {
  const root = await fixture();
  const files = [
    "chatjs/plugins/alpha/source.ts",
    "chatjs/plugins/alpha/missing.ts",
    "app/api/alpha/route.ts",
  ];
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({ contractVersion: 4, kind: "plugin", id: "alpha", files })
  );
  await Promise.all(
    files.map(async (file) => {
      await put(root, file, "export const value = 1;\n");
    })
  );
  await recordInstalledSource(root, [
    ...files,
    "chatjs/plugins/alpha/plugin.json",
  ]);
  await put(root, files[0], "export const value = 2;\n");
  await rm(path.join(root, files[1]));
  await put(
    root,
    "chatjs/plugins/alpha/local.ts",
    "export const local = true;\n"
  );
  await put(
    root,
    "chatjs/plugins/beta/plugin.json",
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "beta",
      files: [],
      requiresPlugins: ["alpha"],
    })
  );
  await put(
    root,
    "integrations/local.ts",
    'export { value } from "@/chatjs/plugins/alpha/source";\n'
  );
  await put(
    root,
    "chatjs/generated/installed.ts",
    'export { value } from "@/chatjs/plugins/alpha/source";\n'
  );
  const before = await snapshot(root);
  const report = await installationStatus(root);
  expect(report.summary.modified).toBe(1);
  const alpha = report.plugins.find((plugin) => plugin.id === "alpha");
  expect(alpha?.files.find((file) => file.path === files[0])).toMatchObject({
    state: "modified",
  });
  expect(alpha?.files.find((file) => file.path === files[1])).toMatchObject({
    state: "missing",
  });
  expect(alpha?.files.find((file) => file.path === files[2])).toMatchObject({
    state: "unchanged",
    outsidePluginDirectory: true,
  });
  expect(
    alpha?.files.find((file) => file.path === "chatjs/plugins/alpha/local.ts")
  ).toMatchObject({ state: "untracked" });
  expect(alpha?.requiredBy).toEqual(["beta"]);
  expect(alpha?.removalReferences).toEqual([
    { file: "integrations/local.ts", target: files[0] },
  ]);
  expect(report.files.filter((file) => file.kind === "generated")).toEqual([
    { path: "chatjs/generated/installed.ts", kind: "generated" },
  ]);
  expect(formatInstallationStatus(report, false)).toContain(
    "plugin-owned framework file"
  );
  const child = Bun.spawn(
    [
      process.execPath,
      path.resolve(import.meta.dir, "../index.ts"),
      "status",
      "--cwd",
      root,
      "--json",
    ],
    { stdout: "pipe", stderr: "pipe" }
  );
  const [output, error, exit] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(output).toBe(`${JSON.stringify(report, null, 2)}\n`);
  expect(await snapshot(root)).toEqual(before);
};
test(
  "status identifies edits, missing files, local files, framework ownership and removal dependencies without writes",
  checkStatusInventory,
  CLI_PROCESS_TEST_TIMEOUT_MS
);

test("native installs without receipts stay untracked, and status reports missing schemas", async () => {
  const root = await fixture();
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "alpha",
      files: ["chatjs/plugins/alpha/schema.ts"],
      databaseSchemas: ["chatjs/plugins/alpha/schema.ts"],
    })
  );
  const before = await snapshot(root);
  const report = await installationStatus(root);
  expect(
    report.plugins[0]?.files.find(
      (file) => file.path === "chatjs/plugins/alpha/plugin.json"
    )
  ).toMatchObject({ state: "untracked" });
  expect(
    report.plugins[0]?.files.find(
      (file) => file.path === "chatjs/plugins/alpha/schema.ts"
    )
  ).toMatchObject({ state: "missing" });
  expect(report.plugins[0]?.removalIssue).toBeDefined();
  expect(await snapshot(root)).toEqual(before);
});

test("status refuses symlinked plugin source instead of reading outside the project", async () => {
  const root = await fixture();
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "alpha",
      files: ["chatjs/plugins/alpha/source.ts"],
    })
  );
  await symlink(
    path.join(root, "chatjs/plugins/alpha/plugin.json"),
    path.join(root, "chatjs/plugins/alpha/source.ts")
  );
  await rejects(installationStatus(root), /symlinked ChatJS target/u);
});

const checkFormattingStatus = async (): Promise<void> => {
  const root = await fixture();
  const file = "chatjs/plugins/alpha/settings.json";
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "alpha",
      files: [file],
    })
  );
  await put(root, file, '{"label":"hello world"}');
  await recordInstalledSource(root, [file, "chatjs/plugins/alpha/plugin.json"]);
  await put(root, file, '{ "label": "hello world" }\n');
  await put(
    root,
    "format-source.mjs",
    'export async function formatSource({ path, source }) { return path.endsWith(".json") ? JSON.stringify(JSON.parse(source), null, 2) : null; }'
  );
  const formatSource = await loadSourceFormatter(root, "format-source.mjs");
  const before = await snapshot(root);
  const report = await installationStatus(root, { formatSource });
  expect(
    report.plugins[0]?.files.find((entry) => entry.path === file)?.state
  ).toBe("formatting-only");
  expect(formatInstallationStatus(report, false)).toContain(
    "1 formatting-only"
  );
  const exact = await installationStatus(root);
  expect(
    exact.plugins[0]?.files.find((entry) => entry.path === file)?.state
  ).toBe("modified");
  const child = Bun.spawn(
    [
      process.execPath,
      path.resolve(import.meta.dir, "../index.ts"),
      "status",
      "--cwd",
      root,
      "--format-source",
      "format-source.mjs",
      "--json",
    ],
    { stdout: "pipe", stderr: "pipe" }
  );
  const [output, error, exit] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual(report);
  expect(await snapshot(root)).toEqual(before);
  const plan = await removePlugins(root, ["alpha"], { dryRun: true });
  expect(plan.modified).toContain(file);
  await removePlugins(root, ["alpha"], { backup: true });
  expect(
    JSON.parse(await readFile(path.join(root, sourceBaselineFile), "utf-8"))
  ).toEqual({});
};
test(
  "project formatter classifies formatting without changing receipts or removal protection",
  checkFormattingStatus,
  CLI_PROCESS_TEST_TIMEOUT_MS
);

test("old or mismatched baselines and invalid UTF-8 cannot be blessed by formatting", async () => {
  const root = await fixture();
  const file = "chatjs/plugins/alpha/data.json";
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "alpha",
      files: [file],
    })
  );
  await put(root, file, '{"value":1}');
  await recordInstalledSource(root, [file]);
  await put(root, file, '{ "value": 1 }');
  await rm(path.join(root, sourceBaselineFile));
  const state = async () => {
    const report = await installationStatus(root, { formatSource: () => file });
    return report.plugins[0]?.files.find((entry) => entry.path === file);
  };
  expect(await state()).toMatchObject({
    state: "modified",
    formatting: "baseline-unavailable",
  });
  await put(
    root,
    sourceBaselineFile,
    JSON.stringify({ [file]: Buffer.from("wrong baseline").toString("base64") })
  );
  expect(await state()).toMatchObject({
    state: "modified",
    formatting: "baseline-unavailable",
  });
  await writeFile(path.join(root, file), Buffer.from([255]));
  await recordInstalledSource(root, [file]);
  await writeFile(path.join(root, file), Buffer.from([254]));
  expect(await state()).toMatchObject({
    state: "modified",
    formatting: "unsupported",
  });
});

test("file kinds separate application policy, installed source, generated wiring and records without adopting edits", async () => {
  const root = await fixture();
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "alpha",
      files: ["app/api/alpha/route.ts"],
    })
  );
  const sources = [
    "chatjs/core/ui/slots.tsx",
    "chatjs/providers/gateway.ts",
    "chatjs/tools/weather/tool.ts",
    "app/api/alpha/route.ts",
    "agent/tools/weather.ts",
  ];
  const application = [
    "integrations/chat/server.ts",
    "agent/options.ts",
    "lib/model-policy.ts",
    ".env.example",
  ];
  await Promise.all(
    [...sources, ...application, "chatjs/generated/tools.ts"].map(
      async (file) => {
        await put(root, file, "export const value = 1;\n");
      }
    )
  );
  await recordInstalledSource(root, [...sources, ...application]);
  await put(root, sources[0], "export const value = 2;\n");
  await rm(path.join(root, sources[1]));
  await put(root, "chatjs/providers/local.ts", "export const local = true;\n");
  const before = await snapshot(root);
  const report = await installationStatus(root);
  expect(report.files.find((file) => file.path === sources[0])).toMatchObject({
    kind: "source",
    state: "modified",
  });
  expect(report.files.find((file) => file.path === sources[1])).toMatchObject({
    kind: "source",
    state: "missing",
  });
  expect(
    report.files.find((file) => file.path === "chatjs/providers/local.ts")
  ).toMatchObject({ kind: "source", state: "untracked" });
  for (const file of sources.slice(2)) {
    expect(report.files.find((entry) => entry.path === file)).toMatchObject({
      kind: "source",
      state: "unchanged",
    });
  }
  for (const file of application) {
    expect(report.files.find((entry) => entry.path === file)).toEqual({
      path: file,
      kind: "application",
    });
  }
  expect(
    report.files.find((file) => file.path === "chatjs/generated/tools.ts")
  ).toEqual({ path: "chatjs/generated/tools.ts", kind: "generated" });
  expect(report.files.find((file) => file.path === sourceBaselineFile)).toEqual(
    { path: sourceBaselineFile, kind: "record" }
  );
  expect(formatInstallationStatus(report, true)).toContain(
    "chatjs/providers/gateway.ts"
  );
  expect(await snapshot(root)).toEqual(before);
});

test("status finds native Board entries without descending into the worker dependencies", async () => {
  const root = await fixture();
  await put(
    root,
    "chatjs/plugins/alpha/plugin.json",
    JSON.stringify({ id: "alpha", kind: "plugin", contractVersion: 4 })
  );
  await put(root, "package.json", JSON.stringify({ chatjs: { app: "board" } }));
  await put(root, "agent/agent.ts", "export {};");
  await put(root, "agent/channels/eve.ts", "export {};");
  await put(root, "agent/lib/helper.ts", "export {};");
  await put(root, "app/board/[[...path]]/page.tsx", "export {};");
  const bin = path.join(root, "node_modules/.bin");
  await mkdir(bin, { recursive: true });
  await symlink("../board/cli.js", path.join(bin, "board"));
  const report = await installationStatus(root);
  expect(report.nativeEntryPoints).toEqual([
    { path: "agent/agent.ts", convention: "EVE agent" },
    { path: "agent/channels/eve.ts", convention: "EVE channels" },
    { path: "app/board/[[...path]]/page.tsx", convention: "Next.js page" },
  ]);
  expect(report.files.some((file) => file.path.includes("node_modules"))).toBe(
    false
  );
  await symlink("./helper.ts", path.join(root, "agent/lib/link.ts"));
  await rejects(installationStatus(root), /symlink/u);
});

const runSyncCheck = async (root: string) => {
  const child = Bun.spawn(
    [
      process.execPath,
      path.resolve(import.meta.dir, "../index.ts"),
      "sync",
      "--check",
      "--cwd",
      root,
    ],
    { stdout: "pipe", stderr: "pipe" }
  );
  const [output, error, exit] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { output, messages: output + error, exit };
};

test(
  "sync --check and status agree on drift, aliased mounts and runtime exports without executing or changing source",
  async () => {
    const root = await fixture();
    const entry = "chatjs/plugins/alpha/chat.slots.tsx";
    await put(
      root,
      "chatjs/plugins/alpha/plugin.json",
      JSON.stringify({
        contractVersion: 4,
        kind: "plugin",
        id: "alpha",
        files: [entry],
      })
    );
    await put(
      root,
      entry,
      `throw new Error("must never execute");
export const SidebarActions = () => null;`
    );
    await put(
      root,
      "tsconfig.json",
      JSON.stringify({ extends: "./base.json" })
    );
    await put(
      root,
      "base.json",
      JSON.stringify({
        compilerOptions: {
          paths: { "@/*": ["./*"], "#mount": ["./integrations/chat/slots"] },
        },
      })
    );
    await put(
      root,
      "integrations/chat/slots.tsx",
      "export const SidebarActions = View;"
    );
    await put(
      root,
      "custom/navigation.tsx",
      'import { SidebarActions as Custom } from "#mount";export const Sidebar=()=> <Custom/>;'
    );
    const { files } = await planSync(root, "chat");
    await Promise.all(
      [...files].map(async ([file, content]) => {
        await put(root, file, content);
      })
    );
    const before = await snapshot(root);
    const report = await installationStatus(root);
    expect(report.composition).toMatchObject({
      app: "chat",
      issues: [],
      drift: [],
      mounts: [{ plugin: "alpha", slot: "SidebarActions", missing: false }],
    });
    expect(formatInstallationStatus(report, false)).toContain(
      "UI slots: SidebarActions"
    );
    expect(await runSyncCheck(root)).toMatchObject({
      exit: 0,
      output: "Registrations are up to date.\n",
    });
    expect(await snapshot(root)).toEqual(before);
    await put(
      root,
      "custom/navigation.tsx",
      "export const Sidebar = () => null;"
    );
    const advisory = await runSyncCheck(root);
    expect(advisory.exit).toBe(0);
    expect(advisory.messages).toContain(
      "alpha: could not find <SidebarActions />"
    );
    const stale = "chatjs/generated/installed-app-ui.ts";
    const missing = "chatjs/generated/installed-chat.ts";
    await put(root, stale, "// custom edits");
    await rm(path.join(root, missing));
    const changed = await snapshot(root);
    const drift = await runSyncCheck(root);
    expect(drift.exit).toBe(1);
    expect(drift.messages).toContain(stale);
    expect(drift.messages).toContain(missing);
    const updated = await installationStatus(root);
    expect(updated.composition.drift).toEqual([
      { path: stale, state: "stale" },
      { path: missing, state: "missing" },
    ]);
    expect(await snapshot(root)).toEqual(changed);
    await put(root, stale, files.get(stale) ?? "");
    await put(root, missing, files.get(missing) ?? "");
    await put(
      root,
      entry,
      "type Internal = never; export { Internal as SidebarActions };"
    );
    const invalid = await runSyncCheck(root);
    expect(invalid.exit).toBe(1);
    expect(invalid.messages).toContain(
      `runtime export SidebarActions in ${entry}`
    );
    await put(root, entry, 'export { view as SidebarActions } from "./view";');
    const unresolved = await runSyncCheck(root);
    expect(unresolved.exit).toBe(1);
    expect(unresolved.messages).toContain(
      `runtime export SidebarActions in ${entry}`
    );
    await put(root, "chatjs/plugins/alpha/view.ts", "export const view = [];");
    expect(await runSyncCheck(root)).toMatchObject({ exit: 0 });
    const pkg = "node_modules/@acme/chat-ui";
    await put(
      root,
      `${pkg}/package.json`,
      JSON.stringify({ main: "./index.js", types: "./index.d.ts" })
    );
    await put(
      root,
      `${pkg}/index.js`,
      'throw new Error("must never execute");'
    );
    await put(root, `${pkg}/index.d.ts`, "export declare const appUi: [];");
    await put(
      root,
      entry,
      'export { appUi as SidebarActions } from "@acme/chat-ui";'
    );
    expect(await runSyncCheck(root)).toMatchObject({ exit: 0 });
    await put(root, `${pkg}/index.d.ts`, "export type appUi = [];");
    const typeOnly = await installationStatus(root);
    expect(typeOnly.composition.issues[0]).toContain(
      `runtime export SidebarActions in ${entry}`
    );
  },
  CLI_PROCESS_TEST_TIMEOUT_MS
);

test(
  "status and check report the companion dependency even without its web plugin",
  async () => {
    const root = await fixture();
    await rm(path.join(root, "chatjs/plugins/alpha"), { recursive: true });
    await put(
      root,
      "electron/package.json",
      JSON.stringify({
        chatjs: { target: "electron" },
        main: "index.js",
        scripts: { dev: "electron ." },
      })
    );
    const before = await snapshot(root);
    const report = await installationStatus(root);
    expect(report.composition.targets).toContainEqual({
      id: "electron",
      requires: ["desktop"],
    });
    expect(report.composition.issues[0]).toContain("chat-js add --electron");
    const check = await runSyncCheck(root);
    expect(check.exit).toBe(1);
    expect(check.messages).toContain("chat-js add --electron");
    expect(await snapshot(root)).toEqual(before);
  },
  CLI_PROCESS_TEST_TIMEOUT_MS
);

test("inherited paths protect plugin consumers and transitive schema dependencies during removal", async () => {
  const root = await fixture();
  const plugin = "chatjs/plugins/alpha";
  const schema = `${plugin}/schema.ts`;
  const helper = `${plugin}/local.ts`;
  const view = `${plugin}/view.ts`;
  await put(
    root,
    "base.json",
    JSON.stringify({
      compilerOptions: {
        paths: { "#feature/*": ["./chatjs/plugins/alpha/*"] },
      },
    })
  );
  await put(root, "tsconfig.json", JSON.stringify({ extends: "./base.json" }));
  await put(
    root,
    `${plugin}/plugin.json`,
    JSON.stringify({
      contractVersion: 4,
      kind: "plugin",
      id: "alpha",
      files: [schema, helper, view],
      databaseSchemas: [schema],
    })
  );
  await put(root, schema, 'export {column} from "#feature/local";');
  const incomplete = await installationStatus(root);
  expect(incomplete.plugins[0].removalIssue).toContain("#feature/local");
  await put(root, helper, "export const column = 1;");
  await put(root, view, "export const view = true;");
  await recordInstalledSource(root, [
    schema,
    helper,
    view,
    `${plugin}/plugin.json`,
  ]);
  await put(
    root,
    "custom.ts",
    'export const render=()=>import("#feature/view");'
  );
  const report = await installationStatus(root);
  expect(report.plugins[0].removalReferences).toContainEqual({
    file: "custom.ts",
    target: view,
  });
  expect(
    report.plugins[0].files.find((file) => file.path === helper)
      ?.retainedOnRemoval
  ).toBe(true);
  await rejects(
    removePlugins(root, ["alpha"]),
    /custom.ts imports removed source/u
  );
  await rm(path.join(root, "custom.ts"));
  await removePlugins(root, ["alpha"]);
  expect(await readFile(path.join(root, helper), "utf-8")).toContain("column");
  const removed = await installationStatus(root);
  expect(removed.summary.retainedSchemas).toBe(1);
});

test(
  "check blocks missing plugins and competing submit providers before any write",
  async () => {
    const root = await fixture();
    const provider = async (id: string, requiresPlugins: string[] = []) => {
      const entry = `chatjs/plugins/${id}/conversation/submit.ts`;
      await put(
        root,
        `chatjs/plugins/${id}/plugin.json`,
        JSON.stringify({
          kind: "plugin",
          id,
          contractVersion: 4,
          requiresApp: "chat",
          requiresPlugins,
          files: [entry],
        })
      );
      await put(
        root,
        entry,
        'export const submitTurn = async () => ({ status: "declined" });'
      );
    };
    await provider("alpha", ["beta"]);
    const missing = await runSyncCheck(root);
    expect(missing.exit).toBe(1);
    expect(missing.messages).toContain("alpha requires installed plugin: beta");
    await provider("beta");
    const before = await snapshot(root);
    const conflict = await runSyncCheck(root);
    expect(conflict.exit).toBe(1);
    expect(conflict.messages).toContain(
      "Only one plugin may supply turn submission"
    );
    expect(await snapshot(root)).toEqual(before);
  },
  CLI_PROCESS_TEST_TIMEOUT_MS
);

test(
  "standalone agent projects skip web registration checks",
  async () => {
    const root = await fixture();
    await rm(path.join(root, "chatjs/plugins/alpha"), { recursive: true });
    await put(root, "agent/agent.ts", "export default {};");
    await put(
      root,
      "package.json",
      JSON.stringify({ chatjs: { app: "none" } })
    );
    const before = await snapshot(root);
    const report = await installationStatus(root);
    expect(report.composition).toEqual({
      app: "none",
      targets: [],
      mounts: [],
      drift: [],
      issues: [],
    });
    expect(await runSyncCheck(root)).toMatchObject({ exit: 0, messages: "" });
    expect(await snapshot(root)).toEqual(before);
  },
  CLI_PROCESS_TEST_TIMEOUT_MS
);
