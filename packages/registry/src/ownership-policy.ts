import { pluginEntriesForHost } from "../plugin-entry";
import type { RegistryItem } from "shadcn/schema";
import type { OwnedFile } from "./file-ownership";

// Host interfaces are named contracts. Internals beside them remain private.
const interfaces: Readonly<Record<string, readonly string[]>> = {
  "chatjs/generated/installed.ts": ["installedPlugins"],
  "chatjs/generated/installed-turn-models.ts": ["TurnModelPicker"],
  "components/auth-form-view.tsx": ["AuthFormView"],
  "components/auth-providers.tsx": ["SocialAuthProviders"],
  "components/chat/chat-conversation.tsx": ["ChatConversation"],
  "components/chat/chat-welcome-view.tsx": ["ChatWelcomeView"],
  "components/upgrade-cta/login-prompt.tsx": ["LoginPrompt"],
  "components/chat-header-view.tsx": ["ChatHeaderView"],
  "components/chat/chat-navigation.tsx": ["useActiveChatId"],
  "components/composer/control.ts": ["ComposerControlProps"],
  "components/eve/conversation-recovery.tsx": ["ConversationRecovery"],
  "components/eve/new-conversation.tsx": ["NewConversation"],
  "components/eve/eve-history-list.tsx": [
    "useConversationHistory",
    "ConversationList",
    "ConversationPage",
  ],
  "components/eve/eve-composer.tsx": ["EveComposer"],
  "lib/workspace/access.ts": ["authorizeBoard", "BoardAccess"],
  "lib/workspace/body.ts": ["readBoardJson"],
  "lib/workspace/thread.ts": ["readBoardThread"],
  "components/message-action.tsx": ["MessageAction"],
  "components/navigation-links.tsx": [
    "BreadcrumbNavigationLink",
    "MenuLink",
    "SidebarLink",
  ],
  "components/settings/settings-navigation-link.tsx": ["SettingsLink"],
  "components/sidebar-menus.tsx": ["SidebarActionMenu"],
  "components/internal-link.tsx": ["InternalLink"],
  "components/chat-loading-shell.tsx": ["ChatLoadingShell"],
  "components/file-viewer-actions.tsx": [
    "FileReference",
    "FileViewerProps",
    "FileViewerActions",
  ],
  "components/chat-slots.tsx": [
    "SidebarHeaderItems",
    "SidebarSections",
    "ChatActions",
    "ChatBreadcrumbs",
    "ChatHeaderActions",
    "MessageActions",
    "MessageResponses",
    "ChatSuggestions",
    "ComposerAttachments",
    "ComposerExtensions",
    "SettingsLinks",
    "ModelSettingsLink",
    "AccountSummary",
  ],
  "components/chat/model-catalog.ts": ["useChatModels"],
  "components/chat/model-preference.ts": ["useDefaultModel"],
  "lib/eve/session-identity.ts": ["isAccountSession"],
  "providers/session-provider.tsx": ["useSession"],
  "lib/db/runtime-client.ts": ["createPostgresPool"],
  "lib/eve/session-requests.ts": [
    "endSessionOnUnload",
    "safeStreamQuery",
    "sessionEndpoint",
  ],
  "lib/eve/conversation-scope.ts": ["resolveEveConversationScope"],
  "lib/eve/readiness.ts": ["assertAgentConfigured"],
  "lib/eve/conversation-snapshot.ts": ["readConversationSnapshot"],
  "lib/eve/start-conversation.ts": ["startConversation"],
  "lib/eve/local-deletion-available.ts": ["localCleanupAvailable"],
  "lib/chat-after-create.ts": ["scheduleRootCreation"],
  "lib/file-storage.ts": ["FileUploader", "isFileStorageConfigured"],
  "lib/logger.ts": ["createModuleLogger"],
  "lib/db/message-display.ts": ["getEveMessageDisplayReceipts"],
  "lib/eve/shared-messages.ts": ["sharedEveMessages"],
  "lib/eve/draft.ts": ["attachmentDigest", "draftAttachment"],
  "lib/eve/upload-attachment.ts": ["uploadOwnedAttachment"],
  "lib/eve/turn-tools.ts": ["allowRemoteTools"],
  "lib/db/update-owned-chat.ts": ["updateOwnedChat"],
  "lib/db/conversation-history.ts": ["listConversationHistory"],
  "lib/eve/project-creation.ts": ["projectCreationScope"],
  "lib/eve/creation-contract.ts": [
    "CreationRejectedError",
    "CreationContribution",
    "TurnContribution",
    "StorageAccess",
    "SelectedCreation",
    "SingleCreation",
    "Contribution",
  ],
  "lib/eve/contracts.ts": [
    "EveForkKind",
    "conversationFields",
    "modelIdentifier",
    "validateConversation",
  ],
  "lib/eve/readonly-message-types.ts": [
    "ReadonlyEveMessage",
    "ReadonlyEveMessageInput",
  ],
  "lib/eve/model-selection.ts": [
    "resolveAuxiliaryModel",
    "resolveEveModel",
    "loadEveModelDefinition",
  ],
  "lib/eve/model-accounting.ts": ["resolveMeteredModel"],
  "lib/eve/model-ledger.ts": ["ModelCallScope"],
  "lib/eve/conversation-title.ts": [
    "compactTitle",
    "eveConversationTitleFallback",
  ],
  "lib/config.ts": ["config", "Config"],
  "lib/agent-config.ts": ["agentConfig", "agentModel"],
  "lib/constants.ts": ["appPrefix"],
  "lib/config-requirements.ts": [
    "EnvRequirement",
    "getMissingRequirement",
    "formatRequirementDescription",
    "isRequirementSatisfied",
  ],
  "lib/auth.ts": ["Session", "auth"],
  "lib/ai/app-model-id.ts": ["AppModelId"],
  "lib/ai/model-data.ts": ["ModelData"],
  "lib/social-auth.ts": ["SocialAuthSignInOptions"],
  "trpc/query-client.ts": ["makeQueryClient"],
  "trpc/react.tsx": ["useTRPC", "useTRPCClient"],
  "trpc/routers/_app.ts": ["AppRouter"],
  "trpc/server.tsx": ["trpc", "getQueryClient", "HydrateClient"],
  "trpc/init.ts": ["createTRPCRouter", "protectedProcedure"],
  "trpc/eve-owned-procedure.ts": ["eveMutationProcedure", "eveOwnedProcedure"],
};

