import { applications, pluginIssue } from "./applications";
import type { ApplicationId } from "./applications";
import { isPickerPlugin } from "./installation";
import { createCatalog } from "./create-catalog";
import type { InstallationCatalogItem } from "./installation-catalog";

export const appPluginGroups = [
  {
    title: "Conversations",
    ids: [
      "projects",
      "search",
      "reactions",
      "device-notifications",
      "ai-titles",
      "sharing",
    ],
  },
  {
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
    title: "Files & connections",
    ids: [
      "attachment-uploads",
      "image-viewer",
      "image-gallery",
      "video-viewer",
      "spreadsheet-viewer",
      "mcp",
    ],
  },
  { title: "Access & usage", ids: ["guest-chat", "credits"] },
];

interface ChoiceGroup {
  readonly title: string;
  readonly ids: readonly string[];
}

const choicesInGroup = (
  items: readonly InstallationCatalogItem[],
  ids: readonly string[]
) => ids.flatMap((id) => items.filter((item) => item.definition?.id === id));

const groupChoices = (
  items: readonly InstallationCatalogItem[],
  groups: readonly ChoiceGroup[],
  otherTitle: string
) => {
  const knownIds = new Set(groups.flatMap(({ ids }) => ids));
  return [
    ...groups.map(({ title, ids }) => ({
      title,
      items: choicesInGroup(items, ids),
    })),
    {
      title: otherTitle,
      items: items.filter((item) => !knownIds.has(item.definition?.id ?? "")),
    },
  ].filter((group) => group.items.length > 0);
};

export const groupAppPlugins = (
  catalog: readonly InstallationCatalogItem[],
  ui: ApplicationId = "chat"
) =>
  groupChoices(
    catalog.filter(
      (item) =>
        item.address === undefined &&
        item.definition?.kind === "plugin" &&
        pluginIssue(applications[ui], item.definition) === undefined &&
        !isPickerPlugin(item.definition.id) &&
        item.definition.id !== createCatalog.electron.pluginId
    ),
    appPluginGroups,
    "Other plugins"
  );
