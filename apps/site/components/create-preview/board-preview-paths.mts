import type { BoardLocation } from "@/lib/board/client/location";

export const fixtureThread = "10";
export const boardPreviewScenes: Readonly<Record<string, BoardLocation>> = {
  "preview-board-thread": {
    view: "channel",
    channel: "workspace/docs",
    thread: fixtureThread,
  },
  "preview-board-channel": { view: "channel", channel: "workspace/docs" },
  "preview-board-tasks": { view: "tasks" },
};
