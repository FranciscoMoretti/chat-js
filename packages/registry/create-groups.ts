import type { Application } from "./define-application";
import { applications, pluginIssue } from "./applications";
import type { ApplicationId } from "./applications";
import { isPickerPlugin, electronPlugin } from "./installation";
import type { InstallationCatalogItem } from "./installation-catalog";

const appPluginGroups = [
  {
    id: "conversations",
    title: "Conversations",
    ids: [
      "projects",
      "search",
      "reactions",
      "device-notifications",
      "ai-titles",
    ],
  },
  {
    id: "responses",
    title: "Responses",
    ids: [
      "feedback",
      "followup-suggestions",
      "model-preferences",
      "streamdown-math",
      "streamdown-mermaid",
    ],
  },
  {
    id: "files",
    title: "Files & connections",
    ids: [
      "attachment-uploads",
      "research-reports",
      "image-viewer",
      "image-gallery",
      "video-viewer",
      "spreadsheet-viewer",
      "mcp",
      "board-threads",
    ],
  },
  {
    id: "access",
    title: "Access & permissions",
    ids: ["sharing", "guest-chat", "credits"],
  },
];

export const groupAppPlugins = (
  catalog: readonly InstallationCatalogItem[],
  ui: ApplicationId = "chat"
) => {
  const app: Application = applications[ui];
  const bundled = new Set(app.optional.flatMap((item) => item.plugins ?? []));
  const items = catalog.filter(
    (item) =>
      item.address === undefined &&
      item.definition?.kind === "plugin" &&
      pluginIssue(applications[ui], item.definition) === undefined &&
      !isPickerPlugin(item.definition.id) &&
      !bundled.has(item.definition.id) &&
      item.definition.id !== electronPlugin
  );
  const knownIds = new Set(appPluginGroups.flatMap(({ ids }) => ids));
  return [
    ...appPluginGroups.map(({ id, title, ids }) => ({
      id,
      title,
      items: ids.flatMap((plugin) =>
        items.filter((item) => item.definition?.id === plugin)
      ),
    })),
    {
      id: "other",
      title: "Other plugins",
      items: items.filter((item) => !knownIds.has(item.definition?.id ?? "")),
    },
  ].filter((group) => group.items.length > 0);
};
