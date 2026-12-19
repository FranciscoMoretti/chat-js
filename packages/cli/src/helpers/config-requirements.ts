import type { AuthProvider } from "#cli/types";
import type { ReadonlyInput } from "./readonly-input";
import { builtInGateways } from "#cli/registry/gateways";
import { authProviderEnv } from "../../../registry/installation";

type EnvVarName = string;

interface EnvRequirement {
  readonly description: string;
  readonly options: readonly (readonly EnvVarName[])[];
}

const gatewayEnvRequirements: Record<string, EnvRequirement[]> =
  Object.fromEntries(
    builtInGateways.map(
      (item: ReadonlyInput<(typeof builtInGateways)[number]>) => [
        item.meta.chatjs.id,
        item.meta.chatjs.envRequirements.map((requirement) => ({
          ...requirement,
          description:
            requirement.description ??
            requirement.options
              .map((option) => option.join(" + "))
              .join(" or "),
        })),
      ]
    )
  );

const authEnvRequirements: Record<AuthProvider, EnvRequirement> = {
  github: {
    description: authProviderEnv.github.join(" + "),
    options: [authProviderEnv.github],
  },
  google: {
    description: authProviderEnv.google.join(" + "),
    options: [authProviderEnv.google],
  },
  vercel: {
    description: authProviderEnv.vercel.join(" + "),
    options: [authProviderEnv.vercel],
  },
};

export { authEnvRequirements, gatewayEnvRequirements };
export type { EnvRequirement };
