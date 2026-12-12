import type {
  GatewayImageModelIdMap,
  GatewayModelIdMap,
  GatewayType,
} from "./gateways/registry";
import type agentConfig from "@/agent.config";

/** The gateway type actively selected in agent.config.ts */
type ActiveGatewayType = typeof agentConfig extends {
  ai: { gateway: infer ConfiguredGateway extends GatewayType };
}
  ? ConfiguredGateway
  : GatewayType;

/** Curated configuration ID for the active gateway. */
type ModelId = GatewayModelIdMap[ActiveGatewayType];

// UI IDs come from a live gateway catalog and persisted selections, including
// reasoning variants and newly published models absent from SDK literal lists.
type AppModelId = string;

type ImageModelId = GatewayImageModelIdMap[ActiveGatewayType];
export type { ActiveGatewayType, AppModelId, ImageModelId, ModelId };
