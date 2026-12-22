import { dependencyBatches } from "../installation-graph";
import { pluginItemFor } from "../applications";
import { descriptorTarget } from "../descriptor-target";
import type { RegistryItem } from "shadcn/schema";
import { targetPath } from "./file-ownership";
import type { FileClaim } from "./file-ownership";
import { resolveProject } from "../project-plan";
import type { InstallationSelection } from "../installation";

const installationItems = (
  catalog: readonly RegistryItem[],
  selection: Readonly<InstallationSelection>
): RegistryItem[] => {
  const { descriptor, distribution } = resolveProject(selection);
  const roots = [
    ...distribution.plugins,
    ...distribution.tools,
    ...(typeof selection.gateway === "string" && selection.gateway !== ""
      ? [`${selection.gateway}-gateway`]
      : []),
    ...(selection.storage ? [`${selection.storage.source}-storage`] : []),
    ...(typeof selection.sandbox === "string" && selection.sandbox !== ""
      ? [`${selection.sandbox}-sandbox`]
      : []),
  ];
  const localItem = (source: string) => {
    const id = source.replace(/^@chatjs\//u, "");
    const name = pluginItemFor(descriptor, id)?.name ?? id;
    const item = catalog.find((candidate) => candidate.name === name);
    if (!item) {
      throw new Error(`Unknown local registry item: ${name}`);
    }
    return item;
  };
  const dependencies = (item: RegistryItem) =>
    (item.registryDependencies ?? []).flatMap((dependency) => {
      // Bare shadcn prerequisites belong to the host, not the ChatJS inventory.
      if (/^[a-z][a-z0-9-]*$/u.test(dependency)) {
        return [];
      }
      if (!dependency.startsWith("@chatjs/")) {
        throw new Error(`Unsupported registry dependency: ${dependency}`);
      }
      return [localItem(dependency)];
    });
  return [...dependencyBatches(roots.map(localItem), dependencies)].flat();
};

const itemClaims = (item: Readonly<RegistryItem>): FileClaim[] => {
  const claims = (item.files ?? []).map((file) => {
    if (typeof file.target !== "string" || file.target === "") {
      throw new Error(`Missing explicit target: ${item.name}/${file.path}`);
    }
    return { owner: item.name, source: file.path, target: file.target };
  });
  const target = descriptorTarget(item);
  if (
    target !== undefined &&
    !claims.some((claim) => targetPath(claim.target) === targetPath(target))
  ) {
    claims.push({
      owner: item.name,
      source: `descriptor:${item.name}`,
      target: targetPath(target),
    });
  }
  return claims;
};

export { installationItems, itemClaims };
