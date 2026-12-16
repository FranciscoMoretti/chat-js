import { verifyPluginUpgrade } from "./plugin-upgrade";
import { rejects } from "node:assert/strict";
import { expect } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

export const verifyCustomizedChat = async (cwd: string, cliEntry: string) => {
  const cli = async (...args: string[]) => {
    await run(cwd, ["node", cliEntry, ...args]);
  };
  const checkSync = () => {
    const result = Bun.spawnSync(["node", cliEntry, "sync"], { cwd });
    expect(result.exitCode).toBe(0);
    return result.stderr.toString();
  };
  const read = async (name: string) =>
    await readFile(path.join(cwd, name), "utf-8");
  const sidebar = "components/chat/chat-sidebar.tsx";
  const list = "components/chat/chat-message-list.tsx";
  const wrapper = "components/studio-actions.tsx";
  const studioActions = `"use client";
import type { ComponentProps } from "react";
import { MessageActions as Reactions } from "@/components/chat-slots";

export const StudioActions = (props: ComponentProps<typeof Reactions>) =>
  <div role="group" aria-label="Studio actions" className="flex gap-3 rounded-xl border px-2"><Reactions {...props} /></div>;
`;
  const [sidebarSource, listSource, headerSource] = await Promise.all([
    read(sidebar),
    read(list),
    read("components/header-actions.tsx"),
  ]);
  const custom = new Map([
    [
      sidebar,
      sidebarSource
        .replace("SidebarHeaderItems,", "SidebarHeaderItems as Find,")
        .replace("<SidebarHeaderItems", "<Find")
        .replace(
          '<SidebarHeader className="shrink-0">',
          '<SidebarHeader className="shrink-0 bg-muted p-3"><nav aria-label="Studio navigation"><strong>Studio</strong>'
        )
        .replace("</SidebarHeader>", "</nav></SidebarHeader>")
        .replace(/<SidebarSections [^>]+\/>/u, "")
        .replace(
          "<ModelSettingsLink",
          "<SidebarSections chatId={chatId} onProjectSelect={onProjectSelect} /><ModelSettingsLink"
        ),
    ],
    [
      list,
      listSource
        .replace(
          'import { MessageActions } from "@/components/chat-slots";',
          'import { StudioActions } from "@/components/studio-actions";'
        )
        .replace("<MessageActions", "<StudioActions"),
    ],
    [wrapper, studioActions],
    [
      "components/header-actions.tsx",
      headerSource.replace(
        "<ChatHeaderActions>",
        '<ChatHeaderActions data-studio="header">'
      ),
    ],
  ]);
  await Promise.all(
    [...custom].map(async ([name, source]) => {
      await writeFile(path.join(cwd, name), source);
    })
  );
  const verify = async (ids: readonly string[]) => {
    expect(checkSync()).not.toContain("could not find <");
    await Promise.all(
      [...custom].map(async ([name, source]) => {
        expect(await read(name)).toBe(source);
      })
    );
    const ui = await read("chatjs/generated/installed-app-ui.ts");
    for (const id of ["feedback", "projects", "search"]) {
      expect(ui.split(`/plugins/${id}/app-ui"`)).toHaveLength(
        ids.includes(id) ? 2 : 1
      );
    }
    await run(cwd, ["bun", "run", "test:types"]);
  };
  const browser = async () => {
    await run(path.resolve(import.meta.dir, "../../chat-visual-tests"), [
      "env",
      `CHATJS_PACKED_CHAT=${cwd}`,
      "bun",
      "run",
      "test:visual",
    ]);
  };
  const ids = ["search", "feedback", "projects"];
  const command = "components/ui/command.tsx";
  await rejects(read(command), { code: "ENOENT" });
  await cli("add", ...ids, "--yes");
  // Native shadcn source belongs to the app, including after the last consumer leaves.
  const commandSource = await read(command);
  const branded = `${commandSource}\n// Studio command styling\n`;
  await writeFile(path.join(cwd, command), branded);
  custom.set(command, branded);
  await verify(ids);
  await browser();
  await writeFile(
    path.join(cwd, wrapper),
    studioActions.replace("<Reactions {...props} />", "")
  );
  const warning = checkSync();
  expect(warning).toContain("feedback: could not find <MessageActions />");
  expect(warning).toContain("Restore the typed mount");
  expect(await read(wrapper)).not.toContain("<Reactions");
  await writeFile(path.join(cwd, wrapper), studioActions);
  const localPlugin = "chatjs/plugins/feedback/feedback-actions.tsx";
  const original = await read(localPlugin);
  const customized = `${original}\n// Studio voting policy\n`;
  await writeFile(path.join(cwd, localPlugin), customized);
  await rejects(
    cli("remove", "feedback", "--yes"),
    /Modified or untracked plugin source/u
  );
  expect(await read(localPlugin)).toBe(customized);
  await writeFile(path.join(cwd, localPlugin), original);
  await cli("remove", "feedback", "search", "--yes");
  await verify(["projects"]);
  await cli("remove", "projects", "--yes");
  await verify([]);
  await cli("add", ...ids, "--yes");
  await verify(ids);
  await browser();
  await verifyPluginUpgrade(cwd, cliEntry);
  await verify(ids);
};
