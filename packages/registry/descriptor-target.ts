import { pluginIdSchema } from "./metadata";
import type { RegistryItem } from "shadcn/schema";

export const descriptorTarget = (
  item: Readonly<RegistryItem>
): string | undefined => {
  const metadata: unknown = item.meta?.chatjs;
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    !("kind" in metadata)
  ) {
    return undefined;
  }
  if (metadata.kind === "plugin") {
    const id = pluginIdSchema.parse("id" in metadata ? metadata.id : item.name);
    return `~/chatjs/plugins/${id}/plugin.json`;
  }
  if (metadata.kind === "tool") {
    return `~/chatjs/tools/${item.name}/chatjs.json`;
  }
  return undefined;
};
