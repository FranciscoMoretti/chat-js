import { toolRequirements } from "../../chatjs/generated/tool-requirements";
import { gatewayEnvRequirements } from "../../chatjs/providers/gateway-defaults";
import { storageEnvRequirements } from "../../chatjs/providers/storage-options";
import { inspectToolConfiguration } from "../tool-readiness";

export const missingToolConfiguration = (
  name: string,
  environment: Readonly<NodeJS.ProcessEnv> = process.env,
  appStorageReady?: boolean
): string[] =>
  Object.hasOwn(toolRequirements, name)
    ? inspectToolConfiguration(
        name,
        toolRequirements,
        {
          gateway: gatewayEnvRequirements,
          storage: storageEnvRequirements,
        },
        environment,
        appStorageReady
      )
    : [];

export const assertToolConfigured = (
  name: string,
  appStorageReady?: boolean
): void => {
  const missing = missingToolConfiguration(name, process.env, appStorageReady);
  if (missing.length > 0) {
    throw new Error(
      `Capability ${name} is unavailable. Configure ${missing.join("; ")} in .env.local, then run chat-js setup.`
    );
  }
};
