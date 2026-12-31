import { boardThreadFiles } from "../packages/registry/shared-items";
import { applications } from "../packages/registry/applications";
// The local reference app and the distributed starter install the same external adapters.
const adapters = [
  "backend.ts",
  "direct-github.ts",
  "storage.ts",
  "sync.ts",
] as const;
export const boardSources = new Map<string, URL>(
  adapters.map(
    (name) =>
      [
        `hosting/${name}`,
        new URL(`../packages/hosting/board/${name}`, import.meta.url),
      ] as const
  )
);

// Board owns the channel out of the box. Other workers install the same source on demand.
for (const file of boardThreadFiles) {
  boardSources.set(
    `chatjs/${file}`,
    new URL(`../packages/registry/src/${file}`, import.meta.url)
  );
}

export const boardOptionalFiles = new Set<string>(
  applications.board.optional.flatMap((item) =>
    "files" in item ? [...item.files] : []
  )
);

// Only these modules form the Board channel. All other reference worker
// modules are staged only for explicitly selected Board capabilities.
export const boardAgentRoot = "agent";
const channelSources = [
  "lib/board",
  "agent.ts",
  "extensions/board.ts",
  "channels/eve.ts",
  "channels/board-threads.ts",
  "instructions/board.ts",
  "tools/end_turn.ts",
  "tools/vb.ts",
];
export const isBoardChannelSource = (relative: string) =>
  channelSources.some(
    (source) => relative === source || relative.startsWith(`${source}/`)
  );

// Include the parents of channel sources without adding empty optional skill directories.
export const isBoardChannelPath = (relative: string) =>
  isBoardChannelSource(relative) ||
  channelSources.some((source) => source.startsWith(`${relative}/`));
