import { parseJsonObject } from "../src/helpers/json-object";
import { rejects } from "node:assert/strict";
import { expect } from "bun:test";
import { link, readFile, unlink, writeFile } from "node:fs/promises";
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
      readonly prerequisite?: string;
      readonly extraSchema?: string;
      readonly badUi?: "tool-results.ts" | "./tool-results.ts";
    } = {}
  ) => {
    const { style = "blue", dropSchema, dependencies = [], badUi } = options;
    const extra = `${root}/extra.ts`;
    const nextSchema = options.extraSchema === extra;
    const convention = badUi === undefined ? [] : [`${root}/${badUi}`];
    const helper = nextSchema ? [`${root}/./helper.ts`] : [];
    const plugin = {
      contractVersion: 4,
      kind: "plugin",
      version,
      id: "studio-notes",
      files: [
        view,
        ...helper,
        ...(nextSchema ? [extra] : []),
        local,
        `${root}/schema.ts`,
        ...convention,
      ],
      databaseSchemas:
        dropSchema === true
          ? []
          : [
              `${root}/schema.ts`,
              ...(options.extraSchema === undefined
                ? []
                : [options.extraSchema]),
            ],
      requiresPlugins:
        options.prerequisite === undefined ? [] : [options.prerequisite],
    };
    const files = [
      [descriptor, JSON.stringify(plugin)],
      [view, content],
      ...helper.map((target) => [target, "export const enabled = true;\n"]),
      ...(nextSchema ? [[extra, "export {};\n"]] : []),
      ...convention.map((file) => [file, "export const wrongName = {};\n"]),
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
        registryDependencies: plugin.requiresPlugins.map(
          (name) => `@chatjs/${name}`
        ),
        files,
      })
    );
  };
  await release("0.9.0", 'export { removedHostName } from "@/lib/config";\n');
  await rejects(cli("add", source, "--yes"), /requires removedHostName/u);
  await release("0.9.1", 'import { receipt } from "@/lib/db/unavailable";\n');
  await rejects(cli("add", source, "--dry-run"), /requires receipt/u);
  await release(
    "0.9.2",
    'export { missing as page } from "@/components/auth-card-skeleton";\n'
  );
  await rejects(cli("add", source, "--dry-run"), /requires missing/u);
  await release("0.9.3", 'export { getAuth as raw } from "@/lib/auth";\n');
  await rejects(
    cli("add", source, "--dry-run"),
    /imports unsupported lib\/auth.ts#getAuth/u
  );
  await release(
    "0.9.4",
    '"use client";\nexport { getAccountUserId } from "@/lib/account-session";\n'
  );
  await rejects(
    cli("add", source, "--dry-run"),
    /Server dependency reached from client/u
  );
  await release("0.9.5", 'import { receipt } from "@/lib/db/unavailable";\n');
  // A shared registry item can supply the very library a plugin needs.
  const library = path.join(path.dirname(cwd), "studio-library.json");
  await writeFile(
    library,
    JSON.stringify({
      name: "studio-library",
      type: "registry:item",
      files: [
        {
          path: "lib/db/unavailable.ts",
          target: "~/lib/db/unavailable.ts",
          type: "registry:file",
          content: "export const receipt = true;\n",
        },
      ],
    })
  );
  await rejects(
    cli("add", source, library, "--dry-run"),
    /Declare the registry dependency/u
  );
  const shared = parseJsonObject(
    await readFile(source, "utf-8"),
    "plugin fixture"
  );
  await writeFile(
    source,
    JSON.stringify({ ...shared, registryDependencies: [library] })
  );
  await cli("add", source, "--dry-run");
  expect(await Bun.file(path.join(cwd, descriptor)).exists()).toBe(false);
  await release("1.0.0", "export const title = 'Notes';\n");
  await cli("add", source, "--yes");
  const original = await read(descriptor);
  const custom = 'export const style = "my-brand";\n';
  await writeFile(path.join(cwd, local), custom);
  const upgrade = ["add", source, "--upgrade", "studio-notes"];
  await release("2.0.0-dotted", "export const title = 'Notes';\n", {
    badUi: "./tool-results.ts",
  });
  await rejects(cli(...upgrade, "--dry-run"), /installed-app-ui.ts.*default/u);
  await release("2.0.0-empty", "");
  await rejects(cli(...upgrade, "--yes"), /empty plugin source/u);
  await release("2.0.0", 'export { removedHostName } from "@/lib/config";\n');
  // Ordinary add keeps local source. Only replacement would introduce the
  // publisher's missing host import.
  await cli("add", source, "--dry-run");
  await rejects(
    cli("add", source, "--dry-run", "--overwrite"),
    /requires removedHostName/u
  );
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
  await release("2.0.0-rc.4", compatible, { badUi: "tool-results.ts" });
  await rejects(cli(...upgrade, "--yes"), /installed-app-ui.ts.*default/u);
  await release("2.0.1", compatible, { style: "red" });
  await rejects(
    cli(...upgrade, "--yes"),
    /Modified, missing or untracked: .*style.ts/u
  );
  expect(await read(descriptor)).toBe(original);
  await release("2.0.2-rc.1", compatible, { prerequisite: "image-viewer" });
  await rejects(cli(...upgrade, "--dry-run"), /Install plugin image-viewer/u);
  await release("2.0.2-rc.2", compatible, {
    extraSchema: `${root}/missing.ts`,
  });
  await rejects(cli(...upgrade, "--dry-run"), /missing\.ts/u);
  await release("2.0.2-rc.3", compatible, {
    extraSchema: "chatjs/plugins/projects/schema.ts",
  });
  await rejects(cli(...upgrade, "--dry-run"), /must belong to plugin/u);
  const prerequisite = "chatjs/plugins/feedback/feedback-actions.tsx";
  const edited = `${await read(prerequisite)}\n// Keep our voting policy.\n`;
  await writeFile(path.join(cwd, prerequisite), edited);
  const extraSchema = `${root}/extra.ts`;
  await release("2.0.2", compatible, { prerequisite: "feedback", extraSchema });
  const review = Bun.spawn(["node", cliEntry, ...upgrade, "--dry-run"], {
    cwd,
    stdout: "pipe",
  });
  const output = await new Response(review.stdout).text();
  expect(await review.exited).toBe(0);
  expect(output).toContain("1.0.0 → 2.0.2");
  expect(output).toContain("+export { config as settings }");
  expect(await read("chatjs/generated/installed-database.ts")).not.toContain(
    extraSchema
  );
  expect(await read(descriptor)).toBe(original);
  const lock = path.join(cwd, ".chatjs-install.lock");
  await writeFile(lock, "another writer");
  await rejects(cli("sync"), /Another ChatJS command/u);
  await unlink(lock);
  const otherFile = path.join(cwd, root, "linked-view.ts");
  await link(path.join(cwd, view), otherFile);
  await rejects(cli(...upgrade, "--dry-run"), /shared source.*hard links/u);
  await unlink(otherFile);
  await cli(...upgrade, "--yes");
  expect(await read(view)).toContain("config as settings");
  expect(await read(`${root}/helper.ts`)).toContain("enabled = true");
  expect(await read(descriptor)).toContain("2.0.2");
  expect(await read(local)).toBe(custom);
  expect(await read("chatjs/generated/installed-database.ts")).toContain(
    extraSchema
  );
  expect(await read(prerequisite)).toBe(edited);
  await writeFile(path.join(cwd, "components/studio-title.ts"), "export {};\n");
  await rejects(
    cli("remove", "studio-notes", "--yes"),
    /Modified or untracked plugin source/u
  );
  await cli("remove", "studio-notes", "--yes", "--backup");
  expect(await Bun.file(path.join(cwd, root, "helper.ts")).exists()).toBe(
    false
  );
};
