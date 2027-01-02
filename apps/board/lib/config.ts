import type { z } from "zod";
import { webConfigSchema } from "./web-config";
import userConfig from "@/app.config";

export type AppConfig = z.input<typeof webConfigSchema>;
export const config = webConfigSchema.parse(userConfig);
export type Config = typeof config;
