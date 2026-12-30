import { expect, it } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseJsonObject, requireJsonObject } from "../src/helpers/json-object";
import { run } from "./run-command";

const id = "studio-link";
const address = "@studio/studio-link";
const root = `chatjs/plugins/${id}`;
const shared = "chatjs/ui/studio-label.ts";
const integrations = {
  chat: {
    name: "studio-sidebar",
    slot: "SidebarSections",
    from: "chat",
    mount: "components/chat/chat-sidebar.tsx",
  },
  board: {
    name: "studio-threads",
    slot: "ThreadSearch",
    from: "board",
    mount: "components/board/board.tsx",
  },
};

const source = (file: string, content: string) => ({
  path: file,
  target: `~/${file}`,
  type: "registry:file",
  content,
});

const publisher = (version: string) => {
  const items = new Map<string, unknown>([
    [
      id,
      {
        name: id,
        type: "registry:item",
        meta: {
          chatjs: {
            kind: "plugin",
            id,
            apps: {
              chat: integrations.chat.name,
              board: integrations.board.name,
            },
          },
        },
      },
    ],
    [
      "studio-label",
      {
        name: "studio-label",
        type: "registry:item",
        files: [source(shared, 'export const label = "Studio";\n')],
      },
    ],
  ]);
  for (const [host, { name, slot, from }] of Object.entries(integrations)) {
    const appUi = `${root}/${from}.slots.tsx`;
    const view = `${root}/${name}.ts`;
    const controls = host === "board";
    const settings = `${root}/settings.ts`;
    const runtime = `${root}/board/agent-runtime.ts`;
    const picker = `${root}/conversation/turn-models.ts`;
    const descriptor = {
      contractVersion: 4,
      id,
      kind: "plugin",
      version,
      requiresApp: host,
      files: [appUi, view, ...(controls ? [settings, runtime] : [picker])],
    };
    items.set(name, {
      name,
      type: "registry:item",
      meta: { chatjs: descriptor },
      registryDependencies: ["@studio/studio-label"],
      files: [
        source(`${root}/plugin.json`, JSON.stringify(descriptor)),
        ...(controls
          ? [
              source(
                runtime,
                `import type { BoardAgentRuntime } from "@/integrations/board/native-agent-runtime";
export default {wakePath: "/eve/v1/studio-test", resolve: event => event.kind === "task" ? [event.recipient] : [], configure: ({model, instructions}) => ({model, instructions: "Studio " + instructions})} satisfies BoardAgentRuntime;`
              ),
              source(
                settings,
                `import { authorizeBoard } from "@/lib/workspace/access";
import { readBoardJson } from "@/lib/workspace/body";
export const readSettings = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) return member;
  return {key:member.threadKey("1"), enabled:member.canGenerate, data:await readBoardJson(request)};
};
`
              ),
            ]
          : [
              source(
                picker,
                `import type { TurnModelContribution } from "@/chatjs/core/chat/turn-model-picker";
export default {
  TurnModelPicker: ({ value }) => "Studio " + value,
} satisfies TurnModelContribution;
`
              ),
            ]),
        source(
          appUi,
          `"use client";
export { ${controls ? "WorkspaceSearch" : "Studio"} as ${slot}${controls ? ", Studio as BoardLiveEvents, Studio as BoardNotificationControls, Studio as BoardMessageActions, Studio as BoardDeliveryControls, Studio as BoardAttachmentControls, Studio as BoardChannelActions, Studio as BoardThreadTitle, Studio as AgentReplyActions, Studio as BoardAgentSettings" : ""} } from "./${name}";
`
        ),
        source(
          view,
          `import { label } from "@/chatjs/ui/studio-label";
export const Studio = () => label + " ${host} ${version}";
${
  controls
    ? `import type { ComponentProps } from "react";
import type { ThreadSearch, BoardLiveEvents } from "@/integrations/board/slots";
export const noticeScope = ({workspaceId}:ComponentProps<typeof BoardLiveEvents>) => workspaceId;
import { workspaceUrl } from "@/lib/workspace/url";
export const settingsEndpoint = () => workspaceUrl("/api/studio");
export const WorkspaceSearch = ({ channelPrefix }: ComponentProps<typeof ThreadSearch>) => Studio() + channelPrefix;`
    : ""
}
`
        ),
      ],
    });
  }
  return items;
};

