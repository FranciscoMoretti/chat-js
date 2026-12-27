import {
  isSlotName,
  slotSurface,
  slotRegistration,
  pluginEntries,
} from "../plugin-entry";
import type { RegistryItem } from "shadcn/schema";
import type { OwnedFile } from "./file-ownership";

export const boardContracts: Readonly<Record<string, readonly string[]>> = {
  "agent/lib/board.ts": ["authenticatedBoardThread"],
  "agent/lib/publish-answer.ts": ["publishBoardAnswer"],
  "lib/workspace/url.ts": ["workspaceUrl"],
  "lib/workspace/access.ts": ["authorizeBoard"],
  "lib/workspace/body.ts": ["readBoardJson"],
  "lib/workspace/thread.ts": ["readBoardThread"],
  "integrations/board/agents.ts": [
    "agentChange",
    "agentModelChoices",
    "savedAgent",
    "AgentChange",
    "SavedAgent",
    "BoardAgentRequest",
    "workspaceUrl",
  ],
  "integrations/board/native-agent-runtime.ts": ["BoardAgentRuntime"],
  "integrations/board/native-agents.ts": [
    "nativeAgentsEnabled",
    "nativeAgentBoardUrl",
    "nativeAgentWakePath",
    "nativeAgentGrant",
    "directPrefix",
    "listAgentProfiles",
    "nativeAuthorActive",
    "nativeTargets",
    "legacyId",
    "nativeProfile",
    "isNativeSettlement",
    "channel",
    "boardPrincipalId",
  ],
  "integrations/board/slots.tsx": [
    "BoardAgentSettings",
    "BoardSidebarAgents",
    "ThreadSearch",
    "BoardThreadTitle",
    "AgentReplyActions",
    "BoardDeliveryControls",
    "BoardAttachmentControls",
    "BoardChannelActions",
    "BoardMessageActions",
    "BoardNotificationControls",
    "BoardLiveEvents",
  ],
};

