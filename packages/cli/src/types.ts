import type { authProviders } from "../../registry/installation";
import { builtInGateways } from "./registry/gateways";

type PackageManager = "bun" | "npm" | "pnpm" | "yarn";

const GATEWAYS = builtInGateways.map(
  (
    item: Readonly<{
      meta: Readonly<{
        chatjs: Readonly<{
          id: (typeof builtInGateways)[number]["meta"]["chatjs"]["id"];
        }>;
      }>;
    }>
  ) => item.meta.chatjs.id
);

type Gateway = string;

type AuthProvider = (typeof authProviders)[number];

export { authProviders as AUTH_PROVIDERS } from "../../registry/installation";
export { GATEWAYS };
export type { AuthProvider, Gateway, PackageManager };
