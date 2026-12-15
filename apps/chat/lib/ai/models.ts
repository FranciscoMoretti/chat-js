import { unstable_cache } from "next/cache";
import { agentConfig } from "@/lib/agent-config";
import { discoverModels } from "./model-catalog";

export const fetchModels = unstable_cache(
  discoverModels,
  [`ai-gateway-models-${agentConfig.gateway}`],
  { revalidate: 3600, tags: ["ai-gateway-models"] }
);
