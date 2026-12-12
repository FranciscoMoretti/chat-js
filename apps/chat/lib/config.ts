import { agentConfig } from "./agent-config";
import { webConfigSchema } from "./web-config";
import userConfig from "@/app.config";

export const config = { ...webConfigSchema.parse(userConfig), ai: agentConfig };
export type Config = typeof config;
