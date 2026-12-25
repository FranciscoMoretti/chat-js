import { builtInGateways } from "#cli/registry/gateways";
import { readFileSync } from "node:fs";

/** An independently hosted registry with a name, credentials and file layout unknown to the CLI. */
export const externalGatewayFixture = () => {
  const openAiCompatibleGateway = builtInGateways.find(
    (item: {
      readonly meta: { readonly chatjs: { readonly id: string } };
    }): boolean => item.meta.chatjs.id === "openai-compatible"
  );
  if (!openAiCompatibleGateway) {
    throw new Error("Missing OpenAI-compatible gateway fixture");
  }
  const base = structuredClone(openAiCompatibleGateway);
  const adapter = readFileSync(
    new URL(
      "../../registry/src/gateways/openai-compatible/src/gateway.ts",
      import.meta.url
    ),
    "utf-8"
  )
    .replaceAll('"openai-compatible"', '"acme"')
    .replaceAll("OPENAI_COMPATIBLE_BASE_URL", "ACME_BASE_URL")
    .replaceAll("OPENAI_COMPATIBLE_API_KEY", "ACME_API_KEY");
  return {
    adapter: {
      files: [
        {
          content: adapter,
          path: "adapter.ts",
          target: "~/chatjs/providers/gateway/adapter.ts",
          type: "registry:file",
        },
      ],
      name: "acme-adapter",
      type: "registry:item",
    },
    root: {
      ...base,
      files: [
        {
          content: 'export { Gateway } from "./gateway/adapter";\n',
          path: "gateway.ts",
          target: "~/chatjs/providers/gateway.ts",
          type: "registry:file",
        },
      ],
      meta: {
        chatjs: {
          ...base.meta.chatjs,
          envRequirements: [{ options: [["ACME_BASE_URL", "ACME_API_KEY"]] }],
          id: "acme",
          optionalEnv: [],
        },
      },
      name: "acme-gateway",
      registryDependencies: ["./adapter.json"],
    },
  };
};
