import type { RegistryItem } from "shadcn/schema";
import type { OwnedFile } from "./file-ownership";

// Approved core contract. Additions need review, not a snapshot of current imports.
const publicCoreContracts: ReadonlySet<string> = new Set([
  "lib/readonly-native-surface.ts",
  "lib/logger.ts",
  "lib/utils.ts",
  "components/app-icons.tsx",
  "chatjs/core/authentication/contracts.ts",
  "chatjs/core/ui/slots.tsx",
  "chatjs/core/artifacts/images.ts",
  "chatjs/core/billing/contracts.ts",
  "chatjs/core/chat/turn-model-picker.ts",
  "chatjs/core/tools/define-renderer.tsx",
  "chatjs/core/session/contracts.ts",
  "chatjs/core/chat/contracts.ts",
  "chatjs/core/installation/contracts.ts",
  "chatjs/core/tools/validate-output.ts",
  "lib/eve/session-identity.ts",
  "lib/config-models.ts",
  "chatjs/core/gateway/defaults.ts",
  "chatjs/core/gateway/gateway-provider.ts",
  "chatjs/core/gateway/models.ts",
  "chatjs/core/gateway/provider-types.ts",
  "chatjs/core/gateway/runtime.ts",
]);

// These adapters bind the selected provider. Feature source has no direct
// access to a provider implementation.
const providerBindings = new Map([
  ["integrations/providers/storage.ts", "chatjs/providers/storage.ts"],
  ["integrations/providers/gateway.ts", "chatjs/providers/gateway.ts"],
  ["integrations/factory/lib/board-storage.ts", "chatjs/providers/storage.ts"],
]);

const crossingStatus = (
  from: Readonly<OwnedFile>,
  to: Readonly<OwnedFile>,
  generated: boolean,
  items: readonly RegistryItem[]
):
  | "declared-dependency"
  | "generated-composition"
  | "public-core-contract"
  | "needs-review" => {
  if (from.kind === "core" && generated) {
    return "generated-composition";
  }
  if (providerBindings.get(from.path) === to.path) {
    return "generated-composition";
  }
  if (
    to.kind === "core" &&
    (publicCoreContracts.has(to.path) ||
      /^components\/ui\/[^/]+\.tsx?$/u.test(to.path))
  ) {
    return "public-core-contract";
  }
  if (
    from.owners.some((owner) => {
      const dependencies =
        items.find((item) => item.name === owner)?.registryDependencies ?? [];
      return to.owners.some((target) =>
        dependencies.includes(`@chatjs/${target}`)
      );
    })
  ) {
    return "declared-dependency";
  }
  return "needs-review";
};

export { crossingStatus };
