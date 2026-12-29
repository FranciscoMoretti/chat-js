import type { EnvRequirement } from "@/lib/config-requirements";
import type { createStorageAdapter } from "./storage";

const storageOptions = {
  bucket: "chatjs-demo-files",
} satisfies Parameters<typeof createStorageAdapter>[0];
const storageId = "neon";
const storageEnvRequirements: EnvRequirement[] = [
  {
    description: "Neon configuration",
    options: [["AWS_ENDPOINT_URL_S3"]],
  },
];
export { storageOptions, storageId, storageEnvRequirements };
