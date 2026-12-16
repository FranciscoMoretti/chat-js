import type { RegistryItem } from "shadcn/schema";

export const modelLogoItem: RegistryItem = {
  name: "model-logo",
  type: "registry:item",
  description: "Display the provider logo of a chat model.",
  files: [
    {
      path: "src/ui/model-logo.tsx",
      target: "~/chatjs/ui/model-logo.tsx",
      type: "registry:file",
    },
  ],
};

export const modelSelectorUiItem: RegistryItem = {
  name: "model-selector-ui",
  type: "registry:item",
  description:
    "Model search, filters and option rows shared by the composer pickers.",
  registryDependencies: [
    "badge",
    "button",
    "checkbox",
    "input-group",
    "label",
    "popover",
    "@chatjs/model-logo",
  ],
  dependencies: ["@base-ui/react", "cmdk", "lucide-react"],
  files: ["model-selector-view.tsx", "use-optimistic-model-selection.ts"].map(
    (file) => ({
      path: `src/ui/model-selector/${file}`,
      target: `~/chatjs/ui/model-selector/${file}`,
      type: "registry:file" as const,
    })
  ),
};

export const chatModelSelectorItem: RegistryItem = {
  name: "chat-model-selector",
  type: "registry:item",
  description: "Connect the model picker to Chat's session and model catalog.",
  registryDependencies: [
    "@chatjs/model-selector-ui",
    "@chatjs/model-features",
    "@chatjs/popover-button",
  ],
  dependencies: ["motion"],
  files: [
    {
      path: "src/integrations/chat/login-cta-banner.tsx",
      target: "~/chatjs/integrations/chat/login-cta-banner.tsx",
      type: "registry:file",
    },
    {
      path: "src/integrations/chat/model-selector.tsx",
      target: "~/chatjs/integrations/chat/model-selector.tsx",
      type: "registry:file",
    },
  ],
};
