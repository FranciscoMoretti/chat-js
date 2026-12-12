import { createGateway } from "@/integrations/providers/gateway";
import type { GatewayProvider } from "./gateways/registry";
import {
  gatewayEnvVariables,
  gatewayType,
} from "@/chatjs/providers/gateway-defaults";
import { createModuleLogger } from "@/lib/logger";

let activeGateway: GatewayProvider | null = null;

export const getActiveGateway = (): GatewayProvider => {
  activeGateway ??= createGateway({
    env: Object.fromEntries(
      gatewayEnvVariables.map((name) => [name, process.env[name]])
    ),
    logger: createModuleLogger(`ai/gateways/${gatewayType}`),
  });
  return activeGateway;
};
