import { gatewayType } from "../../../chatjs/providers/gateway-defaults";

// The generated scaffold narrows gatewayType to the adapter it installed.
const installedGateway: string = gatewayType;
export const usesVercelGateway = installedGateway === "vercel";