// Preserve the documented behavior of these application exports. An allowed
// dependency elsewhere in the same module does not inherit that promise.
export const applicationContracts: Readonly<Record<string, readonly string[]>> =
  {
    "components/chat-loading-shell.tsx": ["ChatLoadingShell"],
    "lib/eve/local-deletion-available.ts": ["localCleanupAvailable"],
    "lib/access-config.ts": ["restrictedAccess"],
    "lib/account-session.ts": ["getAccountUserId"],
    "lib/social-auth.ts": ["SocialAuthSignInOptions"],
    "lib/config-models.ts": [
      "imageModelSchema",
      "languageModelSchema",
      "modelRoles",
      "videoModelSchema",
    ],
    "lib/eve/session-identity.ts": ["isAccountSession", "currentAccountOwner"],
    "lib/eve/model-accounting.ts": ["accountTurn"],
    "lib/conversations/start-conversation.ts": ["startConversation"],
    "lib/conversations/project-creation.ts": ["projectCreationScope"],
    "lib/eve/model-selection.ts": ["resolveEveModel", "loadEveModelDefinition"],
    "providers/session-provider.tsx": ["useSession"],
    "trpc/react.tsx": ["useTRPC", "useTRPCClient"],
    "trpc/eve-owned-procedure.ts": [
      "eveMutationProcedure",
      "eveOwnedProcedure",
    ],
    "trpc/server.tsx": ["trpc", "getQueryClient", "HydrateClient"],
    "components/chat/model-catalog.ts": ["useChatModels"],
    "components/chat/model-preference.ts": ["useDefaultModel"],
    "components/internal-link.tsx": ["InternalLink"],
    "components/sidebar-menus.tsx": ["SidebarActionMenu"],
    "lib/config-requirements.ts": [
      "EnvRequirement",
      "getMissingRequirement",
      "formatRequirementDescription",
      "isRequirementSatisfied",
    ],
    "integrations/account/slots.tsx": ["AccountSummary"],
    "integrations/layout/slots.tsx": ["LayoutEffects"],
    "lib/db/owned-branches.ts": [
      "ownedBranches",
      "getOwnedBranchSession",
      "withOwnedBranch",
      "retiredBranches",
      "withConversationWrite",
    ],
    "lib/file-storage.ts": ["isFileStorageConfigured"],
    "components/auth-form-view.tsx": ["AuthFormView"],
    "components/auth-providers.tsx": ["SocialAuthProviders"],
    "components/chat/chat-conversation.tsx": ["ChatConversation"],
    "components/chat/chat-welcome-view.tsx": ["ChatWelcomeView"],
    "components/upgrade-cta/login-prompt.tsx": ["LoginPrompt"],
    "components/chat-header-view.tsx": ["ChatHeaderView"],
    "components/chat/chat-navigation.tsx": [
      "useActiveChatId",
      "useMessageBranchId",
    ],
    "components/composer/control.ts": ["ComposerControlProps"],
    "components/eve/conversation-recovery.tsx": ["ConversationRecovery"],
    "components/eve/new-conversation.tsx": ["NewConversation"],
    "components/eve/eve-history-list.tsx": [
      "useConversationHistory",
      "ConversationList",
      "ConversationPage",
    ],
    "components/eve/eve-composer.tsx": ["EveComposer"],
    "components/message-action.tsx": ["MessageAction"],
    "components/navigation-links.tsx": [
      "BreadcrumbNavigationLink",
      "MenuLink",
      "SidebarLink",
    ],
    "components/settings/settings-navigation-link.tsx": ["SettingsLink"],
    "integrations/files/slots.tsx": [
      "FileReference",
      "FileViewerProps",
      "FileViewerActions",
    ],
    "integrations/chat/slots.tsx": [
      "SidebarActions",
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
      "MessageActionItem",
    ],
    "lib/eve/readiness.ts": ["assertAgentConfigured"],
    "lib/db/branch-visibility.ts": [
      "getBranchVisibility",
      "setBranchVisibility",
      "publicBranchFilter",
    ],
    "lib/db/owned-chats.ts": [
      "ownedChatForRoute",
      "ownedChats",
      "ownedChatBranches",
    ],
    "lib/conversations/owned-snapshot.ts": ["readOwnedSnapshot"],
    "lib/conversations/shared-transcript.ts": ["readSharedTranscript"],
    "lib/eve/account-branch.ts": ["resolveAccountBranch"],
    "lib/conversations/creation-effects.ts": ["scheduleCreationEffects"],
    "lib/conversations/contracts.ts": [
      "EveForkKind",
      "multiModelCreationInput",
      "createConversationInput",
    ],
    "lib/eve/draft.ts": ["attachmentDigest", "draftAttachment"],
    "lib/eve/upload-attachment.ts": ["uploadOwnedAttachment"],
    "lib/eve/turn-tools.ts": ["allowRemoteTools"],
    "lib/db/update-owned-chat.ts": ["updateOwnedChat"],
    "lib/db/conversation-history.ts": ["listConversationHistory"],
    "lib/conversations/creation-contract.ts": [
      "CreationRejectedError",
      "CreationContribution",
      "TurnContribution",
      "StorageAccess",
      "SelectedCreation",
      "SingleCreation",
      "Contribution",
    ],
    "lib/config.ts": ["config", "Config"],
    "lib/agent-config.ts": ["agentConfig", "agentModel"],
    "trpc/init.ts": ["createTRPCRouter", "protectedProcedure"],
    "trpc/query-client.ts": ["makeQueryClient"],
  };

