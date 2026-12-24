import type {
  Experimental_VideoModelV4,
  LanguageModelV4,
} from "@ai-sdk/provider";
import {
  aiGatewayModelSchema,
  isAiGatewayModelType,
} from "@/chatjs/core/gateway/models";
import type { AiGatewayModel } from "@/chatjs/core/gateway/models";
import type { GatewayProvider } from "@/chatjs/core/gateway/gateway-provider";
import { GatewayRuntime } from "@/chatjs/core/gateway/runtime";
import type { ImageModel } from "ai";

import { createGateway } from "@ai-sdk/gateway";
import type { gateway } from "@ai-sdk/gateway";
import { getVercelOidcToken } from "@vercel/oidc";
import { z } from "zod";

const MODEL_DISCOVERY_TIMEOUT_MS = 10_000;
const MODEL_ID_PARAMETER_INDEX = 0;
type VercelImageModelId = Parameters<
  (typeof gateway)["imageModel"]
>[typeof MODEL_ID_PARAMETER_INDEX];
type VercelVideoModelId = Parameters<
  (typeof gateway)["videoModel"]
>[typeof MODEL_ID_PARAMETER_INDEX];

const EMPTY_MODEL_TYPE_COUNT = 0;
const modelDiscriminatorSchema = z.object({ type: z.string() });
const modelsEnvelopeSchema = z.object({
  data: z.array(z.unknown()),
  object: z.literal("list"),
});
// Routers such as vercel/auto omit pricing. Keep costs unknown so callers
// that require published token rates can reject that model individually.
const vercelModelSchema = aiGatewayModelSchema.extend({
  pricing: aiGatewayModelSchema.shape.pricing.default({}),
});
const modelAvailability = z.object({
  model_eligibility: z
    .object({
      status: z.string(),
      category: z.string().optional(),
    })
    .optional(),
});

class VercelGateway
  extends GatewayRuntime
  implements GatewayProvider<"vercel">
{
  public readonly type = "vercel" as const;

  public createLanguageModel(
    modelId: Parameters<
      (typeof gateway)["languageModel"]
    >[typeof MODEL_ID_PARAMETER_INDEX]
  ): LanguageModelV4 {
    return this.getProvider()(modelId);
  }

  public createImageModel(modelId: VercelImageModelId): ImageModel {
    return this.getProvider().imageModel(modelId);
  }

  public createVideoModel(
    modelId: VercelVideoModelId
  ): Experimental_VideoModelV4 {
    return this.getProvider().videoModel(modelId);
  }

  private provider?: ReturnType<typeof createGateway>;

  private getProvider(): ReturnType<typeof createGateway> {
    this.provider ??= createGateway({ apiKey: this.env.AI_GATEWAY_API_KEY });
    return this.provider;
  }

  private async getApiKey(): Promise<string | null> {
    const apiKey = this.env.AI_GATEWAY_API_KEY;

    if (typeof apiKey === "string" && apiKey !== "") {
      return apiKey;
    }
    const oidcToken = this.env.VERCEL_OIDC_TOKEN;
    if (typeof oidcToken === "string" && oidcToken !== "") {
      return oidcToken;
    }
    return await getVercelOidcToken().catch(() => null);
  }

  public async fetchModels(): Promise<AiGatewayModel[]> {
    const apiKey = await this.getApiKey();
    const catalogUrl = "https://ai-gateway.vercel.sh/v1/models";
    const url =
      apiKey === null ? catalogUrl : `${catalogUrl}?include_availability`;
    this.log.debug({ url }, "Fetching models from Vercel AI Gateway");

    const response = await this.fetch(url, {
      headers:
        apiKey === null ? undefined : { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(MODEL_DISCOVERY_TIMEOUT_MS),
    });

    if (!response.ok) {
      this.log.error(
        { status: response.status, statusText: response.statusText, url },
        "Vercel AI Gateway returned non-OK response"
      );
      throw new Error(
        `Failed to fetch models: ${response.status} ${response.statusText}`
      );
    }

    const bodyRaw: unknown = await response.json();
    const body = modelsEnvelopeSchema.parse(bodyRaw);
    const unsupportedTypes = new Set<string>();
    const models: AiGatewayModel[] = [];

    for (const candidate of body.data) {
      const { type } = modelDiscriminatorSchema.parse(candidate);
      if (isAiGatewayModelType(type)) {
        const availability = modelAvailability.safeParse(candidate);
        const eligibility = availability.data?.model_eligibility;
        if (
          eligibility?.status === "ineligible" &&
          (eligibility.category === "policy" ||
            eligibility.category === "configuration")
        ) {
          continue;
        }
        models.push(vercelModelSchema.parse(candidate));
      } else {
        unsupportedTypes.add(type);
      }
    }

    if (unsupportedTypes.size > EMPTY_MODEL_TYPE_COUNT) {
      this.log.warn(
        {
          modelCount: body.data.length,
          skippedModelCount: body.data.length - models.length,
          unsupportedTypes: [...unsupportedTypes],
        },
        "Skipping models with unsupported types from Vercel AI Gateway"
      );
    }

    this.log.info(
      { modelCount: models.length },
      "Successfully fetched models from Vercel AI Gateway"
    );
    return models;
  }
}
export { VercelGateway as Gateway, VercelGateway };
