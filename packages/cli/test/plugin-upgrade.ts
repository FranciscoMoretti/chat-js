import { rejects } from "node:assert/strict";
import { expect } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

// Use an independent publisher's version and local item address. The entire
// flow exercises the packed CLI with the installed app as the compiler host.
export const verifyPluginUpgrade = async (cwd: string, cliEntry: string) => {
  const source = path.join(path.dirname(cwd), "studio-notes.json");
  const root = "chatjs/plugins/studio-notes";
  const descriptor = `${root}/plugin.json`;
  const view = `${root}/view.ts`;
  const local = `${root}/style.ts`;
  const read = async (target: string) =>
    await readFile(path.join(cwd, target), "utf-8");
  const cli = async (...args: string[]) => {
    await run(cwd, ["node", cliEntry, ...args]);
  };
  const release = async (
    version: string,
    content: string,
    options: {
      readonly style?: string;
      readonly dropSchema?: boolean;
      readonly dependencies?: readonly string[];
      readonly badUi?: boolean;
    } = {}
  ) => {
    const { style = "blue", dropSchema, dependencies = [], badUi } = options;
    const plugin = {
      contractVersion: 3,
      kind: "plugin",
      version,
      id: "studio-notes",
      files: [
        view,
        local,
        `${root}/schema.ts`,
        ...(badUi === true ? [`${root}/app-ui.ts`] : []),
      ],
      databaseSchemas: dropSchema === true ? [] : [`${root}/schema.ts`],
    };
    const files = [
      [descriptor, JSON.stringify(plugin)],
      [view, content],
      ...(badUi === true
        ? [[`${root}/app-ui.ts`, "export const wrongName = {};\n"]]
        : []),
      [`${root}/schema.ts`, "export {};\n"],
      [local, `export const style = "${style}";\n`],
    ].map(([target, text]) => ({
      path: target,
      target: `~/${target}`,
      type: "registry:file",
      content: text,
    }));
    await writeFile(
      source,
      JSON.stringify({
        name: "studio-notes",
        type: "registry:item",
        meta: { chatjs: plugin },
        dependencies,
        files,
      })
    );
  };
  await release("1.0.0", "export const title = 'Notes';\n");
  await cli("add", source, "--yes");
  const original = await read(descriptor);
  const custom = 'export const style = "my-brand";\n';
  await writeFile(path.join(cwd, local), custom);
  const upgrade = ["add", source, "--upgrade", "studio-notes"];
  await release("2.0.0", 'export { removedHostName } from "@/lib/config";\n');
  await rejects(cli(...upgrade, "--yes"), /removedHostName/u);
  await writeFile(
    path.join(cwd, "components/studio-title.ts"),
    'export { title } from "@/chatjs/plugins/studio-notes/view";\n'
  );
  await release("2.0.0-rc.1", "export const renamed = true;\n");
  await rejects(cli(...upgrade, "--yes"), /studio-title.ts.*title/u);
  const compatible =
    'export const title = "Updated";\nexport { config as settings } from "@/lib/config";\n';
  await release("2.0.0-rc.2", compatible, { dropSchema: true });
  await rejects(cli(...upgrade, "--yes"), /retires .*schema.ts/u);
  await release("2.0.0-rc.3", compatible, { dependencies: ["studio-package"] });
  await rejects(cli(...upgrade, "--yes"), /Package requirements changed/u);
  await release("2.0.0-rc.4", compatible, { badUi: true });
  await rejects(cli(...upgrade, "--yes"), /installed-app-ui.ts.*appUi/u);
  await release("2.0.1", compatible, { style: "red" });
  await rejects(
    cli(...upgrade, "--yes"),
    /Modified, missing or untracked: .*style.ts/u
  );
  expect(await read(descriptor)).toBe(original);
  await release("2.0.2", compatible);
  const review = Bun.spawnSync(["node", cliEntry, ...upgrade, "--dry-run"], {
    cwd,
  });
  expect(review.exitCode).toBe(0);
  expect(review.stdout.toString()).toContain("1.0.0 → 2.0.2");
  expect(review.stdout.toString()).toContain("+export { config as settings }");
  expect(await read(descriptor)).toBe(original);
  await cli(...upgrade, "--yes");
  expect(await read(view)).toContain("config as settings");
  expect(await read(descriptor)).toContain("2.0.2");
  expect(await read(local)).toBe(custom);
  await writeFile(path.join(cwd, "components/studio-title.ts"), "export {};\n");
  await rejects(
    cli("remove", "studio-notes", "--yes"),
    /Modified or untracked plugin source/u
  );
};
