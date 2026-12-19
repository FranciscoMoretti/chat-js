import { webConfigSchema } from "./web-config";
import userConfig from "@/app.config";

export const config = webConfigSchema.parse(userConfig);
export type Config = typeof config;