const primitives: Readonly<Record<string, readonly string[]>> = {
  "lib/url.ts": ["getBaseUrl"],
  "components/auth-card-skeleton.tsx": ["AuthCardSkeleton"],
  "components/hint.tsx": ["Hint"],
  "components/menu-button.tsx": ["MenuButton"],
  "components/text-value.ts": ["hasText", "nonEmptyText"],
  "components/task-cleanup.ts": ["withTaskCleanup"],
  "hooks/use-image-load-error.ts": ["useImageLoadError"],
  "hooks/use-mobile.ts": ["useIsMobile"],
  "lib/readonly-react-node.ts": ["ReadonlyReactNode"],
  "lib/is-non-empty-string.ts": ["isNonEmptyString"],
  "lib/file-url.ts": [
    "FILES_PATH",
    "createFileUrl",
    "isFileStorageKey",
    "keyFromFileUrl",
  ],
  "lib/utils.ts": ["cn"],
};

const serverIntegrations: Readonly<
  Partial<
    Record<
      string,
      {
        owner: string;
        uses: Readonly<Partial<Record<string, readonly string[]>>>;
      }
    >
  >
> = {
  "chatjs/integrations/chat/generated-files.ts": {
    owner: "generated-files",
    uses: {
      "lib/db/eve-files.ts": [
        "reserveEveGeneratedFile",
        "withEveConversationFile",
      ],
      "lib/file-storage.ts": [
        "createFileId",
        "uploadFileAtKey",
        "getFileMetadata",
        "downloadFile",
      ],
    },
  },
  "chatjs/integrations/chat/session-address.ts": {
    owner: "scoped-sessions",
    uses: { "lib/env.ts": ["env"] },
  },
  "chatjs/integrations/chat/session-credentials.ts": {
    owner: "scoped-sessions",
    uses: { "lib/eve/connection-env.ts": ["getEveEnv"] },
  },
  "chatjs/integrations/chat/scoped-sessions.ts": {
    owner: "scoped-sessions",
    uses: {
      "lib/eve/connection-options.ts": ["getEveConnectionOptions"],
      "lib/eve/worker-dispatch.ts": ["workerDispatch"],
      "lib/eve/request-policy.ts": ["sameOrigin"],
      "lib/env.ts": ["env"],
    },
  },
  "chatjs/integrations/media/tool-models.ts": {
    owner: "media-generation",
    uses: {
      "lib/ai/active-gateway.ts": ["getActiveGateway"],
      "lib/eve/resolve-model.ts": ["createGatewayLanguageModel"],
    },
  },
  "chatjs/integrations/media/tool-cost.ts": {
    owner: "media-generation",
    uses: {
      "lib/ai/model-catalog.ts": ["loadModelCatalog"],
      "lib/eve/tool-usage.ts": ["createToolUsage", "ToolUsage"],
    },
  },
  "chatjs/integrations/media/media-generation.ts": {
    owner: "media-generation",
    uses: {
      "lib/eve/tool-usage.ts": ["executeWithToolUsage"],
      "lib/eve/tool-result.ts": ["ToolOutput"],
    },
  },
};

