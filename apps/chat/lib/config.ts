import { installedPlugins } from "@/chatjs/generated/installed";
import { webConfigSchema } from "./web-config";
import userConfig from "@/app.config";

const settings = webConfigSchema.parse(userConfig);
export const config = {
  ...settings,
  features: {
    parallelResponses:
      settings.features.parallelResponses &&
      installedPlugins.has("parallel-responses"),
  },
};
export type Config = typeof config;
