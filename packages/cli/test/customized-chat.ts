import { verifyPluginUpgrade } from "./plugin-upgrade";
import { rejects } from "node:assert/strict";
import { expect } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { run } from "./run-command";

export const verifyCustomizedChat = async (cwd: string, cliEntry: string) => {
  const cli = async (...args: string[]) => {
    await run(cwd, ["node", cliEntry, ...args]);
  };
  const checkSync = () => {
    const result = Bun.spawnSync(["node", cliEntry, "sync", "--check"], {
      cwd,
    });
    expect(
      result.exitCode,
      result.stdout.toString() + result.stderr.toString()
    ).toBe(0);
    return result.stderr.toString();
  };
  const read = async (name: string) =>
    await readFile(path.join(cwd, name), "utf-8");
  const sidebar = "components/chat/chat-sidebar.tsx";
  const list = "components/chat/chat-message-list.tsx";
  const wrapper = "components/studio-actions.tsx";
  const mount = `<Reactions {...props} render={({id,label,pressed,disabled,onSelect}) =>
    <button type="button" key={id} aria-pressed={pressed} disabled={disabled} onClick={onSelect}>Studio {label}</button>
  } />`;
  const studioActions = `"use client";
import type { ComponentProps } from "react";
import { MessageActions as Reactions } from "@/integrations/chat/slots";

export const StudioActions = (props: ComponentProps<typeof Reactions>) =>
  <div role="group" aria-label="Studio actions" className="flex gap-3 rounded-xl border px-2">${mount}</div>;
`;
  const [sidebarSource, listSource, headerSource] = await Promise.all([
    read(sidebar),
    read(list),
    read("components/header-actions.tsx"),
  ]);
  // This surface belongs only to the installed app. No registry or CLI knows it.
  await mkdir(path.join(cwd, "integrations/orders"), { recursive: true });
  const custom = new Map([
    [
      "integrations/orders/slots.tsx",
      `"use client";
import {defineSlot} from "@/chatjs/core/ui/slots";
export const OrderActions = defineSlot<{canRefund:boolean}>();
`,
    ],
    [
      "components/order-menu.tsx",
      `"use client";
import {useState} from "react";
import {OrderActions} from "@/integrations/orders/slots";
export function OrderMenu(){
  const [canRefund,setPermission] = useState(false);
  return <><button type="button" onClick={()=>setPermission(!canRefund)}>Toggle refunds</button>
    <OrderActions canRefund={canRefund} /></>;
}`,
    ],
    [
      sidebar,
      sidebarSource
        .replace(
          '"use client";',
          '"use client";\nimport {OrderMenu} from "@/components/order-menu";'
        )
        .replace("SidebarActions,", "SidebarActions as Find,")
        .replace("<SidebarActions", "<Find")
        .replace("tooltip={label}", 'aria-label={"Studio " + label}')
        .replace(
          '<SidebarHeader className="shrink-0">',
          '<SidebarHeader className="shrink-0 bg-muted p-3"><nav aria-label="Studio navigation"><strong>Studio</strong><OrderMenu />'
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
          'import { MessageActions } from "@/integrations/chat/slots";',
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
      expect(ui.split(`/plugins/${id}/chat.slots"`)).toHaveLength(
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
  const root = "chatjs/plugins/refunds";
  const slotFile = `${root}/orders.slots.tsx`;
  const definition = {
    kind: "plugin",
    contractVersion: 4,
    id: "refunds",
    requiresApp: "chat",
    files: [slotFile],
  };
  const source = path.join(cwd, "refunds.json");
  await writeFile(
    source,
    JSON.stringify({
      name: "refunds",
      type: "registry:item",
      meta: { chatjs: definition },
      files: [
        {
          type: "registry:file",
          path: slotFile,
          target: `~/${slotFile}`,
          content: `"use client";
export function OrderActions({canRefund}: {canRefund:boolean}) {
  return canRefund ? <button type="button">Refund order</button> : null;
}`,
        },
        {
          type: "registry:file",
          path: "plugin.json",
          target: `~/${root}/plugin.json`,
          content: JSON.stringify(definition),
        },
      ],
    })
  );
  const host = "integrations/orders/slots.tsx";
  const originalSlots = await read(host);
  await writeFile(path.join(cwd, host), "export type OrderActions = string;");
  await rejects(
    cli("add", source, "--yes"),
    /refunds.*requires OrderActions in integrations\/orders\/slots/u
  );
  expect(await Bun.file(path.join(cwd, slotFile)).exists()).toBe(false);
  await writeFile(path.join(cwd, host), originalSlots);
  const ids = ["search", "feedback", "projects", source];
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
  await writeFile(path.join(cwd, wrapper), studioActions.replace(mount, ""));
  const warning = checkSync();
  await cli("sync");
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
  await cli("remove", "projects", "refunds", "--yes");
  expect(await read("chatjs/generated/installed-app-ui.ts")).not.toContain(
    "orders.slots"
  );
  await verify([]);
  await cli("add", ...ids, "--yes");
  await verify(ids);
  await browser();
  await verifyPluginUpgrade(cwd, cliEntry);
  await verify(ids);
};
