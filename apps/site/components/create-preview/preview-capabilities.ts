import type { PreviewCatalogItem } from "./preview-catalog";
import { matchesCatalogItem } from "../../../../packages/registry/installation-catalog";
import { hasPluginUi } from "../../../../packages/registry/plugin-entry";
import {
  applications,
  pluginIssue,
  webApplicationIds,
} from "../../../../packages/registry/applications";
import type { ApplicationId } from "../../../../packages/registry/applications";
import type { PreviewDefinition } from "../create-project";
import { previewDefinitions } from "./projects.generated";

export type PreviewApplication = keyof typeof previewDefinitions;
export const hasVisualPreview = (id: string): id is PreviewApplication =>
  Object.hasOwn(previewDefinitions, id);
export const previewFor = (id: ApplicationId): PreviewDefinition | undefined =>
  hasVisualPreview(id) ? previewDefinitions[id] : undefined;
export const previewApplication = (item: string) =>
  webApplicationIds
    .filter(hasVisualPreview)
    .find((id) =>
      previewDefinitions[id].scenes.some((scene) => scene.name === item)
    ) ?? "chat";
export const visibleScenes = (
  preview: PreviewDefinition,
  plugins: readonly string[]
) =>
  preview.scenes.filter(
    (scene) => scene.plugin === undefined || plugins.includes(scene.plugin)
  );
export const pluginExamples = (
  id: ApplicationId,
  catalog: readonly PreviewCatalogItem[],
  plugins: readonly string[]
) => {
  const exampleFor = previewFor(id)?.example;
  if (!exampleFor) {
    return [];
  }
  return plugins.flatMap((source) => {
    const item = catalog.find(
      (candidate) =>
        candidate.definition?.kind === "plugin" &&
        pluginIssue(applications[id], candidate.definition) === undefined &&
        matchesCatalogItem(candidate, source)
    );
    const example = item && exampleFor(item);
    return example === undefined ? [] : [{ source, example }];
  });
};
export const pluginPreviewLabel = ({
  definition,
  preview,
  address,
}: PreviewCatalogItem) => {
  if (definition?.kind !== "plugin") {
    return "Tool examples";
  }
  const live = hasPluginUi(definition, "installed-app-ui");
  if (address !== undefined) {
    return live || hasPluginUi(definition, "installed-layout")
      ? "Not previewed"
      : "Server only";
  }
  if (preview === "sample") {
    return "Sample preview";
  }
  if (preview === "installed") {
    return "Installed app only";
  }
  if (preview === "guest") {
    return "Preview as Guest";
  }
  if (live) {
    return "Live preview";
  }
  if (definition.requiresCapabilities?.includes("desktop") === true) {
    return "Desktop app only";
  }
  return hasPluginUi(definition, "installed-layout")
    ? "Not previewed"
    : "Server only";
};