const primitives: Readonly<Record<string, readonly string[]>> = {
  "lib/logger.ts": ["createModuleLogger"],
  "lib/readonly-native-surface.ts": ["ReadonlyNativeSurface"],
  "components/app-icons.tsx": [
    "CircleDot",
    "Clock",
    "ListTodo",
    "Paperclip",
    "SmilePlus",
    "ChevronRight",
    "CopyIcon",
    "DownloadIcon",
    "FileIcon",
    "LoaderCircle",
    "LogIn",
    "MessageSquare",
    "VideoOff",
    "X",
  ],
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

const maintenance = "chatjs/shared/chat/conversation-maintenance.ts";
const command = /^chatjs\/plugins\/[^/]+\/commands\/.+\.ts$/u;

// Commands are executable leaves. Check even same-item edges and re-exports,
// which would otherwise be invisible to the ownership crossing rules.
export const commandViolations = (
  from: string,
  edges: readonly { readonly to: string }[],
  directive?: string
): string[] => {
  if (command.test(from)) {
    return directive === "use client" || directive === "use server"
      ? [`${from} must run as an operator command, outside the web runtime.`]
      : [];
  }
  return edges
    .filter(({ to }) => to === maintenance || command.test(to))
    .map(
      ({ to }) =>
        `${from} imports ${to}. Only operator scripts in chatjs/plugins/<id>/commands/ can import commands or conversation maintenance.`
    );
};

const integrationImports: Readonly<
  Partial<
    Record<
      string,
      {
        owner: string;
        client?: boolean;
        uses: Readonly<Partial<Record<string, readonly string[]>>>;
      }
    >
  >
> = {
  "chatjs/shared/postgres/lock.ts": {
    owner: "postgres-lock",
    uses: { "lib/db/client.ts": ["createPostgresPool"] },
  },
  [maintenance]: {
    owner: "conversation-maintenance",
    uses: {
      "lib/eve/readiness.ts": ["assertAgentConfigured"],
      "lib/db/client.ts": ["getDb"],
      "lib/db/schema.ts": ["eveConversation"],
    },
  },
  "chatjs/shared/chat/generated-files.ts": {
    owner: "generated-files",
    uses: {
      "lib/eve/conversation-scope.ts": ["resolveEveConversationScope"],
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
  "chatjs/shared/chat/session-operations.ts": {
    owner: "scoped-sessions",
    uses: {
      "lib/eve/session-requests.ts": ["safeStreamQuery", "sessionEndpoint"],
    },
  },
  "chatjs/shared/chat/session-client.ts": {
    client: true,
    owner: "scoped-sessions",
    uses: { "lib/eve/session-requests.ts": ["sessionEndpoint"] },
  },
  "chatjs/shared/chat/session-address.ts": {
    owner: "scoped-sessions",
    uses: { "lib/env.ts": ["env"] },
  },
  "chatjs/shared/chat/session-credentials.ts": {
    owner: "scoped-sessions",
    uses: { "lib/eve/connection-env.ts": ["getEveEnv"] },
  },
  "chatjs/shared/chat/scoped-sessions.ts": {
    owner: "scoped-sessions",
    uses: {
      "lib/eve/connection-options.ts": ["getEveConnectionOptions"],
      "lib/eve/worker-dispatch.ts": ["workerDispatch"],
      "lib/eve/request-policy.ts": ["sameOrigin"],
      "lib/env.ts": ["env"],
    },
  },
  "chatjs/shared/board/generation-queries.ts": {
    owner: "board-generation",
    uses: {
      "lib/db/client.ts": ["getDb"],
      "lib/eve/resolve-model.ts": ["resolveConfiguredModel"],
    },
  },
  "chatjs/shared/media/tool-models.ts": {
    owner: "media-generation",
    uses: {
      "lib/ai/active-gateway.ts": ["getActiveGateway"],
      "lib/eve/resolve-model.ts": ["createGatewayLanguageModel"],
    },
  },
  "chatjs/shared/media/tool-cost.ts": {
    owner: "media-generation",
    uses: {
      "lib/ai/model-catalog.ts": ["loadModelCatalog"],
      "lib/eve/tool-usage.ts": ["createToolUsage", "ToolUsage"],
    },
  },
  "chatjs/shared/media/media-generation.ts": {
    owner: "media-generation",
    uses: {
      "lib/eve/tool-usage.ts": ["executeWithToolUsage"],
      "lib/eve/tool-result.ts": ["ToolOutput"],
    },
  },
};

export const consumerRole = (from: Readonly<OwnedFile>) => {
  if (command.test(from.path)) {
    return "command";
  }
  if (from.path.startsWith("agent/")) {
    return "agent";
  }
  if (from.path.startsWith("chatjs/shared/")) {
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

const frameworkModules: ReadonlySet<string> = new Set([
  "chatjs/core/authentication/contracts.ts",
  "chatjs/core/ui/slots.tsx",
  "chatjs/core/billing/contracts.ts",
  "chatjs/core/chat/turn-model-picker.ts",
  "chatjs/core/tools/define-renderer.tsx",
  "chatjs/core/session/contracts.ts",
  "chatjs/core/chat/contracts.ts",
  "chatjs/core/installation/contracts.ts",
  "chatjs/core/tools/validate-output.ts",
  "chatjs/core/gateway/defaults.ts",
  "chatjs/core/gateway/gateway-provider.ts",
  "chatjs/core/gateway/models.ts",
  "chatjs/core/gateway/provider-types.ts",
  "chatjs/core/gateway/runtime.ts",
]);

// These adapters bind the selected provider. Feature source has no direct
// access to a provider implementation.
/** Flag feature-named implementation files in an empty scaffold, including old host-owned copies. */
export const optionalImplementationFiles = (
  files: Iterable<string>,
  ids: readonly string[]
) =>
  [...files].filter((file) => {
    if (
      file.startsWith("chatjs/generated/") ||
      frameworkModules.has(file) ||
      !/\.[cm]?[jt]sx?$/u.test(file) ||
      /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec|visual|e2e)\./u.test(file)
    ) {
      return false;
    }
    if (file.startsWith("chatjs/plugins/")) {
      return true;
    }
    const stem = file.replace(/\.[^.]+$/u, "");
    return stem
      .split("/")
      .some((segment) => ids.some((id) => `-${segment}-`.includes(`-${id}-`)));
  });

const providerBindings = new Map([
  ["integrations/providers/storage.ts", "chatjs/providers/storage.ts"],
  ["integrations/providers/gateway.ts", "chatjs/providers/gateway.ts"],
  ["lib/board-storage.ts", "chatjs/providers/storage.ts"],
]);

// Direct Drizzle access belongs in schema declarations and server-side queries.
const dataModule =
  /\/(?:(?:[^/]+-)?(?:queries|actions)|conversation\/(?:lifecycle|projects))\.ts$/u;
const generatedBinding = (
  items: readonly RegistryItem[],
  from: Readonly<OwnedFile>,
  to: Readonly<OwnedFile>,
  symbol: string
) => {
  const routes = pluginEntries.filter(
    ({ registration }) => from.path === `chatjs/generated/${registration}.ts`
  );
  if (
    (routes.length || from.path === "chatjs/generated/installed-layout.ts") &&
    to.path.startsWith("chatjs/plugins/")
  ) {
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
      const root = `chatjs/plugins/${id}/`;
      if (!to.path.startsWith(root)) {
        return false;
      }
      const file = to.path.slice(root.length);
      const surface = slotSurface(file);
      if (surface !== undefined) {
        return (
          isSlotName(symbol) &&
          from.path === `chatjs/generated/${slotRegistration(surface)}.ts`
        );
      }
      return routes.some(
        (route) =>
          route.file === file &&
          (route.exports.includes(symbol) ||
            (file === "instrumentation.ts" && symbol === "*"))
      );
    });
    return entry ? "framework-convention" : "needs-review";
  }
  return "generated-composition";
};

// Keep these separate from unrestricted application imports. The reference
// and the empty-starter type probe consume the same per-starter exports.
export const databaseContracts = (app: "board" | "chat") => ({
  "lib/db/client.ts": ["getDb", "Database"],
  "lib/db/schema.ts":
    app === "chat" ? ["user", "eveChat", "eveConversation"] : ["user"],
});
const database = {
  chat: databaseContracts("chat"),
  board: databaseContracts("board"),
};
const databaseAccess = (
  from: string,
  to: string,
  symbol: string,
  app: string
) =>
  ((command.test(from) || dataModule.test(from)) &&
    to === "lib/db/client.ts" &&
    database.chat[to].includes(symbol)) ||
  (to === "lib/db/schema.ts" &&
    /\/(?:(?:[^/]+-)?schema|database\/tables)\.ts$/u.test(from) &&
    (app === "chat" ? database.chat : database.board)[to].includes(symbol));

export const canReadGatewaySecret = (file: Readonly<OwnedFile>) =>
  file.kind === "core" ||
  (file.path === "chatjs/shared/chat/session-credentials.ts" &&
    file.owners.includes("scoped-sessions"));

export const toolContracts: Readonly<Record<string, readonly string[]>> = {
  "lib/eve/tool-image-context.ts": ["readToolImages"],
  "lib/eve/tool-model-output.ts": ["toolResultToModelOutput"],
  "lib/eve/tool-usage.ts": ["executeWithToolUsage"],
};

const toolAccess = (from: Readonly<OwnedFile>, path: string, symbol: string) =>
  consumerRole(from) === "tool" && toolContracts[path]?.includes(symbol);

// Only the read-only transcript adapter composes Chat's list and scroll surface.
const transcriptAccess = (
  from: Readonly<OwnedFile>,
  path: string,
  symbol: string
) =>
  from.path === "chatjs/shared/chat/chat-transcript.tsx" &&
  from.owners.includes("chat-transcript") &&
  ((path === "components/chat/chat-message-list.tsx" &&
    symbol === "ChatMessageList") ||
    (path === "components/chat/transcript-viewport.tsx" &&
      symbol === "TranscriptViewport"));

const integrationAccess = (
  from: Readonly<OwnedFile>,
  path: string,
  symbol: string
) => {
  const integration = integrationImports[from.path];
  return (
    integration !== undefined &&
    from.owners.includes(integration.owner) &&
    (integration.uses[path]?.includes(symbol) ?? false)
  );
};

const applicationAccess = (
  from: Readonly<OwnedFile>,
  path: string,
  symbol: string,
  app: string
) =>
  applicationContracts[path]?.includes(symbol) ||
  boardContracts[path]?.includes(symbol) ||
  toolAccess(from, path, symbol) ||
  ((consumerRole(from) === "plugin" || consumerRole(from) === "command") &&
    databaseAccess(from.path, path, symbol, app)) ||
  transcriptAccess(from, path, symbol);

const crossingStatus = (
  from: Readonly<OwnedFile>,
  to: Readonly<OwnedFile>,
  generated: boolean,
  items: readonly RegistryItem[],
  symbol = "*",
  app = "chat"
):
  | "declared-dependency"
  | "generated-composition"
  | "application-contract"
  | "framework-api"
  | "framework-convention"
  | "shared-primitive"
  | "client-integration"
  | "server-integration"
  | "needs-review" => {
  if (generated && from.kind === "core") {
    return generatedBinding(items, from, to, symbol);
  }
  if (providerBindings.get(from.path) === to.path) {
    return "generated-composition";
  }
  if (to.kind === "core") {
    if (
      from.kind === "installable" &&
      to.path.startsWith("chatjs/generated/")
    ) {
      return "needs-review";
    }
    if (frameworkModules.has(to.path)) {
      return "framework-api";
    }
    if (applicationAccess(from, to.path, symbol, app)) {
      return "application-contract";
    }
    if (integrationAccess(from, to.path, symbol)) {
      return integrationImports[from.path]?.client === true
        ? "client-integration"
        : "server-integration";
    }
    if (
      primitives[to.path]?.includes(symbol) ||
      /^components\/ui\/[^/]+\.tsx?$/u.test(to.path)
    ) {
      return "shared-primitive";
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
  "lib/account-session.ts",
  "lib/eve/readiness.ts",
  "lib/eve/connection-env.ts",
  "lib/eve/connection-options.ts",
  "lib/agent-config.ts",
  "agent.config.ts",
  "lib/ai/active-gateway.ts",
  "lib/eve/upload-attachment.ts",
  "lib/eve/tool-image-context.ts",
  "lib/eve/tool-model-output.ts",
  "lib/eve/tool-usage.ts",
  "lib/eve/turn-tools.ts",
  "lib/eve/local-deletion-available.ts",
  "lib/db/client.ts",
  "lib/db/schema.ts",
  "lib/workspace/access.ts",
  "lib/workspace/body.ts",
  "lib/workspace/thread.ts",
  "lib/db/owned-branches.ts",
  "lib/db/owned-chats.ts",
  "lib/db/branch-visibility.ts",
  "lib/conversations/owned-snapshot.ts",
  "lib/conversations/shared-transcript.ts",
  "lib/eve/conversation-snapshot.ts",
  "lib/eve/conversation-scope.ts",
  "lib/eve/account-branch.ts",
  "lib/conversations/start-conversation.ts",
  "lib/conversations/creation-effects.ts",
  "lib/eve/model-selection.ts",
  "lib/eve/model-accounting.ts",
  "trpc/server.tsx",
  "trpc/eve-owned-procedure.ts",
  "lib/db/eve-title.ts",
  "lib/db/message-display.ts",
  ...Object.keys(integrationImports).filter(
    (path) => integrationImports[path]?.client !== true
  ),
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