export const consumerRole = (from: Readonly<OwnedFile>) => {
  if (from.path.startsWith("agent/")) {
    return "agent";
  }
  if (from.path.startsWith("chatjs/integrations/")) {
    return "integration";
  }
  if (from.path.startsWith("chatjs/tools/")) {
    return "tool";
  }
  if (
    from.path.startsWith("chatjs/plugins/") ||
    (from.path.startsWith("app/") && from.kind === "installable")
  ) {
    return "plugin";
  }
  return "host";
};

// Approved core contract. Additions need review, not a snapshot of current imports.
const publicCoreContracts: ReadonlySet<string> = new Set([
  "lib/eve/mcp-result.ts",
  "lib/readonly-native-surface.ts",
  "components/app-icons.tsx",
  // App-owned UI extension points. Plugin bindings depend on their typed props.
  "components/account-slots.tsx",
  "components/board-slots.tsx",
  "components/layout-slots.tsx",
  "chatjs/core/authentication/contracts.ts",
  "chatjs/core/ui/slots.tsx",
  "chatjs/core/billing/contracts.ts",
  "chatjs/core/chat/turn-model-picker.ts",
  "chatjs/core/tools/define-renderer.tsx",
  "chatjs/core/session/contracts.ts",
  "chatjs/core/chat/contracts.ts",
  "chatjs/core/installation/contracts.ts",
  "chatjs/core/tools/validate-output.ts",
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

// Direct Drizzle access belongs in schema declarations and server-side queries.
const dataModule =
  /\/(?:[^/]+-)?(?:queries|schema|actions|backfill|chat-server)\.ts$/u;
const generatedBinding = (
  items: readonly RegistryItem[],
  from: Readonly<OwnedFile>,
  to: Readonly<OwnedFile>,
  symbol: string
) => {
  const route = pluginEntriesForHost(true).find(
    ({ registration }) => from.path === `chatjs/generated/${registration}.ts`
  );
  if (route && to.path.startsWith("chatjs/plugins/")) {
    const entry = to.owners.some((owner) => {
      const definition: unknown = items.find((item) => item.name === owner)
        ?.meta?.chatjs;
      const id =
        typeof definition === "object" &&
        definition !== null &&
        "id" in definition &&
        typeof definition.id === "string"
          ? definition.id
          : owner;
      return to.path === `chatjs/plugins/${id}/${route.file}`;
    });
    const lazyStartup = route.file === "instrumentation.ts" && symbol === "*";
    return entry && (route.exports.includes(symbol) || lazyStartup)
      ? "framework-convention"
      : "needs-review";
  }
  return "generated-composition";
};

const databaseAccess = (from: string, to: string, symbol: string) =>
  dataModule.test(from) &&
  ((to === "lib/db/client.ts" && symbol === "db") ||
    (to === "lib/db/schema.ts" &&
      ["eveChat", "eveConversation", "eveFileReference", "user"].includes(
        symbol
      )));

export const canReadGatewaySecret = (file: Readonly<OwnedFile>) =>
  file.kind === "core" ||
  (file.path === "chatjs/integrations/chat/session-credentials.ts" &&
    file.owners.includes("scoped-sessions"));

const toolAccess = (from: Readonly<OwnedFile>, path: string, symbol: string) =>
  consumerRole(from) === "tool" &&
  ((path === "lib/eve/tool-image-context.ts" && symbol === "readToolImages") ||
    (path === "lib/eve/tool-model-output.ts" &&
      symbol === "toolResultToModelOutput"));

// Only the read-only transcript adapter composes Chat's list and scroll surface.
const transcriptAccess = (
  from: Readonly<OwnedFile>,
  path: string,
  symbol: string
) =>
  from.path === "chatjs/integrations/chat/chat-transcript.tsx" &&
  from.owners.includes("chat-transcript") &&
  ((path === "components/chat/chat-message-list.tsx" &&
    symbol === "ChatMessageList") ||
    (path === "components/chat/transcript-viewport.tsx" &&
      symbol === "TranscriptViewport"));

const serverIntegrationAccess = (
  from: Readonly<OwnedFile>,
  path: string,
  symbol: string
) => {
  const integration = serverIntegrations[from.path];
  return (
    integration !== undefined &&
    from.owners.includes(integration.owner) &&
    (integration.uses[path]?.includes(symbol) ?? false)
  );
};

const crossingStatus = (
  from: Readonly<OwnedFile>,
  to: Readonly<OwnedFile>,
  generated: boolean,
  items: readonly RegistryItem[],
  symbol = "*"
):
  | "declared-dependency"
  | "generated-composition"
  | "public-core-contract"
  | "framework-convention"
  | "shared-primitive"
  | "server-integration"
  | "needs-review" => {
  if (generated && from.kind === "core") {
    return generatedBinding(items, from, to, symbol);
  }
  if (providerBindings.get(from.path) === to.path) {
    return "generated-composition";
  }
  if (
    to.path === "chatjs/providers/gateway-defaults.ts" &&
    symbol === "gatewayType"
  ) {
    return "public-core-contract";
  }
  if (to.kind === "core") {
    if (transcriptAccess(from, to.path, symbol)) {
      return "public-core-contract";
    }
    if (serverIntegrationAccess(from, to.path, symbol)) {
      return "server-integration";
    }
    if (
      primitives[to.path]?.includes(symbol) ||
      /^components\/ui\/[^/]+\.tsx?$/u.test(to.path)
    ) {
      return "shared-primitive";
    }
    if (
      toolAccess(from, to.path, symbol) ||
      interfaces[to.path]?.includes(symbol) ||
      publicCoreContracts.has(to.path) ||
      databaseAccess(from.path, to.path, symbol)
    ) {
      return "public-core-contract";
    }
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

const serverOnly = new Set([
  "lib/eve/readiness.ts",
  "lib/eve/connection-env.ts",
  "lib/eve/connection-options.ts",
  "lib/agent-config.ts",
  "agent.config.ts",
  "lib/ai/active-gateway.ts",
  "lib/eve/upload-attachment.ts",
  "lib/eve/tool-image-context.ts",
  "lib/eve/tool-model-output.ts",
  "lib/eve/turn-tools.ts",
  "lib/db/message-display.ts",
  ...Object.keys(serverIntegrations),
]);

/** Follow runtime dependencies across the host and plugins, stopping at server actions. */
export const browserViolations = (
  roots: readonly string[],
  graph: ReadonlyMap<string, readonly string[]>
) => {
  const errors: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string, chain: readonly string[]) => {
    if (seen.has(file)) {
      return;
    }
    seen.add(file);
    if (serverOnly.has(file)) {
      errors.push(
        `Server dependency reached from client: ${[...chain, file].join(" -> ")}`
      );
      return;
    }
    for (const target of graph.get(file) ?? []) {
      visit(target, [...chain, file]);
    }
  };
  for (const root of roots.toSorted()) {
    visit(root, []);
  }
  return errors;
};
