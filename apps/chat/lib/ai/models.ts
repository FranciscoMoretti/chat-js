import { unstable_cache } from "next/cache";
import { gatewayType } from "@/chatjs/providers/gateway-defaults";
import { discoverChatModels } from "./chat-catalog";

export const fetchModels = unstable_cache(
  discoverChatModels,
  [`ai-gateway-models-${gatewayType}`],
  { revalidate: 3600, tags: ["ai-gateway-models"] }
);
