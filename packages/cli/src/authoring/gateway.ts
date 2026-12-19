import { z } from "zod";
import { requireSecure } from "../registry/transport";
import { gatewayMetadata } from "../../../registry/src/gateways/metadata";
import type { AuthoredItem } from "../../../registry/authoring";

export const compatibleGateway = (
  item: Extract<AuthoredItem, { kind: "openai-compatible" }>,
  customModels: boolean
) => {
  const endpoint = new URL(
    z.url({ protocol: /^https?$/u }).parse(item.baseURL)
  );
  requireSecure(endpoint.href);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new Error("Use a base URL without credentials, query or fragment.");
  }
  const sdk = gatewayMetadata["openai-compatible"];
  const model = item.defaultModel;
  const id = JSON.stringify(item.id);
  const key = JSON.stringify(item.apiKeyEnv);
  return {
    dependencies: [
      `${sdk.dependency}@${sdk.version}`,
      ...(item.dependencies ?? []),
    ],
    definition: {
      defaults: {
        roles: { fast: model, balanced: model, smart: model },
        workflows: {
          chat: model,
          pdf: model,
          title: model,
          chatImageCompatible: model,
        },
        curatedDefaults: [model],
        disabledModels: [],
        providerOrder: [],
      },
      envRequirements: [{ options: [[item.apiKeyEnv]] }],
      capabilities: { image: false, video: false },
    },
    source: `import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
import type { GatewayProvider } from "@/chatjs/core/gateway/gateway-provider";
import type { AiGatewayModel } from "@/chatjs/core/gateway/models";
import { GatewayRuntime } from "@/chatjs/core/gateway/runtime";
${customModels ? 'import { mapModel } from "./gateway/models";\n' : ""}
const baseURL = ${JSON.stringify(endpoint.href.replace(/\/+$/u, ""))};
const apiKeyEnv = ${key};
const entry = z.looseObject({
  id: z.string().min(1),
  owned_by: z.string().nullish(),
  created: z.number().nullish(),
});

export class Gateway extends GatewayRuntime implements GatewayProvider<${id}> {
  readonly type = ${id} as const;
  readonly createImageModel = null;
  readonly createVideoModel = null;

  private apiKey() {
    const key = this.env[apiKeyEnv];
    if (key === undefined || key === "") {
      throw new Error(\`\${apiKeyEnv} is not configured\`);
    }
    return key;
  }

  createLanguageModel(modelId: string) {
    return createOpenAICompatible({ name: this.type, baseURL, apiKey: this.apiKey() })(modelId);
  }

  async fetchModels(): Promise<AiGatewayModel[]> {
    const response = await this.fetch(\`\${baseURL}/models\`, {
      headers: { Authorization: \`Bearer \${this.apiKey()}\` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(\`Model discovery failed, HTTP \${response.status}\`);
    }
    const { data } = z.object({ data: z.array(z.unknown()) }).parse(await response.json());
    const models: AiGatewayModel[] = [];
    for (const value of data) {
      const parsed = entry.safeParse(value);
      if (!parsed.success) { continue; }
      const raw = parsed.data;
      const model: AiGatewayModel = {
        id: raw.id, name: raw.id, type: "language", object: "model",
        created: raw.created ?? 0, owned_by: raw.owned_by ?? "unknown",
        description: "", pricing: {}, context_window: 0, max_tokens: 0,
      };
      ${customModels ? "const mapped = mapModel(raw, model);\n      if (mapped) { models.push(mapped); }" : "models.push(model);"}
    }
    if (data.length && !models.length) {
      throw new Error("No valid language models in catalog");
    }
    return models;
  }
}
`,
  };
};
