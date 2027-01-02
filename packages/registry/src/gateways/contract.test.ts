import { rejects } from "node:assert/strict";
import { describe, expect, it, mock } from "bun:test";

import { LiteLLMGateway } from "./litellm/src/gateway";
import { OpenAICompatibleGateway } from "./openai-compatible/src/gateway";
import { OpenAIGateway } from "./openai/src/gateway";
import { OpenRouterGateway } from "./openrouter/src/gateway";
import { VercelGateway } from "./vercel/src/gateway";
import { gatewayDefinitionSchema } from "./definition";
import { builtInGateways } from "./catalog";
import registryPackage from "../../package.json";

const OPTIONS_PARAMETER_INDEX = 0;
type AdapterOptions = NonNullable<
  ConstructorParameters<typeof VercelGateway>[typeof OPTIONS_PARAMETER_INDEX]
>;
type GatewayInstance =
  | InstanceType<typeof LiteLLMGateway>
  | InstanceType<typeof OpenAICompatibleGateway>
  | InstanceType<typeof OpenAIGateway>
  | InstanceType<typeof OpenRouterGateway>
  | InstanceType<typeof VercelGateway>;

const adapters: readonly Readonly<{
  name: GatewayInstance["type"];
  create: (options: AdapterOptions) => GatewayInstance;
  env: Readonly<Record<string, string>>;
  createImageModel: (
    options: AdapterOptions
  ) => ReturnType<NonNullable<GatewayInstance["createImageModel"]>> | null;
  createLanguageModel: (
    options: AdapterOptions
  ) => ReturnType<GatewayInstance["createLanguageModel"]>;
  createVideoModel: (
    options: AdapterOptions
  ) => ReturnType<NonNullable<GatewayInstance["createVideoModel"]>> | null;
  image: boolean;
  video: boolean;
}>[] = [
  {
    create: (options) => new VercelGateway(options),
    createImageModel: (options) =>
      new VercelGateway(options).createImageModel("openai/gpt-image-1"),
    createLanguageModel: (options) =>
      new VercelGateway(options).createLanguageModel("openai/gpt-5-mini"),
    createVideoModel: (options) =>
      new VercelGateway(options).createVideoModel("google/veo-3"),
    env: { AI_GATEWAY_API_KEY: "test" },
    image: true,
    name: "vercel",
    video: true,
  },
  {
    create: (options) => new OpenAIGateway(options),
    createImageModel: (options) =>
      new OpenAIGateway(options).createImageModel("dall-e-3"),
    createLanguageModel: (options) =>
      new OpenAIGateway(options).createLanguageModel("gpt-5-mini"),
    createVideoModel: (options) => new OpenAIGateway(options).createVideoModel,
    env: { OPENAI_API_KEY: "test" },
    image: true,
    name: "openai",
    video: false,
  },
  {
    create: (options) => new OpenRouterGateway(options),
    createImageModel: (options) =>
      new OpenRouterGateway(options).createImageModel,
    createLanguageModel: (options) =>
      new OpenRouterGateway(options).createLanguageModel("openai/gpt-5-mini"),
    createVideoModel: (options) =>
      new OpenRouterGateway(options).createVideoModel,
    env: { OPENROUTER_API_KEY: "test" },
    image: false,
    name: "openrouter",
    video: false,
  },
  {
    create: (options) => new OpenAICompatibleGateway(options),
    createImageModel: (options) =>
      new OpenAICompatibleGateway(options).createImageModel(
        "custom-image-model"
      ),
    createLanguageModel: (options) =>
      new OpenAICompatibleGateway(options).createLanguageModel("custom-model"),
    createVideoModel: (options) =>
      new OpenAICompatibleGateway(options).createVideoModel,
    env: { OPENAI_COMPATIBLE_BASE_URL: "https://example.test/v1" },
    image: true,
    name: "openai-compatible",
    video: false,
  },
  {
    create: (options) => new LiteLLMGateway(options),
    createImageModel: (options) =>
      new LiteLLMGateway(options).createImageModel("custom-image-model"),
    createLanguageModel: (options) =>
      new LiteLLMGateway(options).createLanguageModel("custom-model"),
    createVideoModel: (options) => new LiteLLMGateway(options).createVideoModel,
    env: { LITELLM_BASE_URL: "https://example.test" },
    image: true,
    name: "litellm",
    video: false,
  },
];

describe.each(adapters)("$name gateway contract", (adapter) => {
  it("creates AI SDK v4 models and exposes unsupported factories as null", () => {
    const gateway = adapter.create({ env: adapter.env });
    expect(gateway.type).toBe(adapter.name);
    expect(gateway.createImageModel !== null).toBe(adapter.image);
    expect(gateway.createVideoModel !== null).toBe(adapter.video);
    const item = builtInGateways.find(
      (candidate) => candidate.meta.chatjs.id === adapter.name
    );
    expect(item?.meta.chatjs.defaults.defaultModel).toBeTruthy();
    expect(item?.meta.chatjs.defaults.roles.light).toBeTruthy();
    expect(item?.meta.chatjs.capabilities).toEqual({
      image: adapter.image,
      video: adapter.video,
    });
    const versions = Object.entries(registryPackage.devDependencies).map(
      ([name, version]) => `${name}@${version}`
    );
    for (const spec of item?.dependencies ?? []) {
      if (spec.includes("@")) {
        expect(versions).toContain(spec);
      }
    }
    expect(
      adapter.createLanguageModel({ env: adapter.env }).specificationVersion
    ).toBe("v4");
    expect(adapter.createImageModel({ env: adapter.env }) !== null).toBe(
      adapter.image
    );
    expect(adapter.createVideoModel({ env: adapter.env }) !== null).toBe(
      adapter.video
    );
  });

  it("rejects discovery when the gateway is unavailable", async () => {
    const gateway = adapter.create({
      env: adapter.env,
      fetch: mock<typeof fetch>().mockResolvedValue(
        new Response(null, { status: 503 })
      ),
    });
    await rejects(gateway.fetchModels(), /503/u);
  });
});

it("accepts explicit text tiers without inventing targets for omitted tiers", () => {
  const gateway = builtInGateways[0].meta.chatjs;
  const parse = (roles: Record<string, string>) =>
    gatewayDefinitionSchema.parse({
      ...gateway,
      defaults: { ...gateway.defaults, roles },
    }).defaults.roles;
  expect(parse({ light: "local/small" })).toEqual({ light: "local/small" });
  const tiers = {
    light: "local/small",
    standard: "local/general",
    advanced: "local/large",
    frontier: "local/pro",
  };
  expect(parse(tiers)).toEqual(tiers);
  expect(() => parse({ ...tiers, advanced: "" })).toThrow();
});
