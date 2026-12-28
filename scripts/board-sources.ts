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

export const boardOptionalFiles = new Set<string>(
  applications.board.optional.flatMap((item) =>
    "files" in item ? [...item.files] : []
  )
);

// Only these modules form the Board channel. All other reference worker
// modules are staged only for explicitly selected Board capabilities.
export const boardAgentRoot = "agent";
const channelFiles = new Set([
  "agent.ts",
  "channels/eve.ts",
  "lib/native-profile.ts",
  "lib/native-model.ts",
  "instructions/board.ts",
  "lib/board.ts",
  "lib/direct-reply.ts",
  "lib/publish-answer.ts",
  "lib/publish-workflow.ts",
  "lib/publish-text.ts",
  "lib/private-model.ts",
  "lib/vb-tool.ts",
  "tools/agent.ts",
  "tools/end_turn.ts",
  "tools/vb.ts",
]);
export const isBoardChannelFile = (relative: string) =>
  channelFiles.has(relative);

// EVE treats even an empty directory under skills/ as an installed skill.
export const isBoardChannelPath = (relative: string) =>
  isBoardChannelFile(relative) ||
  [...channelFiles].some((file) => file.startsWith(`${relative}/`));
