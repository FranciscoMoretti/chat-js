import type { z } from "zod";
import type { PreviewDefinition } from "../create-project";
import type { boardPreviewSchema } from "../../../../packages/registry/metadata";
import { publicBoardPreviewSchema } from "../../../../packages/registry/metadata";
import type { PreviewCatalogItem } from "./preview-catalog";

export { boardPreviewSchema } from "../../../../packages/registry/metadata";
export type BoardPreviewExample = z.infer<typeof boardPreviewSchema>;

// A registry can point at a local example. Never load code or assets from its metadata.
const boardExample = (item: PreviewCatalogItem) => {
  const example = item.boardPreview;
  return item.address === undefined
    ? example
    : publicBoardPreviewSchema.safeParse(example).data;
};

export const boardAgentsPreviewScene = "preview-board-agents";

export default {
  scenes: [
    { name: "preview-board-thread", title: "Thread" },
    { name: "preview-board-channel", title: "Channel" },
    { name: "preview-board-tasks", title: "Tasks" },
    {
      name: boardAgentsPreviewScene,
      title: "Agents",
      plugin: "multi-agent",
    },
  ],
  desktopFrame: true,
  example: boardExample,
} satisfies PreviewDefinition;
