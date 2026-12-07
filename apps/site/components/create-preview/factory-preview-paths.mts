import type { BoardLocation } from "@/components/factory-board/board-location";

export const fixtureThread = "10";
export const factoryPreviewScenes: Readonly<Record<string, BoardLocation>> = {
  "preview-board-thread": {
    view: "channel",
    channel: "project-factory/docs",
    thread: fixtureThread,
  },
  "preview-board-channel": { view: "channel", channel: "project-factory/docs" },
  "preview-board-tasks": { view: "tasks" },
};
