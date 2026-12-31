import { unstable_cache } from "next/cache";
import { agentConfig } from "@/lib/agent-config";
import { discoverChatModels } from "./chat-catalog";

export const fetchModels = unstable_cache(
  discoverChatModels,
  [`ai-gateway-models-${agentConfig.gateway}`],
  { revalidate: 3600, tags: ["ai-gateway-models"] }
);