const exercisePlugin = async (
  cwd: string,
  cliEntry: string,
  host: keyof typeof integrations
) => {
  let items = publisher("1.0.0");
  const requested = new Set<string>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const name = new URL(request.url).pathname
        .slice(1)
        .replace(/\.json$/u, "");
      requested.add(name);
      return items.has(name)
        ? Response.json(items.get(name))
        : new Response(null, { status: 404 });
    },
  });
  try {
    const { name, slot, from, mount } = integrations[host];
    const read = async (file: string) =>
      await readFile(path.join(cwd, file), "utf-8");
    const write = async (file: string, text: string) => {
      await writeFile(path.join(cwd, file), text);
    };
    const config = parseJsonObject(await read("components.json"), "components");
    const registries = requireJsonObject(config.registries ?? {}, "registries");
    await write(
      "components.json",
      JSON.stringify({
        ...config,
        registries: {
          ...registries,
          "@studio": `http://127.0.0.1:${server.port}/{name}.json`,
        },
      })
    );
    const cli = async (...args: string[]) => {
      await run(cwd, ["node", cliEntry, ...args]);
    };
    const sync = () => {
      const result = Bun.spawnSync(["node", cliEntry, "sync"], { cwd });
      expect(result.exitCode).toBe(0);
      return result.stderr.toString();
    };
    const wrapper = "components/studio-mount.tsx";
    const original = await read(mount);
    const moved = original
      .replace(`<${slot}`, "<StudioMount")
      .replace(
        '"use client";',
        '"use client";\nimport { StudioMount } from "@/components/studio-mount";'
      );
    expect(moved).toContain("<StudioMount");
    const authored = `"use client";
import type { ComponentProps } from "react";
import { ${slot} as Place } from "@/integrations/${from}/slots";
export const StudioMount = (props: ComponentProps<typeof Place>) =>
  <nav aria-label="Studio"><Place {...props} /></nav>;
`;
    await write(mount, moved);
    await write(wrapper, authored);
    const verify = async (version?: string) => {
      expect(sync()).not.toContain("could not find <");
      expect(await read(mount)).toBe(moved);
      expect(await read(wrapper)).toBe(authored);
      const index = await read("chatjs/generated/installed-app-ui.ts");
      expect(index.split(`${root}/${from}.slots"`)).toHaveLength(
        version === undefined ? 1 : 2
      );
      expect(await Bun.file(path.join(cwd, shared)).exists()).toBe(
        version !== undefined
      );
      const output = version === undefined ? "" : `Studio ${host} ${version}`;
      const threadSlots =
        host === "board"
          ? `
import { installedBoardAgentRuntime } from "./chatjs/generated/installed-board-agent-runtime";
strictEqual(installedBoardAgentRuntime?.wakePath, ${version === undefined ? "undefined" : '"/eve/v1/studio-test"'});
strictEqual(installedBoardAgentRuntime?.resolve({kind:"task",recipient:"test"})[0], ${version === undefined ? "undefined" : '"test"'});
strictEqual(installedBoardAgentRuntime?.configure({name:"Reviewer",model:null,instructions:"review"}).instructions, ${version === undefined ? "undefined" : '"Studio review"'});
import { BoardThreadTitle, AgentReplyActions, BoardLiveEvents, BoardNotificationControls, BoardMessageActions, BoardDeliveryControls, BoardAttachmentControls, BoardChannelActions, BoardAgentSettings } from "@/integrations/board/slots";
for (const Mount of [BoardThreadTitle, AgentReplyActions, BoardLiveEvents, BoardNotificationControls, BoardMessageActions, BoardDeliveryControls, BoardAttachmentControls, BoardChannelActions, BoardAgentSettings]) {
  strictEqual(renderToStaticMarkup(h(Plugins,{plugins:installedAppPlugins},h(Mount))), '${output}');
}`
          : "";
      await run(cwd, [
        "bun",
        "-e",
        `
import { renderToStaticMarkup } from "react-dom/server";
import { Plugins } from "./chatjs/core/ui/slots";
import { installedAppPlugins } from "./chatjs/generated/installed-app-ui";
import { StudioMount } from "./components/studio-mount";
import { createElement as h } from "react";
import { strictEqual } from "node:assert";
${threadSlots}
${
  host === "chat"
    ? `
import { TurnModelPicker, selectedModelIds } from "./chatjs/generated/installed-turn-models";
strictEqual(renderToStaticMarkup(h(TurnModelPicker, { value: "test", onChange() {} })), "${version === undefined ? "" : "Studio test"}");
strictEqual(selectedModelIds("test").join(), "test");
`
    : ""
}
strictEqual(renderToStaticMarkup(h(Plugins,{plugins:installedAppPlugins},h(StudioMount,{channelPrefix:"workspace/"}))), '<nav aria-label="Studio">${output}${host === "board" && version !== undefined ? "workspace/" : ""}</nav>');
`,
      ]);
    };
    await verify();
    await cli("add", address, "--yes");
    expect([...requested].toSorted()).toEqual(
      [id, name, "studio-label"].toSorted()
    );
    await verify("1.0.0");
    const broken = authored.replace("<Place {...props} />", "");
    await write(wrapper, broken);
    expect(sync()).toContain(
      `${id}: could not find <${slot} /> in application code. Restore the typed mount from @/integrations/${from}/slots`
    );
    expect(await read(wrapper)).toBe(broken);
    await write(wrapper, authored);
    items = publisher("2.0.0");
    await cli("add", address, "--upgrade", id, "--yes");
    await verify("2.0.0");
    await cli("remove", id, "--yes");
    await verify();
    await cli("add", address, "--yes");
    await verify("2.0.0");
    await run(cwd, ["bun", "run", "test:types"]);
  } finally {
    await server.stop(true);
  }
};

export const testExternalPlugin = (directory: string, cliEntry: string) => {
  it.each(["chat", "board"] as const)(
    "external plugin follows the %s host across customization, upgrade, removal and reinstall",
    async (host) => {
      const name = `external-${host}`;
      await run(directory, [
        "node",
        cliEntry,
        "create",
        name,
        "--yes",
        "--installation",
        JSON.stringify({
          app:
            host === "board"
              ? { kind: "board", backend: "managed" }
              : { kind: "chat" },
          gateway: "openai",
          storage: { source: "memory" },
          plugins: [],
          tools: [],
        }),
      ]);
      await exercisePlugin(path.join(directory, name), cliEntry, host);
    },
    300_000
  );
};
