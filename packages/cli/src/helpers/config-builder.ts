import { applications } from "../../../registry/applications";
import type { WebApplicationId } from "../../../registry/applications";
import { resolveInfrastructure } from "../../../registry/infrastructure";
import type { InstallationSelection } from "../../../registry/installation";
import { authProviders } from "../../../registry/installation";
import type { AuthProvider } from "#cli/types";
import { AUTHENTICATION_DEFAULTS } from "../../../web/next/lib/web-config";

export const webProjectSettings = (selection: InstallationSelection) => {
  const { app, target } = resolveInfrastructure(selection);
  const { kind, ...settings } = app;
  // Only the authored model policy controls access after installation.
  if ("modelIds" in settings) {
    delete settings.modelIds;
  }
  return { app: kind, ...settings, hosting: target };
};

export const buildConfigTs = ({
  product,
  auth,
  restrictedAccess,
  ...identity
}: {
  product: WebApplicationId;
  restrictedAccess?: boolean;
  appName: string;
  appPrefix: string;
  auth: Record<AuthProvider, boolean>;
}) => {
  const authentication = Object.fromEntries(
    authProviders
      .filter((key) => AUTHENTICATION_DEFAULTS[key] !== auth[key])
      .map((key) => [key, auth[key]])
  );
  const settings = {
    ...identity,
    appDescription: `${applications[product].label} powered by ChatJS`,
    ...(restrictedAccess === true && { restrictedAccess }),
    ...(Object.keys(authentication).length > 0 && { authentication }),
  };
  return `import type { AppConfig } from "./lib/config";

export default ${JSON.stringify(settings, null, 2)} satisfies AppConfig;
`;
};

export const renderModelPolicy = (modelIds?: readonly string[]) => {
  const settings =
    modelIds && modelIds.length > 0
      ? `{ modelIds: ${JSON.stringify(modelIds)} }`
      : "{}";
  return `import { defineModelPolicy } from "@/lib/ai/model-policy";

export const modelPolicy = defineModelPolicy(${settings});
`;
};
