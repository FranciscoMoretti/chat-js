import { installedToolConfig } from "@/chatjs/generated/installed-config";

import { installedPluginConfig } from "@/chatjs/generated/installed-plugin-config";

for (const key of Object.keys(installedPluginConfig)) {
  if (Object.hasOwn(installedToolConfig, key)) {
    throw new Error(`Duplicate tool and plugin configuration key: ${key}`);
  }
}

export const toolConfig = { ...installedToolConfig, ...installedPluginConfig };
