import { z } from "zod";
import { aiGatewayModelSchema } from "@/chatjs/core/gateway/models";
import { gatewayType } from "@/chatjs/providers/gateway-defaults";
import { getEveEnv } from "../eve/connection-env";
import { connectAgent, workerOrigin } from "../eve/worker-host";
import { chatModelsPath } from "../eve/chat-ready";
import {
  cacheModelCatalog,
  discoverModels,
  loadModelCatalog,
} from "./model-catalog";
import { toModelData } from "./to-model-data";

const catalog = z.object({
  gateway: z.literal(gatewayType),
  models: z.array(aiGatewayModelSchema),
});
const MODEL_TIMEOUT_MS = 15_000;
const readWorkerModels = async () => {
  const env = getEveEnv();
  const url = new URL(chatModelsPath, workerOrigin(env.EVE_INTERNAL_ORIGIN));
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    headers: { authorization: `Bearer ${env.EVE_GATEWAY_SECRET}` },
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
  });
  if (response.status !== 200) {
    throw new Error("Worker model catalog unavailable.");
  }
  return catalog.parse(await response.json()).models.map(toModelData);
};

export const discoverChatModels = connectAgent
  ? readWorkerModels
  : discoverModels;
export const loadChatModels = connectAgent
  ? cacheModelCatalog(readWorkerModels)
  : loadModelCatalog;
