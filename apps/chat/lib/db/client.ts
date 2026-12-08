import { env } from "@/lib/env";
import { runtimeDatabase } from "./runtime-client";

export const db = runtimeDatabase(env);
