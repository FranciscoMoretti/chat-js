import { registryResolution } from "../packages/cli/src/registry/resolution-context";
import { planInstallation } from "../packages/cli/src/utils/installation-plan";
import type { InstallationSelection } from "../packages/registry/installation";
import { registry, selectors } from "../packages/registry/registry";

type Item = (typeof registry.items)[number];

// Resolve real selectors, descriptors and dependencies without a registry server.
// Only the unrelated shadcn presentation primitives are stand-ins.
export const planFromCatalog = async (
  selection: InstallationSelection,
  extra: [string, Item][] = []
) => {
  const snapshot = new Map<string, Item>([
    ...[...selectors, ...registry.items].map((item): [string, Item] => [
      `@chatjs/${item.name}`,
      item,
    ]),
    ...extra,
  ]);
  for (const item of snapshot.values()) {
    for (const name of item.registryDependencies ?? []) {
      if (!name.startsWith("@chatjs/") && !snapshot.has(name)) {
        snapshot.set(name, { type: "registry:ui", name });
      }
    }
  }
  return await registryResolution.run(
    snapshot,
    async () =>
      await planInstallation(".", selection, {
        fresh: true,
        requireToolKind: true,
        useDefaultModelPicker: false,
      })
  );
};
