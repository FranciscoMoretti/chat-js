import type { ConfigMediaModelId } from "./provider-types.ts";
import type { GatewayProvider } from "./gateway-provider.ts";

const MODEL_ID_PARAMETER_INDEX = 0;

type LanguageModelId<TGateway extends GatewayProvider> = Parameters<
  TGateway["createLanguageModel"]
>[typeof MODEL_ID_PARAMETER_INDEX];

interface GatewayModelDefaults<TGateway extends GatewayProvider> {
  curatedDefaults: LanguageModelId<TGateway>[];
  disabledModels: LanguageModelId<TGateway>[];
  providerOrder: string[];
  roles: {
    guest?: LanguageModelId<TGateway>;
    light: LanguageModelId<TGateway>;
    standard?: LanguageModelId<TGateway>;
    advanced?: LanguageModelId<TGateway>;
    frontier?: LanguageModelId<TGateway>;
    image?: ConfigMediaModelId<TGateway["createImageModel"]>;
    video?: ConfigMediaModelId<TGateway["createVideoModel"]>;
  };
  defaultModel: LanguageModelId<TGateway>;
}

export type { GatewayModelDefaults };
